// «Итоги недели»: кто что оценил за 7 дней, самая спорная оценка, лидер по опыту; «только я» и примеры не попадают.
// node --test tests/weekly.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { weeklyDigest, SPREAD_MIN } from '../functions/_lib/weekly.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    exec() { return { results: db.prepare(sql).all(...args), meta: {} }; },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, banned INTEGER);
    CREATE TABLE user_level (user_id TEXT PRIMARY KEY, prefs TEXT);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT);
    CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE xp_log (user_id TEXT, kind TEXT, ref TEXT, xp INTEGER, day TEXT, peer TEXT, at INTEGER, gone INTEGER DEFAULT 0);`);
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (l) => l.map((s) => s.exec()) };
}
const NOW = Date.UTC(2026, 11, 10, 12, 0), DAY = 864e5;
const rate = (id, name, total, ago, extra = {}) => ({ id, name, total, scores: [{ id: 'a', v: total }], createdAt: new Date(NOW - ago * DAY).toISOString(), catName: 'Фильмы', ...extra });

test('итоги недели: оценки друзей, спорная, лидер', async () => {
  const env = { DB: fakeD1() }, d = env.DB.raw;
  d.exec(`INSERT INTO users (id, username) VALUES ('me','Я'),('f1','Аня'),('f2','Боря'),('f3','Вася'); INSERT INTO friendships VALUES ('me','f1','accepted'),('f2','me','accepted'),('me','f3','pending')`);
  const put = (id, list) => d.prepare('INSERT INTO shelves VALUES (?, ?)').run(id, JSON.stringify({ ratings: list }));
  put('me', [rate('m1', 'Дюна', 9, 30)]);
  put('f1', [rate('a1', 'Дюна', 3, 1), rate('a2', 'Сталкер', 10, 2), rate('a3', 'Старое', 5, 20), rate('a4', 'Тайное', 8, 1, { vis: 'private' }), rate('a5', 'Пример', 8, 1, { example: true })]);
  put('f2', [rate('b1', 'Сталкер', 9, 3)]);
  put('f3', [rate('c1', 'Чужой', 9, 1)]);
  d.exec(`INSERT INTO xp_log VALUES ('f1','rate','x',40,'d',NULL,${NOW - DAY},0),('f2','rate','y',90,'d',NULL,${NOW - DAY},0),('f2','rate','z',500,'d',NULL,${NOW - 9 * DAY},0),('f1','rate','w',900,'d',NULL,${NOW - DAY},1)`);
  const w = await weeklyDigest(env, 'me', NOW);
  assert.deepEqual(w.friends.map((f) => [f.username, f.n]), [['Аня', 2], ['Боря', 1]]);
  assert.ok(!JSON.stringify(w).includes('Тайное') && !JSON.stringify(w).includes('Пример') && !JSON.stringify(w).includes('Чужой') && !JSON.stringify(w).includes('Старое'));
  assert.equal(w.hot.name, 'Дюна');
  assert.equal(w.hot.spread, 6);
  assert.ok(w.hot.spread >= SPREAD_MIN);
  assert.deepEqual(w.hot.scores.map((s) => [s.me, s.total]), [[true, 9], [false, 3]]);
  assert.deepEqual([w.leader.username, w.leader.xp], ['Боря', 90]);
});

test('без друзей — пусто, без спорных — hot null', async () => {
  const env = { DB: fakeD1() };
  assert.equal((await weeklyDigest(env, 'me', NOW)).nofriends, true);
  env.DB.raw.exec(`INSERT INTO friendships VALUES ('me','f1','accepted'); INSERT INTO users (id, username) VALUES ('f1','Аня')`);
  env.DB.raw.prepare('INSERT INTO shelves VALUES (?, ?)').run('f1', JSON.stringify([rate('a', 'Дюна', 8, 1)]));
  const w = await weeklyDigest(env, 'me', NOW);
  assert.equal(w.hot, null); assert.equal(w.leader, null); assert.equal(w.friends[0].n, 1);
});

test('лидер: не скрывшие «Рейтинг» или уровень; заблокированных друзей в итогах нет; свой опыт виден', async () => {
  const env = { DB: fakeD1() }, d = env.DB.raw;
  d.exec(`INSERT INTO users (id, username, banned) VALUES ('me','Я',0),('a','А',0),('b','Б',0),('c','В',1),('e','Г',0);
    INSERT INTO friendships VALUES ('me','a','accepted'),('me','b','accepted'),('me','c','accepted'),('me','e','accepted');
    INSERT INTO user_level VALUES ('me','{"hideBoard":true}'),('a','{"hideBoard":true}'),('b','{"hideLevel":true}')`);
  const xp = (id, n) => d.prepare("INSERT INTO xp_log VALUES (?, 'rate', 'r', ?, 'd', NULL, ?, 0)").run(id, n, NOW - DAY);
  xp('a', 500); xp('b', 400); xp('c', 300); xp('e', 50);
  d.prepare('INSERT INTO shelves VALUES (?, ?)').run('c', JSON.stringify([rate('z', 'Дюна', 8, 1)]));
  const w = await weeklyDigest(env, 'me', NOW);
  assert.deepEqual([w.leader.id, w.leader.xp, w.friends.length], ['e', 50, 0]);
  xp('me', 100);
  assert.equal((await weeklyDigest(env, 'me', NOW)).leader.id, 'me');
});
