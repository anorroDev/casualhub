// «Биржа мнений» (/exchange/): тайтл, который открыто оценили трое и больше, — акция. Цена = средний балл ×10 в рофланах,
// пересчитывается раз в день по Киеву (снимок, по куску полок за заход), за день сдвигается не больше чем на 20%.
// Голосуют только аккаунты старше недели с подтверждённой почтой и ещё несколькими своими оценками; прибыль с позиции ограничена.
// Против накруток и утечек: в цену идут только не «только я» и не запечатанные оценки людей с подтверждённой почтой;
// оценки «только друзьям» входят в цену, только когда их три и больше, — чужой балл из неё не вычислить;
// своим тайтлом торговать нельзя (оценил купленный — позиция закрывается по меньшей из цен, входа и нынешней); продать можно не в день покупки;
// дневной лимит сделок и потолок позиций. Списания — shop_log одной пачкой со сделкой, повтор rid ничего не делает.
import { isScored, nameKey, dayKey } from './levels.js';
import { readShelf } from './shelf.js';
import { ensureSeals, titleOf, SEAL_MS } from './seals.js';
import { ensureShop, shopState } from './shop.js';

export const MIN_RATERS = 3, MIN_FRIENDS = 3, DAY_TRADES = 10, MAX_PER = 10, MAX_TOTAL = 30;
export const RATER_AGE = 7 * 864e5, MIN_OTHER = 3, GAIN_PER_SHARE = 10; // прибыль: не больше половины вложенного и 10 ₽ на акцию
const KEEP_DAYS = 60, MARKET = 100;
const SLICE_ROWS = 200, SLICE_BYTES = 1.5e6, LOCK_MS = 30e3; // кусок снимка за один запрос: лимиты CPU и запросов Cloudflare
const RID = /^[a-z0-9]{6,32}$/i;

const scored = (r) => !!r && !r.example && !r.albumOf && isScored(r) && !!nameKey(r.name);
const catOf = (r) => String(r.catLabel || r.catName || r.cat || '').slice(0, 80);

const kyivDay = (now) => dayKey(now, 'Europe/Kyiv');
const ready = new WeakSet();
export async function ensureExchange(env) {
  if (ready.has(env.DB)) return;
  await ensureShop(env);
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_prices (k TEXT NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL, cat TEXT NOT NULL, price INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, day))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_days (day TEXT PRIMARY KEY, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_pos (user_id TEXT NOT NULL, k TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL, cost INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (user_id, k))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_trades (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, k TEXT NOT NULL, side TEXT NOT NULL, qty INTEGER NOT NULL, price INTEGER NOT NULL, day TEXT NOT NULL, nonce TEXT NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS exchange_trades_user ON exchange_trades(user_id, day)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_scan (id INTEGER PRIMARY KEY, after TEXT NOT NULL, until INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS exchange_votes (k TEXT NOT NULL, user_id TEXT NOT NULL, total REAL NOT NULL, pub INTEGER NOT NULL, counted INTEGER NOT NULL, name TEXT NOT NULL, cat TEXT NOT NULL, PRIMARY KEY (k, user_id))'),
    env.DB.prepare('INSERT OR IGNORE INTO exchange_scan (id, after, until) VALUES (1, \'\', 0)'),
  ]);
  ready.add(env.DB);
}

// закрыть позицию: возвращается меньшее из вложенного и нынешней стоимости (ни прибыли, ни ухода от убытка). Пачка — транзакция: второй раз строки уже нет
async function close(env, uid, k, now) {
  const id = `xclose:${uid}:${crypto.randomUUID()}`;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, user_id, 'exchange', MIN(cost, qty * COALESCE((SELECT x.price FROM exchange_prices x WHERE x.k = ?3 ORDER BY x.day DESC LIMIT 1), cost)), 'trade', NULL, NULL, ?4 FROM exchange_pos WHERE user_id = ?2 AND k = ?3").bind(id, uid, k, now),
    env.DB.prepare('DELETE FROM exchange_pos WHERE user_id = ? AND k = ?').bind(uid, k),
  ]);
}

// после PUT /shelf: оценил купленный тайтл — позиция закрывается
export async function exchangeCloseRated(env, uid, ratings, now = Date.now()) {
  await ensureExchange(env);
  const held = (await env.DB.prepare('SELECT k FROM exchange_pos WHERE user_id = ?').bind(uid).all()).results || [];
  if (!held.length) return;
  const mine = new Set(ratings.filter(scored).map(titleOf));
  for (const p of held) if (mine.has(p.k)) await close(env, uid, p.k, now);
}

// оценки одной полки → строки [k, user_id, total, pub, counted, name, cat]
function votesOf(row, sealed, holder, now) {
  let ratings = [];
  try { ratings = readShelf(row).ratings; } catch (e) { return []; }
  const mine = new Map(), all = new Set();
  for (const r of ratings.filter(scored)) {
    const k = titleOf(r);
    all.add(k);
    const hidden = r.vis === 'private' || sealed.has(row.user_id + '\n' + r.id);
    if (!hidden && +r.total >= 0 && +r.total <= 10) mine.set(k, r); // один голос на человека
  }
  const trusted = row.email_ok && !row.banned && +row.created_at <= now - RATER_AGE && all.size > MIN_OTHER;
  const out = [];
  // держателю позиции нужны все его тайтлы: оценил купленное — позиция закроется
  for (const k of holder ? all : trusted ? mine.keys() : []) {
    const r = mine.get(k);
    out.push([k, row.user_id, r ? +r.total : 0, r && r.vis === 'public' ? 1 : 0, r && trusted ? 1 : 0, r ? String(r.name).trim().slice(0, 120) : '', r ? catOf(r) : '']);
  }
  return out;
}

// итог снимка: цены, закрытие позиций и уборка — одной транзакцией
function publish(env, day, now) {
  const gone = 'NOT EXISTS (SELECT 1 FROM exchange_prices x WHERE x.k = exchange_pos.k AND x.day = ?1) OR EXISTS (SELECT 1 FROM exchange_votes v WHERE v.k = exchange_pos.k AND v.user_id = exchange_pos.user_id)';
  const old = kyivDay(now - KEEP_DAYS * 864e5);
  return [
    env.DB.prepare(`INSERT OR IGNORE INTO exchange_prices (k, day, name, cat, price, n)
      SELECT k, ?1,
        (SELECT name FROM exchange_votes v WHERE v.k = q.k AND v.pub = 1 AND v.counted = 1 ORDER BY v.user_id DESC LIMIT 1),
        (SELECT cat FROM exchange_votes v WHERE v.k = q.k AND v.pub = 1 AND v.counted = 1 ORDER BY v.user_id DESC LIMIT 1),
        CASE WHEN prev IS NULL THEN raw ELSE MAX(1, MIN(prev - 1, (prev * 4 + 4) / 5), MIN(raw, MAX(prev + 1, prev * 6 / 5))) END, n
      FROM (SELECT k, n, MAX(1, CAST(ROUND(s * 10.0 / n) AS INTEGER)) AS raw,
          (SELECT price FROM exchange_prices p WHERE p.k = t.k AND p.day < ?1 ORDER BY p.day DESC LIMIT 1) AS prev
        FROM (SELECT k,
            SUM(CASE WHEN pub = 1 THEN total ELSE 0 END) + CASE WHEN SUM(1 - pub) >= ?3 THEN SUM(CASE WHEN pub = 0 THEN total ELSE 0 END) ELSE 0 END AS s,
            SUM(pub) + CASE WHEN SUM(1 - pub) >= ?3 THEN SUM(1 - pub) ELSE 0 END AS n
          FROM exchange_votes WHERE counted = 1 GROUP BY k HAVING SUM(pub) >= ?2) t) q`).bind(day, MIN_RATERS, MIN_FRIENDS),
    env.DB.prepare(`INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT 'xclose:' || user_id || ':' || ?2 || ':' || k, user_id, 'exchange',
      MIN(cost, qty * COALESCE((SELECT x.price FROM exchange_prices x WHERE x.k = exchange_pos.k ORDER BY x.day DESC LIMIT 1), cost)), 'trade', NULL, NULL, ?3
      FROM exchange_pos WHERE ${gone}`).bind(day, crypto.randomUUID(), now),
    env.DB.prepare(`DELETE FROM exchange_pos WHERE ${gone}`).bind(day),
    env.DB.prepare('INSERT OR IGNORE INTO exchange_days (day, at) VALUES (?, ?)').bind(day, now),
    env.DB.prepare('DELETE FROM exchange_prices WHERE day < ?').bind(old),
    env.DB.prepare('DELETE FROM exchange_days WHERE day < ?').bind(old),
    env.DB.prepare('DELETE FROM exchange_votes'),
  ];
}

// один кусок снимка: курсор в exchange_scan, замок — чтобы два захода не считали одно и то же. Начатый вчера обход досчитывается
async function scanStep(env, day, now) {
  const lock = await env.DB.prepare('UPDATE exchange_scan SET until = ? WHERE id = 1 AND until <= ? RETURNING after').bind(now + LOCK_MS, now).first();
  if (!lock) return;
  const after = lock.after;
  const sizes = (await env.DB.prepare(`SELECT user_id, length(data) AS size FROM shelves WHERE user_id > ? ORDER BY user_id LIMIT ${SLICE_ROWS}`).bind(after).all()).results || [];
  let take = 0;
  for (let bytes = 0; take < sizes.length; take++) {
    bytes += sizes[take].size;
    if (take && bytes > SLICE_BYTES) break;
  }
  const done = take === sizes.length && sizes.length < SLICE_ROWS;
  const last = take ? sizes[take - 1].user_id : after;
  let votes = [];
  if (take) {
    await ensureSeals(env);
    const sealed = new Set(((await env.DB.prepare('SELECT owner_id, rid FROM seals WHERE at > ? AND owner_id > ? AND owner_id <= ?').bind(now - SEAL_MS, after, last).all()).results || []).map((x) => x.owner_id + '\n' + x.rid));
    const holders = new Set(((await env.DB.prepare('SELECT DISTINCT user_id FROM exchange_pos WHERE user_id > ? AND user_id <= ?').bind(after, last).all()).results || []).map((x) => x.user_id));
    const { results } = await env.DB.prepare('SELECT s.user_id, s.data, u.email_ok, u.banned, u.created_at FROM shelves s JOIN users u ON u.id = s.user_id WHERE s.user_id > ? AND s.user_id <= ?').bind(after, last).all();
    votes = (results || []).flatMap((row) => votesOf(row, sealed, holders.has(row.user_id), now));
  }
  const writes = [];
  for (let i = 0; i < votes.length; i += 1000) {
    writes.push(env.DB.prepare(`INSERT OR REPLACE INTO exchange_votes (k, user_id, total, pub, counted, name, cat)
      SELECT ${[0, 1, 2, 3, 4, 5, 6].map((j) => `json_extract(value, '$[${j}]')`).join(', ')} FROM json_each(?)`).bind(JSON.stringify(votes.slice(i, i + 1000))));
  }
  if (done) writes.push(...publish(env, day, now));
  writes.push(env.DB.prepare('UPDATE exchange_scan SET after = ?, until = 0 WHERE id = 1').bind(done ? '' : last));
  await env.DB.batch(writes);
}

// снимок дня копится заходами; пока не готов, действуют цены прошлого. Возвращает { day: сегодня, at: день цен }
export async function exchangeSnapshot(env, now = Date.now()) {
  await ensureExchange(env);
  const day = kyivDay(now);
  const has = () => env.DB.prepare('SELECT 1 FROM exchange_days WHERE day = ?').bind(day).first();
  if (await has()) return { day, at: day };
  await scanStep(env, day, now);
  if (await has()) return { day, at: day };
  const prev = await env.DB.prepare('SELECT MAX(day) AS d FROM exchange_days').first();
  return { day, at: (prev && prev.d) || day };
}

const myTitles = async (env, uid) => new Set(readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(uid).first()).ratings.filter(scored).map(titleOf));

export function makeExchangeRoutes({ json, fail, readBody, burst }) {
  async function state(env, uid, now) {
    const { day, at } = await exchangeSnapshot(env, now);
    const mine = await myTitles(env, uid);
    const shop = await shopState(env, uid, now);
    const [top, pos, done] = await env.DB.batch([
      env.DB.prepare('SELECT k, name, cat, price, n FROM exchange_prices WHERE day = ? ORDER BY n DESC, price DESC, k LIMIT ?').bind(at, MARKET),
      env.DB.prepare('SELECT p.k, p.name, p.qty, p.cost, p.day, x.price FROM exchange_pos p LEFT JOIN exchange_prices x ON x.k = p.k AND x.day = ?2 WHERE p.user_id = ?1').bind(uid, at),
      env.DB.prepare('SELECT COUNT(*) AS n FROM exchange_trades WHERE user_id = ? AND day = ?').bind(uid, day),
    ]);
    const keys = [...new Set([...top.results, ...pos.results].map((x) => x.k))], hist = new Map();
    for (let i = 0; i < keys.length; i += 80) {
      const part = keys.slice(i, i + 80);
      const { results } = await env.DB.prepare(`SELECT k, price FROM exchange_prices WHERE k IN (${part.map(() => '?').join(',')}) AND day >= ? ORDER BY day`).bind(...part, kyivDay(now - 30 * 864e5)).all();
      for (const x of results) { if (!hist.has(x.k)) hist.set(x.k, []); hist.get(x.k).push(x.price); }
    }
    return {
      day, balance: Math.max(0, shop.balance), tradesLeft: Math.max(0, DAY_TRADES - done.results[0].n),
      limits: { day: DAY_TRADES, per: MAX_PER, total: MAX_TOTAL },
      market: top.results.map((x) => ({ ...x, hist: hist.get(x.k) || [], rated: mine.has(x.k) })),
      portfolio: pos.results.map((p) => ({ k: p.k, name: p.name, qty: p.qty, cost: p.cost, price: p.price, today: p.day === day, hist: hist.get(p.k) || [] })),
    };
  }

  return {
    'GET /exchange': async ({ env, me }) => {
      if (burst('exchange:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      return json(await state(env, me.id, Date.now()));
    },

    'POST /exchange/trade': async ({ env, me, request }) => {
      if (burst('trade:' + me.id, 30, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const { k, side, qty, rid, price: seen } = b;
      if (typeof k !== 'string' || k.length > 300 || (side !== 'buy' && side !== 'sell') || !Number.isInteger(qty) || qty < 1 || qty > MAX_PER || !RID.test(String(rid || ''))) return fail(400, 'Неверная сделка.');
      const now = Date.now(), { day, at } = await exchangeSnapshot(env, now), uid = me.id;
      const t = await env.DB.prepare('SELECT name, price FROM exchange_prices WHERE k = ? AND day = ?').bind(k, at).first();
      if (!t) return fail(404, 'Этот тайтл сейчас не торгуется.');
      if (seen !== t.price) return fail(409, 'Цена изменилась, обнови страницу.');
      if ((await myTitles(env, uid)).has(k)) return fail(403, 'Своими оценками торговать нельзя.');
      const id = `xch:${uid}:${rid}`, nonce = crypto.randomUUID(), sum = t.price * qty;
      const mark = 'EXISTS (SELECT 1 FROM exchange_trades WHERE id = ?1 AND nonce = ?2)';
      const log = (delta) => env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?3, 'exchange', ?4, 'trade', NULL, NULL, ?5 WHERE ${mark}`).bind(id, nonce, uid, delta, now);
      const trade = 'INSERT OR IGNORE INTO exchange_trades (id, user_id, k, side, qty, price, day, nonce) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM exchange_trades WHERE user_id = ?2 AND day = ?7) < ?9';
      const args = [id, uid, k, side, qty, t.price, day, nonce, DAY_TRADES];
      let writes;
      if (side === 'buy') {
        const earned = (await shopState(env, uid, now)).earned.total;
        writes = [
          env.DB.prepare(`${trade} AND ?10 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?11
            AND COALESCE((SELECT qty FROM exchange_pos WHERE user_id = ?2 AND k = ?3), 0) + ?5 <= ?12
            AND COALESCE((SELECT SUM(qty) FROM exchange_pos WHERE user_id = ?2), 0) + ?5 <= ?13`).bind(...args, earned, sum, MAX_PER, MAX_TOTAL),
          log(-sum),
          env.DB.prepare(`INSERT INTO exchange_pos (user_id, k, name, qty, cost, day) SELECT ?3, ?4, ?5, ?6, ?7, ?8 WHERE ${mark}
            ON CONFLICT(user_id, k) DO UPDATE SET qty = qty + excluded.qty, cost = cost + excluded.cost, day = excluded.day`).bind(id, nonce, uid, k, t.name, qty, sum, day),
        ];
      } else {
        writes = [
          env.DB.prepare(`${trade} AND EXISTS (SELECT 1 FROM exchange_pos WHERE user_id = ?2 AND k = ?3 AND qty >= ?5 AND day < ?7)`).bind(...args),
          // выручка: не больше вложенного в эти акции + половина, и не больше GAIN_PER_SHARE сверху на акцию
          env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at)
            SELECT ?1, ?3, 'exchange', MIN(?4, c + MIN(c / 2, ?7)), 'trade', NULL, NULL, ?5
            FROM (SELECT CAST(cost * ?6 / qty AS INTEGER) AS c FROM exchange_pos WHERE user_id = ?3 AND k = ?8) WHERE ${mark}`).bind(id, nonce, uid, sum, now, qty, GAIN_PER_SHARE * qty, k),
          env.DB.prepare(`UPDATE exchange_pos SET cost = cost - CAST(cost * ?5 / qty AS INTEGER), qty = qty - ?5 WHERE user_id = ?3 AND k = ?4 AND ${mark}`).bind(id, nonce, uid, k, qty),
          env.DB.prepare('DELETE FROM exchange_pos WHERE user_id = ? AND k = ? AND qty <= 0').bind(uid, k),
        ];
      }
      const res = await env.DB.batch(writes);
      if (!res[0].meta.changes) {
        if (await env.DB.prepare('SELECT 1 FROM exchange_trades WHERE id = ?').bind(id).first()) return json({ ...(await state(env, uid, now)), repeat: true });
        return fail(409, side === 'buy'
          ? 'Сделка не прошла: не хватает рофланов или достигнут лимит.'
          : 'Сделка не прошла: продать можно не раньше следующего дня и не больше, чем есть.');
      }
      return json(await state(env, uid, now));
    },
  };
}
