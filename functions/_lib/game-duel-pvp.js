// Казуал Хаб: «Казуалстоун» 1×1 с другом (/api/games/duel/pvp…, только со входом). Партию ведёт сервер: правила — тот же
// движок games/duel/engine.js, игрок присылает только ход. Вызов: new → друг видит его на странице игры (и уведомлением,
// если работает комната присутствия) → join. Дальше обе страницы опрашивают state.
// Каждый видит партию со своей стороны (seat: мой герой — sides[0]); чужая рука, порядок колод и зерно случайности
// наружу не уходят. Победы над друзьями в «Неделю игр» и в опыт за победу не идут (иначе вдвоём накручивается):
// доигранная партия (с PLAYED_TURN хода) — только «сыграл сегодня» (duel_play).
import '../../games/duel/engine.js';
import { dayKey } from './levels.js';
import { allPlayedItem } from './games-week.js';
import { BAD_DECK, DUEL_TZ, ensure as ensureDuel, shuffled, word } from './game-duel.js';

const { HEROES, buildDeck, customDeck, init, apply } = globalThis.CasualDuel;

export const WAIT_TTL = 15 * 60e3; // вызов ждёт ответа
export const TURN_TTL = 5 * 60e3; // столько молчит тот, чей ход, — и он проиграл
const KEEP = 864e5, LOG_KEEP = 8, PLAYED_TURN = 4;

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await ensureDuel(env); // duel_days: «сыграл сегодня» пишется туда же
  await env.DB.batch([
    // a — кто вызвал, b — кого; first — кто ходит первым (сторона 0 движка); status: wait, play, done, off; at — последняя перемена
    env.DB.prepare('CREATE TABLE IF NOT EXISTS duel_pvp (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, a_hero TEXT NOT NULL, b_hero TEXT, a_deck TEXT, first TEXT, winner TEXT, '
      + 'state TEXT, log TEXT, status TEXT NOT NULL, ver INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS duel_pvp_a ON duel_pvp(a, status)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS duel_pvp_b ON duel_pvp(b, status)'),
  ]);
  ready.add(env.DB);
}
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
const isId = (s) => /^[0-9a-f]{32}$/.test(String(s || ''));
const heroId = (s) => (HEROES.find((x) => x.id === s) || HEROES[0]).id;

// ---------- вид со стороны игрока ----------
const flip = (v) => (v === 'h0' ? 'h1' : v === 'h1' ? 'h0' : v);
const back = (c) => ({ id: c.id, hidden: true });
function seatEvent(ev, seat) {
  const e = { ...ev };
  if (seat) {
    if (e.side === 0 || e.side === 1) e.side = 1 - e.side;
    for (const k of ['to', 'from']) if (e[k] !== undefined) e[k] = flip(e[k]);
  }
  // что взял, заменил и какой секрет поставил соперник, не видно
  if ((e.e === 'draw' || e.e === 'burn' || e.e === 'secret') && e.side === 1 && e.card) e.card = back(e.card);
  if (e.e === 'mulligan' && e.side === 1) e.hand = e.hand.map(back);
  return e;
}
export function seatState(s, seat, events) {
  const [me, foe] = seat ? [s.sides[1], s.sides[0]] : s.sides;
  return {
    diff: s.diff, turn: s.turn, side: seat ? 1 - s.side : s.side, winner: s.winner === null ? null : seat ? 1 - s.winner : s.winner,
    sides: [{ ...me, deck: me.deck.map(() => ({})) },
      { ...foe, deck: foe.deck.map(() => ({})), hand: foe.hand.map(back), secrets: foe.secrets.map(back), pending: foe.pending && foe.pending.map(() => ({})) }],
    events: (events || []).map((ev) => seatEvent(ev, seat)),
  };
}
// ход со стороны игрока → ход движка: только известные поля
export function seatMove(move, seat) {
  const m = {};
  for (const k of ['t', 'i', 'o', 'from', 'to']) if (move && move[k] !== undefined) m[k] = seat && (k === 'to' || k === 'from') ? flip(move[k]) : move[k];
  return m;
}

// перед ходом: случайное из свежего числа crypto; партии, начатые с колодами из зерна, доигрываются — остаток тасуется один раз
function fair(state) {
  if (!state.fair) for (const p of state.sides) p.deck = shuffled(p.deck);
  return Object.assign(state, { fair: true, rng: word() });
}

export function makeDuelPvpRoutes(h) {
  const { json, fail } = h;
  const GONE = 'Этот бой уже закончен или отменён.';
  const busy = (me) => h.burst && h.burst('duel-pvp:' + me.id, 240, 60e3);
  const slow = () => fail(429, 'Слишком часто. Подожди немного.');
  const user = async (env, id) => {
    const u = await env.DB.prepare('SELECT id, username, uname FROM users WHERE id = ?').bind(id).first();
    return u ? { id: u.id, username: u.username, handle: u.uname } : { id, username: '', handle: '' };
  };
  const friends = async (env, a, b) => {
    const l = await h.link(env, a, b);
    return !!l && l.status === 'accepted';
  };
  const row = (env, id, me) => env.DB.prepare('SELECT * FROM duel_pvp WHERE id = ?1 AND (a = ?2 OR b = ?2)').bind(id, me.id).first();
  const seatOf = (r, me) => (r.first === me.id ? 0 : 1);

  // партия кончилась: обоим «сыграл сегодня», если это был настоящий бой
  async function reward(env, request, me, r, turn) {
    if (turn < PLAYED_TURN) return;
    const now = Date.now(), day = dayKey(now, DUEL_TZ);
    for (const uid of [r.a, r.b]) {
      try {
        await env.DB.prepare('INSERT INTO duel_days (user_id, day, games, wins, rated_best, best_diff, at) VALUES (?1, ?2, 1, 0, 0, 0, ?3) '
          + 'ON CONFLICT(user_id, day) DO UPDATE SET games = games + 1, at = excluded.at').bind(uid, day, now).run();
        if (h.lvGive) await h.lvGive(env, request, me, uid, [{ kind: 'duel_play', ref: day }, ...(await allPlayedItem(env, uid, now))]);
      } catch (e) { console.error('duel pvp xp', e && e.message); }
    }
  }
  // записать новое состояние, если партию не поменяли с момента чтения
  async function save(env, r, state, events) {
    const ver = r.ver + 1, now = Date.now();
    const done = state.winner !== null;
    const winner = done ? (state.winner === 0 ? r.first : r.first === r.a ? r.b : r.a) : null;
    const log = JSON.parse(r.log || '[]').concat({ ver, events, state: { ...state, events: [] } }).slice(-LOG_KEEP);
    const next = { ...r, state: JSON.stringify({ ...state, events: [] }), log: JSON.stringify(log), status: done ? 'done' : 'play', winner, ver, at: now };
    const res = await env.DB.prepare('UPDATE duel_pvp SET state = ?, log = ?, status = ?, winner = ?, ver = ?, at = ? WHERE id = ? AND ver = ? AND status = ?')
      .bind(next.state, next.log, next.status, next.winner, ver, now, r.id, r.ver, 'play').run();
    return res.meta && res.meta.changes ? next : null;
  }
  // сдача или вышло время: проигрывает сторона loser
  async function forfeit(env, request, me, r, loser) {
    const state = JSON.parse(r.state);
    state.winner = 1 - loser;
    const next = await save(env, r, state, []);
    if (next) await reward(env, request, me, r, state.turn);
    return next;
  }
  // соперник узнаёт о ходе сразу, по сокету присутствия, а не со следующим опросом
  const nudge = async (env, me, r) => { if (h.poke) await h.poke(env, r.a === me.id ? r.b : r.a, me, r.id, 'move'); };
  async function view(env, me, r, since) {
    const out = { id: r.id, status: r.status, ver: r.ver, foe: await user(env, r.a === me.id ? r.b : r.a) };
    if (!r.state) return out;
    const seat = seatOf(r, me), state = JSON.parse(r.state);
    out.state = seatState(state, seat);
    out.left = Math.max(0, r.at + TURN_TTL - Date.now());
    out.log = JSON.parse(r.log || '[]').filter((x) => x.ver > since).map((x) => ({ ver: x.ver, state: seatState(x.state, seat, x.events) }));
    return out;
  }
  // партия идёт, а ходить перестали — засчитать при любом обращении
  async function fresh(env, request, me, r) {
    if (r.status !== 'play' || Date.now() - r.at <= TURN_TTL) return r;
    return (await forfeit(env, request, me, r, JSON.parse(r.state).side)) || row(env, r.id, me);
  }

  return {
    // друзья, которых можно позвать, и мои вызовы и бои
    async 'GET /games/duel/pvp'({ env, me }) {
      if (busy(me)) return slow();
      await ensure(env);
      const now = Date.now();
      const [fr, list] = await env.DB.batch([
        env.DB.prepare("SELECT u.id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' ORDER BY u.username").bind(me.id),
        env.DB.prepare("SELECT p.id, p.a, p.status, u.id AS uid, u.username, u.uname FROM duel_pvp p JOIN users u ON u.id = (CASE WHEN p.a = ?1 THEN p.b ELSE p.a END) "
          + "WHERE (p.a = ?1 OR p.b = ?1) AND ((p.status = 'wait' AND p.at > ?2) OR (p.status = 'play' AND p.at > ?3)) ORDER BY p.at DESC LIMIT 10").bind(me.id, now - WAIT_TTL, now - TURN_TTL),
      ]);
      const who = (x) => ({ id: x.uid || x.id, username: x.username, handle: x.uname });
      return json({
        friends: (fr.results || []).map(who),
        list: (list.results || []).map((x) => ({ id: x.id, status: x.status, mine: x.a === me.id, foe: who(x) })),
      });
    },
    async 'POST /games/duel/pvp/new'({ env, request, me }) {
      if (busy(me) || (h.burst && h.burst('duel-call:' + me.id, 6, 60e3))) return slow(); // каждый вызов — уведомление другу
      const b = await h.readBody(request);
      await ensure(env);
      const friend = String(b.friend || '');
      if (!friend || friend === me.id || !(await friends(env, me.id, friend))) return fail(403, 'Позвать на бой можно только друга.');
      if (b.cards !== undefined && !customDeck(heroId(b.hero), b.cards)) return fail(400, BAD_DECK);
      const now = Date.now(), id = hex();
      await env.DB.batch([
        env.DB.prepare('DELETE FROM duel_pvp WHERE (a = ?1 OR b = ?1) AND at < ?2').bind(me.id, now - KEEP),
        env.DB.prepare("UPDATE duel_pvp SET status = 'off', at = ?2 WHERE a = ?1 AND status = 'wait'").bind(me.id, now), // открытый вызов — один
        env.DB.prepare("INSERT INTO duel_pvp (id, a, b, a_hero, a_deck, status, at) VALUES (?, ?, ?, ?, ?, 'wait', ?)").bind(id, me.id, friend, heroId(b.hero), b.cards === undefined ? null : JSON.stringify(b.cards), now),
      ]);
      if (h.poke) await h.poke(env, friend, me, id);
      return json({ id });
    },
    async 'POST /games/duel/pvp/join'({ env, request, me }) {
      if (busy(me)) return slow();
      const b = await h.readBody(request);
      await ensure(env);
      const r = isId(b.id) && (await row(env, b.id, me));
      if (!r || r.b !== me.id || r.status !== 'wait' || Date.now() - r.at > WAIT_TTL || !(await friends(env, r.a, r.b))) return fail(409, GONE);
      if (b.cards !== undefined && !customDeck(heroId(b.hero), b.cards)) return fail(400, BAD_DECK);
      const seed = hex(), bHero = heroId(b.hero);
      const first = crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? r.a : r.b;
      const seats = first === r.a ? [[r.a, r.a_hero], [r.b, bHero]] : [[r.b, bHero], [r.a, r.a_hero]];
      // своя колода — та, что прислана с вызовом или с согласием; без неё — авто из случайного зерна
      const own = { [r.a]: r.a_deck ? customDeck(r.a_hero, JSON.parse(r.a_deck)) : null, [r.b]: b.cards === undefined ? null : customDeck(bHero, b.cards) };
      // порядок колод — из crypto: по 32-битному зерну движка свою тасовку можно подобрать и вычислить чужую
      const decks = seats.map(([uid, hero]) => shuffled(own[uid] || buildDeck(hero, hex())));
      const state = { ...init(seed, [seats[0][1], seats[1][1]], decks, 1), fair: true };
      const now = Date.now();
      const res = await env.DB.prepare("UPDATE duel_pvp SET b_hero = ?, first = ?, state = ?, log = '[]', status = 'play', ver = 1, at = ? WHERE id = ? AND status = 'wait'")
        .bind(bHero, first, JSON.stringify({ ...state, events: [] }), now, r.id).run();
      if (!(res.meta && res.meta.changes)) return fail(409, GONE);
      if (h.poke) await h.poke(env, r.a, me, r.id, 'joined'); // позвавший мог уйти со страницы, а время хода уже идёт
      return json(await view(env, me, await row(env, r.id, me), 1));
    },
    async 'GET /games/duel/pvp/state'({ env, request, me }) {
      if (busy(me)) return slow();
      await ensure(env);
      const q = new URL(request.url).searchParams, id = q.get('id'), since = +q.get('ver') || 0;
      let r = isId(id) && (await row(env, id, me));
      if (!r) return fail(404, GONE);
      r = await fresh(env, request, me, r);
      if (r.status === 'wait' && Date.now() - r.at > WAIT_TTL) return json({ id: r.id, status: 'off', ver: r.ver });
      if (r.ver === since && r.status === 'play') return json({ id: r.id, status: r.status, ver: r.ver, same: true, left: Math.max(0, r.at + TURN_TTL - Date.now()) });
      return json(await view(env, me, r, since));
    },
    async 'POST /games/duel/pvp/move'({ env, request, me }) {
      if (busy(me)) return slow();
      const b = await h.readBody(request);
      await ensure(env);
      let r = isId(b.id) && (await row(env, b.id, me));
      if (!r || !r.state) return fail(404, GONE);
      r = await fresh(env, request, me, r);
      const since = +b.ver || 0;
      // партия уже не та, что видит игрок: ход не применяется, отдаём свежую
      if (r.status !== 'play' || r.ver !== since) return json(await view(env, me, r, since));
      const seat = seatOf(r, me), state = JSON.parse(r.state);
      const next = apply(fair(state), seat, seatMove(b.move, seat));
      if (!next) return fail(400, 'Ходы не сходятся.');
      const saved = await save(env, r, next, next.events);
      if (saved && saved.status === 'done') await reward(env, request, me, r, next.turn);
      if (saved) await nudge(env, me, r);
      return json(await view(env, me, saved || (await row(env, r.id, me)), since));
    },
    // отменить вызов, отказаться или сдаться
    async 'POST /games/duel/pvp/leave'({ env, request, me }) {
      if (busy(me)) return slow();
      const b = await h.readBody(request);
      await ensure(env);
      const r = isId(b.id) && (await row(env, b.id, me));
      if (!r) return json({ ok: true });
      if (r.status === 'wait') await env.DB.prepare("UPDATE duel_pvp SET status = 'off', at = ? WHERE id = ? AND status = 'wait'").bind(Date.now(), r.id).run();
      else if (r.status === 'play') {
        if (!(await forfeit(env, request, me, r, seatOf(r, me)))) return fail(409, 'Соперник только что сходил. Нажми ещё раз.');
        await nudge(env, me, r);
      }
      return json({ ok: true });
    },
  };
}
