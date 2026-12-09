// Казуал Хаб: «Загадка дня» в Мнении (страница — opinion/riddle.js). Каждый день одна загадка на всех:
// угадать игру, фильм, сериал или аниме по подсказкам. 6 попыток; после каждой неверной открывается следующая
// подсказка. Ответ уходит на страницу только когда отгадал или кончились попытки. День — по Киеву.
// Опыт за отгадку — правило riddle (functions/_lib/levels.js), один раз в день; достижение «Отгадчик» — по журналу.
import { dayKey } from './levels.js';
import { answers, loadOrderKey, keyedRng, orderKeyGen } from './answers.js';

export const MAX_TRIES = 6;
export const RIDDLE_TZ = 'Europe/Kiev';
const LAUNCH = Date.UTC(2026, 10, 12); // загадка №1
const TYPE = { game: 'Игра', movie: 'Фильм', series: 'Сериал', anime: 'Аниме' };

// t — тип; a — ответ, как его показывают; en — английское название; y — год; g — жанр; by — кто сделал; d — описание без названия;
// al — ещё варианты написания (сравнение без регистра, «ё» = «е», без знаков)
// Сами загадки — в зашифрованных ответах (answers.js, riddles): репозиторий открытый, а в списке все подсказки. Пока не
// расшифрованы, POOL пустой: адреса игр, которым он нужен (загадка, «Угадай по пикселям», «Хронология»), оборачивает
// withPool — сначала loadPool. Какая загадка в какой день — ниже (SECRET_FROM). Новые загадки — в конец списка
// (node tools/answers.mjs open / seal) с from — днём, с которого она в игре (не раньше дня после выкладки); порядок не менять.
export const POOL = [];
// «Загадка дня» берёт тайтлы из отдельного списка daily (по 365 на год, формат тот же): старый список с подсказками утёк.
export const DAILY = [];
export async function loadPool(env) {
  if (!POOL.length) {
    const d = await answers(env);
    if (!Array.isArray(d.riddles) || !d.riddles.length) throw new Error('В ответах нет загадок (riddles).');
    if (!POOL.length) POOL.push(...d.riddles);
    if (Array.isArray(d.daily) && !DAILY.length) DAILY.push(...d.daily);
  }
  if (env && env.ANSWERS_KEY) await loadOrderKey(env); // порядок дней с SECRET_FROM — по ключу (уже расшифрованному POOL ключ не нужен)
  return POOL;
}
// все адреса игры — после loadPool: без ключа ответов они отвечают ошибкой, остальной сайт работает
export const withPool = (routes) => Object.fromEntries(Object.entries(routes).map(([k, fn]) => [k, async (c) => { await loadPool(c && c.env); return fn(c); }]));

// ---------- сравнение ответов ----------
export const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/&/g, 'and').replace(/[^a-zа-я0-9]+/g, '');
function lev1(a, b) { // расстояние не больше 1?
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export function isRight(r, guess) {
  const g = norm(guess);
  if (!g) return false;
  const all = [r.a, r.en, ...(r.al || [])].filter(Boolean).map(norm);
  if (all.includes(g)) return true;
  // опечатка прощается только в буквах: цифры (номер части) должны совпасть — «Ведьмак 2» не «Ведьмак 3»
  const digits = (x) => x.replace(/[^0-9]/g, '');
  return g.length >= 6 && all.some((x) => x.length >= 6 && digits(x) === digits(g) && lev1(g, x));
}

// ---------- какой тайтл в какой день (общее для загадки, «Пикселей» и «Хронологии») ----------
// До SECRET_FROM (день по Киеву) порядок был открытым: список, перемешанный постоянным зерном. Старый список с подсказками
// утёк (PR #6–28 и клоны до 2 декабря 2026), и по открытому порядку из него считался бы ответ любого дня. Поэтому с
// SECRET_FROM — случай по ключу ответов (keyedRng в answers.js). Дни до него считаются как раньше, по первым OLD_N тайтлам:
// SECRET_FROM — всегда день после выкладки, иначе у сегодняшнего дня посреди дня сменится загадка.
export const SECRET_FROM = '2026-12-05';
export const OLD_N = 64; // столько тайтлов было до SECRET_FROM
const GAP = 14; // на стыке кругов: что было в последние GAP дней круга, не встаёт в первые GAP дней следующего
export const shuffleBy = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// открытый порядок первых OLD_N по зерну (как до SECRET_FROM)
export function openOrder(seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return shuffleBy(Array.from({ length: Math.min(OLD_N, POOL.length) }, (_, i) => i), rnd);
}
// тайтл в игре с этого дня: новые (после первых OLD_N) — со своего from, не раньше дня после выкладки. Иначе дописанный
// тайтл поменял бы уже начатый круг, а с ним и сегодняшний день
export const liveOn = (i, day) => i < OLD_N || (!!POOL[i].from && POOL[i].from <= day);
// круги дней игры с меткой tag (launch — её день №1, мс UTC): круг 0 — открытый порядок open, но с дня cut (номер дня от
// запуска) его остаток — в порядке по ключу; каждый следующий круг — весь POOL, что в игре к его первому дню, по ключу
// (метка «tag:круг»). → { seq, at }: порядок круга дня и место дня в нём. Посчитанное запоминается, пока те же POOL и
// ключ (orderKeyGen)
const CYCLES = new Map(); // tag → { key, list: [{ start, seq }] }
export function cycleAt(tag, open, cut, idx, launch) {
  if (!POOL.length) return { seq: [], at: 0 }; // кто-то позвал раньше loadPool
  const key = POOL.length + ':' + orderKeyGen();
  let m = CYCLES.get(tag);
  if (!m || m.key !== key) CYCLES.set(tag, m = { key, list: [{ start: 0, seq: open.slice(0, cut).concat(shuffleBy(open.slice(cut), keyedRng(tag + ':0'))) }] });
  for (let last = m.list[m.list.length - 1]; idx >= last.start + last.seq.length; last = m.list[m.list.length - 1]) {
    const first = new Date(launch + (last.start + last.seq.length) * 864e5).toISOString().slice(0, 10);
    const fresh = shuffleBy(POOL.map((_, i) => i).filter((i) => liveOn(i, first)), keyedRng(tag + ':' + m.list.length));
    const late = new Set(last.seq.slice(-GAP)), head = [], rest = [];
    for (const i of fresh) (head.length < GAP && !late.has(i) ? head : rest).push(i);
    m.list.push({ start: last.start + last.seq.length, seq: head.concat(rest) });
  }
  let k = m.list.length - 1;
  while (k > 0 && m.list[k].start > idx) k--;
  return { seq: m.list[k].seq, at: idx - m.list[k].start };
}
const mod = (i, n) => ((i % n) + n) % n;

// ---------- загадка дня ----------
// день по Киеву → номер загадки (№1 — 12 ноября 2026) → место в открытом порядке или в круге по ключу
const dayNo = (day) => { const [y, m, d] = String(day).split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - LAUNCH) / 864e5); };
const CUT = dayNo(SECRET_FROM);
// порядок — когда POOL уже расшифрован. Посчитанное по пустому POOL (кто-то позвал раньше loadPool) не запоминается навсегда:
// порядок и названия сверяются с длиной POOL
let ORDER = null;
export function riddleOf(day) {
  const O = ORDER && ORDER.length === Math.min(OLD_N, POOL.length) ? ORDER : (ORDER = openOrder(20261112));
  const idx = dayNo(day);
  if (idx < CUT) return { n: idx + 1, r: POOL[O[mod(idx, O.length)]] };
  const { seq, at } = cycleAt('riddle', O, CUT, idx, LAUNCH);
  return { n: idx + 1, r: POOL[seq[at]] };
}
// загадка дня у каждого игрока своя: 365 тайтлов года (DAILY_LEN) в порядке по ключу ответов и id игрока. Следующий год —
// следующие 365 из DAILY (кончились — круг заново). Весь год у игрока один порядок, день года → место в нём
export const DAILY_LEN = 365, DAILY_YEAR0 = 2026;
export const TRY_MS = 15e3, GRACE_MS = 2500; // 15 секунд на попытку; запас на сеть
export function dailyOf(day, uid) {
  if (!DAILY.length) throw new Error('В ответах нет списка daily.');
  const [y, m, d] = String(day).split('-').map(Number);
  const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5);
  const n = Math.min(DAILY_LEN, DAILY.length), chunks = Math.max(1, Math.floor(DAILY.length / DAILY_LEN));
  const base = ((((y - DAILY_YEAR0) % chunks) + chunks) % chunks) * DAILY_LEN;
  const order = shuffleBy(Array.from({ length: n }, (_, i) => i), keyedRng('daily:' + uid + ':' + y));
  return { n: dayNo(day) + 1, r: DAILY[base + order[doy % n]] };
}
export function hintsOf(r) {
  const letters = norm(r.a);
  return [`${TYPE[r.t] || 'Тайтл'}, ${r.y} год`, `Жанр: ${r.g}`, r.by, r.d, `Название начинается на «${r.a[0].toUpperCase()}», длина — ${letters.length} (буквы и цифры без пробелов)`];
}
let NAMES = null, namesN = -1;
export const namesOf = () => {
  if (!NAMES || namesN !== POOL.length + DAILY.length) { namesN = POOL.length + DAILY.length; NAMES = [...new Set(POOL.concat(DAILY).flatMap((r) => [r.a, r.en].filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'ru')); }
  return NAMES;
};

// ---------- база ----------
let ready = null;
async function ensure(env) {
  if (ready === env.DB) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS riddle_tries (user_id TEXT NOT NULL, day TEXT NOT NULL, tries TEXT NOT NULL DEFAULT '[]', solved INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, day))").run();
  // live_until — до какой миллисекунды идёт текущая попытка (15 с); lost — ушёл со страницы или снял экран: загадка проиграна
  for (const c of ['live_until INTEGER', 'lost INTEGER NOT NULL DEFAULT 0']) { try { await env.DB.prepare('ALTER TABLE riddle_tries ADD COLUMN ' + c).run(); } catch (e) { /* колонка уже есть */ } }
  ready = env.DB;
}
// попытка шла дольше 15 с (и запаса на сеть), а ответа нет — пустая попытка: она потрачена, подсказка открыта
async function settle(env, uid, day, now) {
  let cur = null;
  for (let k = 0; k < 3; k++) {
    cur = await env.DB.prepare('SELECT tries, solved, lost, live_until FROM riddle_tries WHERE user_id = ? AND day = ?').bind(uid, day).first();
    if (!cur || cur.solved || cur.lost || !cur.live_until || now <= cur.live_until + GRACE_MS) return cur;
    const next = JSON.stringify([...parse(cur.tries), '']);
    const w = await env.DB.prepare('UPDATE riddle_tries SET tries = ?, live_until = NULL, at = ? WHERE user_id = ? AND day = ? AND tries = ? AND live_until = ?').bind(next, now, uid, day, cur.tries, cur.live_until).run();
    if (w.meta && w.meta.changes) return { ...cur, tries: next, live_until: null };
  }
  return cur;
}
const parse = (s) => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
// сколько дней подряд отгадывал (до сегодня; если сегодня ещё нет — до вчера)
export function streakOf(days, today) {
  const set = new Set(days);
  const back = (d, k) => new Date(Date.parse(d + 'T12:00:00Z') - k * 864e5).toISOString().slice(0, 10);
  let k = set.has(today) ? 0 : 1, n = 0;
  while (set.has(back(today, k))) { n++; k++; }
  return n;
}
function viewOf(day, row, uid, extra) {
  const { n, r } = dailyOf(day, uid);
  const tries = row ? parse(row.tries) : [], solved = !!(row && row.solved), lost = !!(row && row.lost), over = !solved && !lost && tries.length >= MAX_TRIES;
  const all = hintsOf(r), wrong = tries.length - (solved ? 1 : 0);
  const done = solved || over || lost;
  return { day, n, max: MAX_TRIES, tries, solved, over, lost, hints: done ? all : all.slice(0, Math.min(all.length, 1 + wrong)), total: all.length, answer: done ? r.a + (r.en && r.en !== r.a ? ` (${r.en})` : '') : null, tryMs: TRY_MS, ...extra };
}
const liveLeft = (row, now) => (row && row.live_until && !row.solved && !row.lost ? Math.max(0, row.live_until - now) : 0);
// день загадки для запроса. Попытка, начатая до полуночи по Киеву, доигрывается во вчерашнем дне: ответ после полуночи идёт
// к загадке, которую человек видел (опыт и серия — за неё), а не получает «время вышло». Окно — 15 с попытки и запас на сеть
async function curDay(env, uid, now) {
  const day = dayKey(now, RIDDLE_TZ), prev = dayKey(now - TRY_MS - GRACE_MS, RIDDLE_TZ);
  if (prev === day) return day;
  const p = await settle(env, uid, prev, now);
  return p && p.live_until && !p.solved && !p.lost ? prev : day;
}
async function stateOf(env, me, now, day) {
  await ensure(env);
  const r = await settle(env, me.id, day, now);
  const [past, friends] = await env.DB.batch([
    env.DB.prepare('SELECT day FROM riddle_tries WHERE user_id = ? AND solved = 1 ORDER BY day DESC LIMIT 120').bind(me.id),
    env.DB.prepare(`SELECT u.username AS name, t.tries AS tries, t.solved AS solved, t.lost AS lost FROM friendships f
      JOIN riddle_tries t ON t.user_id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AND t.day = ?2
      JOIN users u ON u.id = t.user_id AND COALESCE(u.banned, 0) = 0 WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' LIMIT 50`).bind(me.id, day),
  ]);
  const fr = (friends.results || []).map((x) => { const t = parse(x.tries); const s = !!x.solved; return { name: x.name, tries: t.length, solved: s, over: !s && (!!x.lost || t.length >= MAX_TRIES) }; })
    .filter((x) => x.solved || x.over).sort((a, b) => (b.solved - a.solved) || (a.tries - b.tries));
  return viewOf(day, r, me.id, { streak: streakOf((past.results || []).map((x) => x.day), day), friends: fr, ms: liveLeft(r, now) });
}

export function makeRiddleRoutes(h) {
  const { json, fail } = h;
  return withPool({
    // сегодняшняя загадка игрока: открытые подсказки, свои попытки, серия, кто из друзей уже отгадал.
    // Открыли страницу заново, пока шла попытка, — это уход со страницы: загадка проиграна
    async 'GET /riddle'({ env, me }) {
      const now = Date.now();
      await ensure(env);
      const day = await curDay(env, me.id, now);
      const cur = await settle(env, me.id, day, now);
      if (liveLeft(cur, now) > 0) await env.DB.prepare('UPDATE riddle_tries SET lost = 1, live_until = NULL, at = ? WHERE user_id = ? AND day = ? AND solved = 0 AND lost = 0').bind(now, me.id, day).run();
      return json(await stateOf(env, me, now, day));
    },
    // все названия — подсказки при вводе (ответ среди них, но какой — не видно)
    async 'GET /riddle/names'() { return json({ names: namesOf() }); },
    // начать попытку: у игрока 15 секунд на ответ, отсчёт — на сервере
    async 'POST /riddle/start'({ env, me }) {
      const now = Date.now();
      await ensure(env);
      const day = await curDay(env, me.id, now);
      const cur = await settle(env, me.id, day, now);
      const done = cur && (cur.solved || cur.lost || parse(cur.tries).length >= MAX_TRIES);
      if (!done && !(cur && cur.live_until)) {
        if (cur) await env.DB.prepare('UPDATE riddle_tries SET live_until = ? WHERE user_id = ? AND day = ? AND live_until IS NULL AND solved = 0 AND lost = 0').bind(now + TRY_MS, me.id, day).run();
        else await env.DB.prepare('INSERT OR IGNORE INTO riddle_tries (user_id, day, tries, solved, at, live_until) VALUES (?, ?, ?, 0, ?, ?)').bind(me.id, day, '[]', now, now + TRY_MS).run();
      }
      return json(await stateOf(env, me, now, day));
    },
    // ушёл со страницы, закрыл окно или снял экран посреди попытки — загадка проиграна, опыта нет
    async 'POST /riddle/leave'({ env, me }) {
      const now = Date.now();
      await ensure(env);
      const day = await curDay(env, me.id, now);
      const cur = await settle(env, me.id, day, now);
      if (liveLeft(cur, now) > 0) await env.DB.prepare('UPDATE riddle_tries SET lost = 1, live_until = NULL, at = ? WHERE user_id = ? AND day = ? AND solved = 0 AND lost = 0').bind(now, me.id, day).run();
      return json(await stateOf(env, me, now, day));
    },
    // { g } — попытка; только пока идут 15 секунд
    async 'POST /riddle/guess'({ env, request, me }) {
      if (h.burst && h.burst('riddle:' + me.id, 20, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
      const b = await h.readBody(request);
      const g = String((b && b.g) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!norm(g)) return fail(400, 'Напиши ответ.');
      await ensure(env);
      const now = Date.now(), day = await curDay(env, me.id, now);
      const ok = isRight(dailyOf(day, me.id).r, g);
      // два ответа сразу (две вкладки, двойное нажатие): запись проходит, только если попытки с чтения никто не поменял, а
      // попытка ещё идёт. Одна попытка — один ответ; попыток не больше MAX_TRIES
      for (let k = 0; k <= MAX_TRIES; k++) {
        const cur = await settle(env, me.id, day, now);
        const tries = cur ? parse(cur.tries) : [];
        if ((cur && (cur.solved || cur.lost)) || tries.length >= MAX_TRIES) return json({ ...(await stateOf(env, me, now, day)), ok: !!(cur && cur.solved) });
        if (!cur || !cur.live_until) return fail(409, 'Время на попытку вышло. Открылась подсказка — начни новую попытку.');
        if (tries.some((t) => norm(t) === norm(g))) return fail(400, 'Этот ответ уже был.');
        const next = JSON.stringify([...tries, g]);
        const w = await env.DB.prepare('UPDATE riddle_tries SET tries = ?, solved = ?, at = ?, live_until = NULL WHERE user_id = ? AND day = ? AND tries = ? AND live_until = ? AND solved = 0 AND lost = 0')
          .bind(next, ok ? 1 : 0, now, me.id, day, cur.tries, cur.live_until).run();
        if (!(w.meta && w.meta.changes)) continue; // кто-то записал раньше — попытки уже другие
        if (ok && h.lvGive) { try { await h.lvGive(env, request, me, me.id, [{ kind: 'riddle', ref: day }]); } catch (e) { console.error('riddle xp', e && e.message); } }
        return json({ ...(await stateOf(env, me, now, day)), ok });
      }
      return json({ ...(await stateOf(env, me, now, day)), ok: false });
    },
  });
}