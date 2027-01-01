// Казуал Хаб: «Казино» на рофланы (страница /casino/, /api/casino…). Рофланы за деньги не покупаются.
// Шансы как в настоящем казино: европейская рулетка (один ноль, казино оставляет себе 2,7 %), «Ракетка» и слот «Гром Васяна» (thunder.js).
// Выпавшее решает сервер. Раунд — одна строка shop_log (reason 'casino', delta = выигрыш − ставка), по rid не задвоится.
import { ensureShop, shopState } from './shop.js';
import * as thunder from './thunder.js';
import * as wheel from './wheel.js';

export const MAX_BET = 100; // стол: не больше за один раунд, всеми фишками вместе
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
  const cur = rocketAt(ms);
  if (rec.auto && rec.auto <= rec.x && cur >= rec.auto) return { out: rec.auto, win: rocketPay(rec.stake, rec.auto) };
  return cur >= rec.x ? { win: 0 } : null;
};
export const crashFrom = (u) => Math.min(ROCKET_MAX, Math.max(1, Math.floor(97 / (1 - u)) / 100));

const isStake = (a) => Number.isInteger(a) && a >= 1 && a <= MAX_BET;

// ставки из запроса → { stake, play() → { win, show, script? } } или null. script — что проиграть на странице, в журнал не идёт
export function readRound(b) {
  if (b.game === 'thunder') {
    const bet = b.amount, mode = b.mode || 'spin';
    if (!thunder.BETS.includes(bet) || !['spin', 'ante', 'buy', 'super'].includes(mode) || (mode === 'ante' && !thunder.anteOk(bet))) return null;
    return {
      stake: thunder.stakeOf(bet, mode),
      play: () => {
        const { tenths, ...script } = thunder.play(rand, mode);
        const win = thunder.coinsOf(tenths, bet, rand);
        return { win, show: { bet, mode, bonus: script.bonus }, script };
      },
    };
  }
  if (b.game === 'wheel') {
    const list = Array.isArray(b.bets) ? b.bets : [], pick = b.pick === undefined ? 0 : b.pick;
    if (!list.length || list.length > wheel.KEYS.length || !Number.isInteger(pick) || pick < 0 || pick >= wheel.TILES) return null;
    if (list.some((x) => !x || !wheel.KEYS.includes(x.t) || !isStake(x.amount))) return null;
    const bets = list.map((x) => ({ t: x.t, amount: x.amount }));
    const stake = bets.reduce((s, x) => s + x.amount, 0);
    if (stake > MAX_BET) return null;
    return {
      stake,
      play: () => {
        const { win, ...script } = wheel.play(rand, bets, pick);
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
  return { stake, play: () => { const n = rand(37); return { win: bets.reduce((s, x) => s + (BETS[x.t][2](n, x.v) ? x.amount * BETS[x.t][0] : 0), 0), show: { n } }; } };
}

export function makeCasinoRoutes(h) {
  const { json, fail, readBody, burst } = h;
  const note = (row) => { try { return JSON.parse(row.note) || {}; } catch (e) { return {}; } };
  // с автозабором закрытая вкладка не теряет ставку: долетевшие раунды рассчитываем при следующем заходе
  const settleAuto = async (env, uid, now) => {
    await ensureShop(env);
    const { results } = await env.DB.prepare(`SELECT id, note, at FROM shop_log WHERE user_id = ? AND reason = 'casino' AND note LIKE '%"live":1%' AND note LIKE '%"auto":%'`).bind(uid).all();
    for (const row of results || []) {
      const due = rocketDue(note(row), now - row.at);
      if (!due) continue;
      await settle(env, row, due.out ? { out: due.out } : {}, due.win);
      // расчёт идёт в казну того года, когда сделан: иначе выигрыш после раздачи не списался бы ни из какого
      await env.DB.prepare('UPDATE shop_log SET at = ? WHERE id = ?').bind(now, row.id).run();
    }
  };
  const state = async (env, uid, now) => {
    await settleAuto(env, uid, now);
    const s = await shopState(env, uid, now);
    const { results } = await env.DB.prepare("SELECT note FROM shop_log WHERE user_id = ? AND reason = 'casino' ORDER BY at DESC LIMIT ?").bind(uid, HISTORY).all();
    // пока ракета летит, где она взорвётся, наружу не уходит
    const history = (results || []).map(note).filter((r) => !r.live);
    return { balance: s.balance, max: MAX_BET, history };
  };
  // раунд ракеты: строка с ставкой уже списана; расчёт меняет её один раз (по прежней записи)
  const rocket = async (env, uid, rid) => (RID.test(String(rid || '')) ? env.DB.prepare("SELECT id, note, at FROM shop_log WHERE id = ? AND user_id = ? AND reason = 'casino'").bind(`cas:${uid}:${rid}`, uid).first() : null);
  const settle = async (env, row, rec, win) => {
    const { live, ...rest } = note(row);
    const next = { ...rest, win, ...rec };
    const done = await env.DB.prepare('UPDATE shop_log SET delta = ?1, note = ?2 WHERE id = ?3 AND note = ?4').bind(win - next.stake, JSON.stringify(next), row.id, row.note).run();
    if (done.meta.changes) return next;
    return note(await env.DB.prepare('SELECT note FROM shop_log WHERE id = ?').bind(row.id).first());
  };
  const debit = async (env, uid, id, delta, rec, now, stake) => {
    await ensureShop(env);
    const earned = (await shopState(env, uid, now)).earned.total;
    // баланс проверяется в самой записи: две вкладки не поставят одни и те же рофланы
    return env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at)
      SELECT ?1, ?2, NULL, ?3, 'casino', ?4, NULL, ?5 WHERE ?6 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?7`)
      .bind(id, uid, delta, JSON.stringify(rec), now, earned, stake).run();
  };
  return {
    'GET /casino': async ({ env, me }) => json(await state(env, me.id, Date.now())),

    'POST /casino/play': async ({ env, me, request }) => {
      const b = (await readBody(request)) || {};
      // у «Грома» свой счётчик: автоспин в турбо идёт чаще обычных ставок
      if (b.game === 'thunder' ? burst('thunder:' + me.id, 90, 60e3) : burst('casino:' + me.id, 40, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const round = RID.test(String(b.rid || '')) ? readRound(b) : null;
      if (!round) return fail(400, 'Неверная ставка.');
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
      const rec = { game: 'rocket', stake: b.amount, win: 0, x: crashFrom(rand(1e9) / 1e9), live: 1, ...(auto ? { auto } : {}) };
      const done = await debit(env, uid, `cas:${uid}:${b.rid}`, -b.amount, rec, now, b.amount);
      if (!done.meta.changes) return fail(409, 'Не хватает рофланов.');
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
      return json({ ...(await state(env, me.id, Date.now())), round });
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
      return json({ ...(await state(env, me.id, now)), round });
    },
  };
}
