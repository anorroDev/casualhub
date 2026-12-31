// «Маркет», «Апгрейдер» и «Богачи»: покупка и продажа без двойных трат, апгрейд, оформление из магазина
// node --test tests/market.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { COLLECT, SKINS, SELL, chanceOf, adminStuff, adminTake } from '../functions/_lib/market.js';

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
  await call('GET', '/market', t);
  env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('seed', ?, NULL, 1000, 'gift', NULL, NULL, 1)").run(uid);
  const post = (path, body) => call('POST', path, t, body);
  return { env, uid, t, call, post };
}
let n = 0;
const rid = () => 'rid-test-' + String(++n).padStart(4, '0');

test('покупка и продажа: баланс, повтор запроса и нехватка', async () => {
  const w = await world();
  const start = (await w.call('GET', '/market', w.t)).data.balance;
  const id = rid();
  let d = (await w.post('/market/buy', { item: 'col.crown', rid: id })).data;
  assert.equal(d.balance, start - 1000 > 0 ? start - 1000 : d.balance);
  d = (await w.post('/market/buy', { item: 'col.crown', rid: id })).data; // тот же запрос ещё раз
  assert.equal(d.inv.length, 1);
  assert.equal(d.balance, start - 1000);
  assert.equal((await w.post('/market/buy', { item: 'col.god', rid: rid() })).status, 409);
  const key = d.inv[0].key;
  d = (await w.post('/market/sell', { key })).data;
  assert.equal(d.inv.length, 0);
  assert.equal(d.balance, start - 1000 + Math.floor(1000 * SELL));
  assert.equal((await w.post('/market/sell', { key })).status, 404);
});

test('апгрейд: ставка сгорает или превращается в цель, повтор ничего не меняет', async () => {
  const w = await world();
  let wins = 0, losses = 0;
  for (let i = 0; i < 40 && !(wins && losses); i++) {
    w.env.DB.raw.prepare("INSERT OR REPLACE INTO market_items (id, user_id, item, at) VALUES (?, ?, 'col.ringball', ?)").run('k' + i, w.uid, i);
    const body = { inputs: ['k' + i], target: 'col.bowl', rid: rid() };
    const r = await w.post('/market/upgrade', body);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(Math.abs(r.data.round.chance - chanceOf(400, 650)) < 1e-9);
    assert.equal(r.data.inv.some((x) => x.key === 'k' + i), false);
    const bowls = r.data.inv.filter((x) => x.item === 'col.bowl').length;
    if (r.data.round.win) wins++; else losses++;
    assert.equal(bowls, wins);
    const again = await w.post('/market/upgrade', body);
    assert.equal(again.data.inv.length, r.data.inv.length);
  }
  assert.ok(wins && losses);
  assert.equal((await w.post('/market/upgrade', { inputs: ['чужой'], target: 'col.god', rid: rid() })).status, 409);
});

test('апгрейд не принимает цель не дороже своего', async () => {
  const w = await world();
  w.env.DB.raw.prepare("INSERT INTO market_items (id, user_id, item, at) VALUES ('a', ?, 'col.crown', 1)").run(w.uid);
  assert.equal((await w.post('/market/upgrade', { inputs: ['a'], target: 'col.bowl', rid: rid() })).status, 400);
});

test('купленное оформление можно поставить, а проиграв — купить снова', async () => {
  const w = await world();
  const skin = SKINS.find((s) => s.id === 'shop.frame.wood');
  assert.ok(skin);
  for (let i = 0; i < 60; i++) {
    let d = (await w.post('/market/buy', { item: skin.id, price: skin.price, rid: rid() })).data;
    assert.ok(d.inv.some((x) => x.key === 'skin:' + skin.id), JSON.stringify(d));
    d = (await w.post('/market/upgrade', { inputs: ['skin:' + skin.id], target: 'col.god', rid: rid() })).data;
    assert.equal(d.inv.some((x) => x.item === skin.id), false);
    if (i) return; // купили второй раз после проигрыша — этого и ждали
  }
});

test('богачи: по рофланам, скрывший себя из рейтинга виден только себе', async () => {
  const w = await world();
  const d = (await w.call('GET', '/market/rich', w.t)).data;
  assert.equal(d.top[0].me, true);
  assert.ok(d.top[0].roflans >= 1000);
  assert.equal(d.top[0].items, 0);
  assert.ok(COLLECT.every((c, i) => !i || c.price > COLLECT[i - 1].price), 'витрина по возрастанию цены');
});

test('апгрейд несколькими предметами: цены складываются, сгорают все', async () => {
  const w = await world();
  const add = w.env.DB.raw.prepare("INSERT INTO market_items (id, user_id, item, at) VALUES (?, ?, ?, 1)");
  add.run('a', w.uid, 'col.fish'); add.run('b', w.uid, 'col.ringball'); add.run('c', w.uid, 'col.fish');
  const r = await w.post('/market/upgrade', { inputs: ['a', 'b', 'c'], target: 'col.crown', rid: rid() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.round.value, 120 + 400 + 120);
  assert.ok(Math.abs(r.data.round.chance - chanceOf(640, 1000)) < 1e-9);
  assert.equal(r.data.inv.some((x) => ['a', 'b', 'c'].includes(x.key)), false);
});

test('админ забирает купленное: предметы и оформление, рофланы не возвращаются, купить снова можно', async () => {
  const w = await world();
  const skin = SKINS.find((x) => x.id === 'shop.frame.wood');
  await w.post('/market/buy', { item: 'col.fish', rid: rid() });
  const before = (await w.post('/market/buy', { item: skin.id, price: skin.price, rid: rid() })).data;
  const stuff = await adminStuff(w.env, w.uid);
  assert.equal(stuff.length, 2);
  assert.equal((await adminTake(w.env, w.uid, stuff.map((x) => x.key))).length, 2);
  const after = (await w.call('GET', '/market', w.t)).data;
  assert.equal(after.inv.length, 0);
  assert.equal(after.balance, before.balance);
  assert.ok((await w.post('/market/buy', { item: skin.id, price: skin.price, rid: rid() })).data.inv.some((x) => x.key === 'skin:' + skin.id));
  // не админу адрес не виден
  assert.equal((await w.post('/admin/shop/take', { to: w.uid, keys: ['x'] })).status, 404);
});
