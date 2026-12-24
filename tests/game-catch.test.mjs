// «Васянская рыбалка»: пруд у страницы и сервера один, вываживание проходимо на каждой сложности, проверка улова, забег и
// сохранение, рекорд и опыт, сложность (множитель, «Казуальный» — без рекорда для опыта и «Недели игр»), лучшие за сегодня
// среди друзей, день по Киеву, кадры Васяна для холста (vasyan.js). node --test tests/game-catch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DURATION, CYCLE, FISH, MAX_MS, GAME_V, check, makeCatchRoutes } from '../functions/_lib/game-catch.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES, dayKey } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v)); // объекты из песочницы vm — с чужими прототипами
// games/catch/rules.js — как в браузере
function pageRules() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src('games/catch/rules.js'), ctx);
  return ctx.window.CasualCatchRules;
}
// повторяемый случай
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const LEVELS = DIFF.map((_, d) => d);
// улов на ровно n очков: мелочь, которой хватит без лимитов (карась 10, окунь 20, лещ 30 …)
const catches = (score) => {
  const out = [];
  let left = score;
  for (const id of ['som', 'shuka', 'lesch', 'okun', 'karas']) {
    const f = FISH[id];
    for (let n = 0; left >= f.points && (!f.max || n < f.max); n++) { out.push(id); left -= f.points; }
  }
  assert.equal(left, 0, 'из таких рыб не собрать ' + score);
  return out;
};

test('рыбы, длительности и время забега у страницы (rules.js) и у сервера — одни и те же', () => {
  const P = pageRules();
  assert.equal(P.DURATION, DURATION);
  assert.equal(P.CYCLE, CYCLE);
  assert.deepEqual(plain(Object.fromEntries(Object.entries(P.FISH).map(([k, { force, ...f }]) => [k, f]))), FISH);
  assert.deepEqual(plain(P.DIFF.map((x) => x.id)), DIFF.map((x) => x.id));
  assert.deepEqual(plain(P.DIFF.map((x) => x.hooks)), [5, 3, 3, 2, 1]);
  assert.deepEqual(plain(P.DIFF[1]), { id: 'default', desc: 'Как задумано', hooks: 3, bite: 1, ten: 1, tug: 1 });
  for (let d = 2; d < P.DIFF.length; d++) {
    const a = P.DIFF[d - 1], b = P.DIFF[d];
    assert.ok(b.bite < a.bite && b.ten > a.ten && b.tug > a.tug && b.hooks <= a.hooks, 'сложнее по порядку: ' + b.id);
  }
  for (const d of [9, undefined, 'x']) assert.equal(P.dif(d), P.DIFF[1], 'чужая сложность — «Дефолтный»');
  // все, кто клюёт по дальности, есть в пруду; дальше — крупнее; ждать не меньше, чем считает сервер
  for (const z of P.ZONES) {
    for (const k of Object.keys(z.fish)) assert.ok(FISH[k], k);
    assert.ok(z.wait[0] >= P.WAIT_MIN);
  }
  for (const k of Object.keys(FISH)) assert.ok(P.ZONES.some((z) => z.fish[k]), 'где-то клюёт: ' + k);
  assert.deepEqual([P.zoneOf(0), P.zoneOf(0.5), P.zoneOf(1)], [0, 1, 2]);
  for (const rnd of [() => 0, () => 0.999]) assert.ok(P.waitFor(0, rnd) >= P.WAIT_MIN);
  // редкая рыба сверх лимита не клюёт
  const r = rng(5);
  for (let i = 0; i < 2000; i++) { const k = P.pick(2, { tsar: 1, gold: 2, som: 3, chest: 1 }, r); assert.ok(!['tsar', 'gold', 'som', 'chest'].includes(k), k); }
});

// бот: мотает, пока натяжение невысоко, перед рывком отпускает заранее — реакция 0,15 с
function reel(P, id, d, seed, lag = 0.15) {
  const r = rng(seed), f = P.fight(id, r), dt = 1 / 60, seen = [];
  for (let i = 0; i < 60 * 40; i++) {
    seen.push({ ten: f.ten, tug: f.tug > 0 || f.next < P.WARN });
    const s = seen[Math.max(0, seen.length - 1 - Math.round(lag * 60))];
    const res = P.step(f, s.ten < (s.tug ? 0.35 : 0.75), dt, d, r);
    if (res) return { res, t: f.t };
  }
  return { res: 'вечно' };
}

test('вываживание: внимательный игрок вытаскивает любую рыбу на любой сложности, быстрее len не бывает', () => {
  const P = pageRules();
  for (const d of LEVELS) for (const id of Object.keys(FISH)) {
    let got = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const x = reel(P, id, d, seed * 31 + d);
      if (x.res === 'caught') { got++; assert.ok(x.t >= FISH[id].len - 1e-6, `${id}: ${x.t}`); }
    }
    assert.ok(got >= (d < 4 ? 17 : 12), `d ${d}, ${id}: выловил ${got} из 20`);
  }
});

test('вываживание: кто не отпускает — рвёт леску, кто не мотает — упускает', () => {
  const P = pageRules();
  for (const [hold, want] of [[true, 'snap'], [false, 'slack']]) {
    const r = rng(3), f = P.fight('tsar', r);
    let res = null;
    for (let i = 0; i < 60 * 40 && !res; i++) res = P.step(f, hold, 1 / 60, 1, r);
    assert.equal(res, want);
  }
});

test('проверка улова: время на каждую рыбу, лимиты редкой, 90 секунд игры, чужие id', () => {
  assert.equal(check([], 0), 0);
  assert.equal(check(['karas'], (CYCLE + 1.2) * 1000), 10);
  assert.equal(check(['karas'], 2000), null, 'быстрее полёта, ожидания и борьбы не выловить');
  assert.equal(check(['karas', 'karas'], (CYCLE + 1.2) * 1000), null);
  assert.equal(check(['tsar', 'tsar'], 60e3), null, 'царь-карп — раз за игру');
  assert.equal(check(['gold', 'gold'], 60e3), 200);
  assert.equal(check(['gold', 'gold', 'gold'], 60e3), null);
  assert.equal(check(['boot', 'weed', 'can'], 20e3), 0, 'мусор ничего не стоит');
  for (const bad of [null, 'karas', [1], ['shark'], ['__proto__'], ['constructor'], Array(81).fill('boot')]) assert.equal(check(bad, MAX_MS), null);
  // 90 секунд: больше, чем помещается в игру (кроме последней борьбы), не выловить, даже если «игра шла» дольше
  const many = Array(28).fill('karas'); // 28 × 3,3 с = 92,4 с
  assert.equal(check(many, MAX_MS), 280);
  assert.equal(check(Array(30).fill('karas'), MAX_MS), null);
});

test('опыт: правила catch_play и catch_record — раз в день, немного', () => {
  for (const k of ['catch_play', 'catch_record']) {
    assert.ok(RULES[k] && Number.isFinite(RULES[k].xp) && RULES[k].xp > 0 && RULES[k].xp <= 15, k);
    assert.equal(RULES[k].day, 1, k);
  }
  assert.ok(src('levels-ui.js').includes("['catch_play', "), 'строка в таблице «За что сколько опыта»');
});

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
// 26 ноября 2026, 21:00 UTC — 23:00 по Киеву (зимой UTC+2): через час по Киеву уже 27-е
const NOW = Date.UTC(2026, 10, 26, 21, 0);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup(lv) {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya'), ('f2', 'Вика', 'vika'), ('s1', 'Чужой', 'stranger')");
  q("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted'), ('u1', 'f2', 'pending')");
  const given = [], opts = [];
  const routes = makeCatchRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: lv || (async (e, req, me, uid, items, o) => { given.push({ uid, items }); opts.push(o); return { gained: items.length * 10 }; }),
  });
  return { env, routes, given, opts };
}
// одна игра: start в t0 (со сложностью diff, без неё — как старая вкладка), счёт через wait мс
async function play(R, env, uid, t0, wait, body, diff) {
  const s = await at(t0, () => R['POST /games/catch/start']({ env, request: { body: diff === undefined ? { v: 2 } : { v: 2, diff } }, me: { id: uid } }));
  assert.match(s.run, /^[0-9a-f]{32}$/);
  const res = await at(t0 + wait, () => R['POST /games/catch/score']({ env, request: { body: { v: 2, run: s.run, catches: body.catches || catches(body.score), ...body } }, me: { id: uid } }));
  return { run: s.run, start: s, res };
}

test('игра: начало, счёт один раз на игру, рекорды дня и за всё время, опыт', async () => {
  const { env, routes: R, given, opts } = setup();
  const empty = await at(NOW, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(empty), { day: '2026-11-26', today: { best: 0, games: 0 }, all: { best: 0, games: 0 }, board: [], friends: 1 });

  const a = await play(R, env, 'u1', NOW, 65e3, { score: 150, ms: 60e3 });
  assert.equal(a.res.saved, true);
  assert.deepEqual([a.res.today.best, a.res.all.best, a.res.today.games, a.res.record], [150, 150, 1, false], 'первая игра на сайте — не рекорд');
  assert.deepEqual(given.pop(), { uid: 'u1', items: [{ kind: 'catch_play', ref: '2026-11-26' }] });
  assert.equal(a.res.xp, 10);
  // тот же номер забега второй раз (двойное нажатие, повтор) — не принимается
  const again = await at(NOW + 66e3, () => R['POST /games/catch/score']({ env, request: { body: { v: 2, run: a.run, catches: catches(150), ms: 60e3 } }, me: { id: 'u1' } }));
  assert.equal(again.status, 409);

  // хуже лучшего — лучший остаётся, игр стало две
  const b = await play(R, env, 'u1', NOW + 70e3, 31e3, { score: 90, ms: 30e3 });
  assert.deepEqual([b.res.today.best, b.res.today.games, b.res.record], [150, 2, false]);
  assert.deepEqual(given.pop().items, [{ kind: 'catch_play', ref: '2026-11-26' }], 'ref — день: второй раз за день опыт не даст (levels.js)');
  // лучше — рекорд и опыт за него
  const c = await play(R, env, 'u1', NOW + 110e3, 92e3, { score: 210, ms: 90e3 });
  assert.deepEqual([c.res.today.best, c.res.all.best, c.res.record], [210, 210, true]);
  // строка рекорда — на каждый рекорд («день:счёт», опыт — за первый за день), рекорд за всё время — мерка «Клёвых лап»
  assert.deepEqual(given.pop().items, [{ kind: 'catch_play', ref: '2026-11-26' }, { kind: 'catch_record', ref: '2026-11-26:210' }]);
  assert.deepEqual(opts.pop(), { metrics: { fish: 210 } });
  // ноль очков — сохраняется, но опыта нет
  const z = await play(R, env, 'u1', NOW + 210e3, 15e3, { score: 0, ms: 14e3 });
  assert.equal(z.res.today.games, 4);
  assert.equal(given.length, 0);
  assert.equal(z.res.xp, 0);

  // через час по Киеву — уже 27-е: сегодня с нуля, рекорд за всё время остался
  const next = await at(NOW + 3600e3, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.equal(next.day, '2026-11-27');
  assert.deepEqual([next.today.best, next.today.games, next.all.best, next.all.games], [0, 0, 210, 4]);
  assert.equal(dayKey(NOW + 3600e3, 'Europe/Kiev'), '2026-11-27');
  assert.equal(new Date(NOW + 3600e3).toISOString().slice(0, 10), '2026-11-26', 'по UTC ещё 26-е — день считается по Киеву');
});

test('проверки: забег чужой или неизвестный, старая страница, время больше прошедшего, такого улова не бывает', async () => {
  const { env, routes: R, given } = setup();
  const score = (t, body, uid = 'u1') => at(t, () => R['POST /games/catch/score']({ env, request: { body: { v: GAME_V, ...body } }, me: { id: uid } }));
  const start = (t = NOW, uid = 'u1') => at(t, () => R['POST /games/catch/start']({ env, request: { body: { v: GAME_V } }, me: { id: uid } }));
  const s = await start();
  const one = { catches: ['karas'], ms: 50e3 };
  assert.equal((await score(NOW + 60e3, { run: s.run, ...one }, 's1')).status, 409, 'чужой забег');
  assert.equal((await score(NOW + 60e3, { run: 'f'.repeat(32), ...one })).status, 409, 'такого забега нет');
  assert.equal((await score(NOW + 60e3, one)).status, 409, 'без забега');
  assert.equal((await score(NOW + 60e3, { run: s.run, score: 999, ms: 50e3 })).status, 400, 'очки со страницы не принимаются — нужен улов');
  assert.equal((await score(NOW + 60e3, { run: s.run, catches: [], ms: '50000' })).status, 400, 'время — число');
  // старая вкладка «Васян ловит еду» шлёт запросы без версии игры
  assert.equal((await at(NOW, () => R['POST /games/catch/start']({ env, request: { body: { diff: 1 } }, me: { id: 'u1' } }))).status, 409);
  assert.equal((await at(NOW, () => R['POST /games/catch/score']({ env, request: { body: { run: s.run, score: 50, ms: 1e3 } }, me: { id: 'u1' } }))).status, 409);
  // игра «шла» две минуты, а прошла одна — не сходится (запас на сеть — 10 с)
  assert.equal((await score(NOW + 60e3, { run: s.run, catches: [], ms: 120e3 })).status, 400);
  // неудачная попытка забег уже потратила
  assert.equal((await score(NOW + 61e3, { run: s.run, ...one })).status, 409);
  const s2 = await start();
  assert.equal((await score(NOW + 60e3, { run: s2.run, catches: ['tsar', 'tsar'], ms: 55e3 })).status, 400, 'редкая рыба дважды');
  const s3 = await start();
  const ok = await score(NOW + 58e3, { run: s3.run, catches: ['tsar'], ms: 66e3 });
  assert.deepEqual([ok.saved, ok.score], [true, 200]);
  assert.equal(given.length, 1);
  // начатых и не сохранённых игр — не больше пяти: самая старая забывается
  const runs = [];
  for (let i = 0; i < 6; i++) runs.push((await start(NOW + i * 1000)).run);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM catch_runs WHERE user_id = 'u1'").get().n, 5);
  assert.equal((await score(NOW + 90e3, { run: runs[0], ...one, ms: 20e3 })).status, 409);
  assert.equal((await score(NOW + 90e3, { run: runs[5], ...one, ms: 20e3 })).saved, true);
  // забег, начатый больше шести часов назад, — забыт
  const old = await start(NOW, 'f1');
  assert.equal((await score(NOW + 7 * 3600e3, { run: old.run, ...one, ms: 20e3 }, 'f1')).status, 409);
});

test('лучшие за сегодня: я и друзья (только принятые), по убыванию; без друзей — friends: 0', async () => {
  const { env, routes: R } = setup();
  await play(R, env, 'u1', NOW, 61e3, { score: 120, ms: 60e3 });
  await play(R, env, 'f1', NOW, 61e3, { score: 180, ms: 60e3 });
  await play(R, env, 'f2', NOW, 61e3, { score: 300, ms: 60e3 }); // только заявка — не друг
  await play(R, env, 's1', NOW, 61e3, { score: 250, ms: 60e3 }); // чужой
  const top = await at(NOW + 70e3, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board), [
    { id: 'f1', username: 'Боря', handle: 'borya', score: 180, diff: 1, me: false },
    { id: 'u1', username: 'Аня', handle: 'anya', score: 120, diff: 1, me: true },
  ]);
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  const noBan = await at(NOW + 70e3, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(noBan.board.map((x) => x.id), ['u1']);
  env.DB.raw.prepare("UPDATE users SET banned = NULL WHERE id = 'f1'").run();
  const solo = await at(NOW + 70e3, () => R['GET /games/catch/top']({ env, me: { id: 's1' } }));
  assert.equal(solo.friends, 0);
  assert.deepEqual(solo.board.map((x) => x.id), ['s1']);
  // вчерашние рекорды в сегодняшний список не попадают
  const tomorrow = await at(NOW + 3600e3, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(tomorrow.board, []);
});

test('опыт не сохранился (ошибка уровней) — счёт всё равно сохранён', async () => {
  const { env, routes: R } = setup(async () => { throw new Error('levels down'); });
  const err = console.error;
  console.error = () => {};
  try {
    const { res } = await play(R, env, 'u1', NOW, 61e3, { score: 40, ms: 60e3 });
    assert.equal(res.saved, true);
    assert.equal(res.xp, 0);
    assert.equal(res.today.best, 40);
  } finally { console.error = err; }
});

test('сложность на сервере: счёт с множителем по сложности забега, сложность лучшей игры у друзей; чужая — «Дефолтный»', async () => {
  const { env, routes: R } = setup();
  const h = await play(R, env, 'u1', NOW, 61e3, { score: 100, ms: 60e3 }, 4);
  assert.deepEqual([h.start.diff, h.res.diff, h.res.score, h.res.today.best, h.res.all.best], [4, 4, 300, 300, 300]);
  assert.deepEqual(plain(h.res.board.map((x) => [x.id, x.score, x.diff])), [['u1', 300, 4]]);
  assert.equal(env.DB.raw.prepare("SELECT best_diff FROM catch_days WHERE user_id = 'u1'").get().best_diff, 4);
  for (const d of LEVELS) {
    const ok = await play(R, env, 'f1', NOW + d * 100e3, 61e3, { score: 100, ms: 60e3 }, d);
    assert.equal(ok.res.score, Math.round(100 * DIFF[d].score), 'множитель, d ' + d);
  }
  // сложность берётся у забега, а не из присланного счёта
  assert.equal((await play(R, env, 's1', NOW, 61e3, { score: 50, ms: 60e3, diff: 4 }, 1)).res.score, 50);
  // чужая сложность и без неё — «Дефолтный»: ×1
  const odd = ['hard', 7, -1, 2.5, '3', null, undefined];
  for (let i = 0; i < odd.length; i++) {
    const x = await play(R, env, 's1', NOW + 200e3 + i * 100e3, 61e3, { score: 50, ms: 60e3 }, odd[i]);
    assert.deepEqual([x.start.diff, x.res.diff, x.res.score], [1, 1, 50], 'сложность ' + odd[i]);
  }
});

test('«Казуальный» — тренировка: счёт ×0,5 сохраняется и виден, а рекорд для опыта и «Клёвых лап» — только без него', async () => {
  const { env, routes: R, given, opts } = setup();
  await play(R, env, 'u1', NOW, 61e3, { score: 100, ms: 60e3 }, 1); // есть что побить: 100
  given.length = 0; opts.length = 0;
  // «Казуальный»: 240 → 120. Выше лучшего (100) — рекорд на странице и в «Рекордах», но опыт — только за игру, без мерки
  const c = await play(R, env, 'u1', NOW + 100e3, 61e3, { score: 240, ms: 60e3 }, 0);
  assert.deepEqual([c.res.score, c.res.diff, c.res.record, c.res.today.best, c.res.all.best], [120, 0, true, 120, 120]);
  assert.deepEqual(given.pop().items, [{ kind: 'catch_play', ref: '2026-11-26' }]);
  assert.deepEqual(opts.pop(), {}, 'мерка «Клёвых лап» — без «Казуального»');
  assert.deepEqual({ ...env.DB.raw.prepare("SELECT best, rated_best, best_diff FROM catch_days WHERE user_id = 'u1'").get() }, { best: 120, rated_best: 100, best_diff: 0 });
  assert.deepEqual(plain(c.res.board.map((x) => [x.score, x.diff])), [[120, 0]], 'у друзей виден, со своей сложностью');
  // снова «Дефолтный»: 110 — ниже лучшего в «Рекордах» (120), но выше лучшего без «Казуального» (100): опыт и мерка — за него
  const r = await play(R, env, 'u1', NOW + 200e3, 61e3, { score: 110, ms: 60e3 }, 1);
  assert.deepEqual([r.res.score, r.res.record, r.res.all.best], [110, false, 120]);
  assert.deepEqual(given.pop().items, [{ kind: 'catch_play', ref: '2026-11-26' }, { kind: 'catch_record', ref: '2026-11-26:110' }]);
  assert.deepEqual(opts.pop(), { metrics: { fish: 110 } });
  assert.deepEqual({ ...env.DB.raw.prepare("SELECT best, rated_best, best_diff FROM catch_days WHERE user_id = 'u1'").get() }, { best: 120, rated_best: 110, best_diff: 0 });
  // только «Казуальный» — лучший без него ноль; первая игра в зачёт после этого — не рекорд для опыта (нечего было побить)
  await play(R, env, 'f1', NOW, 61e3, { score: 200, ms: 60e3 }, 0);
  assert.deepEqual({ ...env.DB.raw.prepare("SELECT best, rated_best FROM catch_days WHERE user_id = 'f1'").get() }, { best: 100, rated_best: 0 });
  given.length = 0;
  const f = await play(R, env, 'f1', NOW + 100e3, 61e3, { score: 80, ms: 60e3 }, 2);
  assert.deepEqual([f.res.score, f.res.record], [120, true], '×1,5; на странице — рекорд (выше 100)');
  assert.deepEqual(given.pop().items, [{ kind: 'catch_play', ref: '2026-11-26' }]);
});

test('прежняя аркада: её рекорды не в счёте рыбалки, сегодняшняя строка остаётся в неделе, колонки добавляет weekColumns', async () => {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q('CREATE TABLE catch_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_ms INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))');
  q('CREATE TABLE catch_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL)');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO catch_days (user_id, day, best, games, at) VALUES ('u1', '2026-11-26', 400, 2, 1)");
  q("INSERT INTO catch_days (user_id, day, best, games, at) VALUES ('u1', '2026-11-25', 900, 1, 1)");
  const given = [], opts = [];
  const R = makeCatchRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: async (e, r, me, uid, items, o) => { given.push(items); opts.push(o); return { gained: 0 }; } });
  const top = await at(NOW, () => R['GET /games/catch/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain([top.today, top.all, top.board]), [{ best: 0, games: 0 }, { best: 0, games: 0 }, []]);
  const { res } = await play(R, env, 'u1', NOW, 61e3, { score: 50, ms: 60e3 }, 1);
  assert.deepEqual([res.today.best, res.today.games, res.all.best, res.record], [50, 1, 50, false], 'старые 900 рекордом не считаются');
  assert.deepEqual(given[0], [{ kind: 'catch_play', ref: '2026-11-26' }]);
  assert.deepEqual(env.DB.raw.prepare('SELECT day, v, rated_best FROM catch_days ORDER BY day').all().map((r) => [r.day, r.v, r.rated_best]),
    [['2026-11-25', 1, 900], ['2026-11-26', 2, 50], ['2026-11-26#old', 1, 400]]);
  const g = WEEK_GAMES.find((x) => x.id === 'catch');
  assert.deepEqual(env.DB.raw.prepare(g.points).all('2026-11-23', '2026-11-30').map((r) => r.pts), [40], 'за свою неделю аркада считается');
});

test('«Неделя игр»: лучший счёт недели без «Казуального»', async () => {
  const { env, routes: R } = setup();
  await play(R, env, 'u1', NOW, 61e3, { score: 200, ms: 60e3 }, 1);
  await play(R, env, 'f1', NOW, 61e3, { score: 260, ms: 60e3 }, 0); // 130 — но на «Казуальном»
  const g = WEEK_GAMES.find((x) => x.id === 'catch');
  const pts = Object.fromEntries(env.DB.raw.prepare(g.points).all('2026-11-23', '2026-11-30').map((r) => [r.user_id, r.pts]));
  assert.deepEqual(pts, { u1: 20, f1: 0 });
});

// vasyan.js в песочнице: на страницах игр котик не гуляет, но кадры для холста отдаёт
function loadVasyan(path) {
  const appended = [];
  const store = { 'casualhub.vasyan.own': '1', 'ocenshik.user.v1': JSON.stringify({ id: 'u1' }), 'casualhub.tokens.v1': JSON.stringify({ u1: 't' }) };
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [], firstChild: { style: {} } });
  const doc = { readyState: 'complete', hidden: false, createElement: el, addEventListener() {}, head: { appendChild() {} }, body: { append: (...a) => appended.push(...a), appendChild: (a) => appended.push(a) }, querySelectorAll: () => [], elementsFromPoint: () => [], documentElement: {} };
  const ctx = { document: doc, location: { pathname: path }, localStorage: { getItem: (k) => store[k] ?? null, setItem() {}, removeItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 1200, innerHeight: 800, performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, addEventListener() {}, MutationObserver: class { observe() {} disconnect() {} }, setTimeout: () => 0, clearTimeout() {}, scrollY: 0, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  try { vm.runInContext(src('vasyan.js'), ctx); } catch (e) { /* заглушки DOM не всё умеют: на обычной странице котик успевает начать вставляться */ }
  return { V: ctx.CasualVasyan, appended };
}

test('vasyan.js: на /games/ котик не гуляет, а кадры и еду отдаёт пиксельной сеткой', () => {
  const game = loadVasyan('/games/catch/');
  assert.equal(game.appended.length, 0, 'на странице игры котик не появляется');
  assert.ok(loadVasyan('/king/').appended.length > 0, 'на других страницах — как раньше');
  const V = game.V;
  const w = V.pixels('walkA');
  assert.deepEqual([w.w, w.h, w.px.length, w.px[0].length], [19, 13, 13, 19]);
  assert.ok(w.px.flat().includes('#F4F4F0') && w.px.flat().includes('#1B1B1F'), 'окрас «Классика» и контур');
  for (const n of ['walkB', 'jump', 'sit', 'blink', 'eatA', 'eatB', 'scared', 'hang', 'hangB', 'heart', 'kibble', 'fish', 'sausage', 'cake', 'food.cake']) assert.ok(V.pixels(n) && V.pixels(n).px.flat().some(Boolean), n);
  assert.equal(V.pixels('nope'), null);
  assert.equal(V.pixels('constructor'), null);
  assert.ok(V.pixels('sit', { coat: 'ghost' }).px.flat().includes('#8EA6E0'), 'у «Призрака» свой контур');
  assert.ok(V.pixels('walkA', { outfit: 'hat' }).h > w.h, 'наряд поверх головы');
  // сетка каждый раз новая: игра её не испортит
  w.px[0][0] = 'red';
  assert.notEqual(V.pixels('walkA').px[0][0], 'red');
});
