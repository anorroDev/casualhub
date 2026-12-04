// Казуал Хаб: мини-игра «Тыгыдык» (страница /games/tygydyk/, игра на холсте — games/tygydyk/app.js, правила — rules.js).
// Васян прыгает вверх по карточкам и полкам сайта: обычные, ездящие, ломающиеся «тосты», мокрые (скользко), кнопки-
// пружины. Корм копит шкалу «тыгыдыка» — полная, нажал: Васян пару секунд носится вверх, как ночью по квартире; рыбка —
// прыжок выше, коробка — защита от одного удара; огурцы пугают, пылесосы засасывают, капли из тучки делают мокрым.
// Счёт — высота в метрах. «Забег дня» (зерно — день по Киеву: у всех одна башня) и свободная игра.
// Проверка — по времени, как у «Васян ловит еду»: игру начинает POST /games/tygydyk/start (номер, время и режим — на
// сервере), высота — один раз на забег и не больше, чем можно набрать за это время (maxScore: самая быстрая скорость
// подъёма CLIMB.vmax и запас lead на первый прыжок; те же числа — в games/tygydyk/rules.js, сверяет
// tests/game-tygydyk.test.mjs, там же — что прыжки страницы быстрее не поднимают). Опыт — tygydyk_play (от PLAY_MIN
// метров, раз в день) и tygydyk_high (от HIGH метров, раз в день); «Неделя игр» — лучшая высота недели (games-week.js).
// Сложность (game-diff.js; что она меняет на полках — DIFF в games/tygydyk/rules.js) приходит в start и лежит у забега
// (tygydyk_runs.diff), у лучшего «Забега дня» — его сложность (tygydyk_days.best_diff). Множителя нет: сравниваются метры.
// «Казуальный» (rated: false) — тренировка: забег засчитывается как сыгранный (games — для «Игромана») и даёт
// tygydyk_play, но не идёт ни в best, best_free и runs (рекорды, список друзей, «Неделя игр»), ни в tygydyk_high.
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { diffOf, isRated } from './game-diff.js';

export const TYG_TZ = 'Europe/Kiev';
// px — пикселей мира в метре; vmax — быстрее этого (пикселей в секунду) Васян в среднем не поднимается; lead — секунды
// запаса (первый прыжок с пружины поднимает сразу высоко). vmax — с запасом над «идеальным» Васяном (подбирает весь корм
// со всех полок, тыгыдык — цепочкой, прыгает быстрее обычного): тот в среднем поднимается на 200–230 (тест считает его)
export const CLIMB = { px: 10, vmax: 250, lead: 2 };
export const MAX_MS = 2 * 3600e3;
export const PLAY_MIN = 30, HIGH = 500;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;
export const maxScore = (ms) => Math.ceil((Math.max(0, Math.min(MAX_MS, +ms || 0)) / 1000 + CLIMB.lead) * CLIMB.vmax / CLIMB.px);

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: best — лучший «Забег дня», best_free — лучшая свободная игра (метры), best_diff — сложность лучшего «Забега
    // дня»; runs — сколько «Забегов дня», games — сколько всего забегов. best, best_free и runs — без «Казуального» (он
    // добавляет только games). У таблиц, созданных до сложности, best_diff и tygydyk_runs.diff добавляет weekColumns
    // (DEFAULT 1 — «Дефолтный»: другой игры тогда и не было)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tygydyk_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_free INTEGER NOT NULL DEFAULT 0, '
      + 'runs INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, best_diff INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS tygydyk_days_day ON tygydyk_days(day, best)'),
    // начатые забеги: режим, сложность и день «Забега дня» — с начала (башня та же, даже если закончил после полуночи)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tygydyk_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS tygydyk_runs_user ON tygydyk_runs(user_id, at)'),
  ]);
  await weekColumns(env); // сложность у таблиц, созданных до неё
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, TYG_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare('SELECT best, best_free, games FROM tygydyk_days WHERE user_id = ? AND day = ?').bind(uid, day),
    env.DB.prepare('SELECT MAX(MAX(best, best_free)) AS best, SUM(games) AS games FROM tygydyk_days WHERE user_id = ?').bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, d.best_diff AS diff, u.username, u.uname FROM tygydyk_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.runs > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best DESC, d.best_at ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day,
    today: { best: n0(t.best), free: n0(t.best_free), games: n0(t.games) },
    all: { best: n0(a.best), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', score: n0(x.score), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeTygydykRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Этот забег уже сохранён или не начинался. Сыграй ещё раз.';
  return {
    async 'GET /games/tygydyk/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новый забег: { mode: 'day' | 'free', diff: 0–4 } → номер, режим, сложность (чужая или без неё — «Дефолтный») и
    // день (зерно «Забега дня»)
    async 'POST /games/tygydyk/start'({ env, request, me }) {
      if (h.burst && h.burst('tyg-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      await ensure(env);
      const now = Date.now(), id = runId(), mode = b.mode === 'day' ? 'day' : 'free', day = dayKey(now, TYG_TZ), diff = diffOf(b.diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM tygydyk_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO tygydyk_runs (id, user_id, mode, day, at, diff) VALUES (?, ?, ?, ?, ?, ?)').bind(id, me.id, mode, day, now, diff),
        env.DB.prepare(`DELETE FROM tygydyk_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM tygydyk_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM tygydyk_runs WHERE at < ?').bind(now - RUN_TTL).run();
      return json({ run: id, mode, day, diff });
    },
    // { run, score, ms } — высота в метрах и сколько шла игра (без пауз)
    async 'POST /games/tygydyk/score'({ env, request, me }) {
      if (h.burst && h.burst('tyg:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      const { score, ms } = b;
      if (!Number.isInteger(score) || !Number.isInteger(ms) || score < 0 || ms < 0) return fail(400, 'Высота и время игры — целые числа.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT mode, day, at, diff FROM tygydyk_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM tygydyk_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (ms > MAX_MS || ms > now - r.at + SLACK_MS) return fail(400, 'Время игры не сходится с часами сервера.');
      if (score > maxScore(ms)) return fail(400, 'Так высоко за это время не запрыгнуть.');
      const diff = diffOf(r.diff), rated = isRated(diff);
      const daily = r.mode === 'day', day = daily ? r.day : dayKey(now, TYG_TZ), inDay = rated && daily;
      // «Казуальный» — только games (и at). В SET справа — значения до записи: best_at и best_diff меняются вместе с best,
      // а первый «Забег дня» (runs был 0) ставит их и с нулём метров — иначе в списке была бы сложность по умолчанию
      await env.DB.prepare(`INSERT INTO tygydyk_days (user_id, day, best, best_free, runs, games, best_at, at, best_diff) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6, ?7)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at, runs = runs + excluded.runs,
          best_at = CASE WHEN excluded.best > best OR (runs = 0 AND excluded.runs > 0) THEN excluded.best_at ELSE best_at END,
          best_diff = CASE WHEN excluded.best > best OR (runs = 0 AND excluded.runs > 0) THEN excluded.best_diff ELSE best_diff END,
          best = MAX(best, excluded.best), best_free = MAX(best_free, excluded.best_free)`)
        .bind(me.id, day, inDay ? score : 0, rated && !daily ? score : 0, inDay ? 1 : 0, now, inDay ? diff : 1).run();
      const items = [];
      if (score >= PLAY_MIN) items.push({ kind: 'tygydyk_play', ref: day }); // за саму игру — и на «Казуальном»
      if (score >= HIGH && rated) items.push({ kind: 'tygydyk_high', ref: day });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now)));
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('tygydyk xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, score, diff, rated, xp });
    },
  };
}
