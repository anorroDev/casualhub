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
    // новости хозяину: kind 'pet' (n — сколько раз за день) или 'treat' (food — что принёс)
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_news (owner_id TEXT NOT NULL, from_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, food TEXT, '
      + 'n INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, PRIMARY KEY (owner_id, from_id, kind, day))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS vasyan_news_from ON vasyan_news(from_id)'),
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
async function stateOf(env, me, owner, now) {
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
  };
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

// новости хозяину — один раз (чтение и удаление — одной пачкой): [{ id, name, handle, pets, treats: [еда] }],
// гости — в порядке первого визита, угощения — по дням
export async function takeNews(env, owner, now = Date.now()) {
  await ensureVisit(env);
  const [rows] = await env.DB.batch([
    env.DB.prepare(`SELECT n.from_id AS id, n.kind, n.food, n.n, u.username, u.uname FROM vasyan_news n JOIN users u ON u.id = n.from_id
      WHERE n.owner_id = ?1 AND n.at >= ?2 AND COALESCE(u.banned, 0) = 0 ORDER BY n.day, n.at`).bind(owner, now - NEWS_DAYS * 864e5),
    env.DB.prepare('DELETE FROM vasyan_news WHERE owner_id = ?').bind(owner),
  ]);
  const by = new Map();
  for (const r of rows.results || []) {
    const g = by.get(r.id) || { id: r.id, name: r.username || '', handle: r.uname || '', pets: 0, treats: [] };
    if (r.kind === 'pet') g.pets += +r.n || 0;
    else if (r.kind === 'treat' && TREATS.includes(r.food)) g.treats.push(r.food);
    by.set(r.id, g);
  }
  return [...by.values()];
}

export function makeVasyanVisitRoutes(h) {
  const { json, fail } = h;
  // открыто там же, где магазин и уровни: при LEVELS = "admins" — только админам
  const gate = async (env, me) => levelsMode(env) === 'all' || (levelsMode(env) === 'admins' && !!(h.adminCandidate(me, env) || (await h.isAdmin(env, me))));
  const answer = (r) => (r.err
    ? json({ error: r.err[1], ...(r.petIn != null ? { petIn: r.petIn } : {}) }, r.err[0])
    : json({ ok: true, ...(r.counted != null ? { counted: r.counted } : {}), ...(r.food ? { food: r.food } : {}), ...r.state }));
  return {
    // Васян друга: ?id= → { has, skin, outfit, bond, pets, petMax, petIn, gap, treat: { food, done } } (has: false — Васяна нет)
    async 'GET /vasyan/visit'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ has: false });
      const r = await visitState(env, me.id, new URL(request.url).searchParams.get('id'));
      return r.err ? json({ error: r.err[1] }, r.err[0]) : json(r);
    },
    // погладить или угостить: { id — друг, act: 'pet' | 'treat' } → то же, что GET, и counted (отношения выросли) или food
    async 'POST /vasyan/visit'({ env, request, me }) {
      if (!(await gate(env, me))) return fail(404, NOT_HERE.err[1]);
      if (h.burst && h.burst('vvisit:' + me.id, 30, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      if (b.act !== 'pet' && b.act !== 'treat') return fail(400, 'Неизвестное действие.');
      return answer(b.act === 'pet' ? await pet(env, me.id, b.id) : await treat(env, me.id, b.id));
    },
    // хозяин: что надето на Васяне { skin, outfit } (vasyan.js присылает, когда поменялось)
    async 'POST /vasyan/look'({ env, request, me }) {
      if (!(await gate(env, me))) return json({ ok: true });
      if (h.burst && h.burst('vlook:' + me.id, 20, 60e3)) return fail(429, 'Слишком часто. Подожди минуту.');
      const b = await h.readBody(request);
      return json({ ok: true, ...(await setLook(env, me.id, b.skin, b.outfit)) });
    },
    // хозяин: новости о гостях — один раз ({ guests: [...] }, takeNews)
    async 'POST /vasyan/guests'({ env, me }) {
      if (!(await gate(env, me))) return json({ guests: [] });
      return json({ guests: await takeNews(env, me.id) });
    },
  };
}
