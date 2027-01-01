// Схема базы: отпечаток в meta пропускает DDL на холодном старте, новая колонка или таблица — не пропускается.
// node --test tests/scheme.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

// как D1: log — по записи на каждое обращение к базе (пачка — одно обращение)
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const log = [];
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { log.push(sql); return db.prepare(sql).get(...args) ?? null; },
    all: async () => { log.push(sql); return { results: db.prepare(sql).all(...args) }; },
    run: async () => { log.push(sql); return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
    sql,
    exec: () => (isRead(sql) ? { results: db.prepare(sql).all(...args) } : { results: [], meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return {
    raw: db,
    log,
    prepare: (sql) => stmt(sql),
    async batch(list) { log.push(list.map((s) => s.sql).join(';')); return list.map((s) => s.exec()); },
  };
}

let gen = 0;
// новый изолят: свежий модуль API на той же базе
async function isolate(DB) {
  const mod = await import(new URL(`../functions/api/%5B%5Bpath%5D%5D.js?scheme=${++gen}`, import.meta.url).href);
  return () => mod.onRequest({ request: new Request('https://casualhub.test/api/me'), env: { DB }, params: { path: ['me'] } });
}
const ddl = (DB) => DB.log.filter((sql) => /\b(CREATE|ALTER|PRAGMA)\b/.test(sql));
const has = (DB, name) => !!DB.raw.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(name);

test('свежая база получает схему, следующий изолят обходится одним запросом', async () => {
  const DB = fakeD1();
  const first = await isolate(DB);
  const both = await Promise.all([first(), first()]);
  assert.deepEqual(both.map((r) => r.status), [401, 401]);
  assert.equal(DB.log.filter((sql) => /CREATE TABLE IF NOT EXISTS users /.test(sql)).length, 1, 'параллельные запросы делят одну миграцию');
  for (const name of ['users', 'meta', 'sessions_expires', 'reactions_owner_at', 'comments_owner_at']) assert.ok(has(DB, name), name);

  DB.log.length = 0;
  await (await isolate(DB))();
  assert.equal(DB.log.length, 1);
  assert.equal(ddl(DB).length, 0);
});

test('другой отпечаток в meta — DDL проходит заново', async () => {
  const DB = fakeD1();
  await (await isolate(DB))();
  DB.raw.exec("ALTER TABLE users DROP COLUMN bio; UPDATE meta SET v = 'прежняя схема' WHERE k = 'schema'");
  await (await isolate(DB))();
  assert.ok(DB.raw.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'bio'));
});

test('индексы на таблицы других модулей ставятся, когда таблица появилась', async () => {
  const DB = fakeD1();
  await (await isolate(DB))();
  assert.ok(!has(DB, 'shop_log_casino') && !has(DB, 'user_level_xp'));
  DB.raw.exec('CREATE TABLE shop_log (user_id TEXT, reason TEXT, at INTEGER); CREATE TABLE user_level (user_id TEXT, xp INTEGER)');
  await (await isolate(DB))();
  assert.ok(has(DB, 'shop_log_casino') && has(DB, 'user_level_xp'));
});
