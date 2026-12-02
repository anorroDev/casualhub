// «Васян Арена»: волны у страницы и сервера одни, потолки по времени (волны, враги, боссы), счёт считает сервер, забег
// и сохранение, рекорды дня и за всё время, лучшие «Забега дня» среди друзей, опыт, «Неделя игр».
// node --test tests/game-arena.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { WAVES, BOSS_WAVES, SPAWN, SCORE, MAX_MS, waveTime, gapOf, sizeOf, groupsIn, summonsIn, waveEnd, wavesBy, spawnsBy, scoreOf, checkRun, makeArenaRoutes } from '../functions/_lib/game-arena.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';
import { RULES } from '../functions/_lib/levels.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
function pageRules() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src('games/arena/rules.js'), ctx);
  return ctx.window.CasualArenaRules;
}

test('волны у страницы (rules.js) и у сервера — одни и те же', () => {
  const P = pageRules();
  assert.equal(P.WAVES, WAVES);
  assert.deepEqual(plain(P.BOSS_WAVES), BOSS_WAVES);
  assert.deepEqual(plain(P.SPAWN), plain(SPAWN));
  assert.deepEqual(plain(P.SCORE), plain(SCORE));
  for (let i = 1; i <= WAVES; i++) {
    assert.equal(P.waveTime(i), waveTime(i), 'время волны ' + i);
    assert.equal(P.gapOf(i), gapOf(i), 'перерыв ' + i);
    assert.equal(P.sizeOf(i), sizeOf(i), 'стая ' + i);
    for (const t of [0, 0.6, 3.3, 10, waveTime(i)]) { assert.equal(P.groupsIn(i, t), groupsIn(i, t)); assert.equal(P.summonsIn(i, t), summonsIn(i, t)); }
  }
  assert.equal(P.scoreOf({ waves: 3, kills: 40, bosses: 0, win: false }), scoreOf({ waves: 3, kills: 40, bosses: 0, win: false }));
  assert.deepEqual([waveTime(1), waveTime(15)], [20, 55]);
  assert.equal(waveEnd(WAVES), 603, 'весь забег — около десяти минут боя');
});

test('потолки: волны и враги по времени боя; стаи страницы в них укладываются', () => {
  assert.equal(wavesBy(0), 0);
  assert.equal(wavesBy(19), 0);
  assert.equal(wavesBy(20), 1);
  assert.equal(wavesBy(waveEnd(4)), 4);
  assert.equal(wavesBy(10000), WAVES);
  assert.equal(spawnsBy(0), 0);
  let prev = 0;
  for (let s = 0; s <= 700; s += 3.7) { const n = spawnsBy(s); assert.ok(n >= prev, 'не убывает'); prev = n; }
  // страница: стая i-й волны выходит на секунде first + k·gap, не больше sizeOf(i) врагов; босс зовёт подмогу по summon
  const P = pageRules();
  let t0 = 0, total = 0;
  for (let i = 1; i <= WAVES; i++) {
    const times = P.groupTimes(i);
    assert.equal(times.length, P.groupsIn(i, waveTime(i)), 'стай в волне ' + i);
    for (const t of times) { total += sizeOf(i); assert.ok(total <= spawnsBy(t0 + t), `волна ${i}, ${t} с`); }
    total += P.summonsIn(i, waveTime(i));
    t0 += waveTime(i);
    assert.ok(total <= spawnsBy(t0));
  }
  assert.equal(total, spawnsBy(waveEnd(WAVES)), 'потолок — ровно столько, сколько может выйти');
});

test('проверка забега: что можно и что нельзя', () => {
  const ok = (r) => assert.equal(checkRun(r), '', JSON.stringify(r));
  const bad = (r) => assert.notEqual(checkRun(r), '', JSON.stringify(r));
  ok({ waves: 0, kills: 0, bosses: 0, win: false, ms: 5000 });
  ok({ waves: 3, kills: 30, bosses: 0, win: false, ms: waveEnd(3) * 1000 + 4000 });
  bad({ waves: 4, kills: 30, bosses: 0, win: false, ms: waveEnd(3) * 1000 + 4000 }); // четыре волны за время трёх
  bad({ waves: 2, kills: spawnsBy(50) + 1, bosses: 0, win: false, ms: 50000 }); // врагов больше, чем вышло
  ok({ waves: 4, kills: 40, bosses: 1, win: false, ms: waveEnd(4) * 1000 + 9000 }); // босс 5-й волны
  bad({ waves: 3, kills: 40, bosses: 1, win: false, ms: waveEnd(3) * 1000 + 9000 }); // до 5-й не дошёл
  bad({ waves: 12, kills: 40, bosses: 3, win: false, ms: waveEnd(12) * 1000 }); // третий босс — только в 15-й
  bad({ waves: 14, kills: 400, bosses: 2, win: true, ms: waveEnd(14) * 1000 + 9000 }); // победа — только за 15 волн
  bad({ waves: 15, kills: 400, bosses: 3, win: true, ms: waveEnd(14) * 1000 }); // финального босса за 0 секунд не победить
  ok({ waves: 15, kills: 400, bosses: 3, win: true, ms: waveEnd(14) * 1000 + 20000 }); // победил финального босса раньше конца волны
  bad({ waves: 15, kills: 400, bosses: 2, win: false, ms: waveEnd(14) * 1000 + 20000 }); // без победы 15-я волна — до конца
  ok({ waves: 15, kills: 400, bosses: 2, win: false, ms: waveEnd(15) * 1000 });
  // финальный босс побеждён — это победа: третьего босса без неё в счёте не бывает
  bad({ waves: 15, kills: 400, bosses: 3, win: false, ms: waveEnd(15) * 1000 });
  bad({ waves: 14, kills: 400, bosses: 3, win: false, ms: waveEnd(14) * 1000 + 20000 });
  ok({ waves: 14, kills: 400, bosses: 2, win: false, ms: waveEnd(14) * 1000 + 20000 });
  bad({ waves: 2, kills: -1, bosses: 0, win: false, ms: 50000 });
  bad({ waves: 2.5, kills: 1, bosses: 0, win: false, ms: 50000 });
  bad({ waves: 1, kills: 1, bosses: 0, win: 'yes', ms: 50000 });
  bad({ waves: 1, kills: 1, bosses: 0, win: false, ms: MAX_MS + 1 });
  assert.equal(scoreOf({ waves: 15, kills: 400, bosses: 3, win: true }), 15 * SCORE.wave + 400 * SCORE.kill + 3 * SCORE.boss + SCORE.win);
});

test('опыт и «Неделя игр»: arena_play и arena_win — раз в день; Арена — в очках недели', () => {
  for (const k of ['arena_play', 'arena_win']) {
    assert.ok(RULES[k] && RULES[k].xp > 0 && RULES[k].xp <= 30, k);
    assert.equal(RULES[k].day, 1, k);
    assert.ok(src('levels-ui.js').includes(`['${k}', `), 'строка в таблице «За что сколько опыта»: ' + k);
    assert.ok(src('functions/_lib/levels-api.js').includes(`${k}: `), 'подпись в истории: ' + k);
  }
  const g = WEEK_GAMES.find((x) => x.id === 'arena');
  assert.ok(g && g.table === 'arena_days' && /\?1/.test(g.points) && /\?2/.test(g.points) && /\?1/.test(g.played));
  assert.ok(src('games/index.html').includes('href="/games/arena/"'), 'в списке игр');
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
const NOW = Date.UTC(2026, 11, 2, 10, 0); // 2 декабря, 12:00 по Киеву
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup() {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya'), ('s1', 'Чужой', 'stranger')");
  q("INSERT INTO friendships (a, b, status) VALUES ('f1', 'u1', 'accepted')");
  const given = [];
  const routes = makeArenaRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    lvGive: async (e, req, me, uid, items) => { given.push({ uid, items }); return { gained: items.length * 10 }; },
  });
  return { env, routes, given };
}
async function play(R, env, uid, t0, wait, mode, body) {
  const s = await at(t0, () => R['POST /games/arena/start']({ env, request: { body: { mode } }, me: { id: uid } }));
  assert.match(s.run, /^[0-9a-f]{32}$/);
  assert.equal(s.mode, mode === 'day' ? 'day' : 'free');
  const res = await at(t0 + wait, () => R['POST /games/arena/score']({ env, request: { body: { run: s.run, ...body } }, me: { id: uid } }));
  return { run: s.run, start: s, res };
}

test('забег: начало, счёт считает сервер, рекорды «Забега дня» и свободной игры, опыт, один раз на забег', async () => {
  const { env, routes: R, given } = setup();
  const empty = await at(NOW, () => R['GET /games/arena/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(empty), { day: '2026-12-02', today: { best: 0, free: 0, waves: 0, win: 0, games: 0 }, all: { best: 0, waves: 0, wins: 0, games: 0 }, board: [], friends: 1 });

  const ms = waveEnd(3) * 1000 + 5000;
  const a = await play(R, env, 'u1', NOW, ms + 60e3, 'day', { waves: 3, kills: 25, bosses: 0, win: false, ms });
  assert.equal(a.start.day, '2026-12-02', 'зерно «Забега дня» — день по Киеву');
  assert.equal(a.res.saved, true);
  assert.equal(a.res.score, scoreOf({ waves: 3, kills: 25, bosses: 0, win: false }));
  assert.deepEqual([a.res.today.best, a.res.today.free, a.res.today.waves, a.res.all.best], [325, 0, 3, 325]);
  assert.deepEqual(given.pop(), { uid: 'u1', items: [{ kind: 'arena_play', ref: '2026-12-02' }] });
  const again = await at(NOW + ms + 61e3, () => R['POST /games/arena/score']({ env, request: { body: { run: a.run, waves: 3, kills: 25, bosses: 0, win: false, ms } }, me: { id: 'u1' } }));
  assert.equal(again.status, 409, 'тот же забег второй раз');

  // свободная игра — свой рекорд дня; лучший за всё время — лучший из обоих
  const b = await play(R, env, 'u1', NOW + 900e3, ms + 60e3, 'free', { waves: 3, kills: 60, bosses: 0, win: false, ms });
  assert.deepEqual([b.res.today.best, b.res.today.free, b.res.all.best, b.res.today.games], [325, 360, 360, 2]);
  // погиб в первой волне — сохраняется, опыта нет
  const c = await play(R, env, 'u1', NOW + 1800e3, 20e3, 'day', { waves: 0, kills: 3, bosses: 0, win: false, ms: 12e3 });
  assert.equal(c.res.saved, true);
  assert.equal(given.length, 1, 'arena_play — только за пройденную волну');
  // победа
  const wms = waveEnd(14) * 1000 + 30e3;
  const w = await play(R, env, 'u1', NOW + 3600e3, wms + 300e3, 'day', { waves: 15, kills: 500, bosses: 3, win: true, ms: wms });
  assert.equal(w.res.score, scoreOf({ waves: 15, kills: 500, bosses: 3, win: true }));
  assert.deepEqual(given.pop().items, [{ kind: 'arena_play', ref: '2026-12-02' }, { kind: 'arena_win', ref: '2026-12-02' }]);
  assert.deepEqual([w.res.today.win, w.res.all.wins, w.res.today.waves], [1, 1, 15]);
});

test('проверки забега на сервере: чужой, время, потолки, режим', async () => {
  const { env, routes: R } = setup();
  const score = (t, body, uid = 'u1') => at(t, () => R['POST /games/arena/score']({ env, request: { body }, me: { id: uid } }));
  const start = (t, mode = 'day') => at(t, () => R['POST /games/arena/start']({ env, request: { body: { mode } }, me: { id: 'u1' } }));
  const s = await start(NOW);
  assert.equal((await score(NOW + 200e3, { run: s.run, waves: 1, kills: 5, bosses: 0, win: false, ms: 30e3 }, 's1')).status, 409, 'чужой');
  assert.equal((await score(NOW + 200e3, { run: 'a'.repeat(32), waves: 1, kills: 5, bosses: 0, win: false, ms: 30e3 })).status, 409, 'нет такого');
  // бой «шёл» дольше, чем прошло с начала (запас — 10 с)
  const s2 = await start(NOW);
  assert.equal((await score(NOW + 30e3, { run: s2.run, waves: 1, kills: 5, bosses: 0, win: false, ms: 60e3 })).status, 400);
  const s3 = await start(NOW);
  assert.equal((await score(NOW + 300e3, { run: s3.run, waves: 5, kills: 5, bosses: 0, win: false, ms: 60e3 })).status, 400, 'пять волн за минуту');
  const s4 = await start(NOW);
  assert.equal((await score(NOW + 300e3, { run: s4.run, waves: 1, kills: 999, bosses: 0, win: false, ms: 60e3 })).status, 400, 'врагов больше, чем вышло');
  // неизвестный режим — свободная игра
  const f = await start(NOW, 'cheat');
  assert.equal(f.mode, 'free');
});

test('лучшие «Забега дня» сегодня: я и друзья; свободная игра в список не попадает', async () => {
  const { env, routes: R } = setup();
  const ms = waveEnd(2) * 1000 + 3000;
  await play(R, env, 'u1', NOW, ms + 9e3, 'day', { waves: 2, kills: 10, bosses: 0, win: false, ms });
  await play(R, env, 'f1', NOW, ms + 9e3, 'free', { waves: 2, kills: 30, bosses: 0, win: false, ms });
  await play(R, env, 's1', NOW, ms + 9e3, 'day', { waves: 2, kills: 30, bosses: 0, win: false, ms });
  let top = await at(NOW + ms + 10e3, () => R['GET /games/arena/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(plain(top.board), [{ id: 'u1', username: 'Аня', handle: 'anya', score: 210, waves: 2, me: true }]);
  await play(R, env, 'f1', NOW + 100e3, ms + 9e3, 'day', { waves: 2, kills: 20, bosses: 0, win: false, ms });
  top = await at(NOW + 200e3, () => R['GET /games/arena/top']({ env, me: { id: 'u1' } }));
  assert.deepEqual(top.board.map((x) => [x.id, x.score]), [['f1', 220], ['u1', 210]]);
});
