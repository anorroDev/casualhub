// Казуал Хаб: «Маркет» и «Апгрейдер» (вкладки в /casino/, /api/market…). Всё за рофланы, за деньги они не покупаются.
// Маркет — коллекционные предметы (можно продать за 90 % цены) и оформление из магазина сайта. Апгрейдер: ставишь свои
// предметы на предмет дороже — шанс «твоё ÷ цель × 0,95», не выгорело — поставленное сгорает. Исход решает сервер.
import { payTreasury } from './treasury.js';
import { ensureShop, shopState, ITEMS, salePrice, buy, earnedFrom } from './shop.js';
import { rand, seeded, takeNext } from './casino.js';

export const SELL = 0.9;
export const EDGE = 0.95;
export const MAX_CHANCE = 0.9;
export const MAX_INPUTS = 6;
const RID = /^[A-Za-z0-9-]{8,40}$/;

// [картинка из /art/v3/casino/, название, цена]
export const COLLECT = [
  ['cuke', 'Огурец раздора', 5], ['gem-orange', 'Янтарный кристалл', 10], ['gem-blue', 'Лазурный кристалл', 15],
  ['gem-green', 'Изумрудный кристалл', 25], ['gem-red', 'Рубиновый кристалл', 40], ['cracker', 'Праздничная хлопушка', 60],
  ['ball', 'Счастливый мячик', 80], ['fish', 'Золотая рыбка', 120], ['sushi', 'Суши от шефа', 180],
  ['drumstick', 'Легендарная ножка', 250], ['ringball', 'Клубок судьбы', 400], ['bowl', 'Золотая миска', 650],
  ['crown', 'Корона Васяна', 1000], ['temple', 'Карманный храм', 2000], ['rocket', 'Ракета Васяна', 4000],
  ['robot', 'Робот-пылесос', 7000], ['god', 'Молот Тора', 15000],
  // id прежний (предмет остаётся у купивших), картинка своя: god.webp — заставка «Грома»
].map(([art, title, price]) => ({ id: 'col.' + art, art: art === 'god' ? 'hammer' : art, title, price }));
const COL = new Map(COLLECT.map((x) => [x.id, x]));

// какое оформление из магазина сайта есть и здесь: то, что продаётся за рофланы и у чего есть картинка
const SKIN_ART = (it) => {
  const [a, b, c] = it.id.split('.');
  if (a === 'shop' && (b === 'frame' || b === 'wheel' || b === 'tier')) return { art: `/art/v3/shop/${b}/${c}.webp` };
  if (a === 'vasyan' && (b === 'skin' || b === 'outfit')) return { vasyan: { [b === 'skin' ? 'coat' : 'outfit']: c } };
  return null;
};
export const SKINS = ITEMS.filter((it) => it.price > 0 && !it.ach && !it.consumable && SKIN_ART(it));
const SKIN = new Map(SKINS.map((x) => [x.id, x]));

export const chanceOf = (value, price) => value / price * EDGE;

const ready = new WeakSet();
async function ensure(env) {
  await ensureShop(env);
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS market_items (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS market_items_user ON market_items(user_id, at)'),
  ]);
  ready.add(env.DB);
}

// ---------- админка: забрать вещи у человека ----------
// всё, что у него куплено или выиграно: предметы маркета и оформление с ценой выше нуля (бесплатное и награды не в счёт)
export async function adminStuff(env, uid) {
  await ensure(env);
  const [mine, paid] = await env.DB.batch([
    env.DB.prepare('SELECT id, item FROM market_items WHERE user_id = ? ORDER BY at DESC, id').bind(uid),
    env.DB.prepare('SELECT item, price FROM shop_owned WHERE user_id = ? AND price > 0 ORDER BY at DESC, item').bind(uid),
  ]);
  return [
    ...(mine.results || []).map((r) => ({ key: r.id, title: COL.get(r.item)?.title || r.item, price: COL.get(r.item)?.price || 0 })),
    ...(paid.results || []).map((r) => ({ key: 'skin:' + r.item, title: ITEMS.find((x) => x.id === r.item)?.title || r.item, price: +r.price })),
  ];
}
// keys — что забрать (как в adminStuff); рофланы не возвращаются. Ответ — названия забранного
export async function adminTake(env, uid, keys, now = Date.now()) {
  const want = new Set(keys.map(String));
  const taken = (await adminStuff(env, uid)).filter((x) => want.has(x.key));
  const writes = taken.flatMap((x) => {
    if (!x.key.startsWith('skin:')) return [env.DB.prepare('DELETE FROM market_items WHERE id = ? AND user_id = ?').bind(x.key, uid)];
    const item = x.key.slice(5);
    return [env.DB.prepare('DELETE FROM shop_owned WHERE user_id = ? AND item = ?').bind(uid, item),
      env.DB.prepare('DELETE FROM shop_wear WHERE user_id = ? AND item = ?').bind(uid, item),
      // запись о покупке переименовываем: иначе купить это снова не выйдет
      env.DB.prepare("UPDATE shop_log SET id = id || ':' || ? WHERE id = ?").bind(now, `own:${uid}:${item}`)];
  });
  if (writes.length) await env.DB.batch(writes);
  return taken.map((x) => x.title);
}

export function makeMarketRoutes(h) {
  const { json, fail, readBody, burst, isAdmin = async () => false } = h;

  // что есть на витрине и что своё: у оформления ставить на апгрейд можно только купленное (цена > 0)
  async function state(env, uid, now = Date.now()) {
    await ensure(env);
    const st = await shopState(env, uid, now);
    const [mine, paid] = await env.DB.batch([
      env.DB.prepare('SELECT id, item FROM market_items WHERE user_id = ? ORDER BY at DESC, id').bind(uid),
      env.DB.prepare('SELECT item, price FROM shop_owned WHERE user_id = ? AND price > 0').bind(uid),
    ]);
    const items = [
      ...COLLECT.map((c) => ({ id: c.id, title: c.title, price: c.price, art: `/art/v3/casino/${c.art}.webp` })),
      ...SKINS.filter((it) => it.sec !== 'vasyan' || st.vasyan)
        .map((it) => ({ id: it.id, title: it.title, price: salePrice(it, st.sale), full: it.price, skin: true, owned: st.owned.has(it.id), ...SKIN_ART(it) })),
    ];
    const inv = [
      ...(mine.results || []).filter((r) => COL.has(r.item)).map((r) => ({ key: r.id, item: r.item, value: COL.get(r.item).price, sell: Math.floor(COL.get(r.item).price * SELL) })),
      ...(paid.results || []).filter((r) => SKIN.has(r.item)).map((r) => ({ key: 'skin:' + r.item, item: r.item, value: Math.min(r.price, SKIN.get(r.item).price) })),
    ];
    return { balance: st.balance, items, inv, edge: EDGE, maxChance: MAX_CHANCE, maxInputs: MAX_INPUTS };
  }
  const slow = (uid) => (burst('market:' + uid, 40, 60e3) ? fail(429, 'Слишком много запросов, подожди немного.') : null);

  // «Богачи»: у кого сейчас больше всего рофланов. Скрывшие себя из «Рейтинга» не видны (сам себя человек видит)
  async function rich(env, uid) {
    await ensure(env);
    await shopState(env, uid); // заводит таблицы уровней и магазина
    const [users, achs, logs, items] = await env.DB.batch([
      env.DB.prepare('SELECT u.id AS user_id, ul.xp, ul.prefs, u.username, u.uname FROM users u LEFT JOIN user_level ul ON ul.user_id = u.id'),
      env.DB.prepare('SELECT user_id, code, tier FROM achievements'),
      env.DB.prepare('SELECT user_id, SUM(delta) AS sum FROM shop_log GROUP BY user_id'),
      env.DB.prepare('SELECT user_id, item FROM market_items'),
    ]);
    let seasons = [];
    try { seasons = (await env.DB.prepare('SELECT user_id, rank FROM season_results').all()).results || []; } catch (e) {} // сезонов ещё не было
    const group = (rows) => (rows || []).reduce((m, r) => m.set(r.user_id, [...(m.get(r.user_id) || []), r]), new Map());
    const ach = group(achs.results), seas = group(seasons), stuff = group(items.results);
    const sum = new Map((logs.results || []).map((r) => [r.user_id, +r.sum || 0]));
    const hidden = (r) => { try { return !!JSON.parse(r.prefs).hideBoard; } catch (e) { return false; } };
    let all = (users.results || []).filter((r) => r.user_id === uid || !hidden(r)).map((r) => ({
      id: r.user_id, username: r.username, handle: r.uname, me: r.user_id === uid,
      roflans: Math.max(0, earnedFrom(r.xp, ach.get(r.user_id) || [], (seas.get(r.user_id) || []).map((x) => String(x.rank || ''))).total + (sum.get(r.user_id) || 0)),
      items: (stuff.get(r.user_id) || []).reduce((n, x) => n + (COL.get(x.item)?.price || 0), 0),
    }));
    all = all.filter((x) => x.me || x.roflans > 0 || x.items > 0); // пустые кошельки в рейтинг не идут
    all.sort((a, b) => b.roflans - a.roflans || b.items - a.items || (a.id < b.id ? -1 : 1));
    all.forEach((x, i) => { x.place = i + 1; });
    return { top: all.slice(0, 50), mine: all.slice(50).find((x) => x.me) || null };
  }

  return {
    'GET /market/rich': async ({ env, me }) => (burst('rich:' + me.id, 20, 60e3) ? fail(429, 'Слишком много запросов, подожди немного.') : json(await rich(env, me.id))),

    'GET /market': async ({ env, me }) => json(await state(env, me.id)),

    'POST /market/buy': async ({ env, me, request }) => {
      const stop = slow(me.id);
      if (stop) return stop;
      const b = (await readBody(request)) || {};
      const col = COL.get(b.item), skin = SKIN.get(b.item);
      if ((!col && !skin) || !RID.test(String(b.rid || ''))) return fail(400, 'Такого предмета нет.');
      const uid = me.id, now = Date.now();
      await ensure(env);
      if (skin) {
        const out = await buy(env, uid, skin.id, { rid: b.rid, now, seen: b.price });
        if (out.err) return fail(out.err[0], out.err[1]);
        return json(await state(env, uid));
      }
      const earned = (await shopState(env, uid, now)).earned.total;
      const id = `mkb:${uid}:${b.rid}`, key = `${uid}:${b.rid}`;
      // баланс проверяется в самой записи; предмет кладётся, только если списание записала эта пачка
      const res = await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, ?3, -?4, 'buy', NULL, NULL, ?5
          WHERE ?6 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?4`).bind(id, uid, col.id, col.price, now, earned),
        env.DB.prepare('INSERT OR IGNORE INTO market_items (id, user_id, item, at) SELECT ?1, ?2, ?3, ?4 WHERE changes() = 1').bind(key, uid, col.id, now),
      ]);
      if (!res[0].meta.changes && !(await env.DB.prepare('SELECT 1 FROM shop_log WHERE id = ?').bind(id).first())) return fail(409, 'Не хватает рофланов.');
      return json(await state(env, uid));
    },

    'POST /market/sell': async ({ env, me, request }) => {
      await payTreasury(env, Date.now()); // и до выкупа предмета: раздача считает его ещё на руках
      const stop = slow(me.id);
      if (stop) return stop;
      const b = (await readBody(request)) || {};
      const uid = me.id, now = Date.now(), key = String(b.key || '');
      await ensure(env);
      const row = await env.DB.prepare('SELECT item FROM market_items WHERE id = ? AND user_id = ?').bind(key, uid).first();
      const col = row && COL.get(row.item);
      if (!col) return fail(404, 'Этого предмета у тебя уже нет.');
      await env.DB.batch([
        env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, ?3, ?4, 'buy', NULL, NULL, ?5
          WHERE EXISTS (SELECT 1 FROM market_items WHERE id = ?6 AND user_id = ?2)`).bind(`mks:${key}`, uid, col.id, Math.floor(col.price * SELL), now, key),
        env.DB.prepare('DELETE FROM market_items WHERE id = ? AND user_id = ?').bind(key, uid),
      ]);
      return json(await state(env, uid));
    },

    'POST /market/upgrade': async ({ env, me, request }) => {
      const stop = slow(me.id);
      if (stop) return stop;
      const b = (await readBody(request)) || {};
      const keys = Array.isArray(b.inputs) ? [...new Set(b.inputs.map(String))] : [];
      const col = COL.get(b.target), skin = SKIN.get(b.target), target = col || skin;
      if (!target || !keys.length || keys.length > MAX_INPUTS || !RID.test(String(b.rid || ''))) return fail(400, 'Неверная ставка.');
      const uid = me.id, now = Date.now(), id = `mku:${uid}:${b.rid}`;
      const before = await state(env, uid);
      const answer = async (round) => json({ ...(await state(env, uid)), round });
      const old = await env.DB.prepare('SELECT note FROM shop_log WHERE id = ?').bind(id).first();
      if (old) return answer(JSON.parse(old.note));
      const used = keys.map((k) => before.inv.find((x) => x.key === k));
      if (used.some((x) => !x)) return fail(409, 'Этого предмета у тебя уже нет.');
      if (skin && (!before.items.some((x) => x.id === skin.id) || (await env.DB.prepare('SELECT 1 FROM shop_owned WHERE user_id = ? AND item = ?').bind(uid, skin.id).first()))) return fail(409, 'Это оформление у тебя уже есть.');
      const value = used.reduce((s, x) => s + x.value, 0), chance = chanceOf(value, target.price);
      if (chance > MAX_CHANCE) return fail(400, 'Цель должна быть дороже.');
      const seed = (await isAdmin(env, request, me)) ? await takeNext(env, uid, 'upgrade') : null;
      const roll = (seed ? seeded(seed) : rand)(1e6) / 1e6;
      const note = JSON.stringify({ target: target.id, value, chance, roll, win: roll < chance, nonce: rand(1e9) });
      // всё одной пачкой: запись пишется, только пока всё поставленное на месте; остальное — только если записала она
      const conds = keys.map((k) => (k.startsWith('skin:')
        ? 'EXISTS (SELECT 1 FROM shop_owned WHERE user_id = ? AND item = ? AND price > 0)'
        : 'EXISTS (SELECT 1 FROM market_items WHERE user_id = ? AND id = ?)'));
      const mineNote = 'EXISTS (SELECT 1 FROM shop_log WHERE id = ? AND note = ?)';
      const writes = [env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?, ?, ?, 0, 'upgrade', ?, NULL, ? WHERE ${conds.join(' AND ')}`)
        .bind(id, uid, target.id, note, now, ...keys.flatMap((k) => [uid, k.startsWith('skin:') ? k.slice(5) : k]))];
      for (const k of keys) {
        if (!k.startsWith('skin:')) { writes.push(env.DB.prepare(`DELETE FROM market_items WHERE id = ? AND user_id = ? AND ${mineNote}`).bind(k, uid, id, note)); continue; }
        const item = k.slice(5);
        writes.push(env.DB.prepare(`DELETE FROM shop_owned WHERE user_id = ? AND item = ? AND ${mineNote}`).bind(uid, item, id, note),
          env.DB.prepare(`DELETE FROM shop_wear WHERE user_id = ? AND item = ? AND ${mineNote}`).bind(uid, item, id, note),
          // запись о покупке переименовываем: иначе купить это снова не выйдет (у покупки один id на человека и вещь)
          env.DB.prepare(`UPDATE shop_log SET id = id || ':' || ? WHERE id = ? AND ${mineNote}`).bind(now, `own:${uid}:${item}`, id, note));
      }
      if (roll < chance) {
        writes.push(col
          ? env.DB.prepare(`INSERT OR IGNORE INTO market_items (id, user_id, item, at) SELECT ?, ?, ?, ? WHERE ${mineNote}`).bind(`${uid}:${b.rid}`, uid, col.id, now, id, note)
          : env.DB.prepare(`INSERT OR IGNORE INTO shop_owned (user_id, item, price, at) SELECT ?, ?, ?, ? WHERE ${mineNote}`).bind(uid, skin.id, skin.price, now, id, note));
      }
      const res = await env.DB.batch(writes);
      if (!res[0].meta.changes) return fail(409, 'Этого предмета у тебя уже нет.');
      return answer(JSON.parse(note));
    },
  };
}