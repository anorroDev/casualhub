// Казуал Хаб: мини-игра «Васянская рыбалка» (страница /games/catch/, игра на холсте — games/catch/app.js, правила —
// games/catch/rules.js). Васян забрасывает удочку, подсекает и вываживает: рыба стоит от 10 до 200 очков, мусор — ничего.
// Игра идёт 90 секунд. id игры и таблицы — прежние ('catch', catch_days, catch_runs): до рыбалки здесь была аркада
// «Васян ловит еду». Её строки помечены v = 1 и в рекорды, друзей и опыт рыбалки не идут; за свою неделю в «Неделе игр» они
// считаются. Сегодняшняя строка аркады при первой рыбалке дня отъезжает на день «ГГГГ-ММ-ДД#old» (внутри той же недели).
// Сервер помнит лучший счёт человека за каждый день (день по Киеву) и отдаёт лучших за сегодня среди друзей; рекорд за всё
// время — лучший из его дней. Сохраняют только вошедшие; гость играет без рекордов.
// Сложность (game-diff.js: 0 «Казуальный» … 4 «Хардкорщик») выбирается перед игрой и приходит в start: она остаётся у забега.
// По ней — множитель счёта.
// Проверка: страница присылает не очки, а список выловленного (catches) — очки считает сервер (check). Один счёт на забег,
// время игры — не больше, чем прошло с начала, на каждый улов нужны полёт, ожидание и борьба (CYCLE + len), редкая рыба —
// не чаще своего лимита. FISH, DURATION и CYCLE — копия из games/catch/rules.js (сверяет tests/game-catch.test.mjs).
// Опыт — правила catch_play (первая игра дня хотя бы с одним очком; ref — день) и catch_record (побил свой рекорд; ref —
// «день:счёт», опыт — за первый рекорд дня), functions/_lib/levels.js. Рекорд за всё время уходит в мерку @fish
// (достижение «Клёвые лапы»): строка рекорда всегда новая, поэтому ступень видна сразу, а не со следующей игрой.
// «Казуальный» — тренировка: счёт (×0,5) сохраняется и виден в рекордах и у друзей, но рекорд для опыта и «Клёвых лап» и
// «Неделя игр» считаются без него (rated_best); опыт — только catch_play.
// «Неделя игр» (games-week.js) берёт лучший счёт недели без «Казуального» из catch_days.rated_best, «Игроман» — строку
// games_all (allPlayedItem).
import { dayKey } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { diffOf, isRated, scoreIn } from './game-diff.js';

export const CATCH_TZ = 'Europe/Kiev';
export const GAME_V = 2; // версия игры: страница шлёт её в start и score, строки с ней — рыбалка
export const DURATION = 90; // секунд на игру; начатое вываживание доигрывается (не дольше 30 с)
export const CYCLE = 2.1; // полёт поплавка и самое короткое ожидание — быстрее улова не бывает
export const FISH = {
  boot: { points: 0, len: 0.8 }, can: { points: 0, len: 0.8 }, weed: { points: 0, len: 0.8 },
  karas: { points: 10, len: 1.2 }, okun: { points: 20, len: 1.8 }, lesch: { points: 30, len: 2.4 },
  shuka: { points: 50, len: 3.2 }, chest: { points: 60, len: 3, max: 1 }, som: { points: 80, len: 4.2, max: 3 },
  gold: { points: 100, len: 3, max: 2 }, tsar: { points: 200, len: 5.5, max: 1 },
};
export const MAX_MS = 130e3; // 90 с, последняя борьба и запас: дольше игра не идёт
const MAX_CATCHES = 80;
const RUN_TTL = 6 * 3600e3; // начатая игра ждёт счёт столько, потом забывается
const RUN_KEEP = 5; // начатых и не сохранённых игр у человека — не больше (несколько вкладок)
const SLACK_MS = 10e3; // запрос start доходит до сервера позже, чем начинается игра на странице
const BOARD_N = 20;

// очки без множителя за этот улов за ms игры, или null — так не поймать
export function check(catches, ms) {
  if (!Array.isArray(catches) || catches.length > MAX_CATCHES) return null;
  const n = new Map();
  let score = 0, sum = 0, last = 0;
  for (const id of catches) {
    if (typeof id !== 'string' || !Object.hasOwn(FISH, id)) return null;
    const f = FISH[id], need = CYCLE + f.len;
    n.set(id, (n.get(id) || 0) + 1);
    if (f.max && n.get(id) > f.max) return null;
    score += f.points; sum += need; last = Math.max(last, need);
  }
  // всё выловленное помещается во время игры, а всё, кроме последней борьбы, — в 90 секунд (четверть секунды — округление)
  return sum <= ms / 1000 + 0.25 && sum - last <= DURATION + 0.25 ? score : null;
}

// ---------- база ----------
const ready = new WeakSet(); // по базе: в тестах их несколько, в Worker'е одна
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // лучший счёт за день (с множителем сложности): best_ms — сколько длилась та игра, best_at — когда (при равном счёте
    // выше тот, кто раньше), v — версия игры (1 — прежняя аркада), best_diff — её сложность; rated_best — лучший счёт дня без «Казуального» (по нему — «Неделя
    // игр» и рекорд для опыта). У таблиц, созданных раньше, новые колонки добавляет weekColumns
    env.DB.prepare('CREATE TABLE IF NOT EXISTS catch_days (user_id TEXT NOT NULL, day TEXT NOT NULL, best INTEGER NOT NULL DEFAULT 0, best_ms INTEGER NOT NULL DEFAULT 0, best_at INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, '
      + 'best_diff INTEGER NOT NULL DEFAULT 1, rated_best INTEGER NOT NULL DEFAULT 0, v INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS catch_days_day ON catch_days(day, best)'),
    // начатые игры: счёт принимается один раз на игру и не раньше, чем она могла кончиться; diff — сложность
    env.DB.prepare('CREATE TABLE IF NOT EXISTS catch_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS catch_runs_user ON catch_runs(user_id, at)'),
  ]);
  await weekColumns(env); // сложность и «без Казуального» у таблиц, созданных до неё
  ready.add(env.DB);
}
const n0 = (v) => +v || 0;
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

// свои рекорды (сегодня и за всё время) и лучшие за сегодня — я и друзья, у каждого — сложность его лучшей игры
async function stateOf(env, uid, now) {
  await ensure(env);
  const day = dayKey(now, CATCH_TZ);
  const [today, all, board, fr] = await env.DB.batch([
    env.DB.prepare(`SELECT best, games FROM catch_days WHERE user_id = ? AND day = ? AND v = ${GAME_V}`).bind(uid, day),
    env.DB.prepare(`SELECT MAX(best) AS best, SUM(games) AS games FROM catch_days WHERE user_id = ? AND v = ${GAME_V}`).bind(uid),
    env.DB.prepare(`SELECT d.user_id AS id, d.best AS score, d.best_diff AS diff, u.username, u.uname FROM catch_days d JOIN users u ON u.id = d.user_id AND COALESCE(u.banned, 0) = 0
      WHERE d.day = ?2 AND d.v = ${GAME_V} AND d.games > 0 AND (d.user_id = ?1 OR d.user_id IN (SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END FROM friendships f WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'))
      ORDER BY d.best DESC, d.best_at ASC LIMIT ${BOARD_N}`).bind(uid, day),
    env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid),
  ]);
  const t = (today.results || [])[0] || {}, a = (all.results || [])[0] || {};
  return {
    day,
    today: { best: n0(t.best), games: n0(t.games) },
    all: { best: n0(a.best), games: n0(a.games) },
    board: (board.results || []).map((x) => ({ id: x.id, username: x.username || '', handle: x.uname || '', score: n0(x.score), diff: diffOf(x.diff), me: x.id === uid })),
    friends: n0(((fr.results || [])[0] || {}).n),
  };
}

export function makeCatchRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта игра уже сохранена или не начиналась. Сыграй ещё раз.';
  const OLD_PAGE = 'Игра обновилась — обнови страницу';
  return {
    // рекорды и лучшие за сегодня среди друзей
    async 'GET /games/catch/top'({ env, me }) { return json(await stateOf(env, me.id, Date.now())); },
    // новая игра: { diff: 0–4 } → номер забега и сложность (чужая или без неё — «Дефолтный»). Страница не ждёт ответа и
    // сразу начинает играть, счёт потом приходит с этим номером
    async 'POST /games/catch/start'({ env, request, me }) {
      if (h.burst && h.burst('catch-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      if (b.v !== GAME_V) return fail(409, OLD_PAGE);
      await ensure(env);
      const now = Date.now(), id = runId(), diff = diffOf(b.diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM catch_runs WHERE user_id = ? AND at < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO catch_runs (id, user_id, at, diff) VALUES (?, ?, ?, ?)').bind(id, me.id, now, diff),
        env.DB.prepare(`DELETE FROM catch_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM catch_runs WHERE user_id = ?1 ORDER BY at DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM catch_runs WHERE at < ?').bind(now - RUN_TTL).run(); // чужие брошенные
      return json({ run: id, diff });
    },
    // { v, run, catches, ms } — улов закончившейся игры: catches — id выловленного по порядку, ms — сколько она шла без пауз.
    // В ответе score — уже с множителем (так он и сохранён), diff — сложность забега
    async 'POST /games/catch/score'({ env, request, me }) {
      if (h.burst && h.burst('catch:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      if (b.v !== GAME_V) return fail(409, OLD_PAGE);
      const { catches, ms } = b;
      if (!Array.isArray(catches) || !Number.isInteger(ms) || ms < 0) return fail(400, 'Неверный улов или время игры.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT at, diff FROM catch_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      // одна игра — один счёт: забег удаляется, и второй такой же запрос (двойное нажатие, повтор) уже не пройдёт
      const del = await env.DB.prepare('DELETE FROM catch_runs WHERE id = ? AND user_id = ?').bind(run, me.id).run();
      if (!(del.meta && del.meta.changes)) return fail(409, BAD_RUN);
      if (now - r.at > RUN_TTL) return fail(409, BAD_RUN);
      if (ms > MAX_MS || ms > now - r.at + SLACK_MS) return fail(400, 'Время игры не сходится с часами сервера.');
      const diff = diffOf(r.diff), rated = isRated(diff);
      const score = check(catches, ms);
      if (score === null) return fail(400, 'Столько за это время не выловить.');
      const total = scoreIn(score, diff), day = dayKey(now, CATCH_TZ);
      const prev = await env.DB.prepare(`SELECT MAX(best) AS best, MAX(rated_best) AS rated FROM catch_days WHERE user_id = ? AND v = ${GAME_V}`).bind(me.id).first();
      const was = n0(prev && prev.best), wasRated = n0(prev && prev.rated);
      // строка прежней аркады за сегодня отъезжает в сторону: не мешает новой и остаётся в своей неделе
      await env.DB.prepare(`UPDATE catch_days SET day = day || '#old' WHERE user_id = ? AND day = ? AND v < ${GAME_V}`).bind(me.id, day).run();
      // в SET все выражения видят строку до записи: best справа — прежний (best_diff меняется вместе с best)
      await env.DB.prepare(`INSERT INTO catch_days (user_id, day, best, best_ms, best_at, games, at, best_diff, rated_best, v) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?5, ?6, ?7, ${GAME_V})
        ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at,
          best_ms = CASE WHEN excluded.best > best THEN excluded.best_ms ELSE best_ms END,
          best_at = CASE WHEN excluded.best > best THEN excluded.best_at ELSE best_at END,
          best_diff = CASE WHEN excluded.best > best THEN excluded.best_diff ELSE best_diff END,
          best = MAX(best, excluded.best), rated_best = MAX(rated_best, excluded.rated_best)`).bind(me.id, day, total, ms, now, diff, rated ? total : 0).run();
      // рекорд — только если было что побить: первая игра на сайте рекордом не считается. record — для страницы (побил
      // свой лучший счёт, какой виден в «Рекордах»); опыт и «Клёвые лапы» — только без «Казуального» и по лучшему без него
      const record = was > 0 && total > was;
      const items = [];
      if (score > 0) items.push({ kind: 'catch_play', ref: day });
      // строка на каждый рекорд (опыт — за первый за день): с ней достижения пересчитываются сразу
      if (rated && wasRated > 0 && total > wasRated) items.push({ kind: 'catch_record', ref: `${day}:${total}` });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now))); // «Игроман»: сегодня сыграны все игры
          if (items.length) { const res = await h.lvGive(env, request, me, me.id, items, rated ? { metrics: { fish: Math.max(wasRated, total) } } : {}); xp = n0(res && res.gained); }
        } catch (e) { console.error('catch xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me.id, now)), saved: true, score: total, diff, record, xp });
    },
  };
}
