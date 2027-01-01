// запросы, которые идут на каждую ставку и каждый опрос, должны ходить по индексам, а не читать весь журнал
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('журнал: сумма, летящие ставки и «ставил ли на раунд» берут свои индексы', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE shop_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, item TEXT, delta INTEGER NOT NULL, reason TEXT NOT NULL, note TEXT, by_id TEXT, at INTEGER NOT NULL)');
  db.exec('CREATE INDEX shop_log_user ON shop_log(user_id, at)');
  const indexes = [...src('../functions/_lib/shop.js').split('const LOG_INDEXES = [')[1].split('];')[0].matchAll(/(["'`])(CREATE INDEX .*?)\1,/g)].map((m) => m[2]);
  assert.equal(indexes.length, 3);
  for (const sql of indexes) db.exec(sql);
  const casino = src('../functions/_lib/casino.js');
  const live = casino.match(/`(SELECT id, note, at FROM shop_log WHERE user_id = \? AND reason = 'casino' AND instr[^`]*)`/)[1];
  const once = casino.match(/"(SELECT 1 FROM shop_log WHERE user_id = \? AND reason = 'casino' AND json_valid[^"]*)"/)[1];
  const plan = (sql) => db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array((sql.match(/\?/g) || []).length).fill('x')).map((r) => r.detail).join(' ');
  assert.match(plan('SELECT COALESCE(SUM(delta), 0) FROM shop_log WHERE user_id = ?'), /COVERING INDEX shop_log_sum/);
  assert.match(plan(live), /shop_log_live/);
  assert.match(plan(once), /shop_log_round/);
  // и проверка прямо в записи ставки идёт по тому же индексу
  assert.match(casino, /json_valid\(note\) AND json_extract\(note, '\$\.game'\) = \?9/);
});
