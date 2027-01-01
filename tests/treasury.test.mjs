// Казна сайта: что в неё идёт и как делится на Новый год
// node --test tests/treasury.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { payTreasury, treasuryView, payAt, ACTIVE_DAYS } from '../functions/_lib/treasury.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (list) => { for (const s of list) await s.run(); } };
}

test('в казну идёт потраченное минус выигранное, делится поровну между активными один раз', async () => {
  const env = { DB: fakeD1() }, db = env.DB.raw, at = payAt(2027), day = 864e5;
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email_ok INTEGER, banned INTEGER, last_seen INTEGER, created_at INTEGER);
    CREATE TABLE shop_log (id TEXT PRIMARY KEY, user_id TEXT, delta INTEGER, reason TEXT, at INTEGER);
    CREATE TABLE gifts (id TEXT PRIMARY KEY, to_id TEXT, kind TEXT, title TEXT, body TEXT, xp INTEGER, at INTEGER)`);
  const user = (id, ok, banned, seen) => db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, 0)').run(id, ok, banned, seen);
  user('a', 1, 0, at - day);
  user('b', 1, null, at - 2 * day);
  user('gone', 1, 0, at - (ACTIVE_DAYS + 1) * day); // давно не заходил
  user('nomail', 0, 0, at - day);
  user('banned', 1, 1, at - day);
  let n = 0;
  const log = (delta, reason, when = at - day) => db.prepare('INSERT INTO shop_log VALUES (?, ?, ?, ?, ?)').run('r' + ++n, 'a', delta, reason, when);
  log(-300, 'casino'); log(100, 'casino'); log(-200, 'buy'); log(-101, 'trade');
  log(500, 'gift'); log(-50, 'tree'); log(-1000, 'casino', at + day); // подарки, ёлка и то, что после полуночи, не в счёт

  assert.deepEqual(await treasuryView(env, at - day / 2), { gross: 501, sum: 501, active: 2, share: 250, at });
  assert.equal(await payTreasury(env, at - 1), 0); // ещё не Новый год
  assert.equal(await payTreasury(env, at + 2 * day), 250);
  assert.equal(await payTreasury(env, at + 3 * day), 0);
  const letters = db.prepare('SELECT to_id, kind, xp, title, body FROM gifts ORDER BY to_id').all();
  assert.deepEqual(letters.map((g) => [g.to_id, g.kind, g.xp]), [['a', 'roflans', 250], ['b', 'roflans', 250]]);
  assert.doesNotMatch(letters[0].title + letters[0].body, /казн|казино/i); // людям о казне не говорим
  // следующий год копится заново
  assert.equal((await treasuryView(env, at + 4 * day)).sum, 1000);
});

test('открытые позиции — не доход, обещанные банком проценты не раздаются и не вычитаются дважды', async () => {
  const env = { DB: fakeD1() }, db = env.DB.raw, at = payAt(2027), day = 864e5;
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email_ok INTEGER, banned INTEGER, last_seen INTEGER, created_at INTEGER);
    CREATE TABLE shop_log (id TEXT PRIMARY KEY, user_id TEXT, delta INTEGER, reason TEXT, note TEXT, at INTEGER);
    CREATE TABLE gifts (id TEXT PRIMARY KEY, to_id TEXT, kind TEXT, title TEXT, body TEXT, xp INTEGER, at INTEGER);
    CREATE TABLE futures_pos (id TEXT, margin INTEGER); CREATE TABLE bank_deps (id TEXT, interest INTEGER)`);
  db.prepare('INSERT INTO users VALUES (?, 1, 0, ?, 0)').run('a', at - day);
  const log = (id, delta, reason, note = null) => db.prepare('INSERT INTO shop_log VALUES (?, ?, ?, ?, ?, ?)').run(id, 'a', delta, reason, note, at - 1000);
  log('1', -500, 'casino'); log('2', -200, 'trade'); log('3', -50, 'casino', '{"game":"rocket","live":1}');
  db.exec('INSERT INTO futures_pos VALUES (1, 200); INSERT INTO bank_deps VALUES (1, 100)');
  const view = await treasuryView(env, at - 500);
  assert.deepEqual([view.gross, view.sum], [500, 400]);
  // предмет «Маркета» на руках: его выкуп (90 %) не раздаётся
  db.exec("CREATE TABLE market_items (id TEXT, user_id TEXT, item TEXT, at INTEGER); INSERT INTO market_items VALUES ('m', 'a', 'col.crown', 1)");
  assert.equal((await treasuryView(env, at - 500)).sum, 0);
  db.exec('DELETE FROM market_items');
  assert.equal(await payTreasury(env, at + day), 400);
  // вклад созрел в новом году: проценты уже были отложены, казна не уходит в минус
  db.exec('DELETE FROM bank_deps; DELETE FROM futures_pos');
  db.prepare('INSERT INTO shop_log VALUES (?, ?, ?, ?, ?, ?)').run('i', 'a', 100, 'interest', null, at + 2 * day);
  assert.equal((await treasuryView(env, at + 3 * day)).gross, 0);
});
