// «Казна» сайта: всё, что люди потратили на рофланы (казино, Биржа, Маркет и апгрейдер, магазин), минус выигранное.
// Раз в год, в полночь на 1 января по Киеву, она делится поровну между активными участниками — письмом в «Почту».
// Знают о ней только админы (блок в админке «Магазина»): людям приходит просто подарок, без слова о казне.
// Отдельного счётчика нет: сумма считается по shop_log. Демо-счёт казино туда не пишет.

import { COLLECT, SELL } from './market.js';

export const ACTIVE_DAYS = 30; // активный — заходил за последние 30 дней до раздачи, с подтверждённой почтой и не заблокирован
export const FIRST_YEAR = 2027; // первая раздача — в ночь на 1 января 2028 (подарок на 2027 год уже выдан отдельно)
export const payAt = (year) => Date.UTC(year, 11, 31, 22); // 00:00 по Киеву 1 января следующего года
const DAY = 864e5;
const POOL = "SELECT COALESCE(SUM(delta), 0) AS sum FROM shop_log WHERE reason IN ('casino', 'trade', 'buy', 'interest') AND at > ?1 AND at <= ?2";
const ACTIVE = 'email_ok = 1 AND COALESCE(banned, 0) = 0 AND last_seen > ?';
// доля — только аккаунтам старше этого: наделанные перед раздачей не в счёт
const MIN_AGE_DAYS = 30;

// год, чья раздача идёт следующей (копится сейчас)
export function yearOf(now) {
  let year = FIRST_YEAR;
  while (payAt(year) <= now) year++;
  return year;
}
const since = (year) => (year > FIRST_YEAR ? payAt(year - 1) : 0);
// Позиции на Бирже и летящая «Ракетка» — ещё не доход: их деньги могут вернуться игроку
const LIVE = "SELECT COALESCE(SUM(-delta), 0) AS sum FROM shop_log WHERE reason = 'casino' AND note LIKE '%\"live\":1%' AND at > ?1 AND at <= ?2";
// казино аккаунтов админов в казну не идёт — ни проигранное, ни выигранное, ни летящее
const ADMINS = "SELECT COALESCE(SUM(delta), 0) AS sum FROM shop_log WHERE reason = 'casino' AND user_id IN (SELECT user_id FROM admins) AND at > ?1 AND at <= ?2";
// их летящие ставки уже убраны вместе со всеми их строками — из LIVE второй раз не вычитаем
const LIVE_ADMINS = LIVE + ' AND user_id IN (SELECT user_id FROM admins)';
// таблицы режима ещё нет — 0; другая ошибка базы не должна сойти за пустую казну или за «никому не должны»
const missing = (e) => { if (/no such (table|column)/i.test((e && e.message) || '')) return 0; throw e; };
const one = async (env, sql, ...args) => { try { const r = await env.DB.prepare(sql).bind(...args).first(); return r ? +Object.values(r)[0] || 0 : 0; } catch (e) { return missing(e); } };
// вся казна, включая уже обещанное банком. carried — что было отложено под проценты на прошлой раздаче: выплаченные
// потом проценты вычитаются из нового года, и без этого их посчитали бы дважды
async function grossOf(env, year, until) {
  const raw = -(await env.DB.prepare(POOL).bind(since(year), until).first()).sum;
  const margin = await one(env, 'SELECT COALESCE(SUM(margin), 0) AS s FROM futures_pos');
  const flying = await one(env, LIVE, until - 600e3, until);
  const carried = year > FIRST_YEAR ? await one(env, "SELECT v FROM meta WHERE k = 'treasury_reserve'") : 0;
  const admins = await one(env, ADMINS, since(year), until);
  const theirs = await one(env, LIVE_ADMINS, until - 600e3, until);
  return raw - margin - flying + theirs + carried + admins;
}
// должен отдать: проценты по вкладам и выкуп предметов «Маркета», которые ещё на руках (продать можно в любой день за 90 %).
// Без этого купленный и потом проданный предмет делился бы между людьми, а банк занимал бы под эти деньги
export const buyback = async (env) => {
  try {
    const { results } = await env.DB.prepare('SELECT item, COUNT(*) AS n FROM market_items GROUP BY item').all();
    return (results || []).reduce((s, r) => s + r.n * Math.floor((COLLECT.find((c) => c.id === r.item)?.price || 0) * SELL), 0);
  } catch (e) { return missing(e); } // «Маркет» ещё не открывали
};
const promisedOf = async (env) => (await one(env, 'SELECT COALESCE(SUM(interest), 0) AS s FROM bank_deps')) + (await buyback(env));

// для админки и банка: gross — вся, sum — свободная (без обещанных процентов), на скольких делить и когда раздача
export async function treasuryView(env, now = Date.now()) {
  const year = yearOf(now);
  const gross = await grossOf(env, year, now);
  const sum = Math.max(0, gross - (await promisedOf(env)));
  const active = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${ACTIVE}`).bind(now - ACTIVE_DAYS * DAY).first()).n;
  return { gross, sum, active, share: active ? Math.floor(sum / active) : 0, at: payAt(year) };
}

const done = new WeakMap(); // база → год, чью раздачу этот изолят уже видел сделанной
// Ленивая раздача: первый заход после полуночи. Одна пачка с отметкой в meta; id письма — год и человек, повтор не задвоит
export async function payTreasury(env, now = Date.now()) {
  const year = yearOf(now) - 1;
  if (year < FIRST_YEAR || (done.get(env.DB) || 0) >= year) return 0;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)').run();
  const m = await env.DB.prepare("SELECT v FROM meta WHERE k = 'treasury'").first();
  if (m && +m.v >= year) { done.set(env.DB, +m.v); return 0; }
  const at = payAt(year), from = at - ACTIVE_DAYS * DAY;
  const promised = await promisedOf(env);
  const gross = await grossOf(env, year, at);
  const sum = Math.max(0, gross - promised);
  const people = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${ACTIVE} AND created_at <= ?`).bind(from, at - MIN_AGE_DAYS * DAY).first()).n;
  const share = people ? Math.floor(sum / people) : 0;
  const writes = [env.DB.prepare("INSERT INTO meta (k, v) VALUES ('treasury_reserve', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(String(Math.min(promised, Math.max(0, gross)))), // откладываем только то, что в казне есть
    env.DB.prepare("INSERT INTO meta (k, v) VALUES ('treasury', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(String(year))];
  if (share > 0) {
    writes.unshift(env.DB.prepare(`INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at)
      SELECT 'ny-share:' || ?1 || ':' || id, id, 'roflans', ?2, ?3, ?4, ?5 FROM users WHERE ${ACTIVE.replace('?', '?6')} AND created_at <= ?7`)
      .bind(year, 'С Новым годом!', 'Казуал Хаб дарит рофланы тем, кто был с нами в этом году. Забери их кнопкой.', share, now, from, at - MIN_AGE_DAYS * DAY));
  }
  await env.DB.batch(writes);
  done.set(env.DB, year);
  return share;
}
