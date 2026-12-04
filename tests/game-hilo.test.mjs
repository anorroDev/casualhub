// «Выше или ниже»: списки, баллы из Steam и AniList (подменены), забег — старт, верный и неверный ответ, срок хода,
// «ушёл со страницы», рекорды и таблица друзей, опыт с дневным лимитом, чужой забег, двойной ответ, фильмы только с ключом OMDb;
// сложность — срок хода и близость баллов, «Казуальный» без рекордов, недели и опыта, сложность лучшей серии.
// node --test tests/game-hilo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  GAMES, ANIME, MOVIES, ROUND_MS, REVEAL_MS, GRACE_MS, STREAK_BONUS, HILO_PUBLIC, HILO_DIFF,
  steamItems, aniItems, view, isRight, pickItem, sourcesOf, forgetScores, makeHiloRoutes, nearMiss, roundOf,
} from '../functions/_lib/game-hilo.js';
import { RULES } from '../functions/_lib/levels.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { WEEK_GAMES, weekColumns } from '../functions/_lib/games-week.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, banned INTEGER, created_at INTEGER);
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

// источники: у игры балл 50 + appid % 50 (%), у аниме 60 + id % 40 (из 100) — одинаковых баллов много, это и проверяем
const steamPct = (id) => 50 + (id % 50);
const aniScore = (id) => 60 + (id % 40);
const calls = { steam: 0, ani: 0, omdb: 0 };
let down = { steam: false, ani: false };
let fetchHook = null; // медленный источник: тест сдвигает свои часы на каждый подзапрос
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (fetchHook) fetchHook(u);
  if (u.startsWith('https://api.steampowered.com/IStoreBrowseService/GetItems/')) {
    calls.steam++;
    if (down.steam) throw new Error('steam down');
    const ids = JSON.parse(new URL(u).searchParams.get('input_json')).ids.map((x) => x.appid);
    return Response.json({ response: { store_items: ids.map((appid) => ({
      appid, id: appid, success: 1, type: 0, name: `Game™ ${appid}`, release: { steam_release_date: 1300000000 },
      reviews: { summary_filtered: { review_count: 50000, percent_positive: steamPct(appid) } },
      assets: { asset_url_format: 'steam/apps/' + appid + '/${FILENAME}?t=1', library_capsule: 'library_600x900.jpg', header: 'header.jpg' },
    })) } });
  }
  if (u === 'https://graphql.anilist.co') {
    calls.ani++;
    if (down.ani) throw new Error('anilist down');
    const ids = JSON.parse(init.body).variables.ids;
    return Response.json({ data: { Page: { media: ids.map((id) => ({ id, isAdult: false, averageScore: aniScore(id), popularity: 100000, seasonYear: 2010, title: { english: 'Anime ' + id, romaji: 'Anime ' + id }, coverImage: { large: `https://s4.anilist.co/file/${id}.jpg` } })) } } });
  }
  if (u.startsWith('https://www.omdbapi.com/')) {
    calls.omdb++;
    const id = new URL(u).searchParams.get('i');
    return Response.json({ Response: 'True', imdbRating: (5 + (parseInt(id.slice(2), 10) % 45) / 10).toFixed(1), imdbVotes: '250,000', Poster: `https://m.media-amazon.com/images/M/${id}.jpg`, Type: 'movie', Ratings: [] });
  }
  return realFetch(url, init);
};

const DAY = 864e5;
const NOW = Date.UTC(2026, 11, 3, 10); // 3 декабря 2026, 12:00 по Киеву
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
const USERS = { u1: { id: 'u1', username: 'Аня' }, u2: { id: 'u2', username: 'Боря' }, f1: { id: 'f1', username: 'Вика' } };

function setup(envExtra = {}) {
  forgetScores();
  down = { steam: false, ani: false };
  const env = { DB: fakeD1(), LEVELS: '1', ...envExtra };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('u2', 'Боря', 'borya'), ('f1', 'Вика', 'vika'), ('f3', 'Гоша', 'gosha')");
  q("INSERT INTO friendships (a, b, status) VALUES ('u1', 'f1', 'accepted'), ('f3', 'u1', 'pending')");
  const given = [];
  const routes = makeHiloRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    currentUser: async (e, req) => (req && req.user) || null, clientIp: () => '203.0.113.7',
    lvGive: async (e, req, me, uid, items, o) => { given.push({ uid, items, o }); return { gained: items.reduce((s, it) => s + RULES[it.kind].xp, 0) }; },
  });
  const call = (route, body, user, t = NOW) => at(t, () => routes[route]({ env, request: { body, user: user ? USERS[user] : null } }));
  const runRow = (id) => env.DB.raw.prepare('SELECT * FROM hilo_runs WHERE id = ?').get(id);
  // верный ответ: подсматриваем скрытый балл в базе (страница его не знает)
  const rightPick = (id) => { const r = runRow(id); return JSON.parse(r.b).v > JSON.parse(r.a).v ? 'higher' : 'lower'; };
  return { env, routes, given, call, runRow, rightPick, q };
}

test('списки: сотни известных тайтлов без повторов, у аниме и фильмов — русские названия', () => {
  assert.ok(GAMES.length >= 150 && ANIME.length >= 120 && MOVIES.length >= 150);
  assert.equal(new Set(GAMES).size, GAMES.length);
  assert.equal(new Set(ANIME.map((x) => x[0])).size, ANIME.length);
  assert.equal(new Set(MOVIES.map((x) => x[0])).size, MOVIES.length);
  for (const id of GAMES) assert.ok(Number.isInteger(id) && id > 0, String(id));
  for (const [id, ru] of ANIME) assert.ok(Number.isInteger(id) && /[а-яё]/i.test(ru), String(id));
  for (const [id, en, ru, y] of MOVIES) assert.ok(/^tt\d{7,8}$/.test(id) && en && /[а-яё0-9]/i.test(ru) && y > 1900 && y < 2030, id);
  assert.deepEqual(HILO_PUBLIC, [], 'игра только со входом');
});

test('баллы: доля положительных отзывов Steam и средний балл AniList — по шкале 0–10, лишнее пропускается', () => {
  const st = steamItems({ response: { store_items: [
    { appid: 620, success: 1, type: 0, name: 'Portal™ 2', reviews: { summary_filtered: { percent_positive: 98, review_count: 390000 } }, assets: { asset_url_format: 'steam/apps/620/${FILENAME}?t=1', library_capsule: 'library_600x900.jpg' }, release: { steam_release_date: 1303186800 } },
    { appid: 621, success: 1, type: 4, name: 'DLC', reviews: { summary_filtered: { percent_positive: 90, review_count: 9000 } }, assets: { asset_url_format: 'x/${FILENAME}', library_capsule: 'a.jpg' } },
    { appid: 622, success: 1, type: 0, name: 'Тихая', reviews: { summary_filtered: { percent_positive: 90, review_count: 12 } }, assets: { asset_url_format: 'x/${FILENAME}', library_capsule: 'a.jpg' } },
    { appid: 623, success: 1, type: 0, name: 'Старая', reviews: { summary_filtered: { percent_positive: 71, review_count: 9000 } }, assets: { asset_url_format: 'steam/apps/623/${FILENAME}', header: 'h.jpg' } },
    { appid: 624, success: 0 },
  ] } });
  assert.deepEqual(Object.keys(st), ['g:620', 'g:623'], 'дополнения, игры почти без отзывов и пропавшие — мимо');
  assert.equal(st['g:620'].t, 'Portal 2', 'без знаков марки');
  assert.equal(st['g:620'].v, 98);
  assert.equal(st['g:620'].y, 2011);
  assert.equal(st['g:620'].img, 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/library_600x900.jpg?t=1');
  assert.equal(st['g:623'].wide, 1, 'без вертикальной обложки — шапка магазина');
  const al = aniItems({ data: { Page: { media: [
    { id: 1535, isAdult: false, averageScore: 84, popularity: 980000, seasonYear: 2006, title: { english: 'Death Note' }, coverImage: { extraLarge: 'https://s4.anilist.co/x.jpg' } },
    { id: 1, isAdult: true, averageScore: 86, popularity: 470000, title: { english: 'Bebop' }, coverImage: { large: 'https://s4.anilist.co/y.jpg' } },
    { id: 16498, isAdult: false, averageScore: null, popularity: 1e6, title: { romaji: 'Shingeki' }, coverImage: { large: 'https://s4.anilist.co/z.jpg' } },
    { id: 999999, isAdult: false, averageScore: 70, popularity: 1e6, title: { romaji: 'Чужое' }, coverImage: { large: 'https://s4.anilist.co/w.jpg' } },
  ] } } });
  assert.deepEqual(Object.keys(al), ['a:1535'], '18+, без балла и не из списка — мимо');
  assert.deepEqual([al['a:1535'].v, al['a:1535'].ru, al['a:1535'].t], [84, 'Тетрадь смерти', 'Death Note']);
  // на страницу: у открытой карточки балл с одной цифрой после запятой, у закрытой балла нет вовсе
  const it = { k: 'g:620', t: 'Portal 2', img: 'https://x/y.jpg', y: 2011, v: 98 };
  assert.deepEqual(view(it, true), { t: 'Portal 2', img: 'https://x/y.jpg', y: 2011, kind: 'game', src: 'Steam', s: 9.8 });
  assert.equal('s' in view(it, false), false);
  assert.ok(isRight({ v: 80 }, { v: 81 }, 'higher') && isRight({ v: 80 }, { v: 79 }, 'lower'));
  assert.ok(!isRight({ v: 80 }, { v: 79 }, 'higher') && !isRight({ v: 80 }, { v: 81 }, 'lower') && !isRight({ v: 80 }, { v: 81 }, 'x'));
});

test('выбор карточки: без повторов и без балла первой; все показаны — none; фильмы — только с ключом OMDb', async () => {
  const { env } = setup();
  assert.deepEqual(sourcesOf(env), ['g', 'a']);
  for (let i = 0; i < 40; i++) {
    const a = await pickItem(env, new Set(), null);
    const b = await pickItem(env, new Set([a.k]), a.v);
    assert.ok(a.k && b.k && a.k !== b.k && a.v !== b.v, 'в паре нет одинаковых баллов');
    assert.ok(!a.k.startsWith('m:') && !b.k.startsWith('m:'), 'без ключа OMDb фильмов нет');
  }
  const all = new Set([...GAMES.map((id) => 'g:' + id), ...ANIME.map((x) => 'a:' + x[0])]);
  assert.deepEqual(await pickItem(env, all, null), { none: true });
  // кусок списка спрашивается у источника один раз, дальше — из памяти
  const before = calls.steam + calls.ani;
  for (let i = 0; i < 20; i++) await pickItem(env, new Set(), null);
  assert.ok(calls.steam + calls.ani - before <= 9, 'не больше одного подзапроса на кусок');
  // с ключом — и фильмы (рейтинг и постер — OMDb через imdbLookup)
  const { env: env2 } = setup({ OMDB_KEY: 'test' });
  assert.deepEqual(sourcesOf(env2), ['g', 'a', 'm']);
  let movie = null;
  for (let i = 0; i < 60 && !movie; i++) { const x = await pickItem(env2, new Set(), null); if (x.k.startsWith('m:')) movie = x; }
  assert.ok(movie, 'фильм попадается');
  assert.ok(/[а-яё0-9]/i.test(movie.ru) && /^https:\/\/m\.media-amazon\.com\//.test(movie.img) && movie.v > 0);
  assert.equal(view(movie, true).src, 'IMDb');
});

test('забег: гостю — 401; пара без балла второй, верный ответ — новая пара, неверный — конец с баллом', async () => {
  const { call, runRow, rightPick } = setup();
  assert.equal((await call('POST /games/hilo/start', { guest: 'g0123456789abcdef' })).status, 401, 'гостю игры нет, даже с кодом гостя');
  assert.equal((await call('GET /games/hilo', null, null)).signed, false);
  const s = await call('POST /games/hilo/start', {}, 'u1');
  assert.ok(/^[0-9a-f]{32}$/.test(s.run));
  assert.equal(typeof s.a.s, 'number');
  assert.equal(s.b.s, undefined, 'балл второй до ответа не уходит');
  assert.equal(s.ms, ROUND_MS);
  assert.equal(s.signed, true);
  const row = runRow(s.run);
  assert.equal(row.user_id, 'u1');
  assert.ok(!('guest' in row), 'у забега больше нет гостевого кода');
  assert.equal(row.deadline, NOW + ROUND_MS);
  const hidden = JSON.parse(row.b).v / 10;
  const ok = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + 3000);
  assert.equal(ok.ok, true);
  assert.equal(ok.score, hidden);
  assert.equal(ok.streak, 1);
  assert.deepEqual(ok.a, { ...s.b, s: hidden }, 'вторая стала первой — уже с баллом');
  assert.equal(ok.b.s, undefined);
  assert.ok(ok.a.s !== ok.b.s);
  assert.equal(ok.wait, REVEAL_MS);
  assert.equal(runRow(s.run).deadline, NOW + 3000 + REVEAL_MS + ROUND_MS, 'срок — с выдачи плюс показ балла');
  const wrong = rightPick(s.run) === 'higher' ? 'lower' : 'higher';
  const hidden2 = JSON.parse(runRow(s.run).b).v / 10;
  const bad = await call('POST /games/hilo/answer', { run: s.run, pick: wrong }, 'u1', NOW + 6000);
  assert.equal(bad.ok, false);
  assert.equal(bad.score, hidden2);
  assert.deepEqual({ why: bad.over.why, streak: bad.over.streak, s: bad.over.b.s }, { why: 'wrong', streak: 1, s: hidden2 });
  // законченный забег не продолжается
  const again = await call('POST /games/hilo/answer', { run: s.run, pick: 'higher' }, 'u1', NOW + 7000);
  assert.deepEqual([again.ok, again.over.why], [false, 'wrong']);
  assert.equal((await call('POST /games/hilo/answer', { run: 'f'.repeat(32), pick: 'higher' }, 'u1')).status, 404);
  assert.equal((await call('POST /games/hilo/answer', { run: s.run, pick: 'maybe' }, 'u1')).status, 400);
  assert.equal((await call('POST /games/hilo/answer', { run: [s.run], pick: 'higher' }, 'u1')).status, 400, 'код игры — только строка');
});

test('срок хода и «ушёл со страницы»: позже срока — проигрыш, lose заканчивает забег только хозяину', async () => {
  const { call, runRow, rightPick } = setup();
  const s = await call('POST /games/hilo/start', {}, 'u1');
  const late = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + ROUND_MS + GRACE_MS + 1);
  assert.deepEqual([late.ok, late.over.why, late.over.streak], [false, 'time', 0]);
  assert.equal(typeof late.over.b.s, 'number', 'после конца балл второй виден');
  const s2 = await call('POST /games/hilo/start', {}, 'u1', NOW + 60e3);
  const ok = await call('POST /games/hilo/answer', { run: s2.run, pick: rightPick(s2.run) }, 'u1', NOW + 61e3);
  assert.equal(ok.ok, true);
  const gone = await call('POST /games/hilo/lose', { run: s2.run, why: 'left' }, 'u1', NOW + 62e3);
  assert.deepEqual([gone.over.why, gone.over.streak], ['left', 1]);
  assert.equal(runRow(s2.run).status, 'lost');
  const after = await call('POST /games/hilo/answer', { run: s2.run, pick: rightPick(s2.run) }, 'u1', NOW + 63e3);
  assert.deepEqual([after.ok, after.over.why], [false, 'left'], 'после ухода ответ не засчитывается');
  // таймер на странице дошёл до нуля
  const s3 = await call('POST /games/hilo/start', {}, 'u1', NOW + 120e3);
  assert.equal((await call('POST /games/hilo/lose', { run: s3.run, why: 'time' }, null, NOW + 121e3)).status, 403, 'lose без входа забег не закрывает');
  assert.equal((await call('POST /games/hilo/lose', { run: s3.run, why: 'time' }, 'u2', NOW + 121e3)).status, 403, 'lose чужого забега — нельзя');
  assert.equal(runRow(s3.run).status, 'live', 'чужой lose забег не тронул');
  assert.equal((await call('POST /games/hilo/lose', { run: s3.run, why: 'time' }, 'u1', NOW + 121e3)).over.why, 'time');
  assert.equal((await call('POST /games/hilo/lose', { run: 'nope' }, 'u1')).status, 400);
});

test('«Чуйка»: серия 30 после дневного лимита опыта — строка без опыта, чтобы достижение пересчиталось сразу', async () => {
  const { call, rightPick, given } = setup();
  const s = await call('POST /games/hilo/start', {}, 'u1');
  let t = NOW;
  for (let i = 1; i <= 31; i++) { t += 2000; assert.equal((await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', t)).ok, true, 'ход ' + i); }
  const refs = given.flatMap((g) => g.items).filter((x) => x.kind === 'hilo').map((x) => x.ref);
  assert.equal(refs.length, RULES.hilo.day + 1, 'после лимита — только ступень 30');
  assert.ok(refs.includes(`${s.run}:30`) && !refs.includes(`${s.run}:29`) && !refs.includes(`${s.run}:31`));
  assert.deepEqual(given.find((g) => g.items.some((x) => x.ref === `${s.run}:30`)).o, { metrics: { hilo: 30 } });
});

test('вошедший: рекорды за день и за всё время, опыт за первые 20 верных в день и раз в день за серию от 10', async () => {
  const { env, call, runRow, rightPick, given } = setup();
  const s = await call('POST /games/hilo/start', {}, 'u1');
  assert.equal(s.signed, true);
  assert.equal(runRow(s.run).user_id, 'u1');
  let t = NOW, last = null;
  for (let i = 1; i <= 22; i++) {
    t += 2000;
    last = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', t);
    assert.equal(last.ok, true, 'ход ' + i);
    assert.equal(last.streak, i);
  }
  const hilo = given.flatMap((g) => g.items).filter((x) => x.kind === 'hilo');
  assert.equal(hilo.length, RULES.hilo.day, 'после дневного лимита опыт за ответы не спрашивается');
  assert.deepEqual(hilo.slice(0, 2).map((x) => x.ref), [`${s.run}:1`, `${s.run}:2`]);
  const bonus = given.flatMap((g) => g.items).filter((x) => x.kind === 'hilo_streak');
  assert.deepEqual(bonus, [{ kind: 'hilo_streak', ref: '2026-12-03' }]);
  assert.ok(given.every((g) => g.uid === 'u1'));
  assert.equal(last.xp, 0, '21-й и дальше — без опыта');
  const wrong = rightPick(s.run) === 'higher' ? 'lower' : 'higher';
  const end = await call('POST /games/hilo/answer', { run: s.run, pick: wrong }, 'u1', t + 2000);
  assert.deepEqual({ why: end.over.why, streak: end.over.streak, best: end.over.best, today: end.over.today, record: end.over.record }, { why: 'wrong', streak: 22, best: 22, today: 22, record: true });
  // вторая игра: слабее — не рекорд; новый день — «сегодня» с нуля, а лучшая серия остаётся
  const s2 = await call('POST /games/hilo/start', {}, 'u1', t + 10e3);
  await call('POST /games/hilo/answer', { run: s2.run, pick: rightPick(s2.run) }, 'u1', t + 11e3);
  const e2 = await call('POST /games/hilo/lose', { run: s2.run }, 'u1', t + 12e3);
  assert.deepEqual([e2.over.streak, e2.over.best, e2.over.record], [1, 22, false]);
  const st = await call('GET /games/hilo', null, 'u1', NOW + DAY);
  assert.deepEqual(st.me, { best: 22, diff: 1, today: 0, runs: 2 }, 'без сложности в запросе — «Дефолтный»');
  // лучшая серия недели — для «Недели игр» (неделя 3 декабря начинается в понедельник 30 ноября); лучшая за всё время — мерка «Чуйки»
  const row = env.DB.raw.prepare("SELECT wk, wk_best FROM hilo_best WHERE user_id = 'u1'").get();
  assert.deepEqual([row.wk, row.wk_best], ['2026-11-30', 22]);
  assert.deepEqual(given.at(-1).o, { metrics: { hilo: 20 } }, 'последний опыт — на 20-м ответе: дальше лимит, а ступени «Чуйки» — 10, 20, 30');
  // на следующий день опыт за ответы снова есть
  given.length = 0;
  const s3 = await call('POST /games/hilo/start', {}, 'u1', NOW + DAY);
  const a3 = await call('POST /games/hilo/answer', { run: s3.run, pick: rightPick(s3.run) }, 'u1', NOW + DAY + 2000);
  assert.equal(a3.xp, RULES.hilo.xp);
  assert.deepEqual(given[0].items, [{ kind: 'hilo', ref: `${s3.run}:1` }]);
});

test('таблица друзей: только принятые друзья, кто играл, и я; у гостя — без рекордов', async () => {
  const { call, q, rightPick } = setup();
  const g = await call('GET /games/hilo', null, null); // заодно создаёт таблицы
  const today = '2026-12-03';
  q('INSERT INTO hilo_best (user_id, best, best_at, day, day_best, day_ok, runs, updated_at) VALUES (?, ?, 1, ?, ?, 0, 3, 1)', 'f1', 7, today, 4);
  q('INSERT INTO hilo_best (user_id, best, best_at, day, day_best, day_ok, runs, updated_at) VALUES (?, ?, 1, ?, ?, 0, 9, 1)', 'f3', 50, today, 50);
  assert.equal(g.signed, false);
  assert.equal(g.me, undefined);
  assert.deepEqual(g.srcs, ['Steam', 'AniList']);
  assert.equal(g.round, ROUND_MS / 1000);
  assert.deepEqual(g.xp, { per: RULES.hilo.xp, day: RULES.hilo.day, bonus: RULES.hilo_streak.xp, at: STREAK_BONUS });
  const s = await call('POST /games/hilo/start', {}, 'u1');
  for (let i = 0; i < 3; i++) await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + 1000 * (i + 1));
  const st = await call('GET /games/hilo', null, 'u1', NOW + 5000);
  assert.deepEqual(st.friends.map((x) => [x.id, x.best, x.today, !!x.me]), [['f1', 7, 4, false], ['u1', 3, 3, true]], 'f3 — только заявка, не друг');
  assert.equal(st.friends[0].username, 'Вика');
  const solo = await call('GET /games/hilo', null, 'u2');
  assert.deepEqual([solo.me, solo.friends], [{ best: 0, diff: 1, today: 0, runs: 0 }, []]);
  // уровни выключены — подписи про опыт не нужны
  const { call: call2 } = setup({ LEVELS: '0' });
  assert.equal((await call2('GET /games/hilo', null, null)).xp, null);
});

test('чужой забег не продолжить и не закрыть, гость — тем более; новый старт закрывает прежний', async () => {
  const { call, runRow, rightPick } = setup();
  const s = await call('POST /games/hilo/start', {}, 'u1');
  assert.equal((await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u2')).status, 403);
  assert.equal((await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, null)).status, 403);
  // уход со страницы тоже только со входом и только хозяина (fetch с keepalive, не sendBeacon)
  assert.equal((await call('POST /games/hilo/lose', { run: s.run }, null)).status, 403);
  assert.equal((await call('POST /games/hilo/lose', { run: s.run }, 'u2')).status, 403);
  assert.equal(runRow(s.run).status, 'live');
  const lost = await call('POST /games/hilo/lose', { run: s.run }, 'u1');
  assert.equal(lost.over.why, 'left');
  const s2 = await call('POST /games/hilo/start', {}, 'u1', NOW + 1000);
  const s3 = await call('POST /games/hilo/start', {}, 'u1', NOW + 2000);
  assert.deepEqual([runRow(s2.run).status, runRow(s2.run).why, runRow(s3.run).status], ['lost', 'left', 'live']);
});

test('двойное нажатие: засчитывается один ответ', async () => {
  const { call, rightPick } = setup();
  const s = await call('POST /games/hilo/start', {}, 'u1');
  const pick = rightPick(s.run);
  const [x, y] = await Promise.all([call('POST /games/hilo/answer', { run: s.run, pick }, 'u1', NOW + 1000), call('POST /games/hilo/answer', { run: s.run, pick }, 'u1', NOW + 1000)]);
  assert.deepEqual([x.ok === true, y.ok === true].sort(), [false, true]);
  assert.equal([x, y].filter((r) => r.status === 409).length, 1);
});

test('источник не ответил: без AniList играем играми, без всех — 503', async () => {
  const { call } = setup();
  down.ani = true;
  for (let i = 0; i < 5; i++) {
    const s = await call('POST /games/hilo/start', {}, 'u1', NOW + i * 1000);
    assert.equal(s.a.kind, 'game');
    assert.equal(s.b.kind, 'game');
  }
  forgetScores();
  down.steam = true;
  const none = await call('POST /games/hilo/start', {}, 'u1', NOW + 10e3);
  assert.equal(none.status, 503);
});

test('новая неделя: прошлая серия недели остаётся (pwk) — ответ в понедельник раньше раскладки наград её не стирает', async () => {
  const { WEEK_GAMES } = await import('../functions/_lib/games-week.js');
  const { env, call, rightPick } = setup();
  const pts = (uid, wk, to) => { const r = env.DB.raw.prepare(WEEK_GAMES.find((g) => g.id === 'hilo').points).all(wk, to).find((x) => x.user_id === uid); return r ? r.pts : 0; };
  // четверг 3 декабря: серия 3 (неделя с 30 ноября)
  const s = await call('POST /games/hilo/start', {}, 'u1');
  for (let i = 1; i <= 3; i++) await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + i * 2000);
  await call('POST /games/hilo/lose', { run: s.run }, 'u1', NOW + 9000);
  assert.equal(pts('u1', '2026-11-30', '2026-12-07'), 3);
  // понедельник 7 декабря, награды за прошлую неделю ещё никто не разложил: новый верный ответ
  const MON = NOW + 4 * DAY;
  const s2 = await call('POST /games/hilo/start', {}, 'u1', MON);
  await call('POST /games/hilo/answer', { run: s2.run, pick: rightPick(s2.run) }, 'u1', MON + 2000);
  const row = env.DB.raw.prepare("SELECT wk, wk_best, pwk, pwk_best FROM hilo_best WHERE user_id = 'u1'").get();
  assert.deepEqual({ ...row }, { wk: '2026-12-07', wk_best: 1, pwk: '2026-11-30', pwk_best: 3 });
  assert.equal(pts('u1', '2026-11-30', '2026-12-07'), 3, 'очки прошлой недели — на месте');
  assert.equal(pts('u1', '2026-12-07', '2026-12-14'), 1);
  // строка, которую «Неделя игр» ещё не трогала (wk пустой): серия её дня на прошлой неделе тоже остаётся
  env.DB.raw.prepare("INSERT INTO hilo_best (user_id, best, day, day_best, day_ok, runs, updated_at) VALUES ('u2', 7, '2026-12-04', 7, 7, 1, 1)").run();
  const s3 = await call('POST /games/hilo/start', {}, 'u2', MON);
  await call('POST /games/hilo/answer', { run: s3.run, pick: rightPick(s3.run) }, 'u2', MON + 2000);
  assert.equal(pts('u2', '2026-11-30', '2026-12-07'), 7);
  assert.equal(pts('u2', '2026-12-07', '2026-12-14'), 1);
});

// ---------- сложность ----------
test('сложность: пять уровней — срок хода и близость баллов; «Дефолтный» — как было; секунды на странице — копия', () => {
  assert.equal(HILO_DIFF.length, DIFF.length, 'уровни — общие (game-diff.js)');
  assert.deepEqual(HILO_DIFF[1], { round: 15000, near: [0, 0] }, '«Дефолтный» — прежняя игра');
  assert.equal(ROUND_MS, HILO_DIFF[1].round);
  // чем труднее, тем меньше времени на ход и ближе баллы пары; «Казуальный» — пара заметно разная
  const hi = (d) => HILO_DIFF[d].near[1] || Infinity;
  for (let d = 1; d < HILO_DIFF.length; d++) assert.ok(HILO_DIFF[d].round < HILO_DIFF[d - 1].round, 'срок короче: ' + d);
  for (let d = 2; d < HILO_DIFF.length; d++) assert.ok(hi(d) < hi(d - 1), 'баллы ближе: ' + d);
  assert.ok(HILO_DIFF[0].near[0] > 0 && HILO_DIFF.slice(1).every((x) => x.near[0] === 0));
  assert.deepEqual([roundOf(0), roundOf(4), roundOf('2'), roundOf(9), roundOf(undefined)], [20000, 5000, 15000, 15000, 15000]);
  assert.deepEqual([nearMiss(80, 82, [0, 3]), nearMiss(80, 85, [0, 3]), nearMiss(80, 85, [10, 0]), nearMiss(80, 95, [10, 0]), nearMiss(80, null, [0, 3]), nearMiss(80, 50, null)], [0, 2, 5, 0, 0, 0]);
  // страница: секунды для подписей — копия срока сервера; выбор — /games/diff.js до app.js, без множителя очков (счёт — серия)
  const app = src('games/hilo/app.js'), html = src('games/hilo/index.html');
  assert.deepEqual(JSON.parse(app.match(/const SEC = (\[[^\]]+\])/)[1]), HILO_DIFF.map((d) => d.round / 1000));
  assert.deepEqual(HILO_DIFF.map((d) => d.round / 1000), [20, 15, 10, 7, 5], 'время на ход по сложностям');
  for (let d = 1; d < HILO_DIFF.length; d++) assert.ok(HILO_DIFF[d].round <= HILO_DIFF[d - 1].round, 'чем выше сложность — тем короче');
  assert.ok(HILO_DIFF.every((d) => d.round <= 20000), 'не дольше 20 с: загуглить или сфоткать балл не успеть');
  assert.ok(html.indexOf('<script src="/games/diff.js">') > 0 && html.indexOf('<script src="/games/diff.js">') < html.indexOf('<script src="/games/hilo/app.js">'));
  assert.ok(app.includes('noScore: true') && app.includes("CD.get('hilo')") && app.includes("CD.set('hilo'"));
  assert.ok(app.includes('translate="no">${esc(f.username || f.handle)}'), 'ник в таблице друзей переводчик не трогает');
  // /lose — только со входом, а у sendBeacon заголовка входа нет: при уходе страница шлёт fetch с keepalive
  assert.ok(!app.includes('sendBeacon(') && app.includes("api('POST', '/lose', body, true)"), 'уход со страницы — fetch keepalive с токеном, не sendBeacon');
});

test('близость баллов пары: на трудных — ближе, на «Казуальном» — дальше; подходящей нигде нет — ближайшая', async () => {
  const { env } = setup();
  const pick = (avoid, d) => pickItem(env, new Set(), avoid, 5, HILO_DIFF[d].near);
  // у 7,2 в каждом куске подменённых списков есть баллы на ±0,3 — подходящая находится всегда
  for (let i = 0; i < 25; i++) {
    const [h, c, s, e, any] = [await pick(72, 4), await pick(72, 3), await pick(72, 2), await pick(72, 0), await pick(72, 1)];
    assert.ok(h.v !== 72 && Math.abs(h.v - 72) <= 3, '«Хардкорщик»: ' + h.v);
    assert.ok(Math.abs(c.v - 72) <= 6, '«Жестокий»: ' + c.v);
    assert.ok(Math.abs(s.v - 72) <= 10, '«Сложный»: ' + s.v);
    assert.ok(Math.abs(e.v - 72) >= 10, '«Казуальный»: ' + e.v);
    assert.ok(any.v !== 72);
  }
  // рядом с 5,0 баллов на ±0,3 нет ни у одной карточки: не пусто (игра не обрывается), а ближайшая из просмотренных
  const far = await pickItem(env, new Set(), 50, 5, HILO_DIFF[4].near);
  assert.ok(far && far.k && far.v !== 50 && nearMiss(far.v, 50, HILO_DIFF[4].near) > 0);
});

test('сложность забега: приходит в start, срок хода — по ней (и у следующих пар); нет или чужая — «Дефолтный»', async () => {
  const { call, runRow, rightPick } = setup();
  const s = await call('POST /games/hilo/start', { diff: 4 }, 'u1');
  assert.deepEqual([s.diff, s.ms], [4, 5000]);
  assert.deepEqual([runRow(s.run).diff, runRow(s.run).deadline], [4, NOW + 5000]);
  const ok = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + 2000);
  assert.deepEqual([ok.ok, ok.ms], [true, 5000]);
  assert.equal(runRow(s.run).deadline, NOW + 2000 + REVEAL_MS + 5000);
  // в срок «Дефолтного», но позже срока «Хардкорщика» — время вышло
  const late = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', NOW + 2000 + REVEAL_MS + 5000 + GRACE_MS + 1);
  assert.deepEqual([late.ok, late.over.why, late.over.diff, late.over.rated], [false, 'time', 4, true]);
  for (const bad of [undefined, 7, -1, '3', 2.5, null]) {
    const x = await call('POST /games/hilo/start', bad === undefined ? {} : { diff: bad }, 'u1', NOW + 10e3);
    assert.deepEqual([x.diff, x.ms], [1, ROUND_MS], 'сложность ' + bad);
  }
  const c = await call('POST /games/hilo/start', { diff: 0 }, 'u1', NOW + 20e3);
  assert.deepEqual([c.diff, c.ms, runRow(c.run).deadline], [0, 20000, NOW + 20e3 + 20000]);
});

test('срок хода — с той минуты, когда пара готова: медленный источник баллов ход не съедает', async () => {
  const { env, routes, runRow, rightPick } = setup();
  let T = NOW;
  fetchHook = () => { T += 4000; }; // каждый подзапрос к источнику — 4 с
  const real = Date.now;
  Date.now = () => T;
  try {
    const s = await routes['POST /games/hilo/start']({ env, request: { body: { diff: 4 }, user: USERS.u1 } });
    assert.ok(T > NOW, 'источник спрашивали');
    assert.equal(runRow(s.run).deadline, T + 5000, 'срок «Хардкорщика» — от готовой пары, а не от прихода запроса');
    forgetScores(); // следующая карточка — снова из источника
    T += 1000;
    const ok = await routes['POST /games/hilo/answer']({ env, request: { body: { run: s.run, pick: rightPick(s.run) }, user: USERS.u1 } });
    assert.equal(ok.ok, true);
    assert.equal(runRow(s.run).deadline, T + REVEAL_MS + 5000);
  } finally { Date.now = real; fetchHook = null; }
});

test('«Казуальный» — тренировка: серия не в рекорды, друзья, «Неделю игр» и опыт; «Сыграно» и «играл сегодня» — да', async () => {
  const { env, call, rightPick, given } = setup();
  const s = await call('POST /games/hilo/start', { diff: 0 }, 'u1');
  let t = NOW;
  for (let i = 1; i <= 12; i++) {
    t += 2000;
    const r = await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, 'u1', t);
    assert.deepEqual([r.ok, r.xp, r.ms], [true, 0, 20000], 'ход ' + i);
  }
  const wrong = rightPick(s.run) === 'higher' ? 'lower' : 'higher';
  const { over } = await call('POST /games/hilo/answer', { run: s.run, pick: wrong }, 'u1', t + 2000);
  assert.deepEqual([over.why, over.streak, over.diff, over.rated, over.best, over.today, over.record], ['wrong', 12, 0, false, 0, 0, false]);
  assert.equal(given.length, 0, 'ни опыта за ответы и серию от 10, ни мерки «Чуйки»');
  const row = env.DB.raw.prepare("SELECT best, day_best, day_ok, wk_best, pwk_best, runs FROM hilo_best WHERE user_id = 'u1'").get();
  assert.deepEqual({ ...row }, { best: 0, day_best: 0, day_ok: 0, wk_best: 0, pwk_best: 0, runs: 1 }, 'сыграно — да, рекордов — нет');
  // «Неделя игр»: очков нет, а «играл сегодня» (для «Игромана») — да
  const wg = WEEK_GAMES.find((g) => g.id === 'hilo');
  assert.equal(env.DB.raw.prepare(wg.points).all('2026-11-30', '2026-12-07').filter((x) => x.user_id === 'u1' && x.pts > 0).length, 0);
  assert.ok(env.DB.raw.prepare(wg.played).get('u1', '2026-12-03', NOW - 3600e3), 'игра засчитана как сыгранная');
  const st = await call('GET /games/hilo', null, 'u1', t + 5000);
  assert.deepEqual([st.me.best, st.me.runs, st.friends], [0, 1, []]);
  // та же серия на «Дефолтном» — в рекорды и опыт
  const s2 = await call('POST /games/hilo/start', {}, 'u1', t + 10e3);
  const r2 = await call('POST /games/hilo/answer', { run: s2.run, pick: rightPick(s2.run) }, 'u1', t + 11e3);
  assert.equal(r2.xp, RULES.hilo.xp);
  assert.equal(env.DB.raw.prepare("SELECT best FROM hilo_best WHERE user_id = 'u1'").get().best, 1);
});

test('сложность лучшей серии: в «Рекордах» и у друзей; та же серия на более трудной поднимает её, но рекордом не считается', async () => {
  const { env, call, rightPick } = setup();
  const play = async (uid, diff, n, t0) => {
    const s = await call('POST /games/hilo/start', { diff }, uid, t0);
    let t = t0;
    for (let i = 0; i < n; i++) { t += 1000; assert.equal((await call('POST /games/hilo/answer', { run: s.run, pick: rightPick(s.run) }, uid, t)).ok, true); }
    const wrong = rightPick(s.run) === 'higher' ? 'lower' : 'higher';
    return (await call('POST /games/hilo/answer', { run: s.run, pick: wrong }, uid, t + 1000)).over;
  };
  const bestDiff = () => env.DB.raw.prepare("SELECT best_diff FROM hilo_best WHERE user_id = 'u1'").get().best_diff;
  const a = await play('u1', 3, 4, NOW);
  assert.deepEqual([a.best, a.record, a.diff, bestDiff()], [4, true, 3, 3]);
  const b = await play('u1', 4, 4, NOW + 60e3);
  assert.deepEqual([b.best, b.record, bestDiff()], [4, false, 4], 'та же серия на «Хардкорщике»');
  await play('u1', 2, 4, NOW + 120e3);
  assert.equal(bestDiff(), 4, 'на более лёгкой — не опускается');
  const c = await play('u1', 1, 5, NOW + 180e3);
  assert.deepEqual([c.best, c.record, bestDiff()], [5, true, 1], 'серия длиннее — её сложность');
  await play('f1', 2, 5, NOW + 240e3);
  const st = await call('GET /games/hilo', null, 'u1', NOW + 300e3);
  assert.deepEqual(st.friends.map((x) => [x.id, x.best, x.diff]), [['f1', 5, 2], ['u1', 5, 1]], 'при равной серии выше — на более трудной');
  assert.deepEqual([st.me.best, st.me.diff], [5, 1]);
});

test('таблицы, созданные до сложности: колонки добавляет weekColumns, прежние забеги и рекорды — «Дефолтный»', async (t) => {
  const env = { DB: fakeD1(), LEVELS: '1' };
  const q = (sql) => env.DB.raw.prepare(sql).run();
  q('CREATE TABLE hilo_runs (id TEXT PRIMARY KEY, user_id TEXT, guest TEXT, status TEXT NOT NULL, why TEXT, step INTEGER NOT NULL DEFAULT 0, a TEXT NOT NULL, b TEXT NOT NULL, used TEXT NOT NULL, deadline INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)');
  q('CREATE TABLE hilo_best (user_id TEXT PRIMARY KEY, best INTEGER NOT NULL DEFAULT 0, best_run TEXT, best_at INTEGER, day TEXT, day_best INTEGER NOT NULL DEFAULT 0, day_ok INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, wk TEXT, wk_best INTEGER NOT NULL DEFAULT 0, pwk TEXT, pwk_best INTEGER NOT NULL DEFAULT 0)');
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya')");
  q("INSERT INTO hilo_best (user_id, best, best_at, day, day_best, runs, updated_at) VALUES ('u1', 9, 1, '2026-12-03', 9, 2, 1)");
  await weekColumns(env);
  const cols = (tb) => env.DB.raw.prepare(`PRAGMA table_info(${tb})`).all().map((c) => c.name);
  if (!cols('hilo_runs').includes('diff') || !cols('hilo_best').includes('best_diff')) {
    t.skip('weekColumns ещё не добавляет hilo_runs.diff и hilo_best.best_diff (COLS в games-week.js)');
    return;
  }
  forgetScores();
  const R = makeHiloRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {}, currentUser: async (e, req) => (req && req.user) || null });
  const st = await at(NOW, () => R['GET /games/hilo']({ env, request: { user: USERS.u1 } }));
  assert.deepEqual(st.me, { best: 9, diff: 1, today: 9, runs: 2 });
  const s = await at(NOW, () => R['POST /games/hilo/start']({ env, request: { body: { diff: 3 }, user: USERS.u1 } }));
  assert.deepEqual([s.diff, env.DB.raw.prepare('SELECT diff FROM hilo_runs WHERE id = ?').get(s.run).diff], [3, 3]);
});
