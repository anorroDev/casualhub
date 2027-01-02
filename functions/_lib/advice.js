// «Посоветовать другу»: человек сам выбирает свою оценку и друзей. В базе — только кто, кому и какую оценку (id);
// название читается из полки советчика при показе, поэтому скрытое, удалённое и ставшее «только я» пропадает и из советов.
import { clip, readShelf } from './shelf.js';

export const ADVICE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS advice (from_id TEXT NOT NULL, to_id TEXT NOT NULL, rid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (from_id, to_id, rid))',
  'CREATE INDEX IF NOT EXISTS advice_to ON advice(to_id, at)',
];

const catKey = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// оценки этих людей, которые друг может видеть: Map «владелец.id оценки» → { name, cat }
export async function adviceRatings(env, owners) {
  const ids = [...new Set(owners)];
  const out = new Map();
  if (!ids.length) return out;
  const { results } = await env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all();
  for (const row of results || []) {
    try {
      const s = readShelf(row), hid = new Set(((s.profile && s.profile.hide) || []).map(catKey));
      for (const r of s.ratings || []) {
        if (!r || !r.id || r.example || r.vis === 'private' || !r.name) continue;
        const cat = String(r.catName || r.catLabel || r.cat || '');
        if (!hid.has(catKey(cat || 'Без категории'))) out.set(row.user_id + '.' + clip(r.id, 120), { name: clip(r.name, 120), cat: clip(cat, 60) });
      }
    } catch (e) {}
  }
  return out;
}

const friendsOf = async (env, uid) => (await env.DB.prepare(
  "SELECT u.id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0 ORDER BY u.username LIMIT 200"
).bind(uid).all()).results || [];

export function makeAdviceRoutes(h) {
  const { json, fail, readBody, burst, poke = async () => {} } = h;
  return {
    // кому можно посоветовать эту оценку и кому уже советовал
    'GET /advice': async ({ env, me, request }) => {
      const rid = clip(new URL(request.url).searchParams.get('rid'), 120);
      const { results } = await env.DB.prepare('SELECT to_id FROM advice WHERE from_id = ? AND rid = ?').bind(me.id, rid).all();
      const sent = new Set((results || []).map((r) => r.to_id));
      return json({ friends: (await friendsOf(env, me.id)).map((f) => ({ id: f.id, username: clip(f.username, 60), handle: clip(f.uname, 40), sent: sent.has(f.id) })) });
    },

    'POST /advice': async ({ env, me, request }) => {
      if (burst('advice:' + me.id, 20, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      const b = (await readBody(request)) || {};
      const rid = clip(b.rid, 120), friends = new Set((await friendsOf(env, me.id)).map((f) => f.id));
      const to = [...new Set(Array.isArray(b.to) ? b.to.map(String) : [])].filter((id) => friends.has(id)).slice(0, 50);
      if (!to.length) return fail(400, 'Отметь хотя бы одного друга.');
      if (!(await adviceRatings(env, [me.id])).has(me.id + '.' + rid)) return fail(404, 'Эту оценку посоветовать нельзя: она «только я», скрыта или ещё не сохранилась.');
      const now = Date.now();
      const done = await env.DB.batch(to.map((id) => env.DB.prepare('INSERT OR IGNORE INTO advice (from_id, to_id, rid, at) VALUES (?, ?, ?, ?)').bind(me.id, id, rid, now)));
      const fresh = to.filter((id, i) => done[i].meta.changes);
      if (fresh.length) await poke(env, { what: 'users', ids: fresh });
      return json({ ok: true, sent: fresh.length });
    },

    // советы между мной и другом — блок «Совпадение вкусов» в его профиле
    'GET /advice/with/:id': async ({ env, me, arg }) => {
      if (!(await friendsOf(env, me.id)).some((f) => f.id === arg)) return json({ toMe: [], fromMe: [] });
      const { results } = await env.DB.prepare('SELECT from_id, rid FROM advice WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1) ORDER BY at DESC LIMIT 100').bind(arg, me.id).all();
      const seen = await adviceRatings(env, (results || []).map((r) => r.from_id));
      const list = (from) => (results || []).filter((r) => r.from_id === from).map((r) => seen.get(from + '.' + r.rid)).filter(Boolean).slice(0, 12);
      return json({ toMe: list(arg), fromMe: list(me.id) });
    },
  };
}
