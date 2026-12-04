// Казуал Хаб: мини-игра «Не-Васян» (страница /games/night/, игра — games/night/app.js). Хоррор от первого лица: ночью
// в тёмной квартире Васян собирает корм и возвращается на лежанку, а по комнатам ходит Не-Васян — высокая чёрная тень
// кота с белыми глазами. Ночь дня одна на всех (квартира и места корма — по зерну дня, games/night/maps.js — общий
// с сервером обычный скрипт). Счёт — время: чем быстрее вернулся на лежанку со всем кормом, тем лучше.
// Проверка, как у игр на время: POST /games/night/start — номер забега, finish — один раз на забег; побег засчитывается,
// только если собран весь корм и время не меньше minTime (самый короткий обход квартиры бегом) и не больше, чем прошло
// с начала. Сервер помнит лучшее время дня, сколько ночей пережил и сколько раз выходил; лучшие времена дня — среди
// друзей. Опыт — night_win (пережил ночь, раз в день); «Неделя игр» — пережитые ночи недели (games-week.js).
// Сложность (game-diff.js; что она меняет в ночи — NM.DIFF в maps.js) приходит в start и лежит у ночи (night_runs.diff),
// у лучшего времени дня — его сложность (night_days.best_diff). «Казуальный» (rated: false) — тренировка: ночь
// засчитывается как сыгранная (games — для «Игромана»), но пережитая ночь не идёт ни в wins и best_ms (рекорды, список
// друзей, «Неделя игр»), ни в опыт night_win. Сравнивается само время — множителя нет.
import '../../games/night/maps.js';
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { diffOf, isRated } from './game-diff.js';

const N = globalThis.CasualNightMaps;
export const NIGHT_TZ = 'Europe/Kiev';
export const MAX_MS = 2 * 3600e3;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: best_ms — лучшее время побега (0 — ещё не пережил), best_diff — его сложность, wins — сколько раз пережил,
    // games — сколько раз выходил. best_ms и wins — без «Казуального» (он добавляет только games). У таблиц, созданных до
    // сложности, best_diff и night_runs.diff добавляет weekColumns (DEFAULT 1 — «Дефолтный»: тогда другой игры и не было)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS night_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best_ms INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, '
      + 'games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, best_diff INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS night_days_day ON night_days(day, best_ms)'),
    // начатые ночи: день (ночь дня — по нему) и сложность
    env.DB.prepare('CREATE TABLE IF NOT EXISTS night_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS night_runs_user ON night_runs(user_id, at)'),
  ]);
  await weekColumns(env); // сложность у таблиц, созданных до неё
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, NIGHT_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare('SELECT best_ms, wins, games FROM night_days WHERE user_id = ? AND day = ?').bind(uid, day),
    env.DB.prepare('SELECT MIN(CASE WHEN best_ms > 0 THEN best_ms END) AS best, SUM(wins) AS wins, SUM(games) AS games FROM night_days WHERE user_id = ?').bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best_ms AS ms, d.best_diff AS diff, u.username, u.uname FROM night_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.best_ms > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best_ms ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day,
    today: { best: n0(t.best_ms), wins: n0(t.wins), games: n0(t.games) },
    all: { best: n0(a.best), wins: n0(a.wins), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', ms: n0(x.ms), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeNightRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта ночь уже сохранена или не начиналась. Сыграй ещё раз.';
  return {
    async 'GET /games/night/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новая ночь: { diff: 0–4 } → номер забега, день (ночь дня — по нему) и сложность (чужая или без неё — «Дефолтный»)
    async 'POST /games/night/start'({ env, request, me }) {
      if (h.burst && h.burst('night-start:' + me.id, 30, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      await ensure(env);
      const now = Date.now(), id = runId(), day = dayKey(now, NIGHT_TZ), diff = diffOf(b.diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM night_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO night_runs (id, user_id, day, at, diff) VALUES (?, ?, ?, ?, ?)').bind(id, me.id, day, now, diff),
        env.DB.prepare(`DELETE FROM night_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM night_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      // брошенные ночи тех, кто больше не заходит (свои чистятся выше), — изредка, как у других игр
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM night_runs WHERE at < ?').bind(now - RUN_TTL).run();
      return json({ run: id, day, diff });
    },
    // { run, won, ms, food } — чем кончилась ночь: won — вернулся на лежанку со всем кормом, ms — сколько шла (без пауз)
    async 'POST /games/night/finish'({ env, request, me }) {
      if (h.burst && h.burst('night:' + me.id, 30, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      if (typeof b.won !== 'boolean' || !Number.isInteger(b.ms) || b.ms < 0 || !Number.isInteger(b.food) || b.food < 0) return fail(400, 'Итог ночи — да или нет, время и корм — целые числа.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT day, at, diff FROM night_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM night_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (b.ms > MAX_MS || b.ms > now - r.at + SLACK_MS) return fail(400, 'Время ночи не сходится с часами сервера.');
      if (b.won && (b.food !== N.FOOD || b.ms < N.minTime(N.nightOf(r.day)))) return fail(400, 'Так быстро эту квартиру не обойти.');
      // «Казуальный» — только games: пережитая ночь на нём не идёт ни в рекорды и «Неделю игр», ни в опыт за победу
      const diff = diffOf(r.diff), rated = isRated(diff), win = b.won && rated;
      // в SET справа — значения до записи: best_diff меняется вместе с best_ms
      await env.DB.prepare(`INSERT INTO night_days (user_id, day, best_ms, wins, games, at, best_diff) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, at = excluded.at,
          best_diff = CASE WHEN excluded.best_ms > 0 AND (best_ms = 0 OR excluded.best_ms < best_ms) THEN excluded.best_diff ELSE best_diff END,
          best_ms = CASE WHEN excluded.best_ms > 0 AND (best_ms = 0 OR excluded.best_ms < best_ms) THEN excluded.best_ms ELSE best_ms END`)
        .bind(me.id, r.day, win ? b.ms : 0, win ? 1 : 0, now, win ? diff : 1).run();
      const items = win ? [{ kind: 'night_win', ref: r.day }] : [];
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now)));
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('night xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, won: b.won, ms: b.ms, diff, rated, xp });
    },
  };
}
