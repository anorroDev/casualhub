// «Загадка дня»: выбор по дню, подсказки, сравнение ответов, серия, попытки при ответах сразу. node --test tests/riddle.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { POOL, DAILY, DAILY_LEN, GRACE_MS, dailyOf, loadPool, riddleOf, hintsOf, isRight, norm, streakOf, makeRiddleRoutes, MAX_TRIES, SECRET_FROM, OLD_N } from '../functions/_lib/riddle.js';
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
const RIGHT = ANSWERS_KEY ? dailyOf(DAY, 'u1').r.a : '';
const at = async (ts, fn) => { const real = Date.now; Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
async function setup(before = []) {
  const env = { DB: fakeD1() };
  const given = [];
  const routes = makeRiddleRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); },
  });
  const me = { id: 'u1' };
  await at(NOW, () => routes['GET /riddle']({ env, me })); // заводит таблицу
  if (before.length) env.DB.raw.prepare('INSERT INTO riddle_tries (user_id, day, tries, solved, at) VALUES (?, ?, ?, 0, ?)').run('u1', DAY, JSON.stringify(before), NOW);
  const start = (ts = NOW) => at(ts, () => routes['POST /riddle/start']({ env, me }));
  const guess = (g, ts = NOW) => at(ts, () => routes['POST /riddle/guess']({ env, request: { body: { g } }, me }));
  const both = (...gs) => at(NOW, () => Promise.all(gs.map((g) => routes['POST /riddle/guess']({ env, request: { body: { g } }, me }))));
  const row = () => { const x = env.DB.raw.prepare('SELECT tries, solved, lost FROM riddle_tries WHERE user_id = ? AND day = ?').get('u1', DAY); return { tries: JSON.parse(x.tries), solved: x.solved, lost: x.lost }; };
  return { env, routes, me, given, start, guess, both, row };
}
const wrong = (n) => Array.from({ length: n }, (_, i) => `мимо ${i + 1}`);

test('каждая неверная попытка засчитана и открывает подсказку; ответ без старта попытки не принимается', { skip: NO_KEY }, async () => {
  const s = await setup();
  assert.equal((await s.guess('мимо а')).status, 409, 'без старта — отказ');
  const st = await s.start();
  assert.equal(st.tryMs, 15000);
  assert.ok(st.ms > 0 && st.ms <= 15000);
  const a = await s.guess('мимо а', NOW + 3000);
  assert.equal(a.tries.length, 1);
  assert.equal(a.hints.length, 2, 'после неверной — вторая подсказка');
  assert.equal(a.ms, 0, 'попытка закрыта, новая — только по старту');
  assert.equal((await s.guess('мимо б', NOW + 4000)).status, 409);
  await s.start(NOW + 5000);
  const b = await s.guess('мимо б', NOW + 6000);
  assert.deepEqual(s.row().tries, ['мимо а', 'мимо б']);
  assert.ok(!a.ok && !b.ok);
});

test('ответы сразу: одна попытка — один ответ, отгадку неверный не затирает, опыт один раз', { skip: NO_KEY }, async () => {
  let s = await setup();
  await s.start();
  await s.both(RIGHT, RIGHT);
  assert.deepEqual(s.row(), { tries: [RIGHT], solved: 1, lost: 0 });
  assert.equal(s.given.length, 1);
  s = await setup();
  await s.start();
  await s.both('мимо последний', RIGHT);
  assert.equal(s.row().tries.length, 1, 'второй ответ на той же попытке отклонён');
  assert.equal(s.row().solved, 0);
  assert.equal(s.given.length, 0);
});

test('шестая попытка — последняя: верный ответ засчитан, седьмой попытки нет', { skip: NO_KEY }, async () => {
  let s = await setup(wrong(MAX_TRIES - 1));
  await s.start();
  const a = await s.guess(RIGHT);
  assert.ok(a.ok && a.solved);
  assert.equal(s.row().tries.length, MAX_TRIES);
  assert.equal(s.given.length, 1);
  s = await setup(wrong(MAX_TRIES));
  const st = await s.start();
  assert.ok(st.over && st.ms === 0, 'все шесть потрачены — новая попытка не начинается');
  assert.equal((await s.guess(RIGHT)).ok, false);
  assert.equal(s.given.length, 0);
});

test('15 секунд: ответ позже не принимается, попытка сгорает пустой, подсказка открывается', { skip: NO_KEY }, async () => {
  const s = await setup();
  await s.start();
  const late = await s.guess(RIGHT, NOW + 15000 + GRACE_MS + 500);
  assert.equal(late.status, 409);
  assert.deepEqual(s.row().tries, [''], 'пустая попытка');
  assert.equal(s.row().solved, 0);
  assert.equal(s.given.length, 0);
  // в запас на сеть ответ ещё принимается
  const s2 = await setup();
  await s2.start();
  assert.ok((await s2.guess(RIGHT, NOW + 15000 + 1000)).ok);
});

test('полночь по Киеву: попытку, начатую до полуночи, доигрывают во вчерашнем дне — ответ, опыт и серия за ту загадку', { skip: NO_KEY }, async () => {
  const M = Date.UTC(2026, 11, 9, 22); // 10 декабря, 00:00 по Киеву
  const D1 = dayKey(M - 1, 'Europe/Kiev'), D2 = dayKey(M, 'Europe/Kiev');
  assert.deepEqual([D1, D2], ['2026-12-09', '2026-12-10']);
  const get = (s, ts) => at(ts, () => s.routes['GET /riddle']({ env: s.env, me: s.me }));
  const rowOf = (s, day) => s.env.DB.raw.prepare('SELECT tries, solved, lost, live_until FROM riddle_tries WHERE user_id = ? AND day = ?').get('u1', day);
  // верный ответ после полуночи — к той загадке, что была на экране
  const s = await setup();
  assert.equal((await s.start(M - 5000)).day, D1);
  const a = await s.guess(dailyOf(D1, 'u1').r.a, M + 3000);
  assert.ok(a.ok && a.solved && a.day === D1);
  assert.deepEqual(s.given, [[{ kind: 'riddle', ref: D1 }]], 'опыт за вчерашнюю загадку');
  assert.equal(rowOf(s, D2), undefined, 'новый день не тронут');
  const g = await get(s, M + 4000);
  assert.ok(g.day === D2 && !g.solved && g.tries.length === 0, 'дальше — загадка нового дня');
  assert.equal(g.streak, 1, 'вчерашняя отгадка — в серии');
  // неверный после полуночи — тоже к вчерашней; следующая попытка — уже новый день
  const s2 = await setup();
  await s2.start(M - 2000);
  const w = await s2.guess('мимо', M + 1000);
  assert.ok(w.day === D1 && !w.ok && w.tries.length === 1 && w.hints.length === 2);
  const n = await s2.start(M + 2000);
  assert.ok(n.day === D2 && n.ms > 0);
  // открыл страницу заново посреди вчерашней попытки — она проиграна, как днём
  const s3 = await setup();
  await s3.start(M - 3000);
  const re = await get(s3, M + 1000);
  assert.ok(re.day === D1 && re.lost && re.answer);
  assert.ok((await get(s3, M + 2000)).day === D2);
  // не ответил — вчерашняя попытка сгорает пустой, ответ — уже к новому дню, где попытки нет
  const s4 = await setup();
  await s4.start(M - 1000);
  assert.equal((await s4.guess(dailyOf(D1, 'u1').r.a, M + 14000 + GRACE_MS + 100)).status, 409);
  assert.deepEqual([JSON.parse(rowOf(s4, D1).tries), rowOf(s4, D1).live_until], [[''], null]);
  assert.equal(s4.given.length, 0);
});

test('ушёл со страницы или снял экран посреди попытки — проиграно, опыта нет, ответ показан', { skip: NO_KEY }, async () => {
  let s = await setup();
  await s.start();
  const v = await at(NOW + 2000, () => s.routes['POST /riddle/leave']({ env: s.env, me: s.me }));
  assert.ok(v.lost && !v.solved && v.answer);
  assert.equal((await s.guess(RIGHT, NOW + 3000)).ok, false);
  assert.equal(s.row().lost, 1);
  assert.equal(s.given.length, 0);
  assert.equal((await s.start(NOW + 4000)).ms, 0, 'после проигрыша новой попытки нет');
  // открыл страницу заново, пока шла попытка — тоже уход
  s = await setup();
  await s.start();
  const re = await at(NOW + 1000, () => s.routes['GET /riddle']({ env: s.env, me: s.me }));
  assert.ok(re.lost && re.answer);
  // попытки не было — ухода нет
  s = await setup();
  const idle = await at(NOW + 1000, () => s.routes['POST /riddle/leave']({ env: s.env, me: s.me }));
  assert.ok(!idle.lost);
});

test('загадка дня — своя у каждого: за год 365 разных, у разных игроков порядок не совпадает, все с подсказками', { skip: NO_KEY }, () => {
  assert.ok(DAILY.length >= DAILY_LEN);
  const year = (uid) => daysFrom('2027-01-01', '2027-12-31').map((d) => dailyOf(d, uid).r.a);
  const a = year('u1'), b = year('u2');
  assert.equal(a.length, 365);
  assert.equal(new Set(a).size, 365, 'ни одна не повторяется за год');
  assert.deepEqual(year('u1'), a, 'порядок у игрока постоянный');
  assert.notDeepEqual(a, b, 'у другого игрока — другой порядок');
  for (const r of DAILY) { assert.equal(hintsOf(r).length, 5); assert.ok(r.y > 1900 && r.y < 2030, r.a); }
  const seen = new Set(DAILY.flatMap((r) => [r.a, r.en, ...(r.al || [])].filter(Boolean).map(norm)));
  for (const r of POOL) assert.ok(![r.a, r.en].filter(Boolean).some((x) => seen.has(norm(x))), 'нет пересечения с утёкшим списком');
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

test('подсказки не содержат название: ни целиком, ни отдельным словом (2–4-я подсказки каждой загадки года)', { skip: NO_KEY }, () => {
  const words = (s) => String(s).split(/[^\p{L}\p{N}]+/u).map(norm).filter(Boolean);
  const bad = [];
  DAILY.forEach((r, i) => {
    const names = [r.a, r.en, ...(r.al || [])].filter(Boolean);
    hintsOf(r).slice(1, 4).forEach((h, k) => {
      const nh = norm(h), toks = words(h);
      for (const n of names) {
        if (norm(n).length >= 4 && nh.includes(norm(n))) bad.push(`${i}:h${k + 2}:full`);
        for (const w of words(n)) if (w.length >= 4 && toks.includes(w)) bad.push(`${i}:h${k + 2}:word`);
      }
    });
  });
  assert.deepEqual(bad, []);
});
