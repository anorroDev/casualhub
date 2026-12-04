// Казуал Хаб: «Васян в гостях» — Васян друга в его профиле (страница — /vasyan-visit.js: котик сидит на баннере профиля).
// Гость гладит его («Погладить», пауза PET_GAP) и раз в день угощает («Угостить»: угощение дня у каждого гостя своё —
// treatOf). Отношения Васяна к гостю — на сервере: vasyan_guests.bond 0–100 (пять сердечек, ступени — как у хозяина:
// «Сторонится» … «Обожает»), растут от поглаживаний (не больше PET_DAY раз за день) и от угощения.
// В гости — только к другу (принятая дружба), у которого Васян есть сейчас: vasyanNow в shop.js — то же правило, что
// в магазине и /levels/me; заблокированного и ушедшего Васяна нет. Хозяину — новости (vasyan_news, строка на гостя,
// вид и день): его vasyan.js забирает их (POST /vasyan/guests → takeNews, один раз) и показывает надпись над котиком
// «@ник гладил Васяна», а угощение — кусочком еды у миски. Новости старше NEWS_DAYS не показываются.
// Окрас и наряд Васяна живут в браузере хозяина (casualhub.vasyan.v1): его vasyan.js присылает надетое
// (POST /vasyan/look → setLook), сервер оставляет только своё — бесплатное или купленное (shop_owned).
// День — по Киеву. Папка _lib не становится адресом сайта.
import { dayKey, levelsMode } from './levels.js';
import { FOODS, itemOf, vasyanNow, ensureShop } from './shop.js';

export const VISIT_TZ = 'Europe/Kiev';
export const PET_GAP = 30e3; // пауза между поглаживаниями одного гостя
export const PET_DAY = 5; // поглаживаний за день, от которых растут отношения (гладить можно и дальше)
export const PET_BOND = 2; // за поглаживание
export const TREAT_BOND = 5; // за угощение
const BOND_MAX = 100;
const NEWS_DAYS = 14;
// угощение — любая еда Васяна (id общие с vasyan.js), даже та, что у хозяина ещё не открыта
export const TREATS = FOODS.map((f) => f.id.replace(/^vasyan\.food\./, ''));

// угощение дня: одно и то же весь день у этого гостя для этого Васяна
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const treatOf = (from, owner, day) => TREATS[hash(`${from}:${owner}:${day}`) % TREATS.length];

// ---------- таблицы ----------
const ready = new WeakSet();
export async function ensureVisit(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    // надетое на Васяне хозяина (присылает его vasyan.js)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_look (user_id TEXT PRIMARY KEY, skin TEXT NOT NULL, outfit TEXT NOT NULL, at INTEGER NOT NULL)'),
    // отношения Васяна owner_id к гостю from_id; pets — поглаживаний за день pet_day (все, не только засчитанные);
    // pet_tag — метка последнего засчитанного запроса «Погладить» (по ней новость хозяину пишет только он)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_guests (owner_id TEXT NOT NULL, from_id TEXT NOT NULL, bond INTEGER NOT NULL DEFAULT 0, pet_day TEXT, '
      + 'pets INTEGER NOT NULL DEFAULT 0, pet_at INTEGER NOT NULL DEFAULT 0, pet_tag TEXT, treat_day TEXT, treat_at INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (owner_id, from_id))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS vasyan_guests_from ON vasyan_guests(from_id)'),
    // новости хозяину: kind 'pet' (n — сколько раз за день), 'treat' (food — что принёс) или 'pal' (Васян гостя приходил
    // к его Васяну: food — что делали в последний раз: play, share, groom или walk — пришёл сам)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_news (owner_id TEXT NOT NULL, from_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, food TEXT, '
      + 'n INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, PRIMARY KEY (owner_id, from_id, kind, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS vasyan_news_from ON vasyan_news(from_id)'),
    // кошачья дружба: Васяны хозяев a и b (a < b), bond 0–100; *_day — когда сегодня уже играли, ели вместе, умывали друг друга
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_pals (a TEXT NOT NULL, b TEXT NOT NULL, bond INTEGER NOT NULL DEFAULT 0, play_day TEXT, share_day TEXT, groom_day TEXT, meets INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (a, b))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS vasyan_pals_b ON vasyan_pals(b)'),
    // Васян сам ходил в гости: последний день и к кому (раз в день)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_walks (user_id TEXT PRIMARY KEY, day TEXT NOT NULL, to_id TEXT, at INTEGER NOT NULL)'),
  ]);
  ready.add(env.DB);
}

// к кому в гости: друг (принятая дружба) с Васяном. none — Васяна нет (не было, ушёл, хозяин заблокирован)
async function host(env, me, owner) {
  owner = String(owner || '');
  if (!owner || owner === me) return { err: [400, 'Это твой Васян: он гуляет у тебя внизу экрана.'] };
  const [a, b] = me < owner ? [me, owner] : [owner, me];
  const fr = await env.DB.prepare("SELECT COALESCE(u.banned, 0) AS banned FROM friendships f JOIN users u ON u.id = ?3 WHERE f.a = ?1 AND f.b = ?2 AND f.status = 'accepted'")
    .bind(a, b, owner).first();
  if (!fr) return { err: [403, 'Васяна можно гладить только у друзей.'] };
  if (+fr.banned || !(await vasyanNow(env, owner))) return { none: true };
  await ensureVisit(env);
  return { ok: true };
}

// что видит гость: окрас и наряд, отношения к нему, сколько раз сегодня погладил, когда можно снова, угощение дня
async function stateOf(env, me, owner, now, mine) {
  const day = dayKey(now, VISIT_TZ);
  const [look, row] = await env.DB.batch([
    env.DB.prepare('SELECT skin, outfit FROM vasyan_look WHERE user_id = ?').bind(owner),
    env.DB.prepare('SELECT bond, pet_day, pets, pet_at, treat_day FROM vasyan_guests WHERE owner_id = ? AND from_id = ?').bind(owner, me),
  ]);
  const l = (look.results || [])[0] || {}, r = (row.results || [])[0] || {};
  return {
    has: true, skin: l.skin || 'classic', outfit: l.outfit || 'none',
    bond: +r.bond || 0, pets: r.pet_day === day ? Math.min(PET_DAY, +r.pets || 0) : 0, petMax: PET_DAY,
    petIn: Math.max(0, (+r.pet_at || 0) + PET_GAP - now), gap: PET_GAP,
    treat: { food: treatOf(me, owner, day), done: r.treat_day === day },
    pal: await palOf(env, me, owner, now, mine),
  };
}

// ---------- кошачья дружба: мой Васян и Васяны друзей ----------
// Встречи — в профиле друга (vasyan-visit.js): мой Васян приходит на баннер к его Васяну, и они играют, едят вместе или
// умывают друг друга — каждое раз в день на пару (PAL_ACTS: насколько растёт дружба). Сами по себе — vasyan.js хозяина
// иногда уводит Васяна в гости к Васяну случайного друга (POST /vasyan/pals/walk, раз в день, PAL_WALK). Дружба котов —
// vasyan_pals.bond 0–100 (пара хозяев a < b, как в friendships), ступени — PAL. Хозяину того Васяна — новость
// «Васян @ника приходил в гости» (vasyan_news, kind 'pal'). Нужно, чтобы Васян был у обоих (vasyanNow) и дружба принята
export const PAL = [[0, 'Шипят друг на друга'], [20, 'Присматриваются'], [40, 'Приятели'], [60, 'Друзья'], [80, 'Не разлей вода']];
export const PAL_ACTS = { play: 6, share: 5, groom: 4 };
export const PAL_WALK = 3;
export const palLevel = (v) => PAL.reduce((k, [min], i) => (v >= min ? i : k), 0);
const pairOf = (x, y) => (x < y ? [x, y] : [y, x]);
// дружба моего Васяна с Васяном owner: есть ли у меня Васян, насколько дружат, что сегодня уже делали
async function palOf(env, me, owner, now, mine) {
  if (!(mine == null ? await vasyanNow(env, me) : mine)) return { mine: false }; // mine — если уже знаем: не спрашивать базу дважды
  const [a, b] = pairOf(me, owner), day = dayKey(now, VISIT_TZ);
  const r = (await env.DB.prepare('SELECT bond, play_day, share_day, groom_day FROM vasyan_pals WHERE a = ? AND b = ?').bind(a, b).first()) || {};
  const bond = +r.bond || 0;
  const level = palLevel(bond);
  return { mine: true, bond, level, name: PAL[level][1], done: { play: r.play_day === day, share: r.share_day === day, groom: r.groom_day === day } };
}
// встреча в профиле друга: act — play | share | groom, раз в день на пару (условие — в самой записи: два запроса разом не
// пройдут оба); хозяину того Васяна — новость (пишется, только если запись пройдёт)
export async function palAct(env, me, owner, act, now = Date.now()) {
  if (!Object.prototype.hasOwnProperty.call(PAL_ACTS, act)) return { err: [400, 'Неизвестное действие.'] };
  const h = await host(env, me, owner);
  if (h.err) return h;
  if (h.none) return NOT_HERE;
  if (!(await vasyanNow(env, me))) return { err: [403, 'Знакомить некого: у тебя нет Васяна.'] };
  const day = dayKey(now, VISIT_TZ), [a, b] = pairOf(me, owner), col = act + '_day';
  // новость стоит в пачке первой и с тем же условием, что запись («сегодня ещё не делали»): пачка — одна транзакция,
  // поэтому новость есть ровно тогда, когда запись пройдёт. Проверять после записи по времени нельзя: отказанный запрос
  // в ту же миллисекунду (повтор или встречный — от хозяина того Васяна) нашёл бы чужую запись и написал вторую новость
  const [, done] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO vasyan_news (owner_id, from_id, kind, day, food, n, at) SELECT ?1, ?2, 'pal', ?3, ?4, 1, ?5
      WHERE NOT EXISTS (SELECT 1 FROM vasyan_pals WHERE a = ?6 AND b = ?7 AND ${col} = ?3)
      ON CONFLICT(owner_id, from_id, kind, day) DO UPDATE SET n = n + 1, food = excluded.food, at = ?5`).bind(owner, me, day, act, now, a, b),
    env.DB.prepare(`INSERT INTO vasyan_pals (a, b, bond, ${col}, meets, at) VALUES (?1, ?2, ?3, ?4, 1, ?5)
      ON CONFLICT(a, b) DO UPDATE SET bond = MIN(${BOND_MAX}, bond + ?3), ${col} = ?4, meets = meets + 1, at = ?5
      WHERE vasyan_pals.${col} IS NULL OR vasyan_pals.${col} != ?4 RETURNING bond`).bind(a, b, PAL_ACTS[act], day, now),
    dropOld(env, owner, now),
  ]);
  const state = await stateOf(env, me, owner, now, true); // Васян у меня есть — проверили выше
  if (!(done.results || []).length) return { err: [409, 'Сегодня они это уже делали. Приходите завтра.'], state };
  return { ok: true, act, state };
}
// Васян сам пошёл в гости (vasyan.js хозяина, раз в день): к Васяну случайного друга, у которого Васян есть сейчас.
// Ответ — { ok, friend: { id, name, handle }, bond, level } или { ok: false } (сегодня уже ходил, идти не к кому)
export async function palWalk(env, me, now = Date.now()) {
  if (!(await vasyanNow(env, me))) return { ok: false, none: true };
  await ensureVisit(env);
  const day = dayKey(now, VISIT_TZ);
  const was = await env.DB.prepare('SELECT day FROM vasyan_walks WHERE user_id = ?').bind(me).first();
  if (was && was.day === day) return { ok: false, already: true };
  const { results } = await env.DB.prepare(`SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AS id FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
    WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0 ORDER BY RANDOM() LIMIT 8`).bind(me).all();
  let to = null;
  for (const r of results || []) if (await vasyanNow(env, r.id)) { to = r.id; break; }
  if (!to) return { ok: false, none: true };
  const [a, b] = pairOf(me, to);
  // дружба и новость — до записи о походе и с её же условием («сегодня ещё не ходил»): пачка — одна транзакция, и второй
  // запрос в ту же миллисекунду (две вкладки, два устройства) не прибавит дружбу и не напишет новость ещё раз
  const [, , w] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO vasyan_pals (a, b, bond, meets, at) SELECT ?1, ?2, ?3, 1, ?4 WHERE NOT EXISTS (SELECT 1 FROM vasyan_walks WHERE user_id = ?5 AND day = ?6)
      ON CONFLICT(a, b) DO UPDATE SET bond = MIN(${BOND_MAX}, bond + ?3), meets = meets + 1, at = ?4`).bind(a, b, PAL_WALK, now, me, day),
    env.DB.prepare(`INSERT INTO vasyan_news (owner_id, from_id, kind, day, food, n, at) SELECT ?1, ?2, 'pal', ?3, 'walk', 1, ?4
      WHERE NOT EXISTS (SELECT 1 FROM vasyan_walks WHERE user_id = ?2 AND day = ?3)
      ON CONFLICT(owner_id, from_id, kind, day) DO UPDATE SET n = n + 1, food = excluded.food, at = ?4`).bind(to, me, day, now),
    env.DB.prepare('INSERT INTO vasyan_walks (user_id, day, to_id, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET day = ?2, to_id = ?3, at = ?4 WHERE vasyan_walks.day != ?2 RETURNING to_id')
      .bind(me, day, to, now),
    dropOld(env, to, now),
  ]);
  if (!(w.results || []).length) return { ok: false, already: true };
  const [u, p] = await env.DB.batch([
    env.DB.prepare('SELECT username, uname FROM users WHERE id = ?').bind(to),
    env.DB.prepare('SELECT bond FROM vasyan_pals WHERE a = ? AND b = ?').bind(a, b),
  ]);
  const ur = (u.results || [])[0] || {}, bond = +(((p.results || [])[0] || {}).bond) || 0;
  return { ok: true, friend: { id: to, name: ur.username || '', handle: ur.uname || '' }, bond, level: palLevel(bond) };
}
// с кем дружит мой Васян: друзья (принятая дружба), с чьими Васянами уже встречался, — от самых близких, до 10
export async function palsOf(env, me) {
  await ensureVisit(env);
  const { results } = await env.DB.prepare(`SELECT CASE WHEN p.a = ?1 THEN p.b ELSE p.a END AS id, p.bond, u.username, u.uname FROM vasyan_pals p
    JOIN users u ON u.id = CASE WHEN p.a = ?1 THEN p.b ELSE p.a END
    WHERE (p.a = ?1 OR p.b = ?1) AND COALESCE(u.banned, 0) = 0 AND EXISTS (SELECT 1 FROM friendships f WHERE f.a = p.a AND f.b = p.b AND f.status = 'accepted')
    ORDER BY p.bond DESC, p.at DESC LIMIT 10`).bind(me).all();
  return (results || []).map((r) => ({ id: r.id, name: r.username || '', handle: r.uname || '', bond: +r.bond || 0, level: palLevel(+r.bond || 0) }));
}

export async function visitState(env, me, owner, now = Date.now()) {
  const h = await host(env, me, owner);
  if (h.err) return h;
  if (h.none) return { has: false };
  return stateOf(env, me, owner, now);
}

const NOT_HERE = { err: [404, 'Васяна тут нет.'] };
// старые новости этого хозяина — прочь (он давно не заходил)
const dropOld = (env, owner, now) => env.DB.prepare('DELETE FROM vasyan_news WHERE owner_id = ? AND at < ?').bind(owner, now - NEWS_DAYS * 864e5);

// погладить: не чаще раза в PET_GAP (условие — в самой записи: два запроса разом не пройдут оба), отношения растут
// за первые PET_DAY раз за день. Хозяину — +1 к «гладил» за этот день: новость пишется, только если запись прошла
// с меткой этого запроса (по времени нельзя — второй запрос в ту же миллисекунду её бы тоже нашёл)
export async function pet(env, me, owner, now = Date.now()) {
  const h = await host(env, me, owner);
  if (h.err) return h;
  if (h.none) return NOT_HERE;
  const day = dayKey(now, VISIT_TZ), tag = crypto.randomUUID();
  const [done] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO vasyan_guests (owner_id, from_id, bond, pet_day, pets, pet_at, pet_tag, at) VALUES (?1, ?2, ?5, ?3, 1, ?4, ?8, ?4)
      ON CONFLICT(owner_id, from_id) DO UPDATE SET bond = MIN(${BOND_MAX}, bond + CASE WHEN pet_day = ?3 AND pets >= ?6 THEN 0 ELSE ?5 END),
        pets = CASE WHEN pet_day = ?3 THEN pets + 1 ELSE 1 END, pet_day = ?3, pet_at = ?4, pet_tag = ?8, at = ?4
      WHERE vasyan_guests.pet_at <= ?4 - ?7 RETURNING pets`).bind(owner, me, day, now, PET_BOND, PET_DAY, PET_GAP, tag),
    env.DB.prepare(`INSERT INTO vasyan_news (owner_id, from_id, kind, day, n, at) SELECT ?1, ?2, 'pet', ?3, 1, ?4
      WHERE EXISTS (SELECT 1 FROM vasyan_guests WHERE owner_id = ?1 AND from_id = ?2 AND pet_tag = ?5)
      ON CONFLICT(owner_id, from_id, kind, day) DO UPDATE SET n = n + 1, at = ?4`).bind(owner, me, day, now, tag),
    dropOld(env, owner, now),
  ]);
  const row = (done.results || [])[0];
  const state = await stateOf(env, me, owner, now);
  if (!row) return { err: [429, 'Васян ещё мурчит от прошлого раза. Погладь чуть позже.'], petIn: state.petIn, state };
  return { ok: true, counted: +row.pets <= PET_DAY, state };
}

// угостить: раз в день (тоже условием в записи), угощение дня — treatOf. Хозяину — что принёс (кусочек у миски)
export async function treat(env, me, owner, now = Date.now()) {
  const h = await host(env, me, owner);
  if (h.err) return h;
  if (h.none) return NOT_HERE;
  const day = dayKey(now, VISIT_TZ), food = treatOf(me, owner, day);
  const [done] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO vasyan_guests (owner_id, from_id, bond, treat_day, treat_at, at) VALUES (?1, ?2, ?5, ?3, ?4, ?4)
      ON CONFLICT(owner_id, from_id) DO UPDATE SET bond = MIN(${BOND_MAX}, bond + ?5), treat_day = ?3, treat_at = ?4, at = ?4
      WHERE vasyan_guests.treat_day IS NULL OR vasyan_guests.treat_day != ?3 RETURNING bond`).bind(owner, me, day, now, TREAT_BOND),
    env.DB.prepare(`INSERT OR IGNORE INTO vasyan_news (owner_id, from_id, kind, day, food, n, at) SELECT ?1, ?2, 'treat', ?3, ?5, 1, ?4
      WHERE EXISTS (SELECT 1 FROM vasyan_guests WHERE owner_id = ?1 AND from_id = ?2 AND treat_day = ?3 AND treat_at = ?4)`).bind(owner, me, day, now, food),
    dropOld(env, owner, now),
  ]);
  const state = await stateOf(env, me, owner, now);
  if (!(done.results || []).length) return { err: [409, 'Сегодня ты уже угощал Васяна. Приходи завтра.'], state };
  return { ok: true, food, state };
}

// надетое на Васяне хозяина: только своё (бесплатное или купленное), иначе — «Классика» без наряда
export async function setLook(env, uid, skin, outfit, now = Date.now()) {
  await ensureShop(env);
  await ensureVisit(env);
  const want = { skin: String(skin == null ? '' : skin).slice(0, 40), outfit: String(outfit == null ? '' : outfit).slice(0, 40) };
  const ids = { skin: 'vasyan.skin.' + want.skin, outfit: 'vasyan.outfit.' + want.outfit };
  const { results } = await env.DB.prepare('SELECT item FROM shop_owned WHERE user_id = ? AND item IN (?, ?)').bind(uid, ids.skin, ids.outfit).all();
  const mine = new Set((results || []).map((r) => r.item));
  const ok = (id) => { const it = itemOf(id); return !!it && (!it.price || mine.has(id)); };
  const out = { skin: ok(ids.skin) ? want.skin : 'classic', outfit: ok(ids.outfit) ? want.outfit : 'none' };
  await env.DB.prepare('INSERT INTO vasyan_look (user_id, skin, outfit, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET skin = ?2, outfit = ?3, at = ?4')
    .bind(uid, out.skin, out.outfit, now).run();
  return out;
}

// новости хозяину — один раз (чтение и удаление — одной пачкой): [{ id, name, handle, pets, treats: [еда], pals }],
// гости — в порядке первого визита, угощения — по дням; pals — сколько раз за эти дни его Васян приходил к моему
export async function takeNews(env, owner, now = Date.now()) {
  await ensureVisit(env);
  const [rows] = await env.DB.batch([
    env.DB.prepare(`SELECT n.from_id AS id, n.kind, n.food, n.n, u.username, u.uname FROM vasyan_news n JOIN users u ON u.id = n.from_id
      WHERE n.owner_id = ?1 AND n.at >= ?2 AND COALESCE(u.banned, 0) = 0 ORDER BY n.day, n.at`).bind(owner, now - NEWS_DAYS * 864e5),
    env.DB.prepare('DELETE FROM vasyan_news WHERE owner_id = ?').bind(owner),
  ]);
  const by = new Map();
  for (const r of rows.results || []) {
    const g = by.get(r.id) || { id: r.id, name: r.username || '', handle: r.uname || '', pets: 0, treats: [], pals: 0 };
    if (r.kind === 'pet') g.pets += +r.n || 0;
    else if (r.kind === 'treat' && TREATS.includes(r.food)) g.treats.push(r.food);
    else if (r.kind === 'pal') g.pals += +r.n || 0;
    by.set(r.id, g);
  }
  return [...by.values()];
}

export function makeVasyanVisitRoutes(h) {
  const { json, fail } = h;
  // открыто там же, где магазин и уровни: при LEVELS = "admins" — только админам
  const gate = async (env, me) => levelsMode(env) === 'all' || (levelsMode(env) === 'admins' && !!(h.adminCandidate(me, env) || (await h.isAdmin(env, me))));
  const answer = (r) => (r.err
    ? json({ error: r.err[1], ...(r.petIn != null ? { petIn: r.petIn } : {}), ...(r.state && r.state.pal ? { pal: r.state.pal } : {}) }, r.err[0])
    : json({ ok: true, ...(r.counted != null ? { counted: r.counted } : {}), ...(r.food ? { food: r.food } : {}), ...(r.act ? { act: r.act } : {}), ...r.state }));
  return {
    // Васян друга: ?id= → { has, skin, outfit, bond, pets, petMax, petIn, gap, treat: { food, done } } (has: false — Васяна нет)
    async 'GET /vasyan/visit'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ has: false });
      const r = await visitState(env, me.id, new URL(request.url).searchParams.get('id'));
      return r.err ? json({ error: r.err[1] }, r.err[0]) : json(r);
    },
    // погладить, угостить или встреча котов: { id — друг, act: 'pet' | 'treat' | 'play' | 'share' | 'groom' } → то же, что GET,
    // и counted (отношения выросли), food или act (что сделали коты)
    async 'POST /vasyan/visit'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, NOT_HERE.err[1]);
      if (h.burst && h.burst('vvisit:' + me.id, 30, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      if (b.act === 'pet') return answer(await pet(env, me.id, b.id));
      if (b.act === 'treat') return answer(await treat(env, me.id, b.id));
      if (Object.prototype.hasOwnProperty.call(PAL_ACTS, b.act)) return answer(await palAct(env, me.id, b.id, b.act));
      return fail(400, 'Неизвестное действие.');
    },
    // хозяин: что надето на Васяне { skin, outfit } (vasyan.js присылает, когда поменялось)
    async 'POST /vasyan/look'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ ok: true });
      if (h.burst && h.burst('vlook:' + me.id, 20, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      return json({ ok: true, ...(await setLook(env, me.id, b.skin, b.outfit)) });
    },
    // хозяин: Васян сам пошёл в гости к Васяну друга (раз в день) → { ok, friend, bond, level } или { ok: false }
    async 'POST /vasyan/pals/walk'({ env, me }) {
      if (!(await gate(env, me))) return json({ ok: false });
      if (h.burst && h.burst('vwalk:' + me.id, 6, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      return json(await palWalk(env, me.id));
    },
    // хозяин: с кем дружит его Васян → { pals: [{ id, name, handle, bond, level }] }
    async 'GET /vasyan/pals'({ env, me }) {
      if (!(await gate(env, me))) return json({ pals: [] });
      return json({ pals: await palsOf(env, me.id), levels: PAL.map(([min, name]) => ({ min, name })) });
    },
    // хозяин: новости о гостях — один раз ({ guests: [...] }, takeNews)
    async 'POST /vasyan/guests'({ env, me }) {
      if (!(await gate(env, me))) return json({ guests: [] });
      return json({ guests: await takeNews(env, me.id) });
    },
  };
}
