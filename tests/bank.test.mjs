// Банк: проценты только из казны, раньше срока — без них, две траты одних рофланов не бывает
// node --test tests/bank.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PLANS, MAX_HELD } from '../functions/_lib/bank.js';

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
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
let gen = 0;
async function world() {
  const mod = await import(new URL(`../functions/api/%5B%5Bpath%5D%5D.js?m=${++gen}`, import.meta.url).href);
  const env = { DB: fakeD1(), LEVELS: '1' };
  const call = async (method, path, token, body) => {
    const headers = { 'CF-Connecting-IP': '10.0.0.1' };
    if (token) headers.authorization = 'Bearer ' + token;
    if (body) headers['content-type'] = 'application/json';
    const request = new Request('https://casualhub.test/api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const res = await mod.onRequest({ request, env, params: { path: path.split('/').filter(Boolean) }, waitUntil: () => {} });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const r = await call('POST', '/register', null, { username: 'rich', handle: 'rich', password: 'пароль-rich-1', email: 'rich@mail.test' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  env.DB.raw.prepare('UPDATE users SET email_ok = 1').run();
  const uid = r.data.user.id, t = r.data.token;
  await call('GET', '/bank', t);
  env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('seed', ?, NULL, 1000, 'gift', NULL, NULL, 1)").run(uid);
  const post = (path, body) => call('POST', path, t, body);
  return { env, uid, t, call, post };
}

let n = 0;
const rid = () => 'rid-fut-' + String(++n).padStart(4, '0');

test('вклад: проценты из казны и только в срок, раньше срока — своё обратно', async () => {
  const w = await world(), db = w.env.DB.raw;
  const start = (await w.call('GET', '/bank', w.t)).data.balance;
  // казна пуста — проценты обещать не из чего
  assert.equal((await w.post('/bank/open', { amount: 100, days: 30, rid: rid() })).status, 409);
  db.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('lost', 'other', NULL, -15, 'casino', NULL, NULL, 1)").run();
  const id = rid();
  let d = (await w.post('/bank/open', { amount: 100, days: 30, rid: id })).data;
  assert.equal(d.balance, start - 100);
  assert.equal(d.deposits[0].interest, 100 * PLANS[1].pct / 100);
  assert.equal((await w.post('/bank/open', { amount: 100, days: 30, rid: id })).data.deposits.length, 1); // повтор не задваивает
  assert.equal((await w.post('/bank/open', { amount: 100, days: 30, rid: rid() })).status, 409); // в казне осталось 5 из 15
  d = (await w.post('/bank/close', { id: d.deposits[0].id })).data;
  assert.equal(d.gain, 0);
  assert.equal(d.balance, start);
  d = (await w.post('/bank/open', { amount: 100, days: 30, rid: rid() })).data;
  db.prepare('UPDATE bank_deps SET until = 1').run();
  const dep = d.deposits[0].id;
  d = (await w.post('/bank/close', { id: dep })).data;
  assert.equal(d.balance, start + 10);
  assert.equal((await w.post('/bank/close', { id: dep })).status, 404);
  for (const bad of [{ amount: 10 }, { amount: MAX_HELD + 1 }, { days: 1 }, { amount: 50.5 }]) assert.equal((await w.post('/bank/open', { amount: 100, days: 7, ...bad, rid: rid() })).status, 400);
});
