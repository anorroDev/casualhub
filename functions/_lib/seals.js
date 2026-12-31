// «Запечатанные конверты»: новая оценка «только для друзей» 48 часов не видна другу, пока он сам не оценил тот же тайтл
// (имя по nameKey + категория). «Всем» и «только я» не запечатываются, старые оценки тоже.
import { isScored, nameKey, kyivMidnight } from './levels.js';
import { readShelf } from './shelf.js';
import { ensureShop } from './shop.js';

export const SEAL_MS = 48 * 36e5, SEAL_REWARD = 3, SEAL_PER_DAY = 3, SEAL_CLOSE = 1, SEAL_SCANDAL = 5;
const OPENED_MS = 14 * 864e5;

const catKey = (r) => String(r.catName || r.catLabel || r.cat || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const titleOf = (r) => nameKey(r.name) + '|' + catKey(r);
const scored = (r) => !!r && !r.example && isScored(r) && !!nameKey(r.name);
const marks = (a) => a.map(() => '?').join(',');
const coverOf = (p) => (p && (p.remote || p.url) ? { remote: !!p.remote, url: typeof p.url === 'string' && /^(https?:\/\/|data:image\/|\/)/.test(p.url) ? p.url : '' } : null);

const ready = new WeakSet();
export async function ensureSeals(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS seals (owner_id TEXT NOT NULL, rid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (owner_id, rid))'),
    // k — тайтл: пара людей вскрывает один тайтл только раз, в какую бы сторону ни было
    env.DB.prepare('CREATE TABLE IF NOT EXISTS seal_opens (viewer_id TEXT NOT NULL, owner_id TEXT NOT NULL, rid TEXT NOT NULL, mine REAL NOT NULL, theirs REAL NOT NULL, at INTEGER NOT NULL, k TEXT NOT NULL, PRIMARY KEY (viewer_id, owner_id, rid))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS seal_opens_owner ON seal_opens(owner_id, at)'),
  ]);
  ready.add(env.DB);
}

// действующие печати: owner → Map(rid → когда запечатано)
// IN (…) кусками: у D1 не больше 100 параметров, а по запросу на человека не уложиться в 50 за вызов
async function inChunks(ids, query) {
  const out = [];
  for (let i = 0; i < ids.length; i += 90) out.push(...((await query(ids.slice(i, i + 90))) || []));
  return out;
}
const shelvesOf = async (env, ids) => new Map((await inChunks(ids, async (part) => (await env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (${marks(part)})`).bind(...part).all()).results))
  .map((row) => { try { return [row.user_id, readShelf(row).ratings]; } catch (e) { return [row.user_id, []]; } }));

async function sealsOf(env, owners, now) {
  const out = new Map();
  if (!owners.length) return out;
  await ensureSeals(env);
  const results = await inChunks(owners, async (part) => (await env.DB.prepare(`SELECT owner_id, rid, at FROM seals WHERE at > ? AND owner_id IN (${marks(part)})`).bind(now - SEAL_MS, ...part).all()).results);
  for (const x of results) {
    if (!out.has(x.owner_id)) out.set(x.owner_id, new Map());
    out.get(x.owner_id).set(x.rid, +x.at);
  }
  return out;
}

const shelfRatings = async (env, uid) => {
  try { return readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(uid).first()).ratings; } catch (e) { return []; }
};

// rid запечатанной оценки → до какого времени (треки запечатанного альбома — вместе с ним)
const untilOf = (seals, r) => {
  if (!r || r.vis === 'public' || r.vis === 'private') return 0;
  const at = seals.get(r.id) || (r.albumOf && seals.get(r.albumOf));
  return at ? at + SEAL_MS : 0;
};

function hide(r, until) {
  const o = { ...r, total: null, scores: [], fav: false, sealed: { until } };
  for (const k of ['note', 'pros', 'cons', 'tracks', 'skip']) delete o[k];
  return o;
}

// (owner, ratings) → те же оценки, но запечатанные для viewer — без баллов и отзыва
export async function sealReader(env, viewer, owners, now = Date.now()) {
  const seals = await sealsOf(env, owners.filter((id) => id !== viewer), now);
  const mine = seals.size ? new Set((await shelfRatings(env, viewer)).filter((r) => scored(r) && r.vis !== 'private').map(titleOf)) : null;
  return (owner, ratings) => {
    const s = owner !== viewer && seals.get(owner);
    if (!s) return ratings;
    return ratings.map((r) => {
      const until = untilOf(s, r);
      return until && !mine.has(titleOf(r)) ? hide(r, until) : r;
    });
  };
}

const friendsOf = async (env, uid) => (await env.DB.prepare(
  "SELECT u.id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0 LIMIT 90",
).bind(uid).all()).results || [];

// для напоминаний: сколько чужих конвертов у каждого из viewers вскроется само за within (двумя запросами на всех)
export async function sealsExpiring(env, viewers, now, within) {
  const out = new Map();
  if (!viewers.length) return out;
  await ensureSeals(env);
  const { results } = await env.DB.prepare(`SELECT v.id AS viewer, s.owner_id, s.rid, s.at FROM users v JOIN friendships f ON (f.a = v.id OR f.b = v.id) AND f.status = 'accepted'
    JOIN seals s ON s.owner_id = (CASE WHEN f.a = v.id THEN f.b ELSE f.a END)
    WHERE v.id IN (${marks(viewers)}) AND s.at > ? AND s.at <= ? AND NOT EXISTS (SELECT 1 FROM seal_opens o WHERE o.viewer_id = v.id AND o.owner_id = s.owner_id AND o.rid = s.rid) LIMIT 500`)
    .bind(...viewers, now - SEAL_MS, now - SEAL_MS + within).all();
  if (!(results || []).length) return out;
  const ids = [...new Set(results.flatMap((x) => [x.viewer, x.owner_id]))], shelves = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const r = await env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (${marks(part)})`).bind(...part).all();
    for (const row of r.results || []) shelves.set(row.user_id, readShelf(row).ratings);
  }
  const titles = new Map();
  for (const x of results) {
    const r = (shelves.get(x.owner_id) || []).find((v) => v && v.id === x.rid);
    if (!r || !untilOf(new Map([[x.rid, +x.at]]), r)) continue;
    if (!titles.has(x.viewer)) titles.set(x.viewer, new Set((shelves.get(x.viewer) || []).filter(scored).map(titleOf)));
    if (!titles.get(x.viewer).has(titleOf(r))) out.set(x.viewer, (out.get(x.viewer) || 0) + 1);
  }
  return out;
}

// запросы для пачки PUT /shelf: печати на новые оценки, вскрытия чужих и рофланы за совпадение
export async function sealWrites(env, uid, before, after, now = Date.now()) {
  await ensureSeals(env);
  const out = [];
  const old = new Map(before.map((r) => [r.id, r]));
  for (const r of after) {
    if (!scored(r) || r.vis === 'public' || r.vis === 'private') continue;
    const was = old.get(r.id);
    if (was ? isScored(was) : !(+new Date(r.createdAt || r.updatedAt || 0) > now - SEAL_MS)) continue;
    out.push(env.DB.prepare('INSERT OR IGNORE INTO seals (owner_id, rid, at) VALUES (?, ?, ?)').bind(uid, r.id, now));
  }
  // тайтлы, которые человек оценил только что; свой балл «только я» никому не показываем — и не вскрываем
  const had = new Set(before.filter(scored).map(titleOf));
  const fresh = new Map(after.filter((r) => scored(r) && !r.albumOf && r.vis !== 'private' && !had.has(titleOf(r))).map((r) => [titleOf(r), +r.total]));
  if (!fresh.size) return out;
  const ids = (await friendsOf(env, uid)).map((x) => x.id);
  const seals = await sealsOf(env, ids, now);
  if (!seals.size) return out;
  await ensureShop(env);
  const [y, m, d] = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/Kyiv' }).split('-').map(Number);
  const day = kyivMidnight(y, m - 1, d);
  const shelves = await shelvesOf(env, [...seals.keys()]);
  for (const [owner, s] of seals) {
    for (const r of shelves.get(owner) || []) {
      if (!scored(r) || r.albumOf || !untilOf(s, r)) continue;
      const k = titleOf(r);
      if (!fresh.has(k)) continue;
      const mine = fresh.get(k), theirs = +r.total;
      out.push(env.DB.prepare(
        'INSERT OR IGNORE INTO seal_opens (viewer_id, owner_id, rid, mine, theirs, at, k) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 '
        + 'WHERE NOT EXISTS (SELECT 1 FROM seal_opens WHERE k = ?7 AND ((viewer_id = ?1 AND owner_id = ?2) OR (viewer_id = ?2 AND owner_id = ?1)))',
      ).bind(uid, owner, r.id, mine, theirs, now, k));
      if (Math.abs(mine - theirs) > SEAL_CLOSE) continue;
      const pair = [uid, owner].sort().join(':');
      for (const who of [uid, owner]) {
        // только если вскрытие записано именно сейчас; не больше SEAL_PER_DAY наград в день
        out.push(env.DB.prepare(
          "INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, NULL, ?3, 'seal', 'Конверты сошлись', NULL, ?4 "
          + 'WHERE EXISTS (SELECT 1 FROM seal_opens WHERE viewer_id = ?5 AND owner_id = ?6 AND rid = ?7 AND at = ?4) '
          + "AND (SELECT COUNT(*) FROM shop_log WHERE user_id = ?2 AND reason = 'seal' AND at >= ?8) < ?9",
        ).bind(`seal:${pair}:${k}:${who}`, who, SEAL_REWARD, now, uid, owner, r.id, day, SEAL_PER_DAY));
      }
    }
  }
  return out;
}

// GET /seals: закрытые конверты друзей и вскрытые за две недели (в обе стороны)
export async function sealList(env, uid, now = Date.now()) {
  await ensureSeals(env);
  const friends = await friendsOf(env, uid);
  const people = new Map(friends.map((x) => [x.id, { id: x.id, username: x.username, handle: x.uname }]));
  const ids = [...people.keys()];
  const seals = await sealsOf(env, ids, now);
  const { results: rows } = await env.DB.prepare('SELECT * FROM seal_opens WHERE (viewer_id = ?1 OR owner_id = ?1) AND at > ?2 ORDER BY at DESC LIMIT 30').bind(uid, now - OPENED_MS).all();
  const others = (rows || []).flatMap((x) => [x.viewer_id, x.owner_id]);
  const shelves = await shelvesOf(env, [...new Set([...seals.keys(), ...others, ...(seals.size ? [uid] : [])])]);
  const shelf = (id) => shelves.get(id) || [];
  // награды за вскрытия — тоже одним запросом
  const keyOf = (x) => `seal:${[x.viewer_id, x.owner_id].sort().join(':')}:${x.k}:${uid}`;
  const paid = new Map();
  if ((rows || []).length && await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'shop_log'").first()) {
    for (const x of await inChunks(rows.map(keyOf), async (part) => (await env.DB.prepare(`SELECT id, delta FROM shop_log WHERE id IN (${marks(part)})`).bind(...part).all()).results)) paid.set(x.id, x.delta);
  }
  const mine = new Set(seals.size ? shelf(uid).filter((r) => scored(r) && r.vis !== 'private').map(titleOf) : []);
  const sealed = [];
  for (const [owner, s] of seals) {
    for (const r of shelf(owner)) {
      const until = untilOf(s, r);
      if (!until || !scored(r) || r.albumOf || mine.has(titleOf(r))) continue;
      sealed.push({ owner: people.get(owner), rid: r.id, title: String(r.name).slice(0, 120), cat: String(r.catLabel || r.catName || '').slice(0, 80), cover: coverOf(r.photo), until });
    }
  }
  const opened = [];
  for (const x of rows || []) {
    const by = x.viewer_id === uid ? 'me' : 'friend', other = by === 'me' ? x.owner_id : x.viewer_id;
    if (!people.has(other)) continue;
    const r = shelf(x.owner_id).find((v) => v && v.id === x.rid);
    if (!r || r.vis === 'private') continue;
    // вскрывший потом спрятал свою оценку — хозяину конверта её балл не показываем
    if (by === 'friend' && !shelf(other).some((v) => scored(v) && v.vis !== 'private' && titleOf(v) === x.k)) continue;
    opened.push({
      owner: people.get(other), by, rid: x.rid, title: String(r.name).slice(0, 120), cat: String(r.catLabel || r.catName || '').slice(0, 80), cover: coverOf(r.photo),
      mine: by === 'me' ? x.mine : x.theirs, theirs: by === 'me' ? x.theirs : x.mine,
      reward: (Math.abs(x.mine - x.theirs) <= SEAL_CLOSE && paid.get(keyOf(x))) || 0, scandal: Math.abs(x.mine - x.theirs) >= SEAL_SCANDAL, at: x.at,
    });
  }
  return { sealed: sealed.sort((a, b) => a.until - b.until).slice(0, 60), opened };
}
