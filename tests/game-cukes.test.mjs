// «Огуречная оборона»: волны у страницы и сервера одни на каждой сложности, потолок очков по времени и сложности, волны
// страницы в нём укладываются, игра и сохранение, сложность (множитель, «Казуальный» — без «трёх минут» и «Недели игр»),
// опыт, «Неделя игр». node --test tests/game-cukes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { WAVE, POINTS, PER_SPAWN, COUNT, MAX_MS, LONG_MS, PLAY_MIN, countOf, spawnsBy, bossesBy, maxScore, makeCukesRoutes } from '../functions/_lib/game-cukes.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
function pageRules() { const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(src('games/cukes/rules.js'), ctx); return ctx.window.CasualCukesRules; }
const LEVELS = DIFF.map((_, d) => d);

test('волны у страницы (rules.js) и у сервера — одни, на каждой сложности', () => {
  const P = pageRules();
  assert.deepEqual(plain(P.WAVE), plain(WAVE));
  assert.deepEqual(plain(P.POINTS), plain(POINTS));
  assert.equal(P.PER_SPAWN, PER_SPAWN);
  // сложности — те же пять, что у всех игр (game-diff.js), число огурцов в волне — копия у сервера
  assert.deepEqual(plain(P.DIFF.map((x) => x.id)), DIFF.map((x) => x.id));
  assert.deepEqual(plain(P.DIFF.map((x) => x.count)), COUNT);
  for (const d of [...LEVELS, undefined]) {
    for (let n = 1; n <= 30; n++) assert.equal(P.countOf(n, d), countOf(n, d), `d ${d}, волна ${n}`);
    for (const t of [0, 1, 19.9, 20, 55, 300]) { assert.equal(P.spawnsBy(t, d), spawnsBy(t, d)); assert.equal(P.bossesBy(t), bossesBy(t)); }
  }
});

test('сложность: «Дефолтный» — прежняя игра, дальше — всё труднее', () => {
  const P = pageRules();
  assert.deepEqual(plain(P.DIFF[1]), { id: 'default', desc: 'Как задумано', spd: 1, count: 1, boss: 1, lives: 5, power: 1 }, '«Дефолтный» — прежние числа');
  assert.equal(P.LIVES, P.DIFF[1].lives);
  for (let n = 1; n <= 20; n++) assert.equal(countOf(n), WAVE.n0 + WAVE.nK * (n - 1), 'огурцов в волне — как раньше');
  assert.deepEqual([1, 2, 3, 4].map((k) => P.bossHp(k, 1)), [30, 45, 60, 75], 'гигант — как раньше');
  for (let d = 1; d < P.DIFF.length; d++) {
    const a = P.DIFF[d - 1], b = P.DIFF[d];
    assert.ok(b.spd > a.spd && b.count > a.count && b.boss > a.boss && b.lives <= a.lives && b.power < a.power, 'сложнее по порядку: ' + b.id);
    assert.ok(b.desc && typeof b.desc === 'string', 'подпись: ' + b.id);
    for (let n = 1; n <= 20; n++) assert.ok(countOf(n, d) >= countOf(n, d - 1), `огурцов не меньше: d ${d}, волна ${n}`);
    assert.ok(P.bossHp(1, d) > P.bossHp(1, d - 1));
  }
  assert.deepEqual(plain(P.DIFF.map((x) => x.lives)), [7, 5, 5, 4, 3]);
  for (const d of LEVELS) for (let k = 1; k <= 6; k++) assert.ok(Number.isInteger(P.bossHp(k, d)), 'здоровье гиганта — целое');
  // без сложности (старая вкладка, чужое число) — «Дефолтный»
  assert.equal(countOf(7, 'x'), countOf(7));
  assert.equal(P.countOf(7, 9), P.countOf(7));
  assert.deepEqual(plain(P.spawnTimes(3)), plain(P.spawnTimes(3, 1)));
});

test('потолок: больше, чем выходит огурцов, не набрать ни на одной сложности; самая дорогая стая — не больше PER_SPAWN', () => {
  assert.equal(maxScore(0), PER_SPAWN * spawnsBy(0.25) + POINTS.boss * bossesBy(0.25));
  assert.equal(maxScore(90e3, 1), maxScore(90e3), 'без сложности — «Дефолтный»');
  for (const d of LEVELS) {
    let prev = 0;
    for (let ms = 0; ms < 600e3; ms += 1300) { const m = maxScore(ms, d); assert.ok(m >= prev); prev = m; }
    assert.equal(maxScore(MAX_MS * 3, d), maxScore(MAX_MS, d));
  }
  // огурцов больше — выше потолок
  for (let d = 1; d < DIFF.length; d++) assert.ok(maxScore(300e3, d) > maxScore(300e3, d - 1), 'потолок растёт со сложностью: ' + d);
  // самая дорогая стая: делящийся (2) и два малыша (по 1) — не больше PER_SPAWN; любой другой — тоже
  assert.ok(POINTS.split + 2 * POINTS.mini <= PER_SPAWN);
  for (const k of ['cuke', 'pickle', 'zig', 'zuc', 'drone']) assert.ok(POINTS[k] <= PER_SPAWN, k);
  // страница выпускает стаи по своему расписанию — не больше, чем считает сервер, на каждой сложности
  const P = pageRules();
  for (const d of LEVELS) {
    let n = 0;
    for (let w = 1; w <= 20; w++) for (const t of P.spawnTimes(w, d)) { n++; assert.ok(n <= spawnsBy(t + 1e-6, d), `d ${d}, волна ${w}, ${t} с`); }
  }
  assert.ok(bossesBy(WAVE.sec * WAVE.bossEvery) >= 1, 'босс — в начале каждой bossEvery-й волны');
});

test('у каждого огурца страницы есть очки, и стая не дороже, чем считает сервер — на каждой сложности', () => {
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
  for (const d of LEVELS) {
    let sum = 0, n = 0;
    for (let w = 1; w <= 30; w++) {
      if (w % WAVE.bossEvery === 0) sum += POINTS.boss;
      for (const t of P.spawnTimes(w, d)) { sum += PER_SPAWN; n++; assert.ok(sum <= maxScore(Math.round(t * 1000), d), `d ${d}, волна ${w}, стая ${n}`); }
    }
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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return { raw: db, prepare: (sql) => stmt(sql), async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const NOW = Date.UTC(2026, 11, 2, 10, 0);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup() {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya'), ('s1', 'Чужой', 'stranger')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const R = makeCukesRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  // одна игра: start в t0 (со сложностью diff, без неё — как старая вкладка), счёт через wait мс
  const game = async (uid, t0, wait, body, diff) => {
    const s = await at(t0, () => R['POST /games/cukes/start']({ env, request: { body: diff === undefined ? {} : { diff } }, me: { id: uid } }));
    return { s, r: await at(t0 + wait, () => R['POST /games/cukes/score']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } })) };
  };
  return { env, R, given, game };
}

test('игра: счёт один раз на игру, не выше потолка, рекорд дня, опыт, друзья', async () => {
  const { env, R, given, game } = setup();
  const a = await game('u1', NOW, 70e3, { score: 80, ms: 60e3 });
  assert.deepEqual([a.s.diff, a.r.saved, a.r.score, a.r.diff, a.r.today.best, a.r.all.best], [1, true, 80, 1, 80, 80]);
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }]);
  assert.equal((await at(NOW + 71e3, () => R['POST /games/cukes/score']({ env, request: { body: { run: a.s.run, score: 80, ms: 60e3 } }, me: { id: 'u1' } }))).status, 409);
  assert.equal((await game('u1', NOW, 70e3, { score: maxScore(60e3) + 1, ms: 60e3 })).r.status, 400, 'выше потолка');
  assert.equal((await game('u1', NOW, 30e3, { score: 10, ms: 60e3 })).r.status, 400, 'дольше, чем прошло');
  const long = await game('u1', NOW + 100e3, LONG_MS + 20e3, { score: 300, ms: LONG_MS + 1000 });
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }, { kind: 'cukes_long', ref: '2026-12-02' }]);
  assert.equal(long.r.today.best, 300);
  await game('f1', NOW, 70e3, { score: 90, ms: 60e3 });
  const top = await at(NOW + 999e3, () => R['GET /games/cukes/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board.map((x) => [x.id, x.score, x.diff])), [['u1', 300, 1], ['f1', 90, 1]]);
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  const noBan = await at(NOW + 999e3, () => R['GET /games/cukes/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(noBan.board.map((x) => x.id), ['u1']);
});

test('сложность на сервере: счёт с множителем, потолок — своей сложности, сложность лучшей игры у друзей; чужая — «Дефолтный»', async () => {
  const { env, R, game } = setup();
  // «Хардкорщик»: очки ×3, в списке друзей — его сложность
  const h = await game('u1', NOW, 70e3, { score: 70, ms: 60e3 }, 4);
  assert.deepEqual([h.s.diff, h.r.diff, h.r.score, h.r.today.best], [4, 4, 210, 210]);
  assert.deepEqual(plain(h.r.board.map((x) => [x.id, x.score, x.diff])), [['u1', 210, 4]]);
  // каждая сложность: ровно её потолок — можно (и умножается), на очко больше — нет
  for (const d of LEVELS) {
    const ok = await game('f1', NOW + d * 200e3, 70e3, { score: maxScore(60e3, d), ms: 60e3 }, d);
    assert.deepEqual([ok.r.saved, ok.r.score], [true, Math.round(maxScore(60e3, d) * DIFF[d].score)], 'потолок, d ' + d);
    const no = await game('f1', NOW + d * 200e3 + 100e3, 70e3, { score: maxScore(60e3, d) + 1, ms: 60e3 }, d);
    assert.equal(no.r.status, 400, 'выше потолка, d ' + d);
  }
  // «Хардкорщик» выпускает больше огурцов: его потолок «Дефолтному» не годится — сложность сервер берёт у забега
  assert.ok(maxScore(60e3, 4) > maxScore(60e3, 1));
  assert.equal((await game('s1', NOW, 70e3, { score: maxScore(60e3, 4), ms: 60e3, diff: 4 }, 1)).r.status, 400);
  // чужая сложность и без неё (старая вкладка) — «Дефолтный»: ×1
  const odd = ['hard', 7, -1, 2.5, '3', null, undefined];
  for (let i = 0; i < odd.length; i++) {
    const x = await game('s1', NOW + 100e3 + i * 100e3, 70e3, { score: 50, ms: 60e3 }, odd[i]);
    assert.deepEqual([x.s.diff, x.r.diff, x.r.score], [1, 1, 50], 'сложность ' + odd[i]);
  }
});

test('«Казуальный» — тренировка: счёт ×0,5 сохраняется и виден, опыт — только за игру, «трёх минут» и «Недели игр» нет', async () => {
  const { env, game, given } = setup();
  // три минуты на «Казуальном»: 300 → 150; опыт — только cukes_play
  const c = await game('u1', NOW, LONG_MS + 20e3, { score: 300, ms: LONG_MS + 1000 }, 0);
  assert.deepEqual([c.r.score, c.r.diff, c.r.today.best, c.r.all.best], [150, 0, 150, 150]);
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }]);
  assert.deepEqual({ ...env.DB.raw.prepare("SELECT best, rated_best, best_diff FROM cukes_days WHERE user_id = 'u1'").get() }, { best: 150, rated_best: 0, best_diff: 0 });
  assert.deepEqual(plain(c.r.board.map((x) => [x.score, x.diff])), [[150, 0]], 'у друзей виден, со своей сложностью');
  // за саму игру — от PLAY_MIN очков на экране (с множителем): на «Казуальном» 39 очков — это 20, а 38 — 19
  assert.equal(PLAY_MIN, 20);
  await game('u1', NOW + 300e3, 70e3, { score: 38, ms: 60e3 }, 0);
  assert.equal(given.length, 0, '19 очков — опыта нет');
  await game('u1', NOW + 400e3, 70e3, { score: 39, ms: 60e3 }, 0);
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }]);
  // то же на «Сложном» — и «три минуты», и в зачёт недели
  const r = await game('u1', NOW + 500e3, LONG_MS + 20e3, { score: 90, ms: LONG_MS + 1000 }, 2);
  assert.deepEqual([r.r.score, r.r.all.best], [135, 150]);
  assert.deepEqual(given.pop(), [{ kind: 'cukes_play', ref: '2026-12-02' }, { kind: 'cukes_long', ref: '2026-12-02' }]);
  assert.deepEqual({ ...env.DB.raw.prepare("SELECT best, rated_best, best_diff FROM cukes_days WHERE user_id = 'u1'").get() }, { best: 150, rated_best: 135, best_diff: 0 });
});

test('таблицы, созданные до сложности: колонки добавляет weekColumns, старый лучший счёт — «Дефолтный» и в зачёт', async () => {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q('CREATE TABLE cukes_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');
  q('CREATE TABLE cukes_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL)');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO cukes_days (user_id, day, best, games, at) VALUES ('u1', '2026-12-02', 230, 3, 1)");
  const R = makeCukesRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {} });
  const top = await at(NOW, () => R['GET /games/cukes/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board.map((x) => [x.score, x.diff])), [[230, 1]]);
  assert.deepEqual({ ...env.DB.raw.prepare('SELECT rated_best, best_diff FROM cukes_days').get() }, { rated_best: 230, best_diff: 1 });
  const s = await at(NOW, () => R['POST /games/cukes/start']({ env, request: { body: { diff: 4 } }, me: { id: 'u1' } }));
  assert.equal(env.DB.raw.prepare('SELECT diff FROM cukes_runs WHERE id = ?').get(s.run).diff, 4);
});

test('«Неделя игр»: лучший счёт недели без «Казуального»', async () => {
  const { env, game } = setup();
  assert.equal((await game('u1', NOW, 130e3, { score: 150, ms: 120e3 }, 1)).r.saved, true);
  assert.equal((await game('f1', NOW, 130e3, { score: 200, ms: 120e3 }, 0)).r.saved, true); // 100 — но на «Казуальном»
  const g = WEEK_GAMES.find((x) => x.id === 'cukes');
  const pts = Object.fromEntries(env.DB.raw.prepare(g.points).all('2026-11-30', '2026-12-07').map((r) => [r.user_id, r.pts]));
  assert.deepEqual(pts, { u1: 15, f1: 0 });
});
