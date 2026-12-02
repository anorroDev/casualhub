// «Огуречная оборона»: волны у страницы и сервера одни, потолок очков по времени, волны страницы в нём укладываются,
// игра и сохранение, опыт, «Неделя игр». node --test tests/game-cukes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { WAVE, POINTS, PER_SPAWN, MAX_MS, LONG_MS, countOf, spawnsBy, bossesBy, maxScore, makeCukesRoutes } from '../functions/_lib/game-cukes.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
function pageRules() { const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(src('games/cukes/rules.js'), ctx); return ctx.window.CasualCukesRules; }

test('волны у страницы (rules.js) и у сервера — одни', () => {
  const P = pageRules();
  assert.deepEqual(plain(P.WAVE), plain(WAVE));
  assert.deepEqual(plain(P.POINTS), plain(POINTS));
  assert.equal(P.PER_SPAWN, PER_SPAWN);
  for (let n = 1; n <= 30; n++) assert.equal(P.countOf(n), countOf(n));
  for (const t of [0, 1, 19.9, 20, 55, 300]) { assert.equal(P.spawnsBy(t), spawnsBy(t)); assert.equal(P.bossesBy(t), bossesBy(t)); }
});

test('потолок: больше, чем выходит огурцов, не набрать; самая дорогая стая — не больше PER_SPAWN', () => {
  assert.equal(maxScore(0), PER_SPAWN * spawnsBy(0.25) + POINTS.boss * bossesBy(0.25));
  let prev = 0;
  for (let ms = 0; ms < 600e3; ms += 1300) { const m = maxScore(ms); assert.ok(m >= prev); prev = m; }
  assert.equal(maxScore(MAX_MS * 3), maxScore(MAX_MS));
  // самая дорогая стая: делящийся (2) и два малыша (по 1) — не больше PER_SPAWN; любой другой — тоже
  assert.ok(POINTS.split + 2 * POINTS.mini <= PER_SPAWN);
  for (const k of ['cuke', 'pickle', 'zig', 'zuc', 'drone']) assert.ok(POINTS[k] <= PER_SPAWN, k);
  // страница выпускает стаи по своему расписанию — не больше, чем считает сервер
  const P = pageRules();
  let n = 0;
  for (let w = 1; w <= 20; w++) for (const t of P.spawnTimes(w)) { n++; assert.ok(n <= spawnsBy(t + 1e-6), `волна ${w}, ${t} с`); }
  assert.ok(bossesBy(WAVE.sec * WAVE.bossEvery) >= 1, 'босс — в начале каждой bossEvery-й волны');
});

test('у каждого огурца страницы есть очки, и стая не дороже, чем считает сервер', () => {
  const P = pageRules();
  // огурец без строки в POINTS дал бы NaN в счёте, а дороже PER_SPAWN — честный счёт выше потолка
  for (const [k, d] of Object.entries(P.FOES)) {
    assert.ok(Number.isInteger(POINTS[k]) && POINTS[k] > 0, 'очки: ' + k);
    assert.ok(d.hp > 0 && d.vy > 0 && d.r > 0, 'огурец: ' + k);
    if (d.from) assert.ok(POINTS[k] <= PER_SPAWN && d.w > 0, 'по расписанию: ' + k);
  }
  assert.ok(P.FOES.cuke.from === 1, 'в первой волне есть кому выходить');
  // гигант выходит только по расписанию боссов (у него нет from), малыш — только из двойного
  assert.ok(!P.FOES.boss.from && !P.FOES.mini.from);
  // честная игра в потолок не упирается: всё, что вышло к секунде t (стаи страницы и гиганты), — не больше maxScore
  let sum = 0, n = 0;
  for (let w = 1; w <= 30; w++) {
    if (w % WAVE.bossEvery === 0) sum += POINTS.boss;
    for (const t of P.spawnTimes(w)) { sum += PER_SPAWN; n++; assert.ok(sum <= maxScore(Math.round(t * 1000)), `волна ${w}, стая ${n}`); }
  }
});

test('опыт и «Неделя игр»', () => {
  for (const k of ['cukes_play', 'cukes_long']) {
    assert.ok(RULES[k] && RULES[k].xp > 0 && RULES[k].day === 1, k);
    assert.ok(src('levels-ui.js').includes(`['${k}', `), k);
    assert.ok(src('functions/_lib/levels-api.js').includes(`${k}: `), k);
  }
  assert.ok(WEEK_GAMES.find((x) => x.id === 'cukes' && x.table === 'cukes_days'));
  assert.ok(src('games/index.html').includes('href="/games/cukes/"'));
});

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
const NOW = Date.UTC(2026, 11, 2, 10, 0);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };

test('игра: счёт один раз на игру, не выше потолка, рекорд дня, опыт, друзья', async () => {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const R = makeCukesRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  const game = async (uid, t0, wait, body) => {
    const s = await at(t0, () => R['POST /games/cukes/start']({ env, me: { id: uid } }));
    return { s, r: await at(t0 + wait, () => R['POST /games/cukes/score']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } })) };
  };
  const a = await game('u1', NOW, 70e3, { score: 80, ms: 60e3 });
  assert.deepEqual([a.r.saved, a.r.today.best, a.r.all.best], [true, 80, 80]);
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }]);
  assert.equal((await at(NOW + 71e3, () => R['POST /games/cukes/score']({ env, request: { body: { run: a.s.run, score: 80, ms: 60e3 } }, me: { id: 'u1' } }))).status, 409);
  assert.equal((await game('u1', NOW, 70e3, { score: maxScore(60e3) + 1, ms: 60e3 })).r.status, 400, 'выше потолка');
  assert.equal((await game('u1', NOW, 30e3, { score: 10, ms: 60e3 })).r.status, 400, 'дольше, чем прошло');
  const long = await game('u1', NOW + 100e3, LONG_MS + 20e3, { score: 300, ms: LONG_MS + 1000 });
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }, { kind: 'cukes_long', ref: '2026-12-02' }]);
  assert.equal(long.r.today.best, 300);
  await game('f1', NOW, 70e3, { score: 90, ms: 60e3 });
  const top = await at(NOW + 999e3, () => R['GET /games/cukes/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.score]), [['u1', 300], ['f1', 90]]);
});
