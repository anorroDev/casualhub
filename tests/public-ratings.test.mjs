// Публичные оценки: строгое совпадение названия и года, источники падают по отдельности, кэш. Сеть подменена.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { makePublicRatingRoutes, pick } from '../functions/_lib/public-ratings.js';

const HOSTS = ['v3.sg.media-imdb.com', 'www.omdbapi.com', 'www.wikidata.org', 'graphql.anilist.co', 'api.jikan.moe', 'shikimori.io', 'store.steampowered.com', 'api.steampowered.com', 'openlibrary.org', 'www.googleapis.com'];
let asked = [];
const net = (reply) => {
  asked = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    assert.ok(HOSTS.includes(u.hostname), 'чужой адрес ' + url);
    assert.ok(init.signal, 'без таймаута ' + url);
    asked.push(u);
    const d = reply(u);
    if (d === undefined) throw new Error('нет ответа для ' + url);
    return new Response(JSON.stringify(d));
  };
};
function setup(extra = {}) {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql) => {
    let args = [];
    const st = { bind: (...a) => { args = a; return st; }, run: async () => db.prepare(sql).run(...args), first: async () => db.prepare(sql).get(...args) || null };
    return st;
  };
  const env = { DB: { prepare }, ...extra };
  const json = (d, status = 200) => ({ status, d });
  const route = makePublicRatingRoutes({ json, fail: (s, e) => json({ error: e }, s), burst: () => 0, tooMany: () => json({}, 429) })['GET /ratings/public'];
  const get = (q) => route({ env, me: { id: 1 }, request: new Request('https://x/api/ratings/public?' + new URLSearchParams(q)) });
  const rows = () => db.prepare('SELECT k, until FROM public_ratings').all();
  return { get, rows };
}
const names = (r) => r.d.sources.map((s) => s.name);
const days = (rows) => (rows[0].until - Date.now()) / 864e5;

test('pick: название целиком, год ±1, двое одноимённых — ничего', () => {
  const c = [{ id: 1, names: ['Dune'], year: 1984 }, { id: 2, names: ['Dune'], year: 2021 }, { id: 3, names: ['Dune: Part Two'], year: 2024 }];
  assert.equal(pick(c, 'dune', 2021).id, 2);
  assert.equal(pick(c, 'Dune', 2022).id, 2);
  assert.equal(pick(c, 'Dune', 0), null);
  assert.equal(pick(c, 'Dune', 2000), null);
  assert.equal(pick(c, 'Dun', 2021), null);
});

const OMDB = { Response: 'True', Type: 'movie', imdbRating: '8.0', Metascore: '74', Ratings: [{ Source: 'Rotten Tomatoes', Value: '83%' }] };

test('фильм: три оценки из OMDb, среднее, второй раз из кэша на неделю', async () => {
  const { get, rows } = setup({ OMDB_KEY: 'k' });
  net((u) => (u.hostname === 'v3.sg.media-imdb.com' ? { d: [{ id: 'tt1160419', l: 'Dune', y: 2021, qid: 'movie' }, { id: 'tt0142032', l: 'Dune', y: 2000, qid: 'tvMiniSeries' }] } : OMDB));
  const r = await get({ kind: 'film', title: 'Dune', year: '2021' });
  assert.deepEqual(names(r), ['IMDb', 'Rotten Tomatoes', 'Metacritic']);
  assert.equal(r.d.score, 7.9);
  assert.equal(r.d.sources[0].url, 'https://www.imdb.com/title/tt1160419/');
  assert.ok(days(rows()) > 6.9);
  net(() => undefined);
  assert.deepEqual((await get({ kind: 'film', title: 'DUNE', year: '2021' })).d, r.d);
  assert.equal(asked.length, 0);
});

test('фильм: чужой год — пусто на день; без ключа — без запросов и без кэша', async () => {
  const a = setup({ OMDB_KEY: 'k' });
  net(() => ({ d: [{ id: 'tt1160419', l: 'Dune', y: 2021, qid: 'movie' }] }));
  assert.deepEqual((await a.get({ kind: 'film', title: 'Dune', year: '1984' })).d, { score: null, sources: [] });
  assert.ok(days(a.rows()) <= 1 && days(a.rows()) > 0.9);
  net(() => undefined);
  assert.deepEqual((await setup().get({ kind: 'film', title: 'Dune' })).d.sources, []);
  assert.equal(asked.length, 0);
});

test('фильм по-русски: Wikidata, только полное совпадение названия', async () => {
  const { get } = setup({ OMDB_KEY: 'k' });
  net((u) => {
    if (u.hostname === 'www.omdbapi.com') return OMDB;
    if (u.searchParams.get('action') === 'wbsearchentities') return { search: [{ id: 'Q1', label: 'Дюна' }, { id: 'Q2', label: 'Дюна: Часть вторая' }] };
    assert.equal(u.searchParams.get('entity'), 'Q1');
    const prop = u.searchParams.get('property');
    return { claims: { [prop]: [{ mainsnak: { datavalue: { value: prop === 'P345' ? 'tt1160419' : { time: '+2021-09-03T00:00:00Z' } } } }] } };
  });
  assert.equal((await get({ kind: 'film', title: 'Дюна', year: '2021' })).d.sources.length, 3);
});

const AL = { data: { Page: { media: [{ id: 21, idMal: 20, format: 'TV', averageScore: 80, startDate: { year: 2002 }, synonyms: [], title: { romaji: 'Naruto' } }] } } };

test('аниме: код MAL от AniList, Jikan и Shikimori по нему; один упал — остальные есть, кэш на час', async () => {
  const { get, rows } = setup();
  net((u) => (u.hostname === 'graphql.anilist.co' ? AL : u.hostname === 'shikimori.io' && u.pathname === '/api/animes/20' ? { id: 20, score: '7.9' } : undefined));
  const r = await get({ kind: 'anime', title: 'Naruto' });
  assert.deepEqual(names(r), ['AniList', 'Shikimori']);
  assert.ok(asked.some((u) => u.pathname === '/v4/anime/20'));
  assert.ok(days(rows()) < 0.05);
});

test('аниме по-русски: код находит Shikimori', async () => {
  const { get } = setup();
  net((u) => (u.hostname === 'graphql.anilist.co' ? AL : u.hostname === 'api.jikan.moe' ? { data: { mal_id: 20, score: 8 } }
    : [{ id: 20, name: 'Naruto', russian: 'Наруто', aired_on: '2002-10-03', score: '7.9' }, { id: 1735, name: 'Naruto: Shippuuden', russian: 'Наруто: Ураганные хроники', score: '8.2' }]));
  assert.deepEqual(names(await get({ kind: 'anime', title: 'Наруто' })), ['AniList', 'MyAnimeList', 'Shikimori']);
});

const STEAM_REVIEWS = { response: { store_items: [{ reviews: { summary_filtered: { percent_positive: 98, review_count: 100 } } }] } };
test('игра: название магазина с пометкой издания — та же игра', async () => {
  net((u) => (u.pathname === '/api/storesearch/' ? { items: [{ type: 'app', id: 292030, name: 'The Witcher® 3: Wild Hunt — Remastered' }, { type: 'app', id: 5, name: 'The Witcher 3: Wild Hunt — Songs of the Past' }] }
    : u.pathname === '/api/appdetails' ? {} : STEAM_REVIEWS));
  assert.deepEqual(names(await setup().get({ kind: 'game', title: 'The Witcher 3: Wild Hunt' })), ['Steam']);
});

test('игра: отзывы Steam и Metacritic; год не сходится — ничего', async () => {
  const app = { 400: { success: true, data: { release_date: { date: '10 Oct, 2007' }, metacritic: { score: 90, url: 'https://evil.example/x' } } } };
  net((u) => (u.pathname === '/api/storesearch/' ? { items: [{ type: 'app', id: 400, name: 'Portal' }, { type: 'app', id: 620, name: 'Portal 2' }] }
    : u.pathname === '/api/appdetails' ? app : STEAM_REVIEWS));
  const { get } = setup();
  const r = await get({ kind: 'game', title: 'Portal', year: '2007' });
  assert.deepEqual(names(r), ['Steam', 'Metacritic']);
  assert.equal(r.d.score, 9.4);
  assert.equal(r.d.sources[1].url, undefined);
  assert.deepEqual((await get({ kind: 'game', title: 'Portal', year: '1990' })).d.sources, []);
});

test('книга: Google Books берёт только того же автора; два автора без года — ничего', async () => {
  const docs = [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], first_publish_year: 1965, ratings_average: 4.4, ratings_count: 50 }];
  const vol = (a, avg) => ({ volumeInfo: { title: 'Dune', authors: [a], averageRating: avg, ratingsCount: 9 } });
  net((u) => (u.hostname === 'openlibrary.org' ? { docs } : { items: [vol('Brian Herbert', 1), vol('Frank Herbert', 4)] }));
  const r = await setup().get({ kind: 'book', title: 'Dune' });
  assert.deepEqual(r.d.sources.map((s) => [s.name, s.score10]), [['Open Library', 8.8], ['Google Books', 8]]);
  docs.push({ key: '/works/OL2W', title: 'Dune', author_name: ['Someone Else'], ratings_count: 5 });
  assert.deepEqual((await setup().get({ kind: 'book', title: 'Dune' })).d.sources, []);
});

test('чужой вид и кривой код не уходят наружу', async () => {
  net(() => undefined);
  const { get } = setup();
  assert.equal((await get({ kind: 'music', title: 'x' })).status, 400);
  assert.equal((await get({ kind: 'constructor', title: 'x' })).status, 400);
  assert.deepEqual((await get({ kind: 'anime', id: '../../x' })).d.sources, []);
  assert.equal(asked.length, 0);
});
