// Почта обязательна (functions/_lib/gate.js): регистрация по коду, привязка у старых аккаунтов, код с нового устройства,
// «Это не я». База — SQLite в памяти, Resend подменён. node --test tests/gate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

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

const sent = [];
let down = false;
globalThis.fetch = async (url, init) => {
  if (down) return new Response('{}', { status: 500 });
  sent.push(JSON.parse(init.body));
  return new Response('{"id":"1"}', { status: 200 });
};
const codeOf = () => /(?:Код|Code): (\d{6})/.exec(sent.at(-1).text)[1];
const PASS = 'пароль-новичка-1';
const MAIL = { MAIL_KEY: 're_test', MAIL_FROM: 'Hub <no-reply@example.com>' };

let gen = 0;
async function site() {
  const mod = await import(new URL(`../functions/api/%5B%5Bpath%5D%5D.js?gate=${++gen}`, import.meta.url).href);
  const env = { DB: fakeD1(), ...MAIL };
  down = false; sent.length = 0;
  const call = async (method, path, { token, body, ip = '10.0.0.1' } = {}) => {
    const headers = { 'CF-Connecting-IP': ip };
    if (token) headers.authorization = 'Bearer ' + token;
    const request = new Request('https://casualhub.test/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const later = [];
    const res = await mod.onRequest({ request, env, params: { path: path.split('/').filter(Boolean) }, waitUntil: (p) => later.push(p) });
    await Promise.all(later);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const join = async (handle = 'newbie') => {
    const a = await call('POST', '/register', { body: { username: handle, handle, password: PASS, email: handle + '@mail.test' } });
    return (await call('POST', '/register/confirm', { body: { ticket: a.data.ticket, code: codeOf() } })).data;
  };
  return { env, call, join };
}
const shelf = { ratings: [], deleted: [] };

test('аккаунт появляется только после кода из письма', async () => {
  const s = await site();
  const a = await s.call('POST', '/register', { body: { username: 'Новичок', handle: 'newbie', password: PASS, email: 'newbie@mail.test' } });
  assert.equal(a.data.needCode, true);
  assert.equal(a.data.token, undefined);
  assert.equal(s.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  const code = codeOf();
  const bad = await s.call('POST', '/register/confirm', { body: { ticket: a.data.ticket, code: code === '000000' ? '000001' : '000000' } });
  assert.equal(bad.status, 401);
  const ok = await s.call('POST', '/register/confirm', { body: { ticket: a.data.ticket, code } });
  assert.equal(ok.status, 200);
  assert.equal((await s.call('GET', '/me', { token: ok.data.token })).data.user.needEmail, false);
  assert.equal((await s.call('POST', '/register/confirm', { body: { ticket: a.data.ticket, code } })).status, 400);
});

test('без подтверждённой почты профиль не пишется, привязка открывает', async () => {
  const s = await site();
  const { token, user } = await s.join();
  s.env.DB.raw.prepare('UPDATE users SET email_ok = NULL, email = NULL WHERE id = ?').run(user.id);
  assert.equal((await s.call('GET', '/me', { token })).data.user.needEmail, true);
  const refused = await s.call('PUT', '/shelf', { token, body: shelf });
  assert.equal(refused.status, 403);
  assert.equal(refused.data.needEmail, true);
  assert.equal((await s.call('POST', '/email/link', { token, body: { email: 'old@mail.test', password: 'не тот пароль' } })).status, 403);
  const link = await s.call('POST', '/email/link', { token, body: { email: 'old@mail.test', password: PASS } });
  assert.equal(link.status, 200, JSON.stringify(link.data));
  assert.equal((await s.call('POST', '/email/link/confirm', { token, body: { ticket: link.data.ticket, code: codeOf() } })).status, 200);
  assert.equal((await s.call('PUT', '/shelf', { token, body: shelf })).status, 200);
});

test('новое устройство: вход по коду из письма, «Это не я» закрывает сеансы', async () => {
  const s = await site();
  const first = await s.join();
  const login = (ip) => s.call('POST', '/login', { body: { login: 'newbie', password: PASS }, ip });
  assert.equal((await login('10.0.0.1')).status, 200);
  const asked = await login('172.16.5.5');
  assert.equal(asked.status, 401);
  assert.equal(asked.data.needDevice, true);
  assert.equal(asked.data.token, undefined);
  const ok = await s.call('POST', '/login/device', { body: { ticket: asked.data.ticket, code: codeOf() }, ip: '172.16.5.5' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const token = /#notme=([0-9a-f]{64})/.exec(sent.at(-1).text)[1];
  const no = await s.call('POST', '/login/notme', { body: { token } });
  assert.equal(no.status, 200);
  assert.match(no.data.reset, /^[0-9a-f]{64}$/);
  assert.equal((await s.call('GET', '/me', { token: ok.data.token })).status, 401);
  assert.equal((await s.call('GET', '/me', { token: first.token })).status, 401);
  assert.equal((await s.call('POST', '/login/notme', { body: { token } })).status, 400);
});

test('письма не уходят: с нового устройства пускаем только админа, устройство не запоминаем', async () => {
  const s = await site();
  await s.join();
  down = true;
  const login = (ip) => s.call('POST', '/login', { body: { login: 'newbie', password: PASS }, ip });
  const count = () => s.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n;
  const before = count();
  // больше раз, чем лимит писем с кодом: неудачная отправка лимит не тратит
  for (let i = 0; i < 7; i++) {
    const r = await login(`172.16.${i}.5`);
    assert.equal(r.status, 503);
    assert.equal(r.data.token, undefined);
  }
  assert.equal(count(), before);
  s.env.DB.raw.prepare("INSERT INTO admins (user_id, handle, at) SELECT id, 'newbie', 1 FROM users").run();
  const r = await login('172.16.9.5');
  assert.equal(r.status, 200);
  assert.ok(r.data.token);
});

test('суточный лимит писем: запас достаётся кодам входа и привязки почты', async () => {
  const s = await site();
  await s.join();
  s.env.DB.raw.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, 80)").run('mail_n:' + new Date().toISOString().slice(0, 10));
  const reg = await s.call('POST', '/register', { body: { username: 'Второй', handle: 'second', password: PASS, email: 'second@mail.test' } });
  assert.equal(reg.status, 502);
  const asked = await s.call('POST', '/login', { body: { login: 'newbie', password: PASS }, ip: '172.16.5.5' });
  assert.equal(asked.data.needDevice, true);
});
