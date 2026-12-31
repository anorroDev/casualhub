// «Казна» сайта: всё, что люди потратили на рофланы (казино, Биржа, Маркет и апгрейдер, магазин), минус выигранное.
// Раз в год, в полночь на 1 января по Киеву, она делится поровну между активными участниками — письмом в «Почту».
// Знают о ней только админы (блок в админке «Магазина»): людям приходит просто подарок, без слова о казне.
// Отдельного счётчика нет: сумма считается по shop_log. Демо-счёт казино туда не пишет.

export const ACTIVE_DAYS = 30; // активный — заходил за последние 30 дней до раздачи, с подтверждённой почтой и не заблокирован
export const FIRST_YEAR = 2027; // первая раздача — в ночь на 1 января 2028 (подарок на 2027 год уже выдан отдельно)
export const payAt = (year) => Date.UTC(year, 11, 31, 22); // 00:00 по Киеву 1 января следующего года
const DAY = 864e5;
const POOL = "SELECT COALESCE(SUM(delta), 0) AS sum FROM shop_log WHERE reason IN ('casino', 'trade', 'buy', 'interest') AND at > ?1 AND at <= ?2";
const ACTIVE = 'email_ok = 1 AND COALESCE(banned, 0) = 0 AND last_seen > ?';

// год, чья раздача идёт следующей (копится сейчас)
export function yearOf(now) {
  let year = FIRST_YEAR;
  while (payAt(year) <= now) year++;
  return year;
}
const since = (year) => (year > FIRST_YEAR ? payAt(year - 1) : 0);
const poolOf = async (env, year, until) => Math.max(0, -(await env.DB.prepare(POOL).bind(since(year), until).first()).sum);

// для админки: сколько накоплено, на скольких делить сейчас и когда раздача
export async function treasuryView(env, now = Date.now()) {
  const year = yearOf(now);
  const sum = await poolOf(env, year, now);
  const active = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${ACTIVE}`).bind(now - ACTIVE_DAYS * DAY).first()).n;
  return { sum, active, share: active ? Math.floor(sum / active) : 0, at: payAt(year) };
}

let done = 0; // год, чью раздачу этот изолят уже видел сделанной
// Ленивая раздача: первый заход после полуночи. Одна пачка с отметкой в meta; id письма — год и человек, повтор не задвоит
export async function payTreasury(env, now = Date.now()) {
  const year = yearOf(now) - 1;
  if (year < FIRST_YEAR || done >= year) return 0;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)').run();
  const m = await env.DB.prepare("SELECT v FROM meta WHERE k = 'treasury'").first();
  if (m && +m.v >= year) { done = +m.v; return 0; }
  const at = payAt(year), from = at - ACTIVE_DAYS * DAY;
  const sum = await poolOf(env, year, at);
  const people = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${ACTIVE} AND created_at <= ?`).bind(from, at).first()).n;
  const share = people ? Math.floor(sum / people) : 0;
  const writes = [env.DB.prepare("INSERT INTO meta (k, v) VALUES ('treasury', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(String(year))];
  if (share > 0) {
    writes.unshift(env.DB.prepare(`INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at)
      SELECT 'ny-share:' || ?1 || ':' || id, id, 'roflans', ?2, ?3, ?4, ?5 FROM users WHERE ${ACTIVE.replace('?', '?6')} AND created_at <= ?7`)
      .bind(year, 'С Новым годом!', 'Казуал Хаб дарит рофланы тем, кто был с нами в этом году. Забери их кнопкой.', share, now, from, at));
  }
  await env.DB.batch(writes);
  done = year;
  return share;
}
