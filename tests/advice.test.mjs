// «Посоветовать другу»: только своя видимая оценка и только друзьям; скрытое потом пропадает и из советов
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adviceRatings, makeAdviceRoutes } from '../functions/_lib/advice.js';
import { DatabaseSync } from 'node:sqlite';
import { ADVICE_SCHEMA } from '../functions/_lib/advice.js';

// вид D1 поверх SQLite в памяти
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

function world() {
  const DB = fakeD1(), db = DB.raw;
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, banned INTEGER)');
  db.exec("CREATE TABLE friendships (a TEXT, b TEXT, status TEXT)");
  db.exec('CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT)');
  for (const sql of ADVICE_SCHEMA) db.exec(sql);
  for (const id of ['me', 'friend', 'stranger']) db.prepare('INSERT INTO users VALUES (?, ?, ?, 0)').run(id, id, id);
  db.prepare("INSERT INTO friendships VALUES ('me', 'friend', 'accepted')").run();
  const shelf = (ratings, hide = []) => db.prepare('INSERT OR REPLACE INTO shelves VALUES (?, ?)').run('me', JSON.stringify({ ratings, profile: { hide, at: 1 } }));
  shelf([{ id: 'r1', name: 'Hades', catName: 'Игры' }, { id: 'r2', name: 'Секрет', vis: 'private' }]);
  const routes = makeAdviceRoutes({
    json: (data) => ({ status: 200, data }), fail: (status, error) => ({ status, data: { error } }),
    readBody: async (request) => request.body, burst: () => false,
  });
  const call = (route, me, body, arg) => routes[route]({ env: { DB }, me: { id: me }, request: { url: 'https://x.test/api/advice?rid=r1', body }, arg });
  return { DB, db, shelf, call };
}

test('совет уходит только друзьям, один раз и только с видимой оценки', async () => {
  const w = world();
  assert.equal((await w.call('POST /advice', 'me', { rid: 'r1', to: ['stranger'] })).status, 400);
  assert.equal((await w.call('POST /advice', 'me', { rid: 'r2', to: ['friend'] })).status, 404);
  assert.equal((await w.call('POST /advice', 'me', { rid: 'r1', to: ['friend', 'stranger', 'friend'] })).data.sent, 1);
  assert.equal((await w.call('POST /advice', 'me', { rid: 'r1', to: ['friend'] })).data.sent, 0);
  assert.deepEqual((await w.call('GET /advice', 'me')).data.friends.map((f) => [f.id, f.sent]), [['friend', true]]);
  assert.deepEqual((await w.call('GET /advice/with/:id', 'friend', null, 'me')).data.toMe, [{ name: 'Hades', cat: 'Игры' }]);
  assert.deepEqual((await w.call('GET /advice/with/:id', 'stranger', null, 'me')).data, { toMe: [], fromMe: [] });
});

test('стала «только я» или категорию скрыли — друг совета больше не видит', async () => {
  const w = world();
  await w.call('POST /advice', 'me', { rid: 'r1', to: ['friend'] });
  w.shelf([{ id: 'r1', name: 'Hades', catName: 'Игры' }], ['Игры']);
  assert.equal((await adviceRatings({ DB: w.DB }, ['me'])).size, 0);
  assert.deepEqual((await w.call('GET /advice/with/:id', 'friend', null, 'me')).data.toMe, []);
});
