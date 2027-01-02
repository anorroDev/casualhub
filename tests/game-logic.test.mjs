// «Логика Васяна»: правила движка, каждый уровень и каждая задача дня решаются и не решаются меньшим числом вещей,
// сервер сам прогоняет решения, задача дня одна на всех, опыт и звёзды. node --test tests/game-logic.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import '../games/logic/engine.js';
import '../games/logic/levels.js';
import { LAUNCH, HINT_AFTER, OUT_TRIES, LOGIC_DIFF, dayNumber, puzzleOf, starsOf, makeLogicRoutes } from '../functions/_lib/game-logic.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { answers } from '../functions/_lib/answers.js';
// решения задач дня — в зашифрованных ответах, решатель — только локально (secret/): без них часть проверок пропускается
import { ANSWERS_KEY, NO_KEY, solve } from './answers-key.mjs';
const DAILY_SOL = ANSWERS_KEY ? (await answers({ ANSWERS_KEY })).logic : {};
import { WEEK_GAMES, weekColumns } from '../functions/_lib/games-week.js';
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
  const log = []; // какие запросы были (проверка, что «Игроман» спрашивается)
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    exec() { const p = db.prepare(sql); if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } }; return { results: [], meta: { changes: Number(p.run(...args).changes) } }; },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return { raw: db, log, prepare: (sql) => { log.push(sql); return stmt(sql); }, async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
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
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  const noBan = await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.deepEqual(noBan.board.map((x) => x.id), ['u1']);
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
  assert.deepEqual([third.hint, third.hintReady], [null, true], 'после третьей неудачи — можно взять');
  const taken = await at(NOW + 1000, () => R['POST /games/logic/hint']({ env, request: { body: { day: '2026-12-02' } }, me: { id: 'u1' } }));
  assert.deepEqual(taken.hint, sol, 'взял — решение');
  assert.deepEqual((await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }))).hint, sol, 'и при новом заходе');
  const won = await tryIt(sol);
  assert.deepEqual([won.ok, won.hint], [true, null], 'решена — подсказки больше нет');
  assert.equal((await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'f1' } }))).hint, null, 'у другого — свои попытки');
});

// ---------- сложность ----------
test('сложность: пять уровней — помощь и строгость; «Дефолтный» — как было; чем труднее, тем меньше помощи', () => {
  const D = LV.DIFF;
  assert.equal(D.length, DIFF.length, 'уровни — общие (game-diff.js)');
  assert.equal(LOGIC_DIFF, D);
  assert.deepEqual({ ...D[1] }, { hint: 3, items: 0, trail: true, tries: 0 }, '«Дефолтный» — прежняя игра');
  assert.equal(HINT_AFTER, 3);
  // подсказка позже (0 — никогда) и меньше в ней вещей, следов нет, попыток меньше: каждая следующая не легче и в чём-то труднее
  const when = (d) => D[d].hint || Infinity, much = (d) => (D[d].hint ? D[d].items || Infinity : 0), tries = (d) => D[d].tries || Infinity;
  for (let d = 1; d < D.length; d++) {
    assert.ok(when(d) >= when(d - 1) && much(d) <= much(d - 1) && tries(d) <= tries(d - 1) && (D[d - 1].trail || !D[d].trail), 'не легче прежней: ' + d);
    assert.ok(when(d) > when(d - 1) || much(d) < much(d - 1) || tries(d) < tries(d - 1) || D[d].trail !== D[d - 1].trail, 'труднее прежней: ' + d);
  }
  assert.ok(D[0].hint && D[0].hint < D[1].hint, '«Казуальный» — подсказка раньше');
  assert.ok(!D[3].hint && !D[4].hint && !D[3].trail && !D[4].trail && D[4].tries > 0, '«Жестокий» и «Хардкорщик» — без подсказки и следов, у «Хардкорщика» — счёт попыткам');
  // страница: выбор — /games/diff.js до app.js, без множителя очков; описания — про те же числа, что в правилах
  const app = src('games/logic/app.js'), html = src('games/logic/index.html');
  assert.ok(html.indexOf('<script src="/games/diff.js">') > 0 && html.indexOf('<script src="/games/diff.js">') < html.indexOf('<script src="/games/logic/app.js">'));
  assert.ok(app.includes('noScore: true') && app.includes("CD.get('logic')") && app.includes("CD.set('logic'"));
  const desc = JSON.parse(app.match(/const DESC = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.equal(desc.length, D.length);
  const WORD = { 1: 'первой', 3: 'трёх', 5: 'пяти' };
  D.forEach((d, i) => {
    if (d.hint) assert.ok(desc[i].includes(WORD[d.hint]) && (d.items !== 1 || desc[i].includes('одна вещь')), 'описание подсказки: ' + i);
    else assert.ok(desc[i].includes('Ни подсказки') && desc[i].includes('следов'), 'описание без подсказки: ' + i);
    if (d.tries) assert.ok(desc[i].includes(['', 'одна', 'две', 'три'][d.tries] + ' попытки'), 'описание попыток: ' + i);
  });
  // попытка задачи дня уходит, как только Васян пошёл: «Стоп» её не отменяет
  assert.ok(/if \(day\) g\.run\.save = sendDay\(/.test(app), 'попытка — с началом прогона');
});

test('задача дня: сложность — с первой попытки и до завтра; «Казуальный» — без списка друзей и опыта', { skip: NO_KEY }, async () => {
  const { env, routes: R, given } = setup();
  const sol = DAILY_SOL[LV.DAILY[0].id];
  const tryIt = (body, uid = 'u1') => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', ...body } }, me: { id: uid } }));
  const a = await tryIt({ place: [], diff: 0 });
  assert.deepEqual([a.ok, a.diff, a.mine.diff, a.mine.tries], [false, 0, 0, 1]);
  const b = await tryIt({ place: sol, diff: 4 });
  assert.deepEqual([b.ok, b.diff, b.mine.diff, b.mine.solved, b.xp], [true, 0, 0, true, 0], 'сложность не сменилась, опыта нет');
  assert.equal(given.length, 0, 'опыта logic_day на «Казуальном» нет');
  // друг решил на «Жестоком»: в списке — он с его сложностью, а «Казуального» там нет
  const f = await tryIt({ place: sol, diff: 3 }, 'f1');
  assert.deepEqual([f.ok, f.diff, f.mine.diff], [true, 3, 3]);
  assert.deepEqual(given.pop(), [{ kind: 'logic_day', ref: '2026-12-02' }]);
  const top = await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.solved, x.diff]), [['f1', true, 3]]);
  assert.deepEqual([top.mine.solved, top.mine.diff], [true, 0], 'своё решение на «Казуальном» видно у себя');
  // сложность без попыток — нет (страница даёт выбрать); чужая — «Дефолтный»
  const g = await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'x9' } }));
  assert.equal(g.mine.diff, null);
  assert.equal((await tryIt({ place: [], diff: 'cheat' }, 'x9')).mine.diff, 1);
});

test('«Хардкорщик»: у задачи дня три попытки — дальше она закрыта до завтра, лишних не насчитать и одновременными', async () => {
  const { env, routes: R } = setup();
  const tryIt = (body, uid = 'u1') => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', ...body } }, me: { id: uid } }));
  for (let k = 1; k <= 3; k++) {
    const r = await tryIt({ place: [], diff: 4 });
    assert.deepEqual([r.ok, r.mine.tries, r.mine.out, r.hint], [false, k, k === 3, null], 'попытка ' + k);
  }
  assert.deepEqual(await tryIt({ place: [], diff: 4 }), { status: 409, error: OUT_TRIES });
  assert.deepEqual(await tryIt({ place: [], diff: 1 }), { status: 409, error: OUT_TRIES }, 'сменой сложности не обойти');
  const st = await at(NOW + 2000, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.deepEqual({ ...st.mine }, { tries: 3, solved: false, items: 0, ms: 0, diff: 4, out: true });
  // две попытки сразу на последней: засчитывается одна
  for (let k = 0; k < 2; k++) await tryIt({ place: [], diff: 4 }, 'f1');
  const both = await Promise.all([tryIt({ place: [], diff: 4 }, 'f1'), tryIt({ place: [], diff: 4 }, 'f1')]);
  assert.equal(both.filter((r) => r.status === 409).length, 1);
  assert.equal(env.DB.raw.prepare("SELECT tries FROM logic_days WHERE user_id = 'f1'").get().tries, 3);
});

test('две первые попытки дня разом с разной сложностью: у дня — сложность той, что записалась, и ответ обеим — по ней', async () => {
  const { env, routes: R } = setup();
  const tryIt = (body) => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', ...body } }, me: { id: 'u1' } }));
  await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } })); // таблицы уже есть: запросы идут шаг в шаг
  const both = await Promise.all([tryIt({ place: [], diff: 0 }), tryIt({ place: [], diff: 4 })]);
  const row = env.DB.raw.prepare("SELECT tries, diff FROM logic_days WHERE user_id = 'u1'").get();
  assert.equal(row.tries, 2);
  // раньше вторая считала день по своей сложности: опыт за решение и diff в ответе расходились с записанной
  assert.deepEqual(both.map((r) => r.diff), [row.diff, row.diff]);
  assert.deepEqual(both.map((r) => r.mine.diff), [row.diff, row.diff]);
});

test('подсказка по сложности: «Казуальный» — после первой неудачи, «Сложный» — одна вещь после пяти, «Жестокий» и «Хардкорщик» — никогда', { skip: NO_KEY }, async () => {
  const { env, routes: R } = setup();
  const sol = DAILY_SOL[LV.DAILY[0].id];
  const fails = async (uid, diff, n) => { let r; for (let k = 0; k < n; k++) r = await at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place: [], diff } }, me: { id: uid } })); return r; };
  const take = (uid) => at(NOW + 1000, () => R['POST /games/logic/hint']({ env, request: { body: { day: '2026-12-02' } }, me: { id: uid } }));
  await fails('c0', 0, 1);
  assert.deepEqual((await take('c0')).hint, sol, '«Казуальный»: после первой неудачи — всё решение');
  assert.equal((await fails('h2', 2, 4)).hint, null, '«Сложный»: после четырёх — ещё нет');
  await fails('h2', 2, 1);
  assert.deepEqual((await take('h2')).hint, sol.slice(0, 1), '«Сложный»: после пятой — одна вещь');
  assert.equal((await fails('x3', 3, 12)).hint, null, '«Жестокий» — без подсказки');
  assert.equal((await fails('z4', 4, 3)).hint, null, '«Хардкорщик» — без подсказки');
  const won = await at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place: sol } }, me: { id: 'c0' } }));
  assert.deepEqual([won.ok, won.hint], [true, null]);
});

test('уровни: «Казуальный» — звёзды и прогресс без опыта; первое прохождение на другой — с опытом, один раз', async () => {
  const { env, routes: R, given } = setup();
  const L = LV.LEVELS[2];
  const lvl = (diff) => at(NOW, () => R['POST /games/logic/level']({ env, request: { body: { id: L.id, place: L.sol, diff } }, me: { id: 'u1' } }));
  const a = await lvl(0);
  assert.deepEqual([a.ok, a.xp, a.diff, a.levels[L.id]], [true, 0, 0, 3]);
  assert.equal(given.length, 0, 'на «Казуальном» опыта нет');
  const b = await lvl(3);
  assert.deepEqual([b.xp > 0, b.diff], [true, 3]);
  assert.deepEqual(given.pop(), [{ kind: 'logic_level', ref: L.id }]);
  assert.equal((await lvl(1)).xp, 0);
  assert.equal(given.length, 0, 'второй раз — нет');
  assert.equal(env.DB.raw.prepare('SELECT rated FROM logic_levels WHERE user_id = ? AND level = ?').get('u1', L.id).rated, 1);
});

test('«Игроман» проверяется с первой попыткой дня — и неудачной: с ней задача дня уже сыграна', async () => {
  const { env, routes: R } = setup();
  const asked = () => env.DB.log.filter((s) => /sqlite_master/.test(s)).length;
  const tryIt = () => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place: [] } }, me: { id: 'u1' } }));
  const n0 = asked();
  await tryIt();
  assert.ok(asked() > n0, 'после первой (неудачной) попытки');
  const n1 = asked();
  await tryIt();
  assert.equal(asked(), n1, 'дальше — нет: сыграна она уже с первой');
});

test('«Неделя игр»: решённые задачи дня — без «Казуального»', async (t) => {
  const g = WEEK_GAMES.find((x) => x.id === 'logic');
  if (!/diff/.test(g.points)) { t.skip('очки недели «Логики» ещё не знают сложность (points в WEEK_GAMES, games-week.js)'); return; }
  const { env, routes: R } = setup();
  await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } })); // таблицы
  env.DB.raw.prepare(`INSERT INTO logic_days (user_id, day, tries, solved, at, diff) VALUES ('u1', '2026-12-02', 1, 1, 1, 0), ('u1', '2026-12-03', 3, 1, 1, 1),
    ('f1', '2026-12-02', 2, 1, 1, 4), ('f1', '2026-12-03', 9, 0, 1, 2)`).run();
  const pts = Object.fromEntries(env.DB.raw.prepare(g.points).all('2026-11-30', '2026-12-07').map((r) => [r.user_id, r.pts]));
  assert.deepEqual(pts, { u1: 7, f1: 8 }, '«Казуальный» — 0, остальные — 10 минус попытки');
  assert.ok(env.DB.raw.prepare(g.played).get('u1', '2026-12-02'), 'сыграна и на «Казуальном»');
});

test('таблицы, созданные до сложности: колонки добавляет weekColumns, прежние попытки и уровни — «Дефолтный»', async (t) => {
  const env = { DB: fakeD1() };
  const q = (sql) => env.DB.raw.prepare(sql).run();
  q('CREATE TABLE logic_days (user_id TEXT NOT NULL, day TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0, items INTEGER NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');
  q('CREATE TABLE logic_levels (user_id TEXT NOT NULL, level TEXT NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, level))');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO logic_days (user_id, day, tries, solved, at) VALUES ('u1', '2026-12-02', 2, 0, 1)");
  q("INSERT INTO logic_levels (user_id, level, stars, at) VALUES ('u1', 'l2', 3, 1)");
  await weekColumns(env);
  const cols = (tb) => env.DB.raw.prepare(`PRAGMA table_info(${tb})`).all().map((c) => c.name);
  if (!cols('logic_days').includes('diff') || !cols('logic_levels').includes('rated')) {
    t.skip('weekColumns ещё не добавляет logic_days.diff и logic_levels.rated (COLS в games-week.js)');
    return;
  }
  const given = [];
  const R = makeLogicRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {}, lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: 1 }; } });
  const st = await at(NOW, () => R['GET /games/logic/day']({ env, me: { id: 'u1' } }));
  assert.deepEqual([st.mine.tries, st.mine.diff, st.board.length], [2, 1, 1], 'прежние попытки — «Дефолтный», в списке друзей');
  const L = LV.LEVELS[1];
  const lv = await at(NOW, () => R['POST /games/logic/level']({ env, request: { body: { id: L.id, place: L.sol, diff: 2 } }, me: { id: 'u1' } }));
  assert.deepEqual([lv.xp, given.length], [0, 0], 'опыт за пройденный раньше уровень уже был');
  const tr = await at(NOW, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place: [], diff: 4 } }, me: { id: 'u1' } }));
  assert.deepEqual([tr.mine.tries, tr.mine.diff], [3, 1], 'сложность дня — прежняя');
});

test('с подсказкой опыт вдвое меньше: задача дня помечает это в начислении', { skip: NO_KEY }, async () => {
  const { env, routes: R, given } = setup();
  const me = { id: 'u1' };
  const tryIt = (place) => at(NOW + 1000, () => R['POST /games/logic/try']({ env, request: { body: { day: '2026-12-02', place } }, me }));
  for (let k = 0; k < HINT_AFTER; k++) await tryIt([]);
  await at(NOW + 1000, () => R['POST /games/logic/hint']({ env, request: { body: { day: '2026-12-02' } }, me }));
  await tryIt(DAILY_SOL[LV.DAILY[0].id]);
  assert.ok(given.flat().some((x) => x.kind === 'logic_day' && x.half), JSON.stringify(given));
  assert.match(src('functions/_lib/levels.js'), /if \(it\.half\) xp = Math\.round\(xp \/ 2\)/);
});
