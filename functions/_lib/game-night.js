// Казуал Хаб: мини-игра «Не-Васян» (страница /games/night/, игра — games/night/app.js). Хоррор от первого лица: ночью
// в тёмной квартире Васян собирает корм и возвращается на лежанку, а по комнатам ходит Не-Васян — высокая чёрная тень
// кота с белыми глазами. Ночь дня одна на всех (квартира и места корма — по зерну дня, games/night/maps.js — общий
// с сервером обычный скрипт). Счёт — время: чем быстрее вернулся на лежанку со всем кормом, тем лучше.
// Проверка, как у игр на время: POST /games/night/start — номер забега, finish — один раз на забег; побег засчитывается,
// только если собран весь корм и время не меньше minTime (самый короткий обход квартиры бегом) и не больше, чем прошло
// с начала. Сервер помнит лучшее время дня, сколько ночей пережил и сколько раз выходил; лучшие времена дня — среди
// друзей. Опыт — night_win (пережил ночь, раз в день); «Неделя игр» — пережитые ночи недели (games-week.js).
import '../../games/night/maps.js';
import { dayKey } from './levels.js';
import { allPlayedItem } from './games-week.js';

const N = globalThis.CasualNightMaps;
export const NIGHT_TZ = 'Europe/Kiev';
export const MAX_MS = 2 * 3600e3;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: best_ms — лучшее время побега (0 — ещё не пережил), wins — сколько раз пережил, games — сколько раз выходил
    env.DB.prepare('CREATE TABLE IF NOT EXISTS night_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best_ms INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, '
      + 'games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS night_days_day ON night_days(day, best_ms)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS night_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS night_runs_user ON night_runs(user_id, at)'),
  ]);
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
    env.DB.prepare(`SELECT d.user_id AS id, d.best_ms AS ms, u.username, u.uname FROM night_days d JOIN users u ON u.id = d.user_id
      WHERE d.day = ?2 AND d.best_ms > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best_ms ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day,
    today: { best: n0(t.best_ms), wins: n0(t.wins), games: n0(t.games) },
    all: { best: n0(a.best), wins: n0(a.wins), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', ms: n0(x.ms), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeNightRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта ночь уже сохранена или не начиналась. Сыграй ещё раз.';
  return {
    async 'GET /games/night/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новая ночь: номер забега и день (ночь дня — по нему)
    async 'POST /games/night/start'({ env, me }) {
      if (h.burst && h.burst('night-start:' + me.id, 30, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      await ensure(env);
      const now = Date.now(), id = runId(), day = dayKey(now, NIGHT_TZ);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM night_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO night_runs (id, user_id, day, at) VALUES (?, ?, ?, ?)').bind(id, me.id, day, now),
        env.DB.prepare(`DELETE FROM night_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM night_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      return json({ run: id, day });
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
      const r = await env.DB.prepare('SELECT day, at FROM night_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM night_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (b.ms > MAX_MS || b.ms > now - r.at + SLACK_MS) return fail(400, 'Время ночи не сходится с часами сервера.');
      if (b.won && (b.food !== N.FOOD || b.ms < N.minTime(N.nightOf(r.day)))) return fail(400, 'Так быстро эту квартиру не обойти.');
      await env.DB.prepare(`INSERT INTO night_days (user_id, day, best_ms, wins, games, at) VALUES (?1, ?2, ?3, ?4, 1, ?5)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, at = excluded.at,
          best_ms = CASE WHEN excluded.best_ms > 0 AND (best_ms = 0 OR excluded.best_ms < best_ms) THEN excluded.best_ms ELSE best_ms END`)
        .bind(me.id, r.day, b.won ? b.ms : 0, b.won ? 1 : 0, now).run();
      const items = b.won ? [{ kind: 'night_win', ref: r.day }] : [];
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now)));
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('night xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, won: b.won, ms: b.ms, xp });
    },
  };
}
