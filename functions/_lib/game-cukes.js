// Казуал Хаб: мини-игра «Огуречная оборона» (страница /games/cukes/, игра — games/cukes/app.js, правила — rules.js).
// Тир: Васян сидит у миски внизу, сверху волнами идут огурцы, игрок целится и стреляет клубками. Огурец дошёл до миски —
// утащил кусочек корма; корм кончился — конец. Волны идут по часам (WAVE.sec), а не по убитым: огурцы не ждут.
// Счёт — очки за огурцы (POINTS). Проверка, как у «Васян ловит еду»: POST /games/cukes/start — номер игры, score — один
// раз на игру, очков не больше maxScore(ms): каждый вышедший по расписанию огурец — не дороже PER_SPAWN (делящийся
// и два его малыша), боссы — отдельно (spawnsBy, bossesBy; те же числа — в games/cukes/rules.js, сверяет
// tests/game-cukes.test.mjs). Опыт — cukes_play (от PLAY_MIN очков) и cukes_long (продержался LONG_MS), раз в день;
// «Неделя игр» — лучший счёт недели (games-week.js).
import { dayKey } from './levels.js';
import { allPlayedItem } from './games-week.js';

export const CUKES_TZ = 'Europe/Kiev';
// волна длится sec секунд, огурцов в n-й — n0 + nK·(n − 1), выходят ровно через sec/count; босс — в начале каждой
// bossEvery-й волны
export const WAVE = { sec: 20, n0: 6, nK: 2, bossEvery: 5 };
export const POINTS = { cuke: 1, pickle: 2, zig: 2, zuc: 3, split: 2, mini: 1, drone: 3, boss: 30 };
export const PER_SPAWN = 4;
export const MAX_MS = 2 * 3600e3, LONG_MS = 180e3, PLAY_MIN = 20;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;
export const countOf = (n) => WAVE.n0 + WAVE.nK * (n - 1);
// сколько огурцов вышло к секунде t (стая k волны n — на (n − 1)·sec + k·sec/count)
export function spawnsBy(t) {
  if (t < 0) return 0;
  let n = 0;
  for (let w = 1; (w - 1) * WAVE.sec <= t; w++) {
    const c = countOf(w), gap = WAVE.sec / c, t0 = (w - 1) * WAVE.sec;
    n += Math.min(c, Math.floor((t - t0) / gap + 1e-9) + 1);
  }
  return n;
}
// сколько боссов вышло к секунде t: по одному в начале волн bossEvery, 2·bossEvery, … (начавшихся волн — floor(t/sec) + 1)
export const bossesBy = (t) => (t < 0 ? 0 : Math.floor((Math.floor(t / WAVE.sec + 1e-9) + 1) / WAVE.bossEvery));
export const maxScore = (ms) => { const t = Math.max(0, Math.min(MAX_MS, +ms || 0)) / 1000 + 0.25; return PER_SPAWN * spawnsBy(t) + POINTS.boss * bossesBy(t); };

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS cukes_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS cukes_days_day ON cukes_days(day, best)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS cukes_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS cukes_runs_user ON cukes_runs(user_id, at)'),
  ]);
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, CUKES_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare('SELECT best, games FROM cukes_days WHERE user_id = ? AND day = ?').bind(uid, day),
    env.DB.prepare('SELECT MAX(best) AS best, SUM(games) AS games FROM cukes_days WHERE user_id = ?').bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, u.username, u.uname FROM cukes_days d JOIN users u ON u.id = d.user_id
      WHERE d.day = ?2 AND d.games > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best DESC, d.best_at ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day, today: { best: n0(t.best), games: n0(t.games) }, all: { best: n0(a.best), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', score: n0(x.score), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeCukesRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта игра уже сохранена или не начиналась. Сыграй ещё раз.';
  return {
    async 'GET /games/cukes/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    async 'POST /games/cukes/start'({ env, me }) {
      if (h.burst && h.burst('cukes-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      await ensure(env);
      const now = Date.now(), id = runId();
      await env.DB.batch([
        env.DB.prepare('DELETE FROM cukes_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO cukes_runs (id, user_id, at) VALUES (?, ?, ?)').bind(id, me.id, now),
        env.DB.prepare(`DELETE FROM cukes_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM cukes_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      return json({ run: id });
    },
    // { run, score, ms }
    async 'POST /games/cukes/score'({ env, request, me }) {
      if (h.burst && h.burst('cukes:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      const { score, ms } = b;
      if (!Number.isInteger(score) || !Number.isInteger(ms) || score < 0 || ms < 0) return fail(400, 'Счёт и время игры — целые числа.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT at FROM cukes_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM cukes_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (ms > MAX_MS || ms > now - r.at + SLACK_MS) return fail(400, 'Время игры не сходится с часами сервера.');
      if (score > maxScore(ms)) return fail(400, 'Столько огурцов за это время не выйдет.');
      const day = dayKey(now, CUKES_TZ);
      await env.DB.prepare(`INSERT INTO cukes_days (user_id, day, best, best_at, games, at) VALUES (?1, ?2, ?3, ?4, 1, ?4)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at,
          best_at = CASE WHEN excluded.best > best THEN excluded.best_at ELSE best_at END, best = MAX(best, excluded.best)`).bind(me.id, day, score, now).run();
      const items = [];
      if (score >= PLAY_MIN) items.push({ kind: 'cukes_play', ref: day });
      if (ms >= LONG_MS) items.push({ kind: 'cukes_long', ref: day });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now)));
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('cukes xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, score, xp });
    },
  };
}
