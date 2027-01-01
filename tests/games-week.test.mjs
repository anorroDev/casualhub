// «Неделя игр»: очки недели из таблиц Игр Казуала, таблица среди друзей, награды топ-3 всего сайта, «Король игр»,
// «Игроман» (все игры за день). node --test tests/games-week.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { WEEK_GAMES, GW_PRIZE, GW_MIN, GW_FROM, weekColumns, weekBoard, gamesTop, settleGamesWeek, forgetGamesWeek, allPlayedItem, weekEnds, makeGamesWeekRoutes } from '../functions/_lib/games-week.js';
import { ensureLevels, ACHIEVEMENTS, RULES } from '../functions/_lib/levels.js';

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
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, email_ok INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));
    CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT, updated_at INTEGER);
    CREATE TABLE photos (key TEXT PRIMARY KEY, user_id TEXT, data TEXT, updated_at INTEGER);
    CREATE TABLE tierlists (user_id TEXT, id TEXT, data TEXT, meta TEXT, private INTEGER, at INTEGER, PRIMARY KEY (user_id, id));
    CREATE TABLE reactions (owner_id TEXT, rid TEXT, from_id TEXT, emoji TEXT, text TEXT, at INTEGER, PRIMARY KEY (owner_id, rid, from_id));
    CREATE TABLE comments (id TEXT PRIMARY KEY, owner_id TEXT, target TEXT, from_id TEXT, text TEXT, at INTEGER);
    CREATE TABLE lot_rooms (id TEXT PRIMARY KEY, owner_id TEXT, live TEXT);
    CREATE TABLE lots (room_id TEXT, id TEXT, user_id TEXT, name TEXT, created_at INTEGER);
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const WK = '2026-11-30'; // понедельник
const NOW = Date.UTC(2026, 11, 2, 12, 0); // среда 2 декабря, 14:00 по Киеву
const plain = (v) => JSON.parse(JSON.stringify(v));

// таблицы игр — как их создают модули игр до «Недели игр» (без новых колонок: их добавит weekColumns)
function gameTables(db) {
  db.exec(`CREATE TABLE catch_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_ms INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE pixel_tries (user_id TEXT NOT NULL, day TEXT NOT NULL, tries TEXT NOT NULL DEFAULT '[]', n INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, done_at INTEGER, PRIMARY KEY (user_id, day));
    CREATE TABLE chrono_days (user_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, items TEXT NOT NULL, pick TEXT NOT NULL, score INTEGER NOT NULL, perfect INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE hilo_best (user_id TEXT PRIMARY KEY, best INTEGER NOT NULL DEFAULT 0, best_run TEXT, best_at INTEGER, day TEXT, day_best INTEGER NOT NULL DEFAULT 0, day_ok INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE hilo_runs (id TEXT PRIMARY KEY, user_id TEXT, guest TEXT, status TEXT NOT NULL, why TEXT, step INTEGER NOT NULL DEFAULT 0, a TEXT NOT NULL, b TEXT NOT NULL, used TEXT NOT NULL, deadline INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE cukes_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE snake_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, rated_best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
    CREATE TABLE cellar_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, rated_best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
    CREATE TABLE mines_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, rated_best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
    CREATE TABLE duel_days (user_id TEXT NOT NULL, day TEXT NOT NULL, games INTEGER NOT NULL DEFAULT 0, rated_best INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE night_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best_ms INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE logic_days (user_id TEXT NOT NULL, day TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0, items INTEGER NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE tygydyk_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_free INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));
    CREATE TABLE arena_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_free INTEGER NOT NULL DEFAULT 0, waves INTEGER NOT NULL DEFAULT 0, win INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day));`);
}
async function setup({ tables = true } = {}) {
  const env = { DB: fakeD1(), LEVELS: '1' };
  const db = env.DB.raw;
  await ensureLevels(env);
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  for (const [id, name, handle, banned] of [['u1', 'Аня', 'anya', 0], ['f1', 'Боря', 'borya', 0], ['f2', 'Вика', 'vika', 0], ['s1', 'Чужой', 'stranger', 0], ['b1', 'Бан', 'banned', 1], ['h1', 'Скрытный', 'hidden', 0]]) {
    q('INSERT INTO users (id, username, uname, created_at, banned) VALUES (?, ?, ?, 1, ?)', id, name, handle, banned);
  }
  for (const [a, b, st] of [['f1', 'u1', 'accepted'], ['f2', 'u1', 'accepted'], ['b1', 'u1', 'accepted'], ['s1', 'u1', 'pending']]) q('INSERT INTO friendships (a, b, status) VALUES (?, ?, ?)', a, b, st);
  q("INSERT INTO user_level (user_id, xp, level, updated_at, prefs) VALUES ('h1', 0, 1, 1, ?)", JSON.stringify({ hideBoard: true }));
  if (tables) gameTables(db);
  forgetGamesWeek();
  return { env, db, q };
}
// очки недели WK: Аня 25 + 16 + 16 + 12 = 69, Боря 40 + 5 + 6 (Арена: 3 волны) = 51, Вика 4 + 15 = 19, Чужой 40, Скрытный 50, Бан 9
async function fill(env, db, q) {
  await weekColumns(env);
  q("INSERT INTO catch_days (user_id, day, best, rated_best, games, at) VALUES ('u1', '2026-12-01', 250, 250, 2, 1), ('u1', '2026-11-29', 900, 900, 1, 1), ('f1', '2026-12-02', 1000, 1000, 1, 1), ('s1', '2026-12-02', 500, 500, 3, 1)");
  q("INSERT INTO pixel_tries (user_id, day, n, solved, at, guest) VALUES ('u1', '2026-11-30', 1, 1, 1, 0), ('u1', '2026-12-01', 3, 1, 1, 0), ('u1', '2026-12-02', 1, 1, 1, 1), ('f2', '2026-12-02', 6, 1, 1, 0), ('f2', '2026-12-01', 6, 0, 1, 0)");
  q("INSERT INTO chrono_days (user_id, day, n, items, pick, score, at) VALUES ('u1', '2026-12-01', 6, '[]', '[]', 7, 1), ('u1', '2026-12-02', 7, '[]', '[]', 9, 1), ('f1', '2026-11-30', 5, '[]', '[]', 5, 1), ('b1', '2026-12-02', 7, '[]', '[]', 9, 1), ('h1', '2026-12-01', 6, '[]', '[]', 50, 1)");
  q("INSERT INTO hilo_best (user_id, best, day, day_best, wk, wk_best, updated_at) VALUES ('u1', 25, '2026-12-02', 8, '2026-11-30', 12, 1), ('f2', 15, '2026-12-01', 15, NULL, 0, 1), ('s1', 30, '2026-11-25', 30, '2026-11-23', 30, 1)");
  // Арена: волны дня по 2 очка, победа +10; прошлая неделя не в счёт. Пишет её сервер Арены: rated_* — то же без «Казуального»
  q("INSERT INTO arena_days (user_id, day, waves, win, rated_waves, rated_win, games, at) VALUES ('f1', '2026-12-01', 3, 0, 3, 0, 2, 1), ('f1', '2026-11-29', 15, 1, 15, 1, 1, 1)");
  // забег на «Казуальном»: волны есть, а в очки недели не идут
  q("INSERT INTO arena_days (user_id, day, waves, win, rated_waves, rated_win, games, at) VALUES ('f2', '2026-12-02', 15, 1, 0, 0, 1, 1)");
}

test('игры недели: у каждой своя запись, очки считаются из её таблицы; награды и правила на месте', () => {
  assert.deepEqual(WEEK_GAMES.map((g) => g.id), ['catch', 'pixel', 'chrono', 'hilo', 'arena', 'tygydyk', 'logic', 'night', 'cukes', 'snake', 'cellar', 'mines', 'duel']);
  for (const g of WEEK_GAMES) assert.ok(g.title && g.table && /\?1/.test(g.points) && /\?2/.test(g.points) && /\?1/.test(g.played), g.id);
  assert.deepEqual(GW_PRIZE, [50, 35, 25]);
  assert.ok(GW_MIN > 0);
  assert.equal(GW_FROM, '2026-11-30');
  assert.ok(RULES.games_all && RULES.games_all.day === 1 && RULES.games_all.xp > 0);
  assert.ok(RULES.games_king && RULES.games_king.xp > 0);
  const codes = ACHIEVEMENTS.map((a) => a.code);
  for (const c of ['chronologist', 'pixeleye', 'hunch', 'paws', 'gamer', 'gamesking']) assert.ok(codes.includes(c), c);
});

test('таблица недели: я и друзья (только принятые, без заблокированных), очки по играм, места', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  const b = await weekBoard(env, 'u1', NOW);
  assert.equal(b.week, WK);
  assert.deepEqual(plain(b.board), [
    { id: 'u1', username: 'Аня', handle: 'anya', me: true, place: 1, total: 69, by: { catch: 25, pixel: 16, chrono: 16, hilo: 12, arena: 0, tygydyk: 0, logic: 0, night: 0, cukes: 0, snake: 0, cellar: 0, mines: 0, duel: 0 } },
    { id: 'f1', username: 'Боря', handle: 'borya', me: false, place: 2, total: 51, by: { catch: 40, pixel: 0, chrono: 5, hilo: 0, arena: 6, tygydyk: 0, logic: 0, night: 0, cukes: 0, snake: 0, cellar: 0, mines: 0, duel: 0 } },
    { id: 'f2', username: 'Вика', handle: 'vika', me: false, place: 3, total: 19, by: { catch: 0, pixel: 4, chrono: 0, hilo: 15, arena: 0, tygydyk: 0, logic: 0, night: 0, cukes: 0, snake: 0, cellar: 0, mines: 0, duel: 0 } },
  ]);
  // конец недели — полночь на понедельник по Киеву (зимой UTC+2)
  assert.equal(b.ends, Date.UTC(2026, 11, 6, 22, 0));
  assert.equal(weekEnds(NOW), b.ends);
});

test('без таблиц игр (ни одной ещё не было) — пустая таблица, а не ошибка', async () => {
  const { env } = await setup({ tables: false });
  const b = await weekBoard(env, 'u1', NOW);
  assert.deepEqual([b.week, b.board.length], [WK, 0]);
  assert.deepEqual(await allPlayedItem(env, 'u1', NOW), []);
});

test('weekColumns: старым таблицам добавляет колонки «Недели игр», повтор ничего не ломает', async () => {
  const { env, db } = await setup();
  // строка Арены до сложности: её волны и победа переезжают в rated_* (сложности тогда не было — «Дефолтный»)
  db.prepare("INSERT INTO arena_days (user_id, day, waves, win, games, at) VALUES ('u1', '2026-12-02', 7, 1, 1, 1)").run();
  await weekColumns(env);
  await weekColumns(env);
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.ok(cols('pixel_tries').includes('guest'));
  assert.ok(cols('pixel_tries').includes('lost') && cols('chrono_days').includes('lost'), 'проигранный день: колонка lost добавляется в таблицы, созданные раньше');
  for (const c of ['wk', 'wk_best', 'pwk', 'pwk_best']) assert.ok(cols('hilo_best').includes(c), c);
  for (const c of ['best_diff', 'rated_waves', 'rated_win']) assert.ok(cols('arena_days').includes(c), c);
  assert.deepEqual({ ...db.prepare("SELECT rated_waves, rated_win, best_diff FROM arena_days WHERE user_id = 'u1'").get() }, { rated_waves: 7, rated_win: 1, best_diff: 1 });
});

// обёртка базы: on(sql, trip) зовётся на каждый запрос (trip — это отдельное обращение к базе, а не запрос внутри пачки)
function tap(d1, on) {
  const wrap = (st, sql) => ({
    bind: (...a) => wrap(st.bind(...a), sql),
    first: async () => { on(sql, true); return st.first(); },
    all: async () => { on(sql, true); return st.all(); },
    run: async () => { on(sql, true); return st.run(); },
    exec: () => { on(sql, false); return st.exec(); },
  });
  return { raw: d1.raw, prepare: (sql) => wrap(d1.prepare(sql), sql), batch: async (list) => { on('BATCH', true); return d1.batch(list); } };
}

test('weekColumns: колонки всех таблиц — одним обращением к базе (у запроса их всего 50)', async () => {
  const { env, db } = await setup();
  db.exec(`CREATE TABLE catch_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE cukes_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE tygydyk_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE night_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE arena_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE logic_levels (user_id TEXT NOT NULL, level TEXT NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, level));`);
  await weekColumns(env); // перенос: колонки добавлены
  // новый изолят (у него своя память о том, что колонки проверены) с уже перенесённой базой: все 16 таблиц на месте
  let trips = 0;
  const cold = { DB: tap(env.DB, (sql, trip) => { if (trip) trips++; }) };
  await weekColumns(cold);
  assert.equal(trips, 1, 'одна пачка PRAGMA, а не запрос на таблицу');
  await weekColumns(cold);
  assert.equal(trips, 1, 'все таблицы есть и проверены — больше не спрашивает');
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  for (const [t, c] of [['catch_runs', 'diff'], ['catch_days', 'rated_best'], ['cukes_days', 'best_diff'], ['night_runs', 'diff'], ['tygydyk_days', 'best_diff'], ['logic_levels', 'rated'], ['arena_runs', 'diff'], ['hilo_runs', 'diff'], ['chrono_days', 'diff']]) assert.ok(cols(t).includes(c), `${t}.${c}`);
});

test('weekColumns: заполнение новой колонки не прошло — колонки нет, следующий запрос добавит и заполнит', async () => {
  const { env, db, q } = await setup();
  q("INSERT INTO catch_days (user_id, day, best, games, at) VALUES ('u1', '2026-12-01', 250, 2, 1)");
  q("INSERT INTO arena_days (user_id, day, waves, win, games, at) VALUES ('u1', '2026-12-02', 7, 1, 1, 1)");
  // база ответила ошибкой как раз на заполнении (обрыв, лимит): раньше колонка оставалась — пустой навсегда, и старые
  // рекорды выпадали из «Недели игр» и из рекорда для опыта
  let fail = 1;
  const flaky = { DB: tap(env.DB, (sql) => { if (/^UPDATE catch_days SET rated_best/.test(sql) && fail-- > 0) throw new Error('D1_ERROR: storage reset'); }) };
  await assert.rejects(() => weekColumns(flaky), /storage reset/);
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.ok(!cols('catch_days').includes('rated_best'), 'колонка без заполнения не остаётся');
  await weekColumns(flaky);
  assert.deepEqual({ ...db.prepare("SELECT rated_best, best_diff FROM catch_days WHERE user_id = 'u1'").get() }, { rated_best: 250, best_diff: 1 });
  assert.deepEqual({ ...db.prepare("SELECT rated_waves, rated_win FROM arena_days WHERE user_id = 'u1'").get() }, { rated_waves: 7, rated_win: 1 });
  const g = WEEK_GAMES.find((x) => x.id === 'catch');
  assert.deepEqual(db.prepare(g.points).all(WK, '2026-12-07').map((r) => [r.user_id, r.pts]), [['u1', 25]]);
});

test('топ недели всего сайта: от GW_MIN очков, без скрывших себя из рейтинга и заблокированных', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  q("INSERT INTO chrono_days (user_id, day, n, items, pick, score, at) VALUES ('f2', '2026-12-03', 8, '[]', '[]', 1, 1)");
  const top = await gamesTop(env, WK);
  assert.deepEqual(plain(top), [
    { id: 'u1', total: 69, place: 1, prize: 50 },
    { id: 'f1', total: 51, place: 2, prize: 35 },
    { id: 's1', total: 40, place: 3, prize: 25 },
  ]);
});

test('конец недели: письма с рофланами топ-3, «Король игр» первому — один раз; недели до запуска — без наград', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  // неделя ещё идёт, прошлая — до запуска «Недели игр»: наград нет, но отметка ставится
  assert.equal(await settleGamesWeek(env, NOW), 0);
  assert.equal(db.prepare("SELECT v FROM meta WHERE k = 'games_week'").get().v, '2026-11-23');
  // понедельник 7 декабря, 12:00 по Киеву: неделя WK закончилась
  const MON = Date.UTC(2026, 11, 7, 10, 0);
  forgetGamesWeek();
  assert.equal(await settleGamesWeek(env, MON), 3);
  const letters = db.prepare("SELECT id, to_id, kind, xp, title, body FROM gifts WHERE id LIKE 'gtop:%' ORDER BY xp DESC").all();
  assert.deepEqual(letters.map((l) => [l.id, l.to_id, l.kind, l.xp]), [
    [`gtop:${WK}:u1`, 'u1', 'roflans', 50], [`gtop:${WK}:f1`, 'f1', 'roflans', 35], [`gtop:${WK}:s1`, 's1', 'roflans', 25],
  ]);
  assert.match(letters[0].title, /1-е место/);
  // текст письма — по шаблонам из словарей (lang-en.js, lang-uk.js): неделя — числами, без названия месяца
  assert.equal(letters[0].body, 'Очки за неделю 30.11–6.12 в Играх Казуала: 69. Это 1-е место на сайте. Награда — 50 рофланов и достижение «Король игр».');
  assert.equal(letters[2].body, 'Очки за неделю 30.11–6.12 в Играх Казуала: 40. Это 3-е место на сайте. Награда — 25 рофланов.');
  const king = db.prepare("SELECT user_id, ref, xp FROM xp_log WHERE kind = 'games_king'").all();
  assert.deepEqual(king.map((r) => [r.user_id, r.ref, r.xp > 0]), [['u1', WK, true]]);
  assert.equal(db.prepare("SELECT tier FROM achievements WHERE user_id = 'u1' AND code = 'gamesking'").get().tier, 1);
  // повтор (вторая вкладка, другой экземпляр функции) ничего не удваивает
  forgetGamesWeek();
  assert.equal(await settleGamesWeek(env, MON + 1000), 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE id LIKE 'gtop:%'").get().n, 3);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM xp_log WHERE kind = 'games_king'").get().n, 1);
});

test('«Выше или ниже» в топе прошлой недели: сыграл в понедельник до раскладки — серия прошлой недели (pwk) в счёте', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  // Чужой: 40 за «Васян ловит еду»; его серия 14 прошлой недели уже переехала в pwk — в понедельник он сыграл снова
  q("UPDATE hilo_best SET wk = '2026-12-07', wk_best = 2, day = '2026-12-07', day_best = 2, pwk = '2026-11-30', pwk_best = 14 WHERE user_id = 's1'");
  const top = await gamesTop(env, WK);
  assert.deepEqual(plain(top).map((t) => [t.id, t.total]), [['u1', 69], ['s1', 54], ['f1', 51]]);
  assert.deepEqual(plain(await gamesTop(env, '2026-12-07')), [], 'на новой неделе у него 2 очка — меньше GW_MIN');
});

test('«Игроман»: строка games_all, только когда сегодня сыграны все игры недели', async () => {
  const { env, db, q } = await setup();
  await weekColumns(env);
  const day = '2026-12-02';
  q("INSERT INTO catch_days (user_id, day, best, games, at) VALUES ('u1', ?, 10, 1, 1)", day);
  q("INSERT INTO pixel_tries (user_id, day, n, solved, at) VALUES ('u1', ?, 2, 0, 1)", day);
  q("INSERT INTO chrono_days (user_id, day, n, items, pick, score, at) VALUES ('u1', ?, 7, '[]', '[]', 3, 1)", day);
  q("INSERT INTO arena_days (user_id, day, waves, games, at) VALUES ('u1', ?, 1, 1, 1)", day);
  q("INSERT INTO tygydyk_days (user_id, day, best, games, at) VALUES ('u1', ?, 40, 1, 1)", day);
  q("INSERT INTO logic_days (user_id, day, tries, at) VALUES ('u1', ?, 1, 1)", day);
  q("INSERT INTO night_days (user_id, day, games, at) VALUES ('u1', ?, 1, 1)", day);
  q("INSERT INTO cukes_days (user_id, day, best, games, at) VALUES ('u1', ?, 5, 1, 1)", day);
  q("INSERT INTO snake_days (user_id, day, best, games, at, rated_best) VALUES ('u1', ?, 30, 1, 1, 30)", day);
  q("INSERT INTO cellar_days (user_id, day, best, games, at, rated_best) VALUES ('u1', ?, 30, 1, 1, 30)", day);
  q("INSERT INTO mines_days (user_id, day, best, games, at, rated_best) VALUES ('u1', ?, 0, 1, 1, 0)", day);
  q("INSERT INTO duel_days (user_id, day, games, at) VALUES ('u1', ?, 1, 1)", day);
  assert.deepEqual(await allPlayedItem(env, 'u1', NOW), [], 'в «Выше или ниже» сегодня не играл');
  // забег «Выше или ниже» вчера по Киеву не в счёт, сегодня — в счёт
  q("INSERT INTO hilo_runs (id, user_id, status, a, b, used, deadline, created_at, updated_at) VALUES ('r0', 'u1', 'lost', '{}', '{}', '[]', 0, ?, ?)", Date.UTC(2026, 11, 1, 21, 30), Date.UTC(2026, 11, 1, 21, 30));
  assert.deepEqual(await allPlayedItem(env, 'u1', NOW), [], '23:30 по Киеву 1 декабря — вчера');
  q("INSERT INTO hilo_runs (id, user_id, status, a, b, used, deadline, created_at, updated_at) VALUES ('r1', 'u1', 'lost', '{}', '{}', '[]', 0, ?, ?)", Date.UTC(2026, 11, 1, 22, 30), Date.UTC(2026, 11, 1, 22, 30));
  assert.deepEqual(await allPlayedItem(env, 'u1', NOW), [{ kind: 'games_all', ref: day }]);
  assert.deepEqual(await allPlayedItem(env, 'f1', NOW), []);
});

test('адрес GET /games/week: вход обязателен, отдаёт таблицу и раскладывает прошлую неделю', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  const routes = makeGamesWeekRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }) });
  const real = Date.now;
  Date.now = () => NOW;
  try {
    const r = await routes['GET /games/week']({ env, me: { id: 'u1' } });
    assert.deepEqual(r.games.map((g) => g.id), ['catch', 'pixel', 'chrono', 'hilo', 'arena', 'tygydyk', 'logic', 'night', 'cukes', 'snake', 'cellar', 'mines', 'duel']);
    assert.deepEqual([r.board.length, r.board[0].total, r.prize.join(','), r.min], [3, 69, '50,35,25', GW_MIN]);
    assert.equal(db.prepare("SELECT v FROM meta WHERE k = 'games_week'").get().v, '2026-11-23');
  } finally { Date.now = real; }
});

test('D1: не больше 5 SELECT в одном UNION — таблица недели и топ сайта считаются и при всех играх', async () => {
  const { env, db, q } = await setup();
  await fill(env, db, q);
  const real = env.DB.prepare;
  env.DB.prepare = (sql) => {
    assert.ok((sql.match(/\b(UNION|INTERSECT|EXCEPT)\b/g) || []).length < 5, 'too many terms in compound SELECT');
    return real(sql);
  };
  assert.equal((await weekBoard(env, 'u1', NOW)).board[0].total, 69);
  assert.ok((await gamesTop(env, WK)).length);
});
