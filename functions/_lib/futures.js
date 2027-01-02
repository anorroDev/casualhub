// Казуал Хаб: «Фьючерсы» на «Бирже» (/exchange/, /api/futures…). Игровые пары на рофланы: лонг или шорт с плечом.
// Цена идёт по секундам и считается здесь из случайного зерна дня (futures_seed), наружу — только прошедшие секунды,
// поэтому будущее не угадать. Это случайное блуждание без сноса: в среднем никто не зарабатывает, спред — в пользу биржи.
// День (UTC) кончился — позиция закрывается по последней цене дня, назавтра пара начинает заново.
import { ensureShop, fundsOf } from './shop.js';
import { ensureExchange } from './exchange.js';

// пары — валюты людей (futures_coins): у каждого одна своя, цена у всех стартует одинаково и идёт случайно
export const COIN = { base: 100, vol: 0.25 };
export const NAME_MAX = 20;
const SHOWN = 8; // сколько валют с ценой за один запрос
export const TFS = [1, 15, 60, 300, 900, 3600]; // секунд в свече
export const CANDLES = 90;
export const LEVERAGE = [1, 2, 5, 10, 25]; // кнопки; своё плечо — любое целое до MAX_LEV
export const MAX_LEV = 100; // выше спред перестал бы покрывать то, что биржа теряет на проскоке цены ликвидации
export const MAX_MARGIN = 200;
export const MAX_POS = 5;
export const SPREAD = 0.001; // вход хуже рыночной цены на 0,1 %
export const MAX_X = 50; // выплата не больше 50 вложенных
const DAY = 86400, SIZE = 1 << 17; // ближайшая степень двойки больше суток
const RID = /^[A-Za-z0-9-]{8,40}$/;

// случайное блуждание по секундам (построение Леви: середины отрезков), одно и то же для одного зерна.
// Шум каждого узла — из зерна и номера узла, поэтому считаются только нужные куски по 1024 секунды
const BLOCK = 1024;
const mix = (x) => { x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
export function walk(seed) {
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => parseInt(seed.slice(i * 8, i * 8 + 8), 16) | 0);
  const gauss = (node) => {
    const u = mix((mix(node ^ a) + b) | 0) / 4294967296, v = mix((mix(node ^ c) + d) | 0) / 4294967296;
    return Math.sqrt(-2 * Math.log(1 - u)) * Math.cos(2 * Math.PI * v);
  };
  const half = (w, step, offset) => {
    const mid = step / 2;
    for (let at = 0; at + step < w.length; at += step) w[at + mid] = (w[at] + w[at + step]) / 2 + gauss(offset + at + mid) * Math.sqrt(step) / 2;
  };
  // сначала редкая сетка: значение на границе каждого куска
  const top = new Float64Array(SIZE / BLOCK + 1);
  top[top.length - 1] = gauss(SIZE) * Math.sqrt(SIZE);
  for (let step = SIZE; step > BLOCK; step /= 2) {
    for (let at = 0; at < SIZE; at += step) top[(at + step / 2) / BLOCK] = (top[at / BLOCK] + top[(at + step) / BLOCK]) / 2 + gauss(at + step / 2) * Math.sqrt(step) / 2;
  }
  const blocks = [];
  return (s) => {
    const n = Math.min(SIZE / BLOCK - 1, Math.floor(s / BLOCK));
    let w = blocks[n];
    if (!w) {
      w = blocks[n] = new Float64Array(BLOCK + 1);
      w[0] = top[n]; w[BLOCK] = top[n + 1];
      for (let step = BLOCK; step > 1; step /= 2) half(w, step, n * BLOCK);
    }
    return w[s - n * BLOCK];
  };
}
// цена пары на s-й секунде дня
export const priceOf = (pair, w, s) => {
  const k = pair.vol / Math.sqrt(DAY);
  return Math.round(pair.base * Math.exp(k * w(s) - (k * k * s) / 2) * 100) / 100;
};
// свечи по tf секунд до upto включительно, не больше CANDLES: [секунда начала, открытие, максимум, минимум, закрытие]
export function candles(pair, w, tf, upto) {
  const out = [];
  for (let from = Math.max(0, Math.floor(upto / tf) - CANDLES + 1) * tf; from <= upto; from += tf) {
    const open = priceOf(pair, w, from);
    let hi = open, lo = open, close = open;
    // свеча кончается там, где начинается следующая: у секундной тоже есть тело
    for (let s = from + 1; s <= Math.min(upto, from + tf); s++) { close = priceOf(pair, w, s); if (close > hi) hi = close; if (close < lo) lo = close; }
    out.push([from, open, hi, lo, close]);
  }
  return out;
}
// цена, на которой залог сгорает целиком
export const liqOf = (p) => p.entry * (1 - p.side / p.lev);
// сколько вернётся по позиции на секунде upto: задела цену ликвидации хоть раз — ноль
export function valueOf(pair, w, p, upto, from = p.sec) {
  const liq = liqOf(p);
  for (let s = from + 1; s <= upto; s++) {
    const v = priceOf(pair, w, s);
    if (p.side > 0 ? v <= liq : v >= liq) return { pay: 0, liquidated: true, price: v };
  }
  const price = priceOf(pair, w, upto);
  const pay = Math.floor(p.margin * (1 + p.side * p.lev * (price - p.entry) / p.entry) + 1e-9);
  return { pay: Math.max(0, Math.min(p.margin * MAX_X, pay)), liquidated: false, price };
}

const ready = new WeakSet(), seeds = new WeakMap(), walks = new Map(), checked = new WeakMap();
async function ensure(env) {
  await ensureShop(env);
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS futures_seed (day TEXT PRIMARY KEY, seed TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS futures_pos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, sym TEXT NOT NULL, day TEXT NOT NULL, side INTEGER NOT NULL, margin INTEGER NOT NULL, lev INTEGER NOT NULL, entry REAL NOT NULL, sec INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS futures_pos_user ON futures_pos(user_id)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS futures_coins (user_id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, at INTEGER NOT NULL)'),
    // когда человек выпускал валюту в последний раз: переживает удаление — новую не чаще раза в неделю
    env.DB.prepare('CREATE TABLE IF NOT EXISTS futures_issued (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)'),
  ]);
  ready.add(env.DB);
}
const ISSUE_GAP = 7 * DAY * 1000;
const clock = (now) => ({ day: new Date(now).toISOString().slice(0, 10), sec: Math.floor(now / 1000) % DAY });
async function walkOf(env, day, sym) {
  let days = seeds.get(env.DB);
  if (!days) seeds.set(env.DB, (days = new Map()));
  if (!days.has(day)) {
    const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare('INSERT OR IGNORE INTO futures_seed (day, seed) VALUES (?, ?)').bind(day, fresh).run();
    days.set(day, (await env.DB.prepare('SELECT seed FROM futures_seed WHERE day = ?').bind(day).first()).seed);
  }
  // своё зерно у каждой пары: часть общего зерна смешивается с именем пары
  let h = 2166136261;
  for (const ch of sym + days.get(day)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const mixed = [0, 1, 2, 3].map((i) => ((parseInt(days.get(day).slice(i * 8, i * 8 + 8), 16) ^ Math.imul(h, 2 * i + 1)) >>> 0).toString(16).padStart(8, '0')).join('');
  if (!walks.has(mixed)) {
    if (walks.size >= 200) walks.delete(walks.keys().next().value);
    walks.set(mixed, walk(mixed));
  }
  return walks.get(mixed);
}

// акций на Бирже больше нет: потраченное на них и не отбитое возвращается один раз (вместе с вложенным в нераспроданные)
async function refundStocks(env, uid, now) {
  await ensureExchange(env);
  // сумма считается в самой записи: дивиденд или принудительное закрытие между чтением и записью не заплатят дважды
  const back = `MAX((SELECT -COALESCE(SUM(delta), 0) FROM shop_log WHERE user_id = ?2 AND item = 'exchange'),
    (SELECT COALESCE(SUM(cost), 0) FROM exchange_pos WHERE user_id = ?2), 0)`;
  const id = `exback:${uid}`;
  const [paid] = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at)
      SELECT ?1, ?2, 'exchange-back', ${back}, 'trade', NULL, NULL, ?3 WHERE ${back} > 0`).bind(id, uid, now),
    env.DB.prepare('DELETE FROM exchange_pos WHERE user_id = ?').bind(uid),
  ]);
  return paid.meta.changes ? (await env.DB.prepare('SELECT delta FROM shop_log WHERE id = ?').bind(id).first()).delta : 0;
}

export function makeFuturesRoutes(h) {
  const { json, fail, readBody, burst, clean } = h;
  // цена считается по sym, поэтому у каждого выпуска он свой: новая валюта не повторяет цену удалённой.
  // У выпущенных до этого правила записи в futures_issued нет — их sym и цена прежние
  const symOf = (uid, issued) => 'c:' + uid + (issued ? ':' + Number(issued).toString(36) : '');
  // через сколько дней можно выпустить снова (0 — можно сейчас)
  const waitDays = async (env, uid, now) => {
    const last = await env.DB.prepare('SELECT at FROM futures_issued WHERE user_id = ?').bind(uid).first();
    return Math.max(0, Math.ceil(((last ? last.at + ISSUE_GAP : 0) - now) / (DAY * 1000)));
  };
  const coins = async (env) => {
    const { results } = await env.DB.prepare('SELECT c.user_id, c.name, u.uname, i.at AS issued FROM futures_coins c LEFT JOIN users u ON u.id = c.user_id LEFT JOIN futures_issued i ON i.user_id = c.user_id AND i.at = c.at ORDER BY c.at DESC LIMIT 300').all();
    return (results || []).map((r) => ({ ...COIN, sym: symOf(r.user_id, r.issued), name: r.name, by: r.uname, owner: r.user_id }));
  };

  // закрыть позицию за pay: запись в журнал и удаление — одной пачкой, дважды не заплатит
  const settle = (env, uid, p, pay, now) => env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, 'futures', ?3, 'trade', NULL, NULL, ?4
      WHERE EXISTS (SELECT 1 FROM futures_pos WHERE id = ?5 AND user_id = ?2)`).bind(`futx:${p.id}`, uid, pay, now, p.id),
    env.DB.prepare('DELETE FROM futures_pos WHERE id = ? AND user_id = ?').bind(p.id, uid),
  ]);

  async function state(env, uid, sym, tf, now = Date.now()) {
    await ensure(env);
    const { day, sec } = clock(now);
    const step = TFS.includes(tf) ? tf : 60;
    const all = await coins(env), pairOf = (x) => all.find((c) => c.sym === x);
    const { results } = await env.DB.prepare('SELECT id, sym, day, side, margin, lev, entry, sec FROM futures_pos WHERE user_id = ? ORDER BY day, sec, id').bind(uid).all();
    const positions = [], closed = [];
    for (const p of results || []) {
      const its = pairOf(p.sym) || { ...COIN, sym: p.sym, name: '' }, over = p.day !== day;
      // валюты может не быть в списке (удалили вместе с аккаунтом): цена всё равно считается по sym, залог просто так не возвращается
      let seen = checked.get(env.DB);
      if (!seen) checked.set(env.DB, (seen = new Map()));
      const upto = over ? DAY - 1 : sec;
      const v = valueOf(its, await walkOf(env, p.day, p.sym), p, upto, seen.get(p.id));
      if (!v.liquidated) seen.set(p.id, upto);
      if (v.liquidated || over) { await settle(env, uid, p, v.pay, now); closed.push({ name: its.name, pay: v.pay, margin: p.margin, liquidated: v.liquidated }); continue; }
      positions.push({ id: p.id, sym: p.sym, name: its.name, side: p.side, margin: p.margin, lev: p.lev, entry: p.entry, liq: liqOf(p), price: v.price, pay: v.pay });
    }
    const mine = all.find((c) => c.owner === uid), pair = pairOf(sym) || mine || all[0] || null;
    // с ценой за раз — открытая, своя, те, где есть позиции, и самые новые; остальные — только названия
    const priced = new Set([pair, mine, ...positions.map((p) => pairOf(p.sym)), ...all].filter(Boolean).slice(0, SHOWN + positions.length + 2));
    const pairs = [];
    for (const x of all) {
      const item = { sym: x.sym, name: x.name, by: x.by };
      if (priced.has(x)) {
        item.price = priceOf(x, await walkOf(env, day, x.sym), sec);
        item.change = Math.round((item.price / x.base - 1) * 10000) / 100;
      }
      pairs.push(item);
    }
    const series = pair ? candles(pair, await walkOf(env, day, pair.sym), step, sec) : [];
    return { day, sec, sym: pair ? pair.sym : '', tf: step, candles: series, pairs, mine: mine ? mine.sym : '', wait: mine ? 0 : await waitDays(env, uid, now), positions, closed, balance: (await fundsOf(env, uid)).balance, max: MAX_MARGIN, leverage: LEVERAGE, maxLev: MAX_LEV };
  }

  return {
    'GET /futures': async ({ env, me, request }) => {
      if (burst('futures:' + me.id, 150, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const q = new URL(request.url).searchParams;
      await ensure(env);
      // возврат за прежние акции — при заходе на страницу, а не на каждый опрос раз в секунду: это записи в базу
      const refund = q.get('poll') ? 0 : await refundStocks(env, me.id, Date.now());
      return json({ ...(await state(env, me.id, q.get('sym'), +q.get('tf'))), refund });
    },

    // своя валюта: одна на человека, название не повторяется
    'POST /futures/coin': async ({ env, me, request }) => {
      if (burst('futures-act:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const name = clean(b.name).trim();
      if (name.length < 2 || name.length > NAME_MAX) return fail(400, 'Название — от 2 до 20 знаков.');
      await ensure(env);
      // срок проверяется в самой записи, отметка выпуска — той же пачкой
      const now = Date.now();
      const [done] = await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO futures_coins (user_id, name, key, at) SELECT ?1, ?2, ?3, ?4
          WHERE NOT EXISTS (SELECT 1 FROM futures_issued WHERE user_id = ?1 AND at > ?5)`).bind(me.id, name, name.toLowerCase(), now, now - ISSUE_GAP),
        env.DB.prepare(`INSERT OR REPLACE INTO futures_issued (user_id, at) SELECT user_id, at FROM futures_coins WHERE user_id = ?1 AND at = ?2`).bind(me.id, now),
      ]);
      if (!done.meta.changes) {
        const own = await env.DB.prepare('SELECT 1 FROM futures_coins WHERE user_id = ?').bind(me.id).first();
        if (own) return fail(409, 'Своя валюта у тебя уже есть.');
        const days = await waitDays(env, me.id, now);
        return fail(409, days ? `Новую валюту можно выпустить через ${days} дн.` : 'Такое название уже занято.');
      }
      return json(await state(env, me.id, '', +b.tf));
    },

    // переименовать свою: цена считается по хозяину, а не по названию, поэтому график и позиции остаются
    'POST /futures/coin/rename': async ({ env, me, request }) => {
      if (burst('futures-act:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const name = clean(b.name).trim();
      if (name.length < 2 || name.length > NAME_MAX) return fail(400, 'Название — от 2 до 20 знаков.');
      await ensure(env);
      const done = await env.DB.prepare('UPDATE OR IGNORE futures_coins SET name = ?1, key = ?2 WHERE user_id = ?3').bind(name, name.toLowerCase(), me.id).run();
      if (!done.meta.changes) return fail(409, 'Такое название уже занято.');
      return json(await state(env, me.id, b.sym, +b.tf));
    },

    // удалить свою: все позиции на неё (и чужие) закрываются по нынешней цене, а не возвратом залога —
    // иначе проигрышную ставку на свою валюту можно было бы отменить удалением
    'POST /futures/coin/delete': async ({ env, me, request }) => {
      if (burst('futures-act:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      await ensure(env);
      const now = Date.now(), { day, sec } = clock(now);
      const its = (await coins(env)).find((c) => c.owner === me.id) || { ...COIN, sym: 'c:' + me.id }, sym = its.sym;
      const { results } = await env.DB.prepare('SELECT id, user_id, sym, day, side, margin, lev, entry, sec FROM futures_pos WHERE sym = ?').bind(sym).all();
      for (const p of results) await settle(env, p.user_id, p, valueOf(its, await walkOf(env, p.day, p.sym), p, p.day === day ? sec : DAY - 1).pay, now);
      // у выпущенной до правила о неделе отметки ещё нет — ставим по времени выпуска
      await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO futures_issued (user_id, at) SELECT user_id, at FROM futures_coins WHERE user_id = ?').bind(me.id),
        env.DB.prepare('DELETE FROM futures_coins WHERE user_id = ?').bind(me.id),
      ]);
      return json(await state(env, me.id, b.sym, +b.tf));
    },

    'POST /futures/open': async ({ env, me, request }) => {
      if (burst('futures-act:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      await ensure(env);
      const all = await coins(env), pairOf = (x) => all.find((c) => c.sym === x);
      const pair = pairOf(b.sym), margin = b.margin, lev = b.lev, side = b.side;
      if (!pair || !Number.isInteger(margin) || margin < 1 || margin > MAX_MARGIN || !Number.isInteger(lev) || lev < 1 || lev > MAX_LEV || (side !== 1 && side !== -1) || !RID.test(String(b.rid || ''))) return fail(400, 'Неверная ставка.');
      const uid = me.id, now = Date.now(), { day, sec } = clock(now), id = `${uid}:${b.rid}`;
      const entry = priceOf(pair, await walkOf(env, day, pair.sym), sec) * (1 + side * SPREAD);
      const { earned } = await fundsOf(env, uid);
      // баланс и число позиций проверяются в самой записи; позиция — только если списала эта пачка
      const res = await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, 'futures', -?3, 'trade', NULL, NULL, ?4
          WHERE ?5 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?3 AND (SELECT COUNT(*) FROM futures_pos WHERE user_id = ?2) < ?6`).bind(`futo:${id}`, uid, margin, now, earned, MAX_POS),
        env.DB.prepare('INSERT OR IGNORE INTO futures_pos (id, user_id, sym, day, side, margin, lev, entry, sec) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1').bind(id, uid, pair.sym, day, side, margin, lev, entry, sec),
      ]);
      if (!res[0].meta.changes && !(await env.DB.prepare('SELECT 1 FROM shop_log WHERE id = ?').bind(`futo:${id}`).first())) {
        const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM futures_pos WHERE user_id = ?').bind(uid).first();
        return fail(409, n.n >= MAX_POS ? 'Не больше пяти позиций сразу.' : 'Не хватает рофланов.');
      }
      return json(await state(env, uid, pair.sym, +b.tf));
    },

    'POST /futures/close': async ({ env, me, request }) => {
      if (burst('futures-act:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      await ensure(env);
      const uid = me.id, now = Date.now(), { day, sec } = clock(now);
      const p = await env.DB.prepare('SELECT id, sym, day, side, margin, lev, entry, sec FROM futures_pos WHERE id = ? AND user_id = ?').bind(String(b.id || ''), uid).first();
      if (!p) return fail(404, 'Этой позиции уже нет.');
      const its = (await coins(env)).find((c) => c.sym === p.sym) || { ...COIN, sym: p.sym };
      const v = valueOf(its, await walkOf(env, p.day, p.sym), p, p.day === day ? sec : DAY - 1);
      await settle(env, uid, p, v.pay, now);
      return json({ ...(await state(env, uid, b.sym, +b.tf)), closed: [{ name: its.name, pay: v.pay, margin: p.margin, liquidated: v.liquidated }] });
    },
  };
}
