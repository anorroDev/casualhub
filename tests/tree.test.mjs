// «Ёлка» в профиле: игрушки друзей с пожеланиями и подарками рофланами, всё открывается в новогоднюю ночь письмами
// в «Почту». node --test tests/tree.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { TREE, TOYS, GIFTS, WISH_MAX, lockAt, treeId, treePhase, cleanWish, treeState, hang, take, drop, makeTreeRoutes } from '../functions/_lib/tree.js';
import { ensureLevels } from '../functions/_lib/levels.js';
import { ensureShop, shopState } from '../functions/_lib/shop.js';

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
const DEC5 = Date.UTC(2026, 11, 5, 12); // 5 декабря, 14:00 по Киеву
const NY = TREE.ny;
const plain = (v) => JSON.parse(JSON.stringify(v));

// o1 — хозяин ёлки; f1, f2 — его друзья; s1 — заявка не принята; b1 — друг o1, но заблокирован (его ёлки нет, его игрушек не видно)
// рофланы: f1 — 100 (1000 опыта), f2 — 30 (300 опыта)
async function setup() {
  const env = { DB: fakeD1(), LEVELS: '1' };
  const db = env.DB.raw;
  await ensureLevels(env);
  await ensureShop(env);
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  for (const [id, name, handle, banned] of [['o1', 'Вася', 'vasya', 0], ['f1', 'Боря', 'borya', 0], ['f2', 'Вика', 'vika', 0], ['s1', 'Чужой', 'stranger', 0], ['b1', 'Бан', 'banned', 1]]) {
    q('INSERT INTO users (id, username, uname, created_at, banned) VALUES (?, ?, ?, 1, ?)', id, name, handle, banned);
  }
  for (const [a, b, st] of [['f1', 'o1', 'accepted'], ['f2', 'o1', 'accepted'], ['o1', 's1', 'pending'], ['b1', 'o1', 'accepted']]) q('INSERT INTO friendships (a, b, status) VALUES (?, ?, ?)', a, b, st);
  for (const [id, xp] of [['f1', 1000], ['f2', 300]]) q('INSERT INTO user_level (user_id, xp, level, updated_at) VALUES (?, ?, 3, 1)', id, xp);
  return { env, db, q };
}
const balance = async (env, id) => (await shopState(env, id, DEC5)).balance;
// «Почта» хозяина с заглушками помощников API (как в levels.test.mjs)
async function mail(env) {
  const { makeLevelsRoutes } = await import('../functions/_lib/levels-api.js');
  return makeLevelsRoutes({
    json: (o) => o, fail: (status, message) => ({ status, message }), readBody: async (r) => (r && r.body) || {},
    adminActive: async () => true, isAdmin: async () => false, adminCandidate: () => false, adminLog: async () => {},
    poke: async () => {}, pokeAll: async () => {}, markNews: () => {}, getAnnounce: async () => null, setAnnounce: async () => {},
  });
}
async function atTime(t, fn) {
  const real = Date.now;
  Date.now = () => t;
  try { return await fn(); } finally { Date.now = real; }
}

test('ёлка стоит с 1 декабря по 10 января по Киеву; за минуту до Нового года закрывается, в полночь открывается', () => {
  assert.equal(new Date(NY).toLocaleString('ru-RU', { timeZone: 'Europe/Kiev' }), '01.01.2027, 00:00:00');
  assert.equal(treePhase(Date.UTC(2026, 10, 30, 21, 59)), 'off', '30 ноября, 23:59 по Киеву');
  assert.equal(treePhase(Date.UTC(2026, 10, 30, 22, 0)), 'open', '1 декабря, 00:00 по Киеву');
  assert.equal(treePhase(DEC5), 'open');
  assert.equal(treePhase(lockAt() - 1), 'open');
  assert.equal(treePhase(lockAt()), 'lock');
  assert.equal(treePhase(NY - 1), 'lock');
  assert.equal(treePhase(NY), 'ny');
  assert.equal(treePhase(Date.UTC(2027, 0, 10, 21, 59)), 'ny', '10 января, 23:59 по Киеву');
  assert.equal(treePhase(Date.UTC(2027, 0, 10, 22, 0)), 'off', '11 января');
  assert.equal(lockAt(), NY - 60e3);
});

test('пожелание — одной строкой без невидимых символов; игрушки и подарки — постоянные списки', () => {
  assert.equal(cleanWish('  С   Новым\n\nгодом!​\u0007 '), 'С Новым годом!');
  assert.equal(cleanWish(null), '');
  assert.deepEqual(GIFTS, [0, 10, 25, 50, 100]);
  assert.equal(TOYS.length, 8);
  assert.equal(new Set(TOYS).size, TOYS.length);
});

test('ёлку видят хозяин и друзья; чужим, по заявке и у заблокированного — нет; вне сезона — off', async () => {
  const { env } = await setup();
  const own = await treeState(env, 'o1', 'o1', DEC5);
  assert.equal(own.phase, 'open');
  assert.equal(own.mine, true);
  assert.deepEqual(own.toys, []);
  assert.equal((await treeState(env, 'f1', 'o1', DEC5)).mine, false);
  assert.equal((await treeState(env, 's1', 'o1', DEC5)).err[0], 403, 'заявка не принята');
  assert.equal((await treeState(env, 'o1', 's1', DEC5)).err[0], 403);
  assert.equal((await treeState(env, 'o1', 'b1', DEC5)).err[0], 404, 'заблокированный');
  assert.deepEqual(await treeState(env, 'f1', 'o1', Date.UTC(2027, 0, 20)), { phase: 'off' });
});

test('игрушка с пожеланием: хозяин до Нового года видит, кто повесил, но не текст; даритель видит своё; другой друг — только кто', async () => {
  const { env } = await setup();
  const r = await hang(env, 'f1', 'o1', { toy: 'star', wish: 'С Новым годом!', gift: 0 }, DEC5);
  assert.ok(r.ok, JSON.stringify(r.err));
  assert.deepEqual(plain(r.state.toys), [{ id: 'f1', name: 'Боря', handle: 'borya', toy: 'star', gift: false, me: true, wish: 'С Новым годом!', amount: 0 }]);
  const owner = await treeState(env, 'o1', 'o1', DEC5);
  assert.deepEqual(plain(owner.toys), [{ id: 'f1', name: 'Боря', handle: 'borya', toy: 'star', gift: false, me: false }], 'текст — только в новогоднюю ночь');
  const other = await treeState(env, 'f2', 'o1', DEC5);
  assert.deepEqual(plain(other.toys), [{ id: 'f1', name: 'Боря', handle: 'borya', toy: 'star', gift: false, me: false }]);
  // после Нового года хозяин видит всё, а друг — всё так же только своё
  const ny = await treeState(env, 'o1', 'o1', NY + 1000);
  assert.equal(ny.toys[0].wish, 'С Новым годом!');
  assert.equal((await treeState(env, 'f2', 'o1', NY + 1000)).toys[0].wish, undefined);
});

test('игрушки — в порядке, в каком их повесили; правка не двигает игрушку; игрушки заблокированных не видны', async () => {
  const { env, q } = await setup();
  await hang(env, 'f2', 'o1', { toy: 'ball', wish: '', gift: 0 }, DEC5);
  await hang(env, 'f1', 'o1', { toy: 'fish', wish: 'мяу', gift: 0 }, DEC5 + 1000);
  await hang(env, 'f2', 'o1', { toy: 'cuke', wish: 'огурец тебе', gift: 0 }, DEC5 + 2000);
  assert.deepEqual((await treeState(env, 'o1', 'o1', DEC5 + 3000)).toys.map((t) => [t.id, t.toy]), [['f2', 'cuke'], ['f1', 'fish']]);
  q('UPDATE users SET banned = 1 WHERE id = ?', 'f2');
  assert.deepEqual((await treeState(env, 'o1', 'o1', DEC5 + 3000)).toys.map((t) => t.id), ['f1']);
});

test('повесить нельзя: себе, чужому, без игрушки, с длинным пожеланием, с подарком не из списка, после 23:59', async () => {
  const { env } = await setup();
  assert.equal((await hang(env, 'o1', 'o1', { toy: 'ball' }, DEC5)).err[0], 400);
  assert.equal((await hang(env, 's1', 'o1', { toy: 'ball' }, DEC5)).err[0], 403);
  assert.equal((await hang(env, 'f1', 'o1', { toy: 'tank' }, DEC5)).err[0], 400);
  assert.equal((await hang(env, 'f1', 'o1', { toy: 'ball', wish: 'я'.repeat(WISH_MAX + 1) }, DEC5)).err[0], 400);
  assert.ok((await hang(env, 'f1', 'o1', { toy: 'ball', wish: '🎄'.repeat(WISH_MAX) }, DEC5)).ok, 'знак — это буква, а не половинка эмодзи');
  assert.equal((await hang(env, 'f1', 'o1', { toy: 'ball', gift: 7 }, DEC5)).err[0], 400);
  assert.equal((await hang(env, 'f2', 'o1', { toy: 'ball' }, lockAt())).err[0], 409, 'последняя минута года');
  assert.equal((await hang(env, 'f2', 'o1', { toy: 'ball' }, NY)).err[0], 409);
  assert.equal((await take(env, 'f1', 'o1', lockAt())).err[0], 409);
  assert.equal((await drop(env, 'o1', 'f1', NY)).err[0], 409);
});

test('подарок: рофланы списываются сразу; не хватает — не пишется ничего; поменял сумму или убрал — разница вернулась', async () => {
  const { env, db } = await setup();
  assert.equal(await balance(env, 'f2'), 30);
  const no = await hang(env, 'f2', 'o1', { toy: 'bell', wish: 'Держи!', gift: 50 }, DEC5);
  assert.equal(no.err[0], 409);
  assert.match(no.err[1], /есть 30/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tree_toys').get().n, 0, 'ни игрушки, ни письма — всё или ничего');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE kind = 'tree'").get().n, 0);
  assert.equal(await balance(env, 'f2'), 30);

  assert.ok((await hang(env, 'f2', 'o1', { toy: 'bell', wish: 'Держи!', gift: 25 }, DEC5)).ok);
  assert.equal(await balance(env, 'f2'), 5);
  const row = db.prepare('SELECT user_id, delta, reason, by_id FROM shop_log WHERE id = ?').get(treeId('o1', 'f2'));
  assert.deepEqual(plain(row), { user_id: 'f2', delta: -25, reason: 'tree', by_id: 'o1' });
  // больше нельзя: 25 уже под ёлкой, ещё 5 на руках — на 50 не хватает, игрушка и пожелание остались прежними
  const more = await hang(env, 'f2', 'o1', { toy: 'star', wish: 'Другое', gift: 50 }, DEC5);
  assert.equal(more.err[0], 409);
  assert.match(more.err[1], /есть 30/);
  assert.deepEqual(plain(db.prepare('SELECT toy, wish, gift FROM tree_toys').get()), { toy: 'bell', wish: 'Держи!', gift: 25 });
  // меньше — разница вернулась; без подарка — вернулось всё, строки журнала нет
  assert.ok((await hang(env, 'f2', 'o1', { toy: 'bell', wish: 'Держи!', gift: 10 }, DEC5)).ok);
  assert.equal(await balance(env, 'f2'), 20);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shop_log WHERE user_id = ?').get('f2').n, 1, 'строка подарка одна');
  assert.ok((await hang(env, 'f2', 'o1', { toy: 'bell', wish: 'Держи!', gift: 0 }, DEC5)).ok);
  assert.equal(await balance(env, 'f2'), 30);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shop_log').get().n, 0);
  // траты под ёлку — «потрачено», а не минус в подарках: «Как заработать» сходится с балансом
  await hang(env, 'f2', 'o1', { toy: 'bell', wish: '', gift: 10 }, DEC5);
  const st = await shopState(env, 'f2', DEC5);
  assert.equal(st.spent, 10);
  assert.equal(st.gifts, 0);
  assert.equal(st.earned.total + st.gifts - st.spent, st.balance);
});

test('снять игрушку: даритель — свою, хозяин — любую; подарок возвращается дарителю, письма нет', async () => {
  const { env, db } = await setup();
  await hang(env, 'f1', 'o1', { toy: 'fish', wish: 'Привет', gift: 50 }, DEC5);
  await hang(env, 'f2', 'o1', { toy: 'ball', wish: 'Пока', gift: 10 }, DEC5);
  assert.equal(await balance(env, 'f1'), 50);
  const t = await take(env, 'f1', 'o1', DEC5);
  assert.ok(t.ok);
  assert.deepEqual(t.state.toys.map((x) => x.id), ['f2']);
  assert.equal(await balance(env, 'f1'), 100);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM gifts WHERE id = ?').get(treeId('o1', 'f1')).n, 0);
  // хозяин снимает игрушку f2: f2 получает подарок назад, чужие строки журнала не трогаются
  assert.equal((await drop(env, 'f1', 'f2', DEC5)).ok, true, 'f1 может «снять» только со своей ёлки — там игрушки f2 нет');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tree_toys').get().n, 1);
  const d = await drop(env, 'o1', 'f2', DEC5);
  assert.ok(d.ok);
  assert.deepEqual(d.state.toys, []);
  assert.equal(await balance(env, 'f2'), 30);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE kind = 'tree'").get().n, 0);
});

test('письма приходят в «Почту» в новогоднюю ночь: до неё их нет и забрать нельзя, после — пожелание и подарок рофланами', async () => {
  const { env, db } = await setup();
  await hang(env, 'f1', 'o1', { toy: 'star', wish: 'Счастья!', gift: 50 }, DEC5);
  await hang(env, 'f2', 'o1', { toy: 'flake', wish: 'Снега!', gift: 0 }, DEC5 + 1000);
  await hang(env, 'f2', 's1', { toy: 'flake' }, DEC5); // не друг — не повесилась
  // игрушка без пожелания и подарка — без письма
  db.prepare("INSERT INTO users (id, username, uname, created_at, banned) VALUES ('f3', 'Тихий', 'quiet', 1, 0)").run();
  db.prepare("INSERT INTO friendships (a, b, status) VALUES ('f3', 'o1', 'accepted')").run();
  await hang(env, 'f3', 'o1', { toy: 'mandarin' }, DEC5);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE kind = 'tree'").get().n, 2);

  const routes = await mail(env);
  const me = { id: 'o1' };
  const inbox = (t) => atTime(t, () => routes['GET /levels/mail']({ env, me }));
  const claim = (t, id) => atTime(t, () => routes['POST /levels/mail/claim']({ env, request: { body: { id } }, me }));
  assert.equal((await inbox(lockAt())).items.filter((g) => g.kind === 'tree').length, 0, 'до полуночи писем нет');
  assert.equal((await claim(lockAt(), treeId('o1', 'f1'))).status, 404, 'и забрать нельзя');
  const { mailUnread } = await import('../functions/_lib/levels-api.js');
  assert.equal(await atTime(lockAt(), () => mailUnread(env, 'o1')), 1, '31 декабря — только подарок дня новогоднего календаря');

  const got = (await inbox(NY)).items.filter((g) => g.kind === 'tree').map((g) => [g.title, g.body, g.xp, g.at]).sort();
  assert.deepEqual(got, [['Пожелание с ёлки от @vika', 'Снега!', 0, NY], ['Подарок с ёлки от @borya', 'Счастья!', 50, NY]].sort());
  assert.equal(await atTime(NY, () => mailUnread(env, 'o1')), 2, 'два новых письма (календарь кончился вместе с декабрём)');

  assert.equal(await balance(env, 'o1'), 0);
  const c = await claim(NY + 5000, treeId('o1', 'f1'));
  assert.equal(c.roflans, 50);
  assert.equal(await balance(env, 'o1'), 50);
  assert.equal(db.prepare('SELECT reason FROM shop_log WHERE user_id = ?').get('o1').reason, 'tree');
  assert.equal((await claim(NY + 6000, treeId('o1', 'f1'))).status, 409, 'второй раз — нет');
  assert.equal((await claim(NY + 6000, treeId('o1', 'f2'))).status, 400, 'в пожелании без подарка забирать нечего');
  // у дарителя рофланы ушли один раз, у хозяина пришли один раз
  assert.equal(await balance(env, 'f1'), 50);
});

test('адреса: GET /tree (своя и друга, wallet — баланс), POST /tree hang/take/drop; при LEVELS=0 ёлки нет', async () => {
  const { env } = await setup();
  const routes = makeTreeRoutes({ json: (o, status = 200) => ({ status, ...o }), fail: (status, error) => ({ status, error }), readBody: async (r) => r.body || {},
    burst: () => false, adminCandidate: () => false, isAdmin: async () => false });
  const get = (me, q = '') => atTime(DEC5, () => routes['GET /tree']({ env, request: { url: 'https://x/api/tree' + q }, me: { id: me } }));
  const post = (me, body) => atTime(DEC5, () => routes['POST /tree']({ env, request: { body }, me: { id: me } }));
  assert.equal((await get('o1')).mine, true);
  const f = await get('f1', '?id=o1&wallet=1');
  assert.equal(f.mine, false);
  assert.equal(f.balance, 100);
  assert.equal((await get('o1', '?id=o1&wallet=1')).balance, undefined, 'своей ёлке баланс не нужен');
  assert.equal((await get('s1', '?id=o1')).status, 403);
  const h = await post('f1', { act: 'hang', id: 'o1', toy: 'ball', wish: 'Ура', gift: 10 });
  assert.equal(h.ok, true);
  assert.equal(h.balance, 90);
  assert.equal(h.toys[0].amount, 10);
  const bad = await post('f2', { act: 'hang', id: 'o1', toy: 'ball', gift: 50 });
  assert.equal(bad.status, 409);
  assert.equal(bad.state.balance, 30, 'с ошибкой приходит и ёлка как есть, с балансом');
  assert.deepEqual(bad.state.toys.map((t) => t.id), ['f1']);
  assert.equal((await post('o1', { act: 'drop', from: 'f1' })).toys.length, 0);
  assert.equal((await post('f1', { act: 'take', id: 'o1' })).ok, true, 'снять уже снятое — не ошибка');
  assert.equal((await post('f1', { act: 'nope' })).status, 400);
  const off = { ...env, LEVELS: '0' };
  assert.deepEqual(await atTime(DEC5, () => routes['GET /tree']({ env: off, request: { url: 'https://x/api/tree' }, me: { id: 'o1' } })), { status: 200, phase: 'off' });
});

test('убрали из друзей до Нового года: игрушки друг у друга сняты, подарок вернулся дарителю, писем нет; с 23:59 — не трогаем', async () => {
  const { env, db } = await setup();
  await hang(env, 'f1', 'o1', { toy: 'star', wish: 'Счастья!', gift: 50 }, DEC5);
  await hang(env, 'o1', 'f1', { toy: 'bell', wish: 'И тебе!' }, DEC5);
  await hang(env, 'f2', 'o1', { toy: 'flake', wish: 'Снега!', gift: 10 }, DEC5);
  assert.equal(await balance(env, 'f1'), 50);
  const { unfriended } = await import('../functions/_lib/tree.js');
  assert.equal(await unfriended(env, 'o1', 'f1', lockAt()), false, 'в последнюю минуту года ёлку уже не трогаем');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tree_toys').get().n, 3);
  assert.equal(await unfriended(env, 'o1', 'f1', DEC5 + 5000), true);
  assert.equal(await balance(env, 'f1'), 100, 'подарок вернулся дарителю');
  assert.deepEqual(db.prepare('SELECT owner_id, from_id FROM tree_toys').all().map((r) => [r.owner_id, r.from_id]), [['o1', 'f2']], 'чужие игрушки на месте');
  assert.deepEqual(db.prepare("SELECT id FROM gifts WHERE kind = 'tree'").all().map((r) => r.id), [treeId('o1', 'f2')], 'писем бывших друзей друг другу нет');
  assert.equal(await balance(env, 'f2'), 20);
});

test('убрали из друзей при выключенных уровнях: ёлки нет — таблицы уровней, магазина и ёлки не создаются', async () => {
  const env = { DB: fakeD1(), LEVELS: '0' };
  const { unfriended } = await import('../functions/_lib/tree.js');
  assert.equal(await unfriended(env, 'a1', 'b1', DEC5), false);
  const made = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('xp_log', 'shop_log', 'gifts', 'tree_toys')").all();
  assert.deepEqual(made, []);
});

// весь API через onRequest (как tests/api.test.mjs): конец дружбы и удаление аккаунта
async function site() {
  const mod = await import(new URL(`../functions/api/%5B%5Bpath%5D%5D.js?tree=${Math.random()}`, import.meta.url).href);
  const env = { DB: fakeD1(), LEVELS: '1' };
  env.DB.raw.exec('DROP TABLE users; DROP TABLE friendships;'); // эти таблицы API создаёт сам
  const call = async (method, path, { token, body } = {}) => {
    const headers = { 'CF-Connecting-IP': '10.0.0.1' };
    if (token) headers.authorization = 'Bearer ' + token;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const request = new Request('https://casualhub.test/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const res = await mod.onRequest({ request, env, params: { path: path.split('?')[0].split('/').filter(Boolean) }, waitUntil: () => {} });
    let data = null;
    try { data = JSON.parse(await res.text()); } catch (e) {}
    return { status: res.status, data };
  };
  const join = async (handle) => {
    const pass = 'пароль-' + handle + '-1';
    const r = await call('POST', '/register', { body: { username: handle, handle, password: pass, email: handle + '@mail.test' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return { id: r.data.user.id, token: r.data.token, pass, handle };
  };
  const friends = async (a, b) => {
    assert.equal((await call('POST', '/friends/request', { token: a.token, body: { handle: b.handle } })).status, 200);
    assert.equal((await call('POST', '/friends/accept', { token: b.token, body: { userId: a.id } })).status, 200);
  };
  const roflans = async (u) => (await shopState(env, u.id, Date.now())).balance;
  const rich = (u, xp) => env.DB.raw.prepare('INSERT INTO user_level (user_id, xp, level, updated_at) VALUES (?1, ?2, 3, 1) ON CONFLICT(user_id) DO UPDATE SET xp = ?2').run(u.id, xp);
  return { env, db: env.DB.raw, call, join, friends, roflans, rich };
}

test('POST /friends/remove: подарок под ёлкой бывшего друга возвращается, игрушка и письмо уходят', async () => {
  await atTime(DEC5, async () => {
    const s = await site();
    const a = await s.join('alice'), b = await s.join('bobby');
    await s.friends(a, b);
    assert.equal((await s.call('GET', '/levels/me', { token: a.token })).status, 200);
    s.rich(a, 5000);
    const before = await s.roflans(a);
    assert.ok(before >= 100, 'на подарок хватает: ' + before);
    const h = await s.call('POST', '/tree', { token: a.token, body: { act: 'hang', id: b.id, toy: 'star', wish: 'Привет', gift: 100 } });
    assert.equal(h.status, 200, JSON.stringify(h.data));
    assert.equal(await s.roflans(a), before - 100);
    // списанное — по журналу магазина: опыт за дружбу, убранную в первую неделю, снимается, и баланс меняется и от этого
    const spent = () => s.db.prepare('SELECT COALESCE(SUM(delta), 0) AS n FROM shop_log WHERE user_id = ?').get(a.id).n;
    assert.equal(spent(), -100);
    // хозяин ёлки убирает дарителя из друзей: тот ёлку больше не видит и сам подарок не заберёт
    assert.equal((await s.call('POST', '/friends/remove', { token: b.token, body: { userId: a.id } })).status, 200);
    assert.equal((await s.call('GET', '/tree?id=' + b.id, { token: a.token })).status, 403);
    assert.equal(spent(), 0, 'рофланы вернулись');
    assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM tree_toys').get().n, 0);
    assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE kind = 'tree'").get().n, 0);
  });
});

test('удаление аккаунта хозяина ёлки: незабранный подарок возвращается дарителю, забранный — нет; игрушек и писем не остаётся', async () => {
  const s = await atTime(DEC5, () => site());
  const [o, g1, g2, b1, b2] = await atTime(DEC5, async () => {
    const o = await s.join('owner'), g1 = await s.join('giver1'), g2 = await s.join('giver2');
    await s.friends(g1, o); await s.friends(g2, o);
    assert.equal((await s.call('GET', '/levels/me', { token: g1.token })).status, 200);
    s.rich(g1, 5000); s.rich(g2, 5000);
    const was = [await s.roflans(g1), await s.roflans(g2)];
    for (const g of [g1, g2]) assert.equal((await s.call('POST', '/tree', { token: g.token, body: { act: 'hang', id: o.id, toy: 'ball', wish: 'С НГ', gift: 50 } })).status, 200);
    return [o, g1, g2, ...was];
  });
  await atTime(NY + 36e5, async () => {
    const c = await s.call('POST', '/levels/mail/claim', { token: o.token, body: { id: treeId(o.id, g1.id) } });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(c.data.roflans, 50);
    const r = await s.call('POST', '/account/delete', { token: o.token, body: { password: o.pass, confirm: '@owner' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(await s.roflans(g1), b1 - 50, 'этот подарок хозяин успел забрать');
    assert.equal(await s.roflans(g2), b2, 'а этот — нет: вернулся');
    assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM tree_toys').get().n, 0);
    assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE kind = 'tree'").get().n, 0);
  });
});

// страница: /tree.js в песочнице без браузера — только расчёт таймера «перечитать ёлку»
test('страница: таймер до 23:59 и полуночи — не длиннее 12 часов, после срока — пара секунд, часы спешат — раз в минуту', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const el = () => ({ setAttribute() {}, addEventListener() {}, style: {}, firstChild: {}, classList: { add() {}, remove() {} } });
  const win = {
    location: { pathname: '/profile/' }, innerWidth: 1200, CasualUtil: { esc: (s) => String(s) },
    matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null }, addEventListener() {},
    document: { readyState: 'complete', createElement: el, addEventListener() {}, getElementById: () => null, head: { appendChild() {} } },
    setTimeout, clearTimeout, MutationObserver: class { observe() {} },
  };
  win.window = win;
  vm.runInNewContext(readFileSync(new URL('../tree.js', import.meta.url), 'utf8'), win);
  const { nyDelay } = win.CasualTree;
  const s = (phase) => ({ phase, lock: lockAt(), ny: NY });
  assert.equal(nyDelay(s('ny'), NY + 1), 0, 'после Нового года ждать нечего');
  assert.equal(nyDelay(s('open'), DEC5), 12 * 36e5, 'до срока далеко — заглянуть через 12 часов, а не забыть про него');
  assert.equal(nyDelay(s('open'), lockAt() - 10e3, 0.5), 10e3 + 1500 + 1500, 'срок близко — сразу после него');
  assert.equal(nyDelay(s('lock'), NY - 30e3, 0), 30e3 + 1500);
  // часы устройства спешат: по ним 23:59 уже было, а сервер отвечает «open» — не спрашивать его каждые три секунды
  assert.equal(nyDelay(s('open'), lockAt() + 5 * 60e3), 60e3);
  assert.equal(nyDelay(s('lock'), NY + 5000), 60e3);
});
