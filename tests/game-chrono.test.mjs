// «Хронология»: набор дня, счёт, ответ один раз, гости без записи, опыт, серия и обложки. node --test tests/game-chrono.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { chronoOf, setOf, scoreOf, numberOf, nextDayAt, coverPick, coverQuery, makeChronoRoutes, CHRONO_N, CHRONO_MAX, LEVELS, maxOf, COVER_GETS } from '../functions/_lib/game-chrono.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { POOL, loadPool, riddleOf, SECRET_FROM } from '../functions/_lib/riddle.js';
import { ANSWERS_KEY, NO_KEY } from './answers-key.mjs';
import { blindId, loadOrderKey } from '../functions/_lib/answers.js';
import { createHash } from 'node:crypto';
if (ANSWERS_KEY) await loadPool({ ANSWERS_KEY }); // тайтлы и годы — в зашифрованных ответах (answers.js)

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
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const DAY = 864e5;
const NOW = Date.UTC(2026, 11, 3, 10); // 3 декабря 2026, 12:00 по Киеву — «Хронология» №3
const dayOf = (i) => new Date(Date.UTC(2026, 10, 26) + i * DAY).toISOString().slice(0, 10);
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
// id карточки на странице — непрозрачный (как на сервере: blindId от «chrono:день:место») → место в POOL; и верный порядок по id
const placeOf = async (env, day, ids) => { const m = new Map(); for (let i = 0; i < POOL.length; i++) m.set(await blindId(env, `chrono:${day}:${i}`), i); return ids.map((id) => m.get(id)); };
const pubSorted = async (env, day, ids) => { const p = await placeOf(env, day, ids), by = new Map(ids.map((id, k) => [id, p[k]])); return ids.slice().sort((a, b) => POOL[by.get(a)].y - POOL[by.get(b)].y); };
const sorted = (ids) => ids.slice().sort((a, b) => POOL[a].y - POOL[b].y);

function setup(users = {}) {
  const env = { DB: fakeD1(), ANSWERS_KEY }; // ключ — и для непрозрачных id карточек
  const given = [], asked = [];
  const routes = makeChronoRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    burst: () => 0, clientIp: () => '1.2.3.4',
    currentUser: async (e, req) => users[req && req.token] || null,
    lvGive: async (e, req, me, uid, items) => { given.push({ uid, items }); },
    cachedJson: async (url) => { asked.push(url); throw new Error('нет сети'); },
  });
  return { env, routes, given, asked };
}

test('набор дня: пять разных лет, разброс от 10 лет, не больше двух одного вида, без загадки дня и без двух прошлых дней', { skip: NO_KEY }, () => {
  assert.equal(numberOf('2026-11-26'), 1);
  assert.equal(numberOf('2026-12-03'), 8);
  assert.deepEqual(chronoOf('2026-12-03'), chronoOf('2026-12-03'), 'весь день — один и тот же набор');
  let prev = [], prev2 = [];
  for (let i = 0; i < 400; i++) {
    const d = dayOf(i), { n, ids } = chronoOf(d), set = setOf(ids), ys = set.map((x) => x.y);
    assert.equal(n, i + 1);
    assert.equal(new Set(ids).size, CHRONO_N, d);
    assert.equal(new Set(ys).size, CHRONO_N, `${d}: годы разные`);
    assert.ok(Math.max(...ys) - Math.min(...ys) >= 10, `${d}: от старого до нового — от 10 лет`);
    const kinds = {};
    set.forEach((x) => { kinds[x.t] = (kinds[x.t] || 0) + 1; });
    assert.ok(Object.values(kinds).every((k) => k <= 2), `${d}: одного вида не больше двух`);
    assert.ok(!ids.includes(POOL.indexOf(riddleOf(d).r)), `${d}: без сегодняшней загадки`);
    assert.ok(scoreOf(set, ids).score <= 4, `${d}: карточки перемешаны, а не почти по годам`);
    // внутри блока из 28 дней карточки двух прошлых дней не повторяются
    if (i % 28 >= 2) assert.ok(!ids.some((x) => prev.includes(x) || prev2.includes(x)), `${d}: без вчерашних карточек`);
    prev2 = prev; prev = ids;
  }
  // посчитанный «вперёд» день и потом более ранний — те же наборы, что и по порядку
  const later = JSON.stringify(chronoOf(dayOf(1000)));
  assert.deepEqual(chronoOf(dayOf(5)), chronoOf(dayOf(5)));
  assert.equal(JSON.stringify(chronoOf(dayOf(1000))), later);
  assert.notDeepEqual(chronoOf(dayOf(0)).ids, chronoOf(dayOf(1)).ids);
  // до запуска (проверки на тестовом сайте) — тоже набор, номер не больше нуля
  assert.equal(chronoOf('2026-11-26').ids.length, CHRONO_N);
  assert.ok(chronoOf('2026-11-25').n <= 0);
});

test('счёт: на своём месте плюс соседи по порядку, всего 9', { skip: NO_KEY }, () => {
  const ids = chronoOf('2026-12-03').ids, set = setOf(ids), right = sorted(ids);
  const best = scoreOf(set, right);
  assert.deepEqual([best.pos, best.pairs, best.score, best.max, best.perfect], [5, 4, 9, 9, true]);
  assert.deepEqual(best.right, right);
  const back = scoreOf(set, right.slice().reverse());
  assert.deepEqual([back.pos, back.pairs, back.score, back.perfect], [1, 0, 1, false], 'задом наперёд — на месте только средняя');
  const swap = [right[1], right[0], ...right.slice(2)];
  const s = scoreOf(set, swap);
  assert.deepEqual([s.pos, s.pairs, s.score], [3, 3, 6]);
  assert.deepEqual(s.ok, [false, false, true, true, true]);
  assert.equal(s.years[right[0]], POOL[right[0]].y);
  assert.equal(CHRONO_MAX, 9);
});

test('полночь по Киеву: зимой 22:00 UTC, летом 21:00 UTC', () => {
  assert.equal(new Date(nextDayAt(Date.UTC(2026, 11, 3, 10))).toISOString(), '2026-12-03T22:00:00.000Z');
  assert.equal(new Date(nextDayAt(Date.UTC(2026, 11, 3, 22, 0))).toISOString(), '2026-12-04T22:00:00.000Z');
  assert.equal(new Date(nextDayAt(Date.UTC(2027, 6, 1, 10))).toISOString(), '2027-07-01T21:00:00.000Z');
});

test('гость: набор без годов, ответ считается, но ничего не записывается и опыта нет', { skip: NO_KEY }, async () => {
  const { env, routes, given } = setup();
  const s = await at(NOW, () => routes['GET /games/chrono']({ env, request: {} }));
  assert.equal(s.day, '2026-12-03');
  assert.equal(s.n, 8);
  assert.equal(s.signed, false);
  assert.equal(s.result, null);
  assert.equal(s.items.length, CHRONO_N);
  assert.ok(s.items.every((x) => Object.keys(x).sort().join() === 'en,id,title,type'), 'у карточек нет года');
  assert.ok(!/"(y|year|years)"/.test(JSON.stringify(s)), 'годы до ответа не уходят');
  const order = await pubSorted(env, s.day, s.items.map((x) => x.id));
  const r = await at(NOW + 60e3, () => routes['POST /games/chrono']({ env, request: { body: { order, day: s.day } } }));
  assert.equal(r.saved, false);
  assert.equal(r.result.score, 9);
  assert.equal(r.result.perfect, true);
  assert.equal(Object.keys(r.result.years).length, CHRONO_N);
  assert.deepEqual(given, []);
  const t = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE name = 'chrono_days'").get();
  assert.ok(!t || env.DB.raw.prepare('SELECT COUNT(*) AS n FROM chrono_days').get().n === 0, 'гость ничего не пишет');
});

test('вошедший: ответ один раз в день, повтор — тот же итог, опыт за игру и за порядок без ошибок', { skip: NO_KEY }, async () => {
  const me = { id: 'u1' };
  const { env, routes, given } = setup({ t1: me });
  const req = (body) => ({ token: 't1', body });
  const s = await at(NOW, () => routes['GET /games/chrono']({ env, request: req() }));
  assert.equal(s.signed, true);
  assert.equal(s.result, null);
  const right = await pubSorted(env, s.day, s.items.map((x) => x.id));
  const wrong = [right[1], right[0], ...right.slice(2)];
  const r = await at(NOW + 60e3, () => routes['POST /games/chrono']({ env, request: req({ order: wrong, day: s.day }) }));
  assert.equal(r.saved, true);
  assert.equal(r.again, false);
  assert.equal(r.result.score, 6);
  assert.deepEqual(r.result.order, wrong);
  assert.deepEqual(given, [{ uid: 'u1', items: [{ kind: 'chrono', ref: '2026-12-03' }] }], 'не без ошибок — только опыт за игру');
  // второй ответ (уже верный) ничего не меняет: тот же итог, опыта больше нет
  const again = await at(NOW + 120e3, () => routes['POST /games/chrono']({ env, request: req({ order: right, day: s.day }) }));
  assert.equal(again.again, true);
  assert.equal(again.result.score, 6);
  assert.deepEqual(again.result.order, wrong);
  assert.equal(given.length, 1);
  const g = await at(NOW + 180e3, () => routes['GET /games/chrono']({ env, request: req() }));
  assert.equal(g.result.score, 6);
  assert.deepEqual(g.items.map((x) => x.id), s.items.map((x) => x.id), 'карточки — в том же порядке, что были');
  assert.equal(g.streak, 1);
  // завтра — без ошибок: опыт за игру и бонус, серия 2, вчерашний день в истории
  const s2 = await at(NOW + DAY, () => routes['GET /games/chrono']({ env, request: req() }));
  assert.equal(s2.n, 9);
  assert.equal(s2.result, null);
  const o2 = await pubSorted(env, s2.day, s2.items.map((x) => x.id));
  const r2 = await at(NOW + DAY, () => routes['POST /games/chrono']({ env, request: req({ order: o2 }) }));
  assert.equal(r2.result.perfect, true);
  assert.deepEqual(given[1], { uid: 'u1', items: [{ kind: 'chrono', ref: '2026-12-04' }, { kind: 'chrono_perfect', ref: '2026-12-04' }] });
  assert.equal(r2.streak, 2);
  assert.deepEqual(r2.history, [{ day: '2026-12-03', n: 8, score: 6, perfect: false, diff: 1, max: 9 }]);
  // пропустил день — серия заново
  const s4 = await at(NOW + 3 * DAY, () => routes['GET /games/chrono']({ env, request: req() }));
  assert.equal(s4.streak, 0);
  assert.equal(s4.history.length, 2);
});

test('вошедший: двойное нажатие — один итог и опыт один раз', { skip: NO_KEY }, async () => {
  const { env, routes, given } = setup({ t1: { id: 'u1' } });
  const s = await at(NOW, () => routes['GET /games/chrono']({ env, request: { token: 't1' } }));
  const order = s.items.map((x) => x.id);
  const [a, b] = await at(NOW, () => Promise.all([0, 1].map(() => routes['POST /games/chrono']({ env, request: { token: 't1', body: { order } } }))));
  assert.deepEqual([a.again, b.again].sort(), [false, true]);
  assert.equal(a.result.score, b.result.score);
  assert.equal(given.length, 1);
});

test('ответ: только все пять карточек дня; вчерашняя страница получает «обнови»', { skip: NO_KEY }, async () => {
  const { env, routes, given } = setup({ t1: { id: 'u1' }, tb: { id: 'u2', banned: 1 } });
  const s = await at(NOW, () => routes['GET /games/chrono']({ env, request: {} }));
  const ids = s.items.map((x) => x.id);
  const post = (body, token = 't1') => at(NOW, () => routes['POST /games/chrono']({ env, request: { token, body } }));
  assert.equal((await post({ order: ids.slice(0, 4) })).status, 400);
  assert.equal((await post({ order: [ids[0], ...ids.slice(0, 4)] })).status, 400, 'повтор карточки');
  const places = await placeOf(env, s.day, ids);
  const foreign = await blindId(env, `chrono:${s.day}:${POOL.findIndex((_, i) => !places.includes(i))}`);
  assert.equal((await post({ order: [foreign, ...ids.slice(1)] })).status, 400, 'чужая карточка');
  assert.equal((await post({ order: places })).status, 400, 'места в POOL вместо id не принимаются');
  assert.equal((await post({ order: 'abc' })).status, 400);
  assert.equal((await post({ order: ids, day: '2026-12-02' })).status, 409);
  assert.deepEqual(given, []);
  // заблокированный — как гость: счёт есть, записи нет
  const b = await post({ order: ids }, 'tb');
  assert.equal(b.saved, false);
  assert.equal(b.signed, false);
});

test('обложки: с IMDb того же вида и года; не нашлось или нет сети — без обложки', { skip: NO_KEY }, async () => {
  const img = (n) => `https://m.media-amazon.com/images/M/MV5B${n}@._V1_.jpg`;
  const doom = { id: 1, a: 'Doom', en: '', t: 'game', y: 2016 };
  const list = [
    { l: 'Doom', qid: 'videoGame', y: 1993, i: { imageUrl: img('old') } },
    { l: 'Doom', qid: 'movie', y: 2005, i: { imageUrl: img('film') } },
    { l: 'Doom', qid: 'videoGame', y: 2016, i: { imageUrl: img('new') } },
  ];
  assert.equal(coverPick(doom, list), img('new').replace('._V1_.jpg', '._V1_QL75_UX160_.jpg'));
  assert.equal(coverPick({ ...doom, y: 2018 }, list), img('new').replace('._V1_.jpg', '._V1_QL75_UX160_.jpg'), 'год на два в сторону — при том же названии (Minecraft на IMDb — 2009)');
  assert.equal(coverPick({ ...doom, y: 2010 }, list), '', 'другого года — нет');
  const dune = { id: 2, a: 'Дюна', en: 'Dune', t: 'movie', y: 2021 };
  assert.equal(coverPick(dune, [{ l: 'Dune: Part One', qid: 'movie', y: 2021, i: { imageUrl: img('dune') } }]), img('dune').replace('._V1_.jpg', '._V1_QL75_UX160_.jpg'));
  assert.equal(coverPick(dune, [{ l: 'Dune: Part One', qid: 'movie', y: 2022, i: { imageUrl: img('dune') } }]), '', 'другое название и другой год — нет');
  assert.equal(coverPick(dune, [{ l: 'Dune', qid: 'movie', y: 2021, i: { imageUrl: 'https://evil.example/x.jpg' } }]), '', 'картинка только с IMDb');
  const rdr = { id: 3, a: 'Red Dead Redemption 2', en: '', t: 'game', y: 2018 };
  assert.ok(coverPick(rdr, [{ l: 'Red Dead Redemption II', qid: 'videoGame', y: 2018, i: { imageUrl: img('rdr') } }]), 'II — это 2');
  assert.equal(coverQuery({ a: 'Брат', en: '' }), 'Brother');
  assert.equal(coverQuery({ a: 'Неизвестное', en: '' }), '', 'кириллицу IMDb не ищем');
  // маршрут: без сети — пусто (и игра работает без обложек)
  const { env, routes, asked } = setup();
  const r = await at(NOW, () => routes['GET /games/chrono/covers']({ env, request: {} }));
  assert.deepEqual(r.covers, {});
  assert.ok(asked.length >= 4 && asked.every((u) => u.startsWith('https://v3.sg.media-imdb.com/suggestion/x/')));
  // с ответами IMDb: у каждого своя обложка, запоминается на день
  const ids = chronoOf('2026-12-03').ids, set = setOf(ids);
  let calls = 0;
  const kindOf = { game: 'videoGame', movie: 'movie', series: 'tvSeries', anime: 'tvSeries' };
  const ok = makeChronoRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }),
    cachedJson: async (url) => {
      calls++;
      const x = set.find((it) => url.includes(encodeURIComponent(coverQuery(it).toLowerCase())));
      return { d: x ? [{ l: coverQuery(x), qid: kindOf[x.t], y: x.y, i: { imageUrl: img('c' + x.id) } }] : [] };
    },
  });
  const c = await at(NOW, () => ok['GET /games/chrono/covers']({ env, request: {} }));
  assert.deepEqual(Object.keys(c.covers).sort(), (await Promise.all(set.filter((x) => coverQuery(x)).map((x) => blindId(env, 'chrono:2026-12-03:' + x.id)))).sort(), 'обложки — по тем же id, что у карточек');
  const before = calls;
  await at(NOW, () => ok['GET /games/chrono/covers']({ env, request: {} }));
  assert.equal(calls, before, 'второй раз за день — из памяти');
});

// ---------- сложность ----------
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const pageDesc = (f) => JSON.parse('[' + /const DESC = \[([^\]]*)\]/.exec(src(f))[1].replace(/'/g, '"') + ']');

test('сложность: «Дефолтный» — прежний набор; у каждой свой набор дня — больше карточек и годы ближе', { skip: NO_KEY }, () => {
  assert.equal(LEVELS.length, DIFF.length);
  assert.deepEqual(LEVELS.map((l) => l.n), [4, 5, 6, 7, 8]);
  assert.deepEqual(LEVELS.map((l) => maxOf(l.n)), [7, 9, 11, 13, 15]);
  assert.equal(LEVELS[1].n, CHRONO_N);
  pageDesc('games/chrono/app.js').forEach((t, d) => assert.ok(t.startsWith(LEVELS[d].n + ' '), `подпись «${t}»: карточек — ${LEVELS[d].n}`));
  assert.ok(src('games/chrono/index.html').indexOf('/games/diff.js') < src('games/chrono/index.html').indexOf('/games/chrono/app.js'), 'diff.js — раньше app.js');
  const spans = LEVELS.map(() => 0);
  for (let d = 0; d < LEVELS.length; d++) {
    const L = LEVELS[d];
    let prev = [], prev2 = [];
    for (let i = 0; i < 400; i++) {
      const day = dayOf(i), { ids } = chronoOf(day, d), set = setOf(ids), ys = set.map((x) => x.y).sort((a, b) => a - b);
      if (d === 1) assert.deepEqual(ids, chronoOf(day).ids, `${day}: «Дефолтный» — тот же набор, что без сложности`);
      assert.equal(new Set(ids).size, L.n, `${DIFF[d].id} ${day}: карточек`);
      assert.equal(new Set(ys).size, L.n, `${DIFF[d].id} ${day}: годы разные`);
      for (let k = 1; k < ys.length; k++) assert.ok(ys[k] - ys[k - 1] >= L.gap, `${DIFF[d].id} ${day}: годы не ближе ${L.gap}`);
      const span = ys[ys.length - 1] - ys[0];
      assert.ok(span >= L.span && (!L.within || span <= L.within), `${DIFF[d].id} ${day}: разброс лет ${span}`);
      const kinds = {};
      set.forEach((x) => { kinds[x.t] = (kinds[x.t] || 0) + 1; });
      assert.ok(Object.values(kinds).every((k) => k <= L.kind), `${DIFF[d].id} ${day}: одного вида не больше ${L.kind}`);
      assert.ok(!ids.includes(POOL.indexOf(riddleOf(day).r)), `${DIFF[d].id} ${day}: без загадки дня`);
      assert.ok(scoreOf(set, ids).score <= L.start, `${DIFF[d].id} ${day}: перемешаны`);
      if (i % 28 >= 2) assert.ok(!ids.some((x) => prev.includes(x) || prev2.includes(x)), `${DIFF[d].id} ${day}: без карточек двух прошлых дней`);
      prev2 = prev; prev = ids;
      spans[d] += span;
    }
  }
  // в среднем: «Казуальный» — годы дальше всего, дальше — всё ближе
  for (let d = 2; d < LEVELS.length; d++) assert.ok(spans[d] < spans[d - 1], `${DIFF[d].id}: годы ближе, чем у ${DIFF[d - 1].id}`);
  assert.notDeepEqual(chronoOf('2026-12-03', 2).ids, chronoOf('2026-12-03', 3).ids.slice(0, 6), 'наборы сложностей разные');
  const best = scoreOf(setOf(chronoOf('2026-12-03', 4).ids), sorted(chronoOf('2026-12-03', 4).ids));
  assert.deepEqual([best.score, best.max, best.perfect], [15, 15, true], 'счёт из 2n − 1');
});

test('сложность на сервере: набор по ?d=, ответ запоминает сложность до конца дня; «Казуальный» — без опыта и серии', { skip: NO_KEY }, async () => {
  const { env, routes, given } = setup({ t1: { id: 'u1' }, t2: { id: 'u2' } });
  const get = (token, d) => at(NOW, () => routes['GET /games/chrono']({ env, request: { token, url: 'https://casualhub.test/api/games/chrono' + (d == null ? '' : '?d=' + d) } }));
  const post = (token, body, t = NOW) => at(t, () => routes['POST /games/chrono']({ env, request: { token, body } }));
  let s = await get('t1', 4);
  assert.deepEqual([s.diff, s.size, s.max, s.items.length, s.lock, s.levels.length], [4, 8, 15, 8, false, 5]);
  assert.deepEqual(await placeOf(env, s.day, s.items.map((x) => x.id)), chronoOf('2026-12-03', 4).ids);
  assert.ok(!/"(y|year|years)"/.test(JSON.stringify(s)), 'годы до ответа не уходят');
  assert.deepEqual([(await get('t1', 'x')).diff, (await get('t1', 9)).diff, (await get(null)).diff], [1, 1, 1], 'чужое и пустое — «Дефолтный»');
  // порядок другой сложности — 400; ответ на «Хардкорщике» — счёт из 15, опыт
  assert.equal((await post('t1', { order: s.items.map((x) => x.id), day: s.day, diff: 1 })).status, 400);
  const r = await post('t1', { order: await pubSorted(env, s.day, s.items.map((x) => x.id)), day: s.day, diff: 4 });
  assert.deepEqual([r.saved, r.again, r.diff, r.lock, r.result.score, r.result.max, r.result.perfect], [true, false, 4, true, 15, 15, true]);
  assert.deepEqual(given, [{ uid: 'u1', items: [{ kind: 'chrono', ref: '2026-12-03' }, { kind: 'chrono_perfect', ref: '2026-12-03' }] }]);
  assert.equal(env.DB.raw.prepare("SELECT diff FROM chrono_days WHERE user_id = 'u1'").get().diff, 4);
  // сменить сложность до конца дня нельзя: и набор, и новый ответ — тот, что записан
  s = await get('t1', 0);
  assert.deepEqual([s.diff, s.lock, s.size, s.result && s.result.score], [4, true, 8, 15]);
  const d0 = await Promise.all(chronoOf('2026-12-03', 0).ids.map((i) => blindId(env, 'chrono:2026-12-03:' + i)));
  const again = await post('t1', { order: d0, day: s.day, diff: 0 });
  assert.deepEqual([again.again, again.diff, again.result.max], [true, 4, 15]);
  assert.equal(given.length, 1);
  // «Казуальный»: ответ записан (день сыгран), но без опыта, серии; в прошлых днях — с его сложностью
  const c = await post('t2', { order: await pubSorted(env, '2026-12-03', d0), day: '2026-12-03', diff: 0 });
  assert.deepEqual([c.saved, c.diff, c.result.max, c.result.perfect, c.streak], [true, 0, 7, true, 0]);
  assert.equal(given.length, 1, 'на «Казуальном» опыта нет');
  const next = await at(NOW + DAY, () => routes['GET /games/chrono']({ env, request: { token: 't2' } }));
  assert.deepEqual([next.streak, next.history], [0, [{ day: '2026-12-03', n: 8, score: 7, perfect: true, diff: 0, max: 7 }]]);
  // гость: ответ на выбранной сложности, с годами, без записи
  const g = await post(null, { order: d0, day: '2026-12-03', diff: 0 });
  assert.deepEqual([g.signed, g.saved, g.diff, g.lock, g.result.max, Object.keys(g.result.years).length], [false, false, 0, true, 7, 4]);
});

test('обложки по сложности: свой набор; у восьми карточек — не больше COVER_GETS запросов к IMDb', { skip: NO_KEY }, async () => {
  let calls = 0;
  const R = makeChronoRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }),
    cachedJson: async () => { calls++; return { d: [] }; }, // IMDb ничего не находит — у каждой карточки два запроса
  });
  const env = { DB: fakeD1(), ANSWERS_KEY };
  const covers = (t, d) => at(t, () => R['GET /games/chrono/covers']({ env, request: { url: 'https://casualhub.test/api/games/chrono/covers?d=' + d } }));
  const named = (day, d) => setOf(chronoOf(day, d).ids).filter((x) => coverQuery(x)).length;
  await covers(NOW, 0);
  assert.equal(calls, named('2026-12-03', 0) * 2, '«Казуальный»: по два запроса на карточку');
  calls = 0;
  await covers(NOW, 0);
  assert.equal(calls, 0, 'второй раз — из памяти');
  // день, когда у всех восьми карточек «Хардкорщика» есть английское название: запросов было бы 16
  let k = 0;
  while (named(dayOf(k), 4) < 8) k++;
  const t = Date.UTC(2026, 10, 26, 10) + k * DAY;
  calls = 0;
  await covers(t, 4);
  assert.equal(calls, COVER_GETS, '«Хардкорщик»: не больше COVER_GETS');
  calls = 0;
  await covers(t, 4);
  assert.equal(calls, COVER_GETS, 'не все карточки спрошены — набор не запоминается, следующий запрос спросит ещё раз');
  assert.ok(COVER_GETS * 3 + 2 <= 50, 'с чтением и записью кэша — в пределах 50 подзапросов');
});

test('id карточек — непрозрачные: не место в POOL, одни и те же весь день, на другой день и с другим ключом — другие', { skip: NO_KEY }, async () => {
  const { env, routes } = setup();
  const a = await at(NOW, () => routes['GET /games/chrono']({ env, request: {} }));
  const b = await at(NOW + 36e5, () => routes['GET /games/chrono']({ env, request: {} }));
  assert.deepEqual(b.items.map((x) => x.id), a.items.map((x) => x.id), 'весь день — те же');
  assert.ok(a.items.every((x) => /^[\w-]{12}$/.test(x.id)), 'строка base64url, а не число');
  const places = chronoOf(a.day).ids;
  assert.deepEqual(await placeOf(env, a.day, a.items.map((x) => x.id)), places, 'за id — карточки набора дня');
  assert.ok(!a.items.some((x) => places.includes(x.id) || places.map(String).includes(x.id)), 'место в POOL не видно');
  const i = places[0];
  assert.notEqual(await blindId(env, `chrono:2026-12-04:${i}`), a.items[0].id, 'тот же тайтл назавтра — другой id');
  assert.notEqual(await blindId({ ANSWERS_KEY: 'другой ключ' }, `chrono:${a.day}:${i}`), a.items[0].id, 'id зависит от ключа');
  await assert.rejects(() => blindId({}, 'chrono:x:1'), /ANSWERS_KEY/, 'без ключа — ошибка, а не id без секрета');
});

// старый список тайтлов утёк: по открытому зерну из него и набора дня вычислялась бы загадка дня (её в наборе нет). Дни до
// SECRET_FROM — как раньше (хеш — снимок старого кода), с него — случай по ключу ответов
const daysFrom = (from, to) => { const out = []; for (let t = Date.parse(from + 'T12:00:00Z'); t <= Date.parse(to + 'T12:00:00Z'); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

test('«Хронология»: до SECRET_FROM — как раньше, с него — по ключу ответов', { skip: NO_KEY }, async () => {
  const PAST = daysFrom('2026-11-26', '2026-12-04'), NEXT = daysFrom(SECRET_FROM, '2027-01-31');
  const sets = (list) => [0, 1, 2, 3, 4].map((x) => list.map((d) => chronoOf(d, x).ids));
  const next = sets(NEXT);
  assert.equal(digest(sets(PAST)), '377b7c5d35e34691', 'прошлые дни не поменялись');
  assert.notEqual(digest(next), '5856319c5b014a0f', 'будущие дни — не открытым зерном');
  await loadOrderKey({ ANSWERS_KEY: 'чужой ключ' });
  try {
    assert.equal(digest(sets(PAST)), '377b7c5d35e34691', 'прошлые дни от ключа не зависят');
    assert.notDeepEqual(sets(NEXT), next, 'будущие дни зависят от ключа');
  } finally { await loadOrderKey({ ANSWERS_KEY }); }
  assert.deepEqual(sets(NEXT), next, 'вернули ключ — вернулся и порядок');
});
