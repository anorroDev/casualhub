// Казуал Хаб: мини-игра «Казуалстоун» (страница /games/duel/, правила и бот — games/duel/engine.js), только со входом.
// Вся случайность на сервере: колоды, зерно и партия лежат в duel_live, игрок видит только свою сторону (seatState из боя 1×1).
// POST /games/duel/start { diff, hero, v } — раздать; POST /games/duel/move { run, v, ver, move } — ход игрока и ответ бота,
// по состоянию после каждого действия; POST /games/duel/finish { run, v } — записать итог. Один забег — одна запись итога.
// Опыт — duel_play (доиграл партию, раз в день) и duel_win (победа не на «Казуальном», раз в день), «Неделя игр» — дни с
// такой победой (games-week.js).
import '../../games/duel/engine.js';
import { dayKey } from './levels.js';
import { allPlayedItem } from './games-week.js';
import { DIFF, diffOf } from './game-diff.js';
import { seatMove, seatState } from './game-duel-pvp.js';

const { HEROES, buildDeck, customDeck, botDeck, botHero, init, apply, bot } = globalThis.CasualDuel;

export const DUEL_TZ = 'Europe/Kiev';
export const V = 3; // версия правил и протокола: поменялся движок — поднять, начатые раньше партии не засчитываются
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5;

export const BAD_DECK = 'Колода не по правилам: 20 карт, не больше двух одинаковых.';

// ---------- партия ----------
// зерно движка 32-битное и его можно подобрать по своим картам, поэтому порядок колод и каждое случайное событие берутся из crypto
export const word = () => crypto.getRandomValues(new Int32Array(1))[0];
export function shuffled(list) {
  const a = list.slice(), r = crypto.getRandomValues(new Uint32Array(a.length));
  for (let i = a.length - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function deal(hero, deck, diff) {
  const foe = botHero(hero, runId());
  return init(runId(), [hero, foe], [shuffled(deck), shuffled(botDeck(foe, runId()))], diff);
}
// ход игрока и весь ответ бота → состояния после каждого действия; null — ход не по правилам
export function advance(state, move) {
  const steps = [];
  let s = apply({ ...state, rng: word() }, 0, move);
  while (s) {
    steps.push(s);
    if (s.winner !== null || s.side !== 1) break;
    s = apply({ ...s, rng: word() }, 1, bot(s, 1));
  }
  return steps.length ? steps : null;
}

// ---------- база ----------
const ready = new WeakSet();
export async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: games — доиграно партий, wins — побед, rated_best — побед не на «Казуальном», best_diff — самая сложная победа
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel_days (user_id TEXT NOT NULL, day TEXT NOT NULL, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, '
      + 'rated_best INTEGER NOT NULL DEFAULT 0, best_diff INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel_live (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, diff INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL, ver INTEGER NOT NULL DEFAULT 0, started INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS duel_live_user ON duel_live(user_id, started)'),
  ]);
  ready.add(env.DB);
}
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function makeDuelRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта партия уже сохранена или не начиналась. Сыграй ещё раз.';
  const OLD = 'Игра обновилась. Обнови страницу и сыграй ещё раз.';
  const isRun = (id) => /^[0-9a-f]{32}$/.test(String(id || ''));
  // партия игрока, если она ещё не протухла
  const load = async (env, id, me) => {
    const r = await env.DB.prepare('SELECT state, ver, diff, started FROM duel_live WHERE id = ? AND user_id = ?').bind(id, me.id).first();
    return r && Date.now() - r.started <= RUN_TTL ? r : null;
  };
  return {
    async 'POST /games/duel/start'({ env, request, me }) {
      if (h.burst && h.burst('duel-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      if (b.v !== V) return fail(409, OLD);
      await ensure(env);
      const now = Date.now(), id = runId(), diff = diffOf(b.diff);
      const hero = (HEROES.find((x) => x.id === b.hero) || HEROES[0]).id;
      const deck = b.cards === undefined ? buildDeck(hero, runId()) : customDeck(hero, b.cards);
      if (!deck) return fail(400, BAD_DECK);
      const state = deal(hero, deck, diff);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM duel_live WHERE user_id = ? AND started < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO duel_live (id, user_id, diff, state, started) VALUES (?, ?, ?, ?, ?)').bind(id, me.id, diff, JSON.stringify({ ...state, events: [] }), now),
        env.DB.prepare(`DELETE FROM duel_live WHERE user_id = ?1 AND id NOT IN (SELECT id FROM duel_live WHERE user_id = ?1 ORDER BY started DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM duel_live WHERE started < ?').bind(now - RUN_TTL).run();
      return json({ run: id, ver: 0, state: seatState(state, 0), v: V });
    },
    async 'POST /games/duel/move'({ env, request, me }) {
      if (h.burst && h.burst('duel-move:' + me.id, 240, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      if (b.v !== V) return fail(409, OLD);
      if (!isRun(b.run)) return fail(409, BAD_RUN);
      await ensure(env);
      const r = await load(env, b.run, me);
      if (!r) return fail(409, BAD_RUN);
      // прошлый ответ не дошёл или партию открыли дважды — отдать как есть, ход не делать
      const resync = (row) => json({ ver: row.ver, state: seatState(JSON.parse(row.state), 0) });
      if (b.ver !== r.ver) return resync(r);
      const steps = advance(JSON.parse(r.state), seatMove(b.move, 0));
      if (!steps) return fail(400, 'Ходы не сходятся.');
      const res = await env.DB.prepare('UPDATE duel_live SET state = ?, ver = ver + 1 WHERE id = ? AND user_id = ? AND ver = ?')
        .bind(JSON.stringify({ ...steps[steps.length - 1], events: [] }), b.run, me.id, r.ver).run();
      if (!(res.meta && res.meta.changes)) { // успел другой запрос: свой бросок выбросить, а не показывать
        const cur = await load(env, b.run, me);
        return cur ? resync(cur) : fail(409, BAD_RUN);
      }
      return json({ ver: r.ver + 1, log: steps.map((s) => seatState(s, 0, s.events)) });
    },
    async 'POST /games/duel/finish'({ env, request, me }) {
      if (h.burst && h.burst('duel:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      if (b.v !== V) return fail(409, OLD);
      if (!isRun(b.run)) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now(), run = b.run;
      const r = await load(env, run, me);
      if (!r) return fail(409, BAD_RUN);
      const diff = diffOf(r.diff);
      const { winner } = JSON.parse(r.state);
      if (winner === null) return fail(400, 'Ходы не сходятся.');
      const day = dayKey(now, DUEL_TZ), win = winner === 0, rated = win && DIFF[diff].rated !== false;
      // запись итога и удаление забега — одной пачкой: упала запись — забег остаётся и результат можно отправить снова,
      // а второй такой же запрос забега уже не найдёт и ничего не допишет
      const [, del] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO duel_days (user_id, day, games, wins, rated_best, best_diff, at)
          SELECT ?1, ?2, 1, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM duel_live WHERE id = ?7 AND user_id = ?1)
          ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, rated_best = rated_best + excluded.rated_best,
            best_diff = MAX(best_diff, excluded.best_diff), at = excluded.at`)
          .bind(me.id, day, win ? 1 : 0, rated ? 1 : 0, win ? diff : 0, now, run),
        env.DB.prepare('DELETE FROM duel_live WHERE id = ? AND user_id = ?').bind(run, me.id),
      ]);
      if (!(del.meta && del.meta.changes)) return fail(409, BAD_RUN);
      const items = [{ kind: 'duel_play', ref: day }];
      if (rated) items.push({ kind: 'duel_win', ref: day });
      let xp = 0;
      if (h.lvGive) {
        try {
          items.push(...(await allPlayedItem(env, me.id, now))); // «Игроман»: сегодня сыграны все игры
          const res = await h.lvGive(env, request, me, me.id, items);
          xp = +(res && res.gained) || 0;
        } catch (e) { console.error('duel xp', e && e.message); }
      }
      return json({ saved: true, win, diff, xp });
    },
  };
}
