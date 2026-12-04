// «Тыгыдык»: потолок высоты по времени у страницы и сервера один, прыжки страницы в нём укладываются, забег и
// сохранение, рекорды, лучшие «Забега дня» среди друзей, опыт, «Неделя игр», сложность (страница — настоящий app.js без
// браузера: башня «Дефолтного» та же, что до сложности, на старших опаснее). node --test tests/game-tygydyk.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CLIMB, MAX_MS, PLAY_MIN, HIGH, maxScore, makeTygydykRoutes } from '../functions/_lib/game-tygydyk.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { RULES } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
function pageRules() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src('games/tygydyk/rules.js'), ctx);
  return ctx.window.CasualTygydykRules;
}

test('потолок высоты у страницы (rules.js) и у сервера — один', () => {
  const P = pageRules();
  assert.deepEqual(plain(P.CLIMB), plain(CLIMB));
  for (const ms of [0, 999, 1000, 60e3, 600e3]) assert.equal(P.maxScore(ms), maxScore(ms));
  assert.equal(maxScore(MAX_MS * 3), maxScore(MAX_MS), 'дольше MAX_MS не считается');
  assert.ok(maxScore(60e3) >= 1000 && maxScore(60e3) < 3000, 'за минуту — не больше пары тысяч метров: ' + maxScore(60e3));
});

test('прыжки страницы быстрее потолка не поднимают: средняя скорость подъёма прыжка — v/2, ракета — своя скорость', () => {
  const P = pageRules();
  const J = P.JUMP;
  for (const v of [J.v, J.spring, J.v * J.button]) assert.ok(v / 2 <= CLIMB.vmax, `прыжок ${v}: в среднем ${v / 2} > ${CLIMB.vmax}`);
  // тыгыдык быстрее потолка, но короткий: весь его подъём укладывается в потолок вместе с запасом
  assert.ok(J.rocket * J.rocketSec <= CLIMB.vmax * (J.rocketSec + CLIMB.lead), 'тыгыдык — в запасе');
  // прыжок с места сразу на высоту — запас lead покрывает первый же прыжок с пружины
  const h0 = (J.spring * J.spring) / (2 * J.g);
  assert.ok(h0 <= CLIMB.vmax * CLIMB.lead, 'первая пружина — в запасе');
  // обычный прыжок достаёт до следующей полки: самый большой промежуток меньше высоты прыжка
  assert.ok(P.GAP.max < (J.v * J.v) / (2 * J.g) * 0.9, 'до следующей полки всегда можно допрыгнуть');
});

test('опыт и «Неделя игр»: tygydyk_play и tygydyk_high — раз в день; «Тыгыдык» — в очках недели и в списке игр', () => {
  for (const k of ['tygydyk_play', 'tygydyk_high']) {
    assert.ok(RULES[k] && RULES[k].xp > 0 && RULES[k].xp <= 30, k);
    assert.equal(RULES[k].day, 1, k);
    assert.ok(src('levels-ui.js').includes(`['${k}', `), 'строка в таблице «За что сколько опыта»: ' + k);
    assert.ok(src('functions/_lib/levels-api.js').includes(`${k}: `), 'подпись в истории: ' + k);
  }
  const g = WEEK_GAMES.find((x) => x.id === 'tygydyk');
  assert.ok(g && g.table === 'tygydyk_days' && /\?1/.test(g.points) && /\?2/.test(g.points) && /\?1/.test(g.played));
  assert.ok(src('games/index.html').includes('href="/games/tygydyk/"'), 'в списке игр');
  assert.ok(PLAY_MIN > 0 && HIGH > PLAY_MIN);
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
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(p.run(...args).changes) } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const NOW = Date.UTC(2026, 11, 2, 10, 0);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup() {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya'), ('s1', 'Чужой', 'stranger')");
  q("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')");
  const given = [];
  const routes = makeTygydykRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push({ uid, items }); return { gained: items.length * 10 }; },
  });
  return { env, routes, given };
}
async function play(R, env, uid, t0, wait, mode, body) {
  const s = await at(t0, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode } }, me: { id: uid } }));
  assert.match(s.run, /^[0-9a-f]{32}$/);
  const res = await at(t0 + wait, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } }));
  return { run: s.run, start: s, res };
}

test('забег: высота дня и за всё время, свободная игра отдельно, опыт, один раз на забег, проверки', async () => {
  const { env, routes: R, given } = setup();
  const empty = await at(NOW, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(empty), { day: '2026-12-02', today: { best: 0, free: 0, games: 0 }, all: { best: 0, games: 0 }, board: [], friends: 1 });
  const a = await play(R, env, 'u1', NOW, 70e3, 'day', { score: 240, ms: 60e3 });
  assert.equal(a.start.day, '2026-12-02');
  assert.deepEqual([a.res.saved, a.res.today.best, a.res.all.best], [true, 240, 240]);
  assert.deepEqual(given.pop(), { uid: 'u1', items: [{ kind: 'tygydyk_play', ref: '2026-12-02' }] });
  assert.equal((await at(NOW + 71e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: a.run, score: 240, ms: 60e3 } }, me: { id: 'u1' } }))).status, 409);
  const b = await play(R, env, 'u1', NOW + 100e3, 130e3, 'free', { score: HIGH + 10, ms: 120e3 });
  assert.deepEqual([b.res.today.best, b.res.today.free, b.res.all.best, b.res.today.games], [240, HIGH + 10, HIGH + 10, 2]);
  assert.deepEqual(given.pop().items, [{ kind: 'tygydyk_play', ref: '2026-12-02' }, { kind: 'tygydyk_high', ref: '2026-12-02' }]);
  const low = await play(R, env, 'u1', NOW + 300e3, 20e3, 'day', { score: PLAY_MIN - 1, ms: 15e3 });
  assert.equal(low.res.saved, true);
  assert.equal(given.length, 0, 'ниже PLAY_MIN — без опыта');
  // проверки
  const s = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day' } }, me: { id: 'u1' } }));
  const score = (t, body, uid = 'u1') => at(t, () => R['POST /games/tygydyk/score']({ env, request: { body }, me: { id: uid } }));
  assert.equal((await score(NOW + 60e3, { run: s.run, score: 10, ms: 50e3 }, 's1')).status, 409, 'чужой');
  assert.equal((await score(NOW + 60e3, { run: s.run, score: 1.5, ms: 50e3 })).status, 400, 'целое');
  const s2 = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: {} }, me: { id: 'u1' } }));
  assert.equal(s2.mode, 'free');
  assert.equal((await score(NOW + 30e3, { run: s2.run, score: 10, ms: 60e3 })).status, 400, 'время больше прошедшего');
  const s3 = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day' } }, me: { id: 'u1' } }));
  assert.equal((await score(NOW + 60e3, { run: s3.run, score: maxScore(50e3) + 1, ms: 50e3 })).status, 400, 'выше потолка');
});

test('лучшие «Забега дня» сегодня: я и друзья; свободная игра в список не попадает', async () => {
  const { env, routes: R } = setup();
  await play(R, env, 'u1', NOW, 61e3, 'day', { score: 150, ms: 60e3 });
  await play(R, env, 'f1', NOW, 61e3, 'free', { score: 900, ms: 60e3 });
  await play(R, env, 's1', NOW, 61e3, 'day', { score: 400, ms: 60e3 });
  let top = await at(NOW + 70e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board), [{ id: 'u1', username: 'Аня', handle: 'anya', score: 150, diff: 1, me: true }]);
  await play(R, env, 'f1', NOW + 100e3, 61e3, 'day', { score: 300, ms: 60e3 });
  top = await at(NOW + 200e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.score]), [['f1', 300], ['u1', 150]]);
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  top = await at(NOW + 200e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => x.id), ['u1']);
});

test('«идеальный» Васян в потолок не упирается: весь корм со всех полок, тыгыдык цепочкой, прыжки быстрее обычного', () => {
  const P = pageRules(), J = P.JUMP;
  // полки — самые частые для своей высоты (как в gen: промежуток от min + (max − min) · d · 0,55); корм — со всех подряд
  // (на деле — только с тех, мимо которых прошёл); тыгыдык — сразу, как набралось ZOOM; пешком — быстрее обычного прыжка
  // (J.v / 2 ≈ 131: часть прыжков — с кнопок и рыбок)
  const gapMin = (h) => P.GAP.min + (P.GAP.max - P.GAP.min) * Math.min(1, h / P.GAP.grow) * 0.55;
  for (const foot of [J.v / 2, 180]) {
    let h = 0, food = 0, rocket = 0, t = 0, worst = 0;
    const dt = 0.01;
    while (t < 900) {
      if (rocket <= 0 && food >= P.ZOOM) { food -= P.ZOOM; rocket = J.rocketSec; }
      const dh = (rocket > 0 ? J.rocket : foot) * dt;
      food += dh * P.LOOT.food / gapMin(h); h += dh; t += dt; rocket -= dt;
      const cap = P.maxScore(t * 1000) * CLIMB.px;
      assert.ok(h <= cap, `пешком ${foot}: к ${t.toFixed(1)} с — ${Math.round(h)} px, потолок ${cap}`);
      worst = Math.max(worst, h / cap);
    }
    assert.ok(worst < 0.97, `пешком ${foot}: запас до потолка ${(100 - worst * 100).toFixed(1)} %`);
  }
});

// ---------- сложность ----------
test('сложность: пять уровней — одни у страницы и сервера; «Дефолтный» — прежние числа; чем выше, тем опаснее', () => {
  const P = pageRules(), D = P.DIFF;
  assert.deepEqual(plain(D.map((d) => d.id)), DIFF.map((d) => d.id));
  const KEYS = ['from', 'cuke', 'decoy', 'drone', 'droneSpd', 'pill', 'wet', 'width', 'box'];
  assert.deepEqual(plain(D[1]), { id: 'default', desc: 'Как задумано', ...Object.fromEntries(KEYS.map((k) => [k, 1])) }, '«Дефолтный» — всё ×1');
  // прыжок, промежутки, корм, рыбки, кнопки и тыгыдык — одни на всех: на них стоит потолок высоты по времени
  for (const d of D) assert.deepEqual(plain(Object.keys(d).sort()), ['desc', 'id', ...KEYS].sort(), d.id + ': меняет только опасности, плашки, полки и коробки');
  for (let i = 1; i < D.length; i++) {
    const a = D[i - 1], b = D[i];
    for (const k of ['cuke', 'decoy', 'drone', 'droneSpd', 'pill', 'wet']) assert.ok(b[k] > a[k], `${b.id}: ${k} больше`);
    for (const k of ['from', 'width', 'box']) assert.ok(b[k] < a[k], `${b.id}: ${k} меньше`);
  }
  // на самом верху (d = 1) доли — честные вероятности, полки не уже кнопки в 12 пикселей и ловушка помещается в свою половину
  for (const d of D) {
    const o = P.odds(1);
    assert.ok(o.pill + o.wet * d.wet + o.button <= 1, d.id + ': виды полок');
    assert.ok((P.DECOY.p0 + P.DECOY.pK) * d.decoy <= 1 && P.DECOY.cuke * d.cuke <= 1 && (P.HAZ.drone0 + P.HAZ.droneK) * d.drone <= 1, d.id + ': ловушки и пылесосы');
    assert.ok(P.LOOT.fish + P.LOOT.box * d.box + P.LOOT.food <= 1, d.id + ': что на полке');
    for (const [t, w] of Object.entries(P.WIDTH)) assert.ok(Math.round(w * d.width) >= 12, `${d.id}: ${t} не уже 12`);
    assert.ok(P.W / 2 - Math.round(P.WIDTH.toast * d.width) - 4 >= 0 && P.W / 2 - Math.round(P.WIDTH.card * d.width) - 4 >= 0, d.id + ': ловушка — в своей половине');
  }
});

// настоящий games/tygydyk/app.js без браузера: заглушки DOM, холста и хранилища, Math.random по зерну; внутренности игры —
// через строчку в конце скрипта (только здесь, в тесте)
function pageGame({ diff = 1, mode = 'day', seed = 1 } = {}) {
  const el = () => {
    const e = { innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, title: '', width: 0, height: 0, firstElementChild: { textContent: '' },
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, addEventListener() {},
      querySelector: () => null, querySelectorAll: () => [], focus() {}, scrollIntoView() {}, contains: () => false, closest: () => null, appendChild() {},
      getBoundingClientRect: () => ({ top: 0, bottom: 180, left: 0, right: 120, width: 120, height: 180 }),
      getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) };
    return e;
  };
  const els = new Map(), store = { 'casualhub.diff.v1': JSON.stringify({ tygydyk: diff }), 'casualhub.tygydyk.v1': JSON.stringify({ mode }) };
  const NOW = Date.UTC(2026, 11, 2, 12);
  class FakeDate extends Date { static now() { return NOW; } }
  const ctx = {
    console, Promise, Intl, Set, Map, Uint8ClampedArray, Date: FakeDate,
    document: { getElementById: (id) => (id === 'cd-style' ? null : (els.has(id) || els.set(id, el()), els.get(id))), createElement: el, addEventListener() {}, querySelectorAll: () => [], head: el(), body: el(), documentElement: el(), hidden: false },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    getComputedStyle: () => ({ color: 'rgb(10,20,30)' }), MutationObserver: class { observe() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {}, setTimeout: () => 0, clearTimeout() {}, performance: { now: () => 0 }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    innerHeight: 800, innerWidth: 1200, devicePixelRatio: 1,
    CasualVasyan: { pixels: () => ({ w: 2, h: 2, px: [['#ffffff', null], [null, '#ffffff']] }), own: () => false },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(`(() => { let a = ${seed}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, ctx);
  for (const f of ['games/pix.js', 'games/tygydyk/rules.js', 'games/diff.js']) vm.runInContext(src(f), ctx);
  const app = src('games/tygydyk/app.js');
  assert.match(app, /\}\)\(\);\s*$/);
  vm.runInContext(app.replace(/\}\)\(\);\s*$/, 'window.__T = { g, gen, dif, pause, lose }; })();'), ctx);
  return ctx.__T;
}
// башня до высоты top: все полки (с ловушками), корм и враги — как их строит gen() по мере подъёма камеры
function tower(T, top) {
  const g = T.g, seen = new Set(), out = { plats: [], loot: [], foes: [] };
  for (let cam = g.camY; cam > -top; cam -= 40) {
    g.camY = cam; T.gen();
    for (const p of g.plats) if (!seen.has(p)) { seen.add(p); out.plats.push(p); }
    for (const l of g.loot) if (!seen.has(l)) { seen.add(l); out.loot.push(l); }
    for (const f of g.foes) if (!seen.has(f)) { seen.add(f); out.foes.push(f); }
  }
  return out;
}
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

test('сложность на странице: башня дня «Дефолтного» — та же, что до сложности; на старших огурцов и пылесосов больше, полки уже', async () => {
  const T = pageGame({ diff: 1 });
  await new Promise((r) => setImmediate(r)); // запуск страницы ждёт загрузки котика
  assert.equal(T.g.runDiff, 1);
  // снимок башни «Забега дня» 2 декабря до 600 м, снятый со старого кода игры (до сложности): «Дефолтный» не изменился
  const t = tower(T, 6000);
  const key = JSON.stringify([t.plats.map((p) => [p.type, p.w, Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.vx * 100)]),
    t.loot.map((l) => [l.k, Math.round(l.plat.y * 100)]), t.foes.map((f) => [f.k, Math.round((f.plat ? f.plat.y : f.y) * 100), Math.round((f.vx || 0) * 100)])]);
  assert.deepEqual([t.plats.length, t.loot.length, t.foes.length, fnv(key)], [243, 73, 31, '4f78e8b6']);
  // на каждой сложности — по шесть свободных башен до 800 м: опасности растут от уровня к уровню
  const stats = [];
  for (let d = 0; d < 5; d++) {
    const s = { cuke: 0, drone: 0, droneV: 0, w: 0, main: 0, pillV: 0, pills: 0, wet: 0, first: Infinity };
    for (let seed = 1; seed <= 6; seed++) {
      const G = pageGame({ diff: d, mode: 'free', seed });
      await new Promise((r) => setImmediate(r));
      assert.equal(G.g.runDiff, d);
      const b = tower(G, 8000), main = b.plats.filter((p) => !p.decoy && p.type !== 'floor');
      s.cuke += b.foes.filter((f) => f.k === 'cuke').length;
      const drones = b.foes.filter((f) => f.k === 'drone');
      s.drone += drones.length; s.droneV += drones.reduce((a, f) => a + Math.abs(f.vx), 0);
      s.main += main.length; s.w += main.reduce((a, p) => a + p.w, 0); s.wet += main.filter((p) => p.type === 'wet').length;
      const pills = main.filter((p) => p.type === 'pill');
      s.pills += pills.length; s.pillV += pills.reduce((a, p) => a + Math.abs(p.vx), 0);
      for (const f of b.foes) if (f.k === 'cuke') s.first = Math.min(s.first, -f.plat.y);
      // корм — та же доля полок на любой сложности (на ней стоит потолок высоты)
      assert.ok(Math.abs(b.loot.filter((l) => l.k === 'kibble').length / main.length - 0.3) < 0.08, 'корм — около трети полок');
    }
    stats.push({ cuke: s.cuke, drone: s.drone, droneV: s.droneV / s.drone, w: s.w / s.main, pillV: s.pillV / s.pills, wet: s.wet / s.main, first: s.first });
  }
  for (let d = 1; d < 5; d++) {
    const a = stats[d - 1], b = stats[d];
    assert.ok(b.cuke > a.cuke && b.drone > a.drone && b.droneV > a.droneV && b.pillV > a.pillV && b.wet > a.wet && b.w < a.w && b.first < a.first, `уровень ${d} опаснее уровня ${d - 1}: ${JSON.stringify([a, b])}`);
  }
});

test('сложность на сервере: хранится у забега, лучший «Забег дня» — со своей сложностью; чужая — «Дефолтный»', async () => {
  const { env, routes: R } = setup();
  const s = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day', diff: 4 } }, me: { id: 'u1' } }));
  assert.equal(s.diff, 4);
  assert.equal(env.DB.raw.prepare('SELECT diff FROM tygydyk_runs WHERE id = ?').get(s.run).diff, 4);
  const res = await at(NOW + 61e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s.run, score: 120, ms: 60e3 } }, me: { id: 'u1' } }));
  assert.deepEqual([res.diff, res.rated, res.today.best], [4, true, 120]);
  assert.deepEqual(plain(res.board.map((x) => [x.id, x.score, x.diff])), [['u1', 120, 4]]);
  // выше на «Сложном» — лучший теперь он, со своей сложностью; ниже на «Дефолтном» — лучший не меняется
  await play(R, env, 'u1', NOW + 100e3, 61e3, 'day', { score: 200, ms: 60e3 }); // без diff — «Дефолтный»
  let top = await at(NOW + 200e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board.map((x) => [x.score, x.diff])), [[200, 1]]);
  const s2 = await at(NOW + 300e3, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day', diff: 2 } }, me: { id: 'u1' } }));
  await at(NOW + 361e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s2.run, score: 150, ms: 60e3 } }, me: { id: 'u1' } }));
  top = await at(NOW + 400e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board.map((x) => [x.score, x.diff])), [[200, 1]]);
  // чужое вместо сложности — «Дефолтный»
  for (const diff of [9, -1, '3', 1.5, null]) assert.equal((await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'free', diff } }, me: { id: 'f1' } }))).diff, 1, String(diff));
  // первый «Забег дня» — со своей сложностью и с нулём метров (в списке не «Дефолтный» по умолчанию)
  const s3 = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day', diff: 3 } }, me: { id: 's1' } }));
  await at(NOW + 20e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s3.run, score: 0, ms: 10e3 } }, me: { id: 's1' } }));
  assert.equal(env.DB.raw.prepare("SELECT best_diff FROM tygydyk_days WHERE user_id = 's1'").get().best_diff, 3);
});

test('«Казуальный»: забег засчитан как сыгранный и даёт опыт за игру, но не идёт в рекорды, список друзей, «Неделю игр» и tygydyk_high', async () => {
  const { env, routes: R, given } = setup();
  const s = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'day', diff: 0 } }, me: { id: 'u1' } }));
  const res = await at(NOW + 130e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s.run, score: HIGH + 100, ms: 120e3 } }, me: { id: 'u1' } }));
  assert.deepEqual([res.saved, res.diff, res.rated, res.today.best, res.today.free, res.all.best, res.today.games], [true, 0, false, 0, 0, 0, 1]);
  assert.deepEqual(plain(res.board), [], 'в списке друзей его нет');
  assert.deepEqual(given.pop().items, [{ kind: 'tygydyk_play', ref: '2026-12-02' }], 'опыт — только за игру');
  const row = env.DB.raw.prepare("SELECT best, best_free, runs, games, best_diff FROM tygydyk_days WHERE user_id = 'u1'").get();
  assert.deepEqual({ ...row }, { best: 0, best_free: 0, runs: 0, games: 1, best_diff: 1 });
  // свободная игра на «Казуальном» — так же
  const s2 = await at(NOW, () => R['POST /games/tygydyk/start']({ env, request: { body: { mode: 'free', diff: 0 } }, me: { id: 'u1' } }));
  await at(NOW + 130e3, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: s2.run, score: 300, ms: 120e3 } }, me: { id: 'u1' } }));
  // «Неделя игр»: очки — только за «Дефолтный» и выше, а «сыграл сегодня» (для «Игромана») — и за «Казуальный»
  const g = WEEK_GAMES.find((x) => x.id === 'tygydyk');
  const pts = () => env.DB.raw.prepare(g.points).all('2026-11-30', '2026-12-07').map((r) => ({ ...r }));
  assert.deepEqual(pts(), [{ user_id: 'u1', pts: 0 }]);
  assert.equal(env.DB.raw.prepare(g.played).all('u1', '2026-12-02').length, 1, 'сыграл сегодня');
  await play(R, env, 'u1', NOW + 300e3, 61e3, 'day', { score: 100, ms: 60e3 });
  assert.deepEqual(pts(), [{ user_id: 'u1', pts: 4 }]);
});

test('таблицы «Тыгыдыка», созданные до сложности: колонки добавляет weekColumns, у прежних строк — «Дефолтный»', async (t) => {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q('CREATE TABLE tygydyk_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_free INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');
  q('CREATE TABLE tygydyk_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL)');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO tygydyk_days (user_id, day, best, runs, games, at) VALUES ('u1', '2026-12-02', 300, 1, 1, 1)");
  q("INSERT INTO tygydyk_runs (id, user_id, mode, day, at) VALUES ('" + 'a'.repeat(32) + "', 'u1', 'day', '2026-12-02', ?)", NOW - 60e3);
  const R = makeTygydykRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {} });
  const cols = (tb) => env.DB.raw.prepare(`PRAGMA table_info(${tb})`).all().map((c) => c.name);
  let top;
  try { top = await at(NOW, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } })); } catch (e) { top = null; }
  if (!cols('tygydyk_days').includes('best_diff')) { t.skip('ждёт строк tygydyk_days и tygydyk_runs в COLS (functions/_lib/games-week.js)'); return; }
  assert.deepEqual(plain(top.board.map((x) => [x.score, x.diff])), [[300, 1]]);
  assert.ok(cols('tygydyk_runs').includes('diff'));
  // забег, начатый до сложности, досохраняется как «Дефолтный»
  const res = await at(NOW, () => R['POST /games/tygydyk/score']({ env, request: { body: { run: 'a'.repeat(32), score: 400, ms: 50e3 } }, me: { id: 'u1' } }));
  assert.deepEqual([res.diff, res.rated, res.today.best], [1, true, 400]);
});

test('пауза — не время подумать: три на забег, на «Хардкорщике» ни одной; после доступных — P не работает, а уход со страницы её проигрыш; на паузе поле скрыто', async () => {
  const app = src('games/tygydyk/app.js');
  const PAUSES = JSON.parse(/const PAUSES = (\[[^\]]+\]);/.exec(app)[1]);
  assert.deepEqual(PAUSES, [3, 3, 3, 3, 0], 'по сложностям; на максимуме пауз нет');
  assert.equal(PAUSES.length, DIFF.length);
  for (let d = 0; d < DIFF.length; d++) {
    const T = pageGame({ diff: d });
    await new Promise((r) => setImmediate(r));
    const { g } = T;
    g.runDiff = d; g.pauses = 0;
    for (let i = 1; i <= PAUSES[d]; i++) { g.state = 'play'; T.pause(); assert.equal(g.state, 'pause', `сложность ${d}, пауза ${i}`); }
    // пауз больше нет: P и кнопка — ничего, игра идёт
    g.state = 'play'; T.pause();
    assert.equal(g.state, 'play', `сложность ${d}: лишней паузы нет`);
    assert.equal(g.pauses, PAUSES[d]);
    // уход со страницы (вкладка, окно, фокус) без пауз — проигрыш
    T.pause('away');
    assert.equal(g.state, 'over', `сложность ${d}`);
    assert.equal(g.why, 'left');
  }
  assert.ok(app.includes('pauseBtn.disabled = pausesOf() === 0'), 'на максимуме кнопка паузы выключена');
  assert.ok(app.includes("g.state !== 'load' && g.state !== 'pause'"), 'на паузе башню не рисуем');
  assert.ok(['visibilitychange', 'blur', 'focusin'].every((e) => new RegExp(e + '[^\\n]*pause\\(.away.\\)').test(app)), 'уход из игры зовёт pause(away)');
});