// «Фьючерсы»: цена по секундам, свечи, ликвидация, открытие и закрытие без двойных трат
// node --test tests/futures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as F from '../functions/_lib/futures.js';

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
  await call('GET', '/futures', t);
  env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('seed', ?, NULL, 1000, 'gift', NULL, NULL, 1)").run(uid);
  const post = (path, body) => call('POST', path, t, body);
  return { env, uid, t, call, post };
}
const seed = (i) => (i * 2654435761 >>> 0).toString(16).padStart(8, '0').repeat(4);
let n = 0;
const rid = () => 'rid-fut-' + String(++n).padStart(4, '0');

test('цена: одна и та же для одного зерна, без сноса в среднем, свечи стыкуются', () => {
  const pair = F.COIN;
  assert.equal(F.priceOf(pair, F.walk(seed(1)), 500), F.priceOf(pair, F.walk(seed(1)), 500));
  let sum = 0;
  for (let i = 1; i <= 300; i++) sum += F.priceOf(pair, F.walk(seed(i + 7)), 86399) / pair.base;
  assert.ok(Math.abs(sum / 300 - 1) < 0.07, String(sum / 300));
  const w = F.walk(seed(3));
  for (const tf of F.TFS) {
    const list = F.candles(pair, w, tf, 50000);
    assert.ok(list.length <= F.CANDLES && list.length > 1);
    list.forEach(([t, o, h, l, c], i) => {
      assert.ok(h >= Math.max(o, c) && l <= Math.min(o, c));
      if (i) assert.equal(o, list[i - 1][4]);
    });
    assert.equal(list.at(-1)[4], F.priceOf(pair, w, 50000)); // будущее в свечи не попадает
  }
});

test('позиция: прибыль с плечом, ликвидация сжигает залог, потолок', () => {
  const pair = F.COIN, w = F.walk(seed(5));
  const p = { side: 1, margin: 100, lev: 1, sec: 100, entry: F.priceOf(pair, w, 100) };
  assert.equal(F.valueOf(pair, w, p, 100).pay, 100);
  const risky = { ...p, lev: 25 };
  let burned = false;
  for (const side of [1, -1]) burned ||= F.valueOf(pair, w, { ...risky, side }, 80000).liquidated;
  assert.ok(burned);
  assert.equal(F.liqOf(risky), p.entry * (1 - 1 / 25));
});

test('открыть и закрыть: списание, повтор, лимит позиций, нехватка', async () => {
  const w = await world();
  const start = (await w.call('GET', '/futures', w.t)).data.balance;
  assert.equal((await w.post('/futures/coin', { name: 'a' })).status, 400);
  const coin = (await w.post('/futures/coin', { name: 'Рыбкоин' })).data;
  assert.ok(coin.mine.startsWith('c:' + w.uid + ':'), coin.mine);
  assert.equal((await w.post('/futures/coin', { name: 'Ещё одна' })).status, 409);
  const body = { sym: coin.mine, side: 1, margin: 100, lev: 1, rid: rid(), tf: 1 };
  let d = (await w.post('/futures/open', body)).data;
  assert.equal(d.balance, start - 100);
  assert.equal((await w.post('/futures/open', body)).data.positions.length, 1); // тот же запрос ещё раз
  d = (await w.post('/futures/close', { id: d.positions[0].id })).data;
  assert.equal(d.positions.length, 0);
  assert.equal(d.balance, start - 100 + d.closed[0].pay);
  assert.ok(d.closed[0].pay > 90 && d.closed[0].pay < 110, String(d.closed[0].pay));
  assert.equal((await w.post('/futures/close', { id: w.uid + ':' + body.rid })).status, 404);
  for (let i = 0; i < F.MAX_POS; i++) assert.equal((await w.post('/futures/open', { ...body, margin: 1, rid: rid() })).status, 200);
  assert.equal((await w.post('/futures/open', { ...body, margin: 1, rid: rid() })).status, 409);
  for (const bad of [{ margin: 0 }, { margin: 201 }, { lev: 0 }, { lev: 101 }, { lev: 2.5 }, { side: 0 }, { sym: 'BTC' }]) assert.equal((await w.post('/futures/open', { ...body, ...bad, rid: rid() })).status, 400);
});

test('свою валюту можно переименовать и удалить: позиции закрываются по цене, а не возвратом залога', async () => {
  const w = await world();
  const coin = (await w.post('/futures/coin', { name: 'Старое' })).data;
  let d = (await w.post('/futures/coin/rename', { name: 'Новое' })).data;
  assert.deepEqual(d.pairs.map((p) => [p.sym, p.name]), [[coin.mine, 'Новое']]);
  assert.equal((await w.post('/futures/coin/rename', { name: 'x' })).status, 400);
  const before = d.balance;
  d = (await w.post('/futures/open', { sym: coin.mine, side: 1, margin: 100, lev: 100, rid: crypto.randomUUID() })).data;
  assert.equal(d.positions.length, 1);
  d = (await w.post('/futures/coin/delete', {})).data;
  assert.equal(d.mine, '');
  assert.equal(d.positions.length, 0);
  assert.ok(d.balance < before, 'спред и движение цены не отменяются удалением');
  assert.equal(w.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM futures_pos').get().n, 0);
});

test('монета пропала из списка: позиция всё равно по цене, а не залог назад', async () => {
  const w = await world();
  const coin = (await w.post('/futures/coin', { name: 'Пропажа' })).data;
  let d = (await w.post('/futures/open', { sym: coin.mine, side: 1, margin: 100, lev: 100, rid: crypto.randomUUID() })).data;
  const before = d.balance;
  w.env.DB.raw.prepare('DELETE FROM futures_coins').run();
  d = (await w.post('/futures/close', { id: d.positions[0].id })).data;
  assert.ok(d.balance - before < 100, 'спред на x100 не отменить удалением монеты');
});

test('акций больше нет: потраченное на них возвращается один раз, купить новые нельзя', async () => {
  const w = await world();
  const start = (await w.call('GET', '/futures', w.t)).data.balance;
  const put = w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES (?, ?, 'exchange', ?, 'trade', NULL, NULL, 1)");
  put.run('t1', w.uid, -300);
  put.run('t2', w.uid, 100);
  w.env.DB.raw.prepare("INSERT INTO exchange_pos (user_id, k, name, qty, cost, day) VALUES (?, 'x', 'X', 1, 150, '2026-12-30')").run(w.uid);
  const d = (await w.call('GET', '/futures', w.t)).data;
  assert.equal(d.refund, 200);
  assert.equal(d.balance, start - 200 + 200);
  assert.equal((await w.call('GET', '/futures', w.t)).data.refund, 0);
  assert.equal((await w.post('/exchange/trade', { k: 'x', side: 'buy', qty: 1, rid: 'abcdef0123456789', price: 1 })).status, 409);
});

test('выпуск — не чаще раза в неделю, и новая валюта не повторяет цену удалённой', async () => {
  const w = await world();
  const first = (await w.post('/futures/coin', { name: 'Первая' })).data;
  let d = (await w.post('/futures/coin/delete', {})).data;
  assert.equal(d.mine, '');
  assert.equal(d.wait, 7);
  const early = await w.post('/futures/coin', { name: 'Вторая' });
  assert.equal(early.status, 409);
  assert.match(early.data.error, /через 7 дн/);
  w.env.DB.raw.prepare('UPDATE futures_issued SET at = at - ?').run(7 * 86400e3 + 1000);
  d = (await w.post('/futures/coin', { name: 'Вторая' })).data;
  assert.ok(d.mine && d.mine !== first.mine, `${first.mine} -> ${d.mine}`);
});

test('валюта, выпущенная до правила о неделе, держит прежний sym и цену, а после удаления ждёт по времени выпуска', async () => {
  const w = await world();
  await w.post('/futures/coin', { name: 'Давняя' });
  w.env.DB.raw.prepare('DELETE FROM futures_issued').run();
  let d = await w.call('GET', '/futures', w.t);
  assert.equal(d.data.mine, 'c:' + w.uid);
  d = (await w.post('/futures/coin/delete', {})).data;
  assert.equal(d.wait, 7);
});
