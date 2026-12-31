// Накрутка опыта: параллельные запросы, приглашения без почты, пустые строки в достижениях, бинго, прогнозы, тир-лист вместе
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as L from '../functions/_lib/levels.js';
import { makeKingRoutes } from '../functions/_lib/king.js';
import { makeBingoRoutes } from '../functions/_lib/bingo.js';
import { makePredictRoutes } from '../functions/_lib/lots-predict.js';
import { makeTierCoopRoutes } from '../functions/_lib/tiercoop.js';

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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, email_ok INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));
    CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT, updated_at INTEGER);
    CREATE TABLE photos (key TEXT PRIMARY KEY, user_id TEXT, data TEXT, updated_at INTEGER);
    CREATE TABLE tierlists (user_id TEXT, id TEXT, data TEXT, meta TEXT, private INTEGER, at INTEGER, PRIMARY KEY (user_id, id));
    CREATE TABLE lot_rooms (id TEXT PRIMARY KEY, owner_id TEXT, live TEXT);
    CREATE TABLE lots (room_id TEXT, id TEXT, user_id TEXT, name TEXT, created_at INTEGER);
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const envOf = () => ({ DB: fakeD1(), LEVELS: '1' });
const NOON = Date.UTC(2026, 10, 11, 12);
const AFTER = Date.UTC(2027, 0, 5, 12); // после PAID_SINCE: набранное раньше считается по старым правилам
const bare = { noExtras: true };
const paid = (env, uid, kind) => env.DB.raw.prepare('SELECT xp FROM xp_log WHERE user_id = ? AND kind = ? AND xp > 0').all(uid, kind).map((x) => x.xp);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('параллельные запросы не обходят дневной лимит, лимит с человеком и tail', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  const all = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
  const res = await all(40, (i) => L.award(env, 'u', 'rate', 'r' + i, { now: NOON, ...bare }));
  await all(40, (i) => L.awardMany(env, 'u', [{ kind: 'rate', ref: 'r' + i }], { now: NOON, ...bare }));
  const rows = env.DB.raw.prepare("SELECT xp FROM xp_log WHERE kind = 'rate' ORDER BY rowid").all().map((x) => x.xp);
  assert.equal(rows.filter((x) => x === 10).length, L.RULES.rate.day);
  assert.equal(rows.filter((x) => x === 2).length, L.RULES.rate.tail.day);
  await all(12, (i) => L.awardMany(env, 'p', [{ kind: 'comment', ref: 'c' + i, peer: 'x' }], { now: NOON, ...bare }));
  assert.equal(paid(env, 'p', 'comment').length, L.RULES.comment.pair);
  const g = await all(10, (i) => L.awardMany(env, 'g', [{ kind: 'riddle', ref: '2026-11-11:' + i }], { now: NOON, ...bare }));
  assert.equal(paid(env, 'g', 'riddle').length, 1);
  assert.equal(sum(g.map((r) => (r ? r.gained : 0))), L.RULES.riddle.xp, 'и ответ не обещает лишнего');
  assert.ok(res.every(Boolean));
});

test('приглашение: без подтверждённой почты не засчитывается, пригласившему — не больше 5 в неделю', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  env.DB.raw.exec("INSERT INTO users (id, username, email_ok) VALUES ('host', 'h', 1)");
  const come = async (id, ok) => {
    env.DB.raw.exec(`INSERT INTO users (id, username, email_ok) VALUES ('${id}', '${id}', ${ok}); INSERT INTO invited (user_id, by_id, at) VALUES ('${id}', 'host', 1)`);
    await L.awardMany(env, id, [{ kind: 'gift', ref: 'g', xp: 360 }], { now: NOON, ...bare });
    await L.award(env, id, 'visit', 'd', { now: NOON });
  };
  await come('bot', 0);
  assert.deepEqual(paid(env, 'host', 'invite'), []);
  assert.deepEqual(paid(env, 'bot', 'invite'), []);
  for (let i = 0; i < 7; i++) await come('n' + i, 1);
  assert.equal(paid(env, 'host', 'invite').length, L.RULES.invite.week);
  env.DB.raw.exec("UPDATE users SET email_ok = 1 WHERE id = 'bot'");
  await L.award(env, 'bot', 'visit', 'd2', { now: NOON + 7 * 864e5 });
  assert.equal(paid(env, 'bot', 'invite').length, 1);
  assert.equal(paid(env, 'host', 'invite').length, L.RULES.invite.week + 1, 'на новой неделе — снова с опытом');
});

test('достижения: строки с 0 опыта не считаются, импорт считается, выданное не отнимается', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  env.DB.raw.exec("INSERT INTO users (id, username) VALUES ('u', 'u')");
  await L.awardMany(env, 'u', Array.from({ length: 150 }, (_, i) => ({ kind: 'rate', ref: 'j' + i })), { now: AFTER });
  const tier = () => env.DB.raw.prepare("SELECT tier FROM achievements WHERE user_id = 'u' AND code = 'critic'").get().tier;
  assert.equal(tier(), 1, '150 оценок за день — оплачено 28, до серебра далеко');
  env.DB.raw.exec("UPDATE achievements SET tier = 2 WHERE code = 'critic'");
  await L.checkAchievements(env, 'u', { now: AFTER, news: [] });
  assert.equal(tier(), 2);
  await L.awardMany(env, 'm', Array.from({ length: 120 }, (_, i) => ({ kind: 'import', ref: 'i' + i })), { now: AFTER });
  assert.equal(env.DB.raw.prepare("SELECT tier FROM achievements WHERE user_id = 'm' AND code = 'critic'").get().tier, 2);
});

const routesOf = (make, env, extra = {}) => {
  const got = [];
  const routes = make({
    json: (x) => x, fail: (status, error) => ({ status, error }), readBody: async (r) => r.body, userOf: async () => null,
    lvGive: async (e, req, me, uid, items) => { got.push({ uid, items }); await L.awardMany(e, uid, items, { now: NOON, ...bare }); }, ...extra,
  });
  return { got, call: (name, me, body, arg) => routes[name]({ env, me, arg, request: { url: 'https://x/', body, headers: new Headers() } }) };
};

test('бинго: опыт только от трёх игроков и не ведущему', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  const code = 'AAAAAAAAAAAA';
  env.DB.raw.exec(`INSERT INTO lot_rooms (id, owner_id) VALUES ('${code}', 'host')`);
  const r = routesOf(makeBingoRoutes, env);
  const host = { id: 'host' };
  const game = async (players) => {
    await r.call('POST /lots/:code/bingo', host, { act: 'start' }, code);
    for (const id of ['host', ...players]) env.DB.raw.prepare('INSERT INTO bingo_cards (room_id, user_id, cells) VALUES (?, ?, ?)').run(code, id, JSON.stringify([...Array(12).keys(), -1, ...Array.from({ length: 12 }, (_, i) => i + 12)]));
    for (const id of players.concat('host')) env.DB.raw.prepare('INSERT OR IGNORE INTO users (id, username) VALUES (?, ?)').run(id, id);
    for (let i = 0; i < 5; i++) await r.call('POST /lots/:code/bingo', host, { act: 'mark', i, on: true }, code);
  };
  await game(['a', 'b']);
  assert.equal(r.got.length, 0);
  await game(['a', 'b', 'c']);
  assert.ok(r.got.length > 0 && r.got.every((x) => x.uid !== 'host'));
});

test('прогноз: повторная прокрутка в тот же день не платит, с одним ведущим — не больше двух в день', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  env.DB.raw.exec("INSERT INTO users (id, username) VALUES ('host', 'h'), ('v', 'v')");
  const me = { id: 'v' };
  const r = routesOf(makePredictRoutes, env, { currentUser: async () => me });
  const spin = async (code, at) => {
    env.DB.raw.prepare('INSERT INTO lot_rooms (id, owner_id, live) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET live = excluded.live').run(code, 'host', JSON.stringify({ winner: { n: 'x', at }, pickL: 'l1' }));
    if (!env.DB.raw.prepare('SELECT 1 FROM lots WHERE room_id = ?').get(code)) for (const [i, u] of ['a', 'b', 'c'].entries()) env.DB.raw.prepare('INSERT INTO lots (room_id, id, user_id, name) VALUES (?, ?, ?, ?)').run(code, 'l' + (i + 1), u, 'x' + i);
    await r.call('GET /lots/:code/predict', me, null, code);
    env.DB.raw.prepare('INSERT OR IGNORE INTO lot_predicts (room_id, user_id, lot_id, at) VALUES (?, ?, ?, 1)').run(code, 'v', 'l1');
    await r.call('GET /lots/:code/predict', me, null, code);
  };
  for (let i = 0; i < 5; i++) await spin('AAAAAAAAAAAA', NOON + i);
  assert.equal(paid(env, 'v', 'predict_win').length, 1);
  await spin('BBBBBBBBBBBB', NOON);
  await spin('CCCCCCCCCCCC', NOON);
  assert.equal(paid(env, 'v', 'predict_win').length, L.RULES.predict_win.pair);
});

test('тир-лист вместе: пустые раскладки ведущему не засчитываются', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  const r = routesOf(makeTierCoopRoutes, env);
  const host = { id: 'host' };
  const items = Array.from({ length: 4 }, (_, i) => ({ n: 'n' + i }));
  const { id } = await r.call('POST /tiercoop', host, { title: 't', rows: [{ t: 'S' }], items });
  for (const u of ['a', 'b', 'c']) await r.call('POST /tiercoop/vote', { id: u }, { c: id, picks: {} });
  await r.call('POST /tiercoop/close', host, { c: id });
  assert.deepEqual(paid(env, 'host', 'tier_coop_host'), []);
});

test('«Царь Горы»: турнир без чужих голосов ведущему опыта не даёт', async () => {
  const env = envOf();
  await L.ensureLevels(env);
  env.DB.raw.exec("INSERT INTO users (id, username) VALUES ('host', 'h'), ('v', 'v')");
  const r = routesOf(makeKingRoutes, env, { sha256: async (s) => s });
  const host = { id: 'host' };
  const play = async (voter) => {
    let { state, room } = await r.call('POST /king', host, { fmt: 'hill', mode: 'vote', timer: 60, p: ['A', 'B', 'C', 'D'], start: true });
    while (state.status === 'live') {
      const c = room.id, n = state.bout.n;
      env.DB.raw.prepare('INSERT INTO king_votes (room_id, bout, user_id, pick, at) VALUES (?, ?, ?, ?, 1)').run(c, n, voter.id, 'a');
      const res = await r.call('POST /king/act', host, { c, act: 'pick', n, w: 'a' });
      assert.ok(res.state, res.error);
      state = res.state;
    }
  };
  const hostXp = () => r.got.filter((x) => x.items[0].kind === 'king_host').length;
  await play(host);
  assert.equal(hostXp(), 0);
  await play({ id: 'v' });
  assert.equal(hostXp(), 1);
});
