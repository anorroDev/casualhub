// Казуал Хаб: «Хронология» — игра дня (страница games/chrono/, адреса /api/games/chrono…). Пять игр, фильмов, сериалов
// и аниме из списка «Загадки дня» (POOL в riddle.js) — расставить по году выхода, от старых к новым. Набор один на всех:
// день по Киеву, №1 — 26 ноября 2026 (LAUNCH). В наборе разные годы, от самого старого до самого нового — от 10 лет,
// одного вида — не больше двух, нет карточек двух прошлых дней и сегодняшней загадки (иначе «Хронология» выдала бы её
// ответ). Годы уходят на страницу только вместе с итогом. Счёт: сколько карточек на своём месте (из 5) плюс сколько
// соседних пар стоят в верном порядке (из 4) — всего 9. Ответ один раз в день: у вошедших он в chrono_days, повторный
// ответ получает уже записанный итог; у гостей сервер только считает, итог хранит браузер. Опыт — chrono (сыграл)
// и chrono_perfect (без ошибок), по разу в день (levels.js). Обложки — с IMDb (там есть и игры): по названию, виду и году;
// не нашлось — карточка без обложки.
// Игра только со входом. «Начать» (POST /games/chrono/start) — с этой секунды сервер ведёт время на весь набор (chrono_live.until; LEVELS[].ms:
// 30/30/25/20/15 с, чем выше сложность — тем короче) и только после него страница получает карточки. Ответ позже срока
// (и GRACE_MS запаса на сеть), уход со страницы или снимок экрана — проигрыш: день сыгран со счётом 0 (chrono_days.lost), годы показаны,
// опыта и серии нет. У гостей без входа игры нет: карточек они не получают.
// Сложность (game-diff.js, номер 0–4; LEVELS): сколько карточек и как близко их годы. Сказанное выше — про «Дефолтный»
// (он такой, как был до сложностей). У каждой сложности свой набор дня, один на всех, кто на ней играет (зерно — день и
// сложность), со своей цепочкой «без двух прошлых дней». Счёт — так же: места и пары соседей, всего 2n − 1. Сложность дня —
// та, на которой ответил (chrono_days.diff), до конца дня её не поменять. «Казуальный» — тренировка: день сыгран
// («Игроман»), но без опыта, серии и «Недели игр».
import { dayKey, shiftDay } from './levels.js';
import { allPlayedItem, weekColumns } from './games-week.js';
import { POOL, riddleOf, streakOf, withPool, SECRET_FROM, liveOn } from './riddle.js';
import { DIFF, DIFF_DEF, diffOf, isRated } from './game-diff.js';
import { blindId, keyedRng, orderKeyGen } from './answers.js';

export const CHRONO_TZ = 'Europe/Kiev';
export const CHRONO_N = 5; // карточек у «Дефолтного»
export const CHRONO_MAX = CHRONO_N * 2 - 1; // 5 мест и 4 пары соседей
const LAUNCH = Date.UTC(2026, 10, 26); // «Хронология» №1
const SPAN = 10; // «Дефолтный»: от самого старого до самого нового — не меньше 10 лет
const PER_KIND = 2; // «Дефолтный»: одного вида (игры, фильмы, сериалы, аниме) — не больше двух
const START_MAX = 4; // «Дефолтный»: перемешанный порядок, который видит игрок, набирает не больше 4 из 9
const HISTORY = 7; // прошлые дни под итогом
// по сложности: n — карточек; gap — годы любых двух не ближе (1 — просто разные); span — от самого старого до самого нового
// не меньше; within — не больше (0 — без предела: «Сложный» и выше берут годы из окна, чем дальше — тем уже); kind — одного
// вида не больше; start — перемешанный порядок набирает не больше (из 2n − 1). Годы в наборе всегда разные: верный порядок один
export const LEVELS = [
  { n: 4, gap: 4, span: 16, within: 0, kind: 2, start: 3, ms: 30e3 }, // «Казуальный»: годы далеко друг от друга
  { n: CHRONO_N, gap: 1, span: SPAN, within: 0, kind: PER_KIND, start: START_MAX, ms: 30e3 }, // «Дефолтный» — как было
  { n: 6, gap: 1, span: 8, within: 20, kind: 2, start: 4, ms: 25e3 }, // «Сложный»: годы — в пределах 8–20 лет
  { n: 7, gap: 1, span: 0, within: 14, kind: 3, start: 5, ms: 20e3 }, // «Жестокий»: в пределах 14 лет
  { n: 8, gap: 1, span: 0, within: 10, kind: 3, start: 6, ms: 15e3 }, // «Хардкорщик»: восемь разных лет из одиннадцати подряд
];
// время на расстановку всего набора (ms): чем выше сложность, тем короче — не спеть загуглить или сфоткать в нейронку; GRACE_MS — запас на сеть
export const GRACE_MS = 2500;
export const timeOf = (d) => LEVELS[diffOf(d)].ms;
export const sizeOf = (d) => LEVELS[diffOf(d)].n;
export const maxOf = (n) => n * 2 - 1; // n мест и n − 1 пар соседей
// уровень из адреса запроса (?d=2): нет или чужое — «Дефолтный»
const diffQ = (request) => {
  let s = null;
  try { s = new URL(request.url).searchParams.get('d'); } catch (e) {}
  return /^\d$/.test(s || '') ? diffOf(+s) : DIFF_DEF;
};

// повторяемый случай по строке (как в guess.js): весь день один и тот же набор
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const parse = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };

// номер дня: 26 ноября 2026 — №1
export const numberOf = (day) => {
  const [y, m, d] = String(day).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - LAUNCH) / 864e5) + 1;
};
// карточки набора с годами — так набор и запоминается в chrono_days (правка POOL потом записанное не меняет)
export const setOf = (ids) => ids.map((i) => { const r = POOL[i]; return { id: i, a: r.a, en: r.en && r.en !== r.a ? r.en : '', t: r.t, y: r.y }; });
// счёт: set — карточки с годами, pick — id в том порядке, как расставил игрок; max — 2n − 1
export function scoreOf(set, pick) {
  const year = new Map(set.map((x) => [x.id, x.y]));
  const right = set.slice().sort((a, b) => a.y - b.y).map((x) => x.id);
  const ok = pick.map((id, k) => id === right[k]);
  let pairs = 0;
  for (let k = 0; k + 1 < pick.length; k++) if (year.get(pick[k]) < year.get(pick[k + 1])) pairs++;
  const pos = ok.filter(Boolean).length;
  return { order: pick.slice(), right, years: Object.fromEntries(set.map((x) => [x.id, x.y])), ok, pos, pairs, score: pos + pairs, max: maxOf(set.length), perfect: pos === set.length };
}

// набор дня сложности diff: индексы POOL в том порядке, в котором карточки видит игрок (перемешаны, далеко не по годам).
// Карточки двух прошлых дней той же сложности не повторяются: дни считаются цепочкой (каждый — по своему зерну) внутри
// блока из BLOCK дней от №1, так что считать приходится не больше BLOCK дней, а не всё время с запуска. На прошлый блок
// первые дни не смотрят. Посчитанное запоминается в этом Worker'е: обычно это один шаг от вчера
const BLOCK = 28;
const chain = new Map(); // «сложность:день» → набор (по ключу порядка chainGen: сменился ключ — считать заново)
let chainGen = -1;
export function chronoOf(day, diff = DIFF_DEF) {
  if (chainGen !== orderKeyGen()) { chain.clear(); chainGen = orderKeyGen(); }
  const n = numberOf(day), d0 = diffOf(diff), key = (d) => d0 + ':' + d;
  if (n < 1) return { n, ids: pickFor(day, new Set(), d0) };
  if (!chain.has(key(day))) {
    let prev = [], prev2 = [];
    for (let d = shiftDay(day, -((n - 1) % BLOCK)); d <= day; d = shiftDay(d, 1)) {
      let ids = chain.get(key(d));
      if (!ids) { ids = pickFor(d, new Set([...prev, ...prev2]), d0); chain.set(key(d), ids); }
      prev2 = prev; prev = ids;
    }
    while (chain.size > 600) chain.delete(chain.keys().next().value); // самые старые; понадобятся — посчитаются так же
  }
  return { n, ids: chain.get(key(day)).slice() };
}
// у «Дефолтного» — то же зерно и тот же порядок случайных чисел, что до сложностей (набор дня не поменялся); у остальных —
// своё зерно. Годы: любые два — не ближе gap, разброс — не меньше span; у сложностей с within — окно лет, в которое попадает
// первая карточка перемешанного списка (с какого края — случайно), и все карточки из него
function pickFor(day, avoid, diff = DIFF_DEF) {
  const L = LEVELS[diff];
  // с SECRET_FROM — случай по ключу ответов: по открытому зерну, старому списку (он утёк) и набору дня вычислялась бы загадка
  // дня — её в наборе нет. До него — прежнее зерно и только первые тайтлы (liveOn): прошлые дни не меняются
  const rnd = day >= SECRET_FROM ? keyedRng('chrono:' + day + ':' + DIFF[diff].id) : rng('chrono:' + day + (diff === DIFF_DEF ? '' : ':' + DIFF[diff].id));
  const skip = POOL.indexOf(riddleOf(day).r);
  const all = POOL.map((_, i) => i).filter((i) => liveOn(i, day) && i !== skip && !avoid.has(i) && Number.isInteger(POOL[i].y));
  // strict — с пределом на вид; wide — без окна лет и с просто разными годами (запасной путь)
  const take = (strict, wide) => {
    const got = [], years = [], kinds = {}, gap = wide ? 1 : L.gap;
    const list = shuffle(all.slice(), rnd);
    let lo = -Infinity, hi = Infinity;
    if (L.within && !wide && list.length) { lo = POOL[list[0]].y - Math.floor(rnd() * (L.within + 1)); hi = lo + L.within; }
    for (const i of list) {
      const r = POOL[i];
      if (r.y < lo || r.y > hi || years.some((y) => Math.abs(y - r.y) < gap) || (strict && (kinds[r.t] || 0) >= L.kind)) continue;
      got.push(i); years.push(r.y); kinds[r.t] = (kinds[r.t] || 0) + 1;
      if (got.length === L.n) break;
    }
    return got;
  };
  const fine = (got) => { const ys = got.map((i) => POOL[i].y); return got.length === L.n && Math.max(...ys) - Math.min(...ys) >= L.span; };
  let pick = null;
  for (let t = 0; t < 60 && !pick; t++) { const got = take(true); if (fine(got)) pick = got; }
  // запасные пути (на нынешнем списке не нужны, сверяет тест): без предела на вид, потом — просто разные годы
  for (let t = 0; t < 60 && !pick && diff !== DIFF_DEF; t++) { const got = take(false); if (fine(got)) pick = got; }
  if (!pick) pick = take(false, true);
  const set = setOf(pick);
  let order = pick.slice();
  for (let t = 0; t < 40; t++) { order = shuffle(pick.slice(), rnd); if (scoreOf(set, order).score <= L.start) break; }
  return order;
}

// полночь по Киеву, когда начнётся следующий день (зимой UTC+2, летом UTC+3)
export function nextDayAt(now) {
  const day = dayKey(now, CHRONO_TZ), next = shiftDay(day, 1), utc = Date.parse(next + 'T00:00:00Z');
  for (const h of [2, 3, 1, 4]) { const t = utc - h * 3600e3; if (dayKey(t, CHRONO_TZ) === next && dayKey(t - 1, CHRONO_TZ) === day) return t; }
  return utc - 2 * 3600e3;
}

// ---------- обложки: подсказки IMDb (фильмы, сериалы, аниме и игры), по названию, виду и году ----------
const IMDB_KINDS = { game: ['videoGame'], movie: ['movie', 'tvMovie', 'video'], series: ['tvSeries', 'tvMiniSeries'], anime: ['tvSeries', 'tvMiniSeries', 'movie', 'tvMovie', 'video'] };
// у этих в POOL нет английского названия: как они называются на IMDb
const COVER_Q = { 'Брат': 'Brother', 'Иван Васильевич меняет профессию': 'Ivan Vasilyevich Changes His Profession' };
const IMDB_IMG = /^https:\/\/m\.media-amazon\.com\/images\/[A-Z]\/[\w@%.,+-]+\._V1_[^/]*\.jpg$/;
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8' }; // «Red Dead Redemption II» = «… 2»
const latinKey = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(viii|vii|vi|iv|v|iii|ii)\b/g, (m) => ROMAN[m]).replace(/[^a-z0-9]+/g, '');
export const coverQuery = (x) => { const q = COVER_Q[x.a] || x.en || x.a; return /[а-яёіїєґ]/i.test(q) ? '' : q; };
// из подсказок IMDb: того же вида и года (на год-два раньше или позже — только при том же названии: у Minecraft там 2009),
// название совпало или одно начинается с другого («Dune» — «Dune: Part One»). Нет такой — без обложки: чужая картинка
// (Doom 1993 года у Doom 2016-го) запутала бы игрока
export function coverPick(x, list) {
  const want = latinKey(coverQuery(x)), kinds = IMDB_KINDS[x.t] || [];
  let best = null, bestScore = 0;
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || !kinds.includes(c.qid) || !c.i || !IMDB_IMG.test(String(c.i.imageUrl || ''))) continue;
    const name = latinKey(c.l), same = !!want && name === want;
    const near = same || (!!want && !!name && (name.startsWith(want) || want.startsWith(name)));
    const dy = Math.abs(+c.y - x.y);
    if (!near || !(dy === 0 || (dy <= 2 && same))) continue;
    const score = (same ? 2 : 1) + (dy === 0 ? 2 : 0);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best ? best.i.imageUrl.replace(/\._V1_[^/]*\.jpg$/, '._V1_QL75_UX160_.jpg') : '';
}
// сначала «название год» (так IMDb сразу отдаёт нужный год: «doom 2016» — игра, а не фильм 2005-го), не нашлось — просто название
async function coverOf(x, get) {
  const t = coverQuery(x);
  if (!t || !get) return '';
  for (const q of [`${t} ${x.y}`, t]) {
    const d = await get(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q.toLowerCase())}.json`, null, 604800);
    const u = coverPick(x, d && d.d);
    if (u) return u;
  }
  return '';
}
const coverMemo = new Map(); // «день:набор» → обложки (в этом Worker'е, пока он жив)
// запросов к IMDb на один запрос страницы: каждый ещё читает и пишет кэш (до трёх подзапросов из 50). У пяти карточек
// «Дефолтного» их не больше 10; у восьми «Хардкорщика» вторые запросы («просто название») — сколько останется
export const COVER_GETS = 14;
export async function coversOf(day, ids, get) {
  const key = day + ':' + ids.join('-');
  if (coverMemo.has(key)) return coverMemo.get(key);
  const store = typeof caches !== 'undefined' && caches && caches.default ? caches.default : null;
  const req = store ? new Request('https://chrono-cache.casualhub/covers/v1/' + key) : null;
  if (store) { try { const hit = await store.match(req); if (hit) { const v = await hit.json(); coverMemo.set(key, v); return v; } } catch (e) {} }
  let failed = 0, calls = 0;
  // сверх COVER_GETS — как будто IMDb не ответил: эта карточка без обложки, а набор не запоминается (спросим ещё раз — уже с кэша)
  const capped = get && ((...a) => (++calls > COVER_GETS ? Promise.reject(new Error('chrono: запросы к IMDb кончились')) : get(...a)));
  const urls = await Promise.all(setOf(ids).map((x) => coverOf(x, capped).catch(() => { failed++; return ''; })));
  const out = {};
  ids.forEach((id, k) => { if (urls[k]) out[id] = urls[k]; });
  // IMDb ответил на всё — запоминаем на двое суток; не ответил — спросим ещё раз в следующий раз
  if (!failed) {
    coverMemo.set(key, out);
    if (coverMemo.size > 12) coverMemo.delete(coverMemo.keys().next().value);
    if (store) { try { await store.put(req, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=172800' } })); } catch (e) {} }
  }
  return out;
}

// ---------- база ----------
const ready = new WeakSet(); // по базе: в тестах их несколько, в Worker'е одна
async function ensure(env) {
  if (ready.has(env.DB)) return;
  // diff — сложность ответа (0 «Казуальный» — без опыта, серии и «Недели игр»), у строк до сложностей — 1 «Дефолтный»;
  // lost — набор проигран (время вышло или ушёл со страницы): счёт 0, годы показаны, опыта нет
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS chrono_days (user_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, items TEXT NOT NULL, pick TEXT NOT NULL, score INTEGER NOT NULL, perfect INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, diff INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, day))').run();
  await weekColumns(env); // у таблицы, созданной раньше, колонки diff ещё нет
  try { await env.DB.prepare('ALTER TABLE chrono_days ADD COLUMN lost INTEGER NOT NULL DEFAULT 0').run(); } catch (e) { /* колонка уже есть */ }
  // идущий набор: карточки видны с «Начать» до until (до GRACE_MS запаса на сеть); одна строка на человека и день
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS chrono_live (user_id TEXT NOT NULL, day TEXT NOT NULL, diff INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (user_id, day))').run();
  ready.add(env.DB);
}
// набор проигран (ушёл со страницы или время вышло): записывается как сыгранный день со счётом 0, опыта нет
async function lose(env, uid, day, diff, now) {
  const d = diffOf(diff), { n, ids } = chronoOf(day, d), set = setOf(ids);
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO chrono_days (user_id, day, n, items, pick, score, perfect, at, diff, lost) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, 1)').bind(uid, day, n, JSON.stringify(set), JSON.stringify(ids), now, d),
    env.DB.prepare('DELETE FROM chrono_live WHERE user_id = ? AND day = ?').bind(uid, day),
  ]);
}
// идущий набор человека; шёл дольше времени (и запаса на сеть), а ответа нет — проигран
async function settle(env, uid, day, now) {
  const live = await env.DB.prepare('SELECT diff, until FROM chrono_live WHERE user_id = ? AND day = ?').bind(uid, day).first();
  if (live && now > live.until + GRACE_MS) { await lose(env, uid, day, live.diff, now); return null; }
  return live || null;
}
// день для запроса: набор, начатый до полуночи по Киеву и ещё идущий, доигрывается во вчерашнем дне (как curDay в riddle.js)
async function curDay(env, uid, now) {
  const day = dayKey(now, CHRONO_TZ), prev = dayKey(now - Math.max(...LEVELS.map((l) => l.ms)) - GRACE_MS, CHRONO_TZ);
  if (prev === day) return day;
  return (await settle(env, uid, prev, now)) ? prev : day;
}
// id карточек на странице — непрозрачные (blindId в answers.js: HMAC от ключа ответов, свой на каждый день). Внутри
// (chronoOf, scoreOf, chrono_days) карточка — место тайтла в POOL, а по месту и открытому порядку дней (riddle.js,
// game-pixel.js) за пару дней «Хронологии» вычислялись бы загадка и картинка любого будущего дня
async function pubOf(env, day, ids) {
  const uniq = [...new Set(ids)];
  const got = await Promise.all(uniq.map((i) => blindId(env, `chrono:${day}:${i}`)));
  return new Map(uniq.map((i, k) => [i, got[k]]));
}
const itemView = (x, pub) => ({ id: pub.get(x.id), title: x.a, en: x.en || '', type: x.t }); // без года
// итог для страницы: порядок, верный порядок и годы — по непрозрачным id
const resView = (r, pub) => ({ ...r, order: r.order.map((i) => pub.get(i)), right: r.right.map((i) => pub.get(i)),
  years: Object.fromEntries(Object.entries(r.years).map(([i, y]) => [pub.get(+i), y])) });
const okSet = (set) => Array.isArray(set) && LEVELS.some((l) => l.n === set.length) && set.every((x) => x && Number.isInteger(x.id) && Number.isInteger(x.y));
const okPick = (pick, ids) => Array.isArray(pick) && pick.length === ids.length && new Set(pick).size === ids.length && pick.every((id) => ids.includes(id));
// сложности для кнопок страницы: сколько карточек и очков
const LEVELS_VIEW = LEVELS.map((l) => ({ size: l.n, max: maxOf(l.n), ms: l.ms }));

// что видит страница: без начатого набора карточек нет (только размер, очки и время на набор); с «Начать» — карточки без годов
// сложности, на которой начат, и сколько осталось (ms); если сегодня уже отвечал или проиграл — итог с годами (сложность — та,
// на которой отвечал, lock), серия (дни подряд не на «Казуальном») и прошлые дни
async function stateOf(env, me, now, want = DIFF_DEF, day = dayKey(now, CHRONO_TZ)) {
  let d0 = diffOf(want), live = null;
  if (me) { await ensure(env); live = await settle(env, me.id, day, now); if (live) d0 = diffOf(live.diff); }
  const { n, ids } = chronoOf(day, d0);
  const st = { day, n, diff: d0, lock: !!live, max: maxOf(ids.length), size: ids.length, levels: LEVELS_VIEW, limit: timeOf(d0), live: !!live, ms: live ? Math.max(0, live.until - now) : 0, lost: false, now, next: nextDayAt(now), signed: !!me, items: [], result: null, streak: 0, history: [] };
  let set = setOf(ids), res = null, shown = !!live;
  const show = async () => { if (!shown) return st; const pub = await pubOf(env, day, set.map((x) => x.id)); st.items = set.map((x) => itemView(x, pub)); st.result = res && resView(res, pub); return st; };
  if (!me) return show();
  const [cur, past, days] = await env.DB.batch([
    env.DB.prepare('SELECT items, pick, diff, lost FROM chrono_days WHERE user_id = ? AND day = ?').bind(me.id, day),
    env.DB.prepare('SELECT day, n, score, perfect, diff, json_array_length(items) AS size FROM chrono_days WHERE user_id = ? AND day < ? ORDER BY day DESC LIMIT ?').bind(me.id, day, HISTORY),
    env.DB.prepare('SELECT day FROM chrono_days WHERE user_id = ? AND diff <> 0 AND lost = 0 ORDER BY day DESC LIMIT 4000').bind(me.id),
  ]);
  const row = (cur.results || [])[0];
  if (row) {
    const saved = parse(row.items, null), pick = parse(row.pick, null);
    if (okSet(saved) && okPick(pick, saved.map((x) => x.id))) {
      set = saved; shown = true;
      const base = scoreOf(saved, pick);
      res = row.lost ? { ...base, ok: base.ok.map(() => false), pos: 0, pairs: 0, score: 0, perfect: false } : base;
      Object.assign(st, { diff: diffOf(row.diff), lock: true, size: saved.length, max: maxOf(saved.length), limit: timeOf(row.diff), live: false, ms: 0, lost: !!row.lost });
    }
  }
  st.streak = streakOf((days.results || []).map((r) => r.day), day);
  st.history = (past.results || []).map((r) => ({ day: r.day, n: +r.n || 0, score: +r.score || 0, perfect: !!r.perfect, diff: diffOf(r.diff), max: maxOf(+r.size || CHRONO_N) }));
  return show();
}

// адреса без обязательного входа (API добавляет их в PUBLIC): гость играет, но ничего не записывается
export const CHRONO_PUBLIC = [];
export function makeChronoRoutes(h) {
  const { json, fail } = h;
  const userOf = async (env, request) => {
    let me = null;
    try { me = h.currentUser ? await h.currentUser(env, request) : null; } catch (e) {}
    return me && !me.banned ? me : null;
  };
  const NEED_LOGIN = 'Нужно войти в онлайн-аккаунт.';
  const NEW_DAY = 'Наступил новый день: обнови страницу, там новая «Хронология».';
  const guard = (me, request) => (!me ? fail(401, NEED_LOGIN) : h.burst && h.burst('chrono:' + me.id, 12, 60e3) ? fail(429, 'Слишком часто. Подожди немного.') : null);
  return withPool({
    // состояние: без начатого набора — без карточек; открыли страницу заново посреди набора — это уход со страницы, набор проигран
    async 'GET /games/chrono'({ env, request }) {
      const me = await userOf(env, request), now = Date.now();
      if (me) {
        await ensure(env);
        const day = dayKey(now, CHRONO_TZ), cur = await settle(env, me.id, day, now);
        if (cur) await lose(env, me.id, day, cur.diff, now);
      }
      return json(await stateOf(env, me, now, diffQ(request)));
    },
    // начать набор сложности { diff, day }: с этой секунды идут timeOf(diff) мс, карточки приходят в ответе; идущий набор не
    // перезапускается (сложность — та, что начата)
    async 'POST /games/chrono/start'({ env, request }) {
      const me = await userOf(env, request), bad = guard(me, request);
      if (bad) return bad;
      const b = (await h.readBody(request)) || {};
      const now = Date.now(), day = dayKey(now, CHRONO_TZ), want = diffOf(b.diff);
      if (typeof b.day === 'string' && b.day && b.day !== day) return fail(409, NEW_DAY);
      await ensure(env);
      const cur = await settle(env, me.id, day, now);
      const done = await env.DB.prepare('SELECT 1 AS ok FROM chrono_days WHERE user_id = ? AND day = ?').bind(me.id, day).first();
      if (!done && !cur) {
        await env.DB.prepare('INSERT OR IGNORE INTO chrono_live (user_id, day, diff, until) VALUES (?, ?, ?, ?)').bind(me.id, day, want, now + timeOf(want)).run();
        if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM chrono_live WHERE until < ?').bind(now - 2 * 864e5).run();
      }
      return json(await stateOf(env, me, now, want));
    },
    // ушёл со страницы, свернул, снял экран посреди набора — набор проигран, опыта нет
    async 'POST /games/chrono/leave'({ env, request }) {
      const me = await userOf(env, request);
      if (!me) return fail(401, NEED_LOGIN);
      const now = Date.now();
      await ensure(env);
      const day = await curDay(env, me.id, now);
      const cur = await settle(env, me.id, day, now);
      if (cur) await lose(env, me.id, day, cur.diff, now);
      return json(await stateOf(env, me, now, undefined, day));
    },
    // { order: [id × n], day } — ответ на идущем наборе (его сложность — та, что начата, и она же на весь день). Только пока
    // идёт время; без «Начать» — 409; повторный ответ (и после проигрыша) получает записанный итог, again: true. Опыт — не на
    // «Казуальном»
    async 'POST /games/chrono'({ env, request }) {
      const me = await userOf(env, request), bad = guard(me, request);
      if (bad) return bad;
      const b = (await h.readBody(request)) || {};
      const now = Date.now();
      await ensure(env);
      const day = await curDay(env, me.id, now);
      if (typeof b.day === 'string' && b.day && b.day !== day) return fail(409, NEW_DAY);
      const cur = await settle(env, me.id, day, now);
      const done = await env.DB.prepare('SELECT 1 AS ok FROM chrono_days WHERE user_id = ? AND day = ?').bind(me.id, day).first();
      if (done) return json({ ...(await stateOf(env, me, now, undefined, day)), saved: true, again: true });
      if (!cur) return fail(409, 'Сначала нажми «Начать»: время на набор идёт с него.');
      const want = diffOf(cur.diff), { n, ids } = chronoOf(day, want);
      // порядок приходит непрозрачными id (pubOf) — обратно в места POOL; чужой или старый id — не карточка этого набора
      const pub = await pubOf(env, day, ids), back = new Map([...pub].map(([i, id]) => [id, i]));
      const pick = Array.isArray(b.order) ? b.order.slice(0, 20).map((id) => back.get(String(id))) : [];
      if (!okPick(pick, ids)) return fail(400, 'Нужен порядок всех карточек. Обнови страницу и попробуй ещё раз.');
      // время уже проверил settle (просроченный набор он записывает проигранным). Итог записывает только первый ответ
      // (INSERT OR IGNORE, потом убираем chrono_live): второй (две вкладки, двойное нажатие) читает уже записанный итог
      const set = setOf(ids), res = scoreOf(set, pick);
      const w = await env.DB.prepare('INSERT OR IGNORE INTO chrono_days (user_id, day, n, items, pick, score, perfect, at, diff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(me.id, day, n, JSON.stringify(set), JSON.stringify(pick), res.score, res.perfect ? 1 : 0, now, want).run();
      await env.DB.prepare('DELETE FROM chrono_live WHERE user_id = ? AND day = ?').bind(me.id, day).run();
      const fresh = !!(w.meta && w.meta.changes);
      if (fresh && h.lvGive) {
        try {
          // «Игроман» (games-week.js): сегодня сыграны все Игры Казуала — строка games_all вместе с опытом за ответ (и на
          // «Казуальном»: день сыгран, но опыта за сам ответ нет)
          const more = await allPlayedItem(env, me.id, now);
          const items = isRated(want) ? [{ kind: 'chrono', ref: day }, ...(res.perfect ? [{ kind: 'chrono_perfect', ref: day }] : [])] : [];
          if (items.length || more.length) await h.lvGive(env, request, me, me.id, [...items, ...more]);
        } catch (e) { console.error('chrono xp', e && e.message); }
      }
      return json({ ...(await stateOf(env, me, now, undefined, day)), saved: true, again: !fresh });
    },
    // обложки идущего (или сегодня сыгранного) набора: { day, covers: { id: картинка } } — у кого не нашлась, того нет (id — как у
    // карточек). Без начатого набора — пусто: по обложкам карточки не угадать раньше времени
    async 'GET /games/chrono/covers'({ env, request } = {}) {
      const me = request ? await userOf(env, request) : null, now = Date.now();
      let day = dayKey(now, CHRONO_TZ), diff = null;
      if (me) {
        await ensure(env);
        day = await curDay(env, me.id, now);
        const live = await settle(env, me.id, day, now);
        if (live) diff = diffOf(live.diff);
        else { const row = await env.DB.prepare('SELECT diff FROM chrono_days WHERE user_id = ? AND day = ?').bind(me.id, day).first(); if (row) diff = diffOf(row.diff); }
      }
      if (diff == null) return json({ day, covers: {} });
      const { ids } = chronoOf(day, diff);
      let covers = {};
      try { covers = await coversOf(day, ids, h.cachedJson); } catch (e) {}
      const pub = await pubOf(env, day, ids);
      return json({ day, covers: Object.fromEntries(Object.entries(covers).map(([i, u]) => [pub.get(+i), u])) });
    },
  });
}
