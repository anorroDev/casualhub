// «Приговор Васяна» (/verdict/): раз в день (по Киеву) кот выбирает одну мою оценку и обвиняет. Защита — короткий текст,
// Друзья — присяжные: голосуют по делу «виновен» или «оправдать» (VOTE_DAYS дней), большинство и есть приговор.
// один раз. Друзья видят досье: без «только я», запечатанные (seals.js) — без баллов и защиты.
// Обвинительные реплики подбирает страница (verdict/app.js) по баллу, разделу и оценке публики.
import { isScored, nameKey, dayKey } from './levels.js';
import { readShelf } from './shelf.js';
import { sealReader } from './seals.js';
import { tileOf } from './exchange.js';

export const PLEA_MAX = 280;
const DOSSIER = 30, VOTE_DAYS = 7;

const kyivDay = (now) => dayKey(now, 'Europe/Kyiv');
const ready = new WeakSet();
export async function ensureVerdicts(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS verdicts (user_id TEXT NOT NULL, day TEXT NOT NULL, rid TEXT NOT NULL, plea TEXT, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS verdict_votes (owner_id TEXT NOT NULL, day TEXT NOT NULL, voter_id TEXT NOT NULL, guilty INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (owner_id, day, voter_id))').run();
  ready.add(env.DB);
}

const scored = (r) => !!r && !r.example && !r.albumOf && isScored(r) && !!nameKey(r.name);
const shelfOf = async (env, uid) => readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(uid).first()).ratings;
const view = (r) => ({
  rid: r.id, name: String(r.name).slice(0, 120), cat: String(r.catLabel || r.catName || r.cat || '').slice(0, 80),
  total: r.total == null ? null : +r.total, ...tileOf(r), ...(r.sealed ? { sealed: r.sealed } : {}),
});

// голоса присяжных по дням одного человека; my — мой голос
const juryOf = async (env, owner, voter) => {
  const rows = (await env.DB.prepare('SELECT day, COUNT(*) AS n, SUM(guilty) AS g, MAX(CASE WHEN voter_id = ?2 THEN guilty END) AS my FROM verdict_votes WHERE owner_id = ?1 GROUP BY day').bind(owner, voter).all()).results || [];
  return new Map(rows.map((x) => [x.day, { n: x.n, guilty: x.g || 0, my: x.my == null ? null : !!x.my }]));
};
const NO_JURY = { n: 0, guilty: 0, my: null };
// сколько моих дел закрыто в мою пользу и против (ничья не в счёт)
const record = (jury) => [...jury.values()].reduce((a, j) => {
  if (j.guilty * 2 > j.n) a.guilty++; else if (j.guilty * 2 < j.n) a.free++;
  return a;
}, { guilty: 0, free: 0 });

export function makeVerdictRoutes({ json, fail, readBody, burst, clean }) {
  const slow = (me) => burst('verdict:' + me.id, 40, 60e3);

  // дело дня: выбирается один раз и хранится, повторные заходы и чужие запросы его не меняют
  async function today(env, uid, now) {
    await ensureVerdicts(env);
    const day = kyivDay(now);
    const mine = (await shelfOf(env, uid)).filter(scored);
    const read = () => env.DB.prepare('SELECT rid, plea FROM verdicts WHERE user_id = ? AND day = ?').bind(uid, day).first();
    let row = await read();
    if (!row && mine.length) {
      const pick = mine[crypto.getRandomValues(new Uint32Array(1))[0] % mine.length];
      await env.DB.prepare('INSERT OR IGNORE INTO verdicts (user_id, day, rid, plea, at) VALUES (?, ?, ?, NULL, ?)').bind(uid, day, String(pick.id), now).run();
      row = await read();
    }
    const r = row && mine.find((x) => String(x.id) === row.rid);
    return { day, case: r ? { ...view(r), plea: row.plea || '' } : null, empty: !mine.length };
  }

  const friendRows = async (env, uid) => (await env.DB.prepare(
    "SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0 ORDER BY u.username LIMIT 90",
  ).bind(uid).all()).results || [];

  // проверка одного человека — без потолка списка
  const friendRow = async (env, uid, other) => env.DB.prepare(
    "SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE ((f.a = ?1 AND f.b = ?2) OR (f.b = ?1 AND f.a = ?2)) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0",
  ).bind(uid, other).first();

  return {
    'GET /verdict': async ({ env, me }) => {
      const wait = slow(me);
      if (wait) return fail(429, 'Слишком много запросов, подожди немного.');
      const now = Date.now(), d = await today(env, me.id, now), jury = await juryOf(env, me.id, me.id);
      if (d.case) d.case.jury = jury.get(d.day) || NO_JURY;
      return json({ ...d, me: me.id, record: record(jury), friends: await friendRows(env, me.id) });
    },

    'POST /verdict/plea': async ({ env, me, request }) => {
      if (slow(me)) return fail(429, 'Слишком много запросов, подожди немного.');
      const body = await readBody(request);
      const text = clean(body && body.text).slice(0, PLEA_MAX).trim();
      if (!text) return fail(400, 'Напиши хоть пару слов в защиту.');
      await ensureVerdicts(env);
      // одна защита на дело: пишется, только пока пусто
      const res = await env.DB.prepare('UPDATE verdicts SET plea = ? WHERE user_id = ? AND day = ? AND plea IS NULL').bind(text, me.id, kyivDay(Date.now())).run();
      if (!res.meta.changes) return fail(409, 'Защита по этому делу уже подана.');
      return json({ ok: true, plea: text });
    },

    'GET /verdict/dossier': async ({ env, me, request }) => {
      if (slow(me)) return fail(429, 'Слишком много запросов, подожди немного.');
      const uid = new URL(request.url).searchParams.get('u') || '';
      const friend = await friendRow(env, me.id, uid);
      if (!friend) return fail(403, 'Досье видят только друзья.');
      await ensureVerdicts(env);
      const rows = (await env.DB.prepare('SELECT day, rid, plea FROM verdicts WHERE user_id = ? ORDER BY day DESC LIMIT ?').bind(friend.id, DOSSIER).all()).results || [];
      const open = (await shelfOf(env, friend.id)).filter((r) => scored(r) && r.vis !== 'private');
      const seen = (await sealReader(env, me.id, [friend.id]))(friend.id, open);
      const by = new Map(seen.map((r) => [String(r.id), r]));
      const jury = await juryOf(env, friend.id, me.id), since = kyivDay(Date.now() - (VOTE_DAYS - 1) * 864e5);
      const cases = rows.filter((x) => by.has(x.rid)).map((x) => {
        const v = view(by.get(x.rid));
        return { day: x.day, ...v, plea: v.sealed ? '' : x.plea || '', jury: jury.get(x.day) || NO_JURY, open: !v.sealed && x.day >= since };
      });
      return json({ user: { id: friend.id, username: friend.username }, record: record(jury), cases });
    },

    // голос присяжного: только друг, только по открытому (не запечатанному и не «только я») делу недавних дней
    'POST /verdict/vote': async ({ env, me, request }) => {
      if (slow(me)) return fail(429, 'Слишком много запросов, подожди немного.');
      const body = (await readBody(request)) || {};
      const uid = String(body.u || ''), day = String(body.day || '');
      const friend = await friendRow(env, me.id, uid);
      if (!friend) return fail(403, 'Судить могут только друзья.');
      await ensureVerdicts(env);
      if (day < kyivDay(Date.now() - (VOTE_DAYS - 1) * 864e5)) return fail(409, 'По этому делу голосование закрыто.');
      const row = await env.DB.prepare('SELECT rid FROM verdicts WHERE user_id = ? AND day = ?').bind(friend.id, day).first();
      const r = row && (await shelfOf(env, friend.id)).find((x) => String(x.id) === row.rid && scored(x) && x.vis !== 'private');
      if (!r || (await sealReader(env, me.id, [friend.id]))(friend.id, [r])[0].sealed) return fail(404, 'Такого дела нет.');
      await env.DB.prepare('INSERT INTO verdict_votes (owner_id, day, voter_id, guilty, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (owner_id, day, voter_id) DO UPDATE SET guilty = ?4, at = ?5')
        .bind(friend.id, day, me.id, body.guilty ? 1 : 0, Date.now()).run();
      return json({ jury: (await juryOf(env, friend.id, me.id)).get(day) || NO_JURY });
    },
  };
}
