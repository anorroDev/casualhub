// Казуал Хаб: адреса магазина (/api/shop/…, /api/admin/shop…). Правила, цены и покупка — в shop.js. Главный файл API
// подключает эти адреса через makeShopRoutes(h), передавая свои помощники (ответы, проверки админа, журнал админки).
// Папка _lib не становится адресом сайта.
import { levelsMode } from './levels.js';
import { shopOn, shopState, shopView, buy, grant, shopLog, shopTotals, wear, looksOf, readSale, forgetSale, SALE_SECS, markVasyanGone, vasyanBack, vasyanGive, vasyanTake, vasyanClaimFor, vasyanBondSet, vasyanAdminView } from './shop.js';
import { spanMs } from './presence.js';
import { adminStuff, adminTake } from './market.js';
import { treasuryView } from './treasury.js';

// не чаще 30 покупок в минуту на человека (в этом экземпляре функции): кнопку «Купить» не задолбить скриптом
const hits = new Map();
function tooFast(uid, now = Date.now()) {
  const h = hits.get(uid) || { n: 0, until: now + 60e3 };
  if (h.until < now) { h.n = 0; h.until = now + 60e3; }
  h.n++;
  if (hits.size > 500) hits.clear();
  hits.set(uid, h);
  return h.n > 30;
}

export function makeShopRoutes(h) {
  const { json, fail } = h;
  // открыт, если открыты уровни; при LEVELS = "admins" — только админам, как и уровни
  const gate = async (env, me) => shopOn(env) && (levelsMode(env) === 'all' || !!(h.adminCandidate(me, env) || (await h.isAdmin(env, me))));
  const answer = (r) => (r.err ? json({ error: r.err[1], need: r.need || 0 }, r.err[0]) : json({ ok: true, already: !!r.already, ...(r.st ? shopView(r.st) : {}) }));
  // человек для админки: по юзернейму (можно с @) или по id
  const userBy = (env, q) => {
    const s = String(q || '').trim().replace(/^@+/, '').toLowerCase();
    if (!s) return null;
    return env.DB.prepare('SELECT id, username, uname FROM users WHERE uname = ? OR id = ?').bind(s, s).first();
  };

  return {
    // баланс, заработанное по видам, каталог с отметкой «куплено», есть ли Васян, сколько «заморозок»
    async 'GET /shop/me'({ env, me }) {
      if (!(await gate(env, me))) return json({ on: false });
      return json(shopView(await shopState(env, me.id)));
    },
    // Васян ушёл навсегда (vasyan.js: отношения упали до нуля) — на всех устройствах аккаунта его больше нет
    async 'POST /shop/vasyan/gone'({ env, me }) {
      await markVasyanGone(env, me.id);
      return json({ ok: true });
    },
    // вернуть ушедшего Васяна: { letter } — письмо с извинениями; списывается VASYAN_BACK рофланов (vasyanBack в shop.js).
    // back — время возврата: страница кладёт его в casualhub.vasyan.back, и vasyan.js возвращает котика
    async 'POST /shop/vasyan/back'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, 'Магазин пока закрыт.');
      if (tooFast(me.id)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      const r = await vasyanBack(env, me.id, b && b.letter);
      return r.err ? json({ error: r.err[1], need: r.need || 0 }, r.err[0]) : json({ ok: true, already: !!r.already, back: r.back || 0, ...shopView(r.st) });
    },
    // отношения с Васяном присылает браузер хозяина (vasyan.js, не чаще раза в несколько минут): { bond }
    async 'POST /shop/vasyan/bond'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ ok: true });
      if (tooFast(me.id)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      const r = await vasyanBondSet(env, me.id, b && b.bond);
      return r.err ? json({ error: r.err[1] }, r.err[0]) : json({ ok: true });
    },
    // подарить Васяна другу насовсем: { to } — id друга (vasyanGive в shop.js)
    async 'POST /shop/vasyan/give'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, 'Магазин пока закрыт.');
      if (tooFast(me.id)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      const r = await vasyanGive(env, me.id, b && b.to);
      return r.err ? json({ error: r.err[1] }, r.err[0]) : json({ ok: true, to: r.to, ...shopView(r.st) });
    },
    // купить: { item, rid } — rid нужен для расходуемого (повтор того же запроса не купит дважды)
    async 'POST /shop/buy'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, 'Магазин пока закрыт.');
      if (tooFast(me.id)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      return answer(await buy(env, me.id, b.item, { rid: String(b.rid || ''), seen: b.price == null || b.price === '' ? undefined : +b.price }));
    },
    // надеть купленное или вернуть «как у всех»: { item }
    async 'PUT /shop/wear'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, 'Магазин пока закрыт.');
      if (tooFast(me.id)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      return answer(await wear(env, me.id, b.item));
    },
    // что надето у людей: ?ids=a,b,c — рамка аватара, значок и стиль ника (их видят все, кто видит человека)
    async 'GET /shop/look'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ users: {} });
      const ids = String(new URL(request.url).searchParams.get('ids') || '').split(',').map((x) => x.trim()).filter(Boolean);
      return json({ users: await looksOf(env, ids) });
    },

    // ---------- админка ----------
    // ?user=юзернейм — баланс человека и его журнал; без него — последние операции всего сайта и сводка
    async 'GET /admin/shop'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      if (!shopOn(env)) return json({ on: false });
      const q = new URL(request.url).searchParams.get('user');
      if (q) {
        const u = await userBy(env, q);
        if (!u) return fail(404, 'Нет такого человека.');
        const st = await shopState(env, u.id);
        return json({ on: true, user: { id: u.id, username: u.username, handle: u.uname }, ...shopView(st), stuff: await adminStuff(env, u.id), log: await shopLog(env, { uid: u.id, limit: 100 }) });
      }
      return json({ on: true, totals: await shopTotals(env), treasury: await treasuryView(env).catch((e) => (console.error('treasury', e && e.message), null)), log: await shopLog(env, { limit: 60 }), sale: await readSale(env), saleSecs: SALE_SECS });
    },
    // Васян человека для админки: { user: юзернейм или id } → { user, vasyan: { has, gone, given, mail, bond, bondName, bondAt } }
    async 'GET /admin/vasyan'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      const u = await userBy(env, new URL(request.url).searchParams.get('user'));
      if (!u) return fail(404, 'Нет такого человека.');
      return json({ ok: true, user: { id: u.id, username: u.username, handle: u.uname }, vasyan: await vasyanAdminView(env, u.id) });
    },
    // скидка: { pct 5–90, sec ('' — весь магазин), n + unit — срок, title, announce — окно-объявление у всех }
    async 'PUT /admin/shop/sale'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      const b = await h.readBody(request);
      const pct = Math.round(+b.pct || 0);
      if (!(pct >= 5 && pct <= 90)) return fail(400, 'Скидка — от 5 до 90 процентов.');
      const sec = SALE_SECS[b.sec] ? String(b.sec) : '';
      const span = spanMs(b.n, b.unit);
      if (span < 10 * 60e3) return fail(400, 'Скидка действует хотя бы 10 минут.');
      const title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const v = { id: Date.now().toString(36), pct, sec, until: Date.now() + span, title, by: me.handle };
      await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('shop_sale', ?)").bind(JSON.stringify(v)).run();
      forgetSale();
      if (b.announce && h.setAnnounce) {
        const where = sec ? `в разделе «${SALE_SECS[sec]}»` : 'на всё в магазине';
        const till = new Date(v.until).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
        await h.setAnnounce(env, { id: 'sale-' + v.id, kind: 'party', title: title || `Скидка ${pct}%`, text: `Скидка ${pct}% ${where} до ${till} по Киеву. Рофланы копятся за опыт, достижения и звания — самое время потратить.`, until: v.until, by: me.handle });
      }
      await h.adminLog(env, request, me, `shop: sale ${pct}% ${sec || 'all'} ${Math.round(span / 60e3)}m`, true);
      return json({ ok: true, sale: v });
    },
    async 'DELETE /admin/shop/sale'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      const was = await readSale(env);
      await env.DB.prepare("DELETE FROM meta WHERE k = 'shop_sale'").run();
      forgetSale();
      if (was && h.getAnnounce && h.setAnnounce) { const a = await h.getAnnounce(env); if (a && a.id === 'sale-' + was.id) await h.setAnnounce(env, null); }
      await h.adminLog(env, request, me, 'shop: sale off', true);
      return json({ ok: true });
    },
    // Васян из админки: { from } — забрать у человека; { from, to } — передать другому (забрать и подарить). Юзернейм или id
    async 'POST /admin/vasyan'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      const b = await h.readBody(request);
      const from = await userBy(env, b.from);
      if (!from) return fail(404, 'Нет такого человека.');
      let to = null;
      if (String(b.to || '').trim()) { to = await userBy(env, b.to); if (!to) return fail(404, 'Нет человека, которому передать.'); }
      // не заходит на сайт и не забрал письмо — сначала забираем его за человека
      const c = await vasyanClaimFor(env, from.id);
      if (c.err && b.claim) return fail(c.err[0], c.err[1]);
      if (b.claim) { await h.adminLog(env, request, me, `shop: vasyan claimed @${from.uname}`, true); return json({ ok: true, user: { id: from.id, username: from.username, handle: from.uname }, vasyan: await vasyanAdminView(env, from.id) }); }
      const r = to ? await vasyanGive(env, from.id, to.id, Date.now(), true) : await vasyanTake(env, from.id);
      if (r.err) return fail(r.err[0], r.err[1]);
      await h.adminLog(env, request, me, to ? `shop: vasyan @${from.uname} → @${to.uname}` : `shop: vasyan taken @${from.uname}`, true);
      return json({ ok: true, user: { id: from.id, username: from.username, handle: from.uname }, vasyan: await vasyanAdminView(env, from.id) });
    },
    // подарить или снять рофланы: { to: юзернейм или id, delta, note }
    async 'POST /admin/shop/grant'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      if (!shopOn(env)) return fail(400, 'Магазин выключен вместе с уровнями (LEVELS = "0").');
      const b = await h.readBody(request);
      const u = await userBy(env, b.to);
      if (!u) return fail(404, 'Нет такого человека.');
      const r = await grant(env, u.id, b.delta, { by: me.id, note: b.note });
      if (r.err) return fail(r.err[0], r.err[1]);
      const d = Math.trunc(+b.delta || 0);
      await h.adminLog(env, request, me, `shop: ${d > 0 ? '+' : ''}${d} @${u.uname}`, true);
      return json({ ok: true, user: { id: u.id, username: u.username, handle: u.uname }, ...shopView(r.st), stuff: await adminStuff(env, u.id), log: await shopLog(env, { uid: u.id, limit: 100 }) });
    },
    // забрать у человека купленное и выигранное: { to: id, keys: [...] } (ключи — из stuff). Только админ, рофланы не возвращаются
    async 'POST /admin/shop/take'({ env, request, me }) {
      if (!(await h.adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
      if (!shopOn(env)) return fail(400, 'Магазин выключен вместе с уровнями (LEVELS = "0").');
      const b = await h.readBody(request);
      const u = await userBy(env, b.to);
      if (!u) return fail(404, 'Нет такого человека.');
      const taken = await adminTake(env, u.id, Array.isArray(b.keys) ? b.keys.slice(0, 500) : []);
      if (!taken.length) return fail(409, 'Этих вещей у него уже нет.');
      await h.adminLog(env, request, me, `shop: took ${taken.length} from @${u.uname}: ${taken.join(', ').slice(0, 300)}`, true);
      return json({ ok: true, user: { id: u.id, username: u.username, handle: u.uname }, ...shopView(await shopState(env, u.id)), stuff: await adminStuff(env, u.id), log: await shopLog(env, { uid: u.id, limit: 100 }) });
    },
  };
}
