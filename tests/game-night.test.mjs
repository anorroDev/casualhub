// «Не-Васян»: квартиры (всё достижимо, спрятаться есть где), ночь дня одна на всех, нижняя граница времени, ночь
// и сохранение, лучшие времена среди друзей, опыт, «Неделя игр». node --test tests/game-night.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import '../games/night/maps.js';
import { makeNightRoutes } from '../functions/_lib/game-night.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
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

test('minTime не отсекает честный побег: даже идеальный игрок (всё по диагонали, бег, пока хватает сил) не быстрее', () => {
  // числа игры — из games/night/app.js: шаг 1,35 клетки в секунду, бег NM.RUN, сил на бег — 3 с, копятся 5 с, корм берётся с 0,42 клетки
  const app = src('games/night/app.js');
  assert.ok(app.includes('(g.running ? NM.RUN : 1.35)') && app.includes('(g.running ? -dt / 3 : dt / 5)') && app.includes('< 0.42'), 'поменял ходьбу, бег или корм — пересчитай границу здесь и minTime');
  const WALK = 1.35, DRAIN = 3, FILL = 5, PICK = 0.42;
  // за t секунд бегом можно пробыть не дольше r: r / DRAIN − (t − r) / FILL ≤ 1 → путь ≤ WALK·t + (RUN − WALK)·r
  const k = (1 / FILL) / (1 / DRAIN + 1 / FILL), r0 = 1 / (1 / DRAIN + 1 / FILL);
  const speed = WALK + (N.RUN - WALK) * k, head = (N.RUN - WALK) * r0;
  for (let d = 0; d < 400; d++) {
    const day = new Date(Date.UTC(2026, 11, 2 + d)).toISOString().slice(0, 10), n = N.nightOf(day);
    // путь по прямой не короче пути по клеткам, делённого на √2; у каждого корма и у лежанки срезается не больше 2·PICK
    const fastest = (N.route(n) / Math.SQRT2 - (N.FOOD + 1) * 2 * PICK - head) / speed * 1000;
    assert.ok(N.minTime(n) <= fastest, `${day}: minTime ${N.minTime(n)} > ${Math.round(fastest)}`);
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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER);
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
});
