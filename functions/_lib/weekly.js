// Казуал Хаб: «Итоги недели» — карточка вверху «Почты»: что за последние 7 дней оценили друзья, самая спорная оценка и лидер
// недели по опыту. Данные — полки друзей (без «только я» и примеров) и журнал xp_log; ничего отдельно не хранится.
import { sealReader } from './seals.js';
import { isScored, nameKey, prefsOf } from './levels.js';

export const WEEK_MS = 7 * 864e5, WEEK_FRIENDS = 30, WEEK_LIST = 8, SPREAD_MIN = 3;
const stampOf = (r) => +new Date(r.createdAt || r.updatedAt || 0) || 0;
const listOf = (data) => { try { const d = JSON.parse(data || '{}'); return Array.isArray(d) ? d : d.ratings || []; } catch (e) { return []; } };
const shown = (r) => !!r && !r.example && r.vis !== 'private' && !r.albumOf && isScored(r) && !!String(r.name || '').trim();

export async function weeklyDigest(env, uid, now) {
  const from = now - WEEK_MS;
  const { results: fr } = await env.DB.prepare("SELECT u.id FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AND COALESCE(u.banned, 0) = 0 WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'").bind(uid).all();
  const ids = (fr || []).map((x) => x.id).slice(0, WEEK_FRIENDS);
  if (!ids.length) return { friends: [], hot: null, leader: null, from, to: now, nofriends: true };
  const all = [uid, ...ids], q = all.map(() => '?').join(',');
  const [sh, us, xp] = await env.DB.batch([
    env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (${q})`).bind(...all),
    env.DB.prepare(`SELECT id, username FROM users WHERE id IN (${q})`).bind(...all),
    env.DB.prepare(`SELECT x.user_id, SUM(x.xp) AS s, ul.prefs FROM xp_log x LEFT JOIN user_level ul ON ul.user_id = x.user_id WHERE x.user_id IN (${q}) AND x.gone = 0 AND x.at >= ? AND x.at < ? GROUP BY x.user_id HAVING s > 0 ORDER BY s DESC, x.user_id`).bind(...all, from, now + 1),
  ]);
  const name = new Map((us.results || []).map((u) => [u.id, u.username || '']));
  const mine = [], theirs = [];
  const unsealed = await sealReader(env, uid, all, now);
  for (const s of sh.results || []) {
    const list = unsealed(s.user_id, listOf(s.data)).filter(shown);
    (s.user_id === uid ? mine : theirs).push(...list.map((r) => ({ who: s.user_id, r })));
  }
  // кто что оценил за неделю
  const per = new Map();
  for (const { who, r } of theirs) {
    const t = stampOf(r);
    if (t < from || t > now + 5 * 6e4) continue;
    if (!per.has(who)) per.set(who, []);
    per.get(who).push(r);
  }
  const friends = [...per.entries()].map(([id, rs]) => {
    rs.sort((a, b) => (+b.total || 0) - (+a.total || 0) || stampOf(b) - stampOf(a));
    return { id, username: name.get(id) || '', n: rs.length, items: rs.slice(0, 3).map((r) => ({ name: String(r.name).slice(0, 80), total: Math.round((+r.total || 0) * 10) / 10, cat: String(r.catName || r.cat || '').slice(0, 40) })) };
  }).sort((a, b) => b.n - a.n || (a.username < b.username ? -1 : 1)).slice(0, WEEK_LIST);
  // самая спорная: тайтл, который на этой неделе оценил друг, а другие (друзья и я) оценили по-другому
  const by = new Map();
  for (const { who, r } of [...theirs, ...mine]) {
    const k = nameKey(r.name);
    if (!k) continue;
    if (!by.has(k)) by.set(k, { name: String(r.name).slice(0, 80), fresh: false, v: new Map() });
    const e = by.get(k);
    e.v.set(who, +r.total || 0);
    if (who !== uid && stampOf(r) >= from) e.fresh = true;
  }
  let hot = null;
  for (const e of by.values()) {
    if (!e.fresh || e.v.size < 2) continue;
    const vals = [...e.v.values()], spread = Math.max(...vals) - Math.min(...vals);
    if (spread < SPREAD_MIN || (hot && spread <= hot.spread)) continue;
    hot = { name: e.name, spread: Math.round(spread * 10) / 10, scores: [...e.v.entries()].map(([id, total]) => ({ id, me: id === uid, username: name.get(id) || '', total: Math.round(total * 10) / 10 })).sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1)) };
  }
  // скрывший себя из «Рейтинга» или скрывший уровень лидером у других не бывает; свой опыт виден всегда
  const top = (xp.results || []).find((r) => { const p = prefsOf(r); return r.user_id === uid || !(p.hideBoard || p.hideLevel); });
  const leader = top ? { id: top.user_id, me: top.user_id === uid, username: name.get(top.user_id) || '', xp: +top.s } : null;
  return { friends, hot, leader, from, to: now };
}
