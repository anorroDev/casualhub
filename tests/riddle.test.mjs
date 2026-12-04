// «Загадка дня»: выбор по дню, подсказки, сравнение ответов, серия, попытки при ответах сразу. node --test tests/riddle.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { POOL, loadPool, riddleOf, hintsOf, isRight, norm, streakOf, makeRiddleRoutes, MAX_TRIES, SECRET_FROM, OLD_N } from '../functions/_lib/riddle.js';
import { dayKey } from '../functions/_lib/levels.js';
import { ANSWERS_KEY, NO_KEY } from './answers-key.mjs';
import { loadOrderKey } from '../functions/_lib/answers.js';
import { createHash } from 'node:crypto';
if (ANSWERS_KEY) await loadPool({ ANSWERS_KEY }); // загадки — в зашифрованных ответах (answers.js)

test('загадка выбирается по дню, одна на всех; №1 — 12 ноября 2026', { skip: NO_KEY }, () => {
  assert.equal(riddleOf('2026-11-12').n, 1);
  assert.equal(riddleOf('2026-11-13').n, 2);
  assert.deepEqual(riddleOf('2026-11-20').r, riddleOf('2026-11-20').r);
  // за круг по списку загадки не повторяются
  const seen = new Set();
  for (let i = 0; i < POOL.length; i++) seen.add(riddleOf(new Date(Date.UTC(2026, 10, 12) + i * 864e5).toISOString().slice(0, 10)).r.a);
  assert.equal(seen.size, POOL.length);
});

test('у каждой загадки пять подсказок и разные ответы', { skip: NO_KEY }, () => {
  assert.ok(POOL.length >= 60);
  assert.equal(new Set(POOL.map((r) => norm(r.a))).size, POOL.length);
  for (const r of POOL) { assert.equal(hintsOf(r).length, 5); assert.ok(r.y > 1900 && r.y < 2030, r.a); }
});

test('ответ: без регистра и знаков, по вариантам, одна опечатка у длинных', { skip: NO_KEY }, () => {
  const w = POOL.find((r) => r.en === 'The Witcher 3: Wild Hunt');
  assert.ok(isRight(w, 'Ведьмак 3'));
  assert.ok(isRight(w, 'the witcher 3: wild hunt'));
  assert.ok(isRight(w, 'ведмак 3 дикая охота'));
  assert.ok(!isRight(w, 'ведьмак 2'));
  assert.ok(!isRight(w, ''));
  const d = POOL.find((r) => r.a === 'Дюна');
  assert.ok(isRight(d, 'дюна') && isRight(d, 'Dune') && !isRight(d, 'дюны'), 'короткие — без опечаток');
});

test('серия: дни подряд до сегодня или до вчера', () => {
  assert.equal(streakOf(['2026-11-12', '2026-11-11', '2026-11-10'], '2026-11-12'), 3);
  assert.equal(streakOf(['2026-11-11', '2026-11-10'], '2026-11-12'), 2);
  assert.equal(streakOf(['2026-11-10'], '2026-11-12'), 0);
  assert.equal(streakOf([], '2026-11-12'), 0);
});

// ---------- ответы: SQLite в памяти, тот же вид, что у D1 ----------
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: p.run(...args).changes } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, PRIMARY KEY (a, b));`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const NOW = Date.UTC(2026, 10, 20, 10);
const DAY = dayKey(NOW, 'Europe/Kiev');
const RIGHT = ANSWERS_KEY ? riddleOf(DAY).r.a : '';
async function setup(before = []) {
  const env = { DB: fakeD1() };
  const given = [];
  const routes = makeRiddleRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); },
  });
  const me = { id: 'u1' };
  const real = Date.now;
  Date.now = () => NOW;
  try { await routes['GET /riddle']({ env, me }); } finally { Date.now = real; } // заводит таблицу
  if (before.length) env.DB.raw.prepare('INSERT INTO riddle_tries (user_id, day, tries, solved, at) VALUES (?, ?, ?, 0, ?)').run('u1', DAY, JSON.stringify(before), NOW);
  // ответы сразу: оба запроса читают попытки до того, как кто-то из них записал
  const both = async (...gs) => { const real = Date.now; Date.now = () => NOW; try { return await Promise.all(gs.map((g) => routes['POST /riddle/guess']({ env, request: { body: { g } }, me }))); } finally { Date.now = real; } };
  const row = () => { const x = env.DB.raw.prepare('SELECT tries, solved FROM riddle_tries WHERE user_id = ? AND day = ?').get('u1', DAY); return { tries: JSON.parse(x.tries), solved: x.solved }; };
  return { env, routes, given, both, row };
}
const wrong = (n) => Array.from({ length: n }, (_, i) => `мимо ${i + 1}`);

test('ответы сразу: каждая неверная попытка засчитана, ни одна не потерялась', { skip: NO_KEY }, async () => {
  const { both, row } = await setup();
  const [a, b] = await both('мимо а', 'мимо б');
  assert.equal(row().tries.length, 2);
  assert.deepEqual(row().tries.sort(), ['мимо а', 'мимо б']);
  assert.equal(b.tries.length, 2, 'второй ответ видит обе попытки');
  assert.ok(!a.ok && !b.ok);
});

test('ответы сразу: попыток не больше шести, отгадку неверный ответ не затирает', { skip: NO_KEY }, async () => {
  // последняя попытка: верный и неверный ответ сразу — засчитан первый, второй уже видит итог
  let s = await setup(wrong(MAX_TRIES - 1));
  let [a, b] = await s.both(RIGHT, 'мимо последний');
  assert.equal(s.row().solved, 1, 'отгадка осталась');
  assert.equal(s.row().tries.length, MAX_TRIES);
  assert.ok(a.ok && a.solved && b.solved);
  assert.equal(s.given.length, 1, 'опыт — один раз');
  // неверный первым: попытки кончились, верный ответ седьмой попыткой не засчитывается
  s = await setup(wrong(MAX_TRIES - 1));
  [a, b] = await s.both('мимо последний', RIGHT);
  assert.equal(s.row().solved, 0);
  assert.equal(s.row().tries.length, MAX_TRIES);
  assert.ok(b.over && !b.ok);
  assert.equal(s.given.length, 0);
  // отгадал — повтор того же ответа ничего не меняет и опыт второй раз не даёт
  s = await setup();
  [a, b] = await s.both(RIGHT, RIGHT);
  assert.deepEqual(s.row(), { tries: [RIGHT], solved: 1 });
  assert.equal(s.given.length, 1);
});

test('друзья сегодня: кто отгадал или потратил все попытки, заблокированного админом в списке нет', { skip: NO_KEY }, async () => {
  const { env, routes } = await setup();
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname, banned) VALUES ('u1', 'Аня', 'anya', NULL), ('f1', 'Боря', 'borya', NULL), ('f2', 'Вика', 'vika', 1)");
  q("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted'), ('f2', 'u1', 'accepted')");
  for (const id of ['f1', 'f2']) q('INSERT INTO riddle_tries (user_id, day, tries, solved, at) VALUES (?, ?, ?, 0, ?)', id, DAY, JSON.stringify(wrong(MAX_TRIES)), NOW);
  const real = Date.now;
  Date.now = () => NOW;
  let s;
  try { s = await routes['GET /riddle']({ env, me: { id: 'u1' } }); } finally { Date.now = real; }
  assert.deepEqual(s.friends.map((x) => [x.name, x.over]), [['Боря', true]]);
});

// Старый список загадок с подсказками утёк (PR #6–28 и клоны до 2 декабря): по открытому порядку из него считался бы ответ
// любого дня. Дни до SECRET_FROM — как раньше (хеш — снимок старого кода), с него — по ключу ответов
const daysFrom = (from, to) => { const out = []; for (let t = Date.parse(from + 'T12:00:00Z'); t <= Date.parse(to + 'T12:00:00Z'); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

test('загадка дня: до SECRET_FROM — как раньше, с него — по ключу ответов', { skip: NO_KEY }, async () => {
  assert.equal(SECRET_FROM, '2026-12-05');
  const idx = (list) => list.map((d) => POOL.indexOf(riddleOf(d).r));
  const PAST = daysFrom('2026-11-12', '2026-12-04'), NEXT = daysFrom(SECRET_FROM, '2027-03-31');
  const next = idx(NEXT);
  assert.equal(digest(idx(PAST)), '8fd0ea80f74be213', 'прошлые дни не поменялись');
  assert.notEqual(digest(next), 'fe84503a2ac7c47a', 'будущие дни — не открытым порядком');
  await loadOrderKey({ ANSWERS_KEY: 'чужой ключ' });
  try {
    assert.equal(digest(idx(PAST)), '8fd0ea80f74be213', 'прошлые дни от ключа не зависят');
    assert.notDeepEqual(idx(NEXT), next, 'будущие дни зависят от ключа');
  } finally { await loadOrderKey({ ANSWERS_KEY }); }
  assert.deepEqual(idx(NEXT), next, 'вернули ключ — вернулся и порядок');
});

test('загадка дня по ключу: в каждом круге все загадки по разу, на стыке кругов повтор — не раньше чем через 15 дней', { skip: NO_KEY }, () => {
  const seq = daysFrom('2026-11-12', '2029-12-31').map((d) => POOL.indexOf(riddleOf(d).r));
  for (let k = 0; (k + 1) * POOL.length <= seq.length; k++) assert.equal(new Set(seq.slice(k * POOL.length, (k + 1) * POOL.length)).size, POOL.length, 'круг ' + k);
  const last = new Map();
  seq.forEach((i, t) => { if (last.has(i)) assert.ok(t - last.get(i) >= 15, `загадка повторилась через ${t - last.get(i)} дн.`); last.set(i, t); });
});

test('новая загадка — с from: входит только в круги, что начались с её дня, начатый круг и прошлые дни не меняются', { skip: NO_KEY }, () => {
  assert.ok(POOL.slice(OLD_N).every((r) => /^\d{4}-\d\d-\d\d$/.test(r.from || '')), 'у загадок после первых OLD_N есть from');
  const idx = (list) => list.map((d) => POOL.indexOf(riddleOf(d).r));
  const before = daysFrom('2026-11-12', '2027-03-19'), after = daysFrom('2027-03-20', '2027-06-30');
  const was = idx(before);
  try {
    POOL.push({ t: 'game', a: 'Выдумка', en: 'Fiction', y: 2001, g: 'жанр', by: 'кто-то', d: 'описание', from: '2027-02-01' });
    assert.deepEqual(idx(before), was, 'круги, начатые до from, не поменялись');
    assert.ok(idx(after).includes(POOL.length - 1), 'со следующего круга (20 марта 2027) — в игре');
  } finally { POOL.pop(); }
  assert.deepEqual(idx(before), was);
});
