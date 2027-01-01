// Казуал Хаб: общая серверная часть простых игр без сложности («Змейка с Васяном», «Васян-сапёр»).
// Схема, как у «Огуречной обороны»: POST /games/<id>/start — номер игры, POST /games/<id>/score — один раз на игру,
// счёт проверяется потолком по времени (cfg.check); таблицы <id>_days (лучший счёт за день) и <id>_runs (начатые игры).
// Опыт — cfg.kind (раз в день), «Неделя игр» — по <id>_days.rated_best (games-week.js), «Игроман» — allPlayedItem.
import { dayKey } from './levels.js';
import { allPlayedItem } from './games-week.js';

export const SIMPLE_TZ = 'Europe/Kiev';
const MAX_MS = 2 * 3600e3, RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 2e3, BOARD_N = 20;
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

const BAD_RUN = 'Эта игра уже сохранена или не начиналась. Сыграй ещё раз.';
const runOf = (b) => (/^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '');

// cfg: { id, check(score, ms) → текст ошибки или '', kind, playMin, schema?: [SQL], routes?(h, kit) → свои маршруты поверх общих }
export function makeSimpleGame(cfg) {
  const T = cfg.id + '_days', R = cfg.id + '_runs';
  const ready = new WeakSet();
  async function ensure(env) {
    if (ready.has(env.DB)) return;
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS ${T} (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, rated_best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS ${T}_day ON ${T}(day, best)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS ${R} (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS ${R}_user ON ${R}(user_id, at)`),
      ...(cfg.schema || []).map((sql) => env.DB.prepare(sql)),
    ]);
    ready.add(env.DB);
  }
  async function stateOf(env, uid, now) {
    await ensure(env);
    const day = dayKey(now, SIMPLE_TZ);
    const [today, all, board, fr] = await env.DB.batch([
      env.DB.prepare(`SELECT best, games FROM ${T} WHERE user_id = ? AND day = ?`).bind(uid, day),
      env.DB.prepare(`SELECT MAX(best) AS best, SUM(games) AS games FROM ${T} WHERE user_id = ?`).bind(uid),
      env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, u.username, u.uname FROM ${T} d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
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
  // результат игры: лучший за день и опыт. Запись и удаление строки игры — одним batch: сбой базы не теряет результат,
  // а записывает только тот, кто застал строку (null — игру уже засчитали). extra — что удалить вместе с ней
  async function record(h, { env, request, me }, score, now, run, extra = []) {
    const day = dayKey(now, SIMPLE_TZ);
    const [, del] = await env.DB.batch([env.DB.prepare(`INSERT INTO ${T} (user_id, day, best, best_at, games, at, rated_best)
      SELECT ?1, ?2, ?3, ?4, 1, ?4, ?3 WHERE EXISTS (SELECT 1 FROM ${R} WHERE id = ?5 AND user_id = ?1)
      ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at,
        best_at = CASE WHEN excluded.best > best THEN excluded.best_at ELSE best_at END,
        best = MAX(best, excluded.best), rated_best = MAX(rated_best, excluded.rated_best)`).bind(me.id, day, score, now, run),
      env.DB.prepare(`DELETE FROM ${R} WHERE id = ? AND user_id = ?`).bind(run, me.id),
      ...extra,
    ]);
    if (!(del.meta && del.meta.changes)) return null;
    const items = [];
    if (score >= cfg.playMin) items.push({ kind: cfg.kind, ref: day });
    let xp = 0;
    if (h.lvGive) {
      try {
        items.push(...(await allPlayedItem(env, me.id, now)));
        if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
      } catch (e) { console.error(cfg.id + ' xp', e && e.message); }
    }
    return { ...(await stateOf(env, me.id, now)), saved: true, score, xp };
  }
  return function routesOf(h) {
    const { json, fail } = h;
    const kit = { ensure, record: (ctx, score, now, run, extra) => record(h, ctx, score, now, run, extra), runOf, BAD_RUN, RUN_TTL };
    return {
      async [`GET /games/${cfg.id}/top`]({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
      async [`POST /games/${cfg.id}/start`]({ env, me }) {
        if (h.burst && h.burst(cfg.id + '-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
        await ensure(env);
        const now = Date.now(), id = runId();
        await env.DB.batch([
          env.DB.prepare(`DELETE FROM ${R} WHERE user_id = ? AND at < ?`).bind(me.id, now - RUN_TTL),
          env.DB.prepare(`INSERT INTO ${R} (id, user_id, at) VALUES (?, ?, ?)`).bind(id, me.id, now),
          env.DB.prepare(`DELETE FROM ${R} WHERE user_id = ?1 AND id NOT IN (SELECT id FROM ${R} WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
        ]);
        if (Math.random() < 0.02) await env.DB.prepare(`DELETE FROM ${R} WHERE at < ?`).bind(now - RUN_TTL).run();
        return json({ run: id });
      },
      // { run, score, ms }: ms — сколько шла игра без пауз
      async [`POST /games/${cfg.id}/score`]({ env, request, me }) {
        if (h.burst && h.burst(cfg.id + ':' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
        const b = await h.readBody(request);
        const run = runOf(b);
        const { score, ms } = b;
        if (!Number.isInteger(score) || !Number.isInteger(ms) || score < 0 || ms < 0) return fail(400, 'Счёт и время игры — целые числа.');
        if (!run) return fail(409, BAD_RUN);
        await ensure(env);
        const now = Date.now();
        const r = await env.DB.prepare(`SELECT at FROM ${R} WHERE id = ? AND user_id = ?`).bind(run, me.id).first();
        if (!r) return fail(409, BAD_RUN);
        const old = now - r.at > RUN_TTL;
        // медленный /start: у игрока прошло чуть больше, чем у сервера, — срезаем до серверного времени, а очки проверяем по нему
        const bad = ms > MAX_MS ? 'Время игры не сходится с часами сервера.' : cfg.check(score, Math.min(ms, now - r.at + SLACK_MS));
        if (old || bad) { // непринятый счёт тоже тратит игру
          const del = await env.DB.prepare(`DELETE FROM ${R} WHERE id = ? AND user_id = ?`).bind(run, me.id).run();
          return old || !(del.meta && del.meta.changes) ? fail(409, BAD_RUN) : fail(400, bad);
        }
        const state = await record(h, { env, request, me }, score, now, run);
        return state ? json(state) : fail(409, BAD_RUN);
      },
      ...(cfg.routes ? cfg.routes(h, kit) : {}),
    };
  };
}
