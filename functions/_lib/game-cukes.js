// Казуал Хаб: мини-игра «Огуречная оборона» (страница /games/cukes/, игра — games/cukes/app.js, правила — rules.js).
// Тир: Васян сидит у миски внизу, сверху волнами идут огурцы, игрок целится и стреляет клубками. Огурец дошёл до миски —
// утащил кусочек корма; корм кончился — конец. Волны идут по часам (WAVE.sec), а не по убитым: огурцы не ждут.
// Счёт — очки за огурцы (POINTS). Проверка, как у «Васян ловит еду»: POST /games/cukes/start — номер игры, score — один
// раз на игру, очков не больше maxScore(ms, d): каждый вышедший по расписанию огурец — не дороже PER_SPAWN (делящийся
// и два его малыша), боссы — отдельно (spawnsBy, bossesBy; те же числа — в games/cukes/rules.js, сверяет
// tests/game-cukes.test.mjs).
// Сложность (game-diff.js: 0 «Казуальный» … 4 «Хардкорщик») выбирается перед игрой и приходит в start: она остаётся у забега.
// По ней — сколько огурцов в волне (COUNT, копия из games/cukes/rules.js) и множитель счёта: страница присылает очки без
// множителя, сервер проверяет их потолком своей сложности и сам умножает (scoreIn). Скорость огурцов, здоровье гиганта,
// корм и усиления на сервере не нужны: на потолок они не влияют.
// Опыт — cukes_play (счёт от PLAY_MIN, с множителем) и cukes_long (продержался LONG_MS, не на «Казуальном»), раз в день;
// «Неделя игр» — лучший счёт недели без «Казуального» (cukes_days.rated_best, games-week.js).
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { diffOf, isRated, scoreIn } from './game-diff.js';

export const CUKES_TZ = 'Europe/Kiev';
// волна длится sec секунд, огурцов в n-й — n0 + nK·(n − 1) (на сложности — ×COUNT, до целого), выходят ровно через
// sec/count; босс — в начале каждой bossEvery-й волны
export const WAVE = { sec: 20, n0: 6, nK: 2, bossEvery: 5 };
export const POINTS = { cuke: 1, pickle: 2, zig: 2, zuc: 3, split: 2, mini: 1, drone: 3, boss: 30 };
export const PER_SPAWN = 4;
// множитель числа огурцов в волне по сложности (0 «Казуальный» … 4 «Хардкорщик»)
export const COUNT = [0.75, 1, 1.15, 1.3, 1.45];
export const MAX_MS = 2 * 3600e3, LONG_MS = 180e3, PLAY_MIN = 20;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;
export const countOf = (n, d = 1) => Math.round((WAVE.n0 + WAVE.nK * (n - 1)) * COUNT[diffOf(d)]);
// сколько огурцов вышло к секунде t на сложности d (стая k волны n — на (n − 1)·sec + k·sec/count)
export function spawnsBy(t, d = 1) {
  if (t < 0) return 0;
  let n = 0;
  for (let w = 1; (w - 1) * WAVE.sec <= t; w++) {
    const c = countOf(w, d), gap = WAVE.sec / c, t0 = (w - 1) * WAVE.sec;
    n += Math.min(c, Math.floor((t - t0) / gap + 1e-9) + 1);
  }
  return n;
}
// сколько боссов вышло к секунде t: по одному в начале волн bossEvery, 2·bossEvery, … (начавшихся волн — floor(t/sec) + 1)
export const bossesBy = (t) => (t < 0 ? 0 : Math.floor((Math.floor(t / WAVE.sec + 1e-9) + 1) / WAVE.bossEvery));
// очков без множителя за ms на сложности d — не больше этого
export const maxScore = (ms, d = 1) => { const t = Math.max(0, Math.min(MAX_MS, +ms || 0)) / 1000 + 0.25; return PER_SPAWN * spawnsBy(t, d) + POINTS.boss * bossesBy(t); };

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // лучший счёт за день (с множителем сложности), best_at — когда (при равном выше тот, кто раньше), best_diff — его
    // сложность; rated_best — лучший счёт дня без «Казуального» (по нему — «Неделя игр»). У таблиц, созданных раньше, новые
    // колонки добавляет weekColumns
    env.DB.prepare('CREATE TABLE IF NOT EXISTS cukes_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, '
      + 'best_diff INTEGER NOT NULL DEFAULT 1, rated_best INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS cukes_days_day ON cukes_days(day, best)'),
    // начатые игры: diff — сложность
    env.DB.prepare('CREATE TABLE IF NOT EXISTS cukes_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS cukes_runs_user ON cukes_runs(user_id, at)'),
  ]);
  await weekColumns(env); // сложность и «без Казуального» у таблиц, созданных до неё
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

// свои рекорды (сегодня и за всё время) и лучшие за сегодня — я и друзья, у каждого — сложность его лучшей игры
async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, CUKES_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare('SELECT best, games FROM cukes_days WHERE user_id = ? AND day = ?').bind(uid, day),
    env.DB.prepare('SELECT MAX(best) AS best, SUM(games) AS games FROM cukes_days WHERE user_id = ?').bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, d.best_diff AS diff, u.username, u.uname FROM cukes_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.games > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best DESC, d.best_at ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day, today: { best: n0(t.best), games: n0(t.games) }, all: { best: n0(a.best), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', score: n0(x.score), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeCukesRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта игра уже сохранена или не начиналась. Сыграй ещё раз.';
  return {
    async 'GET /games/cukes/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новая игра: { diff: 0–4 } → номер и сложность (чужая или без неё — «Дефолтный»)
    async 'POST /games/cukes/start'({ env, request, me }) {
      if (h.burst && h.burst('cukes-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      await ensure(env);
      const now = Date.now(), id = runId(), diff = diffOf(b.diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM cukes_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO cukes_runs (id, user_id, at, diff) VALUES (?, ?, ?, ?)').bind(id, me.id, now, diff),
        env.DB.prepare(`DELETE FROM cukes_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM cukes_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      // брошенные забеги тех, кто больше не заходит: свои чистятся при каждом начале, чужие — изредка, все разом
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM cukes_runs WHERE at < ?').bind(now - RUN_TTL).run();
      return json({ run: id, diff });
    },
    // { run, score, ms }: score — очки без множителя сложности, ms — сколько шла игра без пауз. В ответе score — уже с
    // множителем (так он и сохранён), diff — сложность забега
    async 'POST /games/cukes/score'({ env, request, me }) {
      if (h.burst && h.burst('cukes:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      const { score, ms } = b;
      if (!Number.isInteger(score) || !Number.isInteger(ms) || score < 0 || ms < 0) return fail(400, 'Счёт и время игры — целые числа.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT at, diff FROM cukes_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM cukes_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (ms > MAX_MS || ms > now - r.at + SLACK_MS) return fail(400, 'Время игры не сходится с часами сервера.');
      const diff = diffOf(r.diff), rated = isRated(diff);
      if (score > maxScore(ms, diff)) return fail(400, 'Столько огурцов за это время не выйдет.');
      const total = scoreIn(score, diff), day = dayKey(now, CUKES_TZ);
      // в SET справа — значения до записи: best_diff меняется вместе с best
      await env.DB.prepare(`INSERT INTO cukes_days (user_id, day, best, best_at, games, at, best_diff, rated_best) VALUES (?1, ?2, ?3, ?4, 1, ?4, ?5, ?6)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at,
          best_at = CASE WHEN excluded.best > best THEN excluded.best_at ELSE best_at END,
          best_diff = CASE WHEN excluded.best > best THEN excluded.best_diff ELSE best_diff END,
          best = MAX(best, excluded.best), rated_best = MAX(rated_best, excluded.rated_best)`).bind(me.id, day, total, now, diff, rated ? total : 0).run();
      const items = [];
      // за саму игру — на любой сложности (счёт — как на экране, с множителем); «три минуты обороны» — не на «Казуальном»
      if (total >= PLAY_MIN) items.push({ kind: 'cukes_play', ref: day });
      if (rated && ms >= LONG_MS) items.push({ kind: 'cukes_long', ref: day });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now)));
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('cukes xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, score: total, diff, xp });
    },
  };
}
