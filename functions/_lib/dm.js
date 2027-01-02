// Личные сообщения: только между принятыми друзьями. Убрали из друзей — переписка закрыта обоим (в базе лежит и
// вернётся, если подружатся снова). В паре хранится не больше KEEP последних. Админу они нигде не показываются.

export const DM = { TEXT: 1000, PAGE: 100, KEEP: 500, PER_MIN: 30 };
export const DM_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS dm (from_id TEXT NOT NULL, to_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS dm_pair ON dm(from_id, to_id)',
  'CREATE INDEX IF NOT EXISTS dm_to ON dm(to_id, from_id, at)',
  'CREATE TABLE IF NOT EXISTS dm_seen (user_id TEXT NOT NULL, peer_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, peer_id))',
];

// управляющие символы и подмена направления текста — вон; переводы строк остаются, не больше двух подряд
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
export const cleanText = (v) => String(v == null ? '' : v).replace(BAD, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, DM.TEXT);

const FRIEND = "SELECT 1 FROM friendships f JOIN users u ON u.id = ?2 AND COALESCE(u.banned, 0) = 0 WHERE f.status = 'accepted' AND ((f.a = ?1 AND f.b = ?2) OR (f.a = ?2 AND f.b = ?1))";

// непрочитанные по друзьям: { id друга: сколько }
export async function dmUnread(env, uid) {
  // от списка друзей, а не от всех полученных писем: по индексу (кому, от кого, когда) читаются только новые
  const { results } = await env.DB.prepare(`SELECT u.id AS id, (SELECT COUNT(*) FROM dm m WHERE m.to_id = ?1 AND m.from_id = u.id
      AND m.at > COALESCE((SELECT s.at FROM dm_seen s WHERE s.user_id = ?1 AND s.peer_id = u.id), 0)) AS n
    FROM (SELECT b AS id FROM friendships WHERE a = ?1 AND status = 'accepted' UNION SELECT a FROM friendships WHERE b = ?1 AND status = 'accepted') f
    JOIN users u ON u.id = f.id AND COALESCE(u.banned, 0) = 0`).bind(uid).all();
  return Object.fromEntries((results || []).filter((r) => r.n > 0).map((r) => [r.id, Number(r.n)]));
}

export function makeDmRoutes(h) {
  const { json, fail, readBody, burst, poke = async () => {} } = h;
  const friends = async (env, a, b) => !!(await env.DB.prepare(FRIEND).bind(a, b).first());
  const CLOSED = 'Писать можно только друзьям.';
  return {
    'GET /dm': async ({ env, me }) => json({ unread: await dmUnread(env, me.id) }),

    // переписка с другом: ?after=<номер> — только новые, ?before=<номер> — те, что раньше. Что пришло в ответ, то прочитано
    'GET /dm/:id': async ({ env, me, arg, request }) => {
      if (burst('dm-read:' + me.id, 120, 60e3)) return fail(429, 'Слишком много запросов, подожди немного.');
      if (!(await friends(env, me.id, arg))) return fail(403, CLOSED);
      const q = new URL(request.url).searchParams, num = (k) => Math.max(0, Math.floor(+q.get(k) || 0));
      const after = num('after'), before = num('before') || Number.MAX_SAFE_INTEGER;
      const { results } = await env.DB.prepare(`SELECT rowid AS n, from_id, text, at FROM dm
        WHERE ((from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)) AND rowid > ?3 AND rowid < ?4 ORDER BY rowid DESC LIMIT ${DM.PAGE}`).bind(me.id, arg, after, before).all();
      const rows = (results || []).reverse();
      const got = rows.reduce((m, r) => (r.from_id === arg && r.at > m ? r.at : m), 0);
      if (got) await env.DB.prepare('INSERT INTO dm_seen (user_id, peer_id, at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id, peer_id) DO UPDATE SET at = MAX(at, ?3)').bind(me.id, arg, got).run();
      return json({ items: rows.map((r) => ({ n: r.n, mine: r.from_id === me.id, text: r.text, at: r.at })), more: rows.length === DM.PAGE });
    },

    'POST /dm/:id': async ({ env, me, arg, request }) => {
      if (burst('dm:' + me.id, DM.PER_MIN, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      if (!(await friends(env, me.id, arg))) return fail(403, CLOSED);
      const text = cleanText(((await readBody(request)) || {}).text);
      if (!text) return fail(400, 'Напиши что-нибудь.');
      await env.DB.batch([
        env.DB.prepare('INSERT INTO dm (from_id, to_id, text, at) VALUES (?, ?, ?, ?)').bind(me.id, arg, text, Date.now()),
        env.DB.prepare(`DELETE FROM dm WHERE ((from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)) AND rowid <= COALESCE(
          (SELECT rowid FROM dm WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1) ORDER BY rowid DESC LIMIT 1 OFFSET ${DM.KEEP}), 0)`).bind(me.id, arg),
      ]);
      await poke(env, { what: 'users', ids: [arg] });
      return json({ ok: true });
    },
  };
}
