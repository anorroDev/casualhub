// личные сообщения: только друзьям, непрочитанное, хвост переписки
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DM, DM_SCHEMA, cleanText, dmUnread, makeDmRoutes } from '../functions/_lib/dm.js';

function world() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  const DB = { prepare: (sql) => stmt(sql), batch: async (list) => { for (const s of list) await s.run(); } };
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, banned INTEGER); CREATE TABLE friendships (a TEXT, b TEXT, status TEXT)');
  for (const sql of DM_SCHEMA) db.exec(sql);
  for (const id of ['me', 'friend', 'stranger']) db.prepare('INSERT INTO users VALUES (?, 0)').run(id);
  db.prepare("INSERT INTO friendships VALUES ('me', 'friend', 'accepted')").run();
  const routes = makeDmRoutes({ json: (data) => ({ status: 200, data }), fail: (status, error) => ({ status, data: { error } }), readBody: async (r) => r.body, burst: () => false });
  const env = { DB };
  const send = (me, to, text) => routes['POST /dm/:id']({ env, me: { id: me }, arg: to, request: { body: { text } } });
  const readChat = (me, peer, after = 0) => routes['GET /dm/:id']({ env, me: { id: me }, arg: peer, request: { url: 'https://x.test/api/dm/x?after=' + after } });
  return { db, env, send, readChat };
}

test('писать и читать можно только друзьям; прочитал — непрочитанного нет', async () => {
  const w = world();
  assert.equal((await w.send('stranger', 'me', 'привет')).status, 403);
  assert.equal((await w.readChat('stranger', 'me')).status, 403);
  assert.equal((await w.send('me', 'friend', '  \u202e  ')).status, 400);
  assert.equal((await w.send('me', 'friend', 'привет')).status, 200);
  assert.deepEqual(await dmUnread(w.env, 'friend'), { me: 1 });
  assert.deepEqual(await dmUnread(w.env, 'me'), {});
  const got = (await w.readChat('friend', 'me')).data.items;
  assert.deepEqual(got.map((m) => [m.mine, m.text]), [[false, 'привет']]);
  assert.deepEqual(await dmUnread(w.env, 'friend'), {});
  assert.deepEqual((await w.readChat('friend', 'me', got[0].n)).data.items, []);
  w.db.prepare('DELETE FROM friendships').run();
  assert.equal((await w.readChat('me', 'friend')).status, 403, 'убрали из друзей — переписка закрыта');
});

test('в паре остаются только последние сообщения, текст обрезается', async () => {
  const w = world();
  const ins = w.db.prepare("INSERT INTO dm VALUES ('me', 'friend', 'x', 1)");
  for (let i = 0; i < DM.KEEP + 5; i++) ins.run();
  await w.send('friend', 'me', 'y'.repeat(DM.TEXT + 50));
  assert.equal(w.db.prepare('SELECT COUNT(*) AS n FROM dm').get().n, DM.KEEP);
  assert.equal(w.db.prepare('SELECT length(text) AS n FROM dm ORDER BY rowid DESC LIMIT 1').get().n, DM.TEXT);
  assert.equal(cleanText('a\n\n\n\nb'), 'a\n\nb');
});
