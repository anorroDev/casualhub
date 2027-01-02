// Казуал Хаб: «Неделя игр» — очки недели по всем Играм Казуала (/games/). Неделя — понедельник–воскресенье по Киеву
// (дни у игр тоже по Киеву). Очки за игру считаются прямо из её таблицы (WEEK_GAMES: SQL на игру), отдельных счётчиков
// нет: новая игра — одна запись в WEEK_GAMES (очки недели и «сыграл сегодня» для «Игромана»).
// На странице /games/ — таблица: я и друзья (GET /games/week). Награды — топ-3 всего сайта (gamesTop): друзья у всех
// разные, и «первое место среди своих» было бы у каждого второго, а рофланы — общая валюта. Как у топа недели по опыту
// (weektop.js): рофланы письмом в «Почту» (gifts kind 'roflans'), без скрывших себя из «Рейтинга» и заблокированных, от
// GW_MIN очков. Первому — ещё опыт games_king и с ним достижение «Король игр». Раскладка ленивая: первый запрос после
// конца недели (GET /games/week или /levels/me), отметка — meta 'games_week'; id письма gtop:<неделя>:<id> и строка
// журнала с ref — неделей ничего не удвоят. Без цикла запросов по людям: топ — один запрос, письма — одна пачка.
// «Игроман» (allPlayedItem): игры после записи результата спрашивают, сыграны ли сегодня все игры, — и добавляют строку
// games_all к своему опыту. Папка _lib не становится адресом сайта.
import { dayKey, shiftDay, weekStart, prefsOf, award, ensureLevels } from './levels.js';

export const GW_TZ = 'Europe/Kiev';
const SETTLE_LAG = 6 * 3600e3;
export const GW_FROM = '2026-11-30'; // первая «Неделя игр» (понедельник): за недели раньше наград нет
export const GW_PRIZE = [50, 35, 25]; // рофланы за 1–3 места всего сайта
export const GW_MIN = 10; // меньше очков за неделю — не в призах

// points — SQL: (user_id, pts) за неделю [?1, ?2) (дни 'YYYY-MM-DD'), очки уже с потолком; played — SQL: строка, если
// человек ?1 сегодня (?2 — день, ?3 — полночь этого дня по Киеву, мс) играл в эту игру. table — без неё игры ещё не было
export const WEEK_GAMES = [
  // лучший счёт недели: очко за каждые 10, не больше 40
  { id: 'catch', title: 'Васянская рыбалка', table: 'catch_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_best) / 10) AS pts FROM catch_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM catch_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // за угаданный день — 10 минус номер попытки (с 1-й — 9, с 6-й — 4); перенесённое из игры без входа (guest) — не в счёт
  { id: 'pixel', title: 'Угадай по пикселям', table: 'pixel_tries',
    points: 'SELECT user_id, SUM(CASE WHEN solved = 1 AND guest = 0 AND diff <> 0 THEN 10 - n ELSE 0 END) AS pts FROM pixel_tries WHERE day >= ?1 AND day < ?2 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM pixel_tries WHERE user_id = ?1 AND day = ?2 AND (n > 0 OR lost = 1)' },
  // счёт каждого дня (места и пары соседей, до 9)
  { id: 'chrono', title: 'Хронология', table: 'chrono_days',
    points: 'SELECT user_id, MIN(63, SUM(CASE WHEN diff <> 0 THEN score ELSE 0 END)) AS pts FROM chrono_days WHERE day >= ?1 AND day < ?2 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM chrono_days WHERE user_id = ?1 AND day = ?2' },
  // лучшая серия недели (hilo_best.wk_best; у строки, которую неделя ещё не трогала, — лучшая серия её дня), не больше 40.
  // Прошлая неделя — pwk и pwk_best: сыграл в понедельник раньше, чем разложили награды, — её очки на месте
  { id: 'hilo', title: 'Выше или ниже', table: 'hilo_best',
    points: 'SELECT user_id, MIN(40, MAX(CASE WHEN wk = ?1 THEN wk_best ELSE 0 END, CASE WHEN pwk = ?1 THEN pwk_best ELSE 0 END, CASE WHEN day >= ?1 AND day < ?2 THEN day_best ELSE 0 END)) AS pts FROM hilo_best GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM hilo_runs WHERE user_id = ?1 AND created_at >= ?3 LIMIT 1' },
  // «Васян Арена»: больше всего пройденных волн за день недели — по 2 очка за волну, победа — ещё 10; не больше 40. Без
  // «Казуального»: волны и победы на нём в rated_waves и rated_win не пишутся
  { id: 'arena', title: 'Васян Арена', table: 'arena_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_waves) * 2 + MAX(rated_win) * 10) AS pts FROM arena_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM arena_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Тыгыдык»: лучшая высота недели (любой режим) — очко за 25 м, не больше 40
  { id: 'tygydyk', title: 'Тыгыдык', table: 'tygydyk_days',
    points: 'SELECT user_id, MIN(40, MAX(MAX(best, best_free)) / 25) AS pts FROM tygydyk_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM tygydyk_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Логика Васяна»: за решённую задачу дня — 10 минус попытки (не меньше 2), не больше 40
  { id: 'logic', title: 'Логика Васяна', table: 'logic_days',
    points: 'SELECT user_id, MIN(40, SUM(CASE WHEN solved = 1 AND diff > 0 THEN MAX(2, 10 - tries) ELSE 0 END)) AS pts FROM logic_days WHERE day >= ?1 AND day < ?2 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM logic_days WHERE user_id = ?1 AND day = ?2 AND tries > 0' },
  // «Не-Васян»: 10 очков за каждую пережитую ночь недели, не больше 40
  { id: 'night', title: 'Не-Васян', table: 'night_days',
    points: 'SELECT user_id, MIN(40, SUM(CASE WHEN wins > 0 THEN 10 ELSE 0 END)) AS pts FROM night_days WHERE day >= ?1 AND day < ?2 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM night_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Огуречная оборона»: лучший счёт недели — очко за каждые 10, не больше 40
  { id: 'cukes', title: 'Огуречная оборона', table: 'cukes_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_best) / 10) AS pts FROM cukes_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM cukes_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Змейка с Васяном»: лучший счёт недели — очко за 2 съеденных, не больше 40
  { id: 'snake', title: 'Змейка с Васяном', table: 'snake_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_best) / 2) AS pts FROM snake_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM snake_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Затопленный подвал»: лучший счёт недели — очко за 10, не больше 40
  { id: 'cellar', title: 'Затопленный подвал', table: 'cellar_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_best) / 10) AS pts FROM cellar_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM cellar_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Васян-сапёр»: лучший счёт недели (победа) — очко за 7, не больше 40
  { id: 'mines', title: 'Васян-сапёр', table: 'mines_days',
    points: 'SELECT user_id, MIN(40, MAX(rated_best) / 7) AS pts FROM mines_days WHERE day >= ?1 AND day < ?2 AND games > 0 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM mines_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
  // «Казуалстоун»: 10 очков за каждый день с победой, не больше 40
  { id: 'duel', title: 'Казуалстоун', table: 'duel_days',
    points: 'SELECT user_id, MIN(40, SUM(CASE WHEN rated_best > 0 THEN 10 ELSE 0 END)) AS pts FROM duel_days WHERE day >= ?1 AND day < ?2 GROUP BY user_id',
    played: 'SELECT 1 AS ok FROM duel_days WHERE user_id = ?1 AND day = ?2 AND games > 0' },
];

// колонки «Недели игр» в таблицах, созданных раньше: перенесённые попытки «Пикселей» (pixel_tries.guest) и лучшая серия
// недели «Выше или ниже» (hilo_best.wk, wk_best и прошлая неделя — pwk, pwk_best). Новые таблицы игры создают уже с ними; это зовут и игры, и «Неделя игр»
// и сложность «Васян Арены» (arena_runs.diff, arena_days.best_diff; rated_waves и rated_win — волны и победы без «Казуального»:
// у старых строк сложности не было, поэтому при добавлении они копируются из waves и win — третий элемент, SQL после колонки)
// Сложность остальных игр (functions/_lib/game-diff.js): у строк, записанных до неё, — «Дефолтный» (DEFAULT 1).
const COLS = { pixel_tries: [['guest', 'INTEGER NOT NULL DEFAULT 0'], ['diff', 'INTEGER NOT NULL DEFAULT 1'], ['lost', 'INTEGER NOT NULL DEFAULT 0']], chrono_days: [['diff', 'INTEGER NOT NULL DEFAULT 1'], ['lost', 'INTEGER NOT NULL DEFAULT 0']], hilo_best: [['wk', 'TEXT'], ['wk_best', 'INTEGER NOT NULL DEFAULT 0'], ['pwk', 'TEXT'], ['pwk_best', 'INTEGER NOT NULL DEFAULT 0'], ['best_diff', 'INTEGER NOT NULL DEFAULT 1']],
  hilo_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']],
  logic_days: [['diff', 'INTEGER NOT NULL DEFAULT 1'], ['hinted', 'INTEGER NOT NULL DEFAULT 0']],
  logic_levels: [['rated', 'INTEGER NOT NULL DEFAULT 1']],
  // best_diff — раньше rated_best: на него опирается заполнение (казуальный рекорд, записанный в миг добавления, не в зачёт)
  catch_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']],
  catch_days: [['best_diff', 'INTEGER NOT NULL DEFAULT 1'], ['rated_best', 'INTEGER NOT NULL DEFAULT 0', 'UPDATE catch_days SET rated_best = best WHERE best_diff <> 0'], ['v', 'INTEGER NOT NULL DEFAULT 1']],
  tygydyk_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']], tygydyk_days: [['best_diff', 'INTEGER NOT NULL DEFAULT 1']],
  night_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']], night_days: [['best_diff', 'INTEGER NOT NULL DEFAULT 1']],
  cukes_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']],
  cukes_days: [['best_diff', 'INTEGER NOT NULL DEFAULT 1'], ['rated_best', 'INTEGER NOT NULL DEFAULT 0', 'UPDATE cukes_days SET rated_best = best WHERE best_diff <> 0']],
  arena_runs: [['diff', 'INTEGER NOT NULL DEFAULT 1']],
  arena_days: [['best_diff', 'INTEGER NOT NULL DEFAULT 1'], ['rated_win', 'INTEGER NOT NULL DEFAULT 0'], ['rated_waves', 'INTEGER NOT NULL DEFAULT 0', 'UPDATE arena_days SET rated_waves = waves, rated_win = win']] };
const colsDone = new WeakSet(); // по базе: в тестах их несколько, в Worker'е одна
// Колонки всех таблиц — одним обращением к базе (пачка PRAGMA), а не по запросу на таблицу: это зовёт первый запрос каждого
// изолята ко всякой игре, а обращений к D1 у запроса — 50 на всё (сохранение счёта с опытом и так берёт около тридцати).
// Не прошла пачка или в ней пусто у всех таблиц (игр ещё не было — или пачка PRAGMA не отдала строк) — по одному, как раньше
async function columnsOf(env, tables) {
  const one = (t) => env.DB.prepare(`PRAGMA table_info(${t})`);
  let got = null;
  try { got = await env.DB.batch(tables.map(one)); } catch (e) { got = null; }
  if (!got || !got.some((r) => r && (r.results || []).length)) { got = []; for (const t of tables) got.push(await one(t).all()); }
  return new Map(tables.map((t, i) => [t, ((got[i] && got[i].results) || []).map((c) => c.name)]));
}
export async function weekColumns(env) {
  if (colsDone.has(env.DB)) return;
  let all = true;
  const names = await columnsOf(env, Object.keys(COLS));
  for (const [t, cols] of Object.entries(COLS)) {
    if (!names.get(t).length) { all = false; continue; } // таблицы ещё нет — игра создаст её сразу с колонками
    const have = new Set(names.get(t));
    for (const [c, type, then] of cols) {
      if (have.has(c)) continue;
      // колонка и её заполнение из старых строк — одной пачкой (это одна транзакция): заполнение не прошло — нет и колонки, и
      // следующий запрос начнёт заново. Иначе колонка осталась бы пустой навсегда: заполняет только тот, кто её добавил.
      // «duplicate column» — её только что добавил (и заполнил) параллельный запрос
      const q = [env.DB.prepare(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`)];
      if (then) q.push(env.DB.prepare(then));
      try { await env.DB.batch(q); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    }
  }
  if (all) colsDone.add(env.DB);
}

// какие таблицы игр уже есть (игры, в которые ещё не играли, в счёт не берутся — их таблиц нет)
async function gamesHere(env) {
  const names = WEEK_GAMES.map((g) => g.table).concat('hilo_runs', 'user_level');
  const { results } = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${names.map(() => '?').join(', ')})`).bind(...names).all();
  const have = new Set((results || []).map((r) => r.name));
  return { games: WEEK_GAMES.filter((g) => have.has(g.table)), have };
}
// по запросу на игру одной пачкой, суммы — здесь: D1 не пускает больше 5 SELECT в одном UNION
async function pointsOf(env, games, sql, args) {
  const got = await env.DB.batch(games.map((g) => env.DB.prepare(sql(g.points)).bind(...args)));
  return got.flatMap((r, i) => (r.results || []).map((x) => ({ ...x, game: games[i].id })));
}
// сколько параметров (?1…?3) берёт запрос: лишние SQLite не принимает
const argsFor = (sql, all) => all.slice(0, Math.max(0, ...[...sql.matchAll(/\?(\d)/g)].map((m) => +m[1])));

// полночь по Киеву, с которой начинается день day (зимой UTC+2, летом UTC+3)
export function dayStartAt(day) {
  const utc = Date.parse(day + 'T00:00:00Z');
  for (const h of [2, 3, 1, 4]) { const t = utc - h * 3600e3; if (dayKey(t, GW_TZ) === day && dayKey(t - 1, GW_TZ) !== day) return t; }
  return utc - 2 * 3600e3;
}
export const weekOf = (now) => weekStart(dayKey(now, GW_TZ));
// когда кончается неделя: полночь на следующий понедельник по Киеву
export const weekEnds = (now) => dayStartAt(shiftDay(weekOf(now), 7));

// таблица недели: я и друзья (принятые), у кого есть очки; места — по сумме, у равных место одно
export async function weekBoard(env, uid, now = Date.now()) {
  const week = weekOf(now), ends = weekEnds(now);
  await weekColumns(env);
  const { games } = await gamesHere(env);
  if (!games.length) return { week, ends, board: [] };
  const results = await pointsOf(env, games, (points) => `SELECT g.user_id AS id, g.pts, u.username, u.uname FROM (${points}) g
    JOIN users u ON u.id = g.user_id AND COALESCE(u.banned, 0) = 0
    WHERE g.pts > 0 AND (g.user_id = ?3 OR g.user_id IN (SELECT CASE WHEN f.a = ?3 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?3 OR f.b = ?3) AND f.status = 'accepted'))`, [week, shiftDay(week, 7), uid]);
  const by = new Map();
  for (const r of results) {
    if (!by.has(r.id)) by.set(r.id, { id: r.id, username: r.username || '', handle: r.uname || '', me: r.id === uid, place: 0, total: 0, by: Object.fromEntries(WEEK_GAMES.map((g) => [g.id, 0])) });
    const row = by.get(r.id), pts = Math.max(0, Math.floor(+r.pts || 0));
    row.by[r.game] = pts;
    row.total += pts;
  }
  const board = [...by.values()].sort((a, b) => b.total - a.total || (a.me ? -1 : b.me ? 1 : a.username.localeCompare(b.username)));
  board.forEach((r) => { r.place = 1 + board.filter((x) => x.total > r.total).length; });
  return { week, ends, board };
}

// топ-3 недели wk всего сайта: от GW_MIN очков, без заблокированных и скрывших себя из «Рейтинга». Аккаунт должен быть
// заведён до начала недели: иначе призы собирали бы однодневки со скриптом
export async function gamesTop(env, wk) {
  await weekColumns(env);
  const { games, have } = await gamesHere(env);
  if (!games.length) return [];
  const lv = have.has('user_level');
  const rows = await pointsOf(env, games, (points) => `SELECT g.user_id AS id, g.pts${lv ? ', ul.prefs AS prefs' : ''} FROM (${points}) g
    JOIN users u ON u.id = g.user_id AND COALESCE(u.banned, 0) = 0 AND COALESCE(u.created_at, 0) <= ${Date.parse(wk)}${lv ? ' LEFT JOIN user_level ul ON ul.user_id = g.user_id' : ''}
    WHERE g.pts > 0`, [wk, shiftDay(wk, 7)]);
  const sum = new Map();
  for (const r of rows) {
    if (!sum.has(r.id)) sum.set(r.id, { id: r.id, prefs: r.prefs, total: 0 });
    sum.get(r.id).total += +r.pts || 0;
  }
  const results = [...sum.values()].filter((r) => r.total >= GW_MIN).sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1));
  return results.filter((r) => !prefsOf(r).hideBoard).slice(0, GW_PRIZE.length)
    .map((r, i) => ({ id: r.id, total: r.total, place: i + 1, prize: GW_PRIZE[i] }));
}

// неделя в письме — числами («30.11–6.12»): письмо переводится шаблоном (lang-*.js), а название месяца в нём осталось бы русским
const range = (wk) => { const f = (d) => `${+d.slice(8)}.${d.slice(5, 7)}`; return `${f(wk)}–${f(shiftDay(wk, 6))}`; };
// разложить награды за прошлую неделю, если ещё не разложены. Сколько писем ушло (0 — уже было или неделя до запуска)
let settled = '';
export async function settleGamesWeek(env, now = Date.now()) {
  const prev = shiftDay(weekOf(now), -7);
  // забег, начатый в воскресенье, можно досдать ещё 6 часов (он идёт в тот день) — неделю раскладываем после этого
  if (now < dayStartAt(weekOf(now)) + SETTLE_LAG) return 0;
  if (settled >= prev) return 0;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)').run();
  const m = await env.DB.prepare("SELECT v FROM meta WHERE k = 'games_week'").first();
  if (m && m.v >= prev) { settled = m.v; return 0; }
  let n = 0;
  if (prev >= GW_FROM) {
    const top = await gamesTop(env, prev);
    if (top.length) {
      await ensureLevels(env); // письма — в gifts (их таблица — у уровней)
      // сначала письма (повтор ничего не удвоит), потом «Король игр», последней — отметка, что неделя разложена
      await env.DB.batch(top.map((t) => env.DB.prepare("INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at, until, by_id) VALUES (?, ?, 'roflans', ?, ?, ?, ?, NULL, NULL)").bind(
        `gtop:${prev}:${t.id}`, t.id, `Неделя игр: ${t.place}-е место`,
        // без «набрал N очков»: число после двоеточия не склоняется ни в одном из трёх языков
        `Очки за неделю ${range(prev)} в Играх Казуала: ${t.total}. Это ${t.place}-е место на сайте. Награда — ${t.prize} рофланов${t.place === 1 ? ' и достижение «Король игр»' : ''}.`,
        t.prize, now,
      )));
      await award(env, top[0].id, 'games_king', prev, { now });
      n = top.length;
    }
  }
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('games_week', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1 WHERE v < ?1").bind(prev).run();
  settled = prev;
  return n;
}
// для тестов: забыть, какая неделя уже разложена в этом процессе
export const forgetGamesWeek = () => { settled = ''; };

// «Игроман»: сегодня (по Киеву) сыграны все игры недели — строка опыта games_all (раз в день, levels.js). Игры добавляют
// её к своему опыту после записи результата. Одна пачка запросов; игры, в которую ещё не играл никто, нет — и строки нет
export async function allPlayedItem(env, uid, now = Date.now()) {
  if (!uid) return [];
  const day = dayKey(now, GW_TZ), start = dayStartAt(day);
  const { games, have } = await gamesHere(env);
  if (games.length < WEEK_GAMES.length || !have.has('hilo_runs')) return [];
  const got = await env.DB.batch(WEEK_GAMES.map((g) => env.DB.prepare(g.played).bind(...argsFor(g.played, [uid, day, start]))));
  return got.every((r) => (r.results || []).length) ? [{ kind: 'games_all', ref: day }] : [];
}

export function makeGamesWeekRoutes(h) {
  const { json } = h;
  return {
    // таблица недели (я и друзья), когда кончается неделя, награды. Заодно раскладывает прошлую неделю
    async 'GET /games/week'({ env, me }) {
      const now = Date.now();
      try { await settleGamesWeek(env, now); } catch (e) { console.error('games week settle', e && e.message); }
      const b = await weekBoard(env, me.id, now);
      return json({ ...b, now, games: WEEK_GAMES.map(({ id, title }) => ({ id, title })), prize: GW_PRIZE, min: GW_MIN });
    },
  };
}
