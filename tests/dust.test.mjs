// «Сайт тебя забывает»: стадии, пробуждение делами, тычки, вечерние письма и напоминания. node --test tests/dust.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { makeDustRoutes, stageOf, dustCron, dustDaily, DAILY_HOUR } from '../functions/_lib/dust.js';
import { touchUsers } from '../functions/_lib/presence.js';
import { ensureMailout } from '../functions/_lib/mailout.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: p.run(...args).changes } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, email TEXT, email_ok INTEGER, banned INTEGER, hide_online INTEGER, last_seen INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT);
    CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE lot_rooms (id TEXT PRIMARY KEY, owner_id TEXT, created_at INTEGER);`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

const DAY = 864e5;
async function setup() {
  const env = { DB: fakeD1(), LEVELS: '1', MAIL_KEY: 'k', MAIL_FROM: 'hub@casualhub.test', TG_TOKEN: '1:a', TG_BOT: 'bot' };
  const now = Date.now();
  const add = env.DB.raw.prepare('INSERT INTO users (id, username, uname, email, email_ok, hide_online, last_seen) VALUES (?, ?, ?, ?, 1, 0, ?)');
  add.run('u1', 'Аня', 'anya', 'a@x.test', now);
  add.run('u2', 'Боря', 'borya', 'b@x.test', now - 15 * DAY);
  add.run('u3', 'Вера', 'vera', 'c@x.test', now - 2 * DAY);
  env.DB.raw.exec("INSERT INTO friendships VALUES ('u1', 'u2', 'accepted'), ('u1', 'u3', 'accepted')");
  await ensureMailout(env);
  const mails = [], tg = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).includes('resend')) mails.push(...body); else tg.push(body);
    return new Response(JSON.stringify({ ok: true, data: [] }), { status: 200 });
  };
  const routes = makeDustRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => r.body, burst: () => false, tooMany: () => ({ status: 429 }) });
  const call = (key, me, body) => routes[key]({ env, me: { id: me, username: me === 'u1' ? 'Аня' : me }, request: { url: 'https://casualhub.test/api/dust', body } });
  return { env, now, mails, tg, call };
}

test('письма о пыли с сайта: вечером и один раз в день', async () => {
  const { env, mails } = await setup();
  env.SITE_ORIGIN = 'https://casualhub.test';
  const at = (h) => { const d = new Date(Date.now()); d.setUTCHours(h, 0, 0, 0); return d.getTime(); };
  assert.equal(await dustDaily(env, at(DAILY_HOUR - 1)), null);
  assert.equal((await dustDaily(env, at(DAILY_HOUR))).mails, 1);
  assert.equal(await dustDaily(env, at(DAILY_HOUR + 1)), null);
  assert.equal(mails.length, 1);
});

test('стадии по дням отсутствия', () => {
  const now = 100 * DAY;
  assert.deepEqual([6, 7, 14, 30, 60, 90].map((d) => stageOf(now - d * DAY, now)), [0, 1, 2, 3, 4, 5]);
  assert.equal(stageOf(null, now), 0);
});

test('вернулся — пыль остаётся, каждое серьёзное дело снимает ступень', async () => {
  const { env, now, call } = await setup();
  await touchUsers(env, ['u2'], now);
  assert.equal((await call('GET /dust', 'u2')).stage, 2);
  const log = env.DB.raw.prepare("INSERT INTO xp_log (user_id, kind, ref, xp, day, at) VALUES ('u2', ?, ?, 0, 'd', ?)");
  log.run('visit', '1', now + 1); // заход делом не считается
  log.run('rate', 'old', now - DAY); // старое тоже
  log.run('rate', 'r1', now + 1);
  assert.equal((await call('GET /dust', 'u2')).stage, 1);
  env.DB.raw.prepare("INSERT INTO lot_rooms VALUES ('l1', 'u2', ?)").run(now + 2);
  assert.equal((await call('GET /dust', 'u2')).stage, 0);
});

test('вернулся и заходит: друзья пыли не видят, сам — только первые сутки', async () => {
  const { env, now, call } = await setup();
  await touchUsers(env, ['u2'], now);
  assert.equal((await call('GET /dust', 'u1')).friends.find((f) => f.id === 'u2').stage, 0);
  assert.equal((await call('GET /dust', 'u2')).stage, 2);
  env.DB.raw.prepare("UPDATE dust SET back_at = ? WHERE user_id = 'u2'").run(now - DAY - 1000);
  assert.equal((await call('GET /dust', 'u2')).stage, 0);
});

test('тычок: только друга, которого нет неделю, и раз в сутки; отписавшемуся письмо не идёт', async () => {
  const { env, mails, call } = await setup();
  const list = (await call('GET /dust', 'u1')).friends;
  assert.deepEqual(list.map((f) => [f.id, f.stage, f.canPoke]), [['u2', 2, true], ['u3', 0, false]]);
  assert.equal((await call('POST /dust/poke', 'u1', { friend: 'u3' })).status, 409);
  assert.equal((await call('POST /dust/poke', 'u2', { friend: 'u3' })).status, 404);
  assert.deepEqual(await call('POST /dust/poke', 'u1', { friend: 'u2' }), { ok: true });
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /Аня потыкал тебя/);
  assert.match(mails[0].headers['List-Unsubscribe'], /\/api\/mail\/unsub\?u=u2&t=[0-9a-f]{24}/);
  assert.equal((await call('POST /dust/poke', 'u1', { friend: 'u2' })).status, 429);
  env.DB.raw.exec('UPDATE dust_mail SET at = 0; UPDATE mail_prefs SET news = 0');
  await call('POST /dust/poke', 'u1', { friend: 'u2' });
  assert.equal(mails.length, 1);
});

test('вечерний cron: письмо и Telegram по одному разу, серия и конверт', async () => {
  const { env, now, mails, tg, call } = await setup();
  await call('GET /dust', 'u1'); // запоминает адрес сайта
  await call('POST /dust/poke', 'u1', { friend: 'u2' });
  env.DB.raw.exec('UPDATE dust_mail SET at = 0');
  mails.length = 0;
  const { ensureSeals } = await import('../functions/_lib/seals.js');
  const { tgLinked } = await import('../functions/_lib/tg.js');
  await ensureSeals(env);
  await tgLinked(env);
  env.DB.raw.exec("INSERT INTO tg_links (user_id, chat_id, at) VALUES ('u1', '1', 0), ('u2', '2', 0), ('u3', '3', 0)");
  env.DB.raw.prepare("INSERT INTO user_level (user_id, updated_at, streak, streak_day, freezes, tz) VALUES ('u1', 0, 5, ?, 0, 'UTC')").run(new Date(now - DAY).toISOString().slice(0, 10));
  env.DB.raw.prepare("INSERT INTO shelves VALUES ('u1', ?)").run(JSON.stringify({ ratings: [{ id: 'r1', name: 'Дюна', total: 8, vis: 'friends' }] }));
  env.DB.raw.prepare("INSERT INTO seals VALUES ('u1', 'r1', ?)").run(now - 40 * 36e5);
  assert.deepEqual(await dustCron(env, now), { mails: 1, tg: 3 });
  assert.match(mails[0].subject, /пылью/);
  const text = Object.fromEntries(tg.map((m) => [m.chat_id, m.text]));
  assert.match(text['1'], /Серия 5/);
  assert.match(text['2'], /пылью/);
  assert.match(text['3'], /Конверты друзей/);
  assert.deepEqual(await dustCron(env, now + 1000), { mails: 0, tg: 0 });
});
