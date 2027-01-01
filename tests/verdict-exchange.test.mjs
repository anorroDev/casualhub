// «Приговор Васяна» и «Биржа мнений»: приватность досье, защита один раз; сделки без двойных трат и накруток
// node --test tests/verdict-exchange.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as sharePage } from '../functions/r/%5Bid%5D.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    sql,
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

// свежий модуль API на каждый тест: у модуля свои кэши (схема уже создана, лимиты в памяти)
let gen = 0;
async function site(extra = {}) {
  const mod = await import(new URL(`../functions/api/%5B%5Bpath%5D%5D.js?t=${++gen}`, import.meta.url).href);
  const env = { DB: fakeD1(), ...extra };
  const call = async (method, path, { token, body, ip = '10.0.0.1' } = {}) => {
    const headers = { 'CF-Connecting-IP': ip };
    if (token) headers.authorization = 'Bearer ' + token;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const request = new Request('https://casualhub.test/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const res = await mod.onRequest({ request, env, params: { path: path.split('?')[0].split('/').filter(Boolean) }, waitUntil: () => {} });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {}
    return { status: res.status, data, res };
  };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).all(...a);
  const one = (sql, ...a) => env.DB.raw.prepare(sql).get(...a);
  // новый аккаунт через /register: { id, token, pass }
  let n = 0;
  const join = async (handle, pass = 'пароль-' + handle + '-1') => {
    const r = await call('POST', '/register', { body: { username: handle, handle, password: pass, email: handle + '@mail.test' }, ip: '10.1.0.' + (++n) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return { id: r.data.user.id, token: r.data.token, pass, handle };
  };
  const friends = async (a, b) => {
    assert.equal((await call('POST', '/friends/request', { token: a.token, body: { handle: b.handle } })).status, 200);
    assert.equal((await call('POST', '/friends/accept', { token: b.token, body: { userId: a.id } })).status, 200);
  };
  const shelf = (u, ratings, deleted = []) => call('PUT', '/shelf', { token: u.token, body: { ratings, deleted } });
  return { env, call, q, one, join, friends, shelf };
}
const rating = (id, name, total, extra = {}) => ({ id, name, cat: 'films', catName: 'Фильмы', total, status: 'Завершено',
  scores: [{ id: 's', name: 'Сюжет', v: 9 }], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra });

async function world() {
  const s = await site({ LEVELS: '1', SPOT: '1' });
  const a = await s.join('anna'), b = await s.join('boris'), c = await s.join('vera');
  const age = () => s.env.DB.raw.prepare('UPDATE users SET created_at = ?').run(Date.now() - 8 * 864e5);
  s.env.DB.raw.prepare('UPDATE users SET email_ok = 1').run();
  age();
  const put = async (u, list, deleted) => assert.equal((await s.shelf(u, list, deleted)).status, 200);
  // свои прочие оценки, без которых голос не считается
  const extra = (p) => [1, 2, 3].map((i) => rating(p + 'x' + i, `Прочее ${p} ${i}`, 5, { vis: 'private' }));
  const get = (u, path) => s.call('GET', path, { token: u.token });
  const post = (u, path, body) => s.call('POST', path, { token: u.token, body });
  return { ...s, a, b, c, put, get, post, age, extra };
}

test('приговор: дело дня одно, защита одна, досье — только друзьям, без «только я» и без запечатанных баллов', async () => {
  const w = await world();
  await w.put(w.a, [rating('r1', 'Дюна', 7, { vis: 'private' })]);
  await w.friends(w.a, w.b);
  const first = (await w.get(w.a, '/verdict')).data;
  assert.equal(first.case.rid, 'r1');
  assert.equal((await w.post(w.a, '/verdict/plea', { text: 'так вышло' })).status, 200);
  assert.equal((await w.post(w.a, '/verdict/plea', { text: 'ещё раз' })).status, 409);
  assert.deepEqual((await w.get(w.b, '/verdict/dossier?u=' + w.a.id)).data.cases, []);
  const day = first.day, vote = (who, guilty, d = day) => w.post(who, '/verdict/vote', { u: w.a.id, day: d, guilty });
  assert.equal((await vote(w.b, true)).status, 404, 'закрытое дело не судят');
  assert.equal((await vote(w.c, true)).status, 403, 'чужой не судит');
  assert.equal((await vote(w.b, true, '2020-01-01')).status, 409);
  assert.equal((await w.get(w.c, '/verdict/dossier?u=' + w.a.id)).status, 403);
  // новая «только для друзей» запечатана: друг видит тайтл, но не балл и не защиту
  await w.put(w.a, [rating('r1', 'Дюна', 7, { vis: 'private' }), rating('r2', 'Чужой', 7.3, { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })]);
  w.env.DB.raw.prepare("UPDATE verdicts SET rid = 'r2'").run();
  const d = (await w.get(w.b, '/verdict/dossier?u=' + w.a.id)).data.cases[0];
  assert.equal(d.total, null);
  assert.equal(d.plea, '');
  assert.ok(d.sealed);
  assert.equal(d.open, false);
  assert.equal((await vote(w.b, true)).status, 404, 'запечатанное дело не судят');
  await w.put(w.a, [rating('r3', 'Открытый', 6)]);
  w.env.DB.raw.prepare("UPDATE verdicts SET rid = 'r3'").run();
  assert.deepEqual((await vote(w.b, true)).data.jury, { n: 1, guilty: 1, my: true });
  assert.deepEqual((await vote(w.b, false)).data.jury, { n: 1, guilty: 0, my: false }, 'голос можно сменить');
  const mine = (await w.get(w.a, '/verdict')).data;
  assert.deepEqual(mine.record, { guilty: 0, free: 1 });
  assert.equal(mine.case.jury.n, 1);
});

test('биржа: цена без приватных и неподтверждённых, своё не купить, без двойных трат, продать не в тот же день', async () => {
  const w = await world();
  const d = await w.join('gleb'), e = await w.join('dina'), f = await w.join('egor'), g = await w.join('zhora');
  w.env.DB.raw.prepare('UPDATE users SET email_ok = 1 WHERE id IN (?, ?, ?)').run(d.id, f.id, g.id);
  w.age();
  w.env.DB.raw.prepare('UPDATE users SET created_at = ? WHERE id = ?').run(Date.now(), f.id);
  const x = w.extra;
  await w.put(w.b, [rating('b1', 'Дюна', 8, { vis: 'public' }), rating('b2', 'Тайна', 9, { vis: 'private' }), ...x('b')]);
  await w.put(w.c, [rating('c1', 'дюна', 6, { vis: 'public' }), rating('c2', 'Тайна', 9, { vis: 'public' }), ...x('c')]);
  await w.put(d, [rating('d1', 'Дюна', 7, { vis: 'public' }), ...x('d')]);
  await w.put(e, [rating('e1', 'Дюна', 10, { vis: 'public' }), ...x('e')]); // почта не подтверждена
  await w.put(f, [rating('f1', 'Дюна', 10, { vis: 'public' }), ...x('f')]); // аккаунт моложе недели
  await w.put(g, [rating('g1', 'Дюна', 10, { vis: 'public' })]); // других своих оценок нет
  w.env.DB.raw.prepare('DELETE FROM seals').run();
  const st = (await w.get(w.a, '/exchange')).data;
  assert.equal(st.market.length, 1);
  assert.equal(st.market[0].price, 70);
  const k = st.market[0].k;
  const buy = { k, side: 'buy', qty: 2, rid: 'req00001', price: 70 };
  assert.equal((await w.post(w.a, '/exchange/trade', buy)).status, 409, 'нет рофланов');
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('g', ?, 'gift', 200, 'gift', NULL, NULL, 1)").run(w.a.id);
  const bought = await Promise.all([w.post(w.a, '/exchange/trade', buy), w.post(w.a, '/exchange/trade', buy)]);
  assert.deepEqual(bought.map((r) => r.status), [200, 200]);
  assert.equal(w.one("SELECT SUM(delta) AS n FROM shop_log WHERE user_id = ? AND reason = 'trade'", w.a.id).n, -140);
  assert.equal(w.one('SELECT qty FROM exchange_pos').qty, 2);
  assert.equal((await w.post(w.a, '/exchange/trade', { ...buy, side: 'sell', rid: 'req00002' })).status, 409, 'в день покупки');
  assert.equal((await w.post(w.b, '/exchange/trade', { ...buy, rid: 'req00003' })).status, 403, 'свой тайтл');
  w.env.DB.raw.prepare("UPDATE exchange_pos SET day = '2000-01-01'").run();
  assert.equal((await w.post(w.a, '/exchange/trade', { ...buy, side: 'sell', qty: 1, rid: 'req00004' })).status, 200);
  // оценил купленное, когда цена упала с 70 до 50, — вернулась нынешняя, ровно один раз
  w.env.DB.raw.prepare('UPDATE exchange_prices SET price = 50').run();
  await w.put(w.a, [rating('a1', 'Дюна', 10)]);
  await w.put(w.a, [rating('a1', 'Дюна', 9, { updatedAt: '2026-02-01T00:00:00Z' })]);
  assert.equal(w.one('SELECT COUNT(*) AS n FROM exchange_pos').n, 0);
  assert.equal(w.one("SELECT SUM(delta) AS n FROM shop_log WHERE user_id = ? AND reason = 'trade'", w.a.id).n, -20);
});

test('биржа: оценки «только друзьям» входят в цену лишь втроём', async () => {
  const w = await world();
  const f = await w.join('egor'), g = await w.join('zhora'), h = await w.join('yana');
  w.env.DB.raw.prepare('UPDATE users SET email_ok = 1').run();
  w.age();
  for (const [u, id, total, vis] of [[f, 'f1', 5, 'public'], [g, 'g1', 5, 'public'], [h, 'h1', 5, 'public'], [w.b, 'b1', 2], [w.c, 'c1', 2]]) await w.put(u, [rating(id, 'Дюна', total, { vis }), ...w.extra(id)]);
  w.env.DB.raw.prepare('DELETE FROM seals').run();
  const market = async () => (await w.get(w.a, '/exchange')).data.market;
  assert.equal((await market())[0].price, 50);
  const d = await w.join('gleb');
  w.env.DB.raw.prepare('UPDATE users SET email_ok = 1').run();
  w.age();
  await w.put(d, [rating('d1', 'Дюна', 2), ...w.extra('d')]);
  w.env.DB.raw.prepare('DELETE FROM seals').run();
  w.env.DB.raw.prepare('DELETE FROM exchange_days').run();
  w.env.DB.raw.prepare('DELETE FROM exchange_prices').run();
  assert.equal((await market())[0].price, 35); // (5+5+5+2+2+2)/6
});

test('биржа: за день не больше 20%, прибыль с позиции ограничена, снимок копится кусками', async () => {
  const w = await world();
  const d = await w.join('gleb');
  w.env.DB.raw.prepare('UPDATE users SET email_ok = 1').run();
  w.age();
  const fill = 'я'.repeat(400);
  const vote = async (total) => { for (const [u, p] of [[w.b, 'b'], [w.c, 'c'], [d, 'd']]) await w.put(u, [rating(p + '1', 'Дюна', total, { vis: 'public', updatedAt: new Date().toISOString() }), ...w.extra(p)]); w.env.DB.raw.prepare('DELETE FROM seals').run(); };
  await vote(1);
  const market = async () => (await w.get(w.a, '/exchange')).data.market;
  assert.equal((await market())[0].price, 10);
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('g', ?, 'gift', 200, 'gift', NULL, NULL, 1)").run(w.a.id);
  const k = (await market())[0].k;
  assert.equal((await w.post(w.a, '/exchange/trade', { k, side: 'buy', qty: 10, rid: 'req00001', price: 10 })).status, 200);
  await vote(10);
  w.env.DB.raw.prepare("UPDATE exchange_prices SET day = '2999-01-01'").run();
  w.env.DB.raw.prepare("UPDATE exchange_prices SET day = date('now', '-1 day')").run();
  w.env.DB.raw.prepare("UPDATE exchange_days SET day = date('now', '-1 day')").run();
  // полки не влезают в один кусок: пока обход не закончен, действует вчерашняя цена
  w.env.DB.raw.prepare("UPDATE shelves SET data = json_set(data, '$.fill', ?)").run(fill.repeat(2000));
  assert.equal((await market())[0].price, 10);
  assert.ok(w.one('SELECT after FROM exchange_scan').after);
  for (let i = 0; i < 5; i++) await market();
  assert.equal((await market())[0].price, 12);
  w.env.DB.raw.prepare('UPDATE exchange_prices SET price = 100').run();
  w.env.DB.raw.prepare("UPDATE exchange_pos SET day = '2000-01-01'").run();
  // пока никто на бирже не проиграл, выиграть нечего: возвращается только вложенное
  assert.equal((await w.get(w.a, '/exchange')).data.surplus, 0);
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('lost', ?, 'exchange', -1000, 'trade', NULL, NULL, 1)").run(w.b.id);
  for (const [qty, rid] of [[3, 'req00002'], [7, 'req00003']]) assert.equal((await w.post(w.a, '/exchange/trade', { k, side: 'sell', qty, rid, price: 100 })).status, 200);
  assert.equal(w.one("SELECT SUM(delta) AS n FROM shop_log WHERE user_id = ? AND reason = 'trade'", w.a.id).n, 50); // купил на 100, больше 150 не вернуть
});

test('биржа: своя акция из открытой оценки — балл выпустившего замораживается, снять можно, пока никто не держит', async () => {
  const w = await world();
  await w.put(w.a, [rating('a1', 'Соло', 6, { vis: 'public' }), rating('a2', 'Тайна', 9, { vis: 'private' }), ...w.extra('a')]);
  await w.put(w.b, [rating('b1', 'Прочее', 5, { vis: 'public' }), ...w.extra('b')]);
  w.env.DB.raw.prepare('DELETE FROM seals').run();
  assert.equal((await w.post(w.a, '/exchange/issue', { id: 'a2' })).status, 400, 'закрытую выпустить нельзя');
  const can = (await w.get(w.a, '/exchange')).data.canIssue;
  assert.deepEqual(Object.keys(can[0]).sort(), ['adult', 'cat', 'id', 'mine', 'name', 'photo', 'total'], 'всё для плитки');
  const st = (await w.post(w.a, '/exchange/issue', { id: 'a1' })).data;
  const m = st.market.find((x) => x.name === 'Соло');
  assert.equal(m.price, 60);
  assert.equal(m.issuer, true);
  assert.equal((await w.post(w.b, '/exchange/issue', { id: 'b1' })).status, 200);
  assert.equal((await w.post(w.a, '/exchange/issue', { id: 'a1' })).status, 409);
  // выпустивший поднял свой балл — цена завтра та же
  await w.put(w.a, [rating('a1', 'Соло', 10, { vis: 'public', updatedAt: '2026-02-01T00:00:00Z' }), ...w.extra('a')]);
  w.env.DB.raw.prepare("UPDATE exchange_prices SET day = date('now', '-1 day')").run();
  w.env.DB.raw.prepare('DELETE FROM exchange_days').run();
  const price = async (u) => (await w.get(u, '/exchange')).data.market.find((x) => x.name === 'Соло').price;
  assert.equal(await price(w.b), 60);
  // купил — снять нельзя
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('g2', ?, 'gift', 200, 'gift', NULL, NULL, 1)").run(w.b.id);
  assert.equal((await w.post(w.b, '/exchange/trade', { k: m.k, side: 'buy', qty: 1, rid: 'req00011', price: 60 })).status, 200);
  assert.equal((await w.post(w.a, '/exchange/delist', { k: m.k })).status, 409);
  w.env.DB.raw.prepare('DELETE FROM exchange_pos').run();
  assert.equal((await w.post(w.b, '/exchange/delist', { k: m.k })).status, 409, 'чужую не снять');
  const after = (await w.post(w.a, '/exchange/delist', { k: m.k })).data;
  assert.ok(!after.market.some((x) => x.name === 'Соло'));
  // спрятал оценку — выпуск снят
  assert.equal((await w.post(w.a, '/exchange/issue', { id: 'a1' })).status, 200);
  await w.put(w.a, [rating('a1', 'Соло', 10, { vis: 'private', updatedAt: '2026-03-01T00:00:00Z' }), ...w.extra('a')]);
  assert.equal(w.one('SELECT COUNT(*) AS n FROM exchange_issues WHERE user_id = ?', w.a.id).n, 0);
});

test('биржа не печатает рофланы: сговор с другом ничего не даёт, выигрыш — только из чужих проигрышей', async () => {
  const w = await world();
  await w.put(w.a, [rating('a1', 'Схема', 1, { vis: 'public' }), ...w.extra('a')]);
  await w.put(w.b, w.extra('b'));
  w.env.DB.raw.prepare('DELETE FROM seals').run();
  for (const u of [w.a, w.b]) w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES (?, ?, 'gift', 500, 'gift', NULL, NULL, 1)").run('g' + u.id, u.id);
  const k = (await w.post(w.a, '/exchange/issue', { id: 'a1' })).data.market.find((x) => x.name === 'Схема').k;
  // выпустивший вкладывается в свою, друг тоже
  for (const [u, rid] of [[w.a, 'req00021'], [w.b, 'req00022']]) assert.equal((await w.post(u, '/exchange/trade', { k, side: 'buy', qty: 10, rid, price: 10 })).status, 200);
  const total = () => w.one("SELECT SUM(delta) AS n FROM shop_log WHERE item = 'exchange'").n;
  // «накрутили» цену в 10 раз и оба продают: получают обратно своё и ни рофланом больше
  w.env.DB.raw.prepare('UPDATE exchange_prices SET price = 100').run();
  w.env.DB.raw.prepare("UPDATE exchange_pos SET day = '2000-01-01'").run();
  for (const [u, rid] of [[w.a, 'req00023'], [w.b, 'req00024']]) assert.equal((await w.post(u, '/exchange/trade', { k, side: 'sell', qty: 10, rid, price: 100 })).status, 200);
  assert.equal(total(), 0);
});

test('казино: без рофланов нельзя, повтор раунда не списывает дважды, баланс сходится', async () => {
  const w = await world();
  const spin = { game: 'roulette', bets: [{ t: 'red', amount: 10 }], rid: 'spin-0001' };
  assert.equal((await w.post(w.a, '/casino/play', spin)).status, 409, 'старая страница без номера раунда');
  spin.round = (await w.post(w.a, '/casino/round', { game: 'roulette' })).data.no;
  assert.equal((await w.post(w.a, '/casino/play', spin)).status, 409, 'нет рофланов');
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('g2', ?, 'gift', 200, 'gift', NULL, NULL, 1)").run(w.a.id);
  const before = (await w.get(w.a, '/casino')).data.balance;
  const first = (await w.post(w.a, '/casino/play', spin)).data;
  assert.deepEqual([first.placed, first.balance], [true, before - 10]);
  assert.ok(!/"n":|"seed"/.test(JSON.stringify(first)), 'до закрытия ставок исхода нет');
  const again = (await w.post(w.a, '/casino/play', spin)).data;
  assert.deepEqual([again.balance, again.repeat], [first.balance, true]);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM shop_log WHERE reason = 'casino'").n, 1);
  const closeRound = () => {
    w.env.DB.raw.prepare('UPDATE casino_rounds SET close_at = close_at - 10000').run();
    w.env.DB.raw.prepare("UPDATE shop_log SET note = json_set(note, '$.close', json_extract(note, '$.close') - 10000) WHERE reason = 'casino' AND note LIKE '%\"seed\":%'").run();
  };
  closeRound();
  assert.equal((await w.post(w.a, '/casino/play', { ...spin, rid: 'spin-0002' })).status, 409, 'после закрытия ставки нет');
  const res = (await w.post(w.a, '/casino/round', { game: 'roulette', rid: 'spin-0001' })).data;
  assert.equal(res.result.n, res.hist[0].n);
  assert.equal(res.mine.n, res.result.n);
  assert.equal(res.balance, before - 10 + res.mine.win);
  assert.equal((await w.post(w.b, '/casino/round', { game: 'roulette' })).data.result.n, res.result.n, 'один на всех');
  assert.equal((await w.get(w.a, '/casino')).data.balance, res.balance, 'второй раз не платит');
  // ставку рулетки кнопкой «Забрать» из ракетки не обналичить
  for (const path of ['/casino/rocket/cash', '/casino/rocket/check']) assert.equal((await w.post(w.a, path, { rid: 'spin-0001', at: 1000 })).status, 404, path);
  // на раунд — одна ставка, иначе лимит стола обходится пачкой запросов
  w.env.DB.raw.prepare('UPDATE casino_rounds SET end_at = 0').run();
  const no = (await w.post(w.a, '/casino/round', { game: 'roulette' })).data.no;
  assert.equal((await w.post(w.a, '/casino/play', { ...spin, round: no, rid: 'spin-0003' })).status, 200);
  assert.equal((await w.post(w.a, '/casino/play', { ...spin, round: no, rid: 'spin-0004' })).status, 409);
});

test('ракетка: где взорвётся, не видно; забрать можно раз и только до взрыва', async () => {
  const w = await world();
  await w.get(w.a, '/casino'); // заводит таблицы магазина
  w.env.DB.raw.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES ('g3', ?, 'gift', 200, 'gift', NULL, NULL, 1)").run(w.a.id);
  const before = (await w.get(w.a, '/casino')).data.balance;
  // каждая ставка — на свежий общий раунд
  const next = async () => {
    await w.post(w.a, '/casino/round', { game: 'rocket' });
    w.env.DB.raw.prepare('UPDATE casino_rounds SET end_at = 0').run();
    return (await w.post(w.a, '/casino/round', { game: 'rocket' })).data.no;
  };
  const go = await w.post(w.a, '/casino/rocket', { amount: 10, rid: 'fly-00001', round: await next() });
  assert.equal(go.data.balance, before - 10);
  assert.ok(!JSON.stringify(go.data).includes('"x"'), 'точка взрыва не уходит');
  // летит 10 секунд (×3.32), взрыв на ×5
  w.env.DB.raw.prepare("UPDATE shop_log SET at = ?, note = ? WHERE id LIKE '%fly-00001'").run(Date.now() - 10000, JSON.stringify({ game: 'rocket', stake: 10, win: 0, x: 5, live: 1 }));
  assert.equal((await w.post(w.a, '/casino/rocket/check', { rid: 'fly-00001' })).data.flying, true);
  // тем же rid через обычную ставку запись летящей ракеты не подсмотреть
  for (const body of [{ game: 'roulette', bets: [{ t: 'red', amount: 1 }] }, { game: 'thunder', amount: 20 }]) {
    const peek = await w.post(w.a, '/casino/play', { ...body, rid: 'fly-00001' });
    assert.ok(peek.status === 409 && !JSON.stringify(peek.data).includes('"x"'), JSON.stringify(peek.data));
  }
  const out = (await w.post(w.a, '/casino/rocket/cash', { rid: 'fly-00001', at: 3 })).data;
  assert.deepEqual([out.round.out, out.round.win, out.balance], [3, 30, before + 20]);
  // забрал раньше взрыва — точки взрыва в ответе нет ни в раунде, ни в истории
  const flying = JSON.parse(w.one("SELECT note FROM shop_log WHERE id LIKE '%fly-00001'").note);
  w.env.DB.raw.prepare("UPDATE shop_log SET note = ? WHERE id LIKE '%fly-00001'").run(JSON.stringify({ ...flying, off: Date.now() - 10000 }));
  const early = (await w.post(w.a, '/casino/rocket/cash', { rid: 'fly-00001', at: 3 })).data;
  assert.ok(!('x' in early.round) && early.history.every((h) => h.game !== 'rocket' || !('x' in h)), 'точка взрыва не уходит и забравшему');
  assert.equal((await w.post(w.a, '/casino/rocket/cash', { rid: 'fly-00001', at: 3.2 })).data.balance, before + 20, 'второй раз не платит');
  // взорвалась раньше, чем нажали
  await w.post(w.a, '/casino/rocket', { amount: 10, rid: 'fly-00002', round: await next() });
  w.env.DB.raw.prepare("UPDATE shop_log SET at = ?, note = ? WHERE id LIKE '%fly-00002'").run(Date.now() - 10000, JSON.stringify({ game: 'rocket', stake: 10, win: 0, x: 2, live: 1 }));
  const late = (await w.post(w.a, '/casino/rocket/cash', { rid: 'fly-00002', at: 1.5 })).data;
  assert.deepEqual([late.round.win, late.balance], [0, before + 10]);
});

test('новогоднее письмо: 500 рофланов каждому, один раз и только до срока', async () => {
  const w = await world();
  const { newYearLetter, NY_GIFT } = await import('../functions/_lib/levels-api.js');
  await w.get(w.a, '/levels/mail'); // заводит таблицы
  await newYearLetter(w.env, NY_GIFT.until);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM gifts WHERE id = 'ny2027'").n, 0, 'после срока не шлём');
  await newYearLetter(w.env);
  await newYearLetter(w.env);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM gifts WHERE id = 'ny2027'").n, 1);
  await w.get(w.a, '/casino');
  const before = (await w.get(w.a, '/casino')).data.balance;
  assert.equal((await w.post(w.a, '/levels/mail/claim', { id: 'ny2027' })).data.roflans, 500);
  assert.equal((await w.post(w.a, '/levels/mail/claim', { id: 'ny2027' })).status, 409);
  assert.equal((await w.get(w.a, '/casino')).data.balance, before + 500);
});

test('общий подарок не достаётся аккаунту, заведённому после письма', async () => {
  const w = await world();
  const { newYearLetter } = await import('../functions/_lib/levels-api.js');
  await w.get(w.a, '/levels/mail');
  await newYearLetter(w.env);
  await w.env.DB.prepare('UPDATE users SET created_at = ? WHERE id = ?').bind(Date.now() + 60e3, w.a.id).run();
  assert.ok(!(await w.get(w.a, '/levels/mail')).data.items.some((g) => g.id === 'ny2027'));
  assert.equal((await w.post(w.a, '/levels/mail/claim', { id: 'ny2027' })).status, 404);
});
