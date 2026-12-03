// Казуал Хаб: «Ёлка» — новогодняя ёлка на баннере профиля (страница — /tree.js, подключает profile/index.html).
// Друзья вешают на неё игрушку — одну на человека: вид из TOYS и пожелание до WISH_MAX знаков — и кладут под неё подарок:
// рофланы из своего баланса (GIFTS). До Нового года хозяин видит, кто повесил игрушку и у кого под ёлкой подарок, но не
// текст и не сумму: всё открывается в новогоднюю ночь (TREE.ny — 1 января, 00:00 по Киеву).
// Письма. Пожелание или подарок — письмо в «Почту» хозяина (gifts, kind 'tree', id — treeId, by_id — кто повесил). Пишется
// оно сразу, со временем at = TREE.ny: «Почта» показывает только письма, чьё время настало (MAIL_SQL в levels-api.js),
// поэтому в новогоднюю ночь письма приходят сами — без рассылки и без cron.
// Рофланы. Подарок списывается сразу — строка shop_log с тем же id (reason 'tree', delta — минус сумма, by_id — хозяин):
// поменял сумму — строка меняется (хватает ли рофланов, проверяет сама запись), убрал подарок или игрушку — строки нет,
// рофланы вернулись. Игрушка и письмо пишутся в той же пачке и только если списание прошло: всё или ничего.
// Хозяин забирает подарок в «Почте» кнопкой, как награду за топ недели: строка 'gift:<письмо>:<хозяин>', reason 'tree'.
// Менять игрушку, пожелание и подарок можно до lockAt() — за минуту до Нового года: так ни одна правка не догонит письмо,
// которое хозяин уже забрал. Хозяин может снять любую игрушку со своей ёлки — подарок вернётся дарителю.
// Убрали из друзей до Нового года — игрушки друг у друга снимаются, подарки возвращаются дарителям (unfriended).
// Видят ёлку хозяин и его друзья (принятая дружба); чужие пожелания — только хозяин и только после Нового года.
// Стоит ёлка с TREE.from по TREE.to (дни по Киеву, как снег); год — в ключе: на следующий Новый год ёлка будет новая.
// Удалили аккаунт — USER_DROP в API: его игрушки и письма с ними уходят, а подарки под его ёлкой, которые он не забрал,
// возвращаются дарителям. Папка _lib не становится адресом сайта.
import { dayKey, levelsMode, ensureLevels } from './levels.js';
import { ensureShop, shopState } from './shop.js';

// ny — 1 января 2027, 00:00 по Киеву (зимой Киев — UTC+2)
export const TREE = { year: 2026, from: '2026-12-01', to: '2027-01-10', ny: Date.UTC(2026, 11, 31, 22), lock: 60e3, tz: 'Europe/Kiev' };
export const lockAt = () => TREE.ny - TREE.lock;
// игрушки: картинки и названия — в /tree.js (TOY), порядок тот же
export const TOYS = ['ball', 'blue', 'bell', 'star', 'flake', 'mandarin', 'fish', 'cuke'];
export const WISH_MAX = 200;
export const GIFTS = [0, 10, 25, 50, 100]; // рофланов под ёлку
export const treeId = (owner, from, year = TREE.year) => `tree:${year}:${owner}:${from}`;
const NO_TREE = 'Ёлки тут нет.';

// что сейчас с ёлкой: off — её нет (не сезон), open — вешают, lock — последняя минута года, ny — Новый год наступил
export function treePhase(now = Date.now()) {
  const d = dayKey(now, TREE.tz);
  if (d < TREE.from || d > TREE.to) return 'off';
  return now >= TREE.ny ? 'ny' : now >= lockAt() ? 'lock' : 'open';
}
const closed = (phase) => (phase === 'off' ? [404, NO_TREE] : [409, phase === 'lock' ? 'До Нового года меньше минуты — ёлку уже не трогаем.' : 'Новый год уже наступил: игрушки на ёлке не меняются.']);

// пожелание — одной строкой: без управляющих и невидимых символов, пробелы подряд — один
export const cleanWish = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F​-‏‪-‮⁠-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim();
const lenOf = (s) => [...s].length;

// ---------- таблица ----------
const ready = new WeakSet();
export async function ensureTree(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // игрушка from_id на ёлке owner_id в год year: вид, пожелание, подарок (рофланов), at — когда повесил впервые (место на ёлке)
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS tree_toys (owner_id TEXT NOT NULL, from_id TEXT NOT NULL, year INTEGER NOT NULL, toy TEXT NOT NULL,
      wish TEXT NOT NULL DEFAULT '', gift INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, upd INTEGER NOT NULL, PRIMARY KEY (owner_id, from_id, year))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS tree_toys_from ON tree_toys(from_id)'),
  ]);
  ready.add(env.DB);
}

// чья ёлка: своя или друга (принятая дружба, друг не заблокирован)
async function access(env, me, owner) {
  owner = String(owner || '') || me;
  if (owner === me) return { owner, mine: true };
  if (owner.length > 64) return { err: [404, NO_TREE] };
  const [a, b] = me < owner ? [me, owner] : [owner, me];
  const fr = await env.DB.prepare("SELECT COALESCE(u.banned, 0) AS banned FROM friendships f JOIN users u ON u.id = ?3 WHERE f.a = ?1 AND f.b = ?2 AND f.status = 'accepted'")
    .bind(a, b, owner).first();
  if (!fr) return { err: [403, 'Ёлку видят только друзья.'] };
  if (+fr.banned) return { err: [404, NO_TREE] };
  return { owner, mine: false };
}

// что видно: все игрушки (кто повесил, вид, есть ли подарок) в порядке, в каком их повесили; пожелание и сумму — своей
// игрушки, а хозяину после Нового года — всех. wallet — ещё и баланс (для окна «повесить игрушку» у друга)
export async function treeState(env, me, owner, now = Date.now(), { wallet = false } = {}) {
  const phase = treePhase(now);
  if (phase === 'off') return { phase };
  const acc = await access(env, me, owner);
  if (acc.err) return acc;
  await ensureTree(env);
  const open = phase === 'ny';
  const { results } = await env.DB.prepare(`SELECT t.from_id, t.toy, t.wish, t.gift, u.username, u.uname FROM tree_toys t JOIN users u ON u.id = t.from_id
    WHERE t.owner_id = ? AND t.year = ? AND COALESCE(u.banned, 0) = 0 ORDER BY t.at, t.from_id`).bind(acc.owner, TREE.year).all();
  const toys = (results || []).map((r) => {
    const own = r.from_id === me;
    const t = { id: r.from_id, name: r.username || '', handle: r.uname || '', toy: TOYS.includes(r.toy) ? r.toy : TOYS[0], gift: +r.gift > 0, me: own };
    if (own || (acc.mine && open)) { t.wish = r.wish || ''; t.amount = +r.gift || 0; }
    return t;
  });
  const out = { phase, mine: acc.mine, ny: TREE.ny, lock: lockAt(), toys, toyIds: TOYS, wishMax: WISH_MAX, gifts: GIFTS };
  if (wallet && !acc.mine && phase === 'open') out.balance = Math.max(0, (await shopState(env, me, now)).balance);
  return out;
}

// повесить игрушку или поменять её: { toy, wish, gift }. Подарок — строка журнала (списание при нехватке не пишется),
// игрушка и письмо — только если строка журнала теперь ровно на этот подарок (или подарка нет): всё одной пачкой
export async function hang(env, me, owner, b = {}, now = Date.now()) {
  const phase = treePhase(now);
  if (phase !== 'open') return { err: closed(phase) };
  const acc = await access(env, me, owner);
  if (acc.err) return acc;
  if (acc.mine) return { err: [400, 'На свою ёлку игрушки вешают друзья.'] };
  const toy = String(b.toy || '');
  if (!TOYS.includes(toy)) return { err: [400, 'Выбери игрушку.'] };
  const wish = cleanWish(b.wish);
  if (lenOf(wish) > WISH_MAX) return { err: [400, `Пожелание — не длиннее ${WISH_MAX} знаков.`] };
  const gift = Number(b.gift) || 0;
  if (!GIFTS.includes(gift)) return { err: [400, 'Такого подарка нет.'] };
  await ensureLevels(env);
  await ensureShop(env);
  await ensureTree(env);
  const id = treeId(acc.owner, me);
  const who = await env.DB.prepare('SELECT username, uname FROM users WHERE id = ?').bind(me).first();
  const name = who ? (who.uname ? '@' + who.uname : who.username || '') : '';
  const earned = gift > 0 ? (await shopState(env, me, now)).earned.total : 0;
  await env.DB.batch([
    gift > 0
      // хватает ли: заработанное + журнал без этого подарка >= новая сумма. Строка одна на подарок: поменял сумму — она та же
      ? env.DB.prepare(`INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, NULL, -?3, 'tree', 'Подарок под ёлку', ?4, ?5
          WHERE ?6 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2 AND id != ?1), 0) >= ?3
          ON CONFLICT(id) DO UPDATE SET delta = excluded.delta, at = excluded.at`).bind(id, me, gift, acc.owner, now, earned)
      : env.DB.prepare('DELETE FROM shop_log WHERE id = ? AND user_id = ?').bind(id, me),
    env.DB.prepare(`INSERT INTO tree_toys (owner_id, from_id, year, toy, wish, gift, at, upd) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
        WHERE ?6 = 0 OR EXISTS (SELECT 1 FROM shop_log WHERE id = ?8 AND user_id = ?2 AND delta = -?6)
        ON CONFLICT(owner_id, from_id, year) DO UPDATE SET toy = excluded.toy, wish = excluded.wish, gift = excluded.gift, upd = excluded.upd`)
      .bind(acc.owner, me, TREE.year, toy, wish, gift, now, id),
    // письмо к Новому году: есть пожелание или подарок — письмо, нет ни того ни другого — письма нет
    env.DB.prepare(`INSERT INTO gifts (id, to_id, kind, title, body, xp, at, until, by_id) SELECT ?1, t.owner_id, 'tree', CASE WHEN t.gift > 0 THEN ?5 ELSE ?4 END, t.wish, t.gift, ?6, NULL, t.from_id
        FROM tree_toys t WHERE t.owner_id = ?2 AND t.from_id = ?3 AND t.year = ?7 AND (t.wish != '' OR t.gift > 0)
        ON CONFLICT(id) DO UPDATE SET title = excluded.title, body = excluded.body, xp = excluded.xp`)
      .bind(id, acc.owner, me, `Пожелание с ёлки от ${name}`, `Подарок с ёлки от ${name}`, TREE.ny, TREE.year),
    env.DB.prepare(`DELETE FROM gifts WHERE id = ?1 AND kind = 'tree' AND NOT EXISTS (SELECT 1 FROM tree_toys t WHERE t.owner_id = ?2 AND t.from_id = ?3 AND t.year = ?4 AND (t.wish != '' OR t.gift > 0))`)
      .bind(id, acc.owner, me, TREE.year),
  ]);
  const got = await env.DB.prepare('SELECT toy, wish, gift FROM tree_toys WHERE owner_id = ? AND from_id = ? AND year = ?').bind(acc.owner, me, TREE.year).first();
  const state = await treeState(env, me, acc.owner, now, { wallet: true });
  if (got && got.toy === toy && got.wish === wish && +got.gift === gift) return { ok: true, state };
  // не записалось: на такой подарок не хватило рофланов (то, что уже лежит под ёлкой, можно переложить)
  const can = (state.balance || 0) + (got ? +got.gift || 0 : 0);
  return { err: [409, `Не хватает рофланов: на подарок есть ${can}.`], state };
}

// убрать игрушку (вместе с подарком — рофланы вернутся дарителю — и письмом): даритель снимает свою, хозяин — любую
async function unhang(env, owner, from) {
  await ensureLevels(env);
  await ensureShop(env);
  await ensureTree(env);
  const id = treeId(owner, from);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM shop_log WHERE id = ? AND user_id = ? AND reason = 'tree'").bind(id, from),
    env.DB.prepare('DELETE FROM tree_toys WHERE owner_id = ? AND from_id = ? AND year = ?').bind(owner, from, TREE.year),
    env.DB.prepare("DELETE FROM gifts WHERE id = ? AND kind = 'tree'").bind(id),
  ]);
}
// даритель снимает свою игрушку. Дружба не нужна: снять своё можно, даже если вас уже не связывает дружба
export async function take(env, me, owner, now = Date.now()) {
  const phase = treePhase(now);
  if (phase !== 'open') return { err: closed(phase) };
  owner = String(owner || '');
  if (!owner || owner === me || owner.length > 64) return { err: [400, 'Своя игрушка бывает только на чужой ёлке.'] };
  await unhang(env, owner, me);
  const state = await treeState(env, me, owner, now, { wallet: true });
  return state.err ? { ok: true, state: { phase, toys: [] } } : { ok: true, state };
}
// хозяин снимает чью-то игрушку со своей ёлки
export async function drop(env, me, from, now = Date.now()) {
  const phase = treePhase(now);
  if (phase !== 'open') return { err: closed(phase) };
  from = String(from || '');
  if (!from || from === me || from.length > 64) return { err: [400, 'Нет такой игрушки.'] };
  await unhang(env, me, from);
  return { ok: true, state: await treeState(env, me, me, now) };
}
// дружба кончилась (POST /friends/remove): игрушки друг у друга снимаются, подарки возвращаются дарителям. Бывший друг
// ёлку уже не видит и сам снять игрушку не может — без этого его рофланы и пожелание ушли бы тому, с кем он раздружился.
// С последней минуты года ёлку не трогаем, как и везде: письмо могли уже забрать. Уровни выключены (LEVELS = "0") — ёлки
// нет, и таблицы уровней и магазина отсюда не создаются
export async function unfriended(env, a, b, now = Date.now()) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a === b || levelsMode(env) === 'off' || treePhase(now) !== 'open') return false;
  await unhang(env, a, b);
  await unhang(env, b, a);
  return true;
}

export function makeTreeRoutes(h) {
  const { json, fail } = h;
  // открыто там же, где магазин и уровни: при LEVELS = "admins" — только админам (подарки — рофланы, письма — «Почта»)
  const gate = async (env, me) => levelsMode(env) === 'all' || (levelsMode(env) === 'admins' && !!(h.adminCandidate(me, env) || (await h.isAdmin(env, me))));
  const answer = (r) => (r.err ? json({ error: r.err[1], ...(r.state ? { state: r.state } : {}) }, r.err[0]) : json({ ok: true, ...r.state }));
  return {
    // ёлка: ?id= — друга (без id — своя), &wallet=1 — ещё баланс → { phase, mine, ny, lock, toys, toyIds, wishMax, gifts[, balance] }
    async 'GET /tree'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ phase: 'off' });
      const q = new URL(request.url).searchParams;
      const r = await treeState(env, me.id, q.get('id') || me.id, Date.now(), { wallet: q.get('wallet') === '1' });
      return r.err ? json({ error: r.err[1] }, r.err[0]) : json(r);
    },
    // { act: 'hang', id — чья ёлка, toy, wish, gift } | { act: 'take', id } — снять свою | { act: 'drop', from } — хозяин снимает чужую
    async 'POST /tree'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, NO_TREE);
      if (h.burst && h.burst('tree:' + me.id, 20, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      if (b.act === 'hang') return answer(await hang(env, me.id, b.id, b));
      if (b.act === 'take') return answer(await take(env, me.id, b.id));
      if (b.act === 'drop') return answer(await drop(env, me.id, b.from));
      return fail(400, 'Неизвестное действие.');
    },
  };
}
