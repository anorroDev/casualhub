// Адреса API целиком — functions/api/[[path]].js через onRequest, как их зовёт Cloudflare: вход, защита, полка, реакции,
// комментарии, фото, ссылки на отзыв, удаление аккаунта. База — SQLite в памяти (node:sqlite) с тем же видом, что у D1.
// node --test tests/api.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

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
const sha = (s) => createHash('sha256').update(s).digest('hex');
const iso = (t) => new Date(t).toISOString();
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// код из приложения-аутентификатора для секрета base32 (RFC 6238, как у сервера)
function totp(secret, step = Math.floor(Date.now() / 30e3)) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, val = 0;
  const key = [];
  for (const c of secret) { val = ((val << 5) | A.indexOf(c)) & 0xffff; bits += 5; if (bits >= 8) { key.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 4294967296), 0); msg.writeUInt32BE(step >>> 0, 4);
  const h = createHmac('sha1', Buffer.from(key)).update(msg).digest();
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}
const xp = (s, uid, kind, ref) => s.one('SELECT gone FROM xp_log WHERE user_id = ? AND kind = ? AND ref = ?', uid, kind, ref);

test('защита: включить приложение-аутентификатор и вход по коду — только с текущим паролем; новый пароль выключает вход по коду', async () => {
  const s = await site();
  const u = await s.join('tester');
  const start = await s.call('POST', '/2fa/start', { token: u.token });
  assert.equal(start.status, 200);
  const code = totp(start.data.secret);
  // укравший сеанс пароля не знает — подключить своё приложение не выйдет
  let r = await s.call('POST', '/2fa/enable', { token: u.token, body: { code, password: '' } });
  assert.deepEqual([r.status, r.data.error], [403, 'Чтобы включить защиту, впиши текущий пароль.']);
  // вкладка со старой страницей Настроек пароля не шлёт вовсе: ей — «обнови», и попытка не тратится
  r = await s.call('POST', '/2fa/enable', { token: u.token, body: { code } });
  assert.deepEqual([r.status, r.data.error], [409, 'Страница устарела: обнови её и впиши текущий пароль.']);
  r = await s.call('POST', '/2fa/enable', { token: u.token, body: { code, password: 'не тот пароль' } });
  assert.deepEqual([r.status, r.data.error], [403, 'Текущий пароль не подходит.']);
  assert.equal(s.one('SELECT totp FROM users WHERE id = ?', u.id).totp, null);
  r = await s.call('POST', '/2fa/enable', { token: u.token, body: { code, password: u.pass } });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.twoFactor, true);
  const backup = r.data.codes;
  assert.equal(backup.length, 10);
  // вход по коду без пароля: включить — тоже с паролем, и неверный пароль запасной код не тратит
  r = await s.call('POST', '/2fa/free', { token: u.token, body: { on: true, code: backup[0], password: '' } });
  assert.deepEqual([r.status, r.data.error], [403, 'Чтобы включить вход по коду, впиши текущий пароль.']);
  r = await s.call('POST', '/2fa/free', { token: u.token, body: { on: true, code: backup[0] } });
  assert.deepEqual([r.status, r.data.error], [409, 'Страница устарела: обнови её и впиши текущий пароль.']);
  r = await s.call('POST', '/2fa/free', { token: u.token, body: { on: true, code: backup[0], password: u.pass } });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.codeLogin, true);
  assert.equal(JSON.parse(s.one('SELECT totp FROM users WHERE id = ?', u.id).totp).codes.length, 9, 'потрачен один запасной код');
  // смена пароля: вход по коду выключается, остальное в защите на месте
  r = await s.call('PUT', '/account', { token: u.token, body: { password: 'новый-пароль-2', current: u.pass } });
  assert.equal(r.status, 403, 'с 2FA одного пароля мало');
  assert.equal(r.data.need2fa, true);
  r = await s.call('PUT', '/account', { token: u.token, body: { password: 'новый-пароль-2', current: u.pass, code: backup[2] } });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.codeLogin, false);
  assert.equal(r.data.user.twoFactor, true);
  let t = JSON.parse(s.one('SELECT totp FROM users WHERE id = ?', u.id).totp);
  assert.equal(t.free, undefined);
  assert.equal(t.s, start.data.secret);
  assert.equal(t.codes.length, 8);
  // включили снова, потом сбросили пароль по ссылке из письма — тоже выключается
  r = await s.call('POST', '/2fa/free', { token: u.token, body: { on: true, code: backup[1], password: 'новый-пароль-2' } });
  assert.equal(r.data.user.codeLogin, true);
  const tok = 'ab'.repeat(32);
  s.env.DB.raw.prepare("INSERT INTO mail_tokens (hash, user_id, kind, email, expires_at) VALUES (?, ?, 'reset', ?, ?)").run(sha(tok), u.id, 'tester@mail.test', Date.now() + 3600e3);
  r = await s.call('POST', '/password/reset', { body: { token: tok, password: 'третий-пароль-3' } });
  assert.equal(r.status, 200);
  t = JSON.parse(s.one('SELECT totp FROM users WHERE id = ?', u.id).totp);
  assert.equal(t.free, undefined);
  assert.equal(t.s, start.data.secret, 'сброс пароля по почте защиту не снимает');
});

test('сброс пароля: ссылка на прежнюю почту после смены почты не работает и не «подтверждает» новую', async () => {
  const s = await site();
  const u = await s.join('mailer');
  const token = (t, email) => s.env.DB.raw.prepare("INSERT INTO mail_tokens (hash, user_id, kind, email, expires_at) VALUES (?, ?, 'reset', ?, ?)").run(sha(t), u.id, email, Date.now() + 3600e3);
  const t1 = '1a'.repeat(32), t2 = '2b'.repeat(32), t3 = '3c'.repeat(32);
  token(t1, 'mailer@mail.test');
  // почту сменили: старые ссылки на сброс гаснут сразу
  assert.equal((await s.call('PUT', '/account', { token: u.token, body: { email: 'new@mail.test', current: u.pass } })).status, 200);
  assert.equal(s.one('SELECT used FROM mail_tokens WHERE hash = ?', sha(t1)).used, 1);
  let r = await s.call('POST', '/password/reset', { body: { token: t1, password: 'чужой-пароль-1' } });
  assert.deepEqual([r.status, r.data.error], [400, 'Ссылка устарела или уже использована. Запроси новое письмо.']);
  // и даже не погашенная ссылка на прежнюю почту (письмо ушло до смены) — не подходит
  token(t2, 'mailer@mail.test');
  r = await s.call('POST', '/password/reset', { body: { token: t2, password: 'чужой-пароль-2' } });
  assert.equal(r.status, 400);
  assert.equal(s.one('SELECT email_ok FROM users WHERE id = ?', u.id).email_ok, 0, 'новая почта не стала подтверждённой');
  assert.equal((await s.call('POST', '/login', { body: { login: 'mailer', password: u.pass } })).status, 200, 'пароль прежний');
  // ссылка на нынешнюю почту — работает и подтверждает её
  token(t3, 'new@mail.test');
  r = await s.call('POST', '/password/reset', { body: { token: t3, password: 'новый-пароль-3' } });
  assert.equal(r.status, 200);
  assert.equal(s.one('SELECT email_ok FROM users WHERE id = ?', u.id).email_ok, 1);
  assert.equal((await s.call('POST', '/login', { body: { login: 'mailer', password: 'новый-пароль-3' } })).status, 200);
});

test('сброс пароля: почту сменили между проверкой ссылки и записью — пароль прежний, и сеансы не закрыты', async () => {
  const s = await site();
  const u = await s.join('racer');
  const tok = '4d'.repeat(32);
  s.env.DB.raw.prepare("INSERT INTO mail_tokens (hash, user_id, kind, email, expires_at) VALUES (?, ?, 'reset', ?, ?)").run(sha(tok), u.id, 'racer@mail.test', Date.now() + 3600e3);
  const batch = s.env.DB.batch;
  // почту меняют в ту же секунду: проверка ссылки её ещё не видела, пачка записи пароля — уже видит
  s.env.DB.batch = async (list) => {
    if (list[0] && /^UPDATE users SET pass_hash/.test(list[0].sql)) s.env.DB.raw.prepare('UPDATE users SET email = ? WHERE id = ?').run('other@mail.test', u.id);
    return batch(list);
  };
  const r = await s.call('POST', '/password/reset', { body: { token: tok, password: 'чужой-пароль-9' } });
  s.env.DB.batch = batch;
  assert.equal(r.status, 400);
  assert.equal((await s.call('GET', '/me', { token: u.token })).status, 200, 'сеанс хозяина жив');
  assert.equal((await s.call('POST', '/login', { body: { login: 'racer', password: u.pass } })).status, 200, 'пароль прежний');
});

test('вход: чужие неверные пароли с одной сети не запирают хозяина; со всех сетей — общий потолок', async () => {
  const s = await site();
  const u = await s.join('owner');
  const login = (password, ip) => s.call('POST', '/login', { body: { login: 'owner', password }, ip });
  for (let i = 0; i < 10; i++) assert.equal((await login('мимо-' + i, '203.0.113.7')).status, 401);
  assert.equal((await login('мимо', '203.0.113.7')).status, 429, 'одиннадцатая попытка с той же сети — подожди');
  assert.equal((await login(u.pass, '203.0.113.7')).status, 429, 'и с верным паролем с этой сети — тоже');
  assert.equal((await login(u.pass, '198.51.100.20')).status, 200, 'хозяин со своей сети входит');
  // IPv6: вся сеть /64 — одна сеть
  for (let i = 0; i < 10; i++) await login('мимо', '2001:db8:1:2::' + (i + 1).toString(16));
  assert.equal((await login(u.pass, '2001:db8:1:2:ffff::1')).status, 429);
  assert.equal((await login(u.pass, '2001:db8:1:3::1')).status, 200);
  // подбор с многих сетей упирается в общий потолок аккаунта (100 за 15 минут)
  s.env.DB.raw.exec('DELETE FROM attempts');
  for (let net = 0; net < 10; net++) for (let i = 0; i < 10; i++) await login('мимо', `192.0.2.${net + 1}`);
  assert.equal((await login(u.pass, '198.51.100.99')).status, 429);
  // сброс пароля по почте снимает все счётчики аккаунта
  const tok = 'cd'.repeat(32);
  s.env.DB.raw.prepare("INSERT INTO mail_tokens (hash, user_id, kind, email, expires_at) VALUES (?, ?, 'reset', 'owner@mail.test', ?)").run(sha(tok), u.id, Date.now() + 3600e3);
  assert.equal((await s.call('POST', '/password/reset', { body: { token: tok, password: 'новый-пароль-4' }, ip: '198.51.100.5' })).status, 200);
  assert.equal(s.one("SELECT COUNT(*) AS n FROM attempts WHERE key LIKE 'login-acc:' || ? || '%'", u.id).n, 0);
  assert.equal((await login('новый-пароль-4', '192.0.2.1')).status, 200);
});

test('лимиты «с адреса» (вход, регистрация, QR-код): у IPv6 — вся сеть /64, новый адрес в той же сети их не обходит', async () => {
  const s = await site();
  const v6 = (net, i) => `2001:db8:${net}::${(i + 1).toString(16)}`;
  // перебор паролей по разным аккаунтам (их лимиты не срабатывают): 30 с сети, дальше — подожди
  for (let i = 0; i < 30; i++) assert.equal((await s.call('POST', '/login', { body: { login: 'nobody' + i, password: 'мимо-' + i }, ip: v6('a:1', i) })).status, 401);
  assert.equal((await s.call('POST', '/login', { body: { login: 'nobody', password: 'мимо' }, ip: '2001:db8:a:1:ffff::9' })).status, 429);
  assert.equal((await s.call('POST', '/login', { body: { login: 'nobody', password: 'мимо' }, ip: '2001:db8:a:2::1' })).status, 401, 'соседняя сеть /64 — своя');
  // регистрации: 10 в час с сети
  const reg = (i, ip) => s.call('POST', '/register', { body: { username: 'Новичок ' + i, handle: 'newbie_' + i, password: 'пароль-новичка-' + i, email: `newbie${i}@mail.test` }, ip });
  for (let i = 0; i < 10; i++) assert.equal((await reg(i, v6('b:1', i))).status, 200);
  assert.equal((await reg(10, '2001:db8:b:1:abcd::1')).status, 429);
  assert.equal((await reg(11, '2001:db8:b:2::1')).status, 200);
  // коды входа по QR: 30 за полчаса с сети
  for (let i = 0; i < 30; i++) assert.equal((await s.call('POST', '/qr/new', { body: {}, ip: v6('c:1', i) })).status, 200);
  assert.equal((await s.call('POST', '/qr/new', { body: {}, ip: '2001:db8:c:1::ffff' })).status, 429);
  assert.equal((await s.call('POST', '/qr/new', { body: {}, ip: '2001:db8:c:2::1' })).status, 200);
});

test('заблокированный администрацией: его полку не отдаём ни друзьям, ни гостям', async () => {
  const s = await site();
  const a = await s.join('viewer'), b = await s.join('banned1');
  await s.friends(a, b);
  await s.shelf(b, [{ id: 'pub1', name: 'Всем', vis: 'public' }, { id: 'fr1', name: 'Друзьям' }]);
  const shelf = (token) => s.call('GET', `/shelf/${b.id}`, { token });
  assert.equal((await shelf(a.token)).data.ratings.length, 2);
  assert.equal((await shelf(undefined)).data.ratings.length, 1);
  s.env.DB.raw.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(b.id);
  assert.equal((await shelf(a.token)).status, 404, 'другу — нет');
  assert.equal((await shelf(undefined)).status, 404, 'гостю — нет');
  // админ со входом в админку видит, даже если он в друзьях у заблокированного
  s.env.DB.raw.prepare("UPDATE users SET uname = 'anorro' WHERE id = ?").run(a.id); // имя из ADMIN_HANDLES
  s.env.DB.raw.prepare("INSERT INTO admins (user_id, handle, at) VALUES (?, 'anorro', 1)").run(a.id);
  s.env.DB.raw.prepare('INSERT INTO admin_sessions (token_hash, user_id, until) VALUES (?, ?, ?)').run(createHash('sha256').update(a.token).digest('hex'), a.id, Date.now() + 3600e3);
  const adm = await shelf(a.token);
  assert.equal(adm.status, 200, 'админу-другу — да');
  assert.equal(adm.data.ratings.length, 2);
});

test('рейтинг IMDb: гость получает только то, что уже в базе, — сам не ищет фильмы и не тратит запросы OMDb', async () => {
  const s = await site({ OMDB_KEY: 'test-key' });
  const real = globalThis.fetch, asked = [];
  const reply = (d) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (String(url).includes('omdbapi.com')) return reply({ Response: 'True', imdbRating: '7.6', imdbVotes: '1,000', Ratings: [], Type: 'movie', Poster: 'N/A' });
    return reply({ d: [{ id: 'tt0111161', l: 'Film', y: 1994, qid: 'movie' }] });
  };
  try {
    const items = [{ k: 'film|1994', name: 'Film', year: 1994 }, { k: 'tt0000001', id: 'tt0000001', name: 'X' }];
    const guest = await s.call('POST', '/imdb', { body: { items } });
    assert.equal(guest.status, 200);
    assert.deepEqual(guest.data.items, {}, 'гостю — ничего нового');
    assert.equal(asked.length, 0, 'без входа ни поиска, ни OMDb');
    const u = await s.join('cinephile');
    const mine = await s.call('POST', '/imdb', { token: u.token, body: { items } });
    assert.equal(mine.data.items['film|1994'].r, 7.6, 'вошедшему ищется');
    const n = asked.length;
    assert.ok(n > 0);
    const again = await s.call('POST', '/imdb', { body: { items } });
    assert.equal(again.data.items['film|1994'].r, 7.6, 'найденное гость видит из базы');
    assert.equal(asked.length, n);
  } finally { globalThis.fetch = real; }
});

test('советы «от друзей» из кэша: бывшего друга и оценок, ставших «только я», в них больше нет', async () => {
  const s = await site();
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('{}', { headers: { 'content-type': 'application/json' } });
  try {
    const a = await s.join('reader'), b = await s.join('pal1'), c = await s.join('pal2');
    await s.friends(a, b);
    await s.friends(a, c);
    const film = (id, name, at, vis) => ({ id, name, cat: 'c1', catName: 'Фильмы', scores: [{ id: 'k', v: 9 }], total: 9, at, ...(vis ? { vis } : {}) });
    await s.shelf(b, [film('b1', 'Фильм Б', 1)]);
    await s.shelf(c, [film('c1', 'Фильм В', 1)]);
    const recs = async () => (await s.call('GET', '/recs', { token: a.token })).data.friends.map((x) => x.title).sort();
    assert.deepEqual(await recs(), ['Фильм Б', 'Фильм В']);
    assert.equal((await s.call('POST', '/friends/remove', { token: b.token, body: { userId: a.id } })).status, 200);
    await s.shelf(c, [film('c1', 'Фильм В', 2, 'private')]);
    assert.equal(s.one('SELECT COUNT(*) AS n FROM recs WHERE user_id = ? AND data IS NOT NULL', a.id).n, 1, 'подбор тот же, из кэша');
    assert.deepEqual(await recs(), []);
    // полка, записанная до колонки priv: список «только я» считается из самих оценок в том же запросе
    s.env.DB.raw.prepare('UPDATE shelves SET priv = NULL WHERE user_id = ?').run(c.id);
    assert.deepEqual(await recs(), []);
    // испорченная полка друга: запрос не падает, а его советы не показываются
    s.env.DB.raw.prepare("UPDATE shelves SET data = '{broken', priv = NULL WHERE user_id = ?").run(c.id);
    const broken = await s.call('GET', '/recs', { token: a.token });
    assert.equal(broken.status, 200);
    assert.deepEqual(broken.data.friends, []);
  } finally { globalThis.fetch = real; }
});

test('удалили сразу больше сотни оценок: фото, превью, ссылки, реакции и комментарии уходят у всех', async () => {
  const s = await site();
  const a = await s.join('collector'), b = await s.join('critic');
  await s.friends(a, b);
  const N = 130, ids = Array.from({ length: N }, (_, i) => 'm' + i);
  const t0 = Date.now() - 60e3; // отметки об удалении старше полугода сервер не хранит — время настоящее
  await s.shelf(a, ids.map((id) => ({ id, name: 'Оценка ' + id, cat: 'c1', catName: 'Игры', scores: [{ id: 'k', v: 7 }], total: 7, at: t0 })));
  const put = s.env.DB.raw.prepare('INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, 1)');
  const share = s.env.DB.raw.prepare('INSERT INTO shares (id, owner_id, rid, created_at) VALUES (?, ?, ?, 1)');
  for (const id of ids) { put.run(`${a.id}:${id}`, a.id, PNG); put.run(`${a.id}:${id}.t`, a.id, PNG); share.run('s_' + id, a.id, id); }
  put.run(`${a.id}:keep`, a.id, PNG); // фото оценки, которая остаётся
  const last = ids[N - 1];
  assert.equal((await s.call('PUT', `/react/${a.id}/${last}`, { token: b.token, body: { emoji: 'fire' } })).status, 200);
  assert.equal((await s.call('POST', `/comments/${a.id}/r.${last}`, { token: b.token, body: { text: 'Хорошая оценка' } })).status, 200);
  const gone = await s.shelf(a, [{ id: 'keep', name: 'Осталась', cat: 'c1', catName: 'Игры', scores: [{ id: 'k', v: 7 }], total: 7, at: t0 + 1 }], ids.map((id) => ({ id, at: t0 + 1 })));
  assert.equal(gone.status, 200);
  assert.deepEqual(s.q('SELECT key FROM photos WHERE user_id = ?', a.id).map((x) => x.key), [`${a.id}:keep`], 'фото и превью ушли у всех ' + N + ', у оставшейся — на месте');
  assert.equal(s.one('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?', a.id).n, 0);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM reactions WHERE owner_id = ?', a.id).n, 0);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM comments WHERE owner_id = ?', a.id).n, 0);
});

test('альбом с огромным числом треков: в базу и другу — только разумные номера (кардиограмма вешала вкладку смотрящего)', async () => {
  const s = await site();
  const a = await s.join('albumist'), b = await s.join('listener');
  await s.friends(a, b);
  const album = { id: 'al1', name: 'Альбом', cat: 'c1', catName: 'Музыка', scores: [{ id: 'k', v: 8 }], total: 8, at: Date.now() - 1000, trackCount: 4e9, tracks: [{ n: 1, v: 8 }, { n: 1e9, v: 9 }, { n: '3', v: 7 }], skip: [2, 5e8] };
  assert.equal((await s.shelf(a, [album])).status, 200);
  const saved = JSON.parse(s.one('SELECT data FROM shelves WHERE user_id = ?', a.id).data).ratings[0];
  assert.equal(saved.trackCount, 400, 'при записи');
  assert.deepEqual(saved.tracks.map((t) => +t.n), [1, 3]);
  // записанное раньше этой проверки чистится при чтении другом
  s.env.DB.raw.prepare('UPDATE shelves SET data = ? WHERE user_id = ?').run(JSON.stringify({ ratings: [album], deleted: [] }), a.id);
  const r = (await s.call('GET', `/shelf/${a.id}`, { token: b.token })).data.ratings.find((x) => x.id === 'al1');
  assert.equal(r.trackCount, 400);
  assert.deepEqual(r.tracks.map((t) => +t.n), [1, 3]);
  assert.deepEqual(r.skip, [2]);
});

test('заявка в друзья: пока её не приняли, время правок оценок другой стороны не видно', async () => {
  const s = await site();
  const a = await s.join('watcher'), b = await s.join('watched');
  assert.equal((await s.call('POST', '/friends/request', { token: a.token, body: { handle: b.handle } })).status, 200);
  await s.shelf(b, [{ id: 'p1', name: 'Только я', vis: 'private' }]);
  await s.shelf(a, [{ id: 'q1', name: 'Своя' }]);
  const list = async (u) => (await s.call('GET', '/friends', { token: u.token })).data;
  assert.equal((await list(a)).outgoing[0].updatedAt, null, 'отправивший заявку не следит за правками');
  assert.equal((await list(b)).incoming[0].updatedAt, null, 'и получивший — тоже');
  assert.equal((await s.call('POST', '/friends/accept', { token: b.token, body: { userId: a.id } })).status, 200);
  assert.equal(typeof (await list(a)).friends[0].updatedAt, 'number', 'другу — как раньше');
});

test('встречная заявка в друзья — дружба и опыт за нового друга обоим, как при «Принять»', async () => {
  const s = await site({ LEVELS: '1' });
  const a = await s.join('alice'), b = await s.join('bobby');
  assert.equal((await s.call('POST', '/friends/request', { token: a.token, body: { handle: 'bobby' } })).data.status, 'pending');
  const r = await s.call('POST', '/friends/request', { token: b.token, body: { handle: 'alice' } });
  assert.equal(r.data.status, 'accepted');
  assert.equal(xp(s, a.id, 'friend', b.id).gone, 0);
  assert.equal(xp(s, b.id, 'friend', a.id).gone, 0);
});

test('полка: время из будущего не держит оценку — её можно изменить и удалить, в том числе застрявшую раньше', async () => {
  const s = await site();
  const u = await s.join('clock');
  const now = Date.now(), future = iso(now + 30 * 864e5);
  const put = await s.shelf(u, [{ id: 'r1', name: 'Спешащие часы', createdAt: future, updatedAt: future }]);
  assert.equal(put.status, 200);
  const stored = () => JSON.parse(s.one('SELECT data FROM shelves WHERE user_id = ?', u.id).data).ratings;
  const r1 = stored().find((r) => r.id === 'r1');
  assert.ok(+new Date(r1.updatedAt) <= Date.now() && +new Date(r1.createdAt) <= Date.now(), 'время не позже, чем сейчас');
  // страница узнаёт часы сервера — и после отправки, и когда забирает свою полку: по ним она обрезает свою копию (clampFuture)
  assert.equal(+new Date(r1.updatedAt), put.data.now, 'обрезано ровно до now из ответа');
  const own = await s.call('GET', '/shelf/' + u.id, { token: u.token });
  assert.ok(Math.abs(own.data.now - Date.now()) < 60e3);
  assert.equal((await s.shelf(u, [], [{ id: 'r1', at: Date.now() + 1 }])).status, 200);
  assert.equal(stored().length, 0, 'удаление с другого устройства прошло');
  // оценка, записанная из будущего до этой проверки: правка с верными часами всё равно проходит
  s.env.DB.raw.prepare('UPDATE shelves SET data = ?, updated_at = ? WHERE user_id = ?').run(JSON.stringify({ ratings: [{ id: 'r2', name: 'Старое', updatedAt: future }], deleted: [] }), now - 3600e3, u.id);
  await s.shelf(u, [{ id: 'r2', name: 'Новое', updatedAt: iso(now - 60e3) }]);
  assert.equal(stored().find((r) => r.id === 'r2').name, 'Новое');
});

test('подписки: /follow меняет только своё поле — оценки, записанные в это же время, не откатываются', async () => {
  const s = await site();
  const u = await s.join('follower');
  await s.shelf(u, [{ id: 'r1', name: 'Первая', updatedAt: iso(Date.now() - 1000) }]);
  // пока /follow делает своё, другое устройство дописывает оценку (раньше /follow записывал прочитанную копию целиком)
  const raw = s.env.DB.prepare;
  let armed = true;
  s.env.DB.prepare = (sql) => {
    if (armed && /INSERT INTO shelves/.test(sql)) {
      armed = false;
      const d = JSON.parse(s.one('SELECT data FROM shelves WHERE user_id = ?', u.id).data);
      d.ratings.push({ id: 'r2', name: 'Вторая', updatedAt: iso(Date.now()) });
      s.env.DB.raw.prepare('UPDATE shelves SET data = ? WHERE user_id = ?').run(JSON.stringify(d), u.id);
    }
    return raw(sql);
  };
  const r = await s.call('PUT', '/follow', { token: u.token, body: { ids: ['f1', 'f2', 'bad id!'], at: 100 } });
  s.env.DB.prepare = raw;
  assert.deepEqual([...r.data.ids], ['f1', 'f2']);
  const d = JSON.parse(s.one('SELECT data FROM shelves WHERE user_id = ?', u.id).data);
  assert.deepEqual(d.ratings.map((x) => x.id), ['r1', 'r2'], 'оценка с другого устройства на месте');
  assert.deepEqual(d.follow, { ids: ['f1', 'f2'], at: 100 });
  // выбор старше того, что на сервере, не записывается: сервер отдаёт свой
  const old = await s.call('PUT', '/follow', { token: u.token, body: { ids: ['zz'], at: 50 } });
  assert.deepEqual([...old.data.ids], ['f1', 'f2']);
  assert.deepEqual((await s.call('GET', '/follow', { token: u.token })).data, { ids: ['f1', 'f2'], at: 100 });
  // полки ещё нет — заводится; полка старого вида (просто список) — становится новой
  const v = await s.join('newbie');
  assert.deepEqual([...(await s.call('PUT', '/follow', { token: v.token, body: { ids: ['x'], at: 1 } })).data.ids], ['x']);
  s.env.DB.raw.prepare('UPDATE shelves SET data = ? WHERE user_id = ?').run(JSON.stringify([{ id: 'a1', name: 'Старый вид' }]), v.id);
  await s.call('PUT', '/follow', { token: v.token, body: { ids: ['y'], at: 2 } });
  const dv = JSON.parse(s.one('SELECT data FROM shelves WHERE user_id = ?', v.id).data);
  assert.deepEqual([dv.ratings[0].id, dv.follow.ids[0]], ['a1', 'y']);
});

test('реакции: только на оценку или тир-лист, которые у друга есть и видны ему', async () => {
  const s = await site({ LEVELS: '1' });
  const a = await s.join('reacter'), b = await s.join('target');
  await s.friends(a, b);
  await s.shelf(b, [{ id: 'r1', name: 'Видна друзьям' }, { id: 'r2', name: 'Только я', vis: 'private' }]);
  const tier = (id, priv) => s.env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, ?, ?, ?, ?)').run(b.id, id, '{}', '{}', priv, 1);
  tier('t1', 0); tier('t2', 1);
  const react = (rid) => s.call('PUT', `/react/${b.id}/${rid}`, { token: a.token, body: { emoji: 'fire' } });
  assert.equal((await react('r1')).status, 200);
  assert.equal((await react('t.t1')).status, 200);
  for (const [rid, err] of [['fake1', 'Нет такой оценки.'], ['r2', 'Нет такой оценки.'], ['t.t2', 'Нет такого тир-листа.'], ['t.nope', 'Нет такого тир-листа.']]) {
    const r = await react(rid);
    assert.deepEqual([r.status, r.data.error], [404, err], rid);
    assert.equal(xp(s, a.id, 'react', `${b.id}:${rid}`), undefined, 'за выдуманное опыта нет: ' + rid);
  }
  assert.equal(s.one('SELECT COUNT(*) AS n FROM reactions WHERE owner_id = ?', b.id).n, 2);
  assert.equal(xp(s, a.id, 'react', `${b.id}:r1`).gone, 0);
  // убрать свою реакцию можно всегда
  assert.equal((await s.call('PUT', `/react/${b.id}/r1`, { token: a.token, body: {} })).data.removed, true);
});

test('стало «только я» (оценка или тир-лист): ветку комментариев и реакции под ним друг больше не видит и не пишет туда', async () => {
  const s = await site();
  const a = await s.join('friendly'), b = await s.join('owner2');
  await s.friends(a, b);
  const at = Date.now() - 60e3;
  await s.shelf(b, [{ id: 'r1', name: 'Пока видна', createdAt: at, updatedAt: at }]);
  const tier = (priv) => s.env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET private = excluded.private').run(b.id, 't1', '{}', '{}', priv, 1);
  tier(0);
  const say = (u, target, text) => s.call('POST', `/comments/${b.id}/${target}`, { token: u.token, body: { text } });
  const read = (u, target) => s.call('GET', `/comments/${b.id}/${target}`, { token: u.token });
  const reacts = async (u) => (await s.call('GET', `/reacts/${b.id}`, { token: u.token })).data.items.map((x) => x.rid).sort();
  for (const target of ['r.r1', 't.t1']) {
    assert.equal((await say(a, target, 'друг пишет под ' + target)).status, 200);
    assert.equal((await say(b, target, 'хозяин отвечает под ' + target)).status, 200);
  }
  for (const rid of ['r1', 't.t1']) assert.equal((await s.call('PUT', `/react/${b.id}/${rid}`, { token: a.token, body: { emoji: 'fire', text: 'огонь' } })).status, 200);
  assert.deepEqual(await reacts(a), ['r1', 't.t1']);
  // оценку и тир-лист закрыли: «только я»
  await s.shelf(b, [{ id: 'r1', name: 'Пока видна', vis: 'private', createdAt: at, updatedAt: at + 1000 }]);
  tier(1);
  for (const target of ['r.r1', 't.t1']) {
    assert.deepEqual((await read(a, target)).data.items, [], 'ветку не читает: ' + target);
    assert.equal((await say(a, target, 'всё ещё пишу сюда')).status, 404, 'и не пишет: ' + target);
    assert.equal((await read(b, target)).data.items.length, 2, 'хозяин видит свою ветку: ' + target);
  }
  assert.deepEqual(await reacts(a), [], 'реакции на закрытое другу не видны');
  assert.deepEqual(await reacts(b), ['r1', 't.t1'], 'хозяину — все');
  // выдуманная цель — тоже «нет такой», а стена — как раньше
  assert.equal((await say(a, 'r.nope', 'под выдуманной оценкой')).status, 404);
  assert.equal((await say(a, 'wall', 'на стене можно')).status, 200);
});

test('ответ на комментарий: ветка в один уровень, чужую ветку и удалённый комментарий не ответить', async () => {
  const s = await site();
  const a = await s.join('asker'), b = await s.join('keeper');
  await s.friends(a, b);
  const at = Date.now() - 60e3;
  await s.shelf(b, [{ id: 'r1', name: 'Оценка', createdAt: at, updatedAt: at }, { id: 'r2', name: 'Другая', createdAt: at, updatedAt: at }]);
  const say = (u, target, body) => s.call('POST', `/comments/${b.id}/${target}`, { token: u.token, body });
  const top = (await say(a, 'r.r1', { text: 'верх' })).data.item.id;
  const reply = (await say(b, 'r.r1', { text: 'ответ', parent: top })).data.item;
  assert.equal(reply.parent, top);
  assert.equal((await say(a, 'r.r1', { text: 'ответ на ответ', parent: reply.id })).data.item.parent, top, 'под тот же верхний');
  assert.equal((await say(a, 'r.r2', { text: 'не та ветка', parent: top })).status, 404);
  assert.equal((await say(a, 'r.r1', { text: 'нет такого', parent: 'f'.repeat(20) })).status, 404);
  const items = (await s.call('GET', `/comments/${b.id}/r.r1`, { token: b.token })).data.items;
  assert.deepEqual(items.map((x) => x.parent || ''), ['', top, top]);
});

test('описание профиля: сохраняется без пароля, обрезается, видно друзьям', async () => {
  const s = await site();
  const a = await s.join('selfie'), b = await s.join('looker');
  await s.friends(a, b);
  const put = async (bio) => (await s.call('PUT', '/account', { token: a.token, body: { bio } })).data.user;
  assert.equal((await put('  Люблю   кино\n\n\n\nи котов  ')).bio, 'Люблю кино\n\nи котов', 'сервер отдаёт сохранённое');
  const seen = async () => (await s.call('GET', `/shelf/${a.id}`, { token: b.token })).data.user.bio;
  assert.equal(await seen(), 'Люблю кино\n\nи котов');
  await put('я'.repeat(500));
  assert.equal((await seen()).length, 200);
  await put('');
  assert.equal(await seen(), '');
});

test('комментарии: опыт хозяину — тоже от 10 знаков; удалил оценку или тир-лист — опыт за реакции и комментарии под ними снят', async () => {
  const s = await site({ LEVELS: '1' });
  const a = await s.join('writer'), b = await s.join('author');
  await s.friends(a, b);
  await s.shelf(b, [{ id: 'r1', name: 'Под удаление', updatedAt: iso(Date.now() - 5000) }]);
  const short = await s.call('POST', `/comments/${b.id}/r.r1`, { token: a.token, body: { text: '+' } });
  assert.equal(short.status, 200);
  assert.equal(xp(s, b.id, 'got_comment', short.data.item.id), undefined, 'за «+» хозяину опыта нет');
  assert.equal(xp(s, a.id, 'comment', short.data.item.id), undefined);
  const long = await s.call('POST', `/comments/${b.id}/r.r1`, { token: a.token, body: { text: 'Отличный выбор, согласен' } });
  assert.equal(xp(s, b.id, 'got_comment', long.data.item.id).gone, 0);
  assert.equal(xp(s, a.id, 'comment', long.data.item.id).gone, 0);
  await s.call('PUT', `/react/${b.id}/r1`, { token: a.token, body: { emoji: 'fire' } });
  assert.equal(xp(s, a.id, 'react', `${b.id}:r1`).gone, 0);
  assert.equal(xp(s, b.id, 'got_react', `${a.id}:r1`).gone, 0);
  // хозяин удалил оценку: реакции и комментарии под ней уходят — и опыт за них у обоих
  await s.shelf(b, [], [{ id: 'r1', at: Date.now() }]);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM reactions WHERE owner_id = ?', b.id).n, 0);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM comments WHERE owner_id = ?', b.id).n, 0);
  assert.equal(xp(s, a.id, 'react', `${b.id}:r1`).gone, 1);
  assert.equal(xp(s, b.id, 'got_react', `${a.id}:r1`).gone, 1);
  assert.equal(xp(s, a.id, 'comment', long.data.item.id).gone, 1);
  assert.equal(xp(s, b.id, 'got_comment', long.data.item.id).gone, 1);
  // то же у тир-листа
  s.env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, ?, ?, 0, ?)').run(b.id, 't1', '{"items":{}}', '{}', 1);
  await s.call('PUT', `/react/${b.id}/t.t1`, { token: a.token, body: { emoji: 'lol' } });
  const tc = await s.call('POST', `/comments/${b.id}/t.t1`, { token: a.token, body: { text: 'Спорный тир-лист, но годный' } });
  assert.equal(xp(s, a.id, 'react', `${b.id}:t.t1`).gone, 0);
  assert.equal((await s.call('DELETE', '/tierlist/t1', { token: b.token })).status, 200);
  assert.equal(xp(s, a.id, 'react', `${b.id}:t.t1`).gone, 1);
  assert.equal(xp(s, b.id, 'got_react', `${a.id}:t.t1`).gone, 1);
  assert.equal(xp(s, a.id, 'comment', tc.data.item.id).gone, 1);
  assert.equal(xp(s, b.id, 'got_comment', tc.data.item.id).gone, 1);
});

test('удалил оценку, под которой реагировали больше 10 человек: опыт за реакции снят у всех', async () => {
  const s = await site({ LEVELS: '1' });
  const b = await s.join('popular');
  await s.shelf(b, [{ id: 'r1', name: 'Хит', updatedAt: iso(Date.now() - 5000) }]);
  const fans = [];
  for (let i = 0; i < 12; i++) {
    const f = await s.join('fan' + i);
    await s.friends(f, b);
    assert.equal((await s.call('PUT', `/react/${b.id}/r1`, { token: f.token, body: { emoji: 'fire' } })).status, 200);
    fans.push(f);
  }
  await s.shelf(b, [], [{ id: 'r1', at: Date.now() }]);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM reactions WHERE owner_id = ?', b.id).n, 0);
  for (const f of fans) assert.equal(xp(s, f.id, 'react', `${b.id}:r1`).gone, 1, f.id);
});

test('«только я»: картинку по ссылке на отзыв и фото оценки другу не отдаём', async () => {
  const s = await site();
  const a = await s.join('viewer'), b = await s.join('owner2');
  await s.friends(a, b);
  const t0 = Date.now() - 60e3;
  await s.shelf(b, [{ id: 'r1', name: 'С фото', photo: { remote: true }, updatedAt: iso(t0) }]);
  assert.equal((await s.call('PUT', '/photo/r1', { token: b.token, body: { data: PNG } })).status, 200);
  const sid = (await s.call('POST', '/share', { token: b.token, body: { rid: 'r1' } })).data.id;
  assert.match(sid, /^[A-Za-z0-9]{12}$/);
  let img = await s.call('GET', `/share/${sid}/img`);
  assert.deepEqual([img.status, img.res.headers.get('content-type')], [200, 'image/png']);
  assert.equal((await s.call('GET', `/photo/${b.id}/r1`, { token: a.token })).data.data, PNG);
  // оценку сделали «только я»
  await s.shelf(b, [{ id: 'r1', name: 'С фото', photo: { remote: true }, vis: 'private', updatedAt: iso(t0 + 1000) }]);
  img = await s.call('GET', `/share/${sid}/img`);
  assert.equal(img.status, 404, 'по ссылке картинки больше нет');
  assert.deepEqual((await s.call('GET', `/photo/${b.id}/r1`, { token: a.token })).data, { data: null }, 'другу — как будто фото нет');
  assert.deepEqual((await s.call('GET', `/photo/${b.id}/r1?thumb=1`, { token: a.token })).data, { data: null });
  assert.deepEqual((await s.call('GET', `/photo/${b.id}/r1?meta=1`, { token: a.token })).data, { updatedAt: null });
  assert.equal((await s.call('GET', `/photo/${b.id}/r1`, { token: b.token })).data.data, PNG, 'хозяин своё видит');
  assert.equal((await s.call('GET', `/photo/${b.id}/avatar`, { token: a.token })).status, 200);
  // полка, записанная до колонки priv: список «только я» считается из самих оценок и запоминается
  s.env.DB.raw.prepare('UPDATE shelves SET priv = NULL WHERE user_id = ?').run(b.id);
  assert.deepEqual((await s.call('GET', `/photo/${b.id}/r1`, { token: a.token })).data, { data: null });
  assert.deepEqual(JSON.parse(s.one('SELECT priv FROM shelves WHERE user_id = ?', b.id).priv), ['r1']);
  s.env.DB.raw.prepare('UPDATE shelves SET priv = NULL, data = ? WHERE user_id = ?').run(JSON.stringify([{ id: 'old' }]), b.id);
  await s.call('GET', `/photo/${b.id}/r1`, { token: a.token });
  assert.equal(s.one('SELECT priv FROM shelves WHERE user_id = ?', b.id).priv, '[]', 'полка старого вида (просто список) — «только я» нет');
  // тир-лист по ссылке: скрыли — картинок по ссылке нет
  s.env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, ?, ?, 0, ?)').run(b.id, 't1', JSON.stringify({ items: { x: { id: 'x', kind: 'img', img: 'ti_x' } } }), '{}', 1);
  s.env.DB.raw.prepare('INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, 1)').run(`${b.id}:ti_x`, b.id, PNG);
  const tid = (await s.call('POST', '/tierlist-share', { token: b.token, body: { id: 't1' } })).data.id;
  assert.equal((await s.call('GET', `/share/${tid}/img?k=ti_x`)).status, 200);
  s.env.DB.raw.prepare('UPDATE tierlists SET private = 1 WHERE user_id = ? AND id = ?').run(b.id, 't1');
  assert.equal((await s.call('GET', `/share/${tid}/img?k=ti_x`)).status, 404);
});

// ---------- удаление аккаунта ----------
const ROOT = fileURLToPath(new URL('..', import.meta.url));
// все таблицы, что создаёт код сайта (functions/ и rt/), — как они написаны в исходниках: «CREATE TABLE IF NOT EXISTS …»,
// склейки строк «' + '» и \' внутри строки — как в JS
function sourceTables() {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.m?js$/.test(f)) files.push(p); } };
  walk(join(ROOT, 'functions')); walk(join(ROOT, 'rt'));
  const out = new Map();
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    const re = /(['"`])CREATE TABLE IF NOT EXISTS (\w+) \(/g;
    let m;
    while ((m = re.exec(src))) {
      const quote = m[1];
      let i = re.lastIndex, depth = 1, body = '';
      while (i < src.length && depth > 0) {
        if (src.startsWith('\\' + quote, i)) { body += quote; i += 2; continue; }
        if (src[i] === quote) {
          const more = /^\s*\+\s*(['"`])/.exec(src.slice(i + 1, i + 200));
          if (!more) break;
          i += 1 + more[0].length;
          continue;
        }
        if (src[i] === '(') depth++;
        if (src[i] === ')') depth--;
        if (depth > 0) body += src[i];
        i++;
      }
      out.set(m[2], `CREATE TABLE IF NOT EXISTS ${m[2]} (${body})`);
    }
  }
  return out;
}
// колонки с id человека; остаются после удаления: журнал админки (кто из админов что сделал)
const USER_COLS = ['user_id', 'owner_id', 'from_id', 'to_id', 'a', 'b'];
// столбцы с такими именами, где не люди: у «Выше или ниже» a и b — карточки пары
const NOT_USER = { hilo_runs: ['a', 'b'] };
const KEEP = new Set(['admin_log.user_id']);

test('удаление аккаунта: стираются его строки во всех таблицах, что создаёт код, и всё в его сборах, турнирах и комнатах', async () => {
  const s = await site({ LEVELS: '1' });
  const x = await s.join('leaver'), y = await s.join('stayer');
  const tables = sourceTables();
  assert.ok(tables.size >= 50, 'нашлись таблицы из исходников: ' + tables.size);
  for (const sql of tables.values()) s.env.DB.raw.exec(sql);
  const have = s.q("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name);
  for (const t of tables.keys()) assert.ok(have.includes(t), 'таблица создана: ' + t);
  // строка с нужным значением в колонке, остальное — что угодно, лишь бы вставилось
  let k = 0;
  const cols = (t) => s.q(`PRAGMA table_info(${t})`);
  const put = (t, set) => {
    const row = {};
    for (const c of cols(t)) {
      if (c.name in set) row[c.name] = set[c.name];
      else if (c.pk || (c.notnull && c.dflt_value == null)) row[c.name] = /INT/i.test(c.type) ? 1e6 + ++k : 'v' + ++k;
    }
    const names = Object.keys(row);
    s.env.DB.raw.prepare(`INSERT OR IGNORE INTO ${t} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...names.map((c) => row[c]));
  };
  const skip = new Set(['users', 'admins']); // админа так не удалить; users — сами аккаунты
  for (const t of have) {
    if (skip.has(t)) continue;
    for (const c of cols(t)) if (USER_COLS.includes(c.name) && !(NOT_USER[t] || []).includes(c.name)) { put(t, { [c.name]: x.id }); put(t, { [c.name]: y.id }); }
  }
  // его сборы, турнир и комната «Тир-лист вместе» — в них чужие лоты, голоса, прогнозы, бинго и чат
  put('lot_rooms', { id: 'xlots', owner_id: x.id }); put('king_rooms', { id: 'xking', owner_id: x.id }); put('tier_rooms', { id: 'xtier', owner_id: x.id });
  const roomOf = (t) => (t.startsWith('king_') ? 'xking' : t.startsWith('tier_') ? 'xtier' : 'xlots');
  for (const t of have) if (cols(t).some((c) => c.name === 'room_id')) put(t, { room_id: roomOf(t), ...(cols(t).some((c) => c.name === 'user_id') ? { user_id: y.id } : {}) });
  put('chat_msgs', { scope: 'lots', room: 'xlots', user_id: y.id }); put('chat_msgs', { scope: 'king', room: 'xking', user_id: y.id });
  // лимиты попыток по его id; приглашение: его пригласил y — строка его, он пригласил y — строка y
  for (const key of ['acc:', 'login-acc:', 'code-acc:', 'photo:']) put('attempts', { key: key + x.id });
  put('attempts', { key: `login-acc:${x.id}:203.0.113.7` }); put('attempts', { key: 'acc:' + y.id });
  s.env.DB.raw.exec('DELETE FROM invited');
  put('invited', { user_id: x.id, by_id: y.id }); put('invited', { user_id: y.id, by_id: x.id });
  put('xp_log', { user_id: y.id, kind: 'friend', ref: x.id, peer: x.id });

  const bad = await s.call('POST', '/account/delete', { token: x.token, body: { password: x.pass, confirm: 'не он' } });
  assert.equal(bad.status, 400);
  const r = await s.call('POST', '/account/delete', { token: x.token, body: { password: x.pass, confirm: '@leaver' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  for (const t of have) {
    for (const c of cols(t)) {
      if (!USER_COLS.includes(c.name) && !(t === 'users' && c.name === 'id')) continue;
      const left = s.one(`SELECT COUNT(*) AS n FROM ${t} WHERE ${c.name} = ?`, x.id).n;
      if (KEEP.has(`${t}.${c.name}`)) assert.ok(left > 0, `${t}.${c.name} остаётся`);
      else assert.equal(left, 0, `${t}.${c.name}: строк удалённого не осталось`);
    }
    if (cols(t).some((c) => c.name === 'room_id')) assert.equal(s.one(`SELECT COUNT(*) AS n FROM ${t} WHERE room_id IN ('xlots', 'xking', 'xtier')`).n, 0, `${t}: его комнаты целиком`);
  }
  assert.equal(s.one("SELECT COUNT(*) AS n FROM chat_msgs WHERE room IN ('xlots', 'xking')").n, 0, 'чаты его сбора и турнира');
  assert.equal(s.one("SELECT COUNT(*) AS n FROM attempts WHERE key LIKE '%' || ? || '%'", x.id).n, 0, 'его лимиты попыток');
  // чужое на месте: строки y, приглашённый им y, опыт y «за друга»
  assert.equal(s.one("SELECT COUNT(*) AS n FROM attempts WHERE key = 'acc:' || ?", y.id).n, 1);
  assert.equal(s.one('SELECT COUNT(*) AS n FROM invited WHERE user_id = ?', y.id).n, 1);
  assert.equal(s.one("SELECT COUNT(*) AS n FROM xp_log WHERE user_id = ? AND kind = 'friend'", y.id).n, 1);
  for (const t of ['shelves', 'photos', 'shop_owned', 'user_level', 'tg_links', 'mail_prefs', 'recs']) assert.equal(s.one(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, y.id).n, 1, t + ' у второго аккаунта');
  assert.equal((await s.call('GET', '/me', { token: x.token })).status, 401, 'сеансов удалённого нет');
});

test('удаление аккаунта: таблиц режимов, уровней и писем ещё нет — удаление всё равно проходит', async () => {
  const s = await site();
  const x = await s.join('early');
  const r = await s.call('POST', '/account/delete', { token: x.token, body: { password: x.pass, confirm: 'early' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(s.one('SELECT COUNT(*) AS n FROM users WHERE id = ?', x.id).n, 0);
  assert.equal(s.one("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'xp_log'").n, 0, 'лишних таблиц удаление не заводит');
});

test('профиль закрыт для чужих, но админ со входом в админку читает любой — только читает', async () => {
  const { join, call, env } = await site();
  const bob = await join('bob'), carol = await join('carol');
  const adm = await join('adminka');
  env.DB.raw.prepare("UPDATE users SET uname = 'anorro' WHERE id = ?").run(adm.id); // имя из ADMIN_HANDLES
  const as = (t) => ({ token: t.token });
  assert.equal((await call('GET', '/shelf/' + bob.id, as(carol))).status, 403, 'не друг и не админ');
  env.DB.raw.prepare("INSERT INTO admins (user_id, handle, at) VALUES (?, 'anorro', 1)").run(adm.id);
  const th = createHash('sha256').update(adm.token).digest('hex');
  env.DB.raw.prepare('INSERT INTO admin_sessions (token_hash, user_id, until) VALUES (?, ?, ?)').run(th, adm.id, Date.now() + 3600e3);
  assert.equal((await call('GET', '/shelf/' + bob.id, as(adm))).status, 200, 'админ со входом читает');
  assert.equal((await call('GET', '/friends/of/' + bob.id, as(adm))).status, 200);
  // оценка «только я»: друг её не получает, админ получает
  const rating = { id: 'r1', name: 'Секрет', cat: 'c1', catName: 'Игры', scores: [{ id: 'k', v: 8 }], total: 8, at: 1, vis: 'private' };
  env.DB.raw.prepare('INSERT INTO shelves (user_id, data, updated_at) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data').run(bob.id, JSON.stringify({ ratings: [rating], deleted: [] }));
  const seen = await call('GET', '/shelf/' + bob.id, as(adm));
  assert.equal(seen.data.ratings.length, 1, 'админ видит и приватные оценки');
  // закрытый тир-лист админ открывает только читать: блока реакций и комментариев на странице нет (social: false)
  env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, private, at) VALUES (?, ?, ?, 1, 1)').run(bob.id, 't1', JSON.stringify({ title: 'Тайный', rows: [] }));
  const tl = await call('GET', `/tierlist/${bob.id}/t1`, as(adm));
  assert.equal(tl.status, 200, JSON.stringify(tl.data));
  assert.equal(tl.data.social, false, 'реагировать и писать админ как «не друг» не может — и кнопок для этого нет');
  // писать на чужую стену админ как «не друг» не может
  const w = await call('POST', `/comments/${bob.id}/wall`, { ...as(adm), body: { text: 'привет, это админ' } });
  assert.equal(w.status, 403);
});

test('профиль по ссылке: гость читает только открытое всем, остальное без входа — 401', async () => {
  const { join, call, env } = await site();
  const bob = await join('bob');
  const mk = (id, vis) => ({ id, name: 'Фильм ' + id, cat: 'c1', catName: 'Фильмы', scores: [{ id: 'k', v: 8 }], total: 8, at: 1, vis });
  env.DB.raw.prepare('INSERT INTO shelves (user_id, data, updated_at, pub) VALUES (?, ?, 1, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, pub = excluded.pub').run(bob.id, JSON.stringify({ ratings: [mk('pub', 'public'), mk('fr', 'friends'), mk('me', 'private')], deleted: [] }), JSON.stringify(['pub']));
  const r = await call('GET', '/users/resolve?q=bob');
  assert.equal(r.status, 200, 'ник разрешается без входа');
  assert.equal(r.data.user.id, bob.id);
  const s = await call('GET', '/shelf/' + bob.id);
  assert.equal(s.status, 200);
  assert.deepEqual(s.data.ratings.map((x) => x.id), ['pub'], 'гость видит только открытые всем');
  assert.equal(s.data.limited, true);
  assert.equal(s.data.cats, undefined);
  assert.equal((await call('GET', `/photo/${bob.id}/avatar`)).status, 200);
  assert.equal((await call('GET', `/photo/${bob.id}/avatar.h.1`)).data.data, null, 'историю аватарок гость не видит');
  for (const [m, p] of [['GET', '/friends'], ['GET', '/follow'], ['GET', '/me'], ['GET', '/friends/of/' + bob.id], ['GET', '/games/pixel'], ['GET', '/games/chrono'], ['GET', '/games/hilo'], ['POST', '/games/hilo/start'], ['GET', '/riddle'], ['GET', '/users/search?q=bo']]) {
    assert.equal((await call(m, p)).status, 401, m + ' ' + p);
  }
});

test('админка, «Пользователи»: у тех, кто сейчас на сайте, online: true — независимо от дружбы и настройки «скрыть, что в сети»', async () => {
  const { join, call, env } = await site();
  const adm = await join('adminka'), bob = await join('bob'), hid = await join('hidden'), gone = await join('gone');
  env.DB.raw.prepare("UPDATE users SET uname = 'anorro' WHERE id = ?").run(adm.id);
  const now = Date.now();
  env.DB.raw.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(now - 30e3, bob.id);
  env.DB.raw.prepare('UPDATE users SET last_seen = ?, hide_online = 1 WHERE id = ?').run(now - 10e3, hid.id);
  env.DB.raw.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(now - 3600e3, gone.id);
  env.DB.raw.prepare("INSERT INTO admins (user_id, handle, at) VALUES (?, 'anorro', 1)").run(adm.id);
  assert.equal((await call('GET', '/admin/users')).status, 401);
  assert.equal((await call('GET', '/admin/users', { token: bob.token })).status, 404, 'обычному игроку адреса нет');
  assert.equal((await call('GET', '/admin/users', { token: adm.token })).status, 404, 'без входа в админку');
  const th = createHash('sha256').update(adm.token).digest('hex');
  env.DB.raw.prepare('INSERT INTO admin_sessions (token_hash, user_id, until) VALUES (?, ?, ?)').run(th, adm.id, now + 3600e3);
  const r = await call('GET', '/admin/users', { token: adm.token });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const by = Object.fromEntries(r.data.users.map((u) => [u.handle, u]));
  assert.equal(by.bob.online, true, 'не друг, но в сети');
  assert.equal(by.hidden.online, true, 'скрыл от друзей — админу виден');
  assert.equal(by.hidden.hiddenOnline, true);
  assert.equal(by.bob.hiddenOnline, false);
  assert.equal(by.gone.online, false, 'давно не заходил');
  // вёрстка: метка «в сети» рядом с ником в строке пользователя
  const page = readFileSync(fileURLToPath(new URL('../admin/app.js', import.meta.url)), 'utf8');
  assert.ok(/\$\{u\.online \?[^}]*в сети/.test(page), 'метка «в сети» в userRow');
});

test('«Реакции и комментарии»: чужое на моём, без удалённого и заблокированных, прочитанное запоминается', async () => {
  const s = await site();
  const a = await s.join('owner'), b = await s.join('guest'), c = await s.join('banned_one');
  await s.friends(a, b); await s.friends(a, c);
  const r = { id: 'r1', name: 'Моя оценка', cat: 'c1', catName: 'Игры', scores: [{ id: 'k', v: 7 }], total: 7, at: Date.now() - 60e3 };
  await s.shelf(a, [r]);
  const ok = async (p) => assert.equal((await p).status, 200);
  await ok(s.call('PUT', `/react/${a.id}/r1`, { token: b.token, body: { emoji: 'fire' } }));
  await ok(s.call('POST', `/comments/${a.id}/wall`, { token: b.token, body: { text: 'привет' } }));
  await ok(s.call('POST', `/comments/${a.id}/wall`, { token: a.token, body: { text: 'своё' } }));
  await ok(s.call('POST', `/comments/${a.id}/r.r1`, { token: c.token, body: { text: 'от заблокированного' } }));
  s.env.DB.raw.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(c.id);
  s.env.DB.raw.prepare('INSERT INTO comments (id, owner_id, target, from_id, text, at) VALUES (?, ?, ?, ?, ?, ?)').run('gone', a.id, 'r.deleted', b.id, 'под удалённым', Date.now());
  const list = async () => (await s.call('GET', '/activity', { token: a.token })).data;
  let d = await list();
  assert.equal(d.unread, 2);
  assert.deepEqual(d.items.map((x) => [x.kind, x.target, x.name, x.emoji, x.text, x.new, x.from.id]).sort(), [
    ['comment', 'wall', '', '', 'привет', true, b.id],
    ['react', 'r.r1', 'Моя оценка', 'fire', '', true, b.id],
  ]);
  await ok(s.call('POST', '/activity/seen', { token: a.token, body: { at: d.upto } }));
  await ok(s.call('POST', '/activity/seen', { token: a.token, body: { at: 1 } }));
  d = await list();
  assert.equal(d.unread, 0);
  assert.equal(d.items.length, 2);
  // счётчик для кнопки; не друг не считается; первый заход видит новой только последнюю неделю
  const count = async () => (await s.call('GET', '/activity?count=1', { token: a.token })).data.unread;
  assert.equal(await count(), 0);
  s.env.DB.raw.prepare('DELETE FROM activity_seen').run();
  s.env.DB.raw.prepare('INSERT INTO comments (id, owner_id, target, from_id, text, at) VALUES (?, ?, ?, ?, ?, ?)').run('old', a.id, 'wall', b.id, 'давно', Date.now() - 8 * 86400e3);
  assert.equal(await count(), 3); // с комментарием под удалённой оценкой: COUNT полку не читает, а восьмидневный уже прочитан
  s.env.DB.raw.prepare('DELETE FROM friendships').run();
  assert.equal(await count(), 0);
  assert.equal((await list()).items.length, 0);
  assert.equal((await s.call('GET', '/activity')).status, 401);
});

test('защита: 2FA — 10 неверных кодов на аккаунт за сутки с любых адресов; фото — потолок объёма аккаунта и сайта за сутки', async () => {
  const s = await site();
  const u = await s.join('limits');
  const start = await s.call('POST', '/2fa/start', { token: u.token });
  assert.equal((await s.call('POST', '/2fa/enable', { token: u.token, body: { code: totp(start.data.secret), password: u.pass } })).status, 200);
  const login = (code, i) => s.call('POST', '/login', { body: { login: u.handle, password: u.pass, code }, ip: '10.2.0.' + i });
  for (let i = 0; i < 50; i++) assert.equal((await login('000000x', i)).status, 401);
  assert.equal((await login('000000x', 51)).status, 429);

  const put = () => s.call('PUT', '/photo/r2', { token: u.token, body: { data: PNG } });
  // 150 млн символов уже занято
  s.env.DB.raw.prepare("INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, printf('%.*c', 150000000, 'a'), 0)").run(u.id + ':big', u.id);
  assert.equal((await put()).status, 413);
  s.env.DB.raw.exec('DELETE FROM photos');
  assert.equal((await put()).status, 200);
  s.env.DB.raw.exec("UPDATE attempts SET count = 500000000 WHERE key = 'photoall'");
  const r = await put();
  assert.deepEqual([r.status, r.data.error], [429, 'Сайт сегодня принял слишком много фото. Остальные дойдут завтра сами.']);
});

test('удаление аккаунта с 2FA просит код', async () => {
  const s = await site();
  const u = await s.join('twofa');
  const start = await s.call('POST', '/2fa/start', { token: u.token });
  const on = await s.call('POST', '/2fa/enable', { token: u.token, body: { code: totp(start.data.secret), password: u.pass } });
  const del = (code) => s.call('POST', '/account/delete', { token: u.token, body: { password: u.pass, confirm: u.handle, code } });
  const no = await del();
  assert.equal(no.status, 403);
  assert.equal(no.data.need2fa, true);
  assert.equal((await del('000000x')).status, 403);
  assert.equal((await del(on.data.codes[0])).status, 200);
});

test('картинки тир-листа «только я» другу не отдаются ни пачкой, ни по одной', async () => {
  const s = await site();
  const b = await s.join('owner'), f = await s.join('pal');
  assert.equal((await s.call('POST', '/friends/request', { token: f.token, body: { handle: b.handle } })).status, 200);
  assert.equal((await s.call('POST', '/friends/accept', { token: b.token, body: { userId: f.id } })).status, 200);
  s.env.DB.raw.prepare('INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, 1)').run(`${b.id}:ti_x`, b.id, 'data:x');
  s.env.DB.raw.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, ?, ?, 0, 1)').run(b.id, 't1', JSON.stringify({ items: { x: { img: 'ti_x' } } }), '{}');
  const many = async (t) => (await s.call('POST', `/tierlist-imgs/${b.id}`, { token: t, body: { keys: ['ti_x'] } })).data.images;
  const one = async (t) => (await s.call('GET', `/photo/${b.id}/ti_x`, { token: t })).data.data;
  assert.deepEqual([Object.keys(await many(f.token)), await one(f.token)], [['ti_x'], 'data:x']);
  s.env.DB.raw.prepare('UPDATE tierlists SET private = 1').run();
  assert.deepEqual([await many(f.token), await one(f.token)], [{}, null]);
  assert.deepEqual([Object.keys(await many(b.token)), await one(b.token)], [['ti_x'], 'data:x']);
  // забаненный: открытый всем тир-лист не отдаёт картинки ни гостю, ни другу
  s.env.DB.raw.prepare('UPDATE tierlists SET private = 0, pub = 1').run();
  assert.deepEqual(Object.keys(await many()), ['ti_x']);
  s.env.DB.raw.prepare('UPDATE users SET banned = 1 WHERE id = ?').run(b.id);
  assert.deepEqual([await many(), await many(f.token), await one(f.token)], [undefined, {}, null]);
});

test('личные сообщения и советы с другом: адреса с номером доходят через общий разбор пути', async () => {
  const s = await site();
  const a = await s.join('dmone'), b = await s.join('dmtwo');
  const [x, y] = [a.id, b.id].sort();
  s.env.DB.raw.prepare("INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?, ?, 'accepted', ?, ?)").run(x, y, x, Date.now());
  assert.equal((await s.call('POST', '/dm/' + b.id, { token: a.token, body: { text: 'привет' } })).status, 200);
  assert.equal((await s.call('GET', '/friends', { token: b.token })).data.friends[0].dm, 1);
  assert.equal((await s.call('GET', '/activity?count=1', { token: b.token })).data.unread, 1);
  const got = await s.call('GET', '/dm/' + a.id + '?after=0', { token: b.token });
  assert.deepEqual(got.data.items.map((m) => m.text), ['привет']);
  assert.equal((await s.call('GET', '/advice/with/' + b.id, { token: a.token })).status, 200);
});

test('дополнительные фото оценки: друг видит, чужой и «только я» — нет, с удалением оценки уходят', async () => {
  const s = await site();
  const a = await s.join('picone'), b = await s.join('pictwo'), c = await s.join('picthree');
  const [x, y] = [a.id, b.id].sort();
  s.env.DB.raw.prepare("INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?, ?, 'accepted', ?, ?)").run(x, y, x, Date.now());
  const data = 'data:image/jpeg;base64,AAAA';
  const at = new Date(Date.now() - 9000).toISOString(), rate = (vis) => ({ id: 'r_pic1', name: 'Игра', total: 8, scores: [], pics: ['abcdef12'], updatedAt: at, createdAt: at, ...(vis ? { vis } : {}) });
  assert.equal((await s.call('PUT', '/shelf', { token: a.token, body: { ratings: [rate()], deleted: [] } })).status, 200);
  assert.equal((await s.call('PUT', '/photo/r_pic1.xabcdef12', { token: a.token, body: { data } })).status, 200);
  const get = async (who) => (await s.call('GET', `/photo/${a.id}/r_pic1.xabcdef12`, { token: who.token })).data.data || null;
  assert.equal(await get(b), data);
  assert.equal(await get(c), null);
  assert.equal((await s.call('PUT', '/shelf', { token: a.token, body: { ratings: [{ ...rate('private'), updatedAt: new Date(Date.now() - 5000).toISOString() }], deleted: [] } })).status, 200);
  assert.equal(await get(b), null, '«только я» — без дополнительных фото');
  assert.equal((await s.call('PUT', '/shelf', { token: a.token, body: { ratings: [], deleted: [{ id: 'r_pic1', at: Date.now() - 1000 }] } })).status, 200);
  assert.equal(s.one("SELECT COUNT(*) AS n FROM photos WHERE key LIKE '%r_pic1%'").n, 0);
});
