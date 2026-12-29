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

test('сапёр: победа не быстрее 3 с, очки от времени, проигрыш — 0', async () => {
  const { R, given, game } = setup(makeMinesRoutes, 'mines');
  assert.equal(winScore(MIN_WIN_MS), WIN_BASE - 3);
  assert.equal(winScore(10 * 60e3), WIN_MIN);
  const win = await game('u1', NOW, 70e3, { score: winScore(40e3), ms: 40e3 });
  assert.deepEqual([win.r.saved, win.r.score], [true, WIN_BASE - 40]);
  assert.deepEqual(given.pop(), [{ kind: 'mines_win', ref: '2026-12-02' }]);
  assert.equal((await game('u1', NOW + 100e3, 70e3, { score: WIN_BASE - 39, ms: 40e3 })).r.status, 400, 'больше, чем за это время');
  assert.equal((await game('u1', NOW + 200e3, 70e3, { score: 290, ms: 1500 })).r.status, 400, 'быстрее 3 с победы нет');
  const lose = await game('f1', NOW, 70e3, { score: 0, ms: 9e3 });
  assert.equal(lose.r.saved, true);
  assert.equal(given.length, 0, 'за проигрыш опыта нет');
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
