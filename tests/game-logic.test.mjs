// «Логика Васяна»: правила движка, каждый уровень и каждая задача дня решаются и не решаются меньшим числом вещей,
// сервер сам прогоняет решения, задача дня одна на всех, опыт и звёзды. node --test tests/game-logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import '../games/logic/engine.js';
import '../games/logic/levels.js';
import { LAUNCH, HINT_AFTER, dayNumber, puzzleOf, starsOf, makeLogicRoutes } from '../functions/_lib/game-logic.js';
import { answers } from '../functions/_lib/answers.js';
// решения задач дня — в зашифрованных ответах, решатель — только локально (secret/): без них часть проверок пропускается
import { ANSWERS_KEY, NO_KEY, solve } from './answers-key.mjs';
const DAILY_SOL = ANSWERS_KEY ? (await answers({ ANSWERS_KEY })).logic : {};
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES } from '../functions/_lib/levels.js';

const E = globalThis.CasualLogicEngine, LV = globalThis.CasualLogicLevels;
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const run = (map, items, place = []) => E.simulate({ id: 't', map, items: items || {} }, place);
const evs = (r) => r.frames.map((f) => f.ev);

test('правила: запах, огурец, стена — направо, коробка в воду — мостик, мокрый пол, клубок — налево, рыбка, по кругу', () => {
  // корм по прямой — поворачивается и идёт; потом манит лежанка
  assert.equal(run(['#######', '#f..^B#', '#######']).ok, true);
  // огурец прямо перед ним — разворачивается
  const sc = run(['#######', '#...>.#', '#B#####', '#######'], { c: 1 }, [{ i: 12, k: 'c' }]);
  assert.equal(sc.frames[0].ev, 'scare');
  assert.equal(sc.ok, true, 'развернулся и дошёл до лежанки');
  // стена впереди — направо
  assert.equal(run(['####', '#>.#', '####']).frames[1].ev, 'turn');
  // коробку в воду — тонет, по мостику можно пройти
  const br = run(['#######', '#>X~.f#', '#B#####', '#######']);
  assert.ok(br.frames.some((f) => f.push && f.push.sink), 'коробка утонула');
  assert.equal(br.ok, true, 'по мостику — к корму и обратно к лежанке');
  // мокрый пол: скользит мимо корма сбоку — не нюхает
  const wet = run(['#########', '#>===.B.#', '##f######', '#########']);
  assert.ok(evs(wet).includes('slide'));
  // клубок — налево
  const y = run(['######', '#>...#', '#....#', '######'], { y: 1 }, [{ i: 8, k: 'y' }]);
  assert.equal(y.frames[0].d, 0, 'на клубке повернул налево (вверх)');
  // рыбка манит, как корм
  const fish = run(['#######', '#^...B#', '#.....#', '#######'], { r: 1 }, [{ i: 15, k: 'r' }]);
  assert.ok(fish.frames.some((f) => f.eat === 'fish'));
  // ходит по кругу — не вышло
  assert.equal(run(['#####', '#>..#', '#..f#', '#####']).why === 'win', false);
  assert.equal(run(['####', '#>.#', '####']).why, 'loop');
  // ставить можно только на пустой пол и не больше запаса
  assert.equal(run(['#####', '#>.B#', '#####'], { c: 1 }, [{ i: 0, k: 'c' }]).why, 'bad');
  assert.equal(run(['#####', '#>.B#', '#####'], {}, [{ i: 7, k: 'c' }]).why, 'bad');
});

test('правила, которые написаны на странице: запах не проходит сквозь коробку и огурец; из равно близких — прямо, направо, налево, назад', () => {
  // корм справа и слева на одном расстоянии, смотрит вверх — сначала направо
  assert.equal(run(['#####', '#f^f#', '#.B.#', '#####']).frames[0].d, 1);
  // прямо и сзади поровну — прямо
  assert.equal(run(['#######', '#f.>.f#', '#B#####', '#######']).frames[0].d, 1);
  // корм впереди ближе, но за коробкой: идёт к дальнему сзади; то же — за огурцом
  assert.equal(run(['########', '#f..>Xf#', '#B######', '########']).frames[0].d, 3);
  assert.equal(run(['########', '#f..>cf#', '#B######', '########']).frames[0].d, 3);
  // коробка не толкается (за ней стена) — направо; на мокром полу уезжает до конца
  assert.equal(run(['#####', '#>X##', '#..B#', '#####']).frames[0].ev, 'turn');
  const sl = run(['########', '#>X==.B#', '########']);
  assert.deepEqual(sl.frames[0].push, { from: 10, to: 13 }, "коробка съезжает с мокрого на первую сухую клетку");
  const rules = src('games/logic/index.html');
  for (const t of ['Сквозь стену, коробку и огурец корм не видит', 'прямо, потом справа, слева, сзади', 'По мокрому полу она уезжает до конца']) assert.ok(rules.includes(t), 'правило на странице: ' + t);
});

function checkLevel(L, sol = L.sol) {
  assert.ok(Array.isArray(sol), `${L.id}: есть решение`);
  const r = E.simulate(L, sol);
  assert.equal(r.ok, true, `${L.id}: своё решение`);
  assert.ok(sol.length === L.par, `${L.id}: в решении par вещей`);
  if (L.par > 0 && solve) assert.equal(solve(L, L.par - 1, 1).n, -1, `${L.id}: меньшим числом вещей не решается`);
}
test('кампания: уровни по порядку, каждый решается своим решением и не решается меньшим числом вещей', () => {
  assert.ok(LV.LEVELS.length >= 12, 'уровней: ' + LV.LEVELS.length);
  const ids = new Set();
  let prev = 0;
  for (const L of LV.LEVELS) {
    assert.ok(L.id && !ids.has(L.id) && L.name, 'id и название: ' + L.id);
    ids.add(L.id);
    assert.ok(L.par >= prev - 1, `${L.id}: сложность растёт`);
    prev = Math.max(prev, L.par);
    checkLevel(L);
  }
});
test('задачи дня: каждая решается, меньшим числом не решается, нужно хотя бы две вещи', { skip: NO_KEY }, () => {
  assert.ok(LV.DAILY.length >= 60, 'задач дня: ' + LV.DAILY.length);
  for (const L of LV.DAILY) { assert.ok(L.par >= 2, L.id); checkLevel(L, DAILY_SOL[L.id]); }
  assert.deepEqual(Object.keys(DAILY_SOL), LV.DAILY.map((L) => L.id), 'решения задач дня — те же id, что и карты');
});
test('решений задач дня и решателя в коде страницы нет', () => {
  for (const L of LV.DAILY) assert.ok(!('sol' in L), 'у задачи дня на странице нет решения: ' + L.id);
  assert.ok(!('solve' in E), 'страница не грузит решатель');
  assert.ok(!/function solve/.test(src('games/logic/engine.js')));
  assert.ok(!src('games/logic/index.html').includes('logic-sol') && !src('games/logic/index.html').includes('solver'));
});
test('задача дня: одна на всех, по кругу с LAUNCH; звёзды', () => {
  assert.equal(dayNumber(LAUNCH), 1);
  assert.equal(puzzleOf(LAUNCH).level, LV.DAILY[0]);
  const after = new Date(Date.parse(LAUNCH + 'T00:00:00Z') + LV.DAILY.length * 864e5).toISOString().slice(0, 10);
  assert.equal(puzzleOf(after).level, LV.DAILY[0], 'по кругу');
  assert.deepEqual([starsOf(2, 2), starsOf(3, 2), starsOf(4, 2), starsOf(1, 2)], [3, 2, 1, 3]);
  for (const k of ['logic_day', 'logic_level']) {
    assert.ok(RULES[k] && RULES[k].xp > 0, k);
    assert.ok(src('levels-ui.js').includes(`['${k}', `), 'строка в таблице опыта: ' + k);
    assert.ok(src('functions/_lib/levels-api.js').includes(`${k}: `), 'подпись в истории: ' + k);
  }
  const g = WEEK_GAMES.find((x) => x.id === 'logic');
  assert.ok(g && g.table === 'logic_days');
  assert.ok(src('games/index.html').includes('href="/games/logic/"'));
});

// ---------- адреса ----------
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    exec() { const p = db.prepare(sql); if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } }; return { results: [], meta: { changes: Number(p.run(...args).changes) } }; },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return { raw: db, prepare: (sql) => stmt(sql), async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const NOW = Date.UTC(2026, 11, 2, 10, 0); // 2 декабря по Киеву — задача №1
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup() {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const routes = makeLogicRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  return { env, routes, given };
}

test('задача дня: попытки, решение проверяет сервер, опыт раз в день, друзья', { skip: NO_KEY }, async () => {
  const { env, routes: R, given } = setup();
  const s0 = await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.equal(s0.n, 1);
  assert.deepEqual(s0.puzzle.map, LV.DAILY[0].map);
  assert.ok(!('sol' in s0.puzzle), 'решение странице не отдаётся');
  const L = LV.DAILY[0];
  const tryIt = (body, uid = 'u1') => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', ...body } }, me: { id: uid } }));
  const bad = await tryIt({ place: [] });
  assert.deepEqual([bad.ok, bad.mine.tries, bad.mine.solved], [false, 1, false]);
  assert.equal(given.length, 0);
  const ok = await tryIt({ place: DAILY_SOL[L.id], ms: 42000 });
  assert.deepEqual([ok.ok, ok.stars, ok.mine.tries, ok.mine.solved, ok.mine.items], [true, 3, 2, true, L.par]);
  assert.deepEqual(given.pop(), [{ kind: 'logic_day', ref: '2026-12-02' }]);
  const again = await tryIt({ place: [] });
  assert.equal(again.already, true);
  assert.equal(again.mine.tries, 2, 'после решения попытки не считаются');
  assert.equal((await tryIt({ day: '2026-12-01', place: DAILY_SOL[L.id] })).status, 409, 'вчерашняя задача');
  assert.equal((await tryIt({ place: [{ i: 0, k: 'c' }] })).status, 400, 'на стену не поставить');
  await tryIt({ place: [] }, 'f1');
  const top = await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.solved, x.tries]), [['u1', true, 2], ['f1', false, 1]]);
});

test('уровни кампании: прохождение проверяет сервер, звёзды — лучшие, опыт — один раз', async () => {
  const { env, routes: R, given } = setup();
  const L = LV.LEVELS[1];
  const lvl = (body) => at(NOW, () => R['POST /games/logic/level']({ env, request: { body }, me: { id: 'u1' } }));
  assert.equal((await lvl({ id: L.id, place: [] })).status, 400, 'без решения');
  assert.equal((await lvl({ id: 'nope', place: L.sol })).status, 404);
  const a = await lvl({ id: L.id, place: L.sol });
  assert.deepEqual([a.ok, a.stars, a.levels[L.id]], [true, 3, 3]);
  assert.deepEqual(given.pop(), [{ kind: 'logic_level', ref: L.id }]);
  const b = await lvl({ id: L.id, place: L.sol });
  assert.equal(b.xp, 0);
  assert.equal(given.length, 0, 'второй раз опыта нет');
});

test('подсказка к задаче дня: от сервера, только после HINT_AFTER неудачных попыток и пока не решена', { skip: NO_KEY }, async () => {
  const { env, routes: R } = setup();
  const sol = DAILY_SOL[LV.DAILY[0].id];
  const tryIt = (place) => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place } }, me: { id: 'u1' } }));
  assert.equal((await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }))).hint, null, 'до попыток — нет');
  for (let k = 1; k < HINT_AFTER; k++) assert.equal((await tryIt([])).hint, null, `после ${k}-й неудачи — ещё нет`);
  const third = await tryIt([]);
  assert.deepEqual(third.hint, sol, 'после третьей неудачи — решение');
  assert.deepEqual((await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }))).hint, sol, 'и при новом заходе');
  const won = await tryIt(sol);
  assert.deepEqual([won.ok, won.hint], [true, null], 'решена — подсказки больше нет');
  assert.equal((await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'f1' } }))).hint, null, 'у другого — свои попытки');
});
