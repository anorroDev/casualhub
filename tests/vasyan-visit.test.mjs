// «Васян в гостях»: в профиле друга — его Васян, отношения к гостю на сервере, «Погладить» с паузой и «Угостить» раз в день,
// хозяину — новости «кто гладил» и угощение у миски. node --test tests/vasyan-visit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PET_GAP, PET_DAY, PET_BOND, TREAT_BOND, TREATS, treatOf, visitState, pet, treat, setLook, takeNews, makeVasyanVisitRoutes, PAL, PAL_ACTS, PAL_WALK, palLevel, palAct, palWalk, palsOf } from '../functions/_lib/vasyan-visit.js';
import { ensureLevels } from '../functions/_lib/levels.js';
import { ensureShop, PET_LEVEL } from '../functions/_lib/shop.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(p.run(...args).changes) } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const NOW = Date.UTC(2026, 11, 2, 12, 0); // 2 декабря, 14:00 по Киеву
const DAY = 864e5;
const plain = (v) => JSON.parse(JSON.stringify(v));

// o1 — хозяин Васяна (уровень награды «Васян в профиле»), его друзья f1 и f2; s1 — заявка не принята; n1 — друг f1 без
// Васяна; b1 — друг f1 с Васяном, но заблокирован; g1 — друг f1, Васян ушёл
async function setup(levels = '1') {
  const env = { DB: fakeD1(), LEVELS: levels };
  const db = env.DB.raw;
  await ensureLevels(env);
  await ensureShop(env);
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  for (const [id, name, handle, banned] of [['o1', 'Вася', 'vasya', 0], ['f1', 'Боря', 'borya', 0], ['f2', 'Вика', 'vika', 0], ['s1', 'Чужой', 'stranger', 0],
    ['n1', 'Без кота', 'nocat', 0], ['b1', 'Бан', 'banned', 1], ['g1', 'Ушёл', 'gone', 0]]) {
    q('INSERT INTO users (id, username, uname, created_at, banned) VALUES (?, ?, ?, 1, ?)', id, name, handle, banned);
  }
  for (const [a, b, st] of [['f1', 'o1', 'accepted'], ['f2', 'o1', 'accepted'], ['o1', 's1', 'pending'], ['f1', 'n1', 'accepted'], ['b1', 'f1', 'accepted'], ['f1', 'g1', 'accepted']]) {
    q('INSERT INTO friendships (a, b, status) VALUES (?, ?, ?)', a, b, st);
  }
  for (const [id, level] of [['o1', PET_LEVEL], ['n1', 3], ['b1', PET_LEVEL + 5], ['g1', PET_LEVEL]]) q('INSERT INTO user_level (user_id, xp, level, updated_at) VALUES (?, 0, ?, 1)', id, level);
  q('INSERT INTO vasyan_gone (user_id, at) VALUES (?, 1)', 'g1');
  return { env, db, q };
}

test('угощение дня: одно и то же весь день, у разных гостей и в разные дни — разное, только из еды Васяна', () => {
  assert.ok(TREATS.length >= 10 && TREATS.includes('fish') && TREATS.includes('kibble'));
  assert.equal(treatOf('f1', 'o1', '2026-12-02'), treatOf('f1', 'o1', '2026-12-02'));
  const week = new Set(Array.from({ length: 7 }, (_, i) => treatOf('f1', 'o1', `2026-12-0${i + 1}`)));
  assert.ok(week.size >= 3, 'за неделю угощения разные: ' + [...week]);
  for (const f of week) assert.ok(TREATS.includes(f), f);
  const guests = new Set(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'].map((g) => treatOf(g, 'o1', '2026-12-02')));
  assert.ok(guests.size >= 2, 'у гостей разное');
});

test('в гости — только к другу, у которого есть Васян', async () => {
  const { env } = await setup();
  assert.deepEqual((await visitState(env, 'o1', 'o1', NOW)).err[0], 400); // к себе нельзя
  assert.deepEqual((await visitState(env, 's1', 'o1', NOW)).err[0], 403); // заявка не принята
  assert.deepEqual((await visitState(env, 'f2', 'n1', NOW)).err[0], 403); // не друзья
  assert.deepEqual(plain(await visitState(env, 'f1', 'n1', NOW)), { has: false }); // друг без Васяна
  assert.deepEqual(plain(await visitState(env, 'f1', 'b1', NOW)), { has: false }); // заблокирован
  assert.deepEqual(plain(await visitState(env, 'f1', 'g1', NOW)), { has: false }); // ушёл навсегда
  assert.deepEqual((await visitState(env, 'f1', 'nobody', NOW)).err[0], 403);
  const v = plain(await visitState(env, 'f1', 'o1', NOW));
  assert.deepEqual(v, { has: true, skin: 'classic', outfit: 'none', bond: 0, pets: 0, petMax: PET_DAY, petIn: 0, gap: PET_GAP, treat: { food: treatOf('f1', 'o1', '2026-12-02'), done: false }, pal: { mine: false } });
});

test('окрас и наряд: хозяин присылает надетое, сервер берёт только своё (купленное или бесплатное)', async () => {
  const { env, q } = await setup();
  assert.deepEqual(plain(await setLook(env, 'o1', 'ginger', 'party', NOW)), { skin: 'classic', outfit: 'none' }); // не куплено, «Колпака» в магазине нет
  q("INSERT INTO shop_owned (user_id, item, price, at) VALUES ('o1', 'vasyan.skin.ginger', 120, 1), ('o1', 'vasyan.outfit.crown', 300, 1)");
  assert.deepEqual(plain(await setLook(env, 'o1', 'ginger', 'crown', NOW)), { skin: 'ginger', outfit: 'crown' });
  assert.deepEqual(plain(await setLook(env, 'o1', '<script>', 42, NOW)), { skin: 'classic', outfit: 'none' });
  await setLook(env, 'o1', 'ginger', 'crown', NOW + 1);
  const v = await visitState(env, 'f1', 'o1', NOW + 2);
  assert.equal(v.skin, 'ginger');
  assert.equal(v.outfit, 'crown');
});

test('погладить: с паузой, отношения растут до PET_DAY раз за день, назавтра — снова', async () => {
  const { env } = await setup();
  const a = await pet(env, 'f1', 'o1', NOW);
  assert.equal(a.ok, true);
  assert.equal(a.counted, true);
  assert.equal(a.state.bond, PET_BOND);
  assert.equal(a.state.pets, 1);
  assert.equal(a.state.petIn, PET_GAP);
  const b = await pet(env, 'f1', 'o1', NOW + PET_GAP - 1000);
  assert.equal(b.err[0], 429); // пауза
  assert.equal(b.petIn, 1000);
  assert.equal((await visitState(env, 'f1', 'o1', NOW + 5000)).petIn, PET_GAP - 5000);
  let t = NOW;
  for (let i = 1; i < PET_DAY; i++) { t += PET_GAP; assert.equal((await pet(env, 'f1', 'o1', t)).counted, true); }
  t += PET_GAP;
  const over = await pet(env, 'f1', 'o1', t); // гладить можно и дальше, но отношения за сегодня уже выросли
  assert.equal(over.ok, true);
  assert.equal(over.counted, false);
  assert.equal(over.state.bond, PET_DAY * PET_BOND);
  assert.equal(over.state.pets, PET_DAY);
  const next = await pet(env, 'f1', 'o1', NOW + DAY); // назавтра по Киеву
  assert.equal(next.counted, true);
  assert.equal(next.state.bond, (PET_DAY + 1) * PET_BOND);
  assert.equal(next.state.pets, 1);
  // у другого гостя — свои отношения
  assert.equal((await visitState(env, 'f2', 'o1', NOW)).bond, 0);
  assert.equal((await pet(env, 's1', 'o1', NOW)).err[0], 403);
  assert.equal((await pet(env, 'f1', 'g1', NOW)).err[0], 404);
});

test('два «Погладить» в одну миллисекунду: засчитан один, и в новостях хозяину — тоже один', async () => {
  const { env } = await setup();
  assert.equal((await pet(env, 'f1', 'o1', NOW)).ok, true);
  assert.equal((await pet(env, 'f1', 'o1', NOW)).err[0], 429);
  assert.equal((await visitState(env, 'f1', 'o1', NOW)).bond, PET_BOND);
  assert.deepEqual((await takeNews(env, 'o1', NOW)).map((g) => [g.id, g.pets]), [['f1', 1]]);
});

test('угостить: раз в день, отношения растут сильнее; не выше 100', async () => {
  const { env, q } = await setup();
  const a = await treat(env, 'f1', 'o1', NOW);
  assert.equal(a.ok, true);
  assert.equal(a.food, treatOf('f1', 'o1', '2026-12-02'));
  assert.equal(a.state.bond, TREAT_BOND);
  assert.deepEqual(plain(a.state.treat), { food: a.food, done: true });
  const b = await treat(env, 'f1', 'o1', NOW + 60e3);
  assert.equal(b.err[0], 409);
  assert.equal((await treat(env, 'f1', 'o1', NOW + DAY)).state.bond, 2 * TREAT_BOND);
  q("UPDATE vasyan_guests SET bond = 99 WHERE owner_id = 'o1' AND from_id = 'f1'");
  assert.equal((await treat(env, 'f1', 'o1', NOW + 2 * DAY)).state.bond, 100);
  assert.equal((await pet(env, 'f1', 'o1', NOW + 2 * DAY)).state.bond, 100);
  assert.equal((await treat(env, 'n1', 'o1', NOW)).err[0], 403);
});

test('новости хозяину: кто гладил и что принёс, один раз', async () => {
  const { env } = await setup();
  await pet(env, 'f1', 'o1', NOW);
  await pet(env, 'f1', 'o1', NOW + PET_GAP);
  await pet(env, 'f1', 'o1', NOW + PET_GAP + 1); // на паузе — не в счёт
  await treat(env, 'f1', 'o1', NOW + 10);
  await pet(env, 'f2', 'o1', NOW + 20);
  await pet(env, 'f1', 'o1', NOW + DAY); // назавтра ещё раз
  await treat(env, 'f1', 'o1', NOW + DAY + 5);
  const news = plain(await takeNews(env, 'o1', NOW + DAY + 100));
  assert.deepEqual(news, [
    { id: 'f1', name: 'Боря', handle: 'borya', pets: 3, treats: [treatOf('f1', 'o1', '2026-12-02'), treatOf('f1', 'o1', '2026-12-03')], pals: 0 },
    { id: 'f2', name: 'Вика', handle: 'vika', pets: 1, treats: [], pals: 0 },
  ]);
  assert.deepEqual(plain(await takeNews(env, 'o1', NOW + DAY + 200)), []); // уже показали
  assert.deepEqual(plain(await takeNews(env, 'f1', NOW)), []);
  // старые новости (хозяин долго не заходил) не копятся: старше двух недель не показываются
  await pet(env, 'f2', 'o1', NOW + 2 * DAY);
  assert.deepEqual(plain(await takeNews(env, 'o1', NOW + 20 * DAY)), []);
});

test('адреса: GET и POST /vasyan/visit, POST /vasyan/look, POST /vasyan/guests; уровни выключены — ничего', async () => {
  const { env, q } = await setup();
  const routes = makeVasyanVisitRoutes({
    json: (o, status = 200) => ({ status, ...o }), fail: (status, error) => ({ status, error }),
    readBody: async (r) => r.body || {}, adminCandidate: () => false, isAdmin: async () => false,
  });
  const req = (path, body) => ({ url: 'https://casualhub.test/api' + path, body });
  const g = await routes['GET /vasyan/visit']({ env, request: req('/vasyan/visit?id=o1'), me: { id: 'f1' } });
  assert.equal(g.status, 200);
  assert.equal(g.has, true);
  assert.equal(g.bond, 0);
  assert.equal((await routes['GET /vasyan/visit']({ env, request: req('/vasyan/visit?id=o1'), me: { id: 's1' } })).status, 403);
  const p = await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'pet' }), me: { id: 'f1' } });
  assert.equal(p.status, 200);
  assert.equal(p.counted, true);
  assert.equal(p.bond, PET_BOND);
  const again = await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'pet' }), me: { id: 'f1' } });
  assert.equal(again.status, 429);
  assert.ok(again.petIn > 0);
  const tr = await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'treat' }), me: { id: 'f1' } });
  assert.equal(tr.status, 200);
  assert.ok(TREATS.includes(tr.food));
  assert.equal((await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'hug' }), me: { id: 'f1' } })).status, 400);
  q("INSERT INTO shop_owned (user_id, item, price, at) VALUES ('o1', 'vasyan.skin.black', 120, 1)");
  const lk = await routes['POST /vasyan/look']({ env, request: req('/vasyan/look', { skin: 'black', outfit: 'none' }), me: { id: 'o1' } });
  assert.deepEqual([lk.status, lk.skin, lk.outfit], [200, 'black', 'none']);
  const news = await routes['POST /vasyan/guests']({ env, request: req('/vasyan/guests', {}), me: { id: 'o1' } });
  assert.equal(news.status, 200);
  assert.deepEqual(news.guests.map((x) => [x.id, x.pets, x.treats.length]), [['f1', 1, 1]]);

  const off = await setup('0');
  assert.deepEqual(plain(await routes['GET /vasyan/visit']({ env: off.env, request: req('/vasyan/visit?id=o1'), me: { id: 'f1' } })), { status: 200, has: false });
  assert.equal((await routes['POST /vasyan/visit']({ env: off.env, request: req('/vasyan/visit', { id: 'o1', act: 'pet' }), me: { id: 'f1' } })).status, 404);
  assert.deepEqual((await routes['POST /vasyan/guests']({ env: off.env, request: req('/vasyan/guests', {}), me: { id: 'o1' } })).guests, []);
});

// ---------- кошачья дружба ----------
// f1 заводит Васяна (уровень награды): теперь у o1 и f1 — оба Васяна, они друзья
const giveCat = (q, id) => q('INSERT INTO user_level (user_id, xp, level, updated_at) VALUES (?, 0, ?, 1) ON CONFLICT(user_id) DO UPDATE SET level = excluded.level', id, PET_LEVEL);

test('ступени кошачьей дружбы: от «Шипят друг на друга» до «Не разлей вода»', () => {
  assert.deepEqual(PAL.map(([min]) => min), [0, 20, 40, 60, 80]);
  assert.equal(PAL[0][1], 'Шипят друг на друга');
  assert.equal(PAL[4][1], 'Не разлей вода');
  assert.deepEqual([palLevel(0), palLevel(19), palLevel(20), palLevel(79), palLevel(80), palLevel(100)], [0, 0, 1, 3, 4, 4]);
  assert.deepEqual(Object.keys(PAL_ACTS), ['play', 'share', 'groom']);
});

test('встреча котов: у кого нет Васяна — знакомить некого; играть, есть, умываться — раз в день на пару; хозяину — новость', async () => {
  const { env, q } = await setup();
  assert.deepEqual(plain((await visitState(env, 'f1', 'o1', NOW)).pal), { mine: false });
  assert.equal((await palAct(env, 'f1', 'o1', 'play', NOW)).err[0], 403, 'у f1 нет Васяна');
  giveCat(q, 'f1');
  assert.deepEqual(plain((await visitState(env, 'f1', 'o1', NOW)).pal), { mine: true, bond: 0, level: 0, name: 'Шипят друг на друга', done: { play: false, share: false, groom: false } });
  assert.equal((await palAct(env, 'f1', 'o1', 'hug', NOW)).err[0], 400);
  assert.equal((await palAct(env, 's1', 'o1', 'play', NOW)).err[0], 403, 'не друзья');
  const p = await palAct(env, 'f1', 'o1', 'play', NOW);
  assert.ok(p.ok);
  assert.deepEqual(plain(p.state.pal), { mine: true, bond: PAL_ACTS.play, level: 0, name: 'Шипят друг на друга', done: { play: true, share: false, groom: false } });
  const again = await palAct(env, 'f1', 'o1', 'play', NOW + 60e3);
  assert.equal(again.err[0], 409, 'сегодня уже играли');
  assert.equal(again.state.pal.bond, PAL_ACTS.play);
  // пара одна на двоих: в профиле f1 у o1 видно, что сегодня уже играли
  assert.equal((await visitState(env, 'o1', 'f1', NOW)).pal.done.play, true);
  await palAct(env, 'o1', 'f1', 'share', NOW);
  await palAct(env, 'f1', 'o1', 'groom', NOW);
  const all = PAL_ACTS.play + PAL_ACTS.share + PAL_ACTS.groom;
  assert.equal((await visitState(env, 'f1', 'o1', NOW)).pal.bond, all);
  // назавтра — снова можно; растёт до следующей ступени и не выше 100
  const next = await palAct(env, 'f1', 'o1', 'play', NOW + DAY);
  assert.equal(next.state.pal.bond, all + PAL_ACTS.play);
  assert.equal(next.state.pal.level, 1);
  q("UPDATE vasyan_pals SET bond = 98, play_day = NULL");
  assert.equal((await palAct(env, 'f1', 'o1', 'play', NOW + DAY)).state.pal.bond, 100);
  // новости: o1 узнаёт, что Васян f1 приходил (два раза в первый день), f1 — что Васян o1 приходил к нему
  const n1 = await takeNews(env, 'o1', NOW + DAY);
  assert.deepEqual(n1.map((g) => [g.id, g.pals]), [['f1', 4]]);
  assert.deepEqual((await takeNews(env, 'f1', NOW + DAY)).map((g) => [g.id, g.pals]), [['o1', 1]]);
});

test('встреча котов: два «Поиграть» разом — засчитан один', async () => {
  const { env, q } = await setup();
  giveCat(q, 'f1');
  const [a, b] = await Promise.all([palAct(env, 'f1', 'o1', 'play', NOW), palAct(env, 'f1', 'o1', 'play', NOW)]);
  assert.deepEqual([!!a.ok, !!b.ok].sort(), [false, true]);
  assert.equal((await visitState(env, 'f1', 'o1', NOW)).pal.bond, PAL_ACTS.play);
});

test('встреча котов: отказанный запрос новость хозяину не пишет — ни повтор в ту же миллисекунду, ни встречный', async () => {
  const { env, q } = await setup();
  giveCat(q, 'f1');
  await Promise.all([palAct(env, 'f1', 'o1', 'play', NOW), palAct(env, 'f1', 'o1', 'play', NOW)]);
  assert.deepEqual((await takeNews(env, 'o1', NOW)).map((g) => [g.id, g.pals]), [['f1', 1]], 'одна встреча — одна новость');
  // в ту же миллисекунду o1 в профиле f1 жмёт то же самое: пара уже играла — ему отказ, а f1 новость не приходит
  const [a, b] = await Promise.all([palAct(env, 'f1', 'o1', 'share', NOW), palAct(env, 'o1', 'f1', 'share', NOW)]);
  assert.deepEqual([!!a.ok, !!b.ok], [true, false]);
  assert.deepEqual((await takeNews(env, 'f1', NOW)).map((g) => [g.id, g.pals]), []);
  assert.deepEqual((await takeNews(env, 'o1', NOW)).map((g) => [g.id, g.pals]), [['f1', 1]]);
});

test('Васян сам ходит в гости: два запроса разом — один поход, дружба выросла один раз, новость одна', async () => {
  const { env, q } = await setup();
  giveCat(q, 'f1');
  const [a, b] = await Promise.all([palWalk(env, 'f1', NOW), palWalk(env, 'f1', NOW)]);
  assert.deepEqual([a.ok, b.ok].sort(), [false, true]);
  assert.equal((await visitState(env, 'f1', 'o1', NOW)).pal.bond, PAL_WALK);
  assert.deepEqual((await takeNews(env, 'o1', NOW)).map((g) => [g.id, g.pals]), [['f1', 1]]);
});

test('Васян сам ходит в гости: раз в день, к Васяну друга; идти не к кому или своего нет — нет', async () => {
  const { env, q } = await setup();
  assert.deepEqual(plain(await palWalk(env, 'f1', NOW)), { ok: false, none: true }, 'у f1 нет Васяна');
  giveCat(q, 'f1');
  // у f1 друзья: o1 (Васян есть), n1 (нет), b1 (заблокирован), g1 (ушёл) — пойдёт только к o1
  const w = await palWalk(env, 'f1', NOW);
  assert.deepEqual(plain(w), { ok: true, friend: { id: 'o1', name: 'Вася', handle: 'vasya' }, bond: PAL_WALK, level: 0 });
  assert.deepEqual(plain(await palWalk(env, 'f1', NOW + 3600e3)), { ok: false, already: true });
  assert.deepEqual((await takeNews(env, 'o1', NOW)).map((g) => [g.id, g.pals]), [['f1', 1]], 'хозяину — новость');
  assert.equal((await palWalk(env, 'f1', NOW + DAY)).bond, PAL_WALK * 2, 'назавтра — снова');
  // у s1 Васян есть, а друзей с Васяном нет
  giveCat(q, 's1');
  assert.deepEqual(plain(await palWalk(env, 's1', NOW)), { ok: false, none: true });
});

test('с кем дружит Васян: только друзья, от самых близких; разошлись — из списка пропадает', async () => {
  const { env, q } = await setup();
  giveCat(q, 'f1'); giveCat(q, 'f2');
  await palAct(env, 'f1', 'o1', 'play', NOW);
  await palAct(env, 'f2', 'o1', 'play', NOW); await palAct(env, 'f2', 'o1', 'share', NOW);
  assert.deepEqual((await palsOf(env, 'o1')).map((p) => [p.id, p.bond, p.level]), [['f2', PAL_ACTS.play + PAL_ACTS.share, 0], ['f1', PAL_ACTS.play, 0]]);
  assert.deepEqual((await palsOf(env, 'f1')).map((p) => [p.id, p.handle]), [['o1', 'vasya']]);
  q("DELETE FROM friendships WHERE a = 'f2' AND b = 'o1'");
  assert.deepEqual((await palsOf(env, 'o1')).map((p) => p.id), ['f1']);
});

test('адреса кошачьей дружбы: POST /vasyan/visit (play/share/groom), POST /vasyan/pals/walk, GET /vasyan/pals', async () => {
  const { env, q } = await setup();
  giveCat(q, 'f1');
  const routes = makeVasyanVisitRoutes({ json: (o, status = 200) => ({ status, ...o }), fail: (status, error) => ({ status, error }), readBody: async (r) => r.body || {},
    burst: () => false, adminCandidate: () => false, isAdmin: async () => false });
  const req = (path, body) => ({ url: 'https://casualhub.test/api' + path, body });
  const p = await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'groom' }), me: { id: 'f1' } });
  assert.deepEqual([p.status, p.act, p.pal.bond, p.pal.done.groom], [200, 'groom', PAL_ACTS.groom, true]);
  assert.equal((await routes['POST /vasyan/visit']({ env, request: req('/vasyan/visit', { id: 'o1', act: 'groom' }), me: { id: 'f1' } })).status, 409);
  const w = await routes['POST /vasyan/pals/walk']({ env, request: req('/vasyan/pals/walk', {}), me: { id: 'f1' } });
  assert.deepEqual([w.status, w.ok, w.friend.id], [200, true, 'o1']);
  const list = await routes['GET /vasyan/pals']({ env, request: req('/vasyan/pals'), me: { id: 'o1' } });
  assert.deepEqual(list.pals.map((x) => [x.id, x.bond]), [['f1', PAL_ACTS.groom + PAL_WALK]]);
  assert.deepEqual(list.levels.map((l) => l.min), [0, 20, 40, 60, 80]);
  const off = await setup('0');
  assert.deepEqual((await routes['GET /vasyan/pals']({ env: off.env, request: req('/vasyan/pals'), me: { id: 'o1' } })).pals, []);
  assert.equal((await routes['POST /vasyan/pals/walk']({ env: off.env, request: req('/vasyan/pals/walk', {}), me: { id: 'o1' } })).ok, false);
});
