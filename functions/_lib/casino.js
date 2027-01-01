// Казуал Хаб: «Казино» на рофланы (страница /casino/, /api/casino…). Рофланы за деньги не покупаются.
// Шансы как в настоящем казино: европейская рулетка (один ноль, казино оставляет себе 2,7 %), «Ракетка» и слот «Гром Васяна» (thunder.js).
// Выпавшее решает сервер. Раунд — одна строка shop_log (reason 'casino', delta = выигрыш − ставка), по rid не задвоится.
import { ensureShop, fundsOf, earnedFrom, SEASON_SQL } from './shop.js';
import { ensureLevels } from './levels.js';
import * as thunder from './thunder.js';
import * as wheel from './wheel.js';

export const MAX_BET = 500; // стол: не больше за один раунд, всеми фишками вместе
export const HISTORY = 12;
const RID = /^[A-Za-z0-9-]{8,40}$/;

export const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
// вид ставки → [сколько возвращается за рофлан (вместе со ставкой), какие значения v бывают, выиграла ли]
export const BETS = {
  n: [36, (v) => Number.isInteger(v) && v >= 0 && v <= 36, (x, v) => x === v],
  red: [2, null, (x) => RED.includes(x)],
  black: [2, null, (x) => x > 0 && !RED.includes(x)],
  even: [2, null, (x) => x > 0 && x % 2 === 0],
  odd: [2, null, (x) => x % 2 === 1],
  low: [2, null, (x) => x >= 1 && x <= 18],
  high: [2, null, (x) => x >= 19],
  d: [3, (v) => v === 1 || v === 2 || v === 3, (x, v) => x > 0 && Math.ceil(x / 12) === v], // дюжина
  c: [3, (v) => v === 1 || v === 2 || v === 3, (x, v) => x > 0 && (x - 1) % 3 === v - 1], // колонка
};

// равномерное число от 0 до n − 1 без перекоса
export function rand(n) {
  const buf = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(buf); while (buf[0] >= top);
  return buf[0] % n;
}
// «Ракетка»: множитель растёт, пока ракета не взорвётся; забрать надо раньше. Дожить до ×m шанс 0,97 / m — казино берёт 3 %.
export const ROCKET_K = 0.00012; // множитель через t мс — e^(K·t): ×2 примерно на 6-й секунде
export const ROCKET_MAX = 100;
export const rocketAt = (ms) => Math.floor(Math.exp(ROCKET_K * Math.max(0, ms)) * 100) / 100;
// u — случайное число [0, 1)
// чем кончился полёт к этой миллисекунде: null — ещё летит. Автозабор срабатывает, если ракета дотянула до него
// выплата целыми: 100 × 1.15 — это 115, а не 114 из-за дробей с плавающей точкой
export const rocketPay = (stake, m) => Math.floor((stake * Math.round(m * 100)) / 100);
export const rocketDue = (rec, ms) => {
  // до взлёта ничего не решается: иначе взрыв на ×1.00 было бы видно, пока ставки ещё открыты
  if (ms < 0) return null;
  const cur = rocketAt(ms);
  if (rec.auto && rec.auto <= rec.x && cur >= rec.auto) return { out: rec.auto, win: rocketPay(rec.stake, rec.auto) };
  return cur >= rec.x ? { win: 0 } : null;
};
export const crashFrom = (u) => Math.min(ROCKET_MAX, Math.max(1, Math.floor(97 / (1 - u)) / 100));

const isStake = (a) => Number.isInteger(a) && a >= 1 && a <= MAX_BET;

// Исход раунда — случай из зерна (sfc32): зерно берётся из crypto, наружу до конца приёма ставок не уходит.
export function seeded(seed) {
  let [a, b, c, d] = seed.map((x) => x >>> 0);
  const next = () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (((c << 21) | (c >>> 11)) + t) >>> 0;
    return t;
  };
  for (let i = 0; i < 12; i++) next();
  return (n) => {
    const top = Math.floor(2 ** 32 / n) * n;
    let x;
    do x = next(); while (x >= top);
    return x % n;
  };
}
export const freshSeed = () => [...crypto.getRandomValues(new Uint32Array(4))];
const crashOf = (r) => crashFrom(r(1e9) / 1e9);
export function outcome(game, seed, pick = 0) {
  const r = seeded(seed);
  if (game === 'rocket') return { x: crashOf(r) };
  if (game === 'roulette') return { n: r(37) };
  // всё, что нужно показать: сектор, верхний множитель и ход бонусной игры
  const { win, ...shown } = wheel.play(r, [], pick);
  return shown;
}

// Общие раунды рулетки, «Васян Тайма» и «Ракетки»: один результат и одна лента на всех.
// Приём ставок BET_MS, потом показ; новый раунд заводит первый, кто спросил после конца прежнего.
export const ROUNDS = ['roulette', 'wheel', 'rocket'];
export const BET_MS = 10000;
const KEEP_ROUNDS = 200;
const flightMs = (x) => Math.ceil(Math.log(x) / ROCKET_K) + 5;
const showMs = (game, out) => (game === 'rocket' ? flightMs(out.x) + 3500 : game === 'roulette' ? 7500 : /^\d+$/.test(wheel.SEGMENTS[out.n]) ? 9000 : 22000);
// забрал раньше взрыва — ракета у всех ещё летит: где она взорвётся, ему пока знать нельзя
const hideCrash = (rec, now) => {
  if (rec.game !== 'rocket' || !rec.off || rocketAt(now - rec.off) >= rec.x) return rec;
  const { x, ...rest } = rec;
  return rest;
};
const parseSeed = (text) => { try { return JSON.parse(text); } catch (e) { return [0, 0, 0, 0]; } };
// результат открыт: ставки закрыты, а «Ракетка» ещё и взорвалась
const known = (game, row, now) => now >= row.close_at + (game === 'rocket' ? flightMs(outcome(game, parseSeed(row.seed)).x) : 0);

// Зерно следующего личного раунда («Гром», апгрейдер), если оно уже заведено: раунд берёт его вместо свежего.
const ensureNext = (env) => env.DB.prepare('CREATE TABLE IF NOT EXISTS casino_next (user_id TEXT NOT NULL, game TEXT NOT NULL, seed TEXT NOT NULL, PRIMARY KEY (user_id, game))').run();
export async function takeNext(env, uid, game) {
  await ensureNext(env);
  const row = await env.DB.prepare('DELETE FROM casino_next WHERE user_id = ? AND game = ? RETURNING seed').bind(uid, game).first();
  return row ? parseSeed(row.seed) : null;
}
async function peekNext(env, uid, game) {
  await ensureNext(env);
  await env.DB.prepare('INSERT OR IGNORE INTO casino_next (user_id, game, seed) VALUES (?, ?, ?)').bind(uid, game, JSON.stringify(freshSeed())).run();
  return parseSeed((await env.DB.prepare('SELECT seed FROM casino_next WHERE user_id = ? AND game = ?').bind(uid, game).first()).seed);
}

// ставки из запроса → { stake, play() → { win, show, script? } } или null. script — что проиграть на странице, в журнал не идёт
export function readRound(b, rnd = rand) {
  if (b.game === 'thunder') {
    const bet = b.amount, mode = b.mode || 'spin';
    if (!thunder.BETS.includes(bet) || !['spin', 'ante', 'buy', 'super'].includes(mode) || (mode === 'ante' && !thunder.anteOk(bet))) return null;
    return {
      stake: thunder.stakeOf(bet, mode),
      play: () => {
        const { tenths, ...script } = thunder.play(rnd, mode);
        const win = thunder.coinsOf(tenths, bet, rnd);
        return { win, show: { bet, mode, bonus: script.bonus }, script };
      },
    };
  }
  if (b.game === 'wheel') {
    const list = Array.isArray(b.bets) ? b.bets : [], pick = b.pick === undefined ? 0 : b.pick;
    if (!list.length || list.length > wheel.KEYS.length || !Number.isInteger(pick) || pick < 0 || pick >= wheel.TILES) return null;
    if (list.some((x) => !x || !wheel.KEYS.includes(x.t) || !isStake(x.amount))) return null;
    const bets = list.map((x) => ({ t: x.t, amount: x.amount }));
    // в «Васян Тайме» лимит стола — на каждое поле, чтобы можно было поставить на все сразу
    if (new Set(bets.map((x) => x.t)).size !== bets.length) return null;
    const stake = bets.reduce((s, x) => s + x.amount, 0);
    return {
      stake,
      keep: { bets, pick },
      play: () => {
        const { win, ...script } = wheel.play(rnd, bets, pick);
        return { win, show: { n: script.n, mult: script.mult }, script };
      },
    };
  }
  if (b.game !== 'roulette' || !Array.isArray(b.bets) || !b.bets.length || b.bets.length > 50) return null;
  const bets = [];
  for (const x of b.bets) {
    const def = x && Object.prototype.hasOwnProperty.call(BETS, x.t) ? BETS[x.t] : null;
    if (!def || !isStake(x.amount) || (def[1] && !def[1](x.v))) return null;
    bets.push({ t: x.t, v: def[1] ? x.v : undefined, amount: x.amount });
  }
  const stake = bets.reduce((s, x) => s + x.amount, 0);
  if (stake > MAX_BET) return null;
  return { stake, keep: { bets }, play: () => { const n = rnd(37); return { win: bets.reduce((s, x) => s + (BETS[x.t][2](n, x.v) ? x.amount * BETS[x.t][0] : 0), 0), show: { n } }; } };
}

const roundsReady = new WeakSet(); // по базе: таблицу раундов заводим раз за изолят

export function makeCasinoRoutes(h) {
  const { json, fail, readBody, burst, isAdmin = async () => false } = h;
  const note = (row) => { try { return JSON.parse(row.note) || {}; } catch (e) { return {}; } };
  // с автозабором закрытая вкладка не теряет ставку: долетевшие раунды рассчитываем при следующем заходе;
  // рулетка и «Васян Тайм»: ставка лежит «летящей» вместе с зерном раунда, рассчитываем, когда приём закрыт
  const settleLive = async (env, uid, now) => {
    await ensureShop(env);
    const { results } = await env.DB.prepare(`SELECT id, note, at FROM shop_log WHERE user_id = ? AND reason = 'casino' AND instr(note, '"live":1') > 0 AND (note LIKE '%"auto":%' OR note LIKE '%"seed":%')`).bind(uid).all();
    for (const row of results || []) {
      const rec = note(row);
      let show, win;
      if (row.note.includes('"auto":')) {
        const due = rocketDue(rec, now - row.at);
        if (!due) continue;
        show = due.out ? { out: due.out } : {}; win = due.win;
      } else {
        if (now < rec.close) continue;
        ({ win, show } = readRound(rec, seeded(rec.seed)).play());
      }
      await settle(env, row, show, win);
      // расчёт идёт в казну того года, когда сделан: иначе выигрыш после раздачи не списался бы ни из какого
      await env.DB.prepare('UPDATE shop_log SET at = ? WHERE id = ?').bind(now, row.id).run();
    }
  };
  const ensureRounds = async (env) => {
    if (roundsReady.has(env.DB)) return;
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS casino_rounds (game TEXT NOT NULL, no INTEGER NOT NULL, close_at INTEGER NOT NULL, end_at INTEGER NOT NULL, seed TEXT NOT NULL, PRIMARY KEY (game, no))').run();
    roundsReady.add(env.DB);
  };
  const latest = async (env, game, n) => (await env.DB.prepare('SELECT no, close_at, end_at, seed FROM casino_rounds WHERE game = ? ORDER BY no DESC LIMIT ?').bind(game, n).all()).results || [];
  // последние n раундов, новые сверху; первый — нынешний (кончился — заводим следующий)
  const current = async (env, game, now, n = 1) => {
    await ensureRounds(env);
    const rows = await latest(env, game, n), row = rows[0];
    if (row && now < row.end_at) return rows;
    const no = (row?.no || 0) + 1, seed = freshSeed(), close = now + BET_MS;
    await env.DB.prepare('INSERT OR IGNORE INTO casino_rounds (game, no, close_at, end_at, seed) VALUES (?, ?, ?, ?, ?)')
      .bind(game, no, close, close + showMs(game, outcome(game, seed)), JSON.stringify(seed)).run();
    await env.DB.prepare('DELETE FROM casino_rounds WHERE game = ? AND no <= ?').bind(game, no - KEEP_ROUNDS).run();
    return latest(env, game, n);
  };
  // приём ставок на раунд no ещё открыт?
  const openRound = async (env, game, no, now) => {
    const [row] = await current(env, game, now);
    return row.no === no && now < row.close_at ? row : null;
  };
  const betOnce = async (env, uid, game, no) => !!(await env.DB.prepare("SELECT 1 FROM shop_log WHERE user_id = ? AND reason = 'casino' AND json_valid(note) AND json_extract(note, '$.game') = ? AND json_extract(note, '$.round') = ?").bind(uid, game, no).first());
  const refused = async (env, uid, game, no) => fail(409, (await betOnce(env, uid, game, no)) ? 'Ставка на этот раунд уже стоит.' : 'Не хватает рофланов.');
  const closedRound = () => fail(409, 'Ставки на этот раунд уже закрыты.');
  const state = async (env, uid, now) => {
    await settleLive(env, uid, now);
    await ensureLevels(env);
    // баланс — как в shopState (заработанное + все строки журнала), но без лишнего для казино; с историей одной пачкой
    const [lv, ach, log, seasons, hist] = await env.DB.batch([
      env.DB.prepare('SELECT xp FROM user_level WHERE user_id = ?').bind(uid),
      env.DB.prepare('SELECT code, tier FROM achievements WHERE user_id = ?').bind(uid),
      env.DB.prepare('SELECT COALESCE(SUM(delta), 0) AS sum FROM shop_log WHERE user_id = ?').bind(uid),
      env.DB.prepare(SEASON_SQL).bind(uid),
      env.DB.prepare("SELECT note FROM shop_log WHERE user_id = ? AND reason = 'casino' ORDER BY at DESC LIMIT ?").bind(uid, HISTORY),
    ]);
    const earned = earnedFrom((lv.results || [])[0]?.xp, ach.results || [], (seasons.results || []).map((r) => String(r.rank || '')));
    const balance = earned.total + (+(log.results || [])[0]?.sum || 0);
    // пока ракета летит, где она взорвётся, наружу не уходит
    const history = (hist.results || []).map(note).filter((r) => !r.live).map((r) => hideCrash(r, now));
    return { balance, max: MAX_BET, history };
  };
  // раунд ракеты: строка с ставкой уже списана; расчёт меняет её один раз (по прежней записи)
  const rocket = async (env, uid, rid) => (RID.test(String(rid || '')) ? env.DB.prepare("SELECT id, note, at FROM shop_log WHERE id = ? AND user_id = ? AND reason = 'casino' AND json_extract(note, '$.game') = 'rocket'").bind(`cas:${uid}:${rid}`, uid).first() : null);
  const settle = async (env, row, rec, win) => {
    const { live, seed, close, ...rest } = note(row);
    const next = { ...rest, win, ...rec };
    const done = await env.DB.prepare('UPDATE shop_log SET delta = ?1, note = ?2 WHERE id = ?3 AND note = ?4').bind(win - next.stake, JSON.stringify(next), row.id, row.note).run();
    if (done.meta.changes) return next;
    return note(await env.DB.prepare('SELECT note FROM shop_log WHERE id = ?').bind(row.id).first());
  };
  const debit = async (env, uid, id, delta, rec, now, stake) => {
    await ensureShop(env);
    const { earned } = await fundsOf(env, uid);
    // баланс проверяется в самой записи: две вкладки не поставят одни и те же рофланы
    return env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at)
      SELECT ?1, ?2, NULL, ?3, 'casino', ?4, NULL, ?5 WHERE ?6 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?7
      AND (?8 IS NULL OR NOT EXISTS (SELECT 1 FROM shop_log WHERE user_id = ?2 AND reason = 'casino' AND json_valid(note) AND json_extract(note, '$.game') = ?9 AND json_extract(note, '$.round') = ?8))`)
      .bind(id, uid, delta, JSON.stringify(rec), now, earned, stake, rec.round ?? null, rec.game).run();
  };
  const mineNote = async (env, uid, rid, no) => {
    if (!RID.test(String(rid || ''))) return null;
    const row = await env.DB.prepare("SELECT note FROM shop_log WHERE id = ? AND user_id = ? AND reason = 'casino'").bind(`cas:${uid}:${rid}`, uid).first();
    const rec = row && note(row);
    return rec && !rec.live && rec.round === no ? hideCrash(rec, Date.now()) : null;
  };
  return {
    'GET /casino': async ({ env, me, request }) => {
      const out = await state(env, me.id, Date.now());
      return json((await isAdmin(env, request, me)) ? { ...out, peek: true } : out);
    },

    // общий раунд: номер, до какого времени ставки, лента, а после закрытия — что выпало
    'POST /casino/round': async ({ env, me, request }) => {
      if (burst('round:' + me.id, 200, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      if (!ROUNDS.includes(b.game)) return fail(400, 'Неверная ставка.');
      const pick = Number.isInteger(b.pick) && b.pick >= 0 && b.pick < wheel.TILES ? b.pick : 0;
      const rows = await current(env, b.game, Date.now(), 11), row = rows[0], now = Date.now();
      const open = !known(b.game, row, now);
      const hist = rows.filter((r) => known(b.game, r, now)).slice(0, 10).map((r) => {
        const { bonus, top, ...past } = outcome(b.game, parseSeed(r.seed));
        return { no: r.no, ...past };
      });
      const out = { no: row.no, now, closeAt: row.close_at, hist };
      if (b.rid && !open) {
        await ensureShop(env);
        Object.assign(out, await state(env, me.id, now), { mine: await mineNote(env, me.id, b.rid, row.no) });
      }
      const admin = await isAdmin(env, request, me);
      if (admin) out.peek = true;
      if (!open) Object.assign(out, { result: outcome(b.game, parseSeed(row.seed), pick), endAt: row.end_at });
      else if (admin) out.next = outcome(b.game, parseSeed(row.seed), pick);
      return json(out);
    },

    'POST /casino/peek': async ({ env, me, request }) => {
      if (!(await isAdmin(env, request, me))) return fail(403, 'Недостаточно прав.');
      const b = (await readBody(request)) || {};
      if (b.game === 'upgrade') return json({ roll: seeded(await peekNext(env, me.id, 'upgrade'))(1e6) / 1e6 });
      if (b.game !== 'thunder' || !thunder.BETS.includes(b.amount)) return fail(400, 'Неверная ставка.');
      // один и тот же следующий исход, посчитанный для каждой кнопки автомата
      const seed = await peekNext(env, me.id, 'thunder'), wins = {};
      for (const mode of ['spin', 'ante', 'buy', 'super']) {
        const round = readRound({ game: 'thunder', mode, amount: b.amount }, seeded(seed));
        if (round) wins[mode] = round.play().win;
      }
      return json({ wins });
    },

    'POST /casino/play': async ({ env, me, request }) => {
      const b = (await readBody(request)) || {};
      // у «Грома» свой счётчик: автоспин в турбо идёт чаще обычных ставок
      if (b.game === 'thunder' ? burst('thunder:' + me.id, 90, 60e3) : burst('casino:' + me.id, 40, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      let round = RID.test(String(b.rid || '')) ? readRound(b) : null;
      if (!round) return fail(400, 'Неверная ставка.');
      if (b.game !== 'thunder') {
        if (!Number.isInteger(b.round)) return fail(409, 'Казино обновилось — обнови страницу.');
        await ensureShop(env);
        const now = Date.now(), uid = me.id, id = `cas:${uid}:${b.rid}`;
        // демо-счёт: ставка на общий раунд считается после его закрытия, в базе ничего не меняется
        if (b.demo === true) {
          await ensureRounds(env);
          const row = await env.DB.prepare('SELECT close_at, seed FROM casino_rounds WHERE game = ? AND no = ?').bind(b.game, b.round).first();
          if (!row || now < row.close_at) return closedRound();
          const { win, show } = readRound(b, seeded(parseSeed(row.seed))).play();
          return json({ demo: true, round: { game: b.game, stake: round.stake, win, ...show } });
        }
        const old = await env.DB.prepare('SELECT note FROM shop_log WHERE id = ?').bind(id).first();
        if (old) {
          const was = note(old);
          if (was.game !== b.game || was.round !== b.round) return fail(409, 'Неверная ставка.');
          return json({ ...(await state(env, uid, now)), placed: true, repeat: true });
        }
        const row = await openRound(env, b.game, b.round, now);
        if (!row) return closedRound();
        const rec = { game: b.game, stake: round.stake, win: 0, live: 1, round: row.no, close: row.close_at, seed: parseSeed(row.seed), ...round.keep };
        const done = await debit(env, uid, id, -round.stake, rec, now, round.stake);
        if (!done.meta.changes) return refused(env, uid, b.game, row.no);
        return json({ ...(await state(env, uid, now)), placed: true });
      }
      if (b.demo !== true && (await isAdmin(env, request, me))) {
        const seed = await takeNext(env, me.id, 'thunder');
        if (seed) round = readRound(b, seeded(seed));
      }
      const { win, show, script } = round.play();
      const rec = { game: b.game, stake: round.stake, win, ...show };
      // демо-счёт: тот же расчёт, но в базе ничего не меняется — рофланы не списываются и не начисляются, счёт ведёт страница
      if (b.demo === true) return json({ demo: true, round: rec, script });
      const now = Date.now(), uid = me.id, id = `cas:${uid}:${b.rid}`;
      const done = await debit(env, uid, id, win - round.stake, rec, now, round.stake);
      if (done.meta.changes) return json({ ...(await state(env, uid, now)), round: rec, script });
      const old = await env.DB.prepare('SELECT note FROM shop_log WHERE id = ?').bind(id).first();
      // чужой rid не показываем: в записи летящей «Ракетки» лежит, где она взорвётся
      if (old) {
        const was = note(old);
        if (was.live || was.game !== b.game) return fail(409, 'Неверная ставка.');
        return json({ ...(await state(env, uid, now)), round: was, repeat: true });
      }
      return fail(409, 'Не хватает рофланов.');
    },

    'POST /casino/rocket': async ({ env, me, request }) => {
      if (burst('casino:' + me.id, 40, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      if (!isStake(b.amount) || !RID.test(String(b.rid || ''))) return fail(400, 'Неверная ставка.');
      const auto = b.auto ? Math.round(+b.auto * 100) / 100 : 0;
      if (auto && !(auto >= 1.01 && auto <= ROCKET_MAX)) return fail(400, 'Автозабор — от ×1.01 до ×100.');
      const uid = me.id, now = Date.now();
      if (!Number.isInteger(b.round)) return fail(409, 'Казино обновилось — обнови страницу.');
      await ensureShop(env);
      const row = await openRound(env, 'rocket', b.round, now);
      if (!row) return closedRound();
      // время строки — взлёт общей ракеты: по нему считается, где она сейчас
      const rec = { game: 'rocket', stake: b.amount, win: 0, x: outcome('rocket', parseSeed(row.seed)).x, live: 1, round: row.no, off: row.close_at, ...(auto ? { auto } : {}) };
      const done = await debit(env, uid, `cas:${uid}:${b.rid}`, -b.amount, rec, row.close_at, b.amount);
      if (!done.meta.changes) return refused(env, uid, 'rocket', row.no);
      return json({ ...(await state(env, uid, now)), rid: b.rid });
    },

    // летит ли ещё: страница спрашивает раз в полсекунды
    'POST /casino/rocket/check': async ({ env, me, request }) => {
      if (burst('rocket:' + me.id, 240, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const row = await rocket(env, me.id, b.rid);
      if (!row) return fail(404, 'Неверная ставка.');
      const rec = note(row);
      const due = rec.live ? rocketDue(rec, Date.now() - row.at) : null;
      if (rec.live && !due) return json({ flying: true });
      const round = rec.live ? await settle(env, row, due.out ? { out: due.out } : {}, due.win) : rec;
      const now = Date.now();
      return json({ ...(await state(env, me.id, now)), round: hideCrash(round, now) });
    },

    // забрать: платим множитель, который человек видел (at), но не больше нынешнего и только до взрыва
    'POST /casino/rocket/cash': async ({ env, me, request }) => {
      const b = (await readBody(request)) || {};
      const row = await rocket(env, me.id, b.rid);
      if (!row) return fail(404, 'Неверная ставка.');
      const rec = note(row), now = Date.now();
      let round = rec;
      if (rec.live) {
        const cur = rocketAt(now - row.at), due = rocketDue(rec, now - row.at);
        if (due) round = await settle(env, row, due.out ? { out: due.out } : {}, due.win);
        else {
          const m = Math.min(cur, Math.floor((+b.at || 0) * 100) / 100);
          if (!(m >= 1.01)) return fail(409, 'Ещё рано забирать.');
          round = await settle(env, row, { out: m }, rocketPay(rec.stake, m));
        }
      }
      return json({ ...(await state(env, me.id, now)), round: hideCrash(round, now) });
    },
  };
}
