// Казуал Хаб: мини-игра «Васян Арена» (страница /games/arena/, игра на холсте — games/arena/app.js, правила — rules.js).
// Как Brotato: Васян на арене отбивается от волн огурцов, пульверизаторов, фенов и пылесосов, оружие бьёт само (до шести,
// одинаковые сливаются в ступень выше), корм с врагов — опыт и монетки, между волнами — улучшения за уровень и магазин.
// 15 волн, боссы-пылесосы на 5-й, 10-й и 15-й; победа — финальный босс побеждён. «Забег дня» (зерно — день по Киеву:
// у всех одни волны и одни витрины магазина) и свободная игра.
// Счёт считает сервер из того, что прислала страница (scoreOf: волны, враги, боссы, победа), и проверяет по времени боя,
// как «Васян ловит еду»: игру начинает POST /games/arena/start (номер забега, время начала и режим — на сервере), счёт —
// один на забег; волн — не больше, чем помещается во время боя (waveTime), врагов — не больше, чем может выйти по
// расписанию стай (spawnsBy), боссов — не больше, чем волн с боссом пройдено. Те же числа — в games/arena/rules.js
// (сверяет tests/game-arena.test.mjs). Переиграть забег на сервере нельзя: так счёт не подделать «слишком хорошим».
// Сервер помнит за день лучший «Забег дня», лучшую свободную игру, сколько волн пройдено и была ли победа; лучшие
// «Забега дня» среди друзей — в списке. Опыт — arena_play (прошёл хотя бы волну, раз в день) и arena_win (победа, раз в
// день), «Неделя игр» — волны и победы недели (games-week.js).
// Сложность (DIFF, выбирается перед боем и приходит в start): счёт — scoreOf × score; на «Казуальном» (rated: false)
// волны и победа не идут в «Неделю игр» (rated_waves, rated_win) и опыта за победу нет. Пылесоса нужно победить: волна с
// ним не кончается, пока он цел, но подмогу после конца волны он не зовёт — поэтому потолки по времени прежние (бой только
// длиннее, а лишних врагов нет).
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { DIFF, diffOf, scoreIn as scoreBy } from './game-diff.js';

export const ARENA_TZ = 'Europe/Kiev';
export const WAVES = 15;
export const BOSS_WAVES = [5, 10, 15];
// стаи: первая — на first-й секунде волны, следующие — через gapOf(i), последние quiet секунд никто не выходит; в стае не
// больше sizeOf(i) врагов; в волне с боссом стаи реже (bossGap), а босс зовёт подмогу: summon[1] огурцов раз в summon[0] с
export const SPAWN = { first: 0.6, gap0: 2.4, gapK: 0.1, gapMin: 0.8, size0: 2, sizeK: 3, quiet: 1, bossGap: 1.5, summon: [6, 3] };
// очки: за пройденную волну, врага, босса и победу
export const SCORE = { wave: 100, kill: 1, boss: 150, win: 500 };
// сложность: общая для всех Игр Казуала (functions/_lib/game-diff.js): 0 «Казуальный» … 4 «Хардкорщик»; названия и
// множители врагов — в games/arena/rules.js. score — множитель счёта, rated — идут ли волны и победа в «Неделю игр» и опыт за победу
export { DIFF, diffOf };
export const MAX_MS = 3 * 3600e3;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5, SLACK_MS = 10e3, BOARD_N = 20;

export const waveTime = (i) => Math.min(55, 17 + 3 * i);
export const gapOf = (i) => Math.max(SPAWN.gapMin, SPAWN.gap0 - SPAWN.gapK * i) * (BOSS_WAVES.includes(i) ? SPAWN.bossGap : 1);
export const sizeOf = (i) => SPAWN.size0 + Math.floor(i / SPAWN.sizeK);
// сколько стай i-й волны вышло к t-й секунде волны
export function groupsIn(i, t) {
  const end = Math.min(t, waveTime(i) - SPAWN.quiet);
  return end < SPAWN.first ? 0 : Math.floor((end - SPAWN.first) / gapOf(i) + 1e-9) + 1;
}
export const summonsIn = (i, t) => (BOSS_WAVES.includes(i) ? Math.floor(Math.max(0, t) / SPAWN.summon[0] + 1e-9) * SPAWN.summon[1] : 0);
// секунда боя, к которой кончается n-я волна
export const waveEnd = (n) => { let s = 0; for (let i = 1; i <= Math.min(n, WAVES); i++) s += waveTime(i); return s; };
// сколько волн можно пройти за sec секунд боя (полсекунды — запас на округление)
export function wavesBy(sec) {
  let n = 0;
  for (let i = 1; i <= WAVES; i++) if (waveEnd(i) <= sec + 0.5) n = i;
  return n;
}
// больше врагов за sec секунд боя выйти не может (боссы — отдельно)
export function spawnsBy(sec) {
  let left = Math.max(0, sec) + 0.5, n = 0;
  for (let i = 1; i <= WAVES && left > 0; i++) {
    const t = Math.min(left, waveTime(i));
    n += groupsIn(i, t) * sizeOf(i) + summonsIn(i, t);
    left -= waveTime(i);
  }
  return n;
}
export const scoreOf = ({ waves, kills, bosses, win }) => waves * SCORE.wave + kills * SCORE.kill + bosses * SCORE.boss + (win ? SCORE.win : 0);
export const scoreIn = (run, d) => scoreBy(scoreOf(run), d);
// '' — забег возможен; иначе — почему нет
export function checkRun({ waves, kills, bosses, win, ms }) {
  if (![waves, kills, bosses, ms].every((v) => Number.isInteger(v) && v >= 0) || typeof win !== 'boolean') return 'Волны, враги, боссы и время — целые числа.';
  if (ms > MAX_MS || waves > WAVES) return 'Так долго не играют.';
  const sec = ms / 1000;
  if (win) {
    // финальный босс выходит в начале 15-й волны: победить его можно только после 14 волн и нескольких секунд боя
    if (waves !== WAVES || sec + 0.5 < waveEnd(WAVES - 1) + 3) return 'Победа не сходится со временем боя.';
  } else if (waves > wavesBy(sec)) return 'Столько волн за это время не пройти.';
  if (kills > spawnsBy(sec)) return 'Столько врагов за это время не выйдет.';
  // боссов — не больше, чем волн с боссом начато; финальный побеждён — это и есть победа: без неё его в счёте быть не может
  if (bosses > BOSS_WAVES.filter((w) => w <= waves + 1 && (win || w < WAVES)).length || (win && bosses < 1)) return 'Боссов не сходится.';
  return '';
}

// ---------- база ----------
const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: best — лучший «Забег дня», best_free — лучшая свободная игра, waves — больше всего пройденных волн, win — была
    // ли победа; runs — сколько «Забегов дня» сохранено (в список друзей — только они), best_at — когда (при равенстве выше раньше),
    // best_diff — сложность лучшего «Забега дня»; rated_waves и rated_win — то же, что waves и win, но без «Казуального»
    // (по ним — «Неделя игр»). У таблиц, созданных раньше, новые колонки добавляет weekColumns
    env.DB.prepare('CREATE TABLE IF NOT EXISTS arena_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_free INTEGER NOT NULL DEFAULT 0, '
      + 'waves INTEGER NOT NULL DEFAULT 0, win INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, '
      + 'at INTEGER NOT NULL, best_diff INTEGER NOT NULL DEFAULT 1, rated_waves INTEGER NOT NULL DEFAULT 0, rated_win INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS arena_days_day ON arena_days(day, best)'),
    // начатые забеги: режим, сложность и день «Забега дня» — с начала (зерно волн то же, даже если закончил после полуночи)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS arena_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS arena_runs_user ON arena_runs(user_id, at)'),
  ]);
  await weekColumns(env); // сложность и «без Казуального» у таблиц, созданных до неё
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, ARENA_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare('SELECT best, best_free, waves, win, games FROM arena_days WHERE user_id = ? AND day = ?').bind(uid, day),
    env.DB.prepare('SELECT MAX(MAX(best, best_free)) AS best, MAX(waves) AS waves, SUM(win) AS wins, SUM(games) AS games FROM arena_days WHERE user_id = ?').bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, d.waves AS waves, d.best_diff AS diff, u.username, u.uname FROM arena_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.runs > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best DESC, d.best_at ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day,
    today: { best: n0(t.best), free: n0(t.best_free), waves: n0(t.waves), win: n0(t.win), games: n0(t.games) },
    all: { best: n0(a.best), waves: n0(a.waves), wins: n0(a.wins), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', score: n0(x.score), waves: n0(x.waves), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeArenaRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Этот забег уже сохранён или не начинался. Сыграй ещё раз.';
  return {
    // рекорды и лучшие «Забега дня» сегодня среди друзей
    async 'GET /games/arena/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новый забег: { mode: 'day' | 'free', diff: 0–4 } → номер, режим, сложность и день (зерно «Забега дня»). Страница сразу
    // начинает играть
    async 'POST /games/arena/start'({ env, request, me }) {
      if (h.burst && h.burst('arena-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      await ensure(env);
      const now = Date.now(), id = runId(), mode = b.mode === 'day' ? 'day' : 'free', day = dayKey(now, ARENA_TZ), diff = diffOf(b.diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM arena_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO arena_runs (id, user_id, mode, day, at, diff) VALUES (?, ?, ?, ?, ?, ?)').bind(id, me.id, mode, day, now, diff),
        env.DB.prepare(`DELETE FROM arena_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM arena_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM arena_runs WHERE at < ?').bind(now - RUN_TTL).run();
      return json({ run: id, mode, day, diff });
    },
    // { run, waves, kills, bosses, win, ms } — итог забега: ms — сколько шёл бой (без пауз, магазина и выбора улучшений)
    async 'POST /games/arena/score'({ env, request, me }) {
      if (h.burst && h.burst('arena:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      const r0 = { waves: b.waves, kills: b.kills, bosses: b.bosses, win: b.win, ms: b.ms };
      const why = checkRun(r0);
      if (why && /целые/.test(why)) return fail(400, why);
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT mode, day, at, diff FROM arena_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      const del = await env.DB.prepare('DELETE FROM arena_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes) || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (r0.ms > now - r.at + SLACK_MS) return fail(400, 'Время боя не сходится с часами сервера.');
      if (why) return fail(400, why);
      const diff = diffOf(r.diff), rated = DIFF[diff].rated;
      const score = scoreIn(r0, diff), daily = r.mode === 'day', day = daily ? r.day : dayKey(now, ARENA_TZ);
      // в SET справа — значения до записи: best_diff меняется вместе с best, а первый «Забег дня» (runs был 0: до него
      // была только свободная игра) ставит его и с нулём очков — иначе в списке друзей была бы сложность по умолчанию
      await env.DB.prepare(`INSERT INTO arena_days (user_id, day, best, best_free, waves, win, runs, games, best_at, at, best_diff, rated_waves, rated_win)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?8, ?9, ?10, ?11)
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at, runs = runs + excluded.runs,
          best_at = CASE WHEN excluded.best > best OR (runs = 0 AND excluded.runs > 0) THEN excluded.best_at ELSE best_at END,
          best_diff = CASE WHEN excluded.best > best OR (runs = 0 AND excluded.runs > 0) THEN excluded.best_diff ELSE best_diff END,
          best = MAX(best, excluded.best), best_free = MAX(best_free, excluded.best_free),
          waves = MAX(waves, excluded.waves), win = MAX(win, excluded.win),
          rated_waves = MAX(rated_waves, excluded.rated_waves), rated_win = MAX(rated_win, excluded.rated_win)`)
        .bind(me.id, day, daily ? score : 0, daily ? 0 : score, r0.waves, r0.win ? 1 : 0, daily ? 1 : 0, now, daily ? diff : 1, rated ? r0.waves : 0, rated && r0.win ? 1 : 0).run();
      const items = [];
      if (r0.waves > 0) items.push({ kind: 'arena_play', ref: day });
      if (r0.win && rated) items.push({ kind: 'arena_win', ref: day });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now))); // «Игроман»: сегодня сыграны все игры
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items); xp = n0(res && res.gained); }
        } catch (e) { console.error('arena xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, score, diff, xp });
    },
  };
}
