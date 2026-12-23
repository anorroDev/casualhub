// Подборки оценок (functions/_lib/collections.js) через onRequest API и страницу /r/<код>: что закрыто — не уходит наружу,
// чужое не трогается, пределы, ссылка, «забрать себе», удаление аккаунта. База — как в api.test.mjs.
// node --test tests/collections.test.mjs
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
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const rating = (id, name, extra = {}) => ({ id, name, cat: 'films', catName: 'Фильмы', total: 8.5, status: 'Завершено', note: 'тайная заметка ' + id,
  scores: [{ id: 's', name: 'Сюжет', v: 9, note: 'тайный балл' }], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra });
const later = (r, extra) => ({ ...r, updatedAt: '2026-02-01T00:00:00Z', ...extra });

const page = async (s, code, cookie) => {
  const request = new Request('https://casualhub.test/r/' + code, { headers: cookie ? { cookie } : {} });
  const res = await sharePage({ request, env: s.env, params: { id: code } });
  return { status: res.status, html: await res.text(), res };
};

async function setup() {
  const s = await site();
  const a = await s.join('author'), b = await s.join('other');
  const open = rating('r1', 'Открытый', { vis: 'public', photo: { remote: true, w: 1, h: 1 } });
  const friendly = rating('r2', 'Дружеский', { photo: { remote: true, w: 1, h: 1 } });
  const closed = rating('r3', 'Секретный', { vis: 'private', photo: { remote: true, w: 1, h: 1 } });
  const sample = rating('r4', 'Примерный', { example: true, photo: { remote: true, w: 1, h: 1 } });
  assert.equal((await s.shelf(a, [open, friendly, closed, sample])).status, 200);
  for (const id of ['r1', 'r2', 'r3', 'r4']) s.env.DB.raw.prepare('INSERT OR REPLACE INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, 1)').run(`${a.id}:${id}`, a.id, PNG);
  const put = (u, body) => s.call('PUT', '/collections', { token: u.token, body });
  const post = (u, what, body) => s.call('POST', '/collections/' + what, { token: u.token, body });
  const lists = async (u) => (await s.call('GET', '/collections', { token: u.token })).data.lists;
  const make = async (items = [{ rid: 'r1' }, { rid: 'r2' }], title = 'Топ хорроров') => {
    const l = await put(a, { title, items });
    assert.equal(l.status, 200, JSON.stringify(l.data));
    const sh = await post(a, 'share', { id: l.data.list.id });
    assert.equal(sh.status, 200);
    return { id: l.data.list.id, code: sh.data.code };
  };
  return { s, a, b, open, friendly, closed, sample, put, post, lists, make };
}

test('создать, поделиться, открыть страницу: название, автор, оценки, обложки; без заметок', async () => {
  const { s, a, lists, make, post } = await setup();
  const { id, code } = await make();
  assert.match(code, /^[A-Za-z0-9]{12}$/);
  assert.equal((await post(a, 'share', { id })).data.code, code, 'вторая ссылка не заводится');
  const [l] = await lists(a);
  assert.deepEqual([l.id, l.title, l.code], [id, 'Топ хорроров', code]);
  assert.deepEqual(l.items[0], { rid: 'r1', name: 'Открытый', cat: 'Фильмы', total: 8.5, status: 'Завершено' });
  const p = await page(s, code);
  assert.equal(p.status, 200);
  for (const t of ['Топ хорроров', 'author', 'Открытый', 'Дружеский', 'Фильмы', '8,5', 'Просмотрено', `/api/share/${code}/img?i=0`, `/opinion/?fork=${code}`]) assert.ok(p.html.includes(t), t);
  assert.ok(!/тайн|<script/i.test(p.html));
  assert.match(p.res.headers.get('content-security-policy'), /default-src 'none'/);
  const img = await s.call('GET', `/share/${code}/img?i=0`);
  assert.deepEqual([img.status, img.res.headers.get('content-type'), img.res.headers.get('cache-control')], [200, 'image/png', 'no-store']);
  const en = await page(s, code, 'casualhub_lang=en');
  for (const t of ['Collection by', 'Copy to my lists']) assert.ok(en.html.includes(t), t);
  assert.ok((await page(s, code, 'casualhub_lang=uk')).html.includes('Забрати собі'));
});

test('«только я» и примеры не добавить и не подсунуть; чужую оценку тоже', async () => {
  const { a, b, put, lists } = await setup();
  assert.equal((await put(a, { title: 'x', items: [{ rid: 'r3' }] })).status, 403);
  assert.equal((await put(a, { title: 'x', items: [{ rid: 'r4' }] })).status, 404);
  assert.equal((await put(a, { title: 'x', items: [{ rid: 'нет' }] })).status, 400);
  assert.equal((await put(b, { title: 'x', items: [{ rid: 'r1' }] })).status, 404);
  assert.equal((await put(a, { title: 'x', items: [{ name: 'выдуманное', cat: 'x' }] })).status, 400);
  assert.equal((await put(a, { title: 'x', items: 'r1' })).status, 400);
  assert.equal((await lists(a)).length, 0);
});

test('закрыли оценку после — она пропадает из списка, страницы, картинки и копии', async () => {
  const { s, a, b, open, friendly, closed, sample, lists, make, post } = await setup();
  const { code } = await make();
  assert.equal((await s.shelf(a, [later(open, { vis: 'private' }), friendly, closed, sample])).status, 200);
  assert.deepEqual((await lists(a))[0].items.map((x) => x.rid), ['r2']);
  const p = await page(s, code);
  assert.ok(p.status === 200 && !p.html.includes('Открытый') && p.html.includes('Дружеский'));
  assert.ok(!p.html.includes('img?i=0') && p.html.includes('img?i=1'), 'номер картинки соседа не сдвинулся');
  assert.ok(!p.html.match(/og:image" content="[^"]*i=0/));
  assert.equal((await s.call('GET', `/share/${code}/img?i=0`)).status, 404);
  assert.equal((await s.call('GET', `/share/${code}/img?i=1`)).status, 200);
  for (const i of ['', '?i=2', '?i=-1', '?i=x', '?i=01']) assert.equal((await s.call('GET', `/share/${code}/img${i}`)).status, 404, i);
  const f = await post(b, 'fork', { code });
  assert.deepEqual(f.data.list.items, [{ name: 'Дружеский', cat: 'Фильмы' }]);
  // ставшая примером — тоже
  assert.equal((await s.shelf(a, [later(open, { vis: 'private' }), later(friendly, { example: true }), closed, sample])).status, 200);
  assert.deepEqual((await lists(a))[0].items, []);
  const empty = await page(s, code);
  assert.ok(empty.status === 200 && !empty.html.includes('Дружеский'));
  assert.equal((await s.call('GET', `/share/${code}/img?i=1`)).status, 404);
});

test('удалённая оценка пропадает из подборки', async () => {
  const { s, a, friendly, closed, sample, lists, make } = await setup();
  const { code } = await make();
  assert.equal((await s.shelf(a, [friendly, closed, sample], [{ id: 'r1', at: Date.parse('2026-03-01') }])).status, 200);
  assert.deepEqual((await lists(a))[0].items.map((x) => x.rid), ['r2']);
  assert.ok(!(await page(s, code)).html.includes('Открытый'));
});

test('чужую подборку не изменить, не открыть ссылку, не удалить; без входа — 401', async () => {
  const { s, a, b, put, post, lists, make } = await setup();
  const { id, code } = await make();
  assert.equal((await put(b, { id, title: 'моё' })).status, 404);
  assert.equal((await post(b, 'share', { id })).status, 404);
  assert.equal((await post(b, 'drop', { id })).status, 404);
  assert.equal((await s.call('DELETE', '/share/' + code, { token: b.token })).status, 200);
  assert.equal((await page(s, code)).status, 200, 'чужой ссылку не закрыл');
  assert.deepEqual(await lists(b), []);
  assert.equal((await lists(a))[0].title, 'Топ хорроров');
  for (const [m, p] of [['GET', ''], ['PUT', ''], ['POST', '/share'], ['POST', '/drop'], ['POST', '/fork']]) assert.equal((await s.call(m, '/collections' + p, m === 'GET' ? {} : { body: {} })).status, 401, p);
});

test('правка, отзыв ссылки и удаление подборки', async () => {
  const { s, a, put, post, lists, make } = await setup();
  const { id, code } = await make();
  let r = await put(a, { id, title: '  Новое \u202E  имя  ' });
  assert.deepEqual([r.data.list.title, r.data.list.items.length, r.data.list.code], ['Новое  имя', 2, code]);
  r = await put(a, { id, items: [{ rid: 'r2' }, { rid: 'r2' }, { rid: 'r1' }] });
  assert.deepEqual([r.data.list.title, r.data.list.items.map((x) => x.rid)], ['Новое  имя', ['r2', 'r1']]);
  assert.equal((await s.call('DELETE', '/share/' + code, { token: a.token })).status, 200);
  assert.equal((await page(s, code)).status, 404);
  assert.equal((await lists(a))[0].code, null);
  const again = (await post(a, 'share', { id })).data.code;
  assert.equal((await post(a, 'drop', { id })).status, 200);
  assert.equal((await page(s, again)).status, 404);
  assert.equal((await s.call('GET', `/share/${again}/img?i=0`)).status, 404);
  assert.deepEqual(await lists(a), []);
  assert.equal(s.q('SELECT COUNT(*) AS n FROM shares')[0].n, 0);
});

test('пределы: название, 50 оценок, 30 подборок (и копии тоже)', async () => {
  const { s, a, b, put, post, make } = await setup();
  for (const title of [undefined, '', '   ', 5]) assert.equal((await put(a, { title, items: [] })).status, 400, String(title));
  assert.equal([...(await put(a, { title: 'я'.repeat(200) })).data.list.title].length, 80);
  const many = Array.from({ length: 51 }, (_, i) => rating('m' + i, 'Фильм ' + i));
  assert.equal((await s.shelf(b, many)).status, 200);
  assert.equal((await put(b, { title: 'x', items: many.map((x) => ({ rid: x.id })) })).status, 413);
  assert.equal((await put(b, { title: 'x', items: many.slice(1).map((x) => ({ rid: x.id })) })).status, 200);
  const { code } = await make();
  const add = s.env.DB.raw.prepare('INSERT INTO collections (id, user_id, data, at) VALUES (?, ?, ?, 1)');
  for (let i = 0; i < 29; i++) add.run('fill' + i, b.id, '{"title":"t","items":[]}');
  assert.equal((await put(b, { title: 'лишняя' })).status, 413);
  assert.equal((await post(b, 'fork', { code })).status, 413);
});

test('забрать себе: только названия и категории; забранную можно убавить и поделиться', async () => {
  const { s, a, b, put, post, lists, make } = await setup();
  const { id, code } = await make();
  const f = await post(b, 'fork', { code });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.deepEqual([f.data.list.title, f.data.list.code, f.data.list.items], ['Топ хорроров', null, [{ name: 'Открытый', cat: 'Фильмы' }, { name: 'Дружеский', cat: 'Фильмы' }]]);
  assert.notEqual(f.data.list.id, id);
  const stored = s.one('SELECT data FROM collections WHERE id = ?', f.data.list.id).data;
  assert.deepEqual(JSON.parse(stored).items, [{ n: 'Открытый', c: 'Фильмы' }, { n: 'Дружеский', c: 'Фильмы' }]);
  const r = await put(b, { id: f.data.list.id, items: [f.data.list.items[1]] });
  assert.deepEqual(r.data.list.items, [{ name: 'Дружеский', cat: 'Фильмы' }]);
  const theirs = (await post(b, 'share', { id: f.data.list.id })).data.code;
  const p = await page(s, theirs);
  assert.ok(p.html.includes('Дружеский') && !p.html.includes('class="badge"') && !p.html.includes('<img'));
  assert.equal((await s.call('GET', `/share/${theirs}/img?i=0`)).status, 404);
  assert.equal((await lists(b))[0].code, theirs);
  for (const bad of ['nope', 'A'.repeat(12), 5, undefined]) assert.equal((await post(b, 'fork', { code: bad })).status, 404);
  // ссылка на одну оценку — не подборка; заблокированный автор не раздаётся
  const single = (await s.call('POST', '/share', { token: a.token, body: { rid: 'r1' } })).data.id;
  assert.equal((await post(b, 'fork', { code: single })).status, 404);
  s.env.DB.raw.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(a.id);
  assert.equal((await post(b, 'fork', { code })).status, 404);
  assert.equal((await page(s, code)).status, 404);
  assert.equal((await s.call('GET', `/share/${code}/img?i=0`)).status, 404);
});

test('ссылка на одну оценку работает как прежде, рядом с подборкой', async () => {
  const { s, a, make } = await setup();
  const { code } = await make();
  const single = (await s.call('POST', '/share', { token: a.token, body: { rid: 'r1' } })).data.id;
  assert.notEqual(single, code);
  const p = await page(s, single);
  assert.ok(p.status === 200 && p.html.includes('тайная заметка r1') && p.html.includes(`/api/share/${single}/img`));
  const img = await s.call('GET', `/share/${single}/img`);
  assert.deepEqual([img.status, img.res.headers.get('cache-control')], [200, 'public, max-age=600']);
  const all = (await s.call('GET', '/shares', { token: a.token })).data.items;
  assert.equal(all.find((x) => x.rid === 'r1').id, single);
});

test('разметка из названия подборки, оценки, категории и статуса на странице — только текстом', async () => {
  const { s, a, b, put, post } = await setup();
  const bad = '<img src=x onerror=alert(1)>"\'&';
  assert.equal((await s.shelf(a, [rating('x1', bad, { catName: bad, status: bad, photo: { url: 'https://e.test/a.png"><script>' } })])).status, 200);
  const l = (await put(a, { title: '</title><script>alert(1)</script>', items: [{ rid: 'x1' }] })).data.list;
  const code = (await post(a, 'share', { id: l.id })).data.code;
  const forked = (await post(b, 'fork', { code })).data.list;
  const theirs = (await post(b, 'share', { id: forked.id })).data.code;
  for (const c of [code, theirs]) {
    const { status, html } = await page(s, c);
    assert.equal(status, 200);
    assert.ok(!html.includes('<script') && !html.includes('<img src=x'), html);
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  }
});

test('удаление аккаунта: подборки и ссылки стираются, чужая копия остаётся', async () => {
  const { s, a, b, post, make, lists } = await setup();
  const { code } = await make();
  await post(b, 'fork', { code });
  assert.equal((await s.call('POST', '/account/delete', { token: a.token, body: { password: a.pass, confirm: '@author' } })).status, 200);
  assert.equal(s.q('SELECT COUNT(*) AS n FROM collections WHERE user_id = ?', a.id)[0].n, 0);
  assert.equal(s.q('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?', a.id)[0].n, 0);
  assert.equal((await page(s, code)).status, 404);
  assert.equal((await lists(b)).length, 1);
});

test('скрытая сейчас оценка переживает правку подборки и возвращается', async () => {
  const { s, a, open, friendly, put, lists, make } = await setup();
  const { id } = await make();
  await s.shelf(a, [later(open, { vis: 'private' })]);
  const r = await put(a, { id, items: [] }); // убрали r2; r1 страница не видит и не присылает
  assert.deepEqual(r.data.list.items, []);
  await s.shelf(a, [later(open, { vis: 'public', updatedAt: '2026-03-01T00:00:00Z' }), friendly]);
  assert.deepEqual((await lists(a))[0].items.map((x) => x.rid), ['r1']);
});
