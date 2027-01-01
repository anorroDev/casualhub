// «Банк Васяна» (вкладка в /casino/, /api/bank…): вклад на срок под проценты. Новых рофланов банк не печатает:
// проценты платятся только из казны (treasury.js), а обещанные открытыми вкладами в ней уже заняты. Забрал раньше
// срока — вернул своё без процентов. Тело вклада — shop_log reason 'bank', проценты — 'interest' (казна их вычитает).
import { ensureShop, shopState } from './shop.js';
import { treasuryView, payTreasury, buyback } from './treasury.js';

export const PLANS = [{ days: 7, pct: 2 }, { days: 30, pct: 10 }];
export const MIN_DEP = 50; // меньше — проценты округлились бы в ноль
export const MAX_HELD = 5000; // всего во вкладах у одного человека
export const MAX_DEPS = 5;
const DAY = 864e5;
const RID = /^[A-Za-z0-9-]{8,40}$/;

const ready = new WeakSet();
async function ensure(env) {
  if (ready.has(env.DB)) return;
  await ensureShop(env);
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS bank_deps (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, days INTEGER NOT NULL, interest INTEGER NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS bank_deps_user ON bank_deps(user_id)'),
  ]);
  ready.add(env.DB);
}

export function makeBankRoutes(h) {
  const { json, fail, readBody, burst } = h;
  const state = async (env, uid, now = Date.now()) => {
    const { results } = await env.DB.prepare('SELECT id, amount, days, interest, at, until FROM bank_deps WHERE user_id = ? ORDER BY until, id').bind(uid).all();
    return { balance: (await shopState(env, uid, now)).balance, now, deposits: results || [], plans: PLANS, min: MIN_DEP, max: MAX_HELD, maxCount: MAX_DEPS };
  };
  return {
    'GET /bank': async ({ env, me }) => {
      await ensure(env);
      return json(await state(env, me.id));
    },

    'POST /bank/open': async ({ env, me, request }) => {
      if (burst('bank:' + me.id, 20, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const plan = PLANS.find((p) => p.days === b.days), amount = b.amount;
      if (!plan || !Number.isInteger(amount) || amount < MIN_DEP || amount > MAX_HELD || !RID.test(String(b.rid || ''))) return fail(400, 'Неверный вклад.');
      await ensure(env);
      const uid = me.id, now = Date.now(), id = `${uid}:${b.rid}`;
      if (await env.DB.prepare('SELECT 1 FROM shop_log WHERE id = ?').bind(`bnk:${id}`).first()) return json(await state(env, uid, now));
      const interest = Math.floor((amount * plan.pct) / 100);
      // обещанное другими вкладами вычитается в самой записи, чтобы две вкладки не заняли одни и те же проценты
      // выкуп предметов «Маркета» на руках в казне уже занят
      const spare = (await treasuryView(env, now)).gross - (await buyback(env));
      const earned = (await shopState(env, uid, now)).earned.total;
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, NULL, -?3, 'bank', NULL, NULL, ?4
          WHERE ?5 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?3
            AND (SELECT COALESCE(SUM(amount), 0) FROM bank_deps WHERE user_id = ?2) + ?3 <= ?6
            AND (SELECT COUNT(*) FROM bank_deps WHERE user_id = ?2) < ?7
            AND (SELECT COALESCE(SUM(interest), 0) FROM bank_deps) + ?8 <= ?9`).bind(`bnk:${id}`, uid, amount, now, earned, MAX_HELD, MAX_DEPS, interest, spare),
        env.DB.prepare('INSERT OR IGNORE INTO bank_deps (id, user_id, amount, days, interest, at, until) SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1')
          .bind(id, uid, amount, plan.days, interest, now, now + plan.days * DAY),
      ]);
      if (!(await env.DB.prepare('SELECT 1 FROM shop_log WHERE id = ?').bind(`bnk:${id}`).first())) {
        // сначала свои причины; общий отказ ничего не говорит о казне
        const own = await env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS s, COUNT(*) AS n FROM bank_deps WHERE user_id = ?').bind(uid).first();
        if (own.n >= MAX_DEPS || own.s + amount > MAX_HELD) return fail(409, 'Во вкладах не больше 5000 рофланов и пяти вкладов сразу.');
        if ((await shopState(env, uid, now)).balance < amount) return fail(409, 'Не хватает рофланов.');
        return fail(409, 'Банк сейчас не принимает такой вклад. Попробуй поменьше или загляни позже.');
      }
      return json(await state(env, uid, now));
    },

    'POST /bank/close': async ({ env, me, request }) => {
      if (burst('bank:' + me.id, 20, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      await ensure(env);
      const uid = me.id, now = Date.now();
      await payTreasury(env, now); // новогодняя раздача — до того, как обещанное банком изменится
      const d = await env.DB.prepare('SELECT id, amount, interest, until FROM bank_deps WHERE id = ? AND user_id = ?').bind(String(b.id || ''), uid).first();
      if (!d) return fail(404, 'Этого вклада уже нет.');
      const gain = now >= d.until ? d.interest : 0;
      const pay = (rowId, delta, reason) => env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, NULL, ?3, ?4, NULL, NULL, ?5
        WHERE ?3 > 0 AND EXISTS (SELECT 1 FROM bank_deps WHERE id = ?6 AND user_id = ?2)`).bind(rowId, uid, delta, reason, now, d.id);
      await env.DB.batch([
        pay(`bnkx:${d.id}`, d.amount, 'bank'),
        pay(`bnki:${d.id}`, gain, 'interest'),
        env.DB.prepare('DELETE FROM bank_deps WHERE id = ? AND user_id = ?').bind(d.id, uid),
      ]);
      return json({ ...(await state(env, uid, now)), paid: d.amount + gain, gain });
    },
  };
}
