// «Угадай по пикселям»: какой тайтл в какой день, поиск обложки, картинка без метаданных и без настоящего адреса,
// попытки (атомарно, двойное нажатие), гость, перенос в аккаунт, опыт. node --test tests/game-pixel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { POOL, loadPool, riddleOf, norm, isRight, SECRET_FROM } from '../functions/_lib/riddle.js';
import { loadOrderKey } from '../functions/_lib/answers.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makePixelRoutes, candidatesOf, numberOf, replay, statsOf, stripMeta, tinyUrl, coverFor, nextDay, namesOf, PIXEL_PUBLIC, STEPS, MAX_TRIES, LEVELS, triesOf, TRY_MS, GRACE_MS, timeOf } from '../functions/_lib/game-pixel.js';
import { DIFF } from '../functions/_lib/game-diff.js';
import { ANSWERS_KEY, NO_KEY } from './answers-key.mjs';
if (ANSWERS_KEY) await loadPool({ ANSWERS_KEY }); // тайтлы — в зашифрованных ответах (answers.js)

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: p.run(...args).changes } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
// Cache API в памяти: ключ — адрес запроса
function fakeCache() {
  const m = new Map();
  const key = (r) => (typeof r === 'string' ? r : r.url);
  return {
    m,
    async match(r) { const v = m.get(key(r)); return v ? new Response(v.body.slice(), { headers: v.headers }) : undefined; },
    async put(r, res) { m.set(key(r), { body: new Uint8Array(await res.arrayBuffer()), headers: Object.fromEntries(res.headers) }); },
  };
}
const txt = (s) => [...Buffer.from(s, 'utf8')];
const seg = (mk, payload) => [0xff, mk, ((payload.length + 2) >> 8) & 255, (payload.length + 2) & 255, ...payload];
// «JPEG» с названием в EXIF, XMP и комментариях: декодировать его не нужно, нужны только маркеры
function jpeg(secret, w = 600, h = 900) {
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, txt('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...seg(0xe1, [...txt('Exif\0\0'), ...txt(secret)]),
    ...seg(0xe1, txt('http://ns.adobe.com/xap/1.0/\0<dc:title>' + secret + '</dc:title>')),
    ...seg(0xed, txt('Photoshop 3.0\0' + secret)),
    ...seg(0xfe, txt('cover of ' + secret)),
    ...seg(0xe2, [...txt('ICC_PROFILE\0'), 1, 1, 9, 9]),
    ...seg(0xee, [...txt('Adobe'), 0, 100, 0, 0, 0, 0, 1]),
    ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
    ...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]),
    0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78,
    ...seg(0xfe, txt('late ' + secret)),
    ...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]),
    0x9a, 0xbc,
    0xff, 0xd9,
    ...txt('trailer ' + secret),
  ]);
}
const has = (bytes, s) => Buffer.from(bytes).includes(Buffer.from(s, 'utf8'));
const hasSeq = (bytes, seq) => Buffer.from(bytes).includes(Buffer.from(seq));

// источники обложек: IMDb (фильмы и сериалы), AniList (аниме), Steam (игры — через works.cover), картинки — JPEG с названием.
// none — названия без обложки, broken — источник отвечает ошибкой для этих названий
function sources({ none = new Set(), broken = new Set() } = {}) {
  const calls = [];
  const ok = (d) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } });
  const byName = (t, q) => POOL.find((x) => t.includes(x.t) && [x.en, x.a].filter(Boolean).some((n) => norm(n) === norm(q)));
  const fetcher = async (url, init = {}) => {
    calls.push(url);
    const u = new URL(url);
    if (u.hostname === 'v3.sg.media-imdb.com') {
      const q = decodeURIComponent(u.pathname.split('/').pop().replace(/\.json$/, ''));
      const r = byName(['movie', 'series'], q);
      if (r && broken.has(r.a)) return new Response('busy', { status: 503 });
      const d = r && !none.has(r.a) ? [{ id: 'tt' + (1000000 + POOL.indexOf(r)), l: r.en || r.a, y: r.y, qid: r.t === 'series' ? 'tvSeries' : 'movie', i: { imageUrl: `https://m.media-amazon.com/images/M/${encodeURIComponent(r.en || r.a)}._V1_SX300.jpg` } }] : [];
      return ok({ d });
    }
    if (u.hostname === 'graphql.anilist.co') {
      const r = byName(['anime'], JSON.parse(init.body).variables.s);
      if (r && broken.has(r.a)) return new Response('busy', { status: 503 });
      const media = r && !none.has(r.a) ? [{ type: 'ANIME', format: 'TV', isAdult: false, title: { english: r.en, romaji: r.en }, startDate: { year: r.y }, genres: [], coverImage: { extraLarge: `https://s4.anilist.co/file/${encodeURIComponent(r.en)}-xl.jpg`, large: `https://s4.anilist.co/file/${encodeURIComponent(r.en)}-l.jpg` }, studios: { nodes: [] }, staff: { edges: [] } }] : [];
      return ok({ data: { m: { media }, p: { staff: [] }, s: { studios: [] } } });
    }
    if (/wikidata\.org|wikipedia\.org/.test(u.hostname)) return ok({});
    if (/media-amazon\.com|anilist\.co|steamstatic\.com|wikimedia\.org/.test(u.hostname)) return new Response(jpeg(decodeURIComponent(u.pathname)), { headers: { 'content-type': 'image/jpeg' } });
    return new Response('nope', { status: 404 });
  };
  const works = {
    // Steam: игра находится под своим английским названием
    cover: async (kind, q) => {
      const r = byName(['game'], q);
      if (r && broken.has(r.a)) throw new Error('steam 503');
      return r && !none.has(r.a) ? [{ id: String(10 + POOL.indexOf(r)), title: r.en || r.a, art: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(r.en || r.a)}/library_600x900.jpg`, alt: '' }] : [];
    },
    steam: async () => [], latin: async () => [], translit: (s) => s, genres: () => [],
  };
  return { fetcher, works, calls };
}

const DAY = 864e5;
const shift = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
// полдень по Киеву этого дня
const noon = (day) => Date.parse(day + 'T10:00:00Z');
const at = async (t, fn) => { const real = Date.now; Date.now = () => t; try { return await fn(); } finally { Date.now = real; } };
function setup(src = sources()) {
  const env = { DB: fakeD1() };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  q("INSERT INTO users (id, username, uname) VALUES ('u1', 'Аня', 'anya'), ('f1', 'Боря', 'borya'), ('f2', 'Вика', 'vika')");
  q("INSERT INTO friendships (a, b, status) VALUES ('u1', 'f1', 'accepted'), ('f2', 'u1', 'pending')");
  const given = [], cache = fakeCache();
  const routes = makePixelRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (req) => (req && req.body) || {},
    currentUser: async (e, req) => (req && req.user) || null, clientIp: () => '203.0.113.7',
    lvGive: async (e, req, me, uid, items) => { given.push({ uid, items }); },
    cache, fetch: src.fetcher, works: src.works,
  });
  const call = (key, { user = null, body = null, url = 'https://casualhub.test/api' + key.split(' ')[1] } = {}) => routes[key]({ env, request: { user, body, url, headers: new Headers() }, me: user });
  return { env, routes, call, given, cache, src };
}
// начать попытку в момент t и ответить через 1 с (по умолчанию) — как играет палец на странице
const begin = (call, user, day, T, diff = 1) => at(T, () => call('POST /games/pixel/start', { user, body: { day, diff } }));
const answer = (call, user, T, body) => at(T + 1000, () => call('POST /games/pixel/guess', { user, body }));
const pickRow = (env, day) => env.DB.raw.prepare('SELECT idx, art, alt FROM pixel_days WHERE day = ?').get(day);
const wrongFor = (r, k = 0) => POOL.filter((x) => x !== r && !isRight(r, x.a) && !isRight(r, x.en || ''))[k].a;
// первый день с 1 декабря, когда картинка — тайтл этого вида
const dayOf = (t) => { for (let i = 0; i < 400; i++) { const d = shift('2026-11-26', i); if (POOL[candidatesOf(d)[0]].t === t) return d; } throw new Error(t); };

test('день: №1 — 1 декабря 2026, свой порядок, не загадка дня и не недавняя картинка', { skip: NO_KEY }, () => {
  assert.equal(numberOf('2026-11-26'), 1);
  assert.equal(numberOf('2026-12-12'), 17);
  assert.equal(numberOf('2026-11-20'), 1, 'до запуска — №1');
  assert.deepEqual(candidatesOf('2026-12-05'), candidatesOf('2026-12-05'), 'день — всегда тот же порядок');
  const firsts = new Set();
  for (let i = 0; i < 400; i++) {
    const d = shift('2026-11-26', i), c = candidatesOf(d);
    assert.ok(!c.includes(POOL.indexOf(riddleOf(d).r)), 'в день загадки её тайтл картинкой не бывает: ' + d);
    if (i < POOL.length) firsts.add(c[0]);
  }
  assert.ok(firsts.size >= POOL.length - 3, 'за круг почти все тайтлы, без повторов подряд: ' + firsts.size);
  const c = candidatesOf('2026-12-07'), recent = new Set([c[0], c[1]]);
  assert.equal(candidatesOf('2026-12-07', recent)[0], c[2], 'недавние картинки пропускаются');
  assert.equal(namesOf().length, POOL.length);
  assert.ok(namesOf().every((x) => typeof x.a === 'string' && Array.isArray(x.al)));
  assert.deepEqual(STEPS, [6, 9, 14, 22, 36, 0]);
  assert.deepEqual(PIXEL_PUBLIC, [], 'игра только со входом');
});

test('новая картинка: полночь по Киеву зимой и летом', () => {
  assert.equal(new Date(nextDay(Date.UTC(2026, 10, 26, 15))).toISOString(), '2026-11-26T22:00:00.000Z');
  assert.equal(new Date(nextDay(Date.UTC(2027, 5, 26, 15))).toISOString(), '2027-06-26T21:00:00.000Z');
  assert.equal(new Date(nextDay(Date.UTC(2026, 10, 26, 22, 30))).toISOString(), '2026-11-27T22:00:00.000Z', 'после полуночи — уже следующая');
});

test('попытки по порядку: первый верный ответ заканчивает игру, шестой мимо — тоже', { skip: NO_KEY }, () => {
  const r = POOL.find((x) => x.en === 'The Witcher 3: Wild Hunt');
  assert.deepEqual(replay(r, ['Skyrim', '', 'ведьмак 3', 'Doom']), { tries: ['Skyrim', '', 'ведьмак 3'], solved: true, over: false });
  assert.deepEqual(replay(r, ['a', 'b', 'c', 'd', 'e', 'f', 'g']).tries.length, 6);
  assert.equal(replay(r, ['a', 'b', 'c', 'd', 'e', 'f']).over, true);
  assert.deepEqual(replay(r, 'не список'), { tries: [], solved: false, over: false });
  assert.equal(replay(r, ['x'.repeat(200)]).tries[0].length, 80);
});

test('рекорды: сыграно, угадано, серия, лучшая серия, с какой попытки', () => {
  const rows = [
    { day: '2026-12-10', n: 2, solved: 1 }, { day: '2026-12-09', n: 6, solved: 0 }, { day: '2026-12-08', n: 1, solved: 1 },
    { day: '2026-12-07', n: 3, solved: 1 }, { day: '2026-12-06', n: 3, solved: 1 }, { day: '2026-12-05', n: 2, solved: 0 },
  ];
  assert.deepEqual(statsOf(rows, '2026-12-10'), { played: 5, won: 4, streak: 1, best: 3, dist: [1, 1, 2, 0, 0, 0] });
  assert.equal(statsOf(rows, '2026-12-11').streak, 1, 'сегодня ещё не играл — серия до вчера');
  assert.deepEqual(statsOf([], '2026-12-10'), { played: 0, won: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] });
});

test('картинка без метаданных: JPEG, PNG и WebP; заглушки и чужие форматы — нет', () => {
  const j = stripMeta(jpeg('The Witcher 3'));
  assert.equal(j.type, 'image/jpeg');
  assert.deepEqual([j.w, j.h], [600, 900]);
  assert.ok(!has(j.bytes, 'Witcher'), 'ни EXIF, ни XMP, ни Photoshop, ни комментариев, ни хвоста после конца');
  assert.ok(has(j.bytes, 'ICC_PROFILE') && has(j.bytes, 'Adobe') && has(j.bytes, 'JFIF'), 'цвета (ICC, Adobe) остаются');
  assert.ok(hasSeq(j.bytes, [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78]) && hasSeq(j.bytes, [0x9a, 0xbc, 0xff, 0xd9]), 'данные кадров — как были');
  assert.equal(stripMeta(jpeg('x', 40, 40)), null, 'маленькая — это заглушка, а не обложка');
  // PNG: IHDR, текст с названием, данные, конец
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); Buffer.from(data).copy(b, 8); return [...b]; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(300, 0); ihdr.writeUInt32BE(450, 4); ihdr[8] = 8; ihdr[9] = 2;
  const png = new Uint8Array([0x89, ...txt('PNG\r\n\x1a\n'), ...chunk('IHDR', [...ihdr]), ...chunk('tEXt', txt('Title\0Dune')), ...chunk('iTXt', txt('XML:com.adobe.xmp\0\0\0\0\0Dune')), ...chunk('IDAT', [1, 2, 3]), ...chunk('IEND', [])]);
  const p = stripMeta(png);
  assert.equal(p.type, 'image/png');
  assert.deepEqual([p.w, p.h], [300, 450]);
  assert.ok(!has(p.bytes, 'Dune') && has(p.bytes, 'IDAT') && has(p.bytes, 'IEND'));
  // WebP: VP8X с флагами EXIF и XMP, картинка, EXIF и XMP
  const rc = (type, data) => { const b = Buffer.alloc(8 + data.length + (data.length & 1)); b.write(type, 0, 'latin1'); b.writeUInt32LE(data.length, 4); Buffer.from(data).copy(b, 8); return [...b]; };
  const vp8x = [0x0c, 0, 0, 0, 299 & 255, 299 >> 8, 0, 449 & 255, 449 >> 8, 0];
  const body = [...txt('WEBP'), ...rc('VP8X', vp8x), ...rc('VP8 ', [1, 2, 3, 4, 5]), ...rc('EXIF', txt('Exif\0\0Matrix')), ...rc('XMP ', txt('<x>Matrix</x>'))];
  const riff = Buffer.alloc(8); riff.write('RIFF', 0, 'latin1'); riff.writeUInt32LE(body.length, 4);
  const w = stripMeta(new Uint8Array([...riff, ...body]));
  assert.equal(w.type, 'image/webp');
  assert.deepEqual([w.w, w.h], [300, 450]);
  const wb = Buffer.from(w.bytes);
  assert.ok(!has(w.bytes, 'Matrix') && !has(w.bytes, 'EXIF') && has(w.bytes, 'VP8 '));
  assert.equal(wb.readUInt32LE(4), wb.length - 8, 'размер RIFF пересчитан');
  assert.equal(wb[20] & 0x0c, 0, 'флагов EXIF и XMP в VP8X больше нет');
  assert.equal(stripMeta(new Uint8Array([...txt('GIF89a'), ...Array(40).fill(0)])), null);
  assert.equal(stripMeta(new Uint8Array(10)), null);
});

test('обложка: Steam по точному названию, фильм — по году, аниме — как ни пиши, игра — по Wikidata и Википедии', { skip: NO_KEY }, async () => {
  const get = (map) => async (url) => { for (const [re, v] of map) if (re.test(url)) return typeof v === 'function' ? v(url) : v; return {}; };
  const deps = (map, cover = async () => []) => ({ get: get(map), cover, steam: async () => [], latin: async () => [], translit: (s) => s, genres: () => [], lang: 'en', geo: null });
  const doom = POOL.find((x) => x.a === 'Doom');
  const steam = async () => [{ id: '0', title: 'DOOM (1993)', art: 'https://x.steamstatic.com/1993.jpg' }, { id: '1', title: 'DOOM Eternal', art: 'https://x.steamstatic.com/eternal.jpg' }, { id: '2', title: 'DOOM', art: 'https://x.steamstatic.com/doom.jpg', alt: 'https://x.steamstatic.com/doom-h.jpg' }];
  assert.deepEqual(await coverFor(doom, deps([], steam)), { art: 'https://x.steamstatic.com/doom.jpg', alt: 'https://x.steamstatic.com/doom-h.jpg' });
  // «Король Лев»: в подсказках IMDb и мультфильм 1994 года, и фильм 2019-го — нужен первый
  const lion = POOL.find((x) => x.en === 'The Lion King');
  const imdb = [[/media-imdb/, { d: [
    { id: 'tt6105098', l: 'The Lion King', y: 2019, qid: 'movie', i: { imageUrl: 'https://m.media-amazon.com/images/M/new._V1_.jpg' } },
    { id: 'tt0110357', l: 'The Lion King', y: 1994, qid: 'movie', i: { imageUrl: 'https://m.media-amazon.com/images/M/old._V1_.jpg' } },
  ] }]];
  assert.equal((await coverFor(lion, deps(imdb))).art, 'https://m.media-amazon.com/images/M/old._V1_QL80_UX600_.jpg');
  // «Твоё имя»: у AniList «Your Name.» — с точкой
  const yn = POOL.find((x) => x.en === 'Your Name');
  const ani = [[/anilist/, { data: { m: { media: [{ type: 'ANIME', format: 'MOVIE', isAdult: false, title: { english: 'Your Name.', romaji: 'Kimi no Na wa.' }, startDate: { year: 2016 }, genres: [], coverImage: { extraLarge: 'https://s4.anilist.co/file/yn.jpg', large: 'https://s4.anilist.co/file/yn-l.jpg' }, studios: { nodes: [] }, staff: { edges: [] } }] }, p: { staff: [] }, s: { studios: [] } } }]];
  assert.deepEqual(await coverFor(yn, deps(ani)), { art: 'https://s4.anilist.co/file/yn.jpg', alt: 'https://s4.anilist.co/file/yn-l.jpg' });
  // Minecraft в Steam нет: Wikidata (дата — ранний доступ 2009 года, а в списке 2011) и обложка из английской Википедии
  const mc = POOL.find((x) => x.a === 'Minecraft');
  const wd = [
    [/list=search/, { query: { search: [{ title: 'Q49740' }] } }],
    [/query\.wikidata\.org/, { results: { bindings: [{ g: { value: 'http://www.wikidata.org/entity/Q49740' }, links: { value: '150' }, en: { value: 'Minecraft' }, date: { value: '2009-05-17T00:00:00Z' }, wiki: { value: 'https://en.wikipedia.org/wiki/Minecraft' } }] } }],
    [/en\.wikipedia\.org/, { query: { pages: { 1: { title: 'Minecraft', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/5/51/Minecraft_cover.png', width: 400, height: 560 } } } } }],
  ];
  assert.deepEqual(await coverFor(mc, deps(wd)), { art: 'https://upload.wikimedia.org/wikipedia/en/5/51/Minecraft_cover.png', alt: '' });
  // AniList находит и мангу «Твоё имя» того же года — нужна обложка фильма
  const both = [[/anilist/, { data: { m: { media: [
    { type: 'MANGA', format: 'MANGA', isAdult: false, title: { english: 'Your Name.', romaji: 'Kimi no Na wa.' }, startDate: { year: 2016 }, genres: [], coverImage: { extraLarge: 'https://s4.anilist.co/file/manga.jpg' }, studios: { nodes: [] }, staff: { edges: [{ role: 'Story & Art', node: { name: { full: 'Makoto Shinkai' } } }] } },
    { type: 'ANIME', format: 'MOVIE', isAdult: false, title: { english: 'Your Name.', romaji: 'Kimi no Na wa.' }, startDate: { year: 2016 }, genres: [], coverImage: { extraLarge: 'https://s4.anilist.co/file/film.jpg' }, studios: { nodes: [{ name: 'CoMix Wave Films' }] }, staff: { edges: [] } },
  ] }, p: { staff: [] }, s: { studios: [] } } }]];
  assert.equal((await coverFor(yn, deps(both))).art, 'https://s4.anilist.co/file/film.jpg');
  // у AniList экранизации — с пометкой в скобках, нужная — по году: OVA 1993 и 2000 года не подходят, сериал 2012-го — да
  const jojo = POOL.find((x) => x.en === "JoJo's Bizarre Adventure");
  const al = (en, year, file, fmt = 'TV') => ({ type: 'ANIME', format: fmt, isAdult: false, title: { english: en, romaji: en }, startDate: { year }, genres: [], coverImage: { extraLarge: 'https://s4.anilist.co/file/' + file }, studios: { nodes: [{ name: 'Studio ' + file }] }, staff: { edges: [] } });
  const jj = [[/anilist/, { data: { m: { media: [al("JoJo's Bizarre Adventure", 1993, 'ova.jpg', 'OVA'), al("JoJo's Bizarre Adventure (TV)", 2012, 'jojo.jpg'), al("JoJo's Bizarre Adventure (2000)", 2000, 'ova2.jpg', 'OVA')] }, p: { staff: [] }, s: { studios: [] } } }]];
  assert.equal((await coverFor(jojo, deps(jj))).art, 'https://s4.anilist.co/file/jojo.jpg');
  // Ведьмак 3: в Steam он теперь «— Remastered» (точного названия нет), в Wikidata есть код Steam. Картинка статьи — фото
  // с Викисклада, а не коробка: берём Steam. Коробка из английской Википедии (/wikipedia/en/) была бы первой
  const w3 = POOL.find((x) => x.en === 'The Witcher 3: Wild Hunt');
  const w3map = (thumb) => [
    [/list=search/, { query: { search: [{ title: 'Q17561' }] } }],
    [/query\.wikidata\.org/, { results: { bindings: [{ g: { value: 'http://www.wikidata.org/entity/Q17561' }, links: { value: '90' }, en: { value: 'The Witcher 3: Wild Hunt' }, date: { value: '2015-05-19T00:00:00Z' }, steam: { value: '292030' }, wiki: { value: 'https://en.wikipedia.org/wiki/The_Witcher_3:_Wild_Hunt' } }] } }],
    [/en\.wikipedia\.org/, { query: { pages: { 1: { title: 'The Witcher 3: Wild Hunt', thumbnail: { source: thumb, width: 600, height: 400 } } } } }],
  ];
  const w3deps = (thumb) => ({ ...deps(w3map(thumb), async () => [{ id: '292030', title: 'The Witcher 3: Wild Hunt — Remastered', art: 'https://x.steamstatic.com/w3.jpg' }]),
    steam: async (list) => list.map((i) => ({ id: String(i.id), title: 'The Witcher 3: Wild Hunt — Remastered', art: 'https://x.steamstatic.com/w3.jpg', alt: 'https://x.steamstatic.com/w3-h.jpg', tall: true })) });
  assert.equal((await coverFor(w3, w3deps('https://upload.wikimedia.org/wikipedia/commons/0/0b/Unboxing.jpg'))).art, 'https://x.steamstatic.com/w3.jpg');
  assert.deepEqual(await coverFor(w3, w3deps('https://upload.wikimedia.org/wikipedia/en/0/0c/Witcher_3_cover_art.jpg')), { art: 'https://upload.wikimedia.org/wikipedia/en/0/0c/Witcher_3_cover_art.jpg', alt: 'https://x.steamstatic.com/w3.jpg' });
  // не то название или совсем не тот год — обложки нет
  const off = [[/media-imdb/, { d: [{ id: 'tt1', l: 'The Lion King', y: 1960, qid: 'movie', i: { imageUrl: 'https://m.media-amazon.com/images/M/z._V1_.jpg' } }, { id: 'tt2', l: 'The Lion Guard', y: 1994, qid: 'tvSeries', i: { imageUrl: 'https://m.media-amazon.com/images/M/g._V1_.jpg' } }] }]];
  assert.equal(await coverFor(lion, deps(off)), null);
});

test('игра: гостю игры нет; обложка ищется один раз в день; до «Начать» ни картинки, ни названия; попытки и опыт', { skip: NO_KEY }, async () => {
  const day = dayOf('movie'), T = noon(day);
  const { env, call, given, src, cache } = setup();
  const u1 = { id: 'u1' };
  // гость: состояние без картинки и 401 на всё остальное
  const gs = await at(T, () => call('GET /games/pixel'));
  assert.deepEqual([gs.ready, gs.signed, gs.img, gs.tries, gs.answer], [true, false, '', [], null]);
  for (const k of ['POST /games/pixel/start', 'POST /games/pixel/guess', 'POST /games/pixel/leave', 'GET /games/pixel/names', 'GET /games/pixel/img']) {
    assert.equal((await at(T, () => call(k, { body: { day, guess: 'x' }, url: 'https://casualhub.test/api/games/pixel/img?d=' + day }))).status, 401, k);
  }
  const s = await at(T, () => call('GET /games/pixel', { user: u1 }));
  assert.equal(s.ready, true);
  assert.equal(s.day, day);
  assert.equal(s.n, numberOf(day));
  assert.deepEqual([s.max, s.tries, s.solved, s.over, s.answer, s.img, s.live], [MAX_TRIES, [], false, false, null, '', false], 'до «Начать» картинки нет');
  const row = pickRow(env, day), r = POOL[row.idx];
  assert.equal(row.idx, candidatesOf(day)[0]);
  const text = JSON.stringify(s).toLowerCase();
  for (const n of [r.a, r.en, row.art].filter(Boolean)) assert.ok(!text.includes(n.toLowerCase()), 'до конца игры на страницу не уходит: ' + n);
  const noImg = await at(T, () => call('GET /games/pixel/img', { user: u1, url: 'https://casualhub.test/api/games/pixel/img?d=' + day }));
  assert.equal(noImg.status, 404, 'до «Начать» картинку не отдаём');
  assert.equal((await answer(call, u1, T, { day, guess: 'Doom' })).status, 409, 'ответ без «Начать» не принимается');
  const lookups = src.calls.length;
  const st = await begin(call, u1, day, T);
  assert.deepEqual([st.live, st.ms, st.limit, st.img], [true, 15e3, 15e3, '/api/games/pixel/img?d=' + day]);
  await at(T + 60e3, () => call('GET /games/pixel'));
  assert.equal(src.calls.length, lookups, 'второй раз за день источники не спрашиваются');
  assert.ok([...cache.m.keys()].some((k) => k.includes('/img/' + day)), 'картинка уже в кэше');

  const w1 = wrongFor(r), w2 = wrongFor(r, 1);
  let x = await answer(call, u1, T, { day, guess: w1, at: 0 });
  assert.deepEqual([x.right, x.tries, x.answer], [false, [w1], null]);
  // после ответа попытка кончилась: следующая — с новым «Начать»
  assert.equal((await answer(call, u1, T, { day, guess: w2, at: 1 })).status, 409, 'вторая попытка без нового «Начать» — нет');
  await begin(call, u1, day, T + 2000);
  assert.equal((await at(T + 3000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: '  ' + w1.toUpperCase() + '!', at: 1 } }))).status, 400, 'тот же ответ второй раз не тратит попытку');
  assert.equal((await at(T + 3000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: '   ', at: 1 } }))).status, 400);
  x = await at(T + 3000, () => call('POST /games/pixel/guess', { user: u1, body: { day, skip: true, at: 1 } }));
  assert.deepEqual([x.right, x.tries], [false, [w1, '']]);
  await begin(call, u1, day, T + 4000);
  x = await at(T + 5000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: w2, at: 1 } }));
  assert.deepEqual([x.right, x.stale, x.tries.length], [null, true, 2], 'страница видела старое число попыток — не засчитано');
  assert.equal((await at(T + 5000, () => call('POST /games/pixel/guess', { user: u1, body: { day: shift(day, -1), guess: w2, at: 2 } }))).status, 409, 'вчерашняя вкладка');
  x = await at(T + 5000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: (r.en || r.a).toLowerCase() + '!!', at: 2 } }));
  assert.equal(x.right, true);
  assert.equal(x.solved, true);
  assert.deepEqual(x.answer, { title: r.a, en: r.en && r.en !== r.a ? r.en : '', year: r.y, type: r.t });
  assert.deepEqual(given, [{ uid: 'u1', items: [{ kind: 'pixel', ref: day }] }], 'с 3-й попытки — без опыта за скорость');
  x = await at(T + 6000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: w2, at: 3 } }));
  assert.deepEqual([x.right, x.tries.length, given.length], [null, 3, 1], 'после конца игры попытки не идут');
  const again = await at(T + 3600e3, () => call('GET /games/pixel', { user: u1 }));
  assert.equal(again.answer.title, r.a);
  assert.deepEqual(again.stats, { played: 1, won: 1, streak: 1, best: 1, dist: [0, 0, 1, 0, 0, 0] });
  // друг сыграл с 1-й попытки: опыт и за скорость; у меня в списке «друзья сегодня» — без его ответа
  await begin(call, { id: 'f1' }, day, T);
  const f = await at(T + 1000, () => call('POST /games/pixel/guess', { user: { id: 'f1' }, body: { day, guess: r.a, at: 0 } }));
  assert.equal(f.solved, true);
  assert.deepEqual(given[1], { uid: 'f1', items: [{ kind: 'pixel', ref: day }, { kind: 'pixel_fast', ref: day }] });
  const mine = await at(T, () => call('GET /games/pixel', { user: u1 }));
  assert.deepEqual(mine.friends, [{ name: 'Боря', handle: 'borya', tries: 1, solved: true, diff: 1 }]);
  env.DB.raw.prepare("UPDATE users SET banned = 1 WHERE id = 'f1'").run(); // заблокированного админом в списке нет
  assert.deepEqual((await at(T, () => call('GET /games/pixel', { user: u1 }))).friends, []);
  env.DB.raw.prepare("UPDATE users SET banned = NULL WHERE id = 'f1'").run();
  // шесть раз мимо — игра окончена, ответ открыт, опыта нет
  const u9 = { id: 'u9' };
  for (let i = 0; i < 6; i++) { await begin(call, u9, day, T + i * 5000); x = await at(T + i * 5000 + 1000, () => call('POST /games/pixel/guess', { user: u9, body: { day, guess: wrongFor(r, i), at: i } })); }
  assert.deepEqual([x.over, x.solved, x.answer && x.answer.title, given.length], [true, false, r.a, 2]);
});

test('попытки атомарны: двойное нажатие и параллельные ответы засчитываются один раз, попыток не больше шести', { skip: NO_KEY }, async () => {
  const day = dayOf('anime'), T = noon(day);
  const { env, call } = setup();
  await at(T, () => call('GET /games/pixel'));
  const r = POOL[pickRow(env, day).idx], me = { id: 'u7' };
  await begin(call, me, day, T);
  const two = await at(T + 1000, () => Promise.all([0, 1, 2].map((k) => call('POST /games/pixel/guess', { user: me, body: { day, guess: wrongFor(r, k), at: 0 } }))));
  assert.equal(two.filter((x) => x.right === false).length, 1, 'одна попытка — один ответ');
  assert.equal(two.filter((x) => x.stale || x.status === 409 || x.right === null).length, 2);
  const row0 = env.DB.raw.prepare("SELECT n, json_array_length(tries) AS len FROM pixel_tries WHERE user_id = 'u7'").get();
  assert.deepEqual([row0.n, row0.len], [1, 1]);
  // две вкладки жмут «Начать» разом — один отсчёт; пока она идёт, второй «Начать» её не сбрасывает
  const [a, b] = await at(T + 2000, () => Promise.all([0, 1].map(() => call('POST /games/pixel/start', { user: me, body: { day } }))));
  assert.deepEqual([a.ms, b.ms], [15e3, 15e3]);
  const c = await at(T + 9000, () => call('POST /games/pixel/start', { user: me, body: { day } }));
  assert.equal(c.ms, 8000, 'повторный «Начать» не сбрасывает время');
  for (let i = 1; i < MAX_TRIES; i++) {
    await begin(call, me, day, T + 20e3 + i * 20e3);
    await at(T + 21e3 + i * 20e3, () => call('POST /games/pixel/guess', { user: me, body: { day, skip: true, at: i } }));
  }
  assert.equal(env.DB.raw.prepare("SELECT n FROM pixel_tries WHERE user_id = 'u7'").get().n, MAX_TRIES);
  const end = await at(T + 500e3, () => Promise.all([0, 1, 2].map(() => call('POST /games/pixel/guess', { user: me, body: { day, skip: true } }))));
  assert.ok(end.every((x) => x.over && x.right === null));
  assert.equal(env.DB.raw.prepare("SELECT n FROM pixel_tries WHERE user_id = 'u7'").get().n, MAX_TRIES);
});

test('картинка: только вошедшему, только пока идёт попытка (или игра кончена); без метаданных; завтрашняя и неизвестные дни — 404', { skip: NO_KEY }, async () => {
  const day = dayOf('game'), T = noon(day), u1 = { id: 'u1' };
  const { env, call, cache } = setup();
  await at(T, () => call('GET /games/pixel'));
  const row = pickRow(env, day), r = POOL[row.idx];
  assert.match(row.art, /steamstatic\.com/);
  const img = (d, user = u1, t = T) => at(t, () => call('GET /games/pixel/img', { user, url: 'https://casualhub.test/api/games/pixel/img?d=' + d }));
  assert.equal((await img(day, null)).status, 401, 'гостю — нет');
  assert.equal((await img(day)).status, 404, 'до «Начать» — нет');
  await begin(call, u1, day, T);
  const res = await img(day);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.match(res.headers.get('cache-control'), /no-store/, 'в общий кэш браузера и сети не кладём');
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.ok(!has(bytes, r.en || r.a) && !has(bytes, 'library_600x900'), 'название и адрес из метаданных вырезаны');
  for (const [, v] of res.headers) assert.ok(!v.includes('steam') && !v.includes(r.en || r.a), 'и в заголовках их нет: ' + v);
  cache.m.clear();
  assert.equal((await img(day)).status, 200, 'кэш пропал — картинка скачивается заново по адресу из pixel_days');
  assert.equal((await img(shift(day, 1))).status, 404, 'завтрашняя — нет');
  assert.equal((await img(shift(day, -3), u1, T + DAY)).status, 404, 'день без картинки');
  assert.equal((await img('../../etc')).status, 404);
  // попытка кончилась (ответ мимо): снова «Начать» — и картинка
  await at(T + 1000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: wrongFor(r), at: 0 } }));
  assert.equal((await img(day, u1, T + 2000)).status, 404, 'между попытками картинку не отдаём');
});


test('нет обложки — следующий тайтл и пометка; источник не ответил — следующий, но без пометки', { skip: NO_KEY }, async () => {
  const day = dayOf('movie'), T = noon(day), c = candidatesOf(day);
  const first = POOL[c[0]];
  const a = setup(sources({ none: new Set([first.a]) }));
  await at(T, () => a.call('GET /games/pixel'));
  assert.equal(pickRow(a.env, day).idx, c[1], 'у первого обложки нет — картинкой стал следующий');
  assert.ok([...a.cache.m.keys()].some((k) => k.includes('/none/')), 'у тайтла без обложки — пометка');
  const b = setup(sources({ broken: new Set([first.a]) }));
  await at(T, () => b.call('GET /games/pixel'));
  assert.equal(pickRow(b.env, day).idx, c[1]);
  assert.ok(![...b.cache.m.keys()].some((k) => k.includes('/none/')), 'источник просто не ответил — тайтл не помечен');
  // никто не ответил — картинки пока нет: страница спросит ещё раз, в базе ничего не записано
  const all = new Set(POOL.map((x) => x.a));
  const d = setup(sources({ broken: all }));
  const s = await at(T, () => d.call('GET /games/pixel'));
  assert.equal(s.ready, false);
  assert.equal(pickRow(d.env, day), undefined);
  assert.equal((await at(T, () => d.call('POST /games/pixel/guess', { user: { id: 'u1' }, body: { day, guess: 'Doom' } }))).status, 503);
  // через две недели тайтл, который уже был картинкой, не повторяется (даже если он первый по кругу)
  const e = setup();
  const days = Array.from({ length: 5 }, (_, i) => shift(day, i));
  for (const dd of days) await at(noon(dd), () => e.call('GET /games/pixel'));
  const idxs = days.map((dd) => pickRow(e.env, dd).idx);
  assert.equal(new Set(idxs).size, idxs.length, 'пять дней — пять разных тайтлов');
});

// ---------- сложность ----------
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// подписи кнопок сложности на странице (DESC в games/pixel/app.js)
const pageDesc = (f) => JSON.parse('[' + /const DESC = \[([^\]]*)\]/.exec(src(f))[1].replace(/'/g, '"') + ']');

test('сложность: «Дефолтный» — прежняя игра; чем сложнее, тем меньше попыток и крупнее пиксели; первая картинка у всех одна', () => {
  assert.equal(LEVELS.length, DIFF.length);
  assert.equal(LEVELS[1], STEPS, '«Дефолтный» — те же шаги');
  assert.deepEqual(LEVELS.map((s) => s.length), [8, 6, 5, 4, 3]);
  assert.deepEqual([triesOf(0), triesOf(4), triesOf(9), triesOf('2'), triesOf(undefined)], [8, 3, 6, 6, 6]);
  // 0 — картинка целиком: чётче любой
  const sharp = (v) => (v === 0 ? Infinity : v);
  for (let d = 1; d < LEVELS.length; d++) {
    for (let k = 0; k < LEVELS[d].length; k++) assert.ok(sharp(LEVELS[d][k]) <= sharp(LEVELS[d - 1][k]), `${DIFF[d].id}: попытка ${k + 1} не чётче, чем у уровня легче`);
  }
  assert.ok(LEVELS.every((s) => s[0] === STEPS[0]), 'до первой попытки картинка у всех сложностей одна: подсмотреть на лёгкой и сыграть на тяжёлой нельзя');
  assert.ok(LEVELS.slice(2).every((s) => !s.includes(0)), 'на «Сложном» и выше целиком картинку не показывают');
  // подписи кнопок на странице — с теми же числами попыток
  pageDesc('games/pixel/app.js').forEach((t, d) => assert.ok(t.startsWith(LEVELS[d].length + ' '), `подпись «${t}»: попыток — ${LEVELS[d].length}`));
  assert.ok(src('games/pixel/index.html').indexOf('/games/diff.js') < src('games/pixel/index.html').indexOf('/games/pixel/app.js'), 'diff.js — раньше app.js');
  // рекорды: «Казуальный» не в них, законченный день на своей сложности — по числу её попыток
  const rows = [
    { day: '2026-12-10', n: 2, solved: 1, diff: 0 }, { day: '2026-12-09', n: 3, solved: 0, diff: 4 }, { day: '2026-12-08', n: 3, solved: 0, diff: 2 },
    { day: '2026-12-07', n: 1, solved: 1, diff: 3 },
  ];
  assert.deepEqual(statsOf(rows, '2026-12-10'), { played: 2, won: 1, streak: 0, best: 1, dist: [1, 0, 0, 0, 0, 0] });
  assert.equal(statsOf([{ day: '2026-12-08', n: 3, solved: 0, diff: 2, done: 1 }], '2026-12-10').played, 1, 'кончился по done_at');
  assert.deepEqual(replay({ a: 'x', en: '' }, ['a', 'b', 'c', 'd'], 3), { tries: ['a', 'b', 'c'], solved: false, over: true });
});

test('сложность на сервере: выбирается с «Начать», потом закрыта; попытки и пиксели — по ней; «Казуальный» без опыта, рекордов и друзей', { skip: NO_KEY }, async () => {
  const day = dayOf('movie'), T = noon(day);
  const { env, call, given } = setup();
  const g = (user, d) => call('GET /games/pixel', { user, url: 'https://casualhub.test/api/games/pixel' + (d == null ? '' : '?d=' + d) });
  const u1 = { id: 'u1' }, f1 = { id: 'f1' };
  let s = await at(T, () => g(u1, 4));
  assert.deepEqual([s.diff, s.max, s.steps, s.lock, s.levels.length, s.limit], [4, 3, [6, 8, 10], false, 5, 6e3]);
  assert.deepEqual(s.levels.map((l) => l.max), [8, 6, 5, 4, 3]);
  assert.deepEqual(s.levels.map((l) => l.ms), [25e3, 15e3, 10e3, 8e3, 6e3]);
  assert.deepEqual([(await at(T, () => g(u1, 'x'))).diff, (await at(T, () => g(u1, 7))).diff, (await at(T, () => g(u1))).diff], [1, 1, 1], 'чужое и пустое — «Дефолтный»');
  const r = POOL[pickRow(env, day).idx], w = (k) => wrongFor(r, k);
  let x = await begin(call, u1, day, T, 4);
  assert.deepEqual([x.diff, x.lock, x.max, x.ms], [4, true, 3, 6e3]);
  x = await at(T + 2000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: w(0), at: 0 } }));
  assert.deepEqual([x.right, x.diff, x.lock, x.max], [false, 4, true, 3]);
  x = await begin(call, u1, day, T + 3000, 0);
  assert.equal(x.diff, 4, 'другая сложность в «Начать» уже не в силе');
  x = await at(T + 4000, () => call('POST /games/pixel/guess', { user: u1, body: { day, skip: true, at: 1 } }));
  assert.equal(x.diff, 4);
  await begin(call, u1, day, T + 5000, 0);
  x = await at(T + 6000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: w(1), at: 2 } }));
  assert.deepEqual([x.over, x.solved, x.tries.length, x.answer && x.answer.title], [true, false, 3, r.a], 'на «Хардкорщике» три попытки');
  assert.equal((await at(T + 7000, () => call('POST /games/pixel/guess', { user: u1, body: { day, guess: r.a, at: 3 } }))).right, null, 'после конца — ничего');
  await begin(call, f1, day, T, 0);
  x = await at(T + 1000, () => call('POST /games/pixel/guess', { user: f1, body: { day, guess: r.a, at: 0 } }));
  assert.deepEqual([x.solved, x.diff, x.max], [true, 0, 8]);
  assert.deepEqual(given, [], 'на «Казуальном» — без опыта');
  assert.deepEqual(x.stats, { played: 0, won: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] });
  assert.deepEqual((await at(T, () => g(u1))).friends, [], '«Казуальный» друга — не в списке');
  const u2 = { id: 'u2' };
  env.DB.raw.prepare("INSERT INTO users (id, username, uname) VALUES ('u2', 'Гена', 'gena')").run();
  env.DB.raw.prepare("INSERT INTO friendships (a, b, status) VALUES ('u1', 'u2', 'accepted')").run();
  await begin(call, u2, day, T, 2);
  await at(T + 1000, () => call('POST /games/pixel/guess', { user: u2, body: { day, skip: true, at: 0 } }));
  await begin(call, u2, day, T + 2000, 1);
  x = await at(T + 3000, () => call('POST /games/pixel/guess', { user: u2, body: { day, guess: r.en || r.a, at: 1 } }));
  assert.deepEqual([x.solved, x.diff, x.max], [true, 2, 5]);
  assert.deepEqual(given, [{ uid: 'u2', items: [{ kind: 'pixel', ref: day }, { kind: 'pixel_fast', ref: day }] }]);
  assert.deepEqual((await at(T, () => g(u1))).friends, [{ name: 'Гена', handle: 'gena', tries: 2, solved: true, diff: 2 }]);
  const u3 = { id: 'u3' };
  const both = await at(T, () => Promise.all([3, 0].map((d) => call('POST /games/pixel/start', { user: u3, body: { day, diff: d } }))));
  assert.equal(both[0].diff, both[1].diff, 'обе вкладки видят записанную сложность');
});

test('время на попытку: 25/15/10/8/6 с; в срок и запас на сеть — принято, позже — пустая попытка, даже верный ответ не принят', { skip: NO_KEY }, async () => {
  assert.deepEqual(TRY_MS, [25e3, 15e3, 10e3, 8e3, 6e3]);
  assert.deepEqual([0, 1, 2, 3, 4].map(timeOf), TRY_MS);
  for (let d = 1; d < TRY_MS.length; d++) assert.ok(TRY_MS[d] <= TRY_MS[d - 1], 'чем выше сложность — тем короче');
  assert.ok(TRY_MS.every((ms) => ms <= 25e3) && GRACE_MS < 5e3, 'не дольше 25 с: загуглить или сфотографировать в нейронку не успеть');
  const page = src('games/pixel/app.js');
  assert.deepEqual(JSON.parse(/const TIME = (\[[^\]]+\])/.exec(page)[1].replace(/(\d+)e3/g, (m, n) => String(n * 1000))), TRY_MS, 'копия времени на странице');
  pageDesc('games/pixel/app.js').forEach((t, d) => assert.ok(t.endsWith(' ' + TRY_MS[d] / 1000 + ' с'), 'подпись «' + t + '»: время ' + TRY_MS[d] / 1000 + ' с'));
  const day = dayOf('movie'), T = noon(day);
  const { env, call, given } = setup();
  await at(T, () => call('GET /games/pixel'));
  const r = POOL[pickRow(env, day).idx];
  for (let d = 0; d < TRY_MS.length; d++) {
    const ms = TRY_MS[d], inT = { id: 'in' + d }, lateU = { id: 'late' + d };
    const a = await begin(call, inT, day, T, d);
    assert.deepEqual([a.live, a.ms, a.limit], [true, ms, ms]);
    const ok = await at(T + ms + GRACE_MS - 1, () => call('POST /games/pixel/guess', { user: inT, body: { day, guess: wrongFor(r, 0), at: 0 } }));
    assert.equal(ok.right, false, 'сложность ' + d + ': в срок и запас на сеть — принято');
    await begin(call, lateU, day, T, d);
    const late = await at(T + ms + GRACE_MS + 1, () => call('POST /games/pixel/guess', { user: lateU, body: { day, guess: r.a, at: 0 } }));
    assert.equal(late.status, 409, 'сложность ' + d + ': позже срока — ответ не принят, даже верный');
  }
  const row = env.DB.raw.prepare("SELECT n, tries, solved FROM pixel_tries WHERE user_id = 'late1'").get();
  assert.deepEqual([row.n, JSON.parse(row.tries), row.solved], [1, [''], 0], 'опоздал — пустая попытка потрачена, верный ответ не засчитан');
  assert.deepEqual(given, [], 'никто не угадал — опыта нет');
});

test('время на попытку: уход со страницы — игра проиграна, ответ открыт, опыта и серии нет; повторный «Начать» не сбрасывает отсчёт', { skip: NO_KEY }, async () => {
  const day = dayOf('movie'), T = noon(day);
  const { env, call, given } = setup();
  const u = { id: 'u1' };
  await begin(call, u, day, T, 1);
  const again = await at(T + 5000, () => call('POST /games/pixel/start', { user: u, body: { day, diff: 4 } }));
  assert.deepEqual([again.diff, again.ms], [1, 10e3], 'повторный «Начать» не сбрасывает время и не меняет сложность');
  const r = POOL[pickRow(env, day).idx];
  const left = await at(T + 6000, () => call('POST /games/pixel/leave', { user: u }));
  assert.deepEqual([left.lost, left.over, left.live, left.answer && left.answer.title], [true, true, false, r.a], 'ушёл — проиграно, ответ показан');
  assert.equal((await at(T + 7000, () => call('POST /games/pixel/guess', { user: u, body: { day, guess: r.a, at: 0 } }))).right, null, 'после ухода ответ не принимается');
  assert.deepEqual(given, []);
  const lostRow = env.DB.raw.prepare("SELECT lost, done_at, n FROM pixel_tries WHERE user_id = 'u1'").get();
  assert.deepEqual([lostRow.lost, lostRow.done_at != null], [1, true], 'проигрыш записан как сыгранный день: игра кончена, но не угадана');
  const v = { id: 'v1' };
  await begin(call, v, day, T + 20000, 1);
  const re = await at(T + 21000, () => call('GET /games/pixel', { user: v }));
  assert.deepEqual([re.lost, re.live], [true, false], 'открыл страницу заново посреди попытки — тоже уход');
  const page = src('games/pixel/app.js');
  for (const k of ["'/api/games/pixel/leave'", "'visibilitychange'", "addEventListener('pagehide'", "addEventListener('blur'", "'PrintScreen'", "'selectstart'", "'/games/pixel/start'"]) assert.ok(page.includes(k), k);
  assert.ok(!page.includes('guestSave') && !page.includes('/games/pixel/claim') && !page.includes('guestRead'), 'гостевого кода нет');
  assert.ok(page.includes("fetch(S.img, { cache: 'no-store', headers: tk ? { authorization: 'Bearer ' + tk } : {} })"), 'картинку страница просит с токеном: без него сервер ответит 401');
});

// старый список тайтлов утёк: по открытому порядку из него считалась бы картинка любого дня. Дни до SECRET_FROM — как раньше
// (хеш — снимок старого кода), с него — по ключу ответов
const daysFrom = (from, to) => { const out = []; for (let t = Date.parse(from + 'T12:00:00Z'); t <= Date.parse(to + 'T12:00:00Z'); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

test('«Пиксели»: до SECRET_FROM — как раньше, с него — по ключу ответов', { skip: NO_KEY }, async () => {
  const PAST = daysFrom('2026-11-26', '2026-12-04'), NEXT = daysFrom(SECRET_FROM, '2027-03-31');
  const firsts = () => NEXT.map((d) => candidatesOf(d)[0]);
  const next = firsts();
  assert.equal(digest(PAST.map((d) => candidatesOf(d))), '1fcf6c1d12d8f77e', 'прошлые дни не поменялись');
  assert.notEqual(digest(next), '13d7c6bc5efb8356', 'будущие дни — не открытым порядком');
  await loadOrderKey({ ANSWERS_KEY: 'чужой ключ' });
  try {
    assert.equal(digest(PAST.map((d) => candidatesOf(d))), '1fcf6c1d12d8f77e', 'прошлые дни от ключа не зависят');
    assert.notDeepEqual(firsts(), next, 'будущие дни зависят от ключа');
  } finally { await loadOrderKey({ ANSWERS_KEY }); }
  assert.deepEqual(firsts(), next, 'вернули ключ — вернулся и порядок');
});

test('попытка, начатая до полуночи по Киеву, доигрывается во вчерашнем дне: ответ и уход', { skip: NO_KEY }, async () => {
  const T0 = Date.UTC(2026, 11, 3, 21, 59, 55), day = '2026-12-03'; // 23:59:55 по Киеву
  const { env, call } = setup();
  await begin(call, { id: 'u1' }, day, T0, 1);
  await begin(call, { id: 'u2' }, day, T0, 1);
  const r = POOL[pickRow(env, day).idx];
  const got = await at(T0 + 8000, () => call('POST /games/pixel/guess', { user: { id: 'u1' }, body: { day, guess: r.a, at: 0 } }));
  assert.deepEqual([got.day, got.right], [day, true]);
  const left = await at(T0 + 8000, () => call('POST /games/pixel/leave', { user: { id: 'u2' } }));
  assert.deepEqual([left.day, left.lost], [day, true]);
});

test('уменьшенная копия по адресу: IMDb, Википедия (стандартные ширины), MyAnimeList; AniList, Kitsu и шапка Steam — готовая; вертикальная Steam — нет', () => {
  const imdb = 'https://m.media-amazon.com/images/M/AbC@._V1';
  assert.equal(tinyUrl(imdb + '_QL80_UX600_.jpg', 6), imdb + '_UX6_.jpg');
  const wiki = 'https://upload.wikimedia.org/wikipedia/en';
  assert.equal(tinyUrl(wiki + '/f/f9/Box.jpg', 6), wiki + '/thumb/f/f9/Box.jpg/20px-Box.jpg');
  assert.equal(tinyUrl(wiki + '/thumb/f/f9/Box.jpg/500px-Box.jpg', 36), wiki + '/thumb/f/f9/Box.jpg/40px-Box.jpg');
  assert.equal(tinyUrl('https://cdn.myanimelist.net/images/anime/1/2.jpg', 10), 'https://cdn.myanimelist.net/r/10x14/images/anime/1/2.jpg');
  const al = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover';
  assert.equal(tinyUrl(al + '/large/bx1.png', 6), al + '/small/bx1.png');
  assert.equal(tinyUrl('https://media.kitsu.app/anime/poster_images/1/large.jpg', 6), 'https://media.kitsu.app/anime/poster_images/1/tiny.jpg');
  const st = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/';
  assert.equal(tinyUrl(st + 'header.jpg?t=1', 6), st + 'capsule_sm_120.jpg');
  for (const u of ['https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/library_600x900.jpg', 'https://s4.anilist.co/file/a-xl.jpg', 'https://media.kitsu.app/anime/1/large.jpg', '']) assert.equal(tinyUrl(u, 6), '', u);
});

test('картинка: пока игра не кончена — копия под пиксели попытки (ширина в ключе кэша), после — целая; где уменьшить нельзя — как было', { skip: NO_KEY }, async () => {
  const calls = [];
  let ignore = false; // сайт не уменьшил
  const fetcher = async (u) => {
    calls.push(u);
    const w = ignore ? 600 : +((/_UX(\d+)_\.jpg$/.exec(u) || [])[1] || 600);
    return new Response(jpeg('Secret', w, Math.round(w * 1.5)), { headers: { 'content-type': 'image/jpeg' } });
  };
  const { env, call, cache } = setup({ fetcher, works: {} });
  const day = '2026-12-01', T = noon(day), u1 = { id: 'u1' };
  const q = (sql, ...a) => env.DB.raw.prepare(sql).run(...a);
  const art = 'https://m.media-amazon.com/images/M/x._V1_QL80_UX600_.jpg', steam = 'https://shared.akamai.steamstatic.com/a.jpg';
  const get = () => at(T, () => call('GET /games/pixel/img', { user: u1, url: 'https://casualhub.test/api/games/pixel/img?d=' + day + '&w=0' }));
  assert.equal((await get()).status, 404); // заводит таблицы
  q("INSERT INTO pixel_days (day, idx, art, alt, at) VALUES (?, 0, ?, ?, 0)", day, art, steam);
  q("INSERT INTO pixel_tries (user_id, day, tries, n, solved, at, diff, live_until) VALUES ('u1', ?, '[\"\"]', 1, 0, ?, 1, ?)", day, T, T + 9000);
  let res = await get();
  assert.equal(res.status, 200);
  assert.deepEqual(calls, ['https://m.media-amazon.com/images/M/x._V1_UX' + STEPS[1] + '_.jpg']);
  assert.ok(!has(new Uint8Array(await res.arrayBuffer()), 'Secret'), 'метаданные вырезаны');
  assert.ok([...cache.m.keys()].some((k) => k.endsWith('/img/' + day + '/0/' + STEPS[1])));
  ignore = true; cache.m.clear(); calls.length = 0;
  assert.equal((await get()).status, 502, 'большую вместо копии не отдаём');
  assert.equal(calls.length, 1, 'и запасную целую не берём');
  ignore = false; calls.length = 0;
  q('UPDATE pixel_tries SET solved = 1, live_until = NULL, done_at = ?', T);
  assert.equal((await get()).status, 200);
  assert.deepEqual(calls, [art], 'игра кончена — целая');
  q("UPDATE pixel_days SET art = ?, alt = ''", steam);
  q('UPDATE pixel_tries SET solved = 0, done_at = NULL, live_until = ?', T + 9000);
  cache.m.clear(); calls.length = 0;
  assert.equal((await get()).status, 200);
  assert.deepEqual(calls, [steam], 'Steam не уменьшает — целая');
});
