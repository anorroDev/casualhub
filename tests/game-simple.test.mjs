// «Змейка с Васяном» и «Васян-сапёр»: потолки очков, один счёт на игру, опыт, числа страницы и сервера одни.
// node --test tests/game-simple.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { STEP_MS, PLAY_MIN, maxScore, makeSnakeRoutes } from '../functions/_lib/game-snake.js';
import { WIN_BASE, WIN_MIN, MIN_WIN_MS, winScore, makeMinesRoutes } from '../functions/_lib/game-mines.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return { raw: db, prepare: (sql) => stmt(sql), async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const NOW = Date.UTC(2026, 11, 2, 10, 0);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup(make, id) {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const R = make({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  const game = async (uid, t0, wait, body) => {
    const s = await at(t0, () => R[`POST /games/${id}/start`]({ env, request: { body: {} }, me: { id: uid } }));
    return { s, r: await at(t0 + wait, () => R[`POST /games/${id}/score`]({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } })) };
  };
  return { env, R, given, game };
}

test('змейка: потолок по времени, один счёт на игру, опыт, друзья', async () => {
  const { env, R, given, game } = setup(makeSnakeRoutes, 'snake');
  const ms = 10e3, cap = maxScore(ms);
  assert.ok(maxScore(4500) <= 50, 'разгон змейки учтён');
  assert.ok(maxScore(1e9) <= 257, 'не больше клеток поля');
  const a = await game('u1', NOW, 70e3, { score: cap, ms });
  assert.deepEqual([a.r.saved, a.r.score, a.r.today.best], [true, cap, cap]);
  assert.deepEqual(given.pop(), [{ kind: 'snake_play', ref: '2026-12-02' }]);
  assert.equal((await at(NOW + 71e3, () => R['POST /games/snake/score']({ env, request: { body: { run: a.s.run, score: 1, ms } }, me: { id: 'u1' } }))).status, 409, 'один счёт на игру');
  assert.equal((await game('u1', NOW + 100e3, 70e3, { score: cap + 1, ms })).r.status, 400, 'выше потолка');
  assert.equal((await game('u1', NOW + 200e3, 3e3, { score: cap, ms })).r.status, 400, 'за прошедшее по часам сервера столько не набрать');
  assert.equal((await game('f1', NOW + 300e3, 30e3, { score: 5, ms })).r.saved, true, 'медленный старт: время срезается, а не отклоняется');
  await game('f1', NOW, 70e3, { score: 12, ms });
  const top = await at(NOW + 999e3, () => R['GET /games/snake/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.score]), [['u1', cap], ['f1', 12]]);
  const short = await game('f1', NOW + 300e3, 20e3, { score: PLAY_MIN, ms: 10e3 });
  assert.equal(short.r.saved, true);
});

// сапёр: поле у сервера. Тест подглядывает расклад в таблице — странице он недоступен
function mines() {
  const { env, R, given } = setup(makeMinesRoutes, 'mines');
  const call = (route, t, uid, body) => at(t, () => R[`POST /games/mines/${route}`]({ env, request: { body }, me: { id: uid } }));
  const start = async (uid, t) => (await call('start', t, uid, {})).run;
  const layout = (run) => env.DB.raw.prepare('SELECT mines FROM mines_boards WHERE run = ?').get(run).mines;
  const days = () => env.DB.raw.prepare('SELECT user_id, best, games FROM mines_days ORDER BY user_id').all().map((x) => ({ ...x }));
  // открыть все клетки без огурцов, по одной закрытой; вернуть последний ответ
  const clear = async (uid, run, t, seen) => {
    const m = layout(run);
    let r;
    for (let i = 0; i < 81; i++) {
      if (m[i] === '1' || seen.has(i)) continue;
      r = await call('open', t, uid, { run, cells: [i] });
      assert.ok(r.cells, r.error);
      for (const [k] of r.cells) seen.add(k);
    }
    return r;
  };
  return { env, given, call, start, layout, days, clear };
}
const around = (m, i) => [...m].filter((v, j) => v === '1' && j !== i && Math.abs((j % 9) - (i % 9)) < 2 && Math.abs(((j / 9) | 0) - ((i / 9) | 0)) < 2).length;

test('сапёр: присланный счёт не принимается, чужую и прошлую игру не открыть', async () => {
  const { call, start, days, env } = mines();
  assert.equal(winScore(MIN_WIN_MS), WIN_BASE - 3);
  assert.equal(winScore(10 * 60e3), WIN_MIN);
  const run = await start('u1', NOW);
  const forged = await call('score', NOW + 70e3, 'u1', { run, score: 290, ms: 9e3 });
  assert.deepEqual([forged.status, forged.error], [409, 'Обнови страницу — игра обновилась']);
  assert.equal((await call('open', NOW + 71e3, 'f1', { run, cells: [0] })).status, 409, 'чужая игра');
  assert.equal((await call('open', NOW + 7 * 3600e3, 'u1', { run, cells: [0] })).status, 409, 'игра протухла');
  for (const cells of [[], [81], [-1], [1.5], ['1'], [0, 1, 2, 3, 4, 5, 6, 7, 8], 5]) assert.equal((await call('open', NOW, 'u1', { run, cells })).status, 400, JSON.stringify(cells));
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM mines_boards').get().n, 0);
  assert.deepEqual(days(), []);
});

test('сапёр: первый ход безопасен, числа соседей, проигрыш — 0 и только раз', async () => {
  const { given, call, start, layout, days } = mines();
  for (let k = 0; k < 30; k++) {
    const run = await start('f1', NOW + k * 2e3), safe = k % 2 ? 80 : 0;
    const r = await call('open', NOW + k * 2e3, 'f1', { run, cells: [safe] });
    assert.ok(r.cells.some(([i]) => i === safe) && r.boom === undefined, 'первый ход не взрывается');
    if (r.won) continue;
    const m = layout(run);
    assert.equal([...m].filter((v) => v === '1').length, 10);
    assert.equal(m[safe], '0');
    for (const [i, n] of r.cells) assert.equal(n, around(m, i));
  }
  const before = days()[0] || { games: 0 };
  given.length = 0;
  let run, first;
  do { run = await start('f1', NOW + 100e3); first = await call('open', NOW + 100e3, 'f1', { run, cells: [40] }); } while (first.won);
  const m = layout(run), bomb = m.indexOf('1');
  // повторный запрос открытой клетки (ответ не дошёл) — сервер отдаёт всё открытое
  const again = await call('open', NOW + 101e3, 'f1', { run, cells: [40] });
  assert.deepEqual(again.cells.map(([i]) => i).sort((a, b) => a - b), first.cells.map(([i]) => i).sort((a, b) => a - b));
  const lose = await call('open', NOW + 109e3, 'f1', { run, cells: [bomb] });
  assert.deepEqual([lose.boom, lose.score, lose.saved, lose.ms, lose.mines.length, lose.won], [bomb, 0, true, 9e3, 10, undefined]);
  assert.equal(lose.today.games, before.games + 1);
  assert.equal((await call('open', NOW + 110e3, 'f1', { run, cells: [bomb] })).status, 409, 'игра уже записана');
  assert.equal(days()[0].games, before.games + 1);
  assert.equal(given.flat().filter((x) => x.kind === 'mines_win').length, 0, 'за проигрыш опыта нет');
});

test('сапёр: победа — все клетки открыты, время по часам сервера без пауз, один раз', async () => {
  const { given, call, start, clear, days } = mines();
  let run, first;
  do { run = await start('u1', NOW); first = await call('open', NOW, 'u1', { run, cells: [40] }); } while (first.won);
  const seen = new Set(first.cells.map(([i]) => i));
  given.length = 0;
  const before = days()[0] || { games: 0 };
  // пауза 55 с (из времени вычитается не больше минуты): клетки не открываются и время не идёт; повторные pause / resume ничего не портят
  assert.equal((await call('pause', NOW + 10e3, 'u1', { run, on: true })).ok, true);
  await call('pause', NOW + 50e3, 'u1', { run, on: true });
  await call('pause', NOW + 60e3, 'f1', { run, on: false }); // чужой игрок часы не трогает
  assert.equal((await call('open', NOW + 60e3, 'u1', { run, cells: [40] })).status, 409, 'на паузе не открыть');
  await call('pause', NOW + 65e3, 'u1', { run, on: false });
  await call('pause', NOW + 70e3, 'u1', { run, on: false });
  const win = await clear('u1', run, NOW + 95e3, seen);
  assert.deepEqual([win.won, win.ms, win.score, win.saved, win.mines.length, seen.size], [true, 40e3, WIN_BASE - 40, true, 10, 71]);
  assert.equal(win.today.best, Math.max(before.best || 0, WIN_BASE - 40));
  assert.deepEqual(given.pop(), [{ kind: 'mines_win', ref: '2026-12-02' }]);
  assert.equal((await call('open', NOW + 141e3, 'u1', { run, cells: [40] })).status, 409, 'один результат на игру');
  assert.equal(days()[0].games, before.games + 1);
  // быстрее 3 с: время настоящее, очки — как за 3 с
  do { run = await start('u1', NOW + 200e3); first = await call('open', NOW + 200e3, 'u1', { run, cells: [40] }); } while (first.won);
  const fast = await clear('u1', run, NOW + 200e3, new Set(first.cells.map(([i]) => i)));
  assert.deepEqual([fast.won, fast.ms, fast.score], [true, 0, winScore(MIN_WIN_MS)]);
});

test('числа страниц сходятся с сервером, игры зарегистрированы', () => {
  const sn = src('games/snake/app.js'), mn = src('games/mines/app.js');
  assert.ok(sn.includes('const STEP0 = 150') || /STEP_MIN\s*=\s*90/.test(sn));
  const min = +/STEP_MIN\s*=\s*(\d+)/.exec(sn)[1];
  assert.ok(min >= STEP_MS, 'шаг змейки не быстрее серверного потолка');
  assert.ok(mn.includes(`WIN_BASE = ${WIN_BASE}`) && mn.includes(`WIN_MIN = ${WIN_MIN}`) && mn.includes(`MIN_WIN_MS = ${MIN_WIN_MS}`));
  for (const k of ['snake_play', 'mines_win']) {
    assert.ok(RULES[k] && RULES[k].xp > 0, k);
    assert.ok(src('levels-ui.js').includes(`['${k}', `), k);
    assert.ok(src('functions/_lib/levels-api.js').includes(`${k}: `), k);
  }
  for (const id of ['snake', 'mines']) {
    assert.ok(WEEK_GAMES.find((x) => x.id === id && x.table === `${id}_days`));
    assert.ok(src('games/index.html').includes(`href="/games/${id}/"`));
    assert.ok(src('functions/api/[[path]].js').includes(`${id}_days`));
    assert.ok(src('games/sound.js').includes(`${id}:`) || src('games/sound.js').includes(`'${id}'`), 'трек ' + id);
  }
});
