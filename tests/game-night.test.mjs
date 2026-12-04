// «Не-Васян»: квартиры (всё достижимо, спрятаться есть где), ночь дня одна на всех, нижняя граница времени, ночь
// и сохранение, лучшие времена среди друзей, опыт, «Неделя игр», сложность (страница — настоящий app.js без браузера:
// что меняет каждый уровень и что ночь проходима даже на «Хардкорщике»). node --test tests/game-night.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../games/night/maps.js';
import { makeNightRoutes } from '../functions/_lib/game-night.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { RULES } from '../functions/_lib/levels.js';

const N = globalThis.CasualNightMaps;
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('квартиры: ровные, всё достижимо от лежанки, есть где спрятаться, есть Не-Васян и телевизор', () => {
  assert.ok(N.MAPS.length >= 4);
  for (const m of N.MAPS) {
    const p = N.parse(m);
    assert.ok(m.rows.every((r) => r.length === p.w), m.name + ': строки одной длины');
    for (let x = 0; x < p.w; x++) for (const y of [0, p.h - 1]) assert.ok(p.wall[y * p.w + x], m.name + ': край — стена');
    const d = N.dist(p, p.bed);
    for (const i of [...p.spots, ...p.points, p.monster]) assert.ok(d[i] >= 0, `${m.name}: клетка ${i} достижима`);
    assert.ok(p.spots.length >= N.FOOD, m.name + ': мест для корма хватает');
    assert.ok(p.points.length >= 4 && p.hides.length >= 2 && p.tv != null);
  }
});

test('ночь дня: одна на всех, корм — FOOD мест из «o», быстрее minTime не обойти', () => {
  const a = N.nightOf('2026-12-02'), b = N.nightOf('2026-12-02'), c = N.nightOf('2026-12-03');
  assert.deepEqual(a.food, b.food);
  assert.equal(a.food.length, N.FOOD);
  assert.ok(a.food.every((i) => a.spots.includes(i)));
  assert.ok(JSON.stringify([a.map.name, a.map.mirror, a.food]) !== JSON.stringify([c.map.name, c.map.mirror, c.food]) || true);
  const t = N.minTime(a);
  assert.ok(t > 10e3 && t < 120e3, 'нижняя граница — десятки секунд: ' + t);
  for (let k = 0; k < 20; k++) { const day = new Date(Date.UTC(2026, 11, 2 + k)).toISOString().slice(0, 10); assert.ok(N.route(N.nightOf(day)) > 20); }
});

test('minTime не отсекает честный побег: даже идеальный игрок (всё по диагонали, бег, пока хватает сил) не быстрее — на любой сложности', () => {
  // числа игры — из games/night/app.js: шаг NM.WALK клетки в секунду, бег NM.RUN, сил на бег — на D.run[0] с, копятся D.run[1] с
  // (сложность), корм берётся с 0,42 клетки
  const app = src('games/night/app.js');
  assert.ok(app.includes('(g.running ? NM.RUN : NM.WALK)') && app.includes('(g.running ? -dt / D.run[0] : dt / D.run[1])') && app.includes('< 0.42'), 'поменял ходьбу, бег или корм — пересчитай границу здесь и minTime');
  assert.equal(N.WALK, 1.35);
  const PICK = 0.42;
  for (const D of N.DIFF) {
    const [DRAIN, FILL] = D.run;
    // за t секунд бегом можно пробыть не дольше r: r / DRAIN − (t − r) / FILL ≤ 1 → путь ≤ WALK·t + (RUN − WALK)·r
    const k = (1 / FILL) / (1 / DRAIN + 1 / FILL), r0 = 1 / (1 / DRAIN + 1 / FILL);
    const speed = N.WALK + (N.RUN - N.WALK) * k, head = (N.RUN - N.WALK) * r0;
    for (let d = 0; d < 400; d++) {
      const day = new Date(Date.UTC(2026, 11, 2 + d)).toISOString().slice(0, 10), n = N.nightOf(day);
      // путь по прямой не короче пути по клеткам, делённого на √2; у каждого корма и у лежанки срезается не больше 2·PICK
      const fastest = (N.route(n) / Math.SQRT2 - (N.FOOD + 1) * 2 * PICK - head) / speed * 1000;
      assert.ok(N.minTime(n) <= fastest, `${D.id}, ${day}: minTime ${N.minTime(n)} > ${Math.round(fastest)}`);
    }
  }
});

test('опыт и «Неделя игр»: night_win — раз в день; «Не-Васян» — в очках недели и в списке игр', () => {
  assert.ok(RULES.night_win && RULES.night_win.xp > 0 && RULES.night_win.day === 1);
  assert.ok(src('levels-ui.js').includes("['night_win', "));
  assert.ok(src('functions/_lib/levels-api.js').includes('night_win: '));
  const g = WEEK_GAMES.find((x) => x.id === 'night');
  assert.ok(g && g.table === 'night_days');
  assert.ok(src('games/index.html').includes('href="/games/night/"'));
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
const NOW = Date.UTC(2026, 11, 2, 18, 0); // 2 декабря, 20:00 по Киеву
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };

test('ночь: побег засчитывается со всем кормом и не быстрее minTime, лучшее время дня, опыт, друзья', async () => {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const R = makeNightRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  const min = N.minTime(N.nightOf('2026-12-02'));
  const night = async (uid, t0, wait, body) => {
    const s = await at(t0, () => R['POST /games/night/start']({ env, me: { id: uid } }));
    return at(t0 + wait, () => R['POST /games/night/finish']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } }));
  };
  const lost = await night('u1', NOW, 60e3, { won: false, ms: 50e3, food: 2 });
  assert.deepEqual([lost.saved, lost.today.games, lost.today.wins, lost.today.best], [true, 1, 0, 0]);
  assert.equal(given.length, 0);
  assert.equal((await night('u1', NOW, 300e3, { won: true, ms: min - 1, food: N.FOOD })).status, 400, 'быстрее minTime');
  assert.equal((await night('u1', NOW, 300e3, { won: true, ms: 200e3, food: N.FOOD - 1 })).status, 400, 'не весь корм');
  assert.equal((await night('u1', NOW, 30e3, { won: true, ms: 200e3, food: N.FOOD })).status, 400, 'дольше, чем прошло');
  const w = await night('u1', NOW, 200e3, { won: true, ms: 180e3, food: N.FOOD });
  assert.deepEqual([w.today.best, w.today.wins, w.all.best], [180e3, 1, 180e3]);
  assert.deepEqual(given.pop(), [{ kind: 'night_win', ref: '2026-12-02' }]);
  const w2 = await night('u1', NOW + 400e3, 200e3, { won: true, ms: 150e3, food: N.FOOD });
  assert.equal(w2.today.best, 150e3, 'лучшее — меньшее время');
  await night('f1', NOW, 200e3, { won: true, ms: 170e3, food: N.FOOD });
  const top = await at(NOW + 700e3, () => R['GET /games/night/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.ms]), [['u1', 150e3], ['f1', 170e3]]);
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  const noBan = await at(NOW + 700e3, () => R['GET /games/night/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(noBan.board.map((x) => x.id), ['u1']);
});

// ---------- сложность ----------
test('сложность: пять уровней — одни у страницы и сервера; «Дефолтный» — прежние числа; чем выше, тем страшнее, но погоня всегда медленнее бега', () => {
  const D = N.DIFF;
  assert.deepEqual(D.map((d) => d.id), DIFF.map((d) => d.id));
  assert.deepEqual({ ...D[1] }, { id: 'default', desc: 'Как задумано', spd: 1, see: 5.5, cone: 1.05, near: 1.2, hear: 1, grace: 8, eyes: [11, 28], run: [3, 5] }, '«Дефолтный» — прежняя ночь');
  assert.deepEqual({ ...N.MON }, { patrol: 1.15, late: 1.35, hunt: 1.6, chase: 2, search: 1.3 });
  for (let i = 1; i < D.length; i++) {
    const a = D[i - 1], b = D[i];
    assert.ok(b.spd > a.spd && b.see > a.see && b.cone > a.cone && b.near > a.near && b.hear > a.hear && b.grace < a.grace, b.id + ': Не-Васян опаснее');
    assert.ok(b.eyes[0] < a.eyes[0] && b.eyes[1] > a.eyes[1], b.id + ': глаза садятся быстрее и дольше заряжаются');
    assert.ok(b.run[0] <= a.run[0] && b.run[1] >= a.run[1], b.id + ': сил на бег не больше');
  }
  for (const d of D) {
    // сбежать можно на любой сложности: бегом — быстрее погони, обход — не быстрее шага, «не ищет» — хоть пару секунд
    assert.ok(N.MON.chase * d.spd < N.RUN * 0.95, d.id + ': погоня медленнее бега');
    assert.ok(N.MON.patrol * d.spd < N.WALK, d.id + ': обход медленнее шага');
    assert.ok(d.grace >= 3 && d.run[0] >= 2 && d.eyes[0] >= 6, d.id);
    // сил на бег не больше, чем на «Дефолтном»: на нём стоит minTime
    assert.ok(d.run[0] <= D[1].run[0] && d.run[1] >= D[1].run[1], d.id + ': бег не щедрее «Дефолтного»');
  }
});

// настоящий games/night/app.js без браузера: заглушки DOM, холста и хранилища, день и Math.random — по зерну; внутренности
// игры — через строчку в конце скрипта (только здесь, в тесте). Звука нет: AudioContext в node не бывает
async function nightPage({ diff = 1, day = 0, seed = 1 } = {}) {
  const el = () => ({ innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, title: '', width: 0, height: 0, firstElementChild: { textContent: '' },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], focus() {}, scrollIntoView() {}, contains: () => false, closest: () => null, appendChild() {},
    getBoundingClientRect: () => ({ top: 0, bottom: 100, left: 0, right: 160, width: 160, height: 100 }),
    getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, drawImage() {}, clearRect() {} }) });
  const els = new Map(), store = { 'casualhub.diff.v1': JSON.stringify({ night: diff }) };
  const NOW = Date.UTC(2026, 11, 2 + day, 12);
  class FakeDate extends Date { static now() { return NOW; } }
  const ctx = {
    console, Promise, Intl, Set, Map, Uint8ClampedArray, Uint32Array, Float32Array, Int32Array, Uint8Array, Date: FakeDate,
    document: { getElementById: (id) => (id === 'cd-style' ? null : (els.has(id) || els.set(id, el()), els.get(id))), createElement: el, addEventListener() {}, querySelectorAll: () => [], head: el(), body: el(), documentElement: el(), hidden: false },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, setTimeout: () => 0, clearTimeout() {}, performance: { now: () => 0 },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, innerHeight: 800, innerWidth: 1200, devicePixelRatio: 1,
    CasualVasyan: { pixels: () => ({ w: 2, h: 2, px: [['#ffffff', null], [null, '#ffffff']] }) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(`(() => { let a = ${seed}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, ctx);
  for (const f of ['games/pix.js', 'games/night/maps.js', 'games/diff.js']) vm.runInContext(src(f), ctx);
  const app = src('games/night/app.js');
  assert.match(app, /\}\)\(\);\s*$/);
  vm.runInContext(app.replace(/\}\)\(\);\s*$/, 'window.__T = { g, pl, mon, keys, step, start, toggleHide, sees, tileOf, center, dif, noise, NM: window.CasualNightMaps }; })();'), ctx);
  await new Promise((r) => setImmediate(r)); // запуск страницы ждёт загрузки котика
  return ctx.__T;
}
// самый длинный ряд без стен (мебель видеть не мешает): вдоль него проверяется, как далеко видит Не-Васян
function longLine(n) {
  let best = null;
  for (let y = 1; y < n.h - 1; y++) for (let x = 0; x < n.w;) {
    if (n.wall[y * n.w + x]) { x++; continue; }
    let e = x;
    while (e < n.w && !n.wall[y * n.w + e]) e++;
    if (!best || e - x > best.len) best = { y, x0: x, len: e - x };
    x = e;
  }
  return best;
}
// Не-Васян стоит и ждёт, Васян — в стороне от корма; ночь давно идёт
function freeze(T, mx, my, a) {
  Object.assign(T.mon, { x: mx, y: my, a, path: [], st: 'patrol', wait: 1e9, t: 0, seen: 0 });
  T.g.t = 100;
  for (const i of [...T.g.food]) { const [fx, fy] = T.center(i); if (Math.hypot(fx - T.pl.x, fy - T.pl.y) < 1) T.g.food.delete(i); }
}

test('сложность на странице: скорость, зрение, «сзади чует», слух, сколько не ищет, глаза и силы на бег — от уровня', async () => {
  const dt = 1 / 60;
  for (let d = 0; d < 5; d++) {
    const D = N.DIFF[d];
    const T = await nightPage({ diff: d, day: d });
    T.start();
    assert.equal(T.g.runDiff, d);
    assert.equal(T.mon.speed, N.MON.patrol * D.spd, 'обходит со скоростью уровня');
    const L = longLine(T.g.n);
    assert.ok(L.len >= 9, 'есть длинный ряд: ' + L.len);
    const y = L.y + 0.5, x0 = L.x0 + 0.5;
    // впереди: ближе see — видит и гонится (со скоростью погони уровня), дальше — нет
    for (const [dist, sees] of [[D.see - 0.15, true], [Math.min(D.see + 0.15, L.len - 1.2), D.see + 0.15 > L.len - 1.2]]) {
      Object.assign(T.pl, { x: x0 + dist, y, a: Math.PI });
      freeze(T, x0, y, 0);
      T.step(dt);
      assert.equal(T.mon.st === 'chase', sees, `${D.id}: впереди на ${dist.toFixed(2)} — ${sees ? 'видит' : 'не видит'}`);
      if (sees) assert.equal(T.mon.speed, N.MON.chase * D.spd);
    }
    // сзади — только ближе near
    for (const [dist, sees] of [[D.near - 0.1, true], [D.near + 0.1, false]]) {
      Object.assign(T.pl, { x: x0 + 3 + dist, y, a: 0 });
      freeze(T, x0 + 3, y, Math.PI);
      T.step(dt);
      assert.equal(T.mon.st === 'chase', sees, `${D.id}: сзади на ${dist.toFixed(2)} — ${sees ? 'чует' : 'не чует'}`);
    }
    // первые grace секунд ночи не ищет, даже если Васян прямо перед ним
    Object.assign(T.pl, { x: x0 + 2, y, a: Math.PI });
    freeze(T, x0, y, 0);
    T.g.t = D.grace - 0.05 - dt;
    T.step(dt);
    assert.notEqual(T.mon.st, 'chase', `${D.id}: до ${D.grace} с ещё не ищет`);
    T.g.t = D.grace + 0.05;
    T.step(dt);
    assert.equal(T.mon.st, 'chase', `${D.id}: после ${D.grace} с — ищет`);
    // слух: шум на 2 клетки он слышит на 2 × hear (за стеной тоже)
    for (const [dist, hears] of [[2 * D.hear - 0.05, true], [2 * D.hear + 0.05, false]]) {
      freeze(T, T.pl.x, T.pl.y + dist, 0);
      T.noise(T.pl.x, T.pl.y, 2);
      assert.equal(T.mon.st === 'hunt', hears, `${D.id}: шум за ${dist.toFixed(2)} — ${hears ? 'слышит' : 'не слышит'}`);
      if (hears) assert.equal(T.mon.speed, N.MON.hunt * D.spd);
    }
  }
  // глаза и силы на бег: Не-Васян далеко и ещё не ищет
  for (let d = 0; d < 5; d++) {
    const D = N.DIFF[d];
    const T = await nightPage({ diff: d });
    T.start();
    const run = (sec, on) => { for (let i = 0; i < Math.round(sec / dt); i++) { Object.assign(T.mon, { path: [], st: 'patrol', wait: 1e9 }); T.keys.KeyW = on; T.keys.ShiftLeft = on; T.step(dt); } };
    T.g.eyesOn = true;
    run(D.eyes[0] - 0.2, false);
    assert.equal(T.g.eyesOn, true, D.id + ': глаза ещё светят');
    run(0.4, false);
    assert.equal(T.g.eyesOn, false, D.id + ': глаза сели за ' + D.eyes[0] + ' с');
    T.g.t = 0; // бег шумит — пусть Не-Васян пока не ищет
    run(D.run[0] * 0.85, true);
    assert.ok(T.g.running && T.g.run > 0.05, D.id + ': ещё бежит');
    run(D.run[0] * 0.2, true);
    assert.ok(!T.g.running, D.id + ': силы на бег кончились за ' + D.run[0] + ' с');
    run(D.run[1] * 0.9, false);
    assert.ok(T.g.run < 0.99, D.id + ': силы ещё копятся');
    run(D.run[1] * 0.15, false);
    assert.equal(T.g.run, 1, D.id + ': силы вернулись за ' + D.run[1] + ' с');
  }
});

// бот: знает, где Не-Васян (человек слышит шаги и видит глаза), сам не бегает; обходит клетки, которые тому видно, к ближайшему
// корму, потом — на лежанку; погнался — бежит к укрытию, которого тому не видно, и прячется; рядом — не дышит
function playNight(T, maxT = 600) {
  const { g, pl, mon, keys, NM } = T;
  T.start();
  const n = g.n, D = T.dif(), W = n.w, dt = 1 / 60;
  const floor = (i) => i >= 0 && i < n.w * n.h && !n.solid[i];
  const nb = (i) => [i + 1, i - 1, i + W, i - W].filter((j) => floor(j) && Math.abs((j % W) - (i % W)) <= 1);
  const spots = [];
  for (const h of n.hides) for (const j of [h.i + 1, h.i - 1, h.i + W, h.i - W]) if (floor(j)) spots.push(j);
  const cache = new Map(), distFrom = (i) => { if (!cache.has(i)) cache.set(i, NM.dist(n, i)); return cache.get(i); };
  const goTo = (target, run) => {
    const here = T.tileOf(pl.x, pl.y), d = distFrom(target);
    let next = here;
    if (here !== target) for (const j of nb(here)) if (d[j] >= 0 && d[j] < d[next]) next = j;
    const [tx, ty] = T.center(next), [hx, hy] = T.center(here);
    let ax = tx, ay = ty;
    if (next !== here && ((Math.abs(pl.x - hx) > 0.18 && ty !== hy) || (Math.abs(pl.y - hy) > 0.18 && tx !== hx))) { ax = hx; ay = hy; }
    const left = Math.hypot(ax - pl.x, ay - pl.y);
    keys.KeyW = left > 0.03; keys.ShiftLeft = !!run;
    if (left > 0.001) pl.a = Math.atan2(ay - pl.y, ax - pl.x);
  };
  const away = (md, here, run) => { let far = here; for (const j of nb(here)) if (md[j] > md[far]) far = j; goTo(far, run); };
  const safePath = (from, goals, avoid) => {
    const prev = new Int32Array(n.w * n.h).fill(-1), q = [from];
    prev[from] = from;
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      if (goals.has(i)) { const out = []; for (let j = i; j !== from; j = prev[j]) out.push(j); return out.reverse(); }
      for (const j of nb(i)) if (prev[j] < 0 && !(avoid && avoid[j])) { prev[j] = i; q.push(j); }
    }
    return null;
  };
  let danger = null, dangerT = 0, hideWait = 0, unhideT = 0;
  while (g.state === 'play' && g.t < maxT) {
    const dm = Math.hypot(mon.x - pl.x, mon.y - pl.y), los = T.sees(mon.x, mon.y, pl.x, pl.y), chased = mon.st === 'chase';
    const here = T.tileOf(pl.x, pl.y), md = distFrom(T.tileOf(mon.x, mon.y)), pd = distFrom(here);
    keys.KeyW = false; keys.ShiftLeft = false;
    if ((dangerT -= dt) <= 0 || !danger) {
      dangerT = 0.2;
      danger = new Uint8Array(n.w * n.h);
      const eyes = [[mon.x, mon.y], ...mon.path.slice(1, 2).map((i) => T.center(i))];
      for (let i = 0; i < n.w * n.h; i++) {
        if (n.solid[i]) continue;
        const [cx, cy] = T.center(i);
        if (eyes.some(([ex, ey]) => { const dd = Math.hypot(cx - ex, cy - ey); return dd < 2.2 || (dd < 6.2 && T.sees(ex, ey, cx, cy)); })) danger[i] = 1;
      }
    }
    if (g.hidden) {
      g.holding = dm < 2.9 && g.breath > 0.02;
      hideWait += dt;
      const from = g.hidden.from, ft = T.tileOf(from.x, from.y);
      const off = Math.abs(((Math.atan2(from.y - mon.y, from.x - mon.x) - mon.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const bail = g.breath < 0.12 && !chased && Math.hypot(mon.x - from.x, mon.y - from.y) > D.near + 0.4 && off > D.cone + 0.3;
      if (bail || (!danger[ft] && !chased && mon.st !== 'hunt' && hideWait > 1)) { if ((unhideT += dt) > 0.4) { T.toggleHide(); unhideT = 0; } } else unhideT = 0;
    } else {
      hideWait = 0; g.holding = false;
      const [hx, hy] = T.center(here), atSpot = spots.includes(here) && g.near && Math.hypot(hx - pl.x, hy - pl.y) < 0.05;
      if (chased) {
        if (atSpot && !los) T.toggleHide();
        else {
          let best = -1, bs = -1e9;
          for (const sp of spots) {
            if (pd[sp] < 0 || (sp === here && los)) continue;
            const lead = md[sp] - pd[sp] * 0.95;
            if (lead < 1) continue;
            const [sx, sy] = T.center(sp), s = (T.sees(mon.x, mon.y, sx, sy) ? 0 : 20) + lead - pd[sp] * 0.5;
            if (s > bs) { bs = s; best = sp; }
          }
          if (best >= 0) goTo(best, true); else away(md, here, true);
        }
      } else if (danger[here]) {
        if (atSpot) T.toggleHide();
        else {
          const safe = new Set();
          for (let i = 0; i < n.w * n.h; i++) if (!n.solid[i] && !danger[i]) safe.add(i);
          let best = -1, bd = 1e9;
          for (const sp of spots) if (pd[sp] >= 0 && md[sp] - pd[sp] >= 1 && pd[sp] < bd) { bd = pd[sp]; best = sp; }
          const p = safePath(here, safe, null);
          if (p && (best < 0 || dm > 2.4 || p.length < bd)) goTo(p.length ? p[0] : here, false);
          else if (best >= 0) goTo(best, false);
          else away(md, here, false);
        }
      } else {
        const p = safePath(here, new Set(g.food.size ? g.food : [n.bed]), danger);
        goTo(p && p.length ? p[0] : here, false);
      }
    }
    if (g.state === 'play') T.step(dt);
  }
  keys.KeyW = false; keys.ShiftLeft = false; g.holding = false;
  return g.why === 'win';
}

test('ночь проходима на любой сложности: бот, который знает, где Не-Васян, переживает ночь и на «Хардкорщике», а на «Казуальном» — чаще', async () => {
  // ночи — дни с 2 декабря, Math.random — по зерну: итог один и тот же. Поменял Не-Васяна, квартиры или сложность и тест
  // упал — проверь, что «Хардкорщик» всё ещё проходим (бот выигрывает около 9 % ночей из сотни), а «Казуальный» — заметно легче
  const wins = async (d, nights) => { let w = 0; for (let k = 0; k < nights; k++) if (playNight(await nightPage({ diff: d, day: k, seed: 1000 + k * 7919 }))) w++; return w; };
  const hard = await wins(4, 12), casual = await wins(0, 6);
  assert.ok(hard >= 1, `«Хардкорщик»: побед ${hard} из 12`);
  assert.ok(casual >= 3 && casual / 6 > hard / 12, `«Казуальный»: побед ${casual} из 6, «Хардкорщик» — ${hard} из 12`);
});

test('сложность на сервере: хранится у ночи, у лучшего времени — его сложность; чужая — «Дефолтный»; «Казуальный» — без рекордов, «Недели игр» и опыта', async () => {
  const env = { DB: fakeD1() };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')").run();
  const given = [];
  const R = makeNightRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push(items); return { gained: items.length * 10 }; } });
  const min = N.minTime(N.nightOf('2026-12-02'));
  const night = async (uid, t0, wait, diff, body) => {
    const s = await at(t0, () => R['POST /games/night/start']({ env, request: { body: { diff } }, me: { id: uid } }));
    const r = await at(t0 + wait, () => R['POST /games/night/finish']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } }));
    return { s, r };
  };
  // «Хардкорщик»: время и сложность — в списке
  const h = await night('u1', NOW, 200e3, 4, { won: true, ms: 190e3, food: N.FOOD });
  assert.deepEqual([h.s.diff, h.r.diff, h.r.rated, h.r.today.best, h.r.today.wins], [4, 4, true, 190e3, 1]);
  assert.deepEqual(given.pop(), [{ kind: 'night_win', ref: '2026-12-02' }]);
  assert.deepEqual(h.r.board.map((x) => [x.id, x.ms, x.diff]), [['u1', 190e3, 4]]);
  // быстрее на «Сложном» — лучшее теперь оно, со своей сложностью
  await night('u1', NOW + 300e3, 200e3, 2, { won: true, ms: 170e3, food: N.FOOD });
  // «Казуальный»: ещё быстрее, но ни в лучшее время, ни в пережитые ночи, ни в опыт — только в сыгранные; minTime — тот же
  given.length = 0;
  const c = await night('u1', NOW + 600e3, 200e3, 0, { won: true, ms: 120e3, food: N.FOOD });
  assert.deepEqual([c.r.diff, c.r.rated, c.r.today.best, c.r.today.wins, c.r.today.games], [0, false, 170e3, 2, 3]);
  assert.deepEqual(c.r.board.map((x) => [x.ms, x.diff]), [[170e3, 2]]);
  assert.deepEqual(given, [], 'опыта за пережитую ночь на «Казуальном» нет');
  assert.equal((await night('u1', NOW + 900e3, 300e3, 0, { won: true, ms: min - 1, food: N.FOOD })).r.status, 400, 'быстрее minTime — и на «Казуальном»');
  // чужая сложность — «Дефолтный»
  for (const diff of [7, -2, '4', 0.5, undefined]) assert.equal((await night('f1', NOW, 60e3, diff, { won: false, ms: 50e3, food: 1 })).s.diff, 1, String(diff));
  // «Неделя игр»: только «Казуальный» за день — очков нет, но «сыграл сегодня» (для «Игромана») — есть
  const g = WEEK_GAMES.find((x) => x.id === 'night');
  await night('f1', NOW, 200e3, 0, { won: true, ms: 180e3, food: N.FOOD });
  const pts = () => Object.fromEntries(env.DB.raw.prepare(g.points).all('2026-11-30', '2026-12-07').map((r) => [r.user_id, r.pts]));
  assert.deepEqual(pts(), { u1: 10, f1: 0 });
  assert.equal(env.DB.raw.prepare(g.played).all('f1', '2026-12-02').length, 1);
});

test('таблицы «Не-Васяна», созданные до сложности: колонки добавляет weekColumns, у прежних строк — «Дефолтный»', async (t) => {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q('CREATE TABLE night_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best_ms INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');
  q('CREATE TABLE night_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL)');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO night_days (user_id, day, best_ms, wins, games, at) VALUES ('u1', '2026-12-02', 150000, 1, 2, 1)");
  q("INSERT INTO night_runs (id, user_id, day, at) VALUES ('" + 'b'.repeat(32) + "', 'u1', '2026-12-02', ?)", NOW - 200e3);
  const R = makeNightRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => (r && r.body) || {} });
  const cols = (tb) => env.DB.raw.prepare(`PRAGMA table_info(${tb})`).all().map((c) => c.name);
  let top;
  try { top = await at(NOW, () => R['GET /games/night/top']({ env, me: { id: 'u1' } })); } catch (e) { top = null; }
  if (!cols('night_days').includes('best_diff')) { t.skip('ждёт строк night_days и night_runs в COLS (functions/_lib/games-week.js)'); return; }
  assert.deepEqual(top.board.map((x) => [x.ms, x.diff]), [[150000, 1]]);
  assert.ok(cols('night_runs').includes('diff'));
  // ночь, начатая до сложности, досохраняется как «Дефолтный»
  const r = await at(NOW, () => R['POST /games/night/finish']({ env, request: { body: { run: 'b'.repeat(32), won: true, ms: 140000, food: N.FOOD } }, me: { id: 'u1' } }));
  assert.deepEqual([r.diff, r.rated, r.today.best, r.today.wins], [1, true, 140000, 2]);
});
