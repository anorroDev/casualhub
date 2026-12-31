// Казуал Хаб: публичные оценки произведения (GET /api/ratings/public?kind=&title=&year=&id=, нужен вход).
// Фильмы и сериалы — IMDb, Rotten Tomatoes и Metacritic из одного ответа OMDb (нет OMDB_KEY — пусто); аниме и манга —
// AniList, MyAnimeList (Jikan) и Shikimori; игры — отзывы Steam и Metacritic из appdetails; книги — Open Library и
// Google Books. Чужая оценка хуже, чем никакой: название совпадает целиком, год — ±1, двое одноимённых — ничего.
// id — точный код, тогда по названию не ищем: tt… (IMDb), MyAnimeList (аниме, манга), appid (Steam), OL…W (книга).
// Источники падают по отдельности. Адреса только перечисленные здесь, из запроса в них идут проверенный код и
// название параметром. Кэш — таблица public_ratings без пользователя: неделя, пустой ответ — день, был сбой — час.
import { titleKey } from './recs.js';

const HOUR = 36e5, DAY = 864e5, WEEK = 7 * DAY;
const SHIKI = 'https://shikimori.io';
const UA = { 'user-agent': 'CasualHub/1.0 (+https://casualhub.pages.dev)', accept: 'application/json' };
const CYR = /[а-яёіїєґ]/i;
const ID_RE = { film: /^tt\d{5,10}$/, series: /^tt\d{5,10}$/, anime: /^\d{1,7}$/, manga: /^\d{1,7}$/, game: /^\d{1,9}$/, book: /^OL\d{1,10}W$/ };
const enc = encodeURIComponent;
const yr = (v) => { const m = /\b(1[5-9]|20)\d\d\b/.exec(String(v || '')); return m ? +m[0] : 0; };

async function getJson(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { ...UA, ...init.headers }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('rating ' + r.status);
  return r.json();
}

// cands: [{ id, names, year }] → единственный с тем же названием (и годом, если он известен), иначе null
export function pick(cands, title, year) {
  const k = titleKey(title);
  if (!k) return null;
  const same = [...new Map(cands.filter((c) => c.id && c.names.some((n) => titleKey(n) === k)).map((c) => [c.id, c])).values()];
  let pool = same;
  if (year) {
    pool = same.filter((c) => c.year === year);
    if (!pool.length) pool = same.filter((c) => c.year && Math.abs(c.year - year) <= 1);
  }
  return pool.length === 1 ? pool[0] : null;
}

// оценка источника в его шкале (max) → запись; нет оценки — null
function src(name, value, max, raw, url) {
  const v = parseFloat(value);
  if (!(v > 0 && v <= max)) return null;
  return { name, score10: Math.round((v / max) * 100) / 10, raw, ...(url ? { url } : {}) };
}

// ---------- фильмы и сериалы ----------
async function imdbId({ kind, title, year }) {
  if (!CYR.test(title)) {
    const d = await getJson(`https://v3.sg.media-imdb.com/suggestion/x/${enc(title.toLowerCase().slice(0, 80))}.json`);
    const types = kind === 'series' ? /^(tvSeries|tvMiniSeries)$/ : /^(movie|tvMovie)$/;
    const hit = pick((d.d || []).filter((x) => x && types.test(x.qid)).map((x) => ({ id: x.id, names: [x.l], year: +x.y || 0 })), title, year);
    return hit && ID_RE.film.test(hit.id) ? hit.id : '';
  }
  // по-русски — Wikidata: только элементы, чьё название или псевдоним совпали целиком
  const WD = 'https://www.wikidata.org/w/api.php?format=json&action=';
  const s = await getJson(`${WD}wbsearchentities&type=item&limit=10&language=ru&uselang=ru&search=${enc(title)}`);
  const k = titleKey(title);
  const ids = (s.search || []).filter((x) => /^Q\d+$/.test(x.id) && [x.label, x.match && x.match.text].some((n) => titleKey(n) === k)).map((x) => x.id).slice(0, 5);
  const claim = async (id, prop) => {
    const c = await getJson(`${WD}wbgetclaims&entity=${id}&property=${prop}`);
    const v = (((c.claims || {})[prop] || [])[0] || {}).mainsnak;
    return v && v.datavalue ? v.datavalue.value : null;
  };
  const found = await Promise.all(ids.map(async (q) => {
    const tt = await claim(q, 'P345');
    if (!ID_RE.film.test(tt || '')) return null;
    const date = (await claim(q, 'P577')) || (await claim(q, 'P580'));
    return { id: tt, names: [title], year: yr(date && date.time) };
  }));
  const hit = pick(found.filter(Boolean), title, year);
  return hit ? hit.id : '';
}

async function films(p, env) {
  const id = p.id || (await imdbId(p));
  if (!id) return [];
  const d = await getJson(`https://www.omdbapi.com/?i=${id}&apikey=${enc(env.OMDB_KEY)}`);
  if (d.Response === 'False') {
    if (/limit|key/i.test(d.Error || '')) throw new Error('omdb ' + d.Error);
    return [];
  }
  if (!p.id && d.Type !== (p.kind === 'series' ? 'series' : 'movie')) return [];
  const of = (name) => String((((d.Ratings || []).find((r) => r.Source === name)) || {}).Value || '');
  const rt = of('Rotten Tomatoes');
  return [
    src('IMDb', d.imdbRating, 10, `${d.imdbRating}/10`, `https://www.imdb.com/title/${id}/`),
    src('Rotten Tomatoes', rt, 100, rt),
    src('Metacritic', d.Metascore, 100, `${d.Metascore}/100`),
  ];
}

// ---------- аниме и манга ----------
// id у всех трёх общий — код MyAnimeList. Сначала один источник узнаёт его по названию (по-русски это только
// Shikimori), остальные берут по коду; не узнал — каждый латиницей ищет сам, так же строго.
const AL_FIELDS = 'id idMal format averageScore startDate { year } synonyms title { romaji english native }';
async function aniList({ kind, title, year }, mal) {
  const type = kind === 'manga' ? 'MANGA' : 'ANIME';
  const query = mal
    ? `query ($id: Int) { Page(perPage: 1) { media(idMal: $id, type: ${type}) { ${AL_FIELDS} } } }`
    : `query ($s: String) { Page(perPage: 20) { media(search: $s, type: ${type}) { ${AL_FIELDS} } } }`;
  const d = await getJson('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: mal ? { id: +mal } : { s: title } }) });
  const list = ((d.data && d.data.Page && d.data.Page.media) || []).filter(Boolean);
  const hit = mal ? list[0] : (pick(list.filter((m) => m.format !== 'NOVEL').map((m) => ({ id: m.id, m,
    names: [m.title.romaji, m.title.english, m.title.native, ...(m.synonyms || [])], year: (m.startDate || {}).year || 0 })), title, year) || {}).m;
  if (!hit) return {};
  return { mal: hit.idMal ? String(hit.idMal) : '', s: src('AniList', hit.averageScore, 100, `${hit.averageScore}/100`, `https://anilist.co/${type.toLowerCase()}/${+hit.id}`) };
}

async function jikan({ kind, title, year }, mal) {
  const base = `https://api.jikan.moe/v4/${kind}`;
  let hit;
  if (mal) hit = (await getJson(`${base}/${mal}`)).data;
  else {
    const d = await getJson(`${base}?limit=20&q=${enc(title)}`);
    hit = (pick((d.data || []).filter((x) => !/novel/i.test(x.type || '')).map((x) => ({ id: x.mal_id, x,
      names: [x.title, x.title_english, x.title_japanese, ...(x.title_synonyms || []), ...(x.titles || []).map((t) => t.title)],
      year: x.year || yr((x.aired || x.published || {}).from) })), title, year) || {}).x;
  }
  if (!hit) return {};
  return { mal: String(hit.mal_id), s: src('MyAnimeList', hit.score, 10, `${hit.score}/10`, `https://myanimelist.net/${kind}/${+hit.mal_id}`) };
}

async function shiki({ kind, title, year }, mal) {
  const base = `${SHIKI}/api/${kind}s`;
  let hit;
  if (mal) hit = await getJson(`${base}/${mal}`);
  else {
    const list = await getJson(`${base}?limit=20&censored=false&search=${enc(title)}`);
    hit = (pick((Array.isArray(list) ? list : []).filter((x) => !/novel/.test(x.kind || '')).map((x) => ({ id: x.id, x,
      names: [x.name, x.russian], year: yr(x.aired_on) })), title, year) || {}).x;
  }
  if (!hit || !hit.id) return {};
  return { mal: String(+hit.id), s: src('Shikimori', hit.score, 10, `${hit.score}/10`, `${SHIKI}/${kind}s/${+hit.id}`) };
}

async function anime(p, env, fail) {
  const finds = [aniList, jikan, shiki];
  const first = CYR.test(p.title) ? shiki : aniList;
  let mal = p.id, head = null;
  if (!mal) {
    head = await first(p).catch(fail);
    mal = (head && head.mal) || '';
  }
  const rest = await Promise.all(finds.map((f) => {
    if (head && f === first) return head;
    if (!mal && (CYR.test(p.title) || f === first)) return null;
    return f(p, mal).catch(fail);
  }));
  return rest.map((r) => r && r.s);
}

// ---------- игры ----------
// «The Witcher 3: Wild Hunt — Remastered» в магазине — та же игра; пометка издания после тире не мешает
const EDITION = /\s*[—–:-]\s*(remastered|(definitive|complete|enhanced|anniversary|deluxe|ultimate|special|legendary|game of the year|goty)( edition)?)\s*$/i;
const steamApp = async (id) => {
  const d = await getJson(`https://store.steampowered.com/api/appdetails?appids=${id}&l=english&cc=US&filters=basic,metacritic,release_date`);
  return (d && d[id] && d[id].success && d[id].data) || null;
};
async function games(p, env, fail) {
  let id = p.id, app;
  if (!id) {
    const d = await getJson(`https://store.steampowered.com/api/storesearch/?l=english&cc=US&term=${enc(p.title)}`);
    const apps = (d.items || []).filter((x) => x.type === 'app');
    const by = (name) => pick(apps.map((x) => ({ id: String(x.id), names: [name(String(x.name || '').replace(/[™®©℠]/g, ''))], year: 0 })), p.title, 0);
    const hit = by((n) => n) || by((n) => n.replace(EDITION, ''));
    if (!hit || !ID_RE.game.test(hit.id)) return [];
    id = hit.id;
    // год одноимённой игры проверяется по дате выхода в Steam (Doom 1993 и DOOM 2016)
    if (p.year) {
      app = await steamApp(id);
      const y = yr(app && app.release_date && app.release_date.date);
      if (!y || Math.abs(y - p.year) > 1) return [];
    }
  }
  return Promise.all([
    (async () => {
      // store.steampowered.com/appreviews уводит на главную магазина — отзывы отдаёт GetItems, без ключа
      const input = { ids: [{ appid: +id }], context: { language: 'english', country_code: 'US' }, data_request: { include_reviews: true } };
      const d = await getJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${enc(JSON.stringify(input))}`);
      const q = ((((d.response || {}).store_items || [])[0] || {}).reviews || {}).summary_filtered || {};
      if (!(q.review_count >= 10)) return null;
      return src('Steam', q.percent_positive, 100, `${Math.round(q.percent_positive)}%`, `https://store.steampowered.com/app/${id}`);
    })().catch(fail),
    (async () => {
      const m = ((app === undefined ? await steamApp(id) : app) || {}).metacritic;
      if (!m) return null;
      const url = String(m.url || '').startsWith('https://www.metacritic.com/') ? m.url : '';
      return src('Metacritic', m.score, 100, `${m.score}/100`, url);
    })().catch(fail),
  ]);
}

// ---------- книги ----------
// автор для сравнения: слова длиннее двух букв («J. K. Rowling» и «J.K. Rowling» — один)
const who = (name) => String(name || '').toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2).sort().join(' ');
const stars = (name, avg, count, url) => (count >= 3 ? src(name, avg, 5, `${Math.round(avg * 10) / 10}/5`, url) : null);
const most = (list, n) => list.reduce((a, b) => (!a || n(b) > n(a) ? b : a), null);

async function openLibrary({ title, year, id }) {
  if (id) {
    const s = (await getJson(`https://openlibrary.org/works/${id}/ratings.json`)).summary || {};
    return { s: stars('Open Library', s.average, s.count, `https://openlibrary.org/works/${id}`) };
  }
  const d = await getJson(`https://openlibrary.org/search.json?limit=20&fields=key,title,author_name,first_publish_year,ratings_average,ratings_count,editions,editions.title${CYR.test(title) ? '&lang=ru' : ''}&q=${enc(title)}`);
  const k = titleKey(title);
  let same = (d.docs || []).filter((b) => [b.title, (((b.editions || {}).docs || [])[0] || {}).title].some((t) => titleKey(t) === k));
  if (year) same = same.filter((b) => b.first_publish_year && Math.abs(b.first_publish_year - year) <= 1);
  // пустые дубли без оценок и отчество в имени автора — не повод считать книгу неоднозначной
  if (same.some((b) => b.ratings_count > 0)) same = same.filter((b) => b.ratings_count > 0);
  if (!same.length) return {};
  const b = most(same, (x) => x.ratings_count || 0);
  const names = who((b.author_name || [])[0]).split(' ');
  const oneAuthor = same.every((x) => {
    const w = who((x.author_name || [])[0]).split(' ');
    return names.every((n) => w.includes(n)) || w.every((n) => names.includes(n));
  });
  if (!oneAuthor) return {};
  const url = /^\/works\/OL\d+W$/.test(b.key || '') ? 'https://openlibrary.org' + b.key : '';
  return { author: names.join(' '), s: stars('Open Library', b.ratings_average, b.ratings_count, url) };
}

async function googleBooks({ title, year }, author) {
  const d = await getJson(`https://www.googleapis.com/books/v1/volumes?maxResults=30&printType=books&q=${enc('intitle:"' + title.replace(/"/g, ' ') + '"')}`);
  const k = titleKey(title);
  let same = (d.items || []).map((x) => x.volumeInfo || {}).filter((v) => titleKey(v.title) === k);
  // автор известен из Open Library — он и решает (год издания у Google любой); нет — год и один автор на всех
  if (author) same = same.filter((v) => (v.authors || []).some((a) => { const w = who(a).split(' '); return author.split(' ').every((n) => w.includes(n)); }));
  else {
    if (year) same = same.filter((v) => yr(v.publishedDate) && Math.abs(yr(v.publishedDate) - year) <= 1);
    if (new Set(same.map((v) => who((v.authors || [])[0]))).size !== 1) return null;
  }
  const v = most(same.filter((x) => x.averageRating), (x) => x.ratingsCount || 0);
  if (!v) return null;
  const url = /^https?:\/\/books\.google\.[a-z.]+\//.test(v.infoLink || '') ? v.infoLink.replace(/^http:/, 'https:') : '';
  return stars('Google Books', v.averageRating, v.ratingsCount, url);
}

async function books(p, env, fail) {
  const ol = await openLibrary(p).catch(fail);
  // по одному коду без названия Google не спросить
  const gb = p.title ? await googleBooks(p, (ol && ol.author) || '').catch(fail) : null;
  return [ol && ol.s, gb];
}

// ---------- маршрут ----------
const KINDS = { film: films, series: films, anime, manga: anime, game: games, book: books };

export async function publicRatings(env, p) {
  let failed = false;
  const fail = () => { failed = true; return null; };
  const sources = ((await KINDS[p.kind](p, env, fail).catch(fail)) || []).filter(Boolean);
  const score = sources.length ? Math.round((sources.reduce((a, s) => a + s.score10, 0) / sources.length) * 10) / 10 : null;
  return { data: { score, sources }, ttl: failed ? HOUR : sources.length ? WEEK : DAY };
}

export function makePublicRatingRoutes({ json, fail, burst, tooMany }) {
  return {
    async 'GET /ratings/public'({ env, request, me }) {
      const sp = new URL(request.url).searchParams;
      const kind = sp.get('kind') || '';
      if (!Object.hasOwn(KINDS, kind)) return fail(400, 'Нет такого вида.');
      const title = (sp.get('title') || '').trim().slice(0, 160);
      const year = yr(sp.get('year'));
      const id = ID_RE[kind].test(sp.get('id') || '') ? sp.get('id') : '';
      // без ключа OMDb не кэшируем: появится ключ — появятся и оценки
      if ((!id && !titleKey(title)) || (KINDS[kind] === films && !env.OMDB_KEY)) return json({ score: null, sources: [] });
      await env.DB.prepare('CREATE TABLE IF NOT EXISTS public_ratings (k TEXT PRIMARY KEY, data TEXT NOT NULL, until INTEGER NOT NULL)').run();
      const key = [kind, titleKey(title), year, id].join('|');
      const now = Date.now();
      const row = await env.DB.prepare('SELECT data FROM public_ratings WHERE k = ?1 AND until > ?2').bind(key, now).first();
      if (row) return json(JSON.parse(row.data));
      // считаются только походы к источникам: сетка карточек из кэша не упирается в лимит
      if (burst('pubrate:' + me.id, 30, 60e3)) return tooMany(1);
      const { data, ttl } = await publicRatings(env, { kind, title, year, id });
      await env.DB.prepare('INSERT INTO public_ratings (k, data, until) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET data = ?2, until = ?3')
        .bind(key, JSON.stringify(data), now + ttl).run();
      return json(data);
    },
  };
}
