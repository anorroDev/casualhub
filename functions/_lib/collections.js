// Казуал Хаб: подборки оценок («Лучшие хорроры 2026») с открытой ссылкой /r/<код>, которые другие забирают себе.
// Подборка хранит только ссылки на свои оценки ({rid}) или, у забранной чужой, названия и категории ({n, c}).
// Всё, что уходит наружу, проходит через collectionView: «только я» и примеры не отдаются, даже если оценку
// закрыли уже после того, как её добавили. Ссылка — строка в общей таблице shares с rid = 'c.' + id подборки.
// Адреса /api/collections… подключает functions/api; страницу собирает functions/r/[id].js. Папка _lib не становится адресом сайта.
import { clip, cleanRating, readShelf, RID_RE } from './shelf.js';

export const MAX_ITEMS = 50;
export const MAX_LISTS = 30;
const MAX_TITLE = 80;
const ID_RE = /^[0-9a-f]{16}$/;
const CODE_RE = /^[A-Za-z0-9]{12}$/;
const NO_LIST = 'Нет такой подборки.';
const FULL = `Подборок уже ${MAX_LISTS}. Удали ненужную.`;

const ready = new WeakSet();
async function ensureCollections(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS collections_user ON collections (user_id)').run();
  ready.add(env.DB);
}

// оценки, которые можно показать по ссылке: id -> оценка
function openRatings(shelf) {
  const first = new Map();
  for (const r of shelf.ratings) if (r && !r.example && !first.has(r.id)) first.set(r.id, r);
  for (const [id, r] of first) if (r.vis === 'private') first.delete(id);
  return first;
}

// единственные ворота наружу: сохранённая подборка + полка хозяина -> то, что можно показать.
// i — место в сохранённом списке (по нему берут картинку): оно не сдвигается, когда соседнюю оценку закрыли
export function collectionView(data, shelf) {
  const open = openRatings(shelf), items = [];
  data.items.forEach((it, i) => {
    if (it.rid === undefined) return void items.push({ i, name: it.n, cat: it.c });
    const r = cleanRating(open.get(it.rid));
    if (r) items.push({ i, rid: it.rid, name: r.name || '', cat: r.catLabel || r.catName || '', total: typeof r.total === 'number' ? r.total : null, status: r.status || '', photo: r.photo });
  });
  return { title: data.title, items };
}

const shelfOf = async (env, uid) => readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(uid).first());

// подборка по строке из shares (rid = 'c.<id>'), уже отфильтрованная; нет такой — null
export async function sharedCollection(env, ownerId, rid) {
  const row = await env.DB.prepare('SELECT data, at FROM collections WHERE id = ? AND user_id = ?').bind(rid.slice(2), ownerId).first();
  if (!row) return null;
  return { ...collectionView(JSON.parse(row.data), await shelfOf(env, ownerId)), at: row.at };
}

export function makeCollectionRoutes({ json, fail, readBody, burst, tooMany, shareId }) {
  const busy = (me) => burst('coll:' + me.id, 60, 600e3);
  // то, что видит хозяин в API: без места в списке и фото (фото у него и так в полке)
  const out = (id, at, code, view) => ({ id, title: view.title, at, code, items: view.items.map(({ i, photo, ...x }) => x) });
  const codeOf = async (env, uid, id) => (await env.DB.prepare('SELECT id FROM shares WHERE owner_id = ? AND rid = ?').bind(uid, 'c.' + id).first() || {}).id || null;
  const mine = async (env, uid, id) => (typeof id === 'string' && ID_RE.test(id)
    ? env.DB.prepare('SELECT data, at FROM collections WHERE id = ? AND user_id = ?').bind(id, uid).first() : null);
  // новая подборка; предел проверяет сама вставка — два запроса сразу его не обойдут
  const insert = async (env, uid, data, at) => {
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const r = await env.DB.prepare('INSERT INTO collections (id, user_id, data, at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM collections WHERE user_id = ?2) < ?5')
      .bind(id, uid, JSON.stringify(data), at, MAX_LISTS).run();
    return r.meta.changes ? id : null;
  };

  return {
    async 'GET /collections'({ env, me }) {
      await ensureCollections(env);
      const { results } = await env.DB.prepare('SELECT id, data, at FROM collections WHERE user_id = ? ORDER BY at DESC, rowid DESC LIMIT ?').bind(me.id, MAX_LISTS).all();
      const links = (await env.DB.prepare("SELECT id, rid FROM shares WHERE owner_id = ? AND rid LIKE 'c.%'").bind(me.id).all()).results;
      const codes = new Map(links.map((x) => [x.rid.slice(2), x.id]));
      const shelf = await shelfOf(env, me.id);
      return json({ lists: results.map((x) => out(x.id, x.at, codes.get(x.id) || null, collectionView(JSON.parse(x.data), shelf))) });
    },

    // {id?, title?, items?}: без id — новая; с id меняются только присланные поля.
    // Элемент — {rid} (своя оценка) или {name, cat}, уже бывший в этой подборке (забранную чужую можно только убавить и переставить)
    async 'PUT /collections'({ env, request, me }) {
      if (busy(me)) return tooMany(10);
      const { id, title, items } = await readBody(request);
      await ensureCollections(env);
      const row = id === undefined ? null : await mine(env, me.id, id);
      if (id !== undefined && !row) return fail(404, NO_LIST);
      const data = row ? JSON.parse(row.data) : { title: '', items: [] };
      if (title !== undefined || !row) {
        const t = typeof title === 'string' ? [...clip(title.replace(/\s+/g, ' '), 1000).trim()].slice(0, MAX_TITLE).join('').trim() : '';
        if (!t) return fail(400, 'Нужно название подборки.');
        data.title = t;
      }
      const shelf = await shelfOf(env, me.id);
      if (items !== undefined) {
        if (!Array.isArray(items)) return fail(400, 'Список оценок не разобрать.');
        if (items.length > MAX_ITEMS) return fail(413, `В подборке помещается ${MAX_ITEMS} оценок.`);
        const key = (n, c) => JSON.stringify([n, c]);
        const copied = new Set(data.items.filter((x) => x.rid === undefined).map((x) => key(x.n, x.c)));
        const open = openRatings(shelf), seen = new Set(), next = [];
        for (const it of items) {
          let k, entry;
          if (it && typeof it.rid === 'string' && RID_RE.test(it.rid)) {
            if (!open.has(it.rid)) {
              return shelf.ratings.some((r) => r && r.id === it.rid && !r.example)
                ? fail(403, 'Оценку «только для себя» в подборку не добавить.')
                : fail(404, 'Оценка ещё не дошла до сервера. Подожди пару секунд и попробуй снова.');
            }
            k = it.rid; entry = { rid: it.rid };
          } else if (it && it.rid === undefined && copied.has(key(it.name, it.cat))) {
            k = key(it.name, it.cat); entry = { n: it.name, c: it.cat };
          } else return fail(400, 'Список оценок не разобрать.');
          if (!seen.has(k)) { seen.add(k); next.push(entry); }
        }
        // скрытые сейчас («только я», пример) страница не видит и не присылает — оставляем на их местах, в предел они входят
        const hidden = [...data.items.entries()].filter(([, x]) => x.rid !== undefined && !open.has(x.rid) && !seen.has(x.rid) && shelf.ratings.some((r) => r && r.id === x.rid));
        if (next.length + hidden.length > MAX_ITEMS) return fail(413, `В подборке помещается ${MAX_ITEMS} оценок.`);
        for (const [i, x] of hidden) next.splice(i, 0, x);
        data.items = next;
      }
      const at = Date.now();
      let listId = id;
      if (row) await env.DB.prepare('UPDATE collections SET data = ?, at = ? WHERE id = ? AND user_id = ?').bind(JSON.stringify(data), at, id, me.id).run();
      else if (!(listId = await insert(env, me.id, data, at))) return fail(413, FULL);
      return json({ list: out(listId, at, await codeOf(env, me.id, listId), collectionView(data, shelf)) });
    },

    async 'POST /collections/share'({ env, request, me }) {
      if (busy(me)) return tooMany(10);
      const { id } = await readBody(request);
      await ensureCollections(env);
      if (!(await mine(env, me.id, id))) return fail(404, NO_LIST);
      const had = await codeOf(env, me.id, id);
      if (had) return json({ code: had });
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?').bind(me.id).first();
      if (c && c.n >= 500) return fail(413, 'Слишком много открытых ссылок. Закрой старые.');
      const code = shareId();
      await env.DB.prepare('INSERT INTO shares (id, owner_id, rid, created_at) VALUES (?, ?, ?, ?)').bind(code, me.id, 'c.' + id, Date.now()).run();
      return json({ code });
    },

    async 'POST /collections/drop'({ env, request, me }) {
      if (busy(me)) return tooMany(10);
      const { id } = await readBody(request);
      await ensureCollections(env);
      if (!(await mine(env, me.id, id))) return fail(404, NO_LIST);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM collections WHERE id = ? AND user_id = ?').bind(id, me.id),
        env.DB.prepare('DELETE FROM shares WHERE owner_id = ? AND rid = ?').bind(me.id, 'c.' + id),
      ]);
      return json({ ok: true });
    },

    // забрать себе по ссылке: только название, имена и категории — без оценок, заметок и фото
    async 'POST /collections/fork'({ env, request, me }) {
      if (busy(me)) return tooMany(10);
      const { code } = await readBody(request);
      await ensureCollections(env);
      const sh = typeof code === 'string' && CODE_RE.test(code)
        ? await env.DB.prepare('SELECT s.owner_id, s.rid, u.banned FROM shares s JOIN users u ON u.id = s.owner_id WHERE s.id = ?').bind(code).first() : null;
      const view = sh && !sh.banned && sh.rid.startsWith('c.') ? await sharedCollection(env, sh.owner_id, sh.rid) : null;
      if (!view) return fail(404, NO_LIST);
      const data = { title: view.title, items: view.items.map((x) => ({ n: x.name, c: x.cat })) };
      const at = Date.now();
      const id = await insert(env, me.id, data, at);
      if (!id) return fail(413, FULL);
      return json({ list: out(id, at, null, collectionView(data, { ratings: [] })) });
    },
  };
}
