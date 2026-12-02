// «Тыгыдык»: потолок высоты по времени у страницы и сервера один, прыжки страницы в нём укладываются, забег и
// сохранение, рекорды, лучшие «Забега дня» среди друзей, опыт, «Неделя игр». node --test tests/game-tygydyk.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CLIMB, MAX_MS, PLAY_MIN, HIGH, maxScore, makeTygydykRoutes } from '../functions/_lib/game-tygydyk.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER);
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
  assert.deepEqual(plain(top.board), [{ id: 'u1', username: 'Аня', handle: 'anya', score: 150, me: true }]);
  await play(R, env, 'f1', NOW + 100e3, 61e3, 'day', { score: 300, ms: 60e3 });
  top = await at(NOW + 200e3, () => R['GET /games/tygydyk/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.score]), [['f1', 300], ['u1', 150]]);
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
