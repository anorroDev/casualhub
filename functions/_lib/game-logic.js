// Казуал Хаб: мини-игра «Логика Васяна» (страница /games/logic/, поле — games/logic/app.js). Головоломка: Васян ходит
// сам по своим правилам (движок — games/logic/engine.js, один на страницу, сервер и тесты), игрок заранее ставит на поле
// огурцы, коробки, клубки и рыбок из запаса уровня и пускает Васяна; цель — съесть весь корм и дойти до лежанки.
// Уровни (кампания, по порядку) и задачи дня — games/logic/levels.js: каждую решатель в tests/game-logic.test.mjs
// проверяет — решение есть, меньшим числом вещей не решается. Звёзды: вещей не больше par — три, на одну больше — две,
// иначе одна.
// Решения сервер не берёт на веру: прогоняет расстановку в том же движке. Решения задач дня — только в зашифрованных ответах
// (answers.js, logic): подсказку — решение задачи дня — сервер отдаёт в hint только вошедшему, у которого сегодня столько
// неудачных попыток, сколько велит сложность (на «Дефолтном» — HINT_AFTER). Без ключа ответов подсказки нет, остальное
// работает. Задача дня — одна на всех (день по Киеву,
// №1 — LAUNCH, по кругу по DAILY); попытки и время дня — logic_days (время — сколько прошло с первого открытия задачи
// на странице, его сервер не проверяет и только сортирует по нему друзей при равных попытках); пройденные уровни
// кампании со звёздами — logic_levels (прогресс общий для устройств). Опыт — logic_day (решил задачу дня, раз в день)
// и logic_level (впервые прошёл уровень, ref — его id). «Неделя игр» — решённые задачи дня (games-week.js).
// Сложность (LV.DIFF в levels.js, номер — как в game-diff.js): подсказка раньше, позже, одной вещью или никогда; на
// «Хардкорщике» у задачи дня LV.DIFF[4].tries попыток. Сложность задачи дня приходит с первой попыткой дня и до завтра не
// меняется (logic_days.diff). «Казуальный» — тренировка: задача дня — без списка друзей, «Недели игр» и опыта logic_day,
// уровень — без опыта logic_level (его даёт первое прохождение не на «Казуальном», logic_levels.rated).
import '../../games/logic/engine.js';
import '../../games/logic/levels.js';
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { answers } from './answers.js';
import { DIFF_DEF, diffOf, isRated } from './game-diff.js';

const E = globalThis.CasualLogicEngine, LV = globalThis.CasualLogicLevels;
export const LOGIC_TZ = 'Europe/Kiev';
export const LAUNCH = LV.LAUNCH; // задача №1 — в levels.js (после выхода не менять: от неё номера и порядок)
const BOARD_N = 20, MAX_TRIES = 999;
export const LOGIC_DIFF = LV.DIFF;
// столько неудачных попыток задачи дня на «Дефолтном» — и сервер отдаёт подсказку (на странице — по вещи за раз)
export const HINT_AFTER = LV.DIFF[DIFF_DEF].hint;
export const OUT_TRIES = 'Попытки задачи дня кончились. Завтра будет новая.';
export const dayNumber = (day) => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(LAUNCH + 'T00:00:00Z')) / 864e5) + 1;
export function puzzleOf(day) {
  const n = dayNumber(day), list = LV.DAILY;
  return { n, level: list[(((n - 1) % list.length) + list.length) % list.length] };
}
export const starsOf = (items, par) => (items <= par ? 3 : items === par + 1 ? 2 : 1);
const view = (L) => ({ id: L.id, name: L.name || '', map: L.map, items: L.items, par: L.par });

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // задача дня: попытки (прогонов с ошибкой и победный), решил ли, сколько вещей в решении, время со страницы, сложность
    // (с первой попытки дня)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS logic_days (user_id TEXT NOT NULL, day TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0, '
      + 'items INTEGER NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1, hinted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS logic_days_day ON logic_days(day, solved)'),
    // уровни кампании: лучшие звёзды; rated — проходил не на «Казуальном» (опыт logic_level уже дан)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS logic_levels (user_id TEXT NOT NULL, level TEXT NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL, rated INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, level))'),
  ]);
  await weekColumns(env); // у таблиц, созданных до сложности, колонок diff и rated ещё нет
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
// расстановка со страницы: [{ i, k }] — только числа и буквы вещей
const cleanPlace = (v) => (Array.isArray(v) ? v.slice(0, 12).map((q) => ({ i: q && Number.isInteger(q.i) ? q.i : -1, k: q && typeof q.k === 'string' ? q.k.slice(0, 1) : '' })) : null);

async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, LOGIC_TZ), { n, level } = puzzleOf(day);
  const [mine, board, fr, lv] = await env.DB.batch([
    env.DB.prepare('SELECT tries, solved, items, ms, diff, hinted FROM logic_days WHERE user_id = ? AND day = ?').bind(uid, day),
    // друзья — без «Казуального» (тренировка); при равных попытках выше та, что решена на более трудной сложности
    env.DB.prepare(`SELECT d.user_id AS id, d.tries, d.solved, d.items, d.ms, d.diff, u.username, u.uname FROM logic_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.tries > 0 AND d.diff > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.solved DESC, d.tries ASC, d.diff DESC, d.items ASC, d.ms ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
    env.DB.prepare('SELECT level, stars FROM logic_levels WHERE user_id = ?').bind(uid),
  ]);
  const m = (mine.results || [])[0] || {};
  const tries = n0(m.tries), solved = !!m.solved;
  // сложность задачи дня — с первой попытки; до неё её нет (страница даёт выбрать)
  const diff = tries > 0 ? diffOf(m.diff) : null, D = diff == null ? null : LV.DIFF[diff];
  // подсказка — только по просьбе (POST /games/logic/hint): взял — опыт за задачу дня вдвое меньше
  let hint = null;
  const hintReady = !solved && !!(D && D.hint && tries >= D.hint);
  if (hintReady && m.hinted) {
    try { const sol = (await answers(env)).logic[level.id] || []; hint = D.items ? sol.slice(0, D.items) : sol; } catch (e) { console.error('logic hint', e && e.message); }
  }
  return {
    day, n, puzzle: view(level),
    // out — попытки «Хардкорщика» кончились, задача дня закрыта до завтра
    mine: { tries, solved, items: n0(m.items), ms: n0(m.ms), diff, out: !!(D && D.tries && !solved && tries >= D.tries) },
    // подсказка: решение задачи дня (на «Сложном» — одна его вещь) — после стольких неудачных попыток, сколько велит
    // сложность (пока не решена; победная попытка — последняя). На «Жестоком» и «Хардкорщике» её нет
    hint, hintReady,
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', tries: n0(x.tries), solved: !!x.solved, items: n0(x.items), ms: n0(x.ms), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
    levels: Object.fromEntries((lv.results || []).map((r) => [r.level, n0(r.stars)])),
  };
}

export function makeLogicRoutes(h) {
  const { json, fail } = h;
  const give = async (env, request, me, items, now) => {
    if (!h.lvGive) return 0;
    try {
      items.push(...(await allPlayedItem(env, me.id, now)));
      if (!items.length) return 0;
      const r = await h.lvGive(env, request, me, me.id, items);
      return n0(r && r.gained);
    } catch (e) { console.error('logic xp', e && e.message); return 0; }
  };
  return {
    // задача дня, мои попытки, друзья и пройденные уровни
    async 'GET /games/logic/day'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // попытка задачи дня: { day, place, ms, diff } — сервер прогоняет её сам. Решённая раньше — попытки больше не считаются.
    // diff берётся только у первой попытки дня (нет или чужая — «Дефолтный»), дальше — записанная
    async 'POST /games/logic/try'({ env, request, me }) {
      if (h.burst && h.burst('logic:' + me.id, 60, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const now = Date.now(), day = dayKey(now, LOGIC_TZ);
      if (b.day !== day) return fail(409, 'Задача дня уже сменилась. Обнови страницу.');
      const place = cleanPlace(b.place);
      if (!place) return fail(400, 'Расстановка — список вещей.');
      const ms = Number.isInteger(b.ms) && b.ms >= 0 ? Math.min(b.ms, 24 * 3600e3) : 0;
      await ensure(env);
      const { level } = puzzleOf(day);
      const r = E.simulate(level, place, { frames: false });
      if (r.why === 'bad') return fail(400, r.error);
      const prev = await env.DB.prepare('SELECT solved, tries, diff, hinted FROM logic_days WHERE user_id = ? AND day = ?').bind(me.id, day).first();
      if (prev && prev.solved) return json({ ...(await stateOf(env, me.id, now)), ok: r.ok, why: r.why, already: true });
      const first = !(prev && n0(prev.tries) > 0);
      const diff = first ? diffOf(b.diff) : diffOf(prev.diff), cap = LV.DIFF[diff].tries;
      if (cap && !first && n0(prev.tries) >= cap) return fail(409, OUT_TRIES);
      // попытка записывается, только если задача ещё не решена и (на «Хардкорщике») попытки не кончились — так и
      // одновременные запросы не насчитают лишнего. Сложность — только у первой записи дня
      const w = await env.DB.prepare(`INSERT INTO logic_days (user_id, day, tries, solved, items, ms, at, diff) VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT(user_id, day) DO UPDATE SET tries = MIN(${MAX_TRIES}, tries + 1), solved = ?3, items = ?4, ms = ?5, at = ?6
        WHERE logic_days.solved = 0 AND (?8 = 0 OR logic_days.tries < ?8)
        RETURNING diff, tries`)
        .bind(me.id, day, r.ok ? 1 : 0, r.ok ? place.length : 0, r.ok ? ms : 0, now, diff, cap).first();
      if (!w) {
        const st = await stateOf(env, me.id, now);
        return st.mine.solved ? json({ ...st, ok: r.ok, why: r.why, already: true }) : fail(409, OUT_TRIES);
      }
      // сложность дня — та, что записана: две первые попытки разом (две вкладки с разной сложностью) — у дня сложность той,
      // что записалась первой, и опыт второй считается по ней же, а не по присланной
      const saved = diffOf(w.diff);
      // опыт за решение — не на «Казуальном»; «Игромана» проверяет первая попытка дня (с ней задача дня уже сыграна, даже
      // неудачная) и решение
      const items = r.ok && isRated(saved) ? [{ kind: 'logic_day', ref: day, ...(prev && prev.hinted ? { half: true } : {}) }] : [];
      const xp = items.length || +w.tries === 1 ? await give(env, request, me, items, now) : 0;
      return json({ ...(await stateOf(env, me.id, now)), ok: r.ok, why: r.why, stars: r.ok ? starsOf(place.length, level.par) : 0, xp, diff: saved });
    },
    // взять подсказку к задаче дня: { day } — только когда неудач уже столько, сколько велит сложность
    async 'POST /games/logic/hint'({ env, request, me }) {
      if (h.burst && h.burst('logic:' + me.id, 60, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const now = Date.now(), day = dayKey(now, LOGIC_TZ);
      if (b.day !== day) return fail(409, 'Задача дня уже сменилась. Обнови страницу.');
      await ensure(env);
      const row = await env.DB.prepare('SELECT tries, solved, diff FROM logic_days WHERE user_id = ? AND day = ?').bind(me.id, day).first();
      const D = row && LV.DIFF[diffOf(row.diff)];
      if (!row || row.solved || !D.hint || row.tries < D.hint) return fail(409, 'Подсказки пока нет.');
      await env.DB.prepare('UPDATE logic_days SET hinted = 1 WHERE user_id = ? AND day = ?').bind(me.id, day).run();
      return json(await stateOf(env, me.id, now));
    },
    // уровень кампании пройден: { id, place, diff, hinted } — проверка тем же движком, звёзды — лучшие (с любой сложности: это
    // прогресс), опыт logic_level — за первое прохождение не на «Казуальном»
    async 'POST /games/logic/level'({ env, request, me }) {
      if (h.burst && h.burst('logic:' + me.id, 60, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const level = LV.LEVELS.find((x) => x.id === b.id);
      if (!level) return fail(404, 'Такого уровня нет.');
      const place = cleanPlace(b.place);
      if (!place) return fail(400, 'Расстановка — список вещей.');
      const r = E.simulate(level, place, { frames: false });
      if (!r.ok) return fail(400, r.error || 'Так Васян до лежанки не дойдёт.');
      await ensure(env);
      const diff = diffOf(b.diff), rated = isRated(diff) ? 1 : 0;
      const now = Date.now(), stars = starsOf(place.length, level.par);
      const was = await env.DB.prepare('SELECT stars, rated FROM logic_levels WHERE user_id = ? AND level = ?').bind(me.id, level.id).first();
      await env.DB.prepare('INSERT INTO logic_levels (user_id, level, stars, at, rated) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id, level) DO UPDATE SET stars = MAX(stars, ?3), at = ?4, rated = MAX(rated, ?5)')
        .bind(me.id, level.id, stars, now, rated).run();
      const xp = rated && !(was && was.rated) ? await give(env, request, me, [{ kind: 'logic_level', ref: level.id, ...(b.hinted === true ? { half: true } : {}) }], now) : 0;
      return json({ ...(await stateOf(env, me.id, now)), ok: true, stars, xp, diff });
    },
  };
}
