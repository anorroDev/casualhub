// «Запечатанные конверты» (functions/_lib/seals.js): до своей оценки чужие баллы не видны ни одним путём, награда — один раз
// node --test tests/seals.test.mjs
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


let pid = 0;
const rate = (name, total, extra = {}) => ({ id: 'r' + (++pid), name, total, catName: 'Фильмы', scores: [{ name: 'Сюжет', value: total }], note: 'тайный отзыв', createdAt: new Date().toISOString(), ...extra });

async function world() {
  const s = await site({ LEVELS: '1' });
  const a = await s.join('anna'), b = await s.join('boris');
  await s.friends(a, b);
  const put = async (u, ratings) => assert.equal((await s.shelf(u, ratings)).status, 200);
  const get = async (u, path) => { const r = await s.call('GET', path, { token: u.token }); assert.equal(r.status, 200, path + ' ' + JSON.stringify(r.data)); return r.data; };
  return { ...s, a, b, put, get };
}
const clean = (body, what) => { const t = JSON.stringify(body); assert.ok(!t.includes('тайный отзыв') && !t.includes('7.3'), what + ': ' + t); };

test('запечатано на всех путях, пока друг не оценил сам', async () => {
  const w = await world();
  const album = rate('Альбом', 7.3, { id: 'al', catName: 'Музыка', tracks: [{ n: 1, t: 'раз', v: 7.3 }, { n: 2, t: 'два', v: 7.3 }] });
  await w.put(w.a, [rate('Дюна', 7.3), album, rate('Открытая', 6, { vis: 'public', note: '' }), rate('Моя', 5, { vis: 'private' })]);
  const shelf = await w.get(w.b, '/shelf/' + w.a.id);
  clean(shelf, 'shelf');
  const dune = shelf.ratings.find((r) => r.name === 'Дюна');
  assert.deepEqual([dune.total, dune.scores, dune.sealed.until > Date.now()], [null, [], true]);
  assert.equal(shelf.ratings.find((r) => r.name === 'Открытая').total, 6);
  clean(await w.get(w.b, '/feed'), 'activity');
  clean(await w.get(w.b, '/music/album-friends?name=' + encodeURIComponent('Альбом')), 'album');
  clean(await w.get(w.b, '/levels/mail'), 'weekly');
  clean(await w.get(w.b, '/guess'), 'guess');
  const list = await w.get(w.b, '/seals');
  clean(list, 'seals');
  assert.deepEqual(list.sealed.map((x) => x.title).sort(), ['Альбом', 'Дюна']);
  assert.equal((await w.get(w.a, '/shelf/' + w.a.id)).ratings.find((r) => r.name === 'Дюна').total, 7.3);
  // та же категория нужна: тёзка из другой не вскрывает
  await w.put(w.b, [rate('дюна', 2, { catName: 'Книги', note: '' })]);
  clean(await w.get(w.b, '/shelf/' + w.a.id), 'другая категория');
});

test('совпали — по 3 рофлана один раз; разошлись — скандал; старое не запечатано', async () => {
  const w = await world();
  const old = rate('Старьё', 9, { createdAt: '2020-01-01T00:00:00Z' });
  await w.put(w.a, [old, rate('Дюна', 8), rate('Чужой', 10)]);
  assert.equal((await w.get(w.b, '/shelf/' + w.a.id)).ratings.find((r) => r.name === 'Старьё').total, 9);
  const mine = [rate('дюна', 7, { note: '' }), rate('Чужой', 2, { note: '' })];
  await w.put(w.b, mine);
  await w.put(w.b, []);
  await w.put(w.b, mine);
  const log = () => w.env.DB.raw.prepare("SELECT user_id, delta FROM shop_log WHERE reason = 'seal'").all();
  assert.deepEqual(log().map((x) => x.delta), [3, 3]);
  // удалил и оценил заново — второй награды нет
  await w.call('PUT', '/shelf', { token: w.b.token, body: { ratings: [], deleted: mine.map((r) => ({ id: r.id, at: Date.now() })) } });
  await w.put(w.b, [rate('Дюна', 8, { note: '' })]);
  assert.equal(log().length, 2);
  const list = await w.get(w.b, '/seals');
  assert.equal(list.sealed.length, 1, 'удалил свою «Чужой» — конверт снова закрыт');
  const d = list.opened.find((x) => x.title === 'Дюна');
  assert.deepEqual([d.by, d.mine, d.theirs, d.reward, d.scandal], ['me', 7, 8, 3, false]);
  assert.equal(list.opened.find((x) => x.title === 'Чужой').scandal, true);
  assert.equal((await w.get(w.a, '/seals')).opened.find((x) => x.title === 'Дюна').by, 'friend');
});

test('в копию базы не попадают коды из писем и устройства', async () => {
  const { SKIP } = await import('../rt/backup.js');
  assert.ok(SKIP.has('mail_codes') && SKIP.has('devices'));
});
