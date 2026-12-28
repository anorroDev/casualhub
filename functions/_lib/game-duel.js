// Казуал Хаб: мини-игра «Казуалстоун» (страница /games/duel/, правила и бот — games/duel/engine.js), только со входом.
// POST /games/duel/start { diff, hero } — сервер даёт зерно и собирает колоду игрока (до 8 карт из оценок его полки, без
// примеров). POST /games/duel/finish { run, v, moves } — присланы только ходы игрока: сервер переигрывает партию (ходы
// бота считает сам) и сам решает, кто победил. Один забег — одна запись итога.
// Опыт — duel_play (доиграл партию, раз в день) и duel_win (победа не на «Казуальном», раз в день), «Неделя игр» — дни с
// такой победой (games-week.js).
import '../../games/duel/engine.js';
import { dayKey, isScored, catGroupOf } from './levels.js';
import { allPlayedItem } from './games-week.js';
import { DIFF, diffOf } from './game-diff.js';
import { readShelf } from './shelf.js';

const { HEROES, buildDeck, botDeck, botHero, init, apply, bot } = globalThis.CasualDuel;

export const DUEL_TZ = 'Europe/Kiev';
export const V = 1; // версия правил: поменялся движок — поднять, начатые раньше партии не засчитываются
export const MAX_MOVES = 1000;
const RUN_TTL = 6 * 3600e3, RUN_KEEP = 5;
const KIND = { movies: 'film', anime: 'anime', games: 'game', books: 'book', food: 'food' };

// оценки с полки → то, из чего движок делает карты
export const cardsOf = (ratings) => ratings.filter((r) => r && !r.example && !r.albumOf && isScored(r))
  .map((r) => ({ title: String(r.name || ''), score: +r.total, kind: KIND[catGroupOf(r.catLabel || r.catName)] || '' }));

// партия по ходам игрока → победитель (0 или 1); null — ходы не по правилам, партия не доиграна или есть лишние
export function replay({ seed, hero, deck, diff }, moves) {
  const foe = botHero(hero, seed);
  let s = init(seed, [hero, foe], [deck, botDeck(foe, seed)], diff), i = 0;
  while (s && s.winner === null) {
    if (s.side === 0 && i >= moves.length) return null;
    const side = s.side;
    s = apply(s, side, side === 0 ? moves[i++] : bot(s, side));
  }
  return s && i === moves.length ? s.winner : null;
}

// ---------- база ----------
const ready = new WeakSet();
export async function ensure(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // за день: games — доиграно партий, wins — побед, rated_best — побед не на «Казуальном», best_diff — самая сложная победа
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel_days (user_id TEXT NOT NULL, day TEXT NOT NULL, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, '
      + 'rated_best INTEGER NOT NULL DEFAULT 0, best_diff INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, seed TEXT NOT NULL, hero TEXT NOT NULL, deck TEXT NOT NULL, diff INTEGER NOT NULL DEFAULT 1, started INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS duel_runs_user ON duel_runs(user_id, started)'),
  ]);
  ready.add(env.DB);
}
const runId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function makeDuelRoutes(h) {
  const { json, fail } = h;
  const BAD_RUN = 'Эта партия уже сохранена или не начиналась. Сыграй ещё раз.';
  return {
    async 'POST /games/duel/start'({ env, request, me }) {
      if (h.burst && h.burst('duel-start:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      await ensure(env);
      const now = Date.now(), id = runId(), seed = runId(), diff = diffOf(b.diff);
      const hero = (HEROES.find((x) => x.id === b.hero) || HEROES[0]).id;
      const shelf = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first());
      const deck = buildDeck(cardsOf(shelf.ratings || []), hero, seed);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM duel_runs WHERE user_id = ? AND started < ?').bind(me.id, now - RUN_TTL),
        env.DB.prepare('INSERT INTO duel_runs (id, user_id, seed, hero, deck, diff, started) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, me.id, seed, hero, JSON.stringify(deck), diff, now),
        env.DB.prepare(`DELETE FROM duel_runs WHERE user_id = ?1 AND id NOT IN (SELECT id FROM duel_runs WHERE user_id = ?1 ORDER BY started DESC LIMIT ${RUN_KEEP})`).bind(me.id),
      ]);
      if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM duel_runs WHERE started < ?').bind(now - RUN_TTL).run();
      return json({ run: id, seed, hero, deck, diff, v: V });
    },
    async 'POST /games/duel/finish'({ env, request, me }) {
      if (h.burst && h.burst('duel:' + me.id, 40, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const run = /^[0-9a-f]{32}$/.test(String(b.run || '')) ? String(b.run) : '';
      if (b.v !== V) return fail(409, 'Игра обновилась. Обнови страницу и сыграй ещё раз.');
      if (!Array.isArray(b.moves) || b.moves.length > MAX_MOVES) return fail(400, 'Ходы не сходятся.');
      if (!run) return fail(409, BAD_RUN);
      await ensure(env);
      const now = Date.now();
      const r = await env.DB.prepare('SELECT seed, hero, deck, diff, started FROM duel_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
      if (!r) return fail(409, BAD_RUN);
      if (now - r.started > RUN_TTL) return fail(409, BAD_RUN);
      const diff = diffOf(r.diff);
      const winner = replay({ seed: r.seed, hero: r.hero, deck: JSON.parse(r.deck), diff }, b.moves);
      if (winner === null) return fail(400, 'Ходы не сходятся.');
      const day = dayKey(now, DUEL_TZ), win = winner === 0, rated = win && DIFF[diff].rated !== false;
      // запись итога и удаление забега — одной пачкой: упала запись — забег остаётся и результат можно отправить снова,
      // а второй такой же запрос забега уже не найдёт и ничего не допишет
      const [, del] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO duel_days (user_id, day, games, wins, rated_best, best_diff, at)
          SELECT ?1, ?2, 1, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM duel_runs WHERE id = ?7 AND user_id = ?1)
          ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, rated_best = rated_best + excluded.rated_best,
            best_diff = MAX(best_diff, excluded.best_diff), at = excluded.at`)
          .bind(me.id, day, win ? 1 : 0, rated ? 1 : 0, win ? diff : 0, now, run),
        env.DB.prepare('DELETE FROM duel_runs WHERE id = ? AND user_id = ?').bind(run, me.id),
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
