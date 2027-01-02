// Казуал Хаб: онлайн-аккаунты, друзья и оценки друзей.
// Cloudflare Pages Functions, база D1 подключена как binding DB.

import { clip, numOrNull, SAFE_URL, cleanRating, readShelf, stampOf, RID_RE, SPOOF_RE, MUSIC_LINK_RE } from '../_lib/shelf.js';
import { makeCollectionRoutes, sharedCollection } from '../_lib/collections.js';
import { makeVerdictRoutes } from '../_lib/verdict.js';
import { makeExchangeRoutes, exchangeCloseRated } from '../_lib/exchange.js';
import { makeCasinoRoutes } from '../_lib/casino.js';
import { makeMarketRoutes } from '../_lib/market.js';
import { makeBankRoutes } from '../_lib/bank.js';
import { makeFuturesRoutes } from '../_lib/futures.js';
import { computeRecs, seedSig, titleKey } from '../_lib/recs.js';
import { imdbLookup } from '../_lib/imdb.js';
import { albumTracks, friendsAlbum, trackPreview } from '../_lib/album.js';
import { makePublicRatingRoutes } from '../_lib/public-ratings.js';
import { sealReader, sealWrites, sealList } from '../_lib/seals.js';
import { NOTES } from '../_lib/admin-changes.js';
import { LOT_NAME, MAX_LOTS, STICKER_RE, cleanLive, LIVE_OWNER, liveBusy, liveLots, spinLive, resetLive, stopAuto, settledLive, liveTx, liveView, LIVE_LEAD, LIVE_LEAD_RT } from '../_lib/lots-live.js';
import { ONLINE_MS, GUEST_RE, onlineCount, friendsAndIncoming, touchUsers, touchGuests, spanMs } from '../_lib/presence.js';
import { awardMany as lvAwardMany, revokeMany as lvRevokeMany, revokeAcross as lvRevokeAcross, visit as lvVisit, shelfDiff, tierDone, nightNow, levelsOn, dayKey, onSeasonClose, currentEvent, CAT_GROUPS, socialMetrics, friendRatings } from '../_lib/levels.js';
import { makeLevelsRoutes, acceptInvite, tzOf, ensurePast, KIND_LABEL } from '../_lib/levels-api.js';
import { makeShopRoutes } from '../_lib/shop-api.js';
import { makeMailoutRoutes, rememberLang, mailRoom, countMail } from '../_lib/mailout.js';
import { makePredictRoutes } from '../_lib/lots-predict.js';
import { makeRiddleRoutes } from '../_lib/riddle.js';
import { makeCatchRoutes } from '../_lib/game-catch.js';
import { makePixelRoutes } from '../_lib/game-pixel.js';
import { makeHiloRoutes } from '../_lib/game-hilo.js';
import { makeArenaRoutes } from '../_lib/game-arena.js';
import { makeDuelRoutes } from '../_lib/game-duel.js';
import { makeDuelPvpRoutes } from '../_lib/game-duel-pvp.js';
import { makeTygydykRoutes } from '../_lib/game-tygydyk.js';
import { makeLogicRoutes } from '../_lib/game-logic.js';
import { makeNightRoutes } from '../_lib/game-night.js';
import { makeCukesRoutes } from '../_lib/game-cukes.js';
import { makeSnakeRoutes } from '../_lib/game-snake.js';
import { makeCellarRoutes } from '../_lib/game-cellar.js';
import { makeMinesRoutes } from '../_lib/game-mines.js';
import { makeGamesWeekRoutes } from '../_lib/games-week.js';
import { makeVasyanVisitRoutes } from '../_lib/vasyan-visit.js';
import { makeTreeRoutes, unfriended as treeUnfriended } from '../_lib/tree.js';
import { makeGuessRoutes } from '../_lib/guess.js';
import { ADVICE_SCHEMA, adviceRatings, makeAdviceRoutes } from '../_lib/advice.js';
import { DM_SCHEMA, dmUnread, makeDmRoutes } from '../_lib/dm.js';
import { makeChronoRoutes } from '../_lib/game-chrono.js';
import { makeTgRoutes, tgNotify, tgDrop } from '../_lib/tg.js';
import { cleanTwitchLots, twitchCounts } from '../_lib/lots-twitch.js';
import { makeSteamRoutes } from '../_lib/steam.js';
import { makeEveningRoutes } from '../_lib/lots-evening.js';
import { makeBingoRoutes } from '../_lib/bingo.js';
import { makeKingRoutes } from '../_lib/king.js';
import { makePlanInfoRoutes } from '../_lib/plan-info.js';
import { findWorks, WORK_KINDS, IMDB_KIND } from '../_lib/works.js';
import { makeTierCoopRoutes } from '../_lib/tiercoop.js';
import { makeChatRoutes, ensureChat, chatDrop, chatGone, CHAT_USER_SQL } from '../_lib/chat.js';
import { makeQrLoginRoutes, dropQr, netOf } from '../_lib/qr-login.js';
import { makeDustRoutes, dustDaily, DAILY_HOUR } from '../_lib/dust.js';
import { makeGate, GATE_OK, NEED_EMAIL } from '../_lib/gate.js';

const enc = new TextEncoder();
const ITER = 10000;
const SESSION_DAYS = 30;
const MAX_SHELF = 1800000; // символов JSON на одного человека (фото хранятся отдельно)
const NAME_RE = /^[\p{L}\p{N}_.\- ]{2,24}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NEW_MAIL_RE = /^[^\s@<>"'`,;:()[\]\\]+@[^\s@<>"'`,;:()[\]\\]+\.[^\s@<>"'`,;:()[\]\\.]{2,}$/;
// @юзернейм: латиница, цифры, «_» и «.», от 3 до 20 символов, точка не по краям. Хранится в колонке uname.
const HANDLE_RE = /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/;
const cleanHandle = (s) => String(s || '').trim().replace(/^@+/, '').toLowerCase();
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
// юзернейм из ника: «Бог» → bog, «Алекс 2» → aleks_2
function toHandle(name) {
  let h = Array.from(String(name || '').toLowerCase()).map((c) => (TR[c] != null ? TR[c] : c)).join('')
    .replace(/[\s-]+/g, '_').replace(/[^a-z0-9_.]/g, '').replace(/_{2,}/g, '_').replace(/^\.+|\.+$/g, '').slice(0, 20);
  if (!h) h = 'user';
  while (h.length < 3) h += Math.floor(Math.random() * 10);
  return h.replace(/\.+$/, '_');
}
// свободный юзернейм: сам вариант или он же с цифрами
async function freeHandle(env, base, selfId) {
  for (let i = 0; i < 12; i++) {
    const h = i ? base.slice(0, 15) + '_' + Math.floor(1000 + Math.random() * 9000) : base;
    const row = await env.DB.prepare('SELECT id FROM users WHERE uname = ?').bind(h).first();
    if ((!row || row.id === selfId) && !ADMIN_HANDLES.includes(h)) return h;
  }
  return 'user_' + randHex(6);
}
// что отдаём о человеке: друзьям — ник и юзернейм, себе — ещё почту и дату регистрации
const BIO_MAX = 200;
const pubUser = (u) => ({ id: u.id, username: u.username, handle: u.handle || u.uname });
// таблица советов создаётся при первом обращении
let recsMade = false;
async function recsTable(env) {
  if (recsMade) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS recs (user_id TEXT PRIMARY KEY, data TEXT, sig TEXT, at INTEGER NOT NULL DEFAULT 0, hidden TEXT)').run();
  recsMade = true;
}
// что показать: без убранного и без того, что человек уже успел добавить к себе
function recsView(d, hidden, ratings) {
  const hide = new Set(hidden), mine = new Set(ratings.map((r) => titleKey(r.name)));
  const keep = (x) => x && !hide.has(x.key) && !mine.has(titleKey(x.title)) && !(x.orig && mine.has(titleKey(x.orig)));
  return { at: d.at, movie: (d.movie || []).filter(keep), game: (d.game || []).filter(keep), anime: (d.anime || []).filter(keep), friends: (d.friends || []).filter(keep) };
}
// двухфакторная защита: { s: секрет base32, last: последний принятый 30-секундный шаг, codes: [sha256 запасных кодов], at }
const totpOf = (u) => { try { const t = u && u.totp ? JSON.parse(u.totp) : null; return t && t.s ? t : null; } catch (e) { return null; } };
const ownUser = (u) => { const t = totpOf(u); return { ...pubUser(u), bio: u.bio || '', email: u.email || '', createdAt: u.created_at || u.createdAt || null, hideOnline: !!u.hide_online, emailOk: !!u.email_ok, twoFactor: !!t, backupLeft: t ? (t.codes || []).length : 0, codeLogin: !!(t && t.free) }; };

// Таблицы создаются и обновляются сами при первом запросе,
// чтобы новые поля вроде email не требовали ручной миграции.
// Весь DDL — только в этих списках: по ним считается отпечаток схемы, поэтому новая таблица или колонка не пропустится.
const SCHEMA_TABLES = [
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL, uname TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL, email TEXT)',
  'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)',
  'CREATE TABLE IF NOT EXISTS friendships (a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, requested_by TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE INDEX IF NOT EXISTS friendships_b ON friendships(b)',
  'CREATE TABLE IF NOT EXISTS shelves (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS photos (key TEXT PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS reactions (owner_id TEXT NOT NULL, rid TEXT NOT NULL, from_id TEXT NOT NULL, emoji TEXT, text TEXT, at INTEGER NOT NULL, PRIMARY KEY (owner_id, rid, from_id))',
  'CREATE INDEX IF NOT EXISTS reactions_from ON reactions(from_id)',
  // ссылки на отзыв: случайный код → чья оценка; одна ссылка на оценку
  'CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, rid TEXT NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_rid ON shares(owner_id, rid)',
  // комментарии: на стене профиля (target = 'wall') и под оценкой (target = 'r.<id оценки>')
  'CREATE TABLE IF NOT EXISTS activity_seen (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, target TEXT NOT NULL, from_id TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS comments_owner ON comments(owner_id, target, at)',
  // тир-листы: data пустая — тир-лист удалён (отметка нужна, чтобы его не вернуло другое устройство)
  "CREATE TABLE IF NOT EXISTS lot_rooms (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'game', per_user INTEGER NOT NULL, ends_at INTEGER, closed INTEGER NOT NULL DEFAULT 0, ver INTEGER NOT NULL DEFAULT 1, live TEXT, created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS lot_rooms_owner ON lot_rooms(owner_id)',
  "CREATE TABLE IF NOT EXISTS lots (room_id TEXT NOT NULL, id TEXT NOT NULL, user_id TEXT NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL, img TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, PRIMARY KEY (room_id, id), UNIQUE (room_id, ref))",
  'CREATE INDEX IF NOT EXISTS lots_user ON lots(room_id, user_id)',
  'CREATE TABLE IF NOT EXISTS tierlists (user_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT, meta TEXT, private INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (user_id, id))',
  'CREATE INDEX IF NOT EXISTS comments_from ON comments(from_id)',
  'CREATE TABLE IF NOT EXISTS admins (user_id TEXT PRIMARY KEY, handle TEXT NOT NULL, at INTEGER NOT NULL, pin_hash TEXT, pin_salt TEXT, pin_until INTEGER)',
  'CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, until INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS admin_log (at INTEGER NOT NULL, user_id TEXT NOT NULL, ip TEXT, action TEXT NOT NULL, ok INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS admin_log_at ON admin_log(at)',
  // без него подсчёт фото человека и история аватарок читали всю таблицу на каждую загрузку
  'CREATE INDEX IF NOT EXISTS photos_user ON photos(user_id)',
  'CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at)',
  'CREATE INDEX IF NOT EXISTS reactions_owner_at ON reactions(owner_id, at)',
  'CREATE INDEX IF NOT EXISTS comments_owner_at ON comments(owner_id, at)',
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)',
];
// колонки, появившиеся позже самих таблиц
const SCHEMA_COLUMNS = {
  // настройки сбора, которые ведущий меняет вживую: можно ли зрителям убирать и менять свои лоты, одна игра — один лот, похожие названия
  lot_rooms: [['edit_own', 'INTEGER NOT NULL DEFAULT 0'], ['uniq', 'INTEGER NOT NULL DEFAULT 1'], ['fuzzy', 'INTEGER NOT NULL DEFAULT 1']],
  // лоты из чата Twitch: via — 'tw:<ник>' (кто прислал «!лот»), via_name — как он виден в чате; строка — от ведущего
  lots: [['via', 'TEXT'], ['via_name', 'TEXT']],
  // priv — id оценок «только я» (как pub — открытых всем): фото друзьям отдаётся без разбора всей полки
  shelves: [['pub', 'TEXT'], ['priv', 'TEXT']],
  tierlists: [['pub', 'INTEGER NOT NULL DEFAULT 0']],
  // ответы на комментарии: parent — id верхнего комментария ветки
  comments: [['parent', 'TEXT']],
  // сеансы для «Настройки → Безопасность»: когда вошли, когда заходили, с какого браузера и из какой страны
  sessions: [['created_at', 'INTEGER'], ['seen_at', 'INTEGER'], ['ua', 'TEXT'], ['country', 'TEXT']],
  // bio — описание профиля; totp и email_ok — двухфакторная защита и подтверждённая почта
  users: [['bio', 'TEXT'], ['email', 'TEXT'], ['nkey', 'TEXT'], ['last_seen', 'INTEGER'], ['hide_online', 'INTEGER'], ['banned', 'INTEGER'], ['ban_reason', 'TEXT'], ['totp', 'TEXT'], ['totp_pending', 'TEXT'], ['email_ok', 'INTEGER']],
  admins: [['pin_hash', 'TEXT'], ['pin_salt', 'TEXT'], ['pin_until', 'INTEGER']],
};
// то, что ставится после колонок
const SCHEMA_LATE = [
  ...ADVICE_SCHEMA,
  ...DM_SCHEMA,
  'CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email)',
  // одноразовые ссылки из писем: сброс пароля и подтверждение почты (хранится только хеш)
  'CREATE TABLE IF NOT EXISTS mail_tokens (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, email TEXT, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS mail_tokens_user ON mail_tokens(user_id)',
  'CREATE TABLE IF NOT EXISTS mail_codes (id TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL, email TEXT NOT NULL, code_hash TEXT NOT NULL, data TEXT, tries INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS devices (user_id TEXT NOT NULL, key TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, key))',
  'CREATE INDEX IF NOT EXISTS users_seen ON users(last_seen)',
  'CREATE INDEX IF NOT EXISTS users_nkey ON users(nkey)',
  'CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS presence_at ON presence(at)',
];
// индексы на таблицы, которые заводят другие модули: ставятся, когда таблица уже есть
const SCHEMA_LAZY = [
  ['shop_log', 'shop_log_casino', "CREATE INDEX IF NOT EXISTS shop_log_casino ON shop_log(user_id, at) WHERE reason = 'casino'"],
  ['user_level', 'user_level_xp', 'CREATE INDEX IF NOT EXISTS user_level_xp ON user_level(xp)'],
];
const LAZY_SQL = `(SELECT group_concat(name) FROM sqlite_master WHERE name IN (${SCHEMA_LAZY.map(([t, i]) => `'${t}', '${i}'`).join(', ')}))`;

// Параллельные запросы холодного старта ждут общую миграцию, но не вечно: начавший её запрос могли отменить,
// и тогда его обещание не завершится никогда — через 5 с запрос прогоняет её сам.
let schemeDone = false, schemeRun = null;
async function ensureScheme(env) {
  if (schemeDone) return;
  if (schemeRun) {
    let timer;
    const ok = await Promise.race([schemeRun.then(() => true, () => false), new Promise((done) => { timer = setTimeout(done, 5000, false); })]);
    clearTimeout(timer);
    if (ok) return;
  }
  await (schemeRun = prepareScheme(env));
  schemeDone = true;
}
async function prepareScheme(env) {
  const mark = await sha256(JSON.stringify([SCHEMA_TABLES, SCHEMA_COLUMNS, SCHEMA_LATE]));
  let row = null;
  try { row = await env.DB.prepare(`SELECT v, ${LAZY_SQL} AS have FROM meta WHERE k = 'schema'`).first(); } catch (e) {} // свежая база: таблицы meta ещё нет
  const done = !!row && row.v === mark;
  const stamp = done ? false : await migrateScheme(env);
  const have = new Set(String((done ? row : await env.DB.prepare(`SELECT ${LAZY_SQL} AS have`).first()).have || '').split(','));
  // индекс только ускоряет: не создался — запрос из-за него не валим, попробуем в следующем изоляте
  for (const [table, index, sql] of SCHEMA_LAZY) {
    if (have.has(table) && !have.has(index)) await env.DB.prepare(sql).run().catch((e) => console.error('schema index', index, e && e.message));
  }
  if (stamp) await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('schema', ?)").bind(mark).run();
}
// возвращает false, если что-то не удалось и отпечаток ставить рано
async function migrateScheme(env) {
  let ok = true;
  await env.DB.batch(SCHEMA_TABLES.map((sql) => env.DB.prepare(sql)));
  for (const [table, cols] of Object.entries(SCHEMA_COLUMNS)) {
    try {
      const { results: have } = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
      for (const [c, t] of cols) if (!have.some((x) => x.name === c)) await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${c} ${t}`).run();
    } catch (e) {
      // видимость оценок и тир-листов: запрос из-за неё не валим, попробуем в следующем изоляте
      if (table !== 'shelves' && table !== 'tierlists') throw e;
      ok = false;
    }
  }
  await env.DB.batch(SCHEMA_LATE.map((sql) => env.DB.prepare(sql)));
  if (!(await env.DB.prepare("SELECT 1 FROM meta WHERE k = 'handles'").first())) {
    const { results: all } = await env.DB.prepare('SELECT id, username, uname, nkey FROM users').all();
    for (const u of all) {
      // nkey — ник в нижнем регистре: по нему ещё можно войти старым ником, пока он ни у кого не совпадает
      const nkey = u.nkey || String(u.username).toLowerCase();
      const handle = HANDLE_RE.test(u.uname) ? u.uname : await freeHandle(env, toHandle(u.username), u.id);
      try { await env.DB.prepare('UPDATE users SET uname = ?, nkey = ? WHERE id = ?').bind(handle, nkey, u.id).run(); } catch (e) {}
    }
    await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('handles', '1')").run();
  }
  return ok;
}
const cleanEmail = (s) => String(s || '').trim().toLowerCase();

// толчок в комнату присутствия — после ответа: он ничего не решает и не должен задерживать запрос
const later = (waitUntil, p) => (waitUntil ? waitUntil(p) : p);
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const fail = (status, error) => json({ error }, status);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const cleanName = (s) => String(s || '').trim().replace(/\s+/g, ' ');

async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ITER }, key, 256);
  return hex(bits);
}
function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// ---------- двухфакторная защита: коды из приложения (TOTP, RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(bytes) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32dec(str) {
  let bits = 0, val = 0;
  const out = [];
  for (const c of String(str).toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
async function hotp(secret, counter) {
  const key = await crypto.subtle.importKey('raw', b32dec(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new DataView(new ArrayBuffer(8));
  msg.setUint32(0, Math.floor(counter / 4294967296)); msg.setUint32(4, counter >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg.buffer));
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}
// код подходит: текущий 30-секундный шаг или соседний (часы телефона могут спешить); уже принятый шаг второй раз не проходит
// offsets — какие шаги принимать: по умолчанию текущий и соседние; вход по коду без пароля — только текущий и прошлый
async function totpStep(secret, code, last, offsets = [0, -1, 1]) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return 0;
  const now = Math.floor(Date.now() / 30e3);
  for (const st of offsets.map((d) => now + d)) if (st > (last || 0) && sameHex(await hotp(secret, st), c)) return st;
  return 0;
}
// запасные коды: 10 штук вида 1a2b-3c4d, каждый работает один раз; в базе только хеши
const newCodes = () => Array.from({ length: 10 }, () => { const h = randHex(4); return h.slice(0, 4) + '-' + h.slice(4); });
const codeKey = (c) => String(c || '').toLowerCase().replace(/[^0-9a-f]/g, '');
// второй шаг входа: код из приложения или запасной код. Включённой защиты нет — второй шаг не нужен
// Запись — только тех полей JSON, что меняются, и только если их никто не поменял после чтения: иначе параллельный вход
// мог бы вернуть выключенный «вход по коду» (free) или откатить last, и код прошёл бы второй раз
async function secondFactor(env, u, code) {
  const t = totpOf(u);
  if (!t) return true;
  const st = await totpStep(t.s, code, t.last);
  if (st) {
    const w = await env.DB.prepare("UPDATE users SET totp = json_set(totp, '$.last', ?1) WHERE id = ?2 AND COALESCE(json_extract(totp, '$.last'), 0) < ?1").bind(st, u.id).run();
    return !!(w.meta && w.meta.changes);
  }
  const k = codeKey(code);
  if (k.length === 8) {
    const h = await sha256(k), i = (t.codes || []).indexOf(h);
    if (i >= 0) {
      const left = t.codes.filter((x) => x !== h);
      const w = await env.DB.prepare("UPDATE users SET totp = json_set(totp, '$.codes', json(?1)) WHERE id = ?2 AND json_extract(totp, '$.codes') = json(?3)").bind(JSON.stringify(left), u.id, JSON.stringify(t.codes)).run();
      return !!(w.meta && w.meta.changes);
    }
  }
  return false;
}
// код 2FA у уже вошедшего: 6 цифр перебираются, поэтому не больше tfaAll неверных за сутки на аккаунт.
// Счётчик свой ('2fa:'): верный пароль его не обнуляет
async function secondFactorLimited(env, u, code) {
  const key = '2fa:' + u.id;
  if (await bump(env, key, 'tfaAll')) return false;
  const ok = await secondFactor(env, u, code);
  if (ok) await env.DB.prepare('UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?').bind(key).run();
  return ok;
}
const BAD_CODE = 'Код не подходит. Возьми свежий из приложения или введи запасной.';
// аккаунт для входа по написанному: юзернейм («@ник» тоже), почта или старый ник, если он ни у кого не совпадает.
// Общее для входа по паролю и по коду из приложения (functions/_lib/qr-login.js)
const LOGIN_COLS = 'id, username, uname, email, created_at, pass_hash, salt, banned, ban_reason, totp, email_ok';
async function findLogin(env, ident) {
  const u = await env.DB.prepare(`SELECT ${LOGIN_COLS} FROM users WHERE uname = ? OR email = ?`).bind(cleanHandle(ident), cleanEmail(ident)).first();
  if (u) return u;
  const { results: same } = await env.DB.prepare(`SELECT ${LOGIN_COLS} FROM users WHERE nkey = ? LIMIT 2`).bind(cleanName(ident).toLowerCase()).all();
  return same.length === 1 ? same[0] : null;
}
// верный ли текущий пароль (включить защиту или вход по коду — functions/_lib/qr-login.js). Попытку считает тот, кто зовёт
async function passOk(env, uid, password) {
  const pass = String(password || '');
  if (!pass || pass.length > 200) return false;
  const row = await env.DB.prepare('SELECT pass_hash, salt FROM users WHERE id = ?').bind(uid).first();
  return !!row && sameHex(await hashPass(pass, row.salt), row.pass_hash);
}
// новый пароль (смена или сброс по почте) выключает вход по коду без пароля: если пароль меняют, потому что аккаунт
// угнали, чужой вход по коду не должен пережить смену. Только поле free, остальное в totp не трогаем
const NO_FREE_SQL = "totp = CASE WHEN json_valid(totp) THEN json_remove(totp, '$.free') ELSE totp END";
const withoutFree = (totp) => { const t = totpOf({ totp }); if (!t || !t.free) return totp; const rest = { ...t }; delete rest.free; return JSON.stringify(rest); };

// ---------- письма (Resend): сброс пароля и подтверждение почты. Ключи — в настройках Cloudflare ----------
// MAIL_KEY — ключ Resend, MAIL_FROM — отправитель с подтверждённого в Resend домена, например «Казуал Хаб <no-reply@домен>»
const mailOn = (env) => !!(env.MAIL_KEY && env.MAIL_FROM);
const langOf = (request) => { const m = /(?:^|;\s*)casualhub_lang=(en|uk)(?:;|$)/.exec(request.headers.get('cookie') || ''); return m ? m[1] : 'ru'; };
// текст на языке сайта у человека: русский, украинский или английский
const byLang = (l, ru, uk, en) => (l === 'en' ? en : l === 'uk' ? uk : ru);
const escMail = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// маска для журнала почты: первые буквы и домен
const maskMail = (m) => { const [a, d] = String(m || '').split('@'); return d ? a.slice(0, 2) + '…@' + d : ''; };
async function noteMail(env, rec) {
  try { await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('mail_last', ?)").bind(JSON.stringify({ ...rec, at: Date.now() })).run(); } catch (e) {}
}
async function sendMail(env, to, subject, lines, btn, url, kind) {
  const text = [...lines, '', btn + ': ' + url].join('\n');
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#14161c">`
    + `<p style="font-size:20px;font-weight:700;margin:0 0 16px">Casual Hub</p>`
    + lines.map((l) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${escMail(l)}</p>`).join('')
    + `<p style="margin:20px 0"><a href="${escMail(url)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#3550E8;color:#fff;text-decoration:none;font-weight:600">${escMail(btn)}</a></p>`
    + `<p style="font-size:12px;color:#6b7080;word-break:break-all;margin:0">${escMail(url)}</p></div>`;
  // коды входа и привязки почты ('code') идут всегда; остальным письмам запас суточного лимита не достаётся
  if (kind !== 'code' && (await mailRoom(env)) <= 0) {
    await noteMail(env, { ok: false, kind, to: maskMail(to), status: 0, msg: 'Дневной лимит писем: оставлен запас для кодов входа.' });
    throw new Error('mail quota');
  }
  let r, body = '';
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + String(env.MAIL_KEY).trim(), 'content-type': 'application/json' },
      body: JSON.stringify({ from: String(env.MAIL_FROM).trim().replace(/^["'«](.*)["'»]$/s, '$1').trim(), to: [to], subject, text, html }),
    });
    body = await r.text();
  } catch (e) {
    await noteMail(env, { ok: false, kind, to: maskMail(to), status: 0, msg: 'Нет связи с Resend: ' + String(e && e.message || e).slice(0, 200) });
    throw new Error('mail network');
  }
  let d = {};
  try { d = JSON.parse(body); } catch (e) {}
  if (!r.ok) {
    // ответ Resend целиком (без ключа): «домен не подтверждён», «неверный отправитель» и т. п.
    await noteMail(env, { ok: false, kind, to: maskMail(to), status: r.status, msg: String(d.message || d.error || body || '').slice(0, 300) });
    const err = new Error('mail ' + r.status);
    err.resend = String(d.message || '').slice(0, 300);
    throw err;
  }
  await countMail(env);
  await noteMail(env, { ok: true, kind, to: maskMail(to), status: r.status, id: d.id || '' });
}
async function mailToken(env, userId, kind, email, minutes) {
  const t = randHex(32), now = Date.now();
  await env.DB.prepare('INSERT INTO mail_tokens (hash, user_id, kind, email, expires_at) VALUES (?, ?, ?, ?, ?)').bind(await sha256(t), userId, kind, email, now + minutes * 60e3).run();
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM mail_tokens WHERE expires_at < ?').bind(now - 864e5).run();
  return t;
}

const MAX_BODY = 2200000; // фото до ~1,9 МБ плюс запас
class TooBig extends Error {}
async function readBody(request) {
  if (+(request.headers.get('content-length') || 0) > MAX_BODY) throw new TooBig();
  let text = '';
  // длине в заголовке не верим: читаем по кусочкам и обрываем на пределе, а не после того, как всё уже в памяти
  try {
    const buf = request.body ? await readCapped(request, MAX_BODY) : undefined;
    if (buf === null) throw new TooBig();
    text = buf ? new TextDecoder().decode(buf) : await request.text();
  } catch (e) { if (e instanceof TooBig) throw e; return {}; }
  if (text.length > MAX_BODY) throw new TooBig();
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}

const BURST = new Map(); // ключ -> { n, reset }
function burst(key, max, winMs) {
  const now = Date.now();
  let b = BURST.get(key);
  if (!b || b.reset <= now) { b = { n: 0, reset: now + winMs }; BURST.set(key, b); }
  b.n++;
  if (BURST.size > 20000) for (const [k, v] of BURST) if (v.reset <= now) BURST.delete(k);
  return b.n > max ? Math.ceil((b.reset - now) / 1000) : 0;
}

const bearerOf = (request) => { const m = (request.headers.get('authorization') || '').match(/^Bearer ([0-9a-f]{64})$/); return m ? m[1] : null; };
// token — когда он пришёл не заголовком (у WebSocket — в подпротоколе). request — всегда настоящий запрос:
// из него берутся браузер и страна для списка устройств
async function currentUser(env, request, token = bearerOf(request)) {
  if (!token) return null;
  const th = await sha256(token);
  const now = Date.now();
  const u = await env.DB.prepare(
    'SELECT u.id, u.username, u.uname AS handle, u.email, u.created_at, u.hide_online, u.banned, u.ban_reason, u.totp, u.totp_pending, u.email_ok, s.expires_at, s.seen_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(th, now).first();
  // кто заходит, тот не вылетает: меньше 20 дней до конца сессии — продлеваем на 30 (запись раз в ~10 дней)
  if (u && u.expires_at - now < 20 * 864e5) await env.DB.prepare('UPDATE sessions SET expires_at = ?, seen_at = ? WHERE token_hash = ?').bind(now + SESSION_DAYS * 864e5, now, th).run();
  // «заходил» для списка устройств: запись не чаще раза в час на сеанс
  else if (u && (!u.seen_at || now - u.seen_at > 3600e3)) {
    // заодно дописываем браузер и страну входам, созданным до того, как сайт начал их запоминать
    const ua = deviceLabel(request.headers.get('user-agent'));
    const cc = request.cf && /^[A-Z]{2}$/.test(request.cf.country || '') ? request.cf.country : '';
    await env.DB.prepare("UPDATE sessions SET seen_at = ?, ua = COALESCE(NULLIF(ua, ''), ?), country = COALESCE(NULLIF(country, ''), ?) WHERE token_hash = ?").bind(now, ua, cc, th).run();
  }
  if (Math.random() < 0.002) await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run(); // старые сессии не копятся
  return u;
}
async function newSession(env, userId, request) {
  const token = randHex(32), now = Date.now();
  const ua = request ? deviceLabel(request.headers.get('user-agent')) : '';
  const country = request && request.cf && /^[A-Z]{2}$/.test(request.cf.country || '') ? request.cf.country : '';
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at, seen_at, ua, country) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, now + SESSION_DAYS * 864e5, now, now, ua, country).run();
  return token;
}
// «Chrome · Windows»: по этому человек узнаёт свои устройства в списке сеансов
function deviceLabel(ua) {
  ua = String(ua || '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' · ').slice(0, 60);
}
// хеш токена этого запроса: какой из сеансов — «это устройство»
async function tokenHash(request) {
  const m = (request.headers.get('authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
  return m ? sha256(m[1]) : '';
}
const LIMITS = {
  forgot: { max: 5, win: 30 * 60e3 },
  forgotAcc: { max: 3, win: 60 * 60e3 },
  verifyMail: { max: 3, win: 60 * 60e3 },
  codeSend: { max: 5, win: 60 * 60e3 },
  loginNote: { max: 10, win: 864e5 },
  loginIp: { max: 30, win: 15 * 60e3 }, // лимиты «с адреса» в базе (вход, регистрация, письма, QR): у IPv6 — вся сеть /64 (netOf)
  // вход по паролю: 10 неверных на аккаунт с одной сети (у IPv6 — /64, netOf) — и стоп только для этой сети, со всех сетей
  // вместе — 100. Иначе чужие 10 попыток запирали бы аккаунт и для хозяина. Тот же loginAcc — у пароля в Настройках ('acc:')
  loginAcc: { max: 10, win: 15 * 60e3 },
  loginAccAll: { max: 100, win: 15 * 60e3 },
  qrNew: { max: 30, win: 30 * 60e3 }, // коды входа по QR с одного адреса (functions/_lib/qr-login.js)
  // вход по коду из приложения без пароля: в коде всего 6 цифр, поэтому попыток мало (functions/_lib/qr-login.js;
  // главный тормоз там — 10 неверных кодов подряд выключают вход по коду совсем)
  codeIp: { max: 20, win: 60 * 60e3 },
  codeAcc: { max: 5, win: 60 * 60e3 },
  register: { max: 10, win: 60 * 60e3 },
  tfaDay: { max: 10, win: 864e5 }, // неверные коды 2FA на аккаунт за сутки: пароль уже подошёл, а в коде всего 6 цифр
  tfaAll: { max: 50, win: 864e5 }, // то же со всех сетей вместе
  friendReq: { max: 40, win: 10 * 60e3 },
  react: { max: 120, win: 10 * 60e3 },
  comment: { max: 60, win: 10 * 60e3 },
  admin: { max: 5, win: 60 * 60e3 },
};
const ADMIN_HANDLES = ['YW5vcnJv', 'eXVrb21hZ29k'].map(atob);
const adminIds = (env) => String(env.ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const adminCandidate = (me, env) => {
  if (!me || !ADMIN_HANDLES.includes(String(me.handle || '').toLowerCase())) return false;
  const ids = adminIds(env || {});
  return !ids.length || ids.includes(me.id);
};
const reservedHandle = (env, h, me) => ADMIN_HANDLES.includes(String(h || '').toLowerCase()) && !(me && adminIds(env).includes(me.id));
const PIN_RE = /^\d{4,8}$/;
const NEW_PIN_RE = /^\d{6,8}$/; // новый пин — не короче 6; прежние 4-значные входят как раньше
const PIN_SET_MS = 15 * 60e3;
const adminRow = (env, me) => (me ? env.DB.prepare('SELECT user_id, pin_hash, pin_salt, pin_until FROM admins WHERE user_id = ?').bind(me.id).first() : null);
const isAdmin = async (env, me) => !!(await adminRow(env, me));
const ADMIN_TTL = 12 * 3600e3;
const tokenHashOf = async (request, token = bearerOf(request)) => (token ? sha256(token) : null);
// открыт ли вход в админку — для частых запросов (опрос сбора раз в 2 секунды): ответ помнится 30 секунд на токен,
// чтобы не ходить за ним в базу каждый раз. «Выйти из админки» забывает его сразу (в этом экземпляре функции; в других —
// через те же 30 секунд). Для действий админа — только adminActive
const adminSeen = new Map();
async function adminActiveCached(env, request, me) {
  if (!me || !adminCandidate(me, env)) return false;
  const th = await tokenHashOf(request), now = Date.now();
  if (!th) return false;
  const hit = adminSeen.get(th);
  if (hit && hit[1] > now) return hit[0];
  const ok = await adminActive(env, request, me);
  if (adminSeen.size > 200) adminSeen.clear();
  adminSeen.set(th, [ok, now + 30e3]);
  return ok;
}
async function adminActive(env, request, me, token) {
  if (!(await isAdmin(env, me)) || !adminCandidate(me, env)) return false;
  const th = await tokenHashOf(request, token || undefined);
  return !!(th && (await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token_hash = ? AND user_id = ? AND until > ?').bind(th, me.id, Date.now()).first()));
}
async function openAdmin(env, request, me) {
  const th = await tokenHashOf(request), now = Date.now();
  adminSeen.delete(th);
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO admin_sessions (token_hash, user_id, until) VALUES (?, ?, ?)').bind(th, me.id, now + ADMIN_TTL),
    env.DB.prepare('DELETE FROM admin_sessions WHERE until < ?').bind(now),
  ]);
  return now + ADMIN_TTL;
}
const adminLog = async (env, request, me, action, ok) => {
  try {
    await env.DB.prepare('INSERT INTO admin_log (at, user_id, ip, action, ok) VALUES (?, ?, ?, ?, ?)')
      .bind(Date.now(), me ? me.id : '', clientIp(request), String(action).slice(0, 80), ok ? 1 : 0).run();
    if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM admin_log WHERE at < ?').bind(Date.now() - 365 * 864e5).run(); // журнал хранится год
  } catch (e) {}
};
// сравнение без подсказки по времени ответа: сравниваются отпечатки одинаковой длины (sameHex — выше)
const sameSecret = async (a, b) => sameHex(await sha256(a), await sha256(b));
async function adminTry(env, request, me) {
  const keys = ['admin:' + me.id, 'adminip:' + netOf(clientIp(request))];
  if (burst('adminunlock:all', 20, 60e3)) return { wait: 1, keys };
  let wait = 0;
  for (const k of keys) wait = Math.max(wait, await bump(env, k, 'admin'));
  return { wait, keys };
}
// удачный вход: счётчик аккаунта обнуляется, с адреса снимается только эта попытка
const adminTryOk = (env, t) => env.DB.batch([
  env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind(t.keys[0]),
  env.DB.prepare('UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?').bind(t.keys[1]),
]);
const isAdminAccount = async (env, u) => ADMIN_HANDLES.includes(String(u.uname || '').toLowerCase()) || !!(await env.DB.prepare('SELECT 1 FROM admins WHERE user_id = ?').bind(u.id).first());
const CM_MAX = 500; // символов в одном комментарии
const CM_TARGET_RE = /^(wall|[rt]\.[\w.-]{1,80})$/; // стена, оценка или тир-лист
const clientIp = (request) => request.headers.get('CF-Connecting-IP') || 'local';
async function overLimit(env, key, kind) {
  const row = await env.DB.prepare('SELECT count, reset_at FROM attempts WHERE key = ?').bind(key).first();
  if (!row || row.reset_at <= Date.now() || row.count < LIMITS[kind].max) return 0;
  return Math.max(1, Math.ceil((row.reset_at - Date.now()) / 60e3));
}
async function hit(env, key, kind) {
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO attempts (key, count, reset_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET ' +
    'count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END, reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END'
  ).bind(key, now + LIMITS[kind].win, now).run();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM attempts WHERE reset_at <= ?').bind(now).run();
}
// попытка засчитывается сразу, до проверки пароля: если сначала проверять, а считать потом, сотня одновременных запросов
// прошла бы мимо лимита. Сколько минут ждать (0 — можно); удачная попытка снимается отдельно
async function bump(env, key, kind) {
  const now = Date.now();
  const row = await env.DB.prepare(
    'INSERT INTO attempts (key, count, reset_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET ' +
    'count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END, reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END RETURNING count, reset_at'
  ).bind(key, now + LIMITS[kind].win, now).first();
  return row && row.count > LIMITS[kind].max ? Math.max(1, Math.ceil((row.reset_at - now) / 60e3)) : 0;
}
// сколько байт можно потратить за сутки (фото): то же окно, только считаем байты, а не попытки
async function spend(env, key, bytes, max) {
  const now = Date.now();
  const row = await env.DB.prepare(
    'INSERT INTO attempts (key, count, reset_at) VALUES (?1, ?4, ?2) ON CONFLICT(key) DO UPDATE SET ' +
    'count = CASE WHEN reset_at <= ?3 THEN ?4 ELSE count + ?4 END, reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END RETURNING count, reset_at'
  ).bind(key, now + 864e5, now, bytes).first();
  return row && row.count > max ? Math.max(1, Math.ceil((row.reset_at - now) / 60e3)) : 0;
}
const tooMany =(min) => new Response(JSON.stringify({ error: `Слишком много попыток. Подожди ${min} мин. и попробуй снова.` }), {
  status: 429,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': String(min * 60) },
});

async function createUser(env, d) {
  const id = randHex(12), now = Date.now();
  await env.DB.prepare('INSERT INTO users (id, username, uname, pass_hash, salt, created_at, email, nkey, email_ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, d.name, d.uname, d.passHash, d.salt, now, d.mail, d.name.toLowerCase(), d.emailOk || null).run();
  return { token: await newSession(env, id, d.request), user: ownUser({ id, username: d.name, uname: d.uname, email: d.mail, created_at: now }) };
}
async function link(env, x, y) {
  const [a, b] = pair(x, y);
  return env.DB.prepare('SELECT status, requested_by FROM friendships WHERE a = ? AND b = ?').bind(a, b).first();
}
// ---------- удаление аккаунта (сам или админ): всё, где лежит его id, одной пачкой ----------
// [таблицы, без которых строка не нужна, запрос]; ?1 — id. Порядок важен: сначала то, что ищет его сборы, турниры и
// комнаты по owner_id, потом сами комнаты, последней — строка users. Новая таблица с id человека — допиши её сюда
// (tests/api.test.mjs проверяет все таблицы, что создаёт код). Остаются: журнал админки (admin_log), строки invited
// тех, кого он пригласил (это их строки), и peer в чужом xp_log — чужая история
const OWN_LOTS = 'SELECT id FROM lot_rooms WHERE owner_id = ?1';
const OWN_KING = 'SELECT id FROM king_rooms WHERE owner_id = ?1';
const OWN_TIER = 'SELECT id FROM tier_rooms WHERE owner_id = ?1';
const USER_DROP = [
  // до удаления лотов: у сборов, где они были, новая версия, и страницы сразу перечитают список
  [['lots'], 'UPDATE lot_rooms SET ver = ver + 1 WHERE id IN (SELECT room_id FROM lots WHERE user_id = ?1)'],
  [['sessions'], 'DELETE FROM sessions WHERE user_id = ?1'],
  [['admin_sessions'], 'DELETE FROM admin_sessions WHERE user_id = ?1'],
  [['qr_logins'], 'DELETE FROM qr_logins WHERE user_id = ?1'],
  [['mail_tokens'], 'DELETE FROM mail_tokens WHERE user_id = ?1'],
  // лимиты попыток по его id (вход по паролю с каждой сети — «login-acc:<id>:<сеть>»)
  [['mail_codes'], 'DELETE FROM mail_codes WHERE user_id = ?1'],
  [['devices'], 'DELETE FROM devices WHERE user_id = ?1'],
  [['attempts'], "DELETE FROM attempts WHERE key IN ('acc:' || ?1, '2fa:' || ?1, 'login-acc:' || ?1, 'code-acc:' || ?1, 'forgot-acc:' || ?1, 'verify-acc:' || ?1, 'code-dev:' || ?1, 'note-acc:' || ?1, 'freq:' || ?1, 'react:' || ?1, 'cm:' || ?1, 'photo:' || ?1) OR (key >= 'login-acc:' || ?1 || ':' AND key < 'login-acc:' || ?1 || ';')"],
  [['shelves'], 'DELETE FROM shelves WHERE user_id = ?1'],
  [['dust'], 'DELETE FROM dust WHERE user_id = ?1'],
  [['dust_mail'], 'DELETE FROM dust_mail WHERE user_id = ?1'],
  [['seals'], 'DELETE FROM seals WHERE owner_id = ?1'],
  [['verdicts'], 'DELETE FROM verdicts WHERE user_id = ?1'],
  [['verdict_votes'], 'DELETE FROM verdict_votes WHERE owner_id = ?1 OR voter_id = ?1'],
  [['exchange_pos'], 'DELETE FROM exchange_pos WHERE user_id = ?1'],
  [['exchange_issues'], 'DELETE FROM exchange_issues WHERE user_id = ?1'],
  [['exchange_trades'], 'DELETE FROM exchange_trades WHERE user_id = ?1'],
  [['exchange_votes'], 'DELETE FROM exchange_votes WHERE user_id = ?1'],
  [['seal_opens'], 'DELETE FROM seal_opens WHERE viewer_id = ?1 OR owner_id = ?1'],
  [['tierlists'], 'DELETE FROM tierlists WHERE user_id = ?1'],
  [['photos'], 'DELETE FROM photos WHERE user_id = ?1'],
  [['shares'], 'DELETE FROM shares WHERE owner_id = ?1'],
  [['collections'], 'DELETE FROM collections WHERE user_id = ?1'],
  [['friendships'], 'DELETE FROM friendships WHERE a = ?1 OR b = ?1'],
  [['duel_pvp'], 'DELETE FROM duel_pvp WHERE a = ?1 OR b = ?1'],
  [['reactions'], 'DELETE FROM reactions WHERE owner_id = ?1 OR from_id = ?1'],
  [['comments'], 'DELETE FROM comments WHERE owner_id = ?1 OR from_id = ?1'],
  [['advice'], 'DELETE FROM advice WHERE from_id = ?1 OR to_id = ?1'],
  [['dm'], 'DELETE FROM dm WHERE from_id = ?1 OR to_id = ?1'],
  [['dm_seen'], 'DELETE FROM dm_seen WHERE user_id = ?1 OR peer_id = ?1'],
  // сборы лотов: его прогнозы, вето и карточки бинго везде, а в его сборах — всё
  [['lot_predicts'], `DELETE FROM lot_predicts WHERE user_id = ?1 OR room_id IN (${OWN_LOTS})`],
  [['lot_vetoes'], `DELETE FROM lot_vetoes WHERE user_id = ?1 OR room_id IN (${OWN_LOTS})`],
  [['lot_evening'], `DELETE FROM lot_evening WHERE room_id IN (${OWN_LOTS})`],
  [['bingo_cards'], `DELETE FROM bingo_cards WHERE user_id = ?1 OR room_id IN (${OWN_LOTS})`],
  [['bingo_games'], `DELETE FROM bingo_games WHERE room_id IN (${OWN_LOTS})`],
  [['bingo_games'], `UPDATE bingo_games SET winners = (SELECT json_group_array(json(value)) FROM json_each(bingo_games.winners) WHERE json_extract(value, '$.id') <> ?1) WHERE instr(winners, ?1) > 0`],
  [['lots'], `DELETE FROM lots WHERE user_id = ?1 OR room_id IN (${OWN_LOTS})`],
  [['chat_msgs'], CHAT_USER_SQL], // его сообщения в чатах и чаты его сборов — до удаления самих сборов
  [['chat_msgs', 'king_rooms'], `DELETE FROM chat_msgs WHERE scope = 'king' AND room IN (${OWN_KING})`],
  [['lot_rooms'], 'DELETE FROM lot_rooms WHERE owner_id = ?1'],
  // «Царь Горы» и «Тир-лист вместе»: его голоса везде, его турниры и комнаты целиком
  [['king_votes', 'king_rooms'], `DELETE FROM king_votes WHERE user_id = ?1 OR room_id IN (${OWN_KING})`],
  [['king_seen', 'king_rooms'], `DELETE FROM king_seen WHERE user_id = ?1 OR room_id IN (${OWN_KING})`],
  [['king_imgs', 'king_rooms'], `DELETE FROM king_imgs WHERE room_id IN (${OWN_KING})`],
  [['king_rooms'], 'DELETE FROM king_rooms WHERE owner_id = ?1'],
  [['tier_votes', 'tier_rooms'], `DELETE FROM tier_votes WHERE user_id = ?1 OR room_id IN (${OWN_TIER})`],
  [['tier_rooms'], 'DELETE FROM tier_rooms WHERE owner_id = ?1'],
  // «Ёлка» (tree.js) — до журнала магазина и «Почты»: подарки под его ёлкой, которые он не забрал, возвращаются дарителям
  // (строка журнала дарителя и письмо — один id, by_id у строки — хозяин ёлки); его игрушки и письма с ними уходят с ним
  [['shop_log', 'gift_box'], "DELETE FROM shop_log WHERE reason = 'tree' AND delta < 0 AND by_id = ?1 AND NOT EXISTS (SELECT 1 FROM gift_box b WHERE b.gift_id = shop_log.id AND b.claimed = 1)"],
  [['tree_toys'], 'DELETE FROM tree_toys WHERE owner_id = ?1 OR from_id = ?1'],
  [['gifts'], "DELETE FROM gifts WHERE kind = 'tree' AND by_id = ?1"],
  // уровни, магазин, Telegram, письма, советы и режимы
  // траты и проигрыши удалённого остаются в «казне» без имени: иначе удаление аккаунта их стирало бы
  [['shop_log'], "UPDATE shop_log SET id = 'gone:' || lower(hex(randomblob(12))), user_id = '', note = NULL, by_id = NULL WHERE user_id = ?1 AND reason IN ('casino', 'trade', 'buy', 'interest')"],
  ...['xp_log', 'user_level', 'achievements', 'season_results', 'advent', 'gift_box', 'invites', 'invited', 'shop_log', 'shop_owned', 'shop_wear', 'casino_next', 'market_items', 'futures_pos', 'futures_coins', 'futures_issued', 'bank_deps',
    'tg_links', 'tg_codes', 'tg_sent', 'mail_prefs', 'mailout_queue', 'recs', 'ann_seen', 'activity_seen', 'guess_days', 'riddle_tries',
    // мини-игры (/games/): рекорды, попытки и начатые игры
    'catch_days', 'catch_runs', 'pixel_tries', 'chrono_days', 'chrono_live', 'hilo_runs', 'hilo_best', 'arena_days', 'arena_runs', 'duel_days', 'duel_runs', 'duel_live', 'tygydyk_days', 'tygydyk_runs', 'logic_days', 'logic_levels', 'night_days', 'night_runs', 'cukes_days', 'cukes_runs', 'snake_days', 'cellar_days', 'cellar_runs', 'snake_runs', 'mines_days', 'mines_runs', 'mines_boards','vasyan_gone', 'vasyan_given', 'vasyan_bond', 'vasyan_look'].map((t) => [[t], `DELETE FROM ${t} WHERE user_id = ?1`]),
  [['vasyan_given'], 'DELETE FROM vasyan_given WHERE to_id = ?1'], // кому он подарил Васяна: уйдёт человек — отдавший снова может вернуть котика за рофланы
  // «Васян в гостях»: отношения и новости его Васяна и те, где он гость у чужого
  [['vasyan_guests'], 'DELETE FROM vasyan_guests WHERE owner_id = ?1 OR from_id = ?1'],
  [['vasyan_news'], 'DELETE FROM vasyan_news WHERE owner_id = ?1 OR from_id = ?1'],
  // кошачья дружба: его Васян с Васянами друзей и его походы в гости
  [['vasyan_pals'], 'DELETE FROM vasyan_pals WHERE a = ?1 OR b = ?1'],
  [['vasyan_walks'], 'DELETE FROM vasyan_walks WHERE user_id = ?1 OR to_id = ?1'],
  [['gifts'], 'DELETE FROM gifts WHERE to_id = ?1'], // письма лично ему; общие (to_id пустой) остаются
  [['users'], 'DELETE FROM users WHERE id = ?1'],
];
// таблицы режимов, уровней, магазина, писем и Telegram создаются при первом обращении: в пачку идут только те, что уже
// есть — иначе она упала бы целиком (пачка D1 — одна транзакция)
async function dropUser(env, id) {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const have = new Set((results || []).map((r) => r.name));
  await env.DB.batch(USER_DROP.filter(([need]) => need.every((t) => have.has(t))).map(([, sql]) => env.DB.prepare(sql).bind(id)));
}

// пришёл по ссылке друга: пригласившему — заявка в друзья от новичка (принимает он сам, сразу друзьями не делаем:
// ссылку могли выложить публично), а когда новичок дойдёт до 3-го уровня — опыт обоим
async function invited(env, uid, invite) {
  if (!invite) return;
  const by = await acceptInvite(env, uid, String(invite));
  if (by) await pokePresence(env, { what: 'users', ids: [by] });
}
// без подтверждённой почты ничего не сохраняется; админ и сайт без настроенной почты — вне ограничения
const gated = (env, me) => !!(me && mailOn(env) && !me.email_ok && !adminCandidate(me, env));

async function refreshOnline(env, now) {
  onlineCache.n = await onlineCount(env, now);
  onlineCache.at = now;
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM presence WHERE at < ?').bind(now - 864e5).run();
}
// Повторный ping в тот же день узнаётся одним запросом: опыт за прошлое начислен и «зашёл сегодня» уже записан —
// остаётся только посмотреть, не лежат ли плашки. Всё остальное идёт обычным путём.
async function pingLevels(env, request, uid, now) {
  if (!levelsOn(env)) return;
  let row = null;
  try {
    row = await env.DB.prepare(`SELECT l.tz, l.news IS NOT NULL AS pending,
        EXISTS(SELECT 1 FROM xp_log WHERE user_id = ?1 AND kind = 'past' AND ref = 'backfill') AS past,
        (SELECT MAX(ref) FROM xp_log WHERE user_id = ?1 AND kind = 'visit') AS last
      FROM user_level l WHERE l.user_id = ?1`).bind(uid).first();
  } catch (e) {} // таблиц уровней ещё нет — их заведёт обычный путь
  if (row && row.past && row.tz && row.last === dayKey(now, row.tz)) {
    if (+row.pending) lvNews.set(request, true);
    return;
  }
  // Опыт за прошлое прошёл в этом запросе — «зашёл сегодня» придёт со следующим ping: вместе они не укладываются
  // в лимит обращений к базе за запрос
  if (await ensurePast(env, uid, now)) return;
  const v = await lvVisit(env, uid, tzOf(request), now);
  // новые плашки или уже лежащие (например, «Новый сезон», пока вкладка была без сокета) — страница их заберёт
  if (v && ((v.news && v.news.length) || v.pending)) lvNews.set(request, true);
}

const routes = {
  async 'POST /register'({ env, request }) {
    const net = netOf(clientIp(request)), ipKey = 'reg:' + net;
    const wait = await overLimit(env, ipKey, 'register');
    if (wait) return tooMany(wait);
    // сначала своя сеть, потом общий лимит: одна сеть не должна выбрать его за всех
    if (burst('regip:' + net, 15, 60e3) || burst('reg:all', 30, 60e3)) return tooMany(1);
    const { username, handle, password, email, invite } = await readBody(request);
    const name = cleanName(username);
    const mail = cleanEmail(email);
    const pass = String(password || '');
    const wanted = handle ? cleanHandle(handle) : '';
    if (!NEW_MAIL_RE.test(mail) || mail.length > 120) return fail(400, 'Нужна почта, например name@mail.com.');
    if (!NAME_RE.test(name)) return fail(400, NAME_HINT);
    if (wanted && !HANDLE_RE.test(wanted)) return fail(400, HANDLE_HINT);
    if (wanted && reservedHandle(env, wanted, null)) return fail(409, `Юзернейм @${wanted} уже занят.`);
    if (weakPass(pass)) return fail(400, WEAK_PASS);
    // в лимит идут только настоящие регистрации и проверки занятых почт и юзернеймов, опечатки в форме не считаются
    await hit(env, ipKey, 'register');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(mail).first()) return fail(409, 'На эту почту уже есть аккаунт.');
    if (wanted && await env.DB.prepare('SELECT 1 FROM users WHERE uname = ?').bind(wanted).first()) return fail(409, `Юзернейм @${wanted} уже занят.`);
    const uname = wanted || await freeHandle(env, toHandle(name)); // старые версии сайта юзернейм не присылают
    const salt = randHex(16);
    const passHash = await hashPass(pass, salt);
    // почта настроена — аккаунт появится только после кода из письма (/register/confirm, functions/_lib/gate.js)
    if (mailOn(env)) return gate.startRegister(env, request, { name, uname, mail, passHash, salt, invite: invite ? String(invite).slice(0, 80) : '' });
    const made = await createUser(env, { name, uname, mail, passHash, salt, request });
    await invited(env, made.user.id, invite);
    return json(made);
  },
  // вход по почте или по нику
  async 'POST /login'({ env, request, waitUntil }) {
    const { login, username, password, code } = await readBody(request);
    const ident = String(login || username || '').trim();
    const ipKey = 'login-ip:' + netOf(clientIp(request));
    if (burst('loginip:' + netOf(clientIp(request)), 40, 60e3) || burst('login:all', 300, 60e3)) return tooMany(1);
    const waitIp = await bump(env, ipKey, 'loginIp');
    if (waitIp) return tooMany(waitIp);
    const u = await findLogin(env, ident);
    // счётчик на сам аккаунт, а не на написанное: «@ник», «@@ник», почта и ник — один и тот же человек.
    // Строгий — на аккаунт с этой сети: чужие неверные пароли не запирают хозяина на его устройствах; общий на аккаунт
    // (со всех сетей) намного выше — от подбора с многих адресов. Сеть упёрлась в свой — общий дальше не растёт
    const accKey = u ? 'login-acc:' + u.id : '';
    const netKey = u ? accKey + ':' + netOf(clientIp(request)) : '';
    if (u) {
      const waitNet = await bump(env, netKey, 'loginAcc');
      if (waitNet) return tooMany(waitNet);
      const waitAcc = await bump(env, accKey, 'loginAccAll');
      if (waitAcc) return tooMany(waitAcc);
    }
    const hash = await hashPass(String(password || '').slice(0, 200), u ? u.salt : 'no-such-user-salt'); // паролей длиннее 200 не бывает
    if (!u || !sameHex(hash, u.pass_hash)) return fail(401, 'Неверная почта, юзернейм или пароль.');
    if (u.banned) return fail(403, 'Аккаунт заблокирован администрацией' + (u.ban_reason ? ': ' + u.ban_reason : '.'));
    // двухфакторная защита: пароль верный, но без кода из приложения (или запасного) сессии не будет
    if (totpOf(u)) {
      if (!code) return json({ error: 'Нужен код из приложения-аутентификатора.', need2fa: true }, 401);
      // счёт по сети: чужие неверные коды не должны запирать хозяина; общий потолок — от перебора с многих сетей
      const tfaKey = '2fa:' + u.id + ':' + netOf(clientIp(request)), tfaAll = '2fa:' + u.id;
      // сеть, упёршаяся в свой потолок, общий не растит: одна сеть не запрёт хозяина отовсюду
      const waitCode = await bump(env, tfaKey, 'tfaDay') || await bump(env, tfaAll, 'tfaAll');
      if (waitCode) return tooMany(waitCode);
      if (!(await secondFactor(env, u, code))) return json({ error: BAD_CODE, need2fa: true }, 401);
      await env.DB.prepare('UPDATE attempts SET count = MAX(0, count - 1) WHERE key IN (?, ?)').bind(tfaKey, tfaAll).run(); // верный код не в счёт
    }
    // пароль верный: попытка не считается — с этой сети счёт в ноль, из общего и с адреса снимается только она (чужие
    // попытки с других сетей остаются). Неверные коды входа без пароля, накопленные чужими попытками, — тоже в ноль
    // (functions/_lib/qr-login.js: десятый подряд выключает вход по коду)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind(netKey),
      env.DB.prepare('UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?').bind(accKey),
      env.DB.prepare('UPDATE attempts SET count = MAX(0, count - 1) WHERE key = ?').bind(ipKey),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(u.id, Date.now()),
      env.DB.prepare("UPDATE users SET totp = json_set(totp, '$.bad', 0) WHERE id = ? AND totp IS NOT NULL AND COALESCE(json_extract(totp, '$.bad'), 0) > 0").bind(u.id),
    ]);
    const asked = await gate.deviceGate(env, u, request);
    if (asked) return asked;
    const token = await newSession(env, u.id, request);
    await gate.loggedIn(env, u, request, waitUntil);
    return json({ token, user: ownUser(u) });
  },

  async 'POST /logout'({ env, request }) {
    const m = (request.headers.get('authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
    if (m) { const th = await sha256(m[1]); await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(th), env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(th)]); }
    return json({ ok: true });
  },

  async 'GET /me'({ env, me }) {
    return json({ user: { ...ownUser(me), admin: !!(await adminRow(env, me)), needEmail: gated(env, me) } });
  },

  async 'GET /admin/me'({ env, request, me }) {
    if (!adminCandidate(me, env)) return fail(404, 'Нет такого адреса.');
    const row = await adminRow(env, me);
    return json({ admin: !!row, pinSet: !!(row && row.pin_hash), active: !!row && (await adminActive(env, request, me)), ready: !!env.ADMIN_CODE, handle: me.handle });
  },
  async 'POST /admin/unlock'({ env, request, me }) {
    if (!adminCandidate(me, env)) return fail(404, 'Нет такого адреса.');
    if (!env.ADMIN_CODE) return fail(503, 'Одноразовый пароль ещё не задан на сервере.');
    const t = await adminTry(env, request, me);
    if (t.wait) return tooMany(t.wait);
    const { code } = await readBody(request);
    const ok = typeof code === 'string' && code.trim().length > 0 && code.length <= 200 && (await sameSecret(code.trim(), String(env.ADMIN_CODE).trim()));
    await adminLog(env, request, me, 'unlock:code', ok);
    if (!ok) return fail(403, 'Неверный одноразовый пароль.');
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO admins (user_id, handle, at) VALUES (?, ?, ?)').bind(me.id, me.handle, now),
      env.DB.prepare('UPDATE admins SET pin_hash = NULL, pin_salt = NULL, pin_until = ? WHERE user_id = ?').bind(now + PIN_SET_MS, me.id),
      env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?').bind(me.id),
    ]);
    await adminTryOk(env, t);
    return json({ ok: true });
  },
  async 'POST /admin/pin/set'({ env, request, me }) {
    if (!adminCandidate(me, env)) return fail(404, 'Нет такого адреса.');
    const row = await adminRow(env, me);
    if (!row) return fail(404, 'Нет такого адреса.');
    if (row.pin_hash) return fail(409, 'Пин-код уже задан. Если забыл, сбрось его одноразовым паролем.');
    if (!(row.pin_until > Date.now())) return fail(403, 'Время задать пин-код вышло. Введи одноразовый пароль ещё раз.');
    const { pin } = await readBody(request);
    if (typeof pin !== 'string' || !NEW_PIN_RE.test(pin)) return fail(400, 'Пин-код — от 6 до 8 цифр.');
    const salt = randHex(16);
    const set = await env.DB.prepare('UPDATE admins SET pin_hash = ?, pin_salt = ?, pin_until = NULL WHERE user_id = ? AND pin_hash IS NULL').bind(await hashPass(pin, salt), salt, me.id).run();
    // параллельный запрос успел раньше: админку открывает только тот, чей пин записан
    if (!(set.meta && set.meta.changes)) return fail(409, 'Пин-код уже задан. Если забыл, сбрось его одноразовым паролем.');
    await adminLog(env, request, me, 'pin:set', true);
    return json({ ok: true, until: await openAdmin(env, request, me) });
  },
  async 'POST /admin/pin'({ env, request, me }) {
    if (!adminCandidate(me, env)) return fail(404, 'Нет такого адреса.');
    const row = await adminRow(env, me);
    if (!row) return fail(404, 'Нет такого адреса.');
    if (!row.pin_hash) return fail(409, 'Сначала задай пин-код.');
    const t = await adminTry(env, request, me);
    if (t.wait) return tooMany(t.wait);
    const { pin } = await readBody(request);
    const ok = typeof pin === 'string' && PIN_RE.test(pin) && sameHex(await hashPass(pin, row.pin_salt), row.pin_hash);
    await adminLog(env, request, me, 'unlock:pin', ok);
    if (!ok) return fail(403, 'Неверный пин-код.');
    await adminTryOk(env, t);
    return json({ ok: true, until: await openAdmin(env, request, me) });
  },
  async 'POST /admin/lock'({ env, request, me }) {
    if (!adminCandidate(me, env)) return fail(404, 'Нет такого адреса.');
    const th = await tokenHashOf(request);
    if (th) { await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(th).run(); adminSeen.delete(th); }
    await adminLog(env, request, me, 'lock', true);
    return json({ ok: true });
  },

  // объявление отдельно и часто: страницы спрашивают его раз в 15 секунд, поэтому новое появляется у всех почти сразу
  async 'GET /announce'({ env, request }) {
    if (burst('ann:' + netOf(clientIp(request)), 40, 60e3)) return tooMany(1); // страница просто пропустит этот раз, плашка не пропадёт
    return json({ announce: await currentAnnounce(env), event: await eventPub(env) });
  },
  // прочитал ли человек объявление (окно показывается один раз — и на других его устройствах тоже)
  async 'GET /announce/seen'({ env, request, me }) {
    const id = String(new URL(request.url).searchParams.get('id') || '').slice(0, 60);
    await ensureAnnSeen(env);
    const r = id ? await env.DB.prepare('SELECT 1 AS ok FROM ann_seen WHERE user_id = ? AND ann_id = ?').bind(me.id, id).first() : null;
    return json({ seen: !!r });
  },
  async 'POST /announce/seen'({ env, request, me }) {
    const { id } = await readBody(request);
    const a = String(id || '').slice(0, 60);
    if (!a) return fail(400, 'Нет объявления.');
    await ensureAnnSeen(env);
    if (burst('annseen:' + me.id, 20, 60e3)) return tooMany(1);
    await env.DB.prepare('INSERT OR IGNORE INTO ann_seen (user_id, ann_id, at) VALUES (?, ?, ?)').bind(me.id, a, Date.now()).run();
    // объявление одно на всех: хранить больше пары десятков отметок незачем, а выдуманными id таблицу не набить
    await env.DB.prepare('DELETE FROM ann_seen WHERE user_id = ?1 AND ann_id NOT IN (SELECT ann_id FROM ann_seen WHERE user_id = ?1 ORDER BY at DESC LIMIT 20)').bind(me.id).run();
    return json({ ok: true });
  },
  async 'GET /admin/stats'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const now = Date.now();
    const q = (sql, ...b) => env.DB.prepare(sql).bind(...b);
    // оценки считает сама база: разбирать тут все полки целиком значило бы упереться в лимит времени сервера
    const [users, fresh, day, online, guests, banned, comments, reacts, shares, shelves, photos] = await env.DB.batch([
      q('SELECT COUNT(*) AS n FROM users'),
      q('SELECT COUNT(*) AS n FROM users WHERE created_at > ?', now - 7 * 864e5),
      q('SELECT COUNT(*) AS n FROM users WHERE last_seen > ?', now - 864e5),
      q('SELECT COUNT(*) AS n FROM users WHERE last_seen > ?', now - ONLINE_MS),
      q('SELECT COUNT(*) AS n FROM presence WHERE at > ?', now - ONLINE_MS),
      q('SELECT COUNT(*) AS n FROM users WHERE banned = 1'),
      q('SELECT COUNT(*) AS n FROM comments'),
      q('SELECT COUNT(*) AS n FROM reactions'),
      q('SELECT COUNT(*) AS n FROM shares'),
      q(`SELECT COALESCE(SUM(${SHELF_COUNT}), 0) AS n FROM shelves`),
      q('SELECT COUNT(*) AS n FROM photos'),
    ]);
    const n = (r) => ((r.results || [])[0] || {}).n || 0;
    return json({ users: n(users), new7: n(fresh), active24: n(day), onlineUsers: n(online), onlineGuests: n(guests), banned: n(banned), ratings: n(shelves), comments: n(comments), reactions: n(reacts), shares: n(shares), photos: n(photos), dbBytes: (photos.meta && photos.meta.size_after) || 0 });
  },
  async 'GET /admin/users'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const sp = new URL(request.url).searchParams;
    const raw = String(sp.get('q') || '').trim().slice(0, 60);
    const offset = Math.max(0, Math.min(1e6, Math.floor(+sp.get('offset') || 0)));
    const like = '%' + raw.toLowerCase().replace(/^@+/, '').replace(/[\\%_]/g, '\\$&') + '%';
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.username, u.uname, u.email, u.created_at, u.last_seen, u.hide_online, u.banned, u.ban_reason, u.email_ok, (u.totp IS NOT NULL AND u.totp != '') AS tfa, a.user_id AS adm, (SELECT ${SHELF_COUNT} FROM shelves WHERE shelves.user_id = u.id) AS ratings,
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?4) AS sess
         FROM users u LEFT JOIN admins a ON a.user_id = u.id
        WHERE ?1 = '' OR u.uname LIKE ?2 ESCAPE '\\' OR u.nkey LIKE ?2 ESCAPE '\\' OR u.email LIKE ?2 ESCAPE '\\' OR u.id = ?1
        ORDER BY u.created_at DESC LIMIT 51 OFFSET ?3`
    ).bind(raw, like, offset, Date.now()).all();
    // online — «в сети» для админа: заходил за ONLINE_MS, независимо от дружбы и от настройки «скрыть, что в сети» (hiddenOnline — она включена)
    const nowMs = Date.now();
    return json({ more: results.length > 50, users: results.slice(0, 50).map((u) => ({ online: !!u.last_seen && u.last_seen > nowMs - ONLINE_MS, hiddenOnline: !!u.hide_online, id: u.id, username: u.username, handle: u.uname, email: u.email || '', createdAt: u.created_at, lastSeen: u.last_seen || null, banned: !!u.banned, banReason: u.ban_reason || '', ratings: u.ratings || 0, admin: !!u.adm || ADMIN_HANDLES.includes(String(u.uname).toLowerCase()), emailOk: !!u.email_ok, twoFactor: !!u.tfa, sessions: u.sess || 0 })) });
  },
  async 'POST /admin/ban/:id'({ env, request, me, arg }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { on, reason } = await readBody(request);
    const u = await env.DB.prepare('SELECT id, uname FROM users WHERE id = ?').bind(arg).first();
    if (!u) return fail(404, 'Нет такого аккаунта.');
    if (u.id === me.id || (await isAdminAccount(env, u))) return fail(400, 'Админа забанить нельзя.');
    const why = clip(String(reason || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), 200); // причину человек видит при входе: без разметки
    if (on) await env.DB.batch([
      env.DB.prepare('UPDATE users SET banned = 1, ban_reason = ? WHERE id = ?').bind(why || null, u.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    ]);
    else await env.DB.prepare('UPDATE users SET banned = NULL, ban_reason = NULL WHERE id = ?').bind(u.id).run();
    if (on) await pokePresence(env, { what: 'drop', ids: [u.id] });
    await adminLog(env, request, me, (on ? 'ban ' : 'unban ') + u.uname, true);
    return json({ ok: true });
  },
  async 'POST /admin/rename/:id'({ env, request, me, arg }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { handle, username, email } = await readBody(request);
    const u = await env.DB.prepare('SELECT id, username, uname, email FROM users WHERE id = ?').bind(arg).first();
    if (!u) return fail(404, 'Нет такого аккаунта.');
    const h = handle != null && handle !== '' ? cleanHandle(handle) : null;
    const name = username != null && username !== '' ? cleanName(username) : null;
    const mail = email != null && email !== '' ? cleanEmail(email) : null;
    const mailChange = mail != null && mail !== (u.email || '');
    // чужому админу почту не подменяют: через неё сбрасывают пароль
    if (mailChange && u.id !== me.id && (await isAdminAccount(env, u))) return fail(400, 'Почту админа менять нельзя.');
    const handleChange = h != null && h !== u.uname;
    const nameChange = name != null && name !== u.username;
    // сначала все проверки, потом все записи: при ошибке в одном поле остальные не меняются наполовину
    if (mailChange) {
      if (!NEW_MAIL_RE.test(mail) || mail.length > 120) return fail(400, 'Нужна почта, например name@mail.com.');
      const taken = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(mail).first();
      if (taken && taken.id !== u.id) return fail(409, 'На эту почту уже есть аккаунт.');
    }
    if (handleChange) {
      if (!HANDLE_RE.test(h)) return fail(400, HANDLE_HINT);
      const own = ADMIN_HANDLES.includes(String(u.uname).toLowerCase());
      if (ADMIN_HANDLES.includes(h) && !own) return fail(409, `Юзернейм @${h} уже занят.`);
      const taken = await env.DB.prepare('SELECT id FROM users WHERE uname = ?').bind(h).first();
      if (taken && taken.id !== u.id) return fail(409, `Юзернейм @${h} уже занят.`);
    }
    if (nameChange && !NAME_RE.test(name)) return fail(400, NAME_HINT);
    const writes = [];
    // ссылки на сброс пароля, ушедшие на прежнюю почту, больше не работают
    if (mailChange) writes.push(env.DB.prepare('UPDATE users SET email = ?, email_ok = 0 WHERE id = ?').bind(mail, u.id), env.DB.prepare("UPDATE mail_tokens SET used = 1 WHERE user_id = ? AND kind = 'reset' AND used = 0").bind(u.id));
    if (handleChange) writes.push(env.DB.prepare('UPDATE users SET uname = ? WHERE id = ?').bind(h, u.id));
    if (nameChange) writes.push(env.DB.prepare('UPDATE users SET username = ?, nkey = ? WHERE id = ?').bind(name, name.toLowerCase(), u.id));
    if (!writes.length) return json({ ok: true, handle: u.uname, username: u.username });
    await env.DB.batch(writes);
    if (mailChange) await adminLog(env, request, me, `email @${u.uname}`, true);
    if (handleChange || nameChange) await adminLog(env, request, me, `rename @${u.uname} → @${handleChange ? h : u.uname}${nameChange ? ' «' + name + '»' : ''}`, true);
    return json({ ok: true, handle: handleChange ? h : u.uname, username: nameChange ? name : u.username });
  },
  async 'POST /admin/delete/:id'({ env, request, me, arg }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { confirm } = await readBody(request);
    const u = await env.DB.prepare('SELECT id, uname, username FROM users WHERE id = ?').bind(arg).first();
    if (!u) return fail(404, 'Нет такого аккаунта.');
    if (u.id === me.id || (await isAdminAccount(env, u))) return fail(400, 'Админа удалить нельзя.');
    if (cleanHandle(confirm) !== u.uname) return fail(400, `Чтобы удалить, впиши его юзернейм @${u.uname}.`);
    await dropUser(env, u.id);
    await pokePresence(env, { what: 'drop', ids: [u.id] });
    await adminLog(env, request, me, `delete account @${u.uname} «${u.username}»`, true);
    return json({ ok: true });
  },
  // выкинуть со всех устройств (например, если пароль утёк): все сессии аккаунта удаляются
  async 'POST /admin/kick/:id'({ env, request, me, arg }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const u = await env.DB.prepare('SELECT id, uname FROM users WHERE id = ?').bind(arg).first();
    if (!u) return fail(404, 'Нет такого аккаунта.');
    if (u.id === me.id || (await isAdminAccount(env, u))) return fail(400, 'Админа выкинуть нельзя.');
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
    await dropQr(env, u.id);
    await pokePresence(env, { what: 'drop', ids: [u.id] });
    await adminLog(env, request, me, 'kick ' + u.uname, true);
    return json({ ok: true });
  },
  async 'GET /admin/comments'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { results } = await env.DB.prepare(
      `SELECT c.id, c.owner_id, c.target, c.from_id, c.text, c.at, f.username AS fname, f.uname AS fhandle, o.username AS oname, o.uname AS ohandle
         FROM comments c LEFT JOIN users f ON f.id = c.from_id LEFT JOIN users o ON o.id = c.owner_id ORDER BY c.at DESC LIMIT 100`
    ).all();
    return json({ items: results.map((x) => ({ id: x.id, text: x.text, at: x.at, where: x.target === 'wall' ? 'wall' : x.target.startsWith('t.') ? 'tier' : 'rating', from: { id: x.from_id, username: x.fname || '?', handle: x.fhandle || '' }, owner: { id: x.owner_id, username: x.oname || '?', handle: x.ohandle || '' } })) });
  },
  async 'DELETE /admin/comment/:id'({ env, request, me, arg }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const c = await env.DB.prepare('SELECT text FROM comments WHERE id = ?').bind(arg).first();
    await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(arg).run();
    await adminLog(env, request, me, 'delete comment ' + (c ? String(c.text).slice(0, 50) : arg), !!c);
    return json({ ok: true });
  },
  // объявление: плашка вверху у всех на сайте (приходит вместе с /ping); пустой текст — убрать
  async 'GET /admin/announce'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'announce'").first();
    let v = null; try { v = r ? JSON.parse(r.v) : null; } catch (e) {}
    return json({ announce: v });
  },
  async 'PUT /admin/announce'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { text, title, kind, hours, n, unit } = await readBody(request);
    const t = clip(String(text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), 600);
    if (!t) await env.DB.prepare("DELETE FROM meta WHERE k = 'announce'").run();
    else {
      // срок: число и единица (минуты, часы, дни, недели); старый вид — часы
      const span = unit ? spanMs(n, unit) : Math.max(0, Math.min(24 * 30, +hours || 0)) * 3600e3;
      const v = { id: randHex(6), title: clip(String(title || '').replace(/\s+/g, ' ').trim(), 80), text: t, kind: ['info', 'warn', 'party'].includes(kind) ? kind : 'info', at: Date.now(), until: span ? Date.now() + span : 0, by: me.handle };
      await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('announce', ?)").bind(JSON.stringify(v)).run();
    }
    await pokePresence(env, { what: 'announce' });
    announceCache.at = 0;
    await adminLog(env, request, me, t ? 'announce: ' + t.slice(0, 60) : 'announce off', true);
    return json({ ok: true });
  },
  async 'GET /admin/log'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const { results } = await env.DB.prepare('SELECT l.at, l.ip, l.action, l.ok, u.uname FROM admin_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.at DESC LIMIT 60').all();
    return json({ items: results.map((x) => ({ at: x.at, handle: x.uname || '', action: x.action, ok: !!x.ok, ip: x.ip ? String(x.ip).replace(/(\d+\.\d+)\.\d+\.\d+$/, '$1.*.*').replace(/^([0-9a-f]+:[0-9a-f]+):.*$/i, '$1:…') : '' })) });
  },

  // резервные копии базы: готовые и идущая (саму копию делает BackupDO, здесь только посредник)
  async 'GET /admin/backup'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const r = await backupCall(env, '/status');
    if (!r) return json({ on: false });
    if (r.down || !r.ok) return fail(503, BACKUP_DOWN);
    return json({ on: true, ...(await r.json()) });
  },
  async 'POST /admin/backup'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const r = await backupCall(env, '/start', { method: 'POST', headers: { 'x-backup-by': '@' + me.handle } });
    if (!r) return fail(503, BACKUP_OFF);
    if (r.down || !r.ok) return fail(503, BACKUP_DOWN);
    const d = await r.json();
    await adminLog(env, request, me, d.running ? 'backup: already running' : 'backup ' + d.id, true);
    return json(d);
  },
  // скачать копию одним файлом JSON Lines: без id — последнюю. Байты идут из R2 насквозь, сервер их не разбирает
  async 'GET /admin/export'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const id = new URL(request.url).searchParams.get('id') || '';
    if (id && !BACKUP_ID_RE.test(id)) return fail(404, 'Такой копии нет.');
    const r = await backupCall(env, '/export' + (id ? '?id=' + id : ''));
    if (!r) return fail(503, BACKUP_OFF);
    if (r.status === 404) return fail(404, id ? 'Такой копии нет.' : 'Копий пока нет: первая появится ночью или по кнопке «Сделать копию сейчас».');
    if (r.down || !r.ok) return fail(503, BACKUP_DOWN);
    await adminLog(env, request, me, 'export ' + (r.headers.get('x-backup-id') || id), true);
    const headers = { 'content-type': 'application/x-ndjson; charset=utf-8', 'content-disposition': r.headers.get('content-disposition') || 'attachment; filename="casualhub-backup.ndjson"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (r.headers.get('content-length')) headers['content-length'] = r.headers.get('content-length');
    return new Response(r.body, { headers });
  },

  // почта: подключена ли, с какого адреса, чем кончилась последняя отправка (ключ не показывается)
  async 'GET /admin/mail'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const row = await env.DB.prepare("SELECT v FROM meta WHERE k = 'mail_last'").first();
    let last = null;
    try { last = row ? JSON.parse(row.v) : null; } catch (e) {}
    return json({ on: mailOn(env), hasKey: !!env.MAIL_KEY, keyLooksRight: /^re_/.test(String(env.MAIL_KEY || '').trim()), from: String(env.MAIL_FROM || ''), to: maskMail(me.email), last });
  },
  async 'POST /admin/mail-test'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    if (burst('mailtest:' + me.id, 5, 60e3)) return tooMany(1);
    if (!mailOn(env)) return fail(400, 'Почта не подключена: нет MAIL_KEY или MAIL_FROM.');
    if (!me.email) return fail(400, 'У твоего аккаунта нет почты.');
    try {
      await sendMail(env, me.email, 'Тестовое письмо Казуал Хаба', ['Это проверка почты из админки. Если ты это читаешь, письма с сайта доходят.'], 'Открыть сайт', new URL(request.url).origin + '/', 'test');
    } catch (e) {
      const row = await env.DB.prepare("SELECT v FROM meta WHERE k = 'mail_last'").first();
      return json({ ok: false, last: row ? JSON.parse(row.v) : null });
    }
    await adminLog(env, request, me, 'mail:test', true);
    return json({ ok: true, to: maskMail(me.email) });
  },

  async 'GET /admin/changes'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    const row = await env.DB.prepare("SELECT v FROM meta WHERE k = 'admin_notes_key'").first();
    const items = row ? await openNotes(row.v) : null;
    return json(items ? { items } : { needKey: true });
  },
  async 'POST /admin/changes-key'({ env, request, me }) {
    if (!(await adminActive(env, request, me))) return fail(404, 'Нет такого адреса.');
    if (burst('admkey:' + me.id, 10, 60e3)) return tooMany(1);
    const { key } = await readBody(request);
    const k = String(key || '').trim().slice(0, 100);
    if (!(await openNotes(k))) return fail(400, 'Ключ не подходит.');
    await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('admin_notes_key', ?)").bind(k).run();
    await adminLog(env, request, me, 'changes:key', true);
    return json({ ok: true });
  },

  // смена ника и/или пароля из профиля на сайте
  async 'PUT /account'({ env, request, me }) {
    const { username, handle, password, email, current, code, hideOnline, bio } = await readBody(request);
    const out = { ...me };
    const mail = email != null && email !== '' ? cleanEmail(email) : null;
    const mailChange = mail != null && mail !== (me.email || '');
    const h = handle != null ? cleanHandle(handle) : null;
    const handleChange = h != null && h !== me.handle;
    const name = username != null ? cleanName(username) : null;
    const nameChange = name != null && name !== me.username;
    const pass = password ? String(password) : '';
    // сначала все проверки, потом все записи: при ошибке в одном поле остальные не меняются наполовину
    if (mailChange && (!NEW_MAIL_RE.test(mail) || mail.length > 120)) return fail(400, 'Нужна почта, например name@mail.com.');
    if (handleChange && !HANDLE_RE.test(h)) return fail(400, HANDLE_HINT);
    if (handleChange && reservedHandle(env, h, me) && !(await env.DB.prepare('SELECT 1 FROM admins WHERE user_id = ? AND handle = ?').bind(me.id, h).first())) return fail(409, `Юзернейм @${h} уже занят.`);
    if (nameChange && !NAME_RE.test(name)) return fail(400, NAME_HINT);
    if (pass && weakPass(pass)) return fail(400, WEAK_PASS);
    if (pass || mailChange) {
      const wait = await bump(env, 'acc:' + me.id, 'loginAcc');
      if (wait) return tooMany(wait);
      const cur = String(current || '');
      const row = await env.DB.prepare('SELECT pass_hash, salt FROM users WHERE id = ?').bind(me.id).first();
      if (!row || cur.length > 200 || !sameHex(await hashPass(cur, row.salt), row.pass_hash)) {
        return fail(403, current ? 'Текущий пароль не подходит.' : 'Чтобы сменить почту или пароль, впиши текущий пароль.');
      }
      await env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind('acc:' + me.id).run();
    }
    if (mailChange) {
      const taken = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(mail).first();
      if (taken && taken.id !== me.id) return fail(409, 'На эту почту уже есть аккаунт.');
    }
    if (handleChange) {
      const taken = await env.DB.prepare('SELECT id FROM users WHERE uname = ?').bind(h).first();
      if (taken && taken.id !== me.id) return fail(409, `Юзернейм @${h} уже занят.`);
    }
    // с двухфакторной защитой почту и пароль не сменить одним паролем и чужим сеансом; код — после остальных проверок,
    // чтобы отказ по занятому имени его не тратил
    if ((pass || mailChange) && totpOf(me) && !(code && (await secondFactorLimited(env, me, code)))) {
      return json({ error: code ? BAD_CODE : 'Нужен код из приложения-аутентификатора.', need2fa: true }, 403);
    }
    if (hideOnline != null) {
      await env.DB.prepare('UPDATE users SET hide_online = ? WHERE id = ?').bind(hideOnline ? 1 : 0, me.id).run();
      out.hide_online = hideOnline ? 1 : 0;
    }
    if (mailChange) {
      // ссылки на сброс пароля, ушедшие на прежнюю почту, больше не работают: она уже не его
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET email = ?, email_ok = 0 WHERE id = ?').bind(mail, me.id),
        env.DB.prepare("UPDATE mail_tokens SET used = 1 WHERE user_id = ? AND kind = 'reset' AND used = 0").bind(me.id),
      ]);
      out.email = mail;
      out.email_ok = 0;
      // прежний адрес узнаёт о смене: если это был не хозяин, он успеет спохватиться
      if (me.email && me.email_ok && mailOn(env)) {
        const l = langOf(request), url = new URL(request.url).origin + '/';
        try {
          await sendMail(env, me.email, byLang(l, 'Почта в Казуал Хабе изменена', 'Пошту в Казуал Хабі змінено', 'Your Casual Hub email was changed'),
            byLang(l, [`У аккаунта @${me.handle} теперь другая почта.`, 'Если это был не ты, напиши администрации сайта.'],
              [`В акаунта @${me.handle} тепер інша пошта.`, 'Якщо це був не ти, напиши адміністрації сайту.'],
              [`The email of @${me.handle} has been changed.`, 'If it wasn’t you, contact the site administrators.']),
            byLang(l, 'Открыть сайт', 'Відкрити сайт', 'Open the site'), url, 'mail-changed');
        } catch (e) { console.error('mail changed', e && e.message); }
      }
    }
    if (handleChange) {
      await env.DB.prepare('UPDATE users SET uname = ? WHERE id = ?').bind(h, me.id).run();
      out.handle = h;
    }
    // ник может совпадать с чужим: друзья различают людей по @юзернейму
    if (nameChange) {
      await env.DB.prepare('UPDATE users SET username = ?, nkey = ? WHERE id = ?').bind(name, name.toLowerCase(), me.id).run();
      out.username = name;
    }
    if (bio != null) {
      // описание профиля: без невидимых и «переворачивающих» символов, переносы — не больше двух подряд
      const text = String(bio).replace(SPOOF_RE, '').replace(/\r\n?/g, '\n').replace(/[ \t\f\v]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, BIO_MAX);
      await env.DB.prepare('UPDATE users SET bio = ? WHERE id = ?').bind(text, me.id).run();
      out.bio = text;
    }
    if (pass) {
      const salt = randHex(16);
      // вместе с паролем выключается вход по коду без пароля (NO_FREE_SQL): включить снова — в Настройках
      await env.DB.prepare(`UPDATE users SET pass_hash = ?, salt = ?, ${NO_FREE_SQL} WHERE id = ?`).bind(await hashPass(pass, salt), salt, me.id).run();
      out.totp = withoutFree(me.totp);
      // все остальные устройства выходят из аккаунта: если пароль утёк, старые сессии больше не работают
      const m = (request.headers.get('authorization') || '').match(/^Bearer ([0-9a-f]{64})$/);
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(me.id, m ? await sha256(m[1]) : '').run();
      await env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?').bind(me.id).run();
      await dropQr(env, me.id);
      await tgDrop(env, me.id);
    }
    if (pass) await pokePresence(env, { what: 'drop', ids: [me.id] });
    else if (hideOnline != null) await pokePresence(env, { what: 'users', ids: [me.id] });
    return json({ user: ownUser(out) });
  },

  // ---------- Настройки → Безопасность: сеансы и удаление аккаунта ----------
  async 'GET /sessions'({ env, request, me }) {
    const cur = await tokenHash(request);
    const { results } = await env.DB.prepare('SELECT token_hash, created_at, seen_at, ua, country FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(seen_at, created_at, 0) DESC LIMIT 50').bind(me.id, Date.now()).all();
    return json({ sessions: results.map((s) => ({ id: s.token_hash.slice(0, 16), current: s.token_hash === cur, created: s.created_at || null, seen: s.seen_at || null, ua: s.ua || '', country: s.country || '' })) });
  },
  async 'DELETE /sessions/:id'({ env, request, me, arg }) {
    const cur = await tokenHash(request);
    if (cur.startsWith(arg)) return fail(400, 'Это устройство: чтобы выйти здесь, нажми «Выйти из аккаунта».');
    const r = await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND substr(token_hash, 1, 16) = ?').bind(me.id, arg).run();
    await pokePresence(env, { what: 'drop', ids: [me.id] });
    return json({ ok: true, n: r.meta.changes || 0 });
  },
  async 'POST /sessions/others'({ env, request, me }) {
    const cur = await tokenHash(request);
    const r = await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(me.id, cur).run();
    await dropQr(env, me.id);
    await pokePresence(env, { what: 'drop', ids: [me.id] });
    return json({ ok: true, n: r.meta.changes || 0 });
  },
  // ---------- двухфакторная защита ----------
  // начало подключения: новый секрет ждёт подтверждения кодом из приложения
  async 'POST /2fa/start'({ env, me }) {
    if (totpOf(me)) return fail(400, 'Двухфакторная защита уже включена.');
    const secret = b32enc(crypto.getRandomValues(new Uint8Array(20)));
    await env.DB.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').bind(JSON.stringify({ s: secret, at: Date.now() }), me.id).run();
    return json({ secret, uri: `otpauth://totp/CasualHub:${encodeURIComponent('@' + me.handle)}?secret=${secret}&issuer=CasualHub&digits=6&period=30` });
  },
  async 'POST /2fa/enable'({ env, request, me }) {
    const { code, password } = await readBody(request);
    // вкладка Настроек со старой страницей поля для пароля не знает: пусть обновится, счётчик попыток не тратим
    if (password === undefined) return fail(409, 'Страница устарела: обнови её и впиши текущий пароль.');
    const wait = await bump(env, 'acc:' + me.id, 'loginAcc');
    if (wait) return tooMany(wait);
    // включить — только с текущим паролем: иначе укравший сеанс подключил бы своё приложение, и хозяин без кода из
    // чужого приложения больше не вошёл бы (смена пароля и сброс по почте защиту не снимают)
    if (!(await passOk(env, me.id, password))) return fail(403, password ? 'Текущий пароль не подходит.' : 'Чтобы включить защиту, впиши текущий пароль.');
    let p = null;
    try { p = JSON.parse(me.totp_pending || 'null'); } catch (e) {}
    if (!p || !p.s || Date.now() - p.at > 30 * 60e3) return fail(400, 'Подключение устарело: начни заново.');
    const st = await totpStep(p.s, code, 0);
    if (!st) return fail(400, 'Код не подходит. Проверь, что время на телефоне точное, и введи свежий код.');
    const codes = newCodes();
    const t = { s: p.s, last: st, codes: await Promise.all(codes.map((c) => sha256(codeKey(c)))), at: Date.now() };
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET totp = ?, totp_pending = NULL WHERE id = ?').bind(JSON.stringify(t), me.id),
      env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind('acc:' + me.id),
    ]);
    return json({ codes, user: ownUser({ ...me, totp: JSON.stringify(t) }) });
  },
  async 'POST /2fa/disable'({ env, request, me }) {
    const { password, code } = await readBody(request);
    if (!totpOf(me)) return json({ user: ownUser(me) });
    const wait = await bump(env, 'acc:' + me.id, 'loginAcc');
    if (wait) return tooMany(wait);
    const row = await env.DB.prepare('SELECT pass_hash, salt FROM users WHERE id = ?').bind(me.id).first();
    const pass = String(password || '');
    if (!row || pass.length > 200 || !sameHex(await hashPass(pass, row.salt), row.pass_hash)) return fail(403, 'Текущий пароль не подходит.');
    if (!(await secondFactorLimited(env, me, code))) return fail(403, BAD_CODE);
    await env.DB.prepare('UPDATE users SET totp = NULL, totp_pending = NULL WHERE id = ?').bind(me.id).run();
    return json({ user: ownUser({ ...me, totp: null }) });
  },
  // новые запасные коды взамен старых (старые перестают работать)
  async 'POST /2fa/codes'({ env, request, me }) {
    const { code } = await readBody(request);
    if (!totpOf(me)) return fail(400, 'Сначала включи двухфакторную защиту.');
    const wait = await bump(env, 'acc:' + me.id, 'loginAcc');
    if (wait) return tooMany(wait);
    if (!(await secondFactorLimited(env, me, code))) return fail(403, BAD_CODE);
    const codes = newCodes(), hashed = await Promise.all(codes.map((c) => sha256(codeKey(c))));
    // только поле codes: остальное (last, «вход по коду») мог поменять вход на другом устройстве
    await env.DB.prepare("UPDATE users SET totp = json_set(totp, '$.codes', json(?)) WHERE id = ? AND totp IS NOT NULL").bind(JSON.stringify(hashed), me.id).run();
    const t = totpOf(await env.DB.prepare('SELECT totp FROM users WHERE id = ?').bind(me.id).first());
    return json({ codes, user: ownUser({ ...me, totp: t ? JSON.stringify(t) : null }) });
  },

  // ---------- письма: сброс пароля и подтверждение почты ----------
  async 'GET /auth/options'({ env }) {
    return json({ mail: mailOn(env) });
  },
  async 'POST /password/forgot'({ env, request, waitUntil }) {
    if (!mailOn(env)) return fail(503, 'Восстановление по почте пока не подключено.');
    if (burst('forgotip:' + netOf(clientIp(request)), 10, 60e3) || burst('forgot:all', 60, 60e3)) return tooMany(1);
    const wait = await bump(env, 'forgot:' + netOf(clientIp(request)), 'forgot');
    if (wait) return tooMany(wait);
    const mail = cleanEmail((await readBody(request)).email);
    if (!NEW_MAIL_RE.test(mail) || mail.length > 120) return fail(400, 'Нужна почта, например name@mail.com.');
    const u = await env.DB.prepare('SELECT id, uname, banned FROM users WHERE email = ?').bind(mail).first();
    // ответ одинаковый, есть такая почта или нет: по форме не узнать, кто зарегистрирован
    // письмо уходит после ответа (waitUntil): по времени ответа тоже не узнать, есть ли аккаунт
    const letter = async () => {
      if (!u || u.banned || (await bump(env, 'forgot-acc:' + u.id, 'forgotAcc'))) return;
      const url = `${new URL(request.url).origin}/opinion/#reset=${await mailToken(env, u.id, 'reset', mail, 60)}`;
      const l = langOf(request);
      try {
        await sendMail(env, mail, byLang(l, 'Сброс пароля в Казуал Хабе', 'Скидання пароля в Казуал Хабі', 'Reset your Casual Hub password'),
          byLang(l, [`Кто-то попросил сбросить пароль аккаунта @${u.uname}.`, 'Ссылка работает час и один раз. Если это был не ты, просто не обращай внимания: пароль останется прежним.'],
            [`Хтось попросив скинути пароль акаунта @${u.uname}.`, 'Посилання працює годину й один раз. Якщо це був не ти, просто не зважай: пароль залишиться попереднім.'],
            [`Someone asked to reset the password for @${u.uname}.`, 'The link works for one hour and only once. If it wasn’t you, just ignore this email: your password stays the same.']),
          byLang(l, 'Задать новый пароль', 'Задати новий пароль', 'Set a new password'), url, 'reset');
      } catch (e) {}
    };
    if (waitUntil) waitUntil(letter().catch((e) => console.error('forgot mail', e && e.message))); else await letter();
    return json({ ok: true });
  },
  async 'POST /password/reset'({ env, request }) {
    const { token, password } = await readBody(request);
    if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return fail(400, 'Ссылка неполная: открой её из письма целиком.');
    const wait = await bump(env, 'reset:' + netOf(clientIp(request)), 'loginIp');
    if (wait) return tooMany(wait);
    const row = await env.DB.prepare("SELECT user_id, email, expires_at, used FROM mail_tokens WHERE hash = ? AND kind = 'reset'").bind(await sha256(token)).first();
    const STALE = 'Ссылка устарела или уже использована. Запроси новое письмо.';
    if (!row || row.used || row.expires_at < Date.now()) return fail(400, STALE);
    // письмо ушло на почту, которой в аккаунте уже нет: по нему пароль не сбросить (как и подтверждение почты в
    // /email/verify) — иначе пароль поменял бы тот, у кого осталась старая почта, а новая стала бы «подтверждённой»
    const u = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(row.user_id).first();
    if (!u || !row.email || u.email !== row.email) return fail(400, STALE);
    const pass = String(password || '');
    if (weakPass(pass)) return fail(400, WEAK_PASS);
    const salt = randHex(16), uid = row.user_id;
    // письмо пришло на эту почту — значит, она твоя; все входы на других устройствах закрываются, вход по коду без
    // пароля выключается (NO_FREE_SQL), счёт неверных паролей — в ноль со всех сетей. Но только если пароль правда
    // сменился: почту могли сменить между проверкой выше и этой пачкой, тогда UPDATE не пройдёт, и входы трогать нельзя.
    // Признак — новая соль в строке: она случайная и оказывается там, только если UPDATE прошёл
    const done = 'EXISTS (SELECT 1 FROM users WHERE id = ?1 AND salt = ?2)';
    const [w] = await env.DB.batch([
      env.DB.prepare(`UPDATE users SET pass_hash = ?, salt = ?, email_ok = 1, ${NO_FREE_SQL} WHERE id = ? AND email = ?`).bind(await hashPass(pass, salt), salt, uid, row.email),
      env.DB.prepare("UPDATE mail_tokens SET used = 1 WHERE user_id = ? AND kind = 'reset'").bind(uid),
      env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND ${done}`).bind(uid, salt),
      env.DB.prepare(`DELETE FROM admin_sessions WHERE user_id = ?1 AND ${done}`).bind(uid, salt),
      env.DB.prepare(`DELETE FROM attempts WHERE (key = ?3 OR (key >= ?3 || ':' AND key < ?3 || ';')) AND ${done}`).bind(uid, salt, 'login-acc:' + uid),
    ]);
    if (!(w.meta && w.meta.changes)) return fail(400, STALE); // почту сменили в ту же секунду: пароль прежний, входы не тронуты
    await dropQr(env, uid);
    await tgDrop(env, uid);
    await pokePresence(env, { what: 'drop', ids: [uid] });
    return json({ ok: true });
  },
  async 'POST /email/verify-send'({ env, request, me }) {
    if (!mailOn(env)) return fail(503, 'Письма пока не подключены.');
    if (!me.email) return fail(400, 'Сначала укажи почту.');
    if (me.email_ok) return json({ ok: true, already: true });
    const wait = await bump(env, 'verify-acc:' + me.id, 'verifyMail');
    if (wait) return tooMany(wait);
    const url = `${new URL(request.url).origin}/opinion/#verify=${await mailToken(env, me.id, 'verify', me.email, 24 * 60)}`;
    const l = langOf(request);
    try {
      await sendMail(env, me.email, byLang(l, 'Подтверди почту в Казуал Хабе', 'Підтверди пошту в Казуал Хабі', 'Confirm your email for Casual Hub'),
        byLang(l, [`Эту почту указали в аккаунте @${me.handle}.`, 'Подтверди её, чтобы при случае можно было сбросить пароль по почте. Ссылка работает сутки.'],
          [`Цю пошту вказали в акаунті @${me.handle}.`, 'Підтверди її, щоб за потреби можна було скинути пароль через пошту. Посилання працює добу.'],
          [`This email was added to @${me.handle}.`, 'Confirm it so you can reset your password by email if you ever forget it. The link works for 24 hours.']),
        byLang(l, 'Подтвердить почту', 'Підтвердити пошту', 'Confirm email'), url, 'verify');
    } catch (e) { return fail(502, 'Письмо не ушло, попробуй через пару минут.' + (e.resend ? ' Resend: ' + e.resend : '')); }
    return json({ ok: true });
  },
  async 'POST /email/verify'({ env, request }) {
    const { token } = await readBody(request);
    if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return fail(400, 'Ссылка неполная: открой её из письма целиком.');
    const wait = await bump(env, 'reset:' + netOf(clientIp(request)), 'loginIp');
    if (wait) return tooMany(wait);
    const row = await env.DB.prepare("SELECT user_id, email, expires_at, used FROM mail_tokens WHERE hash = ? AND kind = 'verify'").bind(await sha256(token)).first();
    if (!row || row.used || row.expires_at < Date.now()) return fail(400, 'Ссылка устарела или уже использована. Отправь письмо заново из настроек.');
    const u = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(row.user_id).first();
    if (!u || u.email !== row.email) return fail(400, 'Почта в аккаунте уже другая: отправь письмо заново из настроек.');
    const [marked] = await env.DB.batch([
      env.DB.prepare('UPDATE users SET email_ok = 1 WHERE id = ? AND email = ?').bind(row.user_id, row.email),
      env.DB.prepare("UPDATE mail_tokens SET used = 1 WHERE user_id = ? AND kind = 'verify'").bind(row.user_id),
    ]);
    if (!marked.meta.changes) return fail(400, 'Почта в аккаунте уже другая: отправь письмо заново из настроек.');
    return json({ ok: true, email: row.email });
  },

  // удалить свой аккаунт: текущий пароль и юзернейм, всё на сервере стирается сразу и навсегда
  async 'POST /account/delete'({ env, request, me }) {
    const body = await readBody(request);
    const { password, confirm } = body;
    const u = await env.DB.prepare('SELECT id, uname, pass_hash, salt FROM users WHERE id = ?').bind(me.id).first();
    if (!u) return fail(404, 'Нет такого аккаунта.');
    const { code } = body;
    if (await isAdminAccount(env, u)) return fail(400, 'Аккаунт администратора так удалить нельзя.');
    const wait = await bump(env, 'acc:' + me.id, 'loginAcc');
    if (wait) return tooMany(wait);
    const pass = String(password || '');
    if (pass.length > 200 || !sameHex(await hashPass(pass, u.salt), u.pass_hash)) return fail(403, 'Текущий пароль не подходит.');
    if (cleanHandle(confirm) !== u.uname) return fail(400, `Чтобы удалить, впиши свой юзернейм @${u.uname}.`);
    if (totpOf(me) && !(code && (await secondFactorLimited(env, me, code)))) {
      return json({ error: code ? BAD_CODE : 'Нужен код из приложения-аутентификатора.', need2fa: true }, 403);
    }
    await dropUser(env, u.id);
    await pokePresence(env, { what: 'drop', ids: [me.id] });
    return json({ ok: true });
  },

  // присутствие вживую: WebSocket к комнате PresenceDO. Токен — в подпротоколе ['casualhub', 'bearer.<токен>'],
  // гость — ['casualhub', 'guest.<id>'] (id из localStorage, как в POST /ping). Кто это, решает этот маршрут
  async 'GET /presence/ws'({ env, request }) {
    if (!presenceOn(env)) return fail(404, 'Нет такого адреса.');
    if ((request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Нужен WebSocket.');
    if (burst('presws:' + netOf(clientIp(request)), 120, 60e3)) return tooMany(1);
    const protos = (request.headers.get('sec-websocket-protocol') || '').split(',').map((x) => x.trim());
    const bearer = protos.find((x) => /^bearer\.[0-9a-f]{64}$/.test(x));
    const guest = (protos.find((x) => /^guest\.[a-z0-9]{12,40}$/.test(x)) || '').slice(6);
    let me = null;
    if (bearer) {
      try { me = await currentUser(env, request, bearer.slice(7)); } catch (e) {}
      if (me && me.banned) me = null;
    }
    const headers = new Headers({ upgrade: 'websocket', 'x-rt-uid': me ? me.id : '', 'x-rt-hide': me && me.hide_online ? '1' : '', 'x-rt-guest': me ? '' : guest, 'x-rt-bearer': bearer ? '1' : '', 'x-rt-ip': clientIp(request), 'x-rt-proto': protos.includes('casualhub') ? 'casualhub' : '' });
    for (const k of ['sec-websocket-key', 'sec-websocket-version', 'sec-websocket-extensions']) { const v = request.headers.get(k); if (v) headers.set(k, v); }
    return presenceRoom(env).fetch('https://rt/ws', { headers });
  },
  async 'POST /ping'({ env, request }) {
    const ip = netOf(clientIp(request));
    if (burst('ping:' + ip, 150, 60e3)) return json({ online: onlineCache.n, friends: [] });
    const now = Date.now();
    const me = await currentUser(env, request);
    if (me) {
      await touchUsers(env, [me.id], now);
      // язык писем об обновлениях — тот, на котором человек смотрит сайт (пишется, только когда поменялся)
      await rememberLang(env, me.id, langOf(request));
    }
    else {
      const { guest } = await readBody(request);
      if (typeof guest === 'string' && GUEST_RE.test(guest) && !burst('pingw:' + ip, 60, 60e3) && !burst('pingw:all', 400, 60e3)) await touchGuests(env, [guest], now);
    }
    // дальше всё друг от друга не зависит — идёт параллельно
    const [, , mine, announce, event] = await Promise.all([
      // уровни: опыт за прошлое при первом заходе после запуска, потом «зашёл сегодня» (раз в день по его часовому поясу)
      me ? pingLevels(env, request, me.id, now) : null,
      // число на сайте считается не чаще раза в 20 секунд на сервер
      onlineCache.at < now - 20e3 ? refreshOnline(env, now) : null,
      // друзья в сети и заявки в друзья, которые ждут ответа (красная цифра на кнопке «Друзья»)
      me ? friendsAndIncoming(env, me.id, now) : { friends: [], incoming: 0 },
      currentAnnounce(env),
      eventPub(env),
    ]);
    const { friends, incoming } = mine;
    const sentToken = /^Bearer /.test(request.headers.get('authorization') || '');
    // rt — страница может подключить комнату присутствия (WebSocket) и больше не спрашивать раз в минуту
    return json({ online: Math.max(onlineCache.n, me ? 1 : 0), friends, incoming, window: ONLINE_MS, announce, event, rt: presenceOn(env), ...(sentToken ? { authed: !!me } : {}) });
  },

  async 'GET /friends'({ env, me }) {
    const { results } = await env.DB.prepare(
      `SELECT f.status, f.requested_by, u.id, u.username, u.uname, u.last_seen, u.hide_online, s.updated_at
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
         LEFT JOIN shelves s ON s.user_id = u.id
        WHERE f.a = ?1 OR f.b = ?1
        ORDER BY u.uname`
    ).bind(me.id).all();
    // когда менялись оценки и когда заходил — только друзьям: по заявке (своей или чужой) не следить за чужими правками
    const pick = (r) => ({ ...pubUser(r), updatedAt: r.status === 'accepted' ? r.updated_at || null : null, lastSeen: r.status === 'accepted' && !r.hide_online ? r.last_seen || null : null });
    const letters = await dmUnread(env, me.id); // непрочитанные сообщения — цифра на «Написать»
    return json({
      friends: results.filter((r) => r.status === 'accepted').map((r) => ({ ...pick(r), dm: letters[r.id] || 0 })),
      incoming: results.filter((r) => r.status === 'pending' && r.requested_by !== me.id).map(pick),
      outgoing: results.filter((r) => r.status === 'pending' && r.requested_by === me.id).map(pick),
    });
  },

  // поиск людей для заявки: по началу @юзернейма или по части ника, без себя; видно, кто уже в друзьях
  async 'GET /users/search'({ env, request, me }) {
    if (burst('usearch:' + me.id, 60, 60e3)) return tooMany(1);
    const q = cleanHandle(new URL(request.url).searchParams.get('q')).slice(0, 24);
    if (q.length < 2) return json({ users: [] });
    const like = q.replace(/[\\%_]/g, '\\$&');
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.username, u.uname, f.status, f.requested_by FROM users u
         LEFT JOIN friendships f ON (f.a = ?3 AND f.b = u.id) OR (f.b = ?3 AND f.a = u.id)
        WHERE u.id <> ?3 AND (u.uname LIKE ?1 ESCAPE '\\' OR u.nkey LIKE ?2 ESCAPE '\\')
        ORDER BY CASE WHEN u.uname = ?4 THEN 0 WHEN u.uname LIKE ?1 ESCAPE '\\' THEN 1 ELSE 2 END, u.uname
        LIMIT 8`
    ).bind(like + '%', '%' + like + '%', me.id, q).all();
    return json({ users: (results || []).map((r) => ({ ...pubUser(r), rel: r.status === 'accepted' ? 'friend' : r.status ? (r.requested_by === me.id ? 'sent' : 'incoming') : '' })) });
  },
  // профиль по имени: /u/<@юзернейм или ник>. Сначала точный @юзернейм, потом ник; одинаковых ников — список на выбор
  async 'GET /users/resolve'({ env, request, me }) {
    if (burst('resolve:' + (me ? me.id : netOf(clientIp(request))), 60, 60e3)) return tooMany(1);
    const raw = String(new URL(request.url).searchParams.get('q') || '').trim().slice(0, 40);
    if (!raw) return fail(400, 'Нужен @юзернейм или ник.');
    const h = cleanHandle(raw);
    const byHandle = HANDLE_RE.test(h) ? await env.DB.prepare('SELECT id, username, uname FROM users WHERE uname = ?').bind(h).first() : null;
    if (byHandle) return json({ user: pubUser(byHandle) });
    const { results } = await env.DB.prepare('SELECT id, username, uname FROM users WHERE nkey = ? ORDER BY created_at LIMIT 8').bind(cleanName(raw).toLowerCase()).all();
    if (results.length === 1) return json({ user: pubUser(results[0]) });
    if (results.length > 1) return json({ users: results.map(pubUser) });
    return fail(404, `Нет никого с юзернеймом или ником «${clip(raw, 40)}».`);
  },
  // друзья другого человека: видны его друзьям, если он не скрыл блок «Друзья» в профиле
  async 'GET /friends/of/:id'({ env, request, me, arg }) {
    if (!(await canView(env, request, me, arg))) return fail(403, 'Друзья видны только друзьям.');
    const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(arg).first());
    if (arg !== me.id && s.layout && s.layout.sections && s.layout.sections.friends === false) return json({ friends: [], hidden: true });
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.username, u.uname FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
        WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'
        ORDER BY u.uname LIMIT 300`
    ).bind(arg).all();
    return json({ friends: (results || []).map(pubUser) });
  },
  async 'POST /friends/request'({ env, request, me, waitUntil }) {
    const wait = await overLimit(env, 'freq:' + me.id, 'friendReq');
    if (wait) return tooMany(wait);
    await hit(env, 'freq:' + me.id, 'friendReq');
    const body = await readBody(request);
    const h = cleanHandle(body.handle || body.username);
    const row0 = HANDLE_RE.test(h) ? await env.DB.prepare('SELECT id, username, uname FROM users WHERE uname = ?').bind(h).first() : null;
    if (!row0) return fail(404, `Нет никого с юзернеймом @${h || '…'}. Попроси друга глянуть свой @ в окне «Друзья» или в профиле.`);
    const other = pubUser(row0);
    if (other.id === me.id) return fail(400, 'Себя в друзья добавить нельзя.');
    const row = await link(env, me.id, other.id);
    const [a, b] = pair(me.id, other.id);
    if (row) {
      if (row.status === 'accepted') return fail(409, `Вы с ${other.username} (@${other.handle}) уже друзья.`);
      if (row.requested_by === me.id) return fail(409, 'Заявка уже отправлена.');
      // встречная заявка: просто принимаем — и опыт за нового друга обоим, как в /friends/accept
      await env.DB.prepare("UPDATE friendships SET status = 'accepted', created_at = ? WHERE a = ? AND b = ?").bind(Date.now(), a, b).run();
      await later(waitUntil, pokePresence(env, { what: 'users', ids: [me.id, other.id] }));
      tgLater(env, request, other.id, 'friend', { t: 'accepted', from: pubUser(me) });
      await lvGive(env, request, me, me.id, [{ kind: 'friend', ref: other.id }]);
      await lvGive(env, request, me, other.id, [{ kind: 'friend', ref: me.id }]);
      return json({ status: 'accepted', user: other });
    }
    await env.DB.prepare("INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)")
      .bind(a, b, me.id, Date.now()).run();
    await later(waitUntil, pokePresence(env, { what: 'users', ids: [other.id] }));
    tgLater(env, request, other.id, 'friend', { t: 'request', from: pubUser(me) });
    return json({ status: 'pending', user: other });
  },

  async 'POST /friends/accept'({ env, request, me, waitUntil }) {
    const { userId } = await readBody(request);
    const row = await link(env, me.id, String(userId || ''));
    if (!row || row.status !== 'pending' || row.requested_by === me.id) return fail(404, 'Заявка не найдена.');
    const [a, b] = pair(me.id, String(userId));
    await env.DB.prepare("UPDATE friendships SET status = 'accepted', created_at = ? WHERE a = ? AND b = ?").bind(Date.now(), a, b).run();
    await later(waitUntil, pokePresence(env, { what: 'users', ids: [me.id, String(userId)] }));
    tgLater(env, request, String(userId), 'friend', { t: 'accepted', from: pubUser(me) });
    await lvGive(env, request, me, me.id, [{ kind: 'friend', ref: String(userId) }]);
    await lvGive(env, request, me, String(userId), [{ kind: 'friend', ref: me.id }]);
    return json({ ok: true });
  },

  // убрать из друзей, отклонить входящую или отменить свою заявку
  async 'POST /friends/remove'({ env, request, me, waitUntil }) {
    const { userId } = await readBody(request);
    const [a, b] = pair(me.id, String(userId || ''));
    const was = levelsOn(env) ? await env.DB.prepare('SELECT status, created_at FROM friendships WHERE a = ? AND b = ?').bind(a, b).first() : null;
    await env.DB.prepare('DELETE FROM friendships WHERE a = ? AND b = ?').bind(a, b).run();
    // дружбу убрали в первую неделю — опыт за неё уходит у обоих (чтобы не «дружить» ради опыта)
    if (was && was.status === 'accepted' && Date.now() - (+was.created_at || 0) < 7 * 864e5) {
      await lvRevokeMany(env, me.id, [{ kind: 'friend', ref: String(userId) }]);
      await lvRevokeMany(env, String(userId), [{ kind: 'friend', ref: me.id }]);
    }
    // «Ёлка»: игрушки бывших друзей друг у друга снимаются, подарки под ними возвращаются дарителям (tree.js)
    if (was && was.status === 'accepted') {
      try { await treeUnfriended(env, me.id, String(userId)); } catch (e) { console.error('tree unfriend', e && e.message); }
    }
    await later(waitUntil, pokePresence(env, { what: 'users', ids: [me.id, String(userId || '')] }));
    return json({ ok: true });
  },

  // Оценки с разных устройств объединяются: по id остаётся более свежая версия,
  // удалённые (deleted: [{id, at}]) запоминаются и больше не возвращаются, их фото стираются.
  async 'PUT /shelf'({ env, request, me }) {
    if (burst('shelf:' + me.id, 40, 60e3)) return tooMany(1);
    const { ratings, deleted, cats, profile, sticker, layout } = await readBody(request);
    if (!Array.isArray(ratings)) return fail(400, 'Нужен список оценок.');
    const row = await env.DB.prepare('SELECT data, updated_at FROM shelves WHERE user_id = ?').bind(me.id).first();
    const old = readShelf(row);
    const del = new Map(old.deleted.map((d) => [d.id, d.at]));
    for (const d of Array.isArray(deleted) ? deleted : []) {
      // отметка из будущего (сбитые часы) навсегда не дала бы вернуть оценку: не позже, чем сейчас
      if (d && typeof d.id === 'string' && d.id.length <= 120 && Number.isFinite(+d.at)) del.set(d.id, Math.max(del.get(d.id) || 0, Math.min(+d.at, Date.now())));
    }
    const byId = new Map();
    // новые оценки чистим, старые уже лежат в базе (их чистит чтение для друзей).
    // Время правки из будущего (часы устройства спешат) — не позже, чем сейчас: иначе такую оценку не изменить и не
    // удалить с другого устройства, пока то время не наступит. У лежащих в базе — не позже прошлой записи полки:
    // раньше её их и сохранили (так оживают оценки, застрявшие до этой проверки)
    const nowAt = Date.now(), shelfAt = row ? Math.min(nowAt, +row.updated_at || nowAt) : nowAt;
    const incoming = ratings.slice(0, 5000).map(cleanRating).filter(Boolean).map((r) => notAfter(r, nowAt));
    for (const r of [...old.ratings.map((x) => notAfter(x, shelfAt)), ...incoming]) {
      if (!r || typeof r.id !== 'string') continue;
      const cur = byId.get(r.id);
      if (!cur || stampOf(r) >= stampOf(cur)) byId.set(r.id, r);
    }
    const merged = [...byId.values()].filter((r) => !(del.has(r.id) && stampOf(r) <= del.get(r.id)));
    // отметки об удалении старше полугода больше не нужны: все устройства давно синхронизировались
    const keepAfter = Date.now() - 183 * 864e5;
    const tomb = [...del.entries()].filter(([, at]) => at > keepAfter).map(([id, at]) => ({ id, at }));
    // категории с критериями: целый список, остаётся более свежий (at — время правки на устройстве)
    let catsOut = old.cats;
    if (cats && Array.isArray(cats.items) && Number.isFinite(+cats.at) && (!old.cats || +cats.at > +old.cats.at)) {
      catsOut = { items: cats.items.slice(0, 40), at: +cats.at };
    }
    // удалённые категории ({ id, name, at }): объединяем всегда, чтобы их не вернуло устройство со старым списком
    const catDel = new Map();
    for (const d of [...((old.cats && old.cats.deleted) || []), ...((cats && Array.isArray(cats.deleted)) ? cats.deleted : [])]) {
      if (!d || typeof d.id !== 'string' || !Number.isFinite(+d.at)) continue;
      const prev = catDel.get(d.id);
      if (!prev || +d.at > prev.at) catDel.set(d.id, { id: d.id.slice(0, 80), name: String(d.name || '').slice(0, 60), at: +d.at });
    }
    // категорию создали заново позже удаления (она есть в более свежем списке): отметка больше не нужна
    if (catsOut) for (const [id, d] of catDel) {
      if (catsOut.items.some((c) => c && (c.id === d.id || (d.name && String(c.name || '').trim().toLowerCase() === d.name.trim().toLowerCase()))) && +catsOut.at > d.at) catDel.delete(id);
    }
    if (catsOut) catsOut = { ...catsOut, deleted: [...catDel.values()].sort((a, b) => b.at - a.at).slice(0, 100) };
    // темы, скрытые из профиля: тоже остаётся более свежий выбор
    let profileOut = old.profile;
    if (profile && Array.isArray(profile.hide) && Number.isFinite(+profile.at) && (!old.profile || +profile.at > +old.profile.at)) {
      profileOut = { hide: profile.hide.filter((x) => typeof x === 'string').slice(0, 40).map((x) => x.slice(0, 60)), at: +profile.at };
    }
    // стикер возле ника в профиле (картинка из колеса): остаётся более свежий выбор, пустой src — стикер убран
    let stickerOut = old.sticker;
    if (sticker && Number.isFinite(+sticker.at) && (sticker.src === '' || STICKER_RE.test(String(sticker.src))) && (!old.sticker || +sticker.at > +old.sticker.at)) {
      stickerOut = { src: String(sticker.src), at: +sticker.at };
    }
    // оформление профиля (витрины и какие блоки видны): остаётся более свежий выбор
    let layoutOut = old.layout;
    if (layout && typeof layout === 'object' && Number.isFinite(+layout.at) && (!old.layout || +layout.at > +old.layout.at)) layoutOut = cleanLayout(layout);
    const shelfData = { ratings: merged, deleted: tomb };
    if (old.follow) shelfData.follow = old.follow; // подписки меняются только через /follow
    if (layoutOut) shelfData.layout = layoutOut;
    if (stickerOut) shelfData.sticker = stickerOut;
    if (catsOut) shelfData.cats = catsOut;
    if (profileOut) shelfData.profile = profileOut;
    const data = JSON.stringify(shelfData);
    const pubIds = JSON.stringify(shelfData.ratings.filter((r) => r && r.vis === 'public' && !r.example).map((r) => r.id).slice(0, 5000));
    const privIds = JSON.stringify(shelfData.ratings.filter((r) => r && r.vis === 'private').map((r) => r.id).slice(0, 5000)); // privateOf
    if (data.length > MAX_SHELF) return fail(413, 'Слишком много данных, убери длинные заметки.');
    // «оценки обновлены» — это когда менялись сами оценки, а не когда человек просто открыл сайт:
    // ничего не поменялось — не пишем вовсе; оценки поменялись — ставим время самой свежей оценки (её поставили, может, ночью без интернета)
    const now = Date.now();
    let updated = row ? +row.updated_at || now : now;
    if (!row || row.data !== data) {
      const sameRatings = row && JSON.stringify(old.ratings) === JSON.stringify(shelfData.ratings) && JSON.stringify(old.deleted) === JSON.stringify(shelfData.deleted);
      if (!sameRatings) {
        const newest = Math.max(0, ...shelfData.ratings.map(stampOf), ...(shelfData.deleted || []).map((d) => +d.at || 0));
        updated = Math.min(now, newest || now);
        if (row && updated < +row.updated_at) updated = +row.updated_at; // время не идёт назад
      }
      const sealing = await sealWrites(env, me.id, old.ratings, merged);
      const put = env.DB.prepare(
        'INSERT INTO shelves (user_id, data, updated_at, pub, priv) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, pub = excluded.pub, priv = excluded.priv'
      ).bind(me.id, data, updated, pubIds, privIds);
      await env.DB.batch([put, ...sealing]);
      // оценил тайтл, купленный на бирже, — позиция закрывается по цене входа
      // полка уже сохранена: сбой биржи не должен отнимать опыт и уборку фото (позиции закроет ночной снимок)
      if (!sameRatings) await exchangeCloseRated(env, me.id, merged).catch((e) => console.error('exchange close', e && e.message));
    }
    // фото стираем только у оценок, удалённых в этот раз, а не у всех прежних
    const oldDel = new Set(old.deleted.map((d) => d.id));
    const live = new Set(merged.map((r) => r.id));
    const gone = tomb.filter((d) => !oldDel.has(d.id) && !live.has(d.id)).map((d) => d.id);
    let talk = null;
    if (gone.length) {
      // кто реагировал и писал под ними — в той же пачке, до удаления: опыт за это снимается ниже (talkItems).
      // Всё — запросами по списку (json_each), сколько бы оценок ни удалили за раз (раньше после сотой фото и ссылки оставались)
      const ids = JSON.stringify(gone);
      const [rx, cm] = await env.DB.batch([
        env.DB.prepare('SELECT rid, from_id FROM reactions WHERE owner_id = ?1 AND rid IN (SELECT value FROM json_each(?2))').bind(me.id, ids),
        env.DB.prepare("SELECT id, from_id FROM comments WHERE owner_id = ?1 AND target IN (SELECT 'r.' || value FROM json_each(?2))").bind(me.id, ids),
        // вместе с фото уходит и его превью «<id>.t»
        env.DB.prepare("DELETE FROM photos WHERE key IN (SELECT ?1 || ':' || value FROM json_each(?2) UNION ALL SELECT ?1 || ':' || value || '.t' FROM json_each(?2))").bind(me.id, ids),
        // и дополнительные фото «<id>.x…»
        env.DB.prepare("DELETE FROM photos WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM json_each(?2) WHERE substr(photos.key, 1, length(?1) + length(value) + 3) = ?1 || ':' || value || '.x')").bind(me.id, ids),
        env.DB.prepare('DELETE FROM shares WHERE owner_id = ?1 AND rid IN (SELECT value FROM json_each(?2))').bind(me.id, ids), // и ссылка на отзыв закрывается
        env.DB.prepare('DELETE FROM reactions WHERE owner_id = ?1 AND rid IN (SELECT value FROM json_each(?2))').bind(me.id, ids), // и реакции
        env.DB.prepare("DELETE FROM comments WHERE owner_id = ?1 AND target IN (SELECT 'r.' || value FROM json_each(?2))").bind(me.id, ids), // и ветка комментариев под ней
      ]);
      talk = talkItems(me.id, rx.results, cm.results);
    }
    if (levelsOn(env)) {
      const diff = shelfDiff(old.ratings, merged);
      // свой опыт: за удалённые оценки и за реакции и комментарии под ними — одним пересчётом
      const take = [...diff.take.slice(0, 500), ...((talk && talk.get(me.id)) || [])];
      if (take.length) await lvRevokeMany(env, me.id, take);
      const night = diff.give.some((x) => x.kind === 'rate') && nightNow(now, tzOf(request)) ? 1 : 0;
      // новая оценка с баллами — сверить с оценками друзей («Единогласно», «Против течения»)
      let social = {};
      if (diff.give.some((x) => x.kind === 'rate')) { try { social = socialMetrics(merged, await friendRatings(env, me.id)); } catch (e) { console.error('social metrics', e && e.message); } }
      if (diff.give.length) await lvGive(env, request, me, me.id, diff.give, { metrics: { ...diff.metrics, night, ...social } });
      if (talk) await revokeOthers(env, me.id, talk); // последним: свой опыт важнее
    }
    // now — часы сервера, до которых обрезано время из будущего: страница обрежет свою копию так же (clampFuture)
    return json({ ok: true, updatedAt: updated, count: merged.length, catsAt: catsOut ? catsOut.at : null, now: nowAt });
  },

  async 'GET /seals'({ env, me }) {
    return json(await sealList(env, me.id));
  },

  async 'GET /shelf/:id'({ env, request, me, arg }) {
    const seen = await canSee(env, me, arg), adm = !seen && !!me && (await adminActiveCached(env, request, me)); // админ видит и «только я»
    const friend = seen || adm;
    if (!friend && !(await publicOf(env, arg)).ids.length) return fail(403, 'Оценки видны только друзьям.');
    // всё про хозяина — одной пачкой; отдаётся только после проверки блокировки ниже
    const [row, fc, adminRow, shelf] = (await env.DB.batch([
      env.DB.prepare('SELECT id, username, uname, created_at, last_seen, hide_online, banned, bio FROM users WHERE id = ?').bind(arg),
      // число друзей — для значка «Душа компании»
      env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(arg),
      env.DB.prepare('SELECT 1 FROM admins WHERE user_id = ?').bind(arg),
      env.DB.prepare('SELECT data, updated_at FROM shelves WHERE user_id = ?').bind(arg),
    ])).map((x) => (x.results || [])[0] || null);
    // заблокированного администрацией не показываем никому, кроме админа (как его тир-листы, /r/ и комнаты);
    // adm выше считается только для не-друзей, поэтому админа-друга проверяем здесь отдельно
    if (!row || (row.banned && !(me && arg === me.id) && !adm && !(me && (await adminActiveCached(env, request, me))))) return fail(404, 'Пользователь не найден.');
    const user = { ...pubUser(row), bio: row.bio || '', createdAt: row.created_at || null, friends: fc ? fc.n : 0, lastSeen: row.hide_online || !friend ? null : row.last_seen || null };
    if (adminRow) user.admin = true;
    const s = readShelf(shelf);
    // свои категории видит только хозяин
    // друзьям — только очищенные оценки (вдруг в базе лежит что-то записанное до проверки типов)
    const own = !!me && arg === me.id;
    let shown = own ? s.ratings : s.ratings.map(cleanRating).filter((r) => r && (adm || (friend ? r.vis !== 'private' : r.vis === 'public')));
    if (seen && !own) shown = (await sealReader(env, me.id, [arg]))(arg, shown);
    return json({ user, limited: friend ? undefined : true, ratings: shown, deleted: own ? s.deleted : [], cats: me && arg === me.id ? s.cats || null : undefined, profile: s.profile || null, sticker: s.sticker || null, layout: s.layout || null, updatedAt: shelf ? shelf.updated_at : null, now: me && arg === me.id ? Date.now() : undefined });
  },

  // подписки на оценки друзей: список id, хранится в своей полке, виден только хозяину
  async 'GET /follow'({ env, me }) {
    const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first());
    return json(s.follow || { ids: [], at: 0 });
  },
  async 'PUT /follow'({ env, request, me }) {
    if (burst('follow:' + me.id, 30, 60e3)) return tooMany(1);
    const { ids, at } = await readBody(request);
    if (!Array.isArray(ids) || !Number.isFinite(+at)) return fail(400, 'Нужен список подписок.');
    const follow = { ids: [...new Set(ids.filter((x) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)))].slice(0, 200), at: +at };
    // в полке меняется только поле follow, прямо в базе: оценки, которые в это же время пишет PUT /shelf с другого
    // устройства, не откатываются прочитанной раньше копией. На другом устройстве выбор свежее — запись не идёт.
    // Время обновления полки не трогаем: друзья не должны видеть «оценки обновлены» из-за подписки
    const w = await env.DB.prepare(
      `INSERT INTO shelves (user_id, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET
         data = CASE json_type(shelves.data) WHEN 'array' THEN json_object('ratings', json(shelves.data), 'deleted', json('[]'), 'follow', json(?4))
           ELSE json_set(shelves.data, '$.follow', json(?4)) END
       WHERE COALESCE(json_extract(shelves.data, '$.follow.at'), 0) <= ?5`
    ).bind(me.id, JSON.stringify({ ratings: [], deleted: [], follow }), Date.now(), JSON.stringify(follow), follow.at).run();
    if (w.meta && w.meta.changes) return json(follow);
    const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first());
    return json(s.follow || follow);
  },

  // исполнители по имени: имя и фото. Сначала Genius; если он отказал (например, 429 — слишком много запросов
  // с общих адресов Cloudflare) или ничего не нашёл, ищем на Deezer, ему ключ не нужен
  async 'GET /genius/artist'({ env, request, me }) {
    // поиск идёт с нашим ключом Genius: частые запросы одного человека могли бы заблокировать ключ для всех
    if (burst('genius:' + me.id, 40, 60e3)) return tooMany(1);
    const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 80);
    if (q.length < 2) return json({ artists: [] });
    // причину отказа видно только в логах функции: посетителю незачем знать, какие у сайта ключи
    let artists = [], why = env.GENIUS_TOKEN ? '' : 'нет ключа';
    if (env.GENIUS_TOKEN && Date.now() >= geniusPause) {
      try {
        const res = await geniusFetch(env, 'https://api.genius.com/search?q=' + encodeURIComponent(q), 86400);
        if (res.status === 429) geniusPause = Date.now() + 60e3; // минуту не дёргаем Genius
        if (!res.ok) why = 'ответ ' + res.status;
        else artists = geniusArtists(await res.json());
      } catch (e) { why = 'нет ответа'; }
    } else if (env.GENIUS_TOKEN) why = 'пауза после 429';
    if (!artists.length) {
      try {
        const res = await geniusFetch(env, 'https://api.deezer.com/search/artist?limit=8&q=' + encodeURIComponent(q), 86400);
        if (res.ok) artists = deezerArtists(await res.json(), q);
      } catch (e) {}
    }
    if (!artists.length && why) {
      console.error('Genius: ' + why);
      return fail(502, 'Поиск исполнителей сейчас не отвечает, попробуй позже.');
    }
    return json({ artists });
  },
  // имена исполнителей для подсказки при вводе: Deezer прощает опечатки («deathmerie» → deathmarried)
  async 'GET /music/artists'({ request, me }) {
    if (burst('martists:' + me.id, 60, 60e3)) return tooMany(1);
    const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 80);
    if (q.length < 2) return json({ artists: [] });
    try {
      const d = await cachedJson('https://api.deezer.com/search/artist?limit=8&q=' + encodeURIComponent(q), null, 86400);
      // у исполнителей без фото Deezer отдаёт заглушку с адресом «…/artist//…»
      // профили почти без слушателей — это обычно не настоящие исполнители; точное совпадение с именем всё равно показываем
      const artists = (d.data || []).filter((a) => a && a.name && (+a.nb_fan >= 100 || String(a.name).toLowerCase() === q.toLowerCase())).map((a) => ({
        name: String(a.name).slice(0, 80),
        img: DZ_IMG.test(a.picture_medium || '') && !/\/artist\/\//.test(a.picture_medium) ? a.picture_medium : '',
        fans: +a.nb_fan || 0,
      }));
      return json({ artists });
    } catch (e) { return json({ artists: [] }); }
  },
  // картинка с Genius в виде data URL: браузер не может скачать её напрямую из-за CORS
  async 'GET /genius/img'({ env, request, me }) {
    if (burst('geniusimg:' + me.id, 40, 60e3)) return tooMany(1);
    const u = new URL(request.url).searchParams.get('u') || '';
    if (!GENIUS_IMG.test(u)) return fail(400, 'Это не картинка Genius.');
    const res = await geniusFetch(env, u, 604800);
    if (!res.ok) return fail(502, `Картинка не загрузилась (${res.status}).`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 3e6) return fail(413, 'Картинка слишком большая.');
    // тип берём по первым байтам: CDN иногда отдаёт картинку как application/octet-stream
    const h = new Uint8Array(buf.slice(0, 12));
    const type = h[0] === 0xff && h[1] === 0xd8 ? 'image/jpeg' : h[0] === 0x89 && h[1] === 0x50 ? 'image/png'
      : h[0] === 0x47 && h[1] === 0x49 ? 'image/gif' : h[8] === 0x57 && h[9] === 0x45 ? 'image/webp' : '';
    if (!type) return fail(502, 'Это не картинка.');
    return json({ data: `data:${type};base64,${b64(buf)}` });
  },
  // картинка по ссылке для фото оценки: скачиваем сразу, чтобы фото не пропало, когда чужая ссылка протухнет
  // или сайт запретит показывать картинку у нас. Браузер сам скачать не может: CORS чужих сайтов и наш CSP
  // обложки по названию: игры — Steam, фильмы и сериалы — IMDb, книги — Open Library, аниме и манга — AniList.
  // Ключи не нужны, ответы кэшируются на сутки. Выбранную обложку Мнение скачивает через /fetch-img
  async 'GET /covers'({ request, me }) {
    if (burst('covers:' + me.id, 40, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    const kind = sp.get('kind') || '';
    const q = (sp.get('q') || '').trim().slice(0, 100);
    if (q.length < 2 || !Object.prototype.hasOwnProperty.call(COVER_FIND, kind)) return json({ items: [] });
    try {
      return json({ items: (await coverSearch(kind, q)).slice(0, 8) });
    } catch (e) {
      return fail(502, 'Поиск обложек сейчас не отвечает');
    }
  },
  // поиск произведения для «Новой оценки»: по названию и по автору одной строкой (functions/_lib/works.js)
  async 'GET /works'({ request, me }) {
    if (burst('works:' + me.id, 40, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    const kind = sp.get('kind') || '';
    const q = (sp.get('q') || '').trim().slice(0, 100);
    if (q.length < 2 || !WORK_KINDS.includes(kind)) return json({ items: [], src: '' });
    const lang = ['uk', 'en'].includes(sp.get('lang')) ? sp.get('lang') : 'ru';
    // заведения ищутся сначала рядом: примерное место по адресу (его знает Cloudflare), округлённое до ~10 км
    const cf = request.cf || {};
    const lat = +cf.latitude, lon = +cf.longitude;
    const geo = kind === 'food' && cf.latitude != null && cf.longitude != null && Number.isFinite(lat) && Number.isFinite(lon) ? { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 } : null;
    try {
      return json(await findWorks(kind, q, { get: cachedJson, cover: coverSearch, latin: latinTitles, translit, steam: steamCards, genres: genresRu, lang, geo }));
    } catch (e) {
      return fail(502, 'Поиск сейчас не отвечает');
    }
  },
  // подробности выбранной обложки: русское название и основные жанры (фильмы — Wikidata по коду IMDb, игры — Steam)
  async 'GET /covers/info'({ request, me }) {
    if (burst('cinfo:' + me.id, 60, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    const kind = sp.get('kind') || '', id = sp.get('id') || '';
    const lang = ['uk', 'en'].includes(sp.get('lang')) ? sp.get('lang') : 'ru';
    try {
      if (kind === 'movie' && /^tt\d{5,10}$/.test(id)) return json(await filmInfo(id, lang));
      if (kind === 'game' && /^\d{1,9}$/.test(id)) return json(await gameInfo(id));
      if (kind === 'hentai' && /^\d{1,9}$/.test(id)) return json(await hentaiInfo(id)); // id с MyAnimeList
    } catch (e) {
      return fail(502, 'Подробности сейчас не отвечают');
    }
    return json({ ru: '', genres: [] });
  },
  async 'GET /fetch-img'({ request, me }) {
    if (burst('fetchimg:' + me.id, 30, 60e3)) return tooMany(1);
    let u;
    try { u = new URL(new URL(request.url).searchParams.get('u') || ''); } catch (e) { return fail(400, 'Это не ссылка'); }
    if (!publicUrl(u)) return fail(400, 'Такую ссылку открыть нельзя');
    // переадресации проходим сами и проверяем каждую: иначе публичная ссылка могла бы увести на внутренний адрес
    let res;
    try {
      for (let hop = 0; ; hop++) {
        res = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; CasualHub/1.0; +https://casualhub.pages.dev)', accept: 'image/avif,image/webp,image/*;q=0.9,*/*;q=0.5' } });
        if (res.status < 300 || res.status >= 400) break;
        const loc = res.headers.get('location');
        if (!loc || hop >= 4) return fail(502, 'Сайт с картинкой слишком долго перенаправляет');
        u = new URL(loc, u);
        if (!publicUrl(u)) return fail(400, 'Такую ссылку открыть нельзя');
      }
    } catch (e) { return fail(502, 'Сайт с картинкой не ответил'); }
    if (!res.ok) return fail(502, `Сайт с картинкой её не отдал (${res.status})`);
    if (+res.headers.get('content-length') > 6e6) return fail(413, 'Картинка больше 6 МБ');
    // читаем по кусочкам и обрываем на 6 МБ: размер в заголовке может врать или отсутствовать
    let buf;
    try { buf = await readCapped(res, 6e6); } catch (e) { return fail(502, 'Сайт с картинкой не ответил'); }
    if (!buf) return fail(413, 'Картинка больше 6 МБ');
    const type = imageType(buf);
    if (!type) return fail(415, 'По ссылке страница, а не картинка. Открой саму картинку и скопируй её адрес');
    return json({ data: `data:${type};base64,${b64(buf)}` });
  },
  // фото оценки: кладёт и удаляет хозяин, смотрят хозяин и друзья
  async 'PUT /photo/:rid'({ env, request, me, arg }) {
    if (burst('photo:' + me.id, 80, 60e3)) return tooMany(1);
    const { data } = await readBody(request);
    // у баннера в конце бывает «#pos=x,y» — какая часть картинки видна
    if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*(#pos=\d{1,3},\d{1,3})?$/.test(data)) return fail(400, 'Нужна картинка.');
    if (data.length > MAX_PHOTO) return fail(413, 'Фото слишком большое.');
    const key = `${me.id}:${arg}`;
    if (!(await env.DB.prepare('SELECT 1 FROM photos WHERE key = ?').bind(key).first())) {
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE user_id = ?').bind(me.id).first();
      if (c && c.n >= MAX_PHOTOS) return fail(413, `Слишком много фото в аккаунте (больше ${MAX_PHOTOS}). Удали старые оценки с фото.`);
    }
    const no = await photoLimit(env, request, me, key, data.length);
    if (no) return no;
    const now = Date.now();
    // аватар и баннер: прежняя картинка уходит в историю (последние 8), её можно вернуть одним нажатием
    if (HIST_KINDS.has(arg)) await toHistory(env, me.id, arg, data);
    await env.DB.prepare(
      'INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at'
    ).bind(key, me.id, data, now).run();
    return json({ ok: true, updatedAt: now });
  },
  async 'DELETE /photo/:rid'({ env, me, arg }) {
    if (HIST_KINDS.has(arg)) await toHistory(env, me.id, arg, null); // убранный аватар или баннер тоже остаётся в истории
    await env.DB.prepare('DELETE FROM photos WHERE key = ? OR key = ?').bind(`${me.id}:${arg}`, `${me.id}:${arg}.t`).run();
    return json({ ok: true });
  },
  // ---------- тир-листы: свои видит хозяин, остальные — только друзья, и только те, что не скрыты ----------
  // что лежит в аккаунте и что удалено; сами тир-листы устройство докачивает по одному
  async 'GET /tierlists'({ env, me }) {
    const { results } = await env.DB.prepare('SELECT id, at, data IS NULL AS gone FROM tierlists WHERE user_id = ?').bind(me.id).all();
    return json({ items: results.filter((x) => !x.gone).map(({ id, at }) => ({ id, at })), deleted: results.filter((x) => x.gone).map(({ id, at }) => ({ id, at })) });
  },
  async 'GET /tierlists-feed'({ env, me }) {
    if (burst('tierfeed:' + me.id, 60, 60e3)) return tooMany(1);
    const { results: fr } = await env.DB.prepare(
      "SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AS id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0"
    ).bind(me.id).all();
    if (!fr.length) return json({ friends: 0, items: [] });
    const ids = fr.slice(0, 90).map((x) => x.id);
    const people = new Map(fr.map((x) => [x.id, pubUser(x)]));
    const { results } = await env.DB.prepare(`SELECT user_id, id, meta, at FROM tierlists WHERE user_id IN (${ids.map(() => '?').join(',')}) AND data IS NOT NULL AND private = 0 ORDER BY at DESC LIMIT 60`).bind(...ids).all();
    const items = [];
    for (const x of results) {
      try { items.push({ ...JSON.parse(x.meta), id: x.id, at: x.at, user: people.get(x.user_id) }); } catch (e) {}
    }
    return json({ friends: fr.length, items });
  },
  async 'GET /tierlist/:uid/:id'({ env, request, me, arg }) {
    const [uid, id] = arg;
    // тир-лист, открытый всем, видят и без аккаунта, поэтому аккаунт проверяем здесь
    if (!me) { try { me = await currentUser(env, request); } catch (e) {} if (me && me.banned) me = null; }
    const own = !!me && uid === me.id;
    const seen = own || (!!me && (await canSee(env, me, uid))), adm = !seen && !!me && (await adminActiveCached(env, request, me));
    const friend = seen || adm;
    const row = await env.DB.prepare('SELECT data, private, pub, at FROM tierlists WHERE user_id = ? AND id = ?').bind(uid, id).first();
    if (!friend && !(row && row.data != null && !row.private && row.pub)) return me ? fail(403, 'Тир-листы видны только друзьям.') : fail(401, 'Нужно войти в онлайн-аккаунт.');
    if (!row || row.data == null || (row.private && !own && !adm)) return fail(404, 'Тир-лист не найден: его удалили или скрыли.');
    const u = await env.DB.prepare('SELECT id, username, uname, banned FROM users WHERE id = ?').bind(uid).first();
    if (!u || (u.banned && !own)) return fail(404, 'Тир-лист не найден: его удалили или скрыли.');
    // реакции и комментарии — хозяину и друзьям: админ читает чужое, но реагировать и писать не может (canSee)
    return json({ list: { ...JSON.parse(row.data), at: row.at }, user: pubUser(u), social: seen });
  },
  async 'PUT /tierlist/:id'({ env, request, me, arg }) {
    if (burst('tier:' + me.id, 60, 60e3)) return tooMany(1);
    const { list: raw } = await readBody(request);
    const list = cleanTierList(raw, arg);
    if (!list) return fail(400, 'Это не тир-лист.');
    const now = Date.now();
    const at = Math.min(Number.isFinite(+list.at) && +list.at > 0 ? +list.at : now, now); // сбитые часы не держат тир-лист «новее всех» навсегда
    list.at = at;
    const data = JSON.stringify(list);
    if (data.length > MAX_TIER) return fail(413, 'В тир-листе слишком много данных.');
    const old = await env.DB.prepare('SELECT data, at FROM tierlists WHERE user_id = ? AND id = ?').bind(me.id, arg).first();
    // на сервере версия не старше: устройство её заберёт, а если тир-лист удалён, удалит у себя
    if (old && at <= old.at) return json({ ok: true, stale: true, gone: old.data == null, at: old.at });
    if (!old || old.data == null) {
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM tierlists WHERE user_id = ? AND data IS NOT NULL').bind(me.id).first();
      if (c && c.n >= MAX_TIERS) return fail(413, `Слишком много тир-листов в аккаунте (больше ${MAX_TIERS}). Удали старые.`);
    }
    // прежняя версия: какие картинки из неё ушли и было ли в ней уже 8 карточек
    let prev = null;
    try { prev = old && old.data ? JSON.parse(old.data) : null; } catch (e) {}
    // картинки, которых в тир-листе больше нет, стираем сразу: на другом устройстве они уже не понадобятся
    const keep = new Set(tierImgs(list));
    const dropped = prev ? tierImgs(prev).filter((k) => !keep.has(k)).slice(0, 200) : [];
    await env.DB.batch([
      env.DB.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at, pub) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, meta = excluded.meta, private = excluded.private, pub = excluded.pub, at = excluded.at')
        .bind(me.id, arg, data, JSON.stringify(tierMeta(list)), list.private ? 1 : 0, at, list.vis === 'public' ? 1 : 0),
      ...dropped.map((k) => env.DB.prepare('DELETE FROM photos WHERE key = ?').bind(`${me.id}:${k}`)),
    ]);
    // опыт — когда в тир-листе впервые набралось 8 карточек, хоть при первом сохранении, хоть позже (tierDone в levels.js)
    if (tierDone(prev, list)) await lvGive(env, request, me, me.id, [{ kind: 'tier', ref: arg }]);
    return json({ ok: true, at });
  },
  async 'DELETE /tierlist/:id'({ env, request, me, arg }) {
    if (burst('tier:' + me.id, 60, 60e3)) return tooMany(1);
    const now = Date.now();
    const asked = +new URL(request.url).searchParams.get('at');
    const at = Math.min(Number.isFinite(asked) && asked > 0 ? asked : now, now);
    const old = await env.DB.prepare('SELECT data, at FROM tierlists WHERE user_id = ? AND id = ?').bind(me.id, arg).first();
    if (old && old.data != null && old.at > at) return json({ ok: true, stale: true, at: old.at }); // на другом устройстве его правили позже
    // удаление того, чего на сервере нет, заводит отметку-строку: выдуманными id таблицу не набить
    if (!old && (await env.DB.prepare('SELECT COUNT(*) AS n FROM tierlists WHERE user_id = ? AND data IS NULL').bind(me.id).first()).n >= 300) return json({ ok: true, at });
    const imgs = old && old.data ? tierImgs(JSON.parse(old.data)).slice(0, 500) : [];
    const [rx, cm] = await env.DB.batch([
      // кто реагировал и писал под ним — до удаления: опыт за это снимается ниже (talkItems), как у оценок
      env.DB.prepare('SELECT rid, from_id FROM reactions WHERE owner_id = ? AND rid = ?').bind(me.id, 't.' + arg),
      env.DB.prepare('SELECT id, from_id FROM comments WHERE owner_id = ? AND target = ?').bind(me.id, 't.' + arg),
      env.DB.prepare('INSERT INTO tierlists (user_id, id, data, meta, private, at) VALUES (?, ?, NULL, NULL, 0, ?) ON CONFLICT(user_id, id) DO UPDATE SET data = NULL, meta = NULL, private = 0, at = excluded.at').bind(me.id, arg, at),
      // отметки об удалении старше полугода больше не нужны: все устройства давно синхронизировались
      env.DB.prepare('DELETE FROM tierlists WHERE user_id = ? AND data IS NULL AND at < ?').bind(me.id, now - 183 * 864e5),
      env.DB.prepare('DELETE FROM comments WHERE owner_id = ? AND target = ?').bind(me.id, 't.' + arg),
      env.DB.prepare('DELETE FROM reactions WHERE owner_id = ? AND rid = ?').bind(me.id, 't.' + arg),
      env.DB.prepare('DELETE FROM shares WHERE owner_id = ? AND rid = ?').bind(me.id, 't.' + arg),
      ...imgs.map((k) => env.DB.prepare('DELETE FROM photos WHERE key = ?').bind(`${me.id}:${k}`)),
    ]);
    const talk = talkItems(me.id, rx.results, cm.results);
    await lvRevokeMany(env, me.id, [{ kind: 'tier', ref: arg }, ...(talk.get(me.id) || [])]);
    if (levelsOn(env)) await revokeOthers(env, me.id, talk);
    return json({ ok: true, at });
  },
  // ссылка на тир-лист: открывается у всех, у кого она есть, даже если тир-лист скрыт от друзей. Закрывается через DELETE /share/:id
  async 'POST /tierlist-share'({ env, request, me }) {
    if (burst('share:' + me.id, 30, 600e3)) return tooMany(10);
    const { id } = await readBody(request);
    if (typeof id !== 'string' || !TIER_ID_RE.test(id)) return fail(400, 'Нет такого тир-листа.');
    const row = await env.DB.prepare('SELECT private FROM tierlists WHERE user_id = ? AND id = ? AND data IS NOT NULL').bind(me.id, id).first();
    if (!row) return fail(404, 'Тир-лист ещё не дошёл до сервера. Подожди пару секунд и попробуй снова.');
    if (row.private) return fail(403, 'Этот тир-лист видишь только ты. Чтобы поделиться ссылкой, открой его друзьям или всем.');
    const rid = 't.' + id;
    const had = await env.DB.prepare('SELECT id FROM shares WHERE owner_id = ? AND rid = ?').bind(me.id, rid).first();
    if (had) return json({ id: had.id });
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?').bind(me.id).first();
    if (c && c.n >= 500) return fail(413, 'Слишком много открытых ссылок. Закрой старые.');
    const sid = shareId();
    await env.DB.prepare('INSERT INTO shares (id, owner_id, rid, created_at) VALUES (?, ?, ?, ?)').bind(sid, me.id, rid, Date.now()).run();
    await lvGive(env, request, me, me.id, [{ kind: 'tier_share', ref: id }]);
    return json({ id: sid });
  },
  // картинка карточки: квадрат 240×240, ключ придумывает браузер
  async 'PUT /tierlist-img/:key'({ env, request, me, arg }) {
    if (burst('tierimg:' + me.id, 120, 60e3)) return tooMany(1);
    const { data } = await readBody(request);
    if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(data)) return fail(400, 'Нужна картинка.');
    if (data.length > MAX_TIER_IMG) return fail(413, 'Картинка слишком большая.');
    const key = `${me.id}:${arg}`;
    if (!(await env.DB.prepare('SELECT 1 FROM photos WHERE key = ?').bind(key).first())) {
      // ключи «<id>:ti_…» идут подряд: считаем только их, по первичному ключу
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM photos WHERE key >= ? AND key < ?').bind(`${me.id}:ti_`, `${me.id}:ti\``).first();
      if (c && c.n >= MAX_TIER_IMGS) return fail(413, 'Слишком много картинок в тир-листах аккаунта. Новые останутся только на этом устройстве.');
    }
    const no = await photoLimit(env, request, me, key, data.length);
    if (no) return no;
    await env.DB.prepare('INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').bind(key, me.id, data, Date.now()).run();
    return json({ ok: true });
  },
  // несколько картинок за раз: тир-лист из сотни карточек не должен делать сотню запросов
  async 'POST /tierlist-imgs/:uid'({ env, request, me, arg }) {
    if (!me) { try { me = await currentUser(env, request); } catch (e) {} if (me && me.banned) me = null; }
    if (burst('tierimgs:' + (me ? me.id : netOf(clientIp(request))), 240, 60e3)) return tooMany(1);
    const friend = !!me && (await canView(env, request, me, arg));
    const { keys } = await readBody(request);
    let list = (Array.isArray(keys) ? keys : []).filter((k) => typeof k === 'string' && TIER_IMG_RE.test(k)).slice(0, 40);
    // админ со входом в админку видит и «только я», и тир-листы забаненных (canView)
    if (!(me && me.id === arg) && !(me && (await adminActiveCached(env, request, me)))) {
      // другу — только картинки из тир-листов, не помеченных «только я»; не другу — из открытых всем
      const allowed = await tierImgKeys(env, arg, !friend);
      if (!friend && !allowed.size) return me ? fail(403, 'Картинки видны только друзьям.') : fail(401, 'Нужно войти в онлайн-аккаунт.');
      list = list.filter((k) => allowed.has(k));
    }
    if (!list.length) return json({ images: {} });
    const { results } = await env.DB.prepare(`SELECT key, data FROM photos WHERE key IN (${list.map(() => '?').join(',')})`).bind(...list.map((k) => `${arg}:${k}`)).all();
    return json({ images: Object.fromEntries(results.map((x) => [x.key.slice(arg.length + 1), x.data])) });
  },
  // ---------- лоты по ссылке: ведущий открывает сбор и выбирает категорию, зрители добавляют лоты, у каждого свой лимит ----------
  // игры для сбора: Steam и Википедия, там есть и то, чего нет в Steam
  async 'GET /games/search'({ request, me }) {
    if (burst('steam:' + me.id, 60, 60e3)) return tooMany(1);
    const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 100);
    if (q.length < 2) return json({ items: [] });
    const ru = CYR.test(q);
    const names = ru ? await latinTitles(q, 'game').catch(() => []) : [];
    const lists = await Promise.allSettled([steamGames(q), ...names.map(steamGames), wikiGames(q, ru ? 'ru' : 'en'), ...names.map((t) => wikiGames(t, 'en'))]);
    if (lists.every((x) => x.status === 'rejected')) return fail(502, 'Поиск игр сейчас не отвечает, попробуй ещё раз.');
    const seen = new Set(), items = [];
    for (const l of lists) for (const x of l.status === 'fulfilled' ? l.value : []) { const k = lotKey(x.name); if (k && !seen.has(k)) { seen.add(k); items.push(x); } }
    // точное совпадение первым, чтобы по «world of warcraft» сверху был он сам
    const want = [lotKey(q), ...names.map(lotKey)];
    return json({ items: items.sort((a, b) => want.includes(lotKey(b.name)) - want.includes(lotKey(a.name))).slice(0, 10) });
  },
  // своя картинка ведущего в центре колеса: одна на аккаунт, зрителям она видна, пока стоит на его колесе
  async 'PUT /lots-hub'({ env, request, me }) {
    if (burst('lothub:' + me.id, 30, 60e3)) return tooMany(1);
    const { data } = await readBody(request);
    if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(data)) return fail(400, 'Нужна картинка.');
    if (data.length > MAX_PHOTO) return fail(413, 'Картинка слишком большая.');
    const no = await photoLimit(env, request, me, `${me.id}:lothub`, data.length);
    if (no) return no;
    await env.DB.prepare('INSERT INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').bind(`${me.id}:lothub`, me.id, data, Date.now()).run();
    return json({ ok: true });
  },
  async 'DELETE /lots-hub'({ env, me }) {
    await env.DB.prepare('DELETE FROM photos WHERE key = ?').bind(`${me.id}:lothub`).run();
    return json({ ok: true });
  },
  async 'POST /lots'({ env, request, me }) {
    if (burst('lotnew:' + me.id, 20, 600e3)) return tooMany(10);
    const b = await readBody(request);
    const now = Date.now();
    const id = shareId();
    // старые сборы остаются со своими ссылками; убираем только самые давние сверх лимита
    const old = await env.DB.prepare('SELECT id FROM lot_rooms WHERE owner_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?').bind(me.id, MAX_LOT_ROOMS - 1).all();
    if (old.results.length) await ensureChat(env); // вместе со старыми сборами уходит и их чат
    await env.DB.batch([
      ...old.results.flatMap((x) => [env.DB.prepare('DELETE FROM lots WHERE room_id = ?').bind(x.id), env.DB.prepare('DELETE FROM lot_rooms WHERE id = ?').bind(x.id), chatDrop(env, 'lots', x.id)]),
      env.DB.prepare('INSERT INTO lot_rooms (id, owner_id, title, kind, per_user, ends_at, created_at, edit_own, uniq, fuzzy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, me.id, lotTitle(b.title), LOT_KINDS.includes(b.kind) ? b.kind : 'game', lotLimit(b.perUser), lotEnds(b.minutes, now), now, b.editOwn === true ? 1 : 0, b.uniq === false ? 0 : 1, b.fuzzy === false ? 0 : 1),
    ]);
    return lotAnswer(env, id, me, null, request);
  },
  async 'GET /lots-mine'({ env, me }) {
    const { results } = await env.DB.prepare('SELECT r.id, r.title, r.kind, r.per_user, r.ends_at, r.closed, r.live, r.created_at, (SELECT COUNT(*) FROM lots l WHERE l.room_id = r.id) AS n FROM lot_rooms r WHERE r.owner_id = ? ORDER BY r.created_at DESC LIMIT ?').bind(me.id, MAX_LOT_ROOMS).all();
    return json({ now: Date.now(), rooms: results.map((x) => {
      let winner = '';
      try { const l = x.live ? JSON.parse(x.live) : null; winner = (l && l.winner && l.winner.n) || ''; } catch (e) {}
      return { id: x.id, title: x.title, kind: x.kind, perUser: x.per_user, endsAt: x.ends_at, closed: !!x.closed, createdAt: x.created_at, n: x.n, winner };
    }) });
  },
  // открывается и без входа: посмотреть на колесо можно всем, у кого есть ссылка
  async 'GET /lots/:code'({ env, request, arg }) {
    if (burst('lotget:' + netOf(clientIp(request)), 1500, 60e3)) return tooMany(1);
    let me = null;
    try { me = await currentUser(env, request); } catch (e) {}
    const v = new URL(request.url).searchParams.get('v');
    return lotAnswer(env, arg, me && !me.banned ? me : null, v, request, true);
  },
  async 'POST /lots/:code'({ env, request, me, arg }) {
    if (burst('lotadd:' + me.id, 30, 60e3)) return tooMany(1);
    const room = await env.DB.prepare('SELECT * FROM lot_rooms WHERE id = ?').bind(arg).first();
    if (!room) return fail(404, 'Такого сбора нет.');
    const now = Date.now();
    // хозяин сбора вписывает свои лоты без лимита и после конца сбора: так он ставит на колесо и своих участников
    const own = room.owner_id === me.id;
    if (room.closed && !own) return fail(403, 'Сбор закрыт, больше добавлять нельзя.');
    if (room.ends_at && now >= room.ends_at && !own) return fail(403, 'Время вышло, больше добавлять нельзя.');
    const b = await readBody(request);
    let lot;
    try { lot = await lotItem(room.kind, b); }
    catch (e) { return fail(502, 'Поиск сейчас не отвечает, попробуй ещё раз.'); }
    if (lot.error) return fail(lot.status || 400, lot.error);
    // «одна игра — один лот» (галочка ведущего): та же игра из любого источника и похожая по названию («outlast» и «ooutlast») не пройдёт
    const { results: all } = await env.DB.prepare('SELECT id, user_id, name, ref FROM lots WHERE room_id = ? ORDER BY created_at').bind(arg).all();
    const have = await dropGone(env, room, all, lot, me);
    let ref = lot.ref;
    if (room.uniq) {
      const twin = lotTwin(room, [...have.map((x) => x.name), ...liveNames(room)], lot.name);
      if (twin) return fail(409, lotKey(twin) === lotKey(lot.name) ? 'Это уже добавили.' : `Похоже на «${twin}», которое уже есть. Одна игра — один лот.`);
    } else if (have.some((x) => x.ref === ref)) ref = ref + '~' + randHex(3); // ведущий разрешил повторы: у лота своя строка
    const lotId = randHex(8);
    const r = await env.DB.prepare(`INSERT INTO lots (room_id, id, user_id, ref, name, img, link, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM lots WHERE room_id = ?1 AND user_id = ?3) < ?9 AND (SELECT COUNT(*) FROM lots WHERE room_id = ?1) < ?10
      ON CONFLICT(room_id, ref) DO NOTHING`).bind(arg, lotId, me.id, ref, lot.name, lot.img, lot.link, now, own ? MAX_LOTS : room.per_user, MAX_LOTS).run();
    if (!r.meta.changes) {
      const has = await env.DB.prepare('SELECT 1 FROM lots WHERE room_id = ? AND ref = ?').bind(arg, ref).first();
      if (has) return fail(409, 'Это уже добавили.');
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM lots WHERE room_id = ?').bind(arg).first();
      return fail(403, c.n >= MAX_LOTS ? 'В этом сборе уже слишком много лотов.' : `Больше добавить нельзя: лимит ${room.per_user} на человека.`);
    }
    await env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg).run();
    await pokeRoom(env, arg, 'lots');
    return lotAnswer(env, arg, me, null, request);
  },
  // лоты из чата Twitch: страница ведущего читает чат («!лот название», /twitch-chat.js) и шлёт пачкой { items: [{ login,
  // display, name }] }. Лот — от ведущего с пометкой via 'tw:<ник>': лимит на человека, время и «закрыт», «одна игра — один
  // лот» — как у зрителей сайта, только по нику Twitch. Только «что угодно» и игры: остальным нужен выбор из каталога
  async 'POST /lots/:code/twitch'({ env, request, me, arg }) {
    if (burst('lottw:' + me.id, 60, 60e3)) return tooMany(1);
    const room = await env.DB.prepare('SELECT * FROM lot_rooms WHERE id = ? AND owner_id = ?').bind(arg, me.id).first();
    if (!room) return fail(404, 'Такого сбора нет.');
    if (room.kind !== 'any' && room.kind !== 'game') return fail(400, 'Из чата лоты принимает только сбор «что угодно» или игр: остальным нужен выбор из каталога.');
    const now = Date.now();
    if (room.closed || (room.ends_at && now >= room.ends_at)) return json({ added: 0, skipped: [{ why: 'closed' }] });
    const items = cleanTwitchLots((await readBody(request)).items);
    if (!items.length) return fail(400, 'Нет лотов.');
    const { results: all } = await env.DB.prepare('SELECT id, name, ref, via FROM lots WHERE room_id = ? ORDER BY created_at').bind(arg).all();
    const names = [...all.map((x) => x.name), ...liveNames(room)], refs = new Set(all.map((x) => x.ref)), per = twitchCounts(all);
    const writes = [], skipped = [];
    let total = all.length;
    for (const it of items) {
      const via = 'tw:' + it.login;
      if ((per[via] || 0) >= room.per_user) { skipped.push({ login: it.login, why: 'limit' }); continue; }
      if (total >= MAX_LOTS) { skipped.push({ login: it.login, why: 'full' }); break; }
      const lot = await lotItem(room.kind, room.kind === 'any' ? { name: it.name } : { custom: it.name });
      if (lot.error) { skipped.push({ login: it.login, why: 'name' }); continue; }
      let ref = lot.ref;
      if (room.uniq) {
        const twin = refs.has(ref) ? lot.name : lotTwin(room, names, lot.name);
        if (twin) { skipped.push({ login: it.login, why: 'twin', twin }); continue; }
      } else if (refs.has(ref)) ref = ref + '~' + randHex(3);
      writes.push(env.DB.prepare('INSERT OR IGNORE INTO lots (room_id, id, user_id, ref, name, img, link, created_at, via, via_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(arg, randHex(8), me.id, ref, lot.name, lot.img, lot.link, now + writes.length, via, it.display));
      per[via] = (per[via] || 0) + 1; total++; names.push(lot.name); refs.add(ref);
    }
    if (writes.length) {
      await env.DB.batch([...writes, env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg)]);
      await pokeRoom(env, arg, 'lots');
    }
    return json({ added: writes.length, skipped });
  },
  // ведущий: лимит, время, закрыть или открыть снова
  async 'PATCH /lots/:code'({ env, request, me, arg }) {
    if (burst('lotroom:' + me.id, 120, 600e3)) return tooMany(10);
    const room = await env.DB.prepare('SELECT * FROM lot_rooms WHERE id = ? AND owner_id = ?').bind(arg, me.id).first();
    if (!room) return fail(404, 'Такого сбора нет.');
    const b = await readBody(request);
    const now = Date.now();
    let ends = room.ends_at, closed = room.closed;
    if (b.minutes !== undefined) { ends = lotEnds(b.minutes, now); closed = 0; }
    if (b.extra !== undefined) {
      const extra = Math.max(-1440, Math.min(1440, Math.round(+b.extra) || 0));
      // отнять можно только у идущего таймера: время кончается не раньше, чем сейчас
      if (extra > 0) { ends = Math.max(room.ends_at || now, now) + extra * 60e3; closed = 0; }
      else if (extra < 0 && room.ends_at) ends = Math.max(now, room.ends_at + extra * 60e3);
    }
    if (typeof b.closed === 'boolean') closed = b.closed ? 1 : 0;
    // галочки ведущего: зрители видят перемены при следующем опросе (раз в пару секунд)
    const flag = (v, cur) => (typeof v === 'boolean' ? (v ? 1 : 0) : cur);
    await env.DB.prepare('UPDATE lot_rooms SET per_user = ?, title = ?, ends_at = ?, closed = ?, edit_own = ?, uniq = ?, fuzzy = ?, ver = ver + 1 WHERE id = ?')
      .bind(b.perUser !== undefined ? lotLimit(b.perUser) : room.per_user, b.title !== undefined ? lotTitle(b.title) : room.title, ends, closed, flag(b.editOwn, room.edit_own), flag(b.uniq, room.uniq), flag(b.fuzzy, room.fuzzy), arg).run();
    await pokeRoom(env, arg, 'room');
    return lotAnswer(env, arg, me, null, request);
  },
  // зритель убирает свой лот или меняет его на другой — только если ведущий разрешил, пока сбор открыт и лот ещё не вылетел
  async 'DELETE /lots/:code/:lot'({ env, request, me, arg }) {
    if (burst('lotedit:' + me.id, 40, 60e3)) return tooMany(1);
    const g = await lotEditable(env, arg[0], arg[1], me);
    if (g.res) return g.res;
    const gl = levelsOn(env) ? await env.DB.prepare('SELECT user_id FROM lots WHERE room_id = ? AND id = ?').bind(arg[0], arg[1]).first() : null;
    await env.DB.batch([env.DB.prepare('DELETE FROM lots WHERE room_id = ? AND id = ?').bind(arg[0], arg[1]), env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg[0])]);
    if (gl) await lvRevokeMany(env, gl.user_id, [{ kind: 'lot_add', ref: arg[1] }]);
    await pokeRoom(env, arg[0], 'lots');
    return lotAnswer(env, arg[0], me, null, request);
  },
  // ведущий убрал лоты со своего колеса: из сбора они удаляются совсем — у зрителей пропадают без следа,
  // а место в лимите зрителя освобождается. Ведущему можно и после конца сбора
  // Админ (с открытым входом в админку) может то же самое в любом сборе.
  // names — строки, которые зрители видят как «Ведущий»: названия с колеса ведущего, которых нет среди лотов.
  // Они убираются из последнего снимка колеса; если вкладка ведущего открыта и это его участник, она пришлёт его снова
  async 'POST /lots/:code/drop'({ env, request, me, arg }) {
    if (burst('lotdrop:' + me.id, 60, 60e3)) return tooMany(1);
    const room = await env.DB.prepare('SELECT owner_id, live FROM lot_rooms WHERE id = ?').bind(arg).first();
    if (!room) return fail(404, 'Такого сбора нет.');
    const admin = room.owner_id !== me.id;
    if (admin && !(await adminActive(env, request, me))) return fail(404, 'Такого сбора нет.');
    const b = await readBody(request);
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^[0-9a-f]{16}$/.test(x)))].slice(0, MAX_LOTS);
    const names = new Set((Array.isArray(b.names) ? b.names : []).slice(0, MAX_LOTS).map((x) => clip(x, LOT_NAME).toLowerCase()).filter(Boolean));
    const idSet = new Set(ids), lotNames = new Set();
    let ordered = [];
    if (ids.length) {
      ({ results: ordered } = await env.DB.prepare('SELECT id, name FROM lots WHERE room_id = ? ORDER BY created_at').bind(arg).all());
      ordered.filter((x) => idSet.has(x.id)).forEach((x) => lotNames.add(String(x.name).toLowerCase()));
      // сначала сами лоты: прокрутка, которую начнут после этого (liveLots), их уже не возьмёт
      await env.DB.batch([...ids.map((id) => env.DB.prepare('DELETE FROM lots WHERE room_id = ? AND id = ?').bind(arg, id)), env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg)]);
    }
    // удалённые лоты уходят и с колеса в снимке: сектор с id лота — по id, сектор старого снимка без id — по названию.
    // Снимок — через liveTx, как везде: запись не затрёт прокрутку или её итог, которые в это время записала комната.
    // Пока колесо крутится, сектора не трогаем (стрелка должна встать туда, куда целилась прокрутка) — их обновит её итог
    let edited = false;
    if ((names.size || lotNames.size) && room.live) {
      const low = (n) => String(n).toLowerCase();
      const r = await liveTx(env, arg, (live) => {
        // забранных ведущим лотов стало меньше: иначе следующий новый лот посчитался бы уже забранным
        if (lotNames.size) {
          const was = lotsSeen(live, ordered);
          live.seen = Math.max(0, was.filter((x) => !idSet.has(x.id)).length);
          if (Array.isArray(live.ids)) live.ids = live.ids.filter((x) => !idSet.has(x));
        }
        if (!liveBusy(live, Date.now())) {
          const gone = (x) => (x.l ? idSet.has(x.l) || names.has(low(x.n)) : names.has(low(x.n)) || lotNames.has(low(x.n)));
          const keep = (Array.isArray(live.segs) ? live.segs : []).filter((x) => x && !gone(x));
          const sum = keep.reduce((a, x) => a + (+x.p || 0), 0);
          live.segs = keep.map((x) => ({ ...x, p: sum > 0 ? (+x.p || 0) / sum : 1 / keep.length }));
        }
        // и из вылетевших: по id (outIds идёт парой с out — при повторах второй «Hades» остаётся), у старых снимков — по названию
        const out = Array.isArray(live.out) ? live.out : [];
        const pair = Array.isArray(live.outIds) && live.outIds.length === out.length ? live.outIds : null;
        const drop = (n, i) => names.has(low(n)) || (pair ? idSet.has(pair[i]) : lotNames.has(low(n)));
        if (pair) live.outIds = pair.filter((_, i) => !drop(out[i], i));
        live.out = out.filter((n, i) => !drop(n, i));
        return { live };
      });
      edited = !r.err && !r.big;
      // лоты уже удалены — снимок подтянется следующей записью; без лотов (только строки «Ведущий») — говорим, что не вышло
      if (!edited && !ids.length) return r.err ? fail(...r.err) : fail(413, 'Слишком много лотов на колесе.');
      if (edited && !ids.length) await env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg).run();
    }
    if (admin && (ids.length || edited)) await adminLog(env, request, me, `lots ${arg}: removed ${ids.length} lots${names.size ? ', ' + names.size + ' host names' : ''}`, true);
    await pokeRoom(env, arg, 'lots');
    return lotAnswer(env, arg, me, null, request);
  },
  async 'PUT /lots/:code/:lot'({ env, request, me, arg }) {
    if (burst('lotedit:' + me.id, 40, 60e3)) return tooMany(1);
    const g = await lotEditable(env, arg[0], arg[1], me);
    if (g.res) return g.res;
    const { room } = g;
    let lot;
    try { lot = await lotItem(room.kind, await readBody(request)); }
    catch (e) { return fail(502, 'Поиск сейчас не отвечает, попробуй ещё раз.'); }
    if (lot.error) return fail(lot.status || 400, lot.error);
    // тот же лот («заменить» на него же) не считается повтором, остальные — считаются
    const { results: all } = await env.DB.prepare('SELECT id, user_id, name, ref FROM lots WHERE room_id = ? ORDER BY created_at').bind(arg[0]).all();
    // свой заменяемый лот не трогаем, даже если он считается убранным
    const kept = await dropGone(env, room, all.filter((x) => x.id !== arg[1]), lot, me);
    const have = [...kept, ...all.filter((x) => x.id === arg[1])];
    const others = have.filter((x) => x.id !== arg[1]);
    let ref = lot.ref;
    if (room.uniq) {
      const twin = lotTwin(room, [...others.map((x) => x.name), ...liveNames(room).filter((n) => lotKey(n) !== lotKey(g.lot.name))], lot.name);
      if (twin) return fail(409, lotKey(twin) === lotKey(lot.name) ? 'Это уже добавили.' : `Похоже на «${twin}», которое уже есть. Одна игра — один лот.`);
    } else if (others.some((x) => x.ref === ref)) ref = ref + '~' + randHex(3);
    try { await env.DB.prepare('UPDATE lots SET ref = ?, name = ?, img = ?, link = ? WHERE room_id = ? AND id = ?').bind(ref, lot.name, lot.img, lot.link, arg[0], arg[1]).run(); }
    catch (e) { return fail(409, 'Это уже добавили.'); }
    await env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(arg[0]).run();
    await pokeRoom(env, arg[0], 'lots');
    return lotAnswer(env, arg[0], me, null, request);
  },
  async 'DELETE /lots/:code'({ env, me, arg }) {
    const room = await env.DB.prepare('SELECT 1 FROM lot_rooms WHERE id = ? AND owner_id = ?').bind(arg, me.id).first();
    if (!room) return fail(404, 'Такого сбора нет.');
    await ensureChat(env);
    await env.DB.batch([env.DB.prepare('DELETE FROM lots WHERE room_id = ?').bind(arg), env.DB.prepare('DELETE FROM lot_rooms WHERE id = ?').bind(arg), chatDrop(env, 'lots', arg)]);
    await pokeRoom(env, arg, 'gone');
    await chatGone(env, 'lots', arg); // чат сбора: читателям — «комнаты больше нет»
    return json({ ok: true });
  },
  // что сейчас на колесе у ведущего: зрители рисуют то же самое
  async 'GET /lots/:code/hub'({ env, request, arg }) {
    if (burst('lothubget:' + netOf(clientIp(request)), 240, 60e3)) return new Response(null, { status: 429 });
    const room = await env.DB.prepare('SELECT r.owner_id, r.live, u.banned FROM lot_rooms r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?').bind(arg).first();
    if (!room || room.banned) return new Response(null, { status: 404 });
    let own = '';
    try { own = (JSON.parse(room.live || 'null') || {}).hubOwn; } catch (e) {}
    if (!own) return new Response(null, { status: 404 });
    const row = await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${room.owner_id}:lothub`).first();
    const m = row && /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(row.data);
    if (!m) return new Response(null, { status: 404 });
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  },
  // снимок колеса от ведущего: только то, что видно на его пульте (лоты на колесе, картинка в центре, музыка, обложки).
  // Прокрутку, вылеты и победителя пишет сервер (POST /lots/:code/spin), их отсюда не поменять.
  // reset — «Вернуть всех», auto: false — остановить «до победителя» (ведущий или админ).
  async 'PUT /lots/:code/live'({ env, request, me, arg }) {
    if (burst('lotlive:' + me.id, 240, 60e3)) return tooMany(1);
    const b = await readBody(request);
    // вкладка ведущего со старой страницей (до прокрутки на сервере) шлёт свою прокрутку и вылеты: сервер их не берёт, и колесо
    // крутилось бы только у неё; страница до v: 3 ставила на колесо и лоты под вето «Вечера с друзьями».
    // Нынешняя страница шлёт v: 3, старой отвечаем «обнови страницу» — она покажет это ведущему
    if (b.v !== LIVE_CLIENT) return fail(409, 'Сайт обновился — обнови страницу, тогда колесо увидят все.');
    let isOwner = false, isAdmin = null, refused = '';
    const r = await liveTx(env, arg, async (live, room) => {
      refused = '';
      isOwner = room.owner_id === me.id;
      if (isAdmin === null) isAdmin = !!(adminCandidate(me, env) && (await adminActive(env, request, me)));
      if (!isOwner && !isAdmin) return { err: [403, 'Недостаточно прав.'] };
      const clean = cleanLive(b), now = Date.now();
      // «Вернуть всех» посреди прокрутки не выйдет, но остальное из того же запроса (картинка, музыка, обложки) применяется
      if (b.reset === true) { const x = resetLive(live, now); if (x.err) refused = x.err[1]; }
      if (b.auto === false) stopAuto(live);
      if (isOwner) {
        for (const k of LIVE_OWNER) if (b[k] !== undefined && clean[k] !== undefined) live[k] = clean[k];
        // пока колесо крутится, сектора те же, что в начале прокрутки: иначе стрелка остановится не там
        if (Array.isArray(b.segs) && !liveBusy(live, now)) live.segs = clean.segs.map((x) => ({ ...x, p: 1 / clean.segs.length }));
      }
      if (isAdmin) {
        // по названиям — старые вкладки, по id лота — нынешний пульт (повторы с одним названием — разные лоты)
        if (Array.isArray(b.keep)) live.keep = clean.keep;
        if (Array.isArray(b.kick)) live.kick = clean.kick;
        if (Array.isArray(b.keepIds)) live.keepIds = clean.keepIds;
        if (Array.isArray(b.kickIds)) live.kickIds = clean.kickIds;
      }
      return { live };
    });
    if (r.err) return fail(...r.err);
    if (r.big) return fail(413, 'Слишком много лотов на колесе.');
    if (isAdmin && !isOwner && ['keep', 'kick', 'keepIds', 'kickIds'].some((k) => Array.isArray(b[k]))) await adminLog(env, request, me, `lots ${arg}: keep ${(r.live.keepIds || []).length + (r.live.keep || []).length}, kick ${(r.live.kickIds || []).length + (r.live.kick || []).length}`, true);
    await pokeRoom(env, arg, 'live');
    return json(refused ? { ok: true, refused } : { ok: true });
  },
  // прокрутка: цель выбирает сервер, всем уходит одна и та же прокрутка.
  // Вылет и победу после остановки тоже записывает сервер: комната лотов (Durable Object) — по будильнику,
  // а без неё — первый же запрос к сбору, от ведущего или зрителя. auto: true — «до победителя», следующие прокрутки
  // сервер начинает сам, вкладка ведущего для этого не нужна
  async 'POST /lots/:code/spin'({ env, request, me, arg }) {
    if (burst('lotspin:' + me.id, 30, 60e3)) return tooMany(1);
    const b = await readBody(request);
    let allowed = null;
    const r = await liveTx(env, arg, async (live, room) => {
      if (allowed === null) allowed = room.owner_id === me.id || !!(adminCandidate(me, env) && (await adminActive(env, request, me)));
      if (!allowed) return { err: [403, 'Недостаточно прав.'] };
      return spinLive(live, await liveLots(env, arg), b.mode, b.dur, Date.now(), b.auto === true, rtOn(env) ? LIVE_LEAD_RT : LIVE_LEAD);
    });
    if (r.err) return fail(...r.err);
    if (r.big) return fail(413, 'Слишком много лотов на колесе.');
    await pokeRoom(env, arg, 'live');
    return lotAnswer(env, arg, me, null, request);
  },
  // колесо вживую: WebSocket к комнате лотов (Durable Object в Worker'е casualhub-rt). Смотреть может любой со ссылкой.
  // Токен браузер передаёт в подпротоколе (заголовок Authorization у WebSocket не поставить): ['casualhub', 'bearer.<токен>'].
  // Роль решает этот маршрут, комната ей доверяет: она доступна только через привязку, не из интернета
  async 'GET /lots/:code/ws'({ env, request, arg }) {
    if (!rtOn(env)) return fail(404, 'Нет такого адреса.');
    if ((request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Нужен WebSocket.');
    if (burst('lotws:' + netOf(clientIp(request)), 120, 60e3)) return tooMany(1);
    const room = await env.DB.prepare('SELECT r.owner_id, u.banned FROM lot_rooms r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?').bind(arg).first();
    if (!room || room.banned) return fail(404, 'Такого сбора нет.');
    const protos = (request.headers.get('sec-websocket-protocol') || '').split(',').map((x) => x.trim());
    const bearer = protos.find((x) => /^bearer\.[0-9a-f]{64}$/.test(x));
    let me = null;
    let th = '';
    if (bearer) {
      const token = bearer.slice(7);
      try { me = await currentUser(env, request, token); } catch (e) {}
      if (me && me.banned) me = null;
      if (me) th = await sha256(token); // комната перепроверяет по нему сеанс перед командами пульта
      if (me && adminCandidate(me, env) && (await adminActive(env, request, me, token))) me.rtRole = 'admin';
    }
    const role = me ? me.rtRole || (room.owner_id === me.id ? 'host' : 'viewer') : 'viewer';
    const headers = new Headers({ upgrade: 'websocket', 'x-rt-code': arg, 'x-rt-role': role, 'x-rt-uid': me ? me.id : '', 'x-rt-th': th, 'x-rt-ip': clientIp(request), 'x-rt-proto': protos.includes('casualhub') ? 'casualhub' : '' });
    for (const k of ['sec-websocket-key', 'sec-websocket-version', 'sec-websocket-extensions']) { const v = request.headers.get(k); if (v) headers.set(k, v); }
    return rtRoom(env, arg).fetch('https://rt/ws', { headers });
  },
  // поиск треков и альбомов по названию: только лицензионные каталоги, где исполнители настоящие
  async 'GET /music/search'({ env, request, me }) {
    if (burst('msearch:' + me.id, 40, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    const q = (sp.get('q') || '').trim().slice(0, 100);
    if (q.length < 2) return json({ items: [] });
    return json({ items: await musicSearch(env, q, sp.get('kind') === 'album') });
  },
  // «Разбор альбома»: треклист с отрывками (functions/_lib/album.js)
  async 'GET /music/album'({ request, me }) {
    if (burst('malbum:' + me.id, 30, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    const a = await albumTracks({ src: sp.get('src'), link: sp.get('link'), artist: sp.get('artist'), title: sp.get('title') }).catch(() => null);
    return json({ album: a });
  },
  // отрывок одного трека: синглы и треки из оценок можно послушать прямо в Мнении
  async 'GET /music/track'({ request, me }) {
    if (burst('mtrack:' + me.id, 40, 60e3)) return tooMany(1);
    const sp = new URL(request.url).searchParams;
    return json({ track: await trackPreview({ link: sp.get('link'), artist: sp.get('artist'), title: sp.get('title') }).catch(() => null) });
  },
  // тот же альбом, разобранный друзьями: их баллы по номерам треков
  async 'GET /music/album-friends'({ env, request, me }) {
    if (burst('malbumf:' + me.id, 30, 60e3)) return tooMany(1);
    const name = String(new URL(request.url).searchParams.get('name') || '').slice(0, 160);
    return json({ items: await friendsAlbum(env, me, name) });
  },
  // ---------- реакции: друг ставит 🔥 / 💀 / «не согласен» и может оставить короткий комментарий ----------
  async 'PUT /react/:uid/:rid'({ env, request, me, arg, waitUntil }) {
    const [uid, rid] = arg;
    if (uid === me.id) return fail(400, 'На свои оценки реакции не ставятся.');
    if (!(await canSee(env, me, uid))) return fail(403, 'Реагировать можно только на оценки друзей.');
    const wait = await overLimit(env, 'react:' + me.id, 'react');
    if (wait) return tooMany(wait);
    await hit(env, 'react:' + me.id, 'react');
    const body = await readBody(request);
    const emoji = REACTIONS.includes(body.emoji) ? body.emoji : null;
    const text = String(body.text || '').replace(SPOOF_RE, '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!emoji && !text) {
      await env.DB.prepare('DELETE FROM reactions WHERE owner_id = ? AND rid = ? AND from_id = ?').bind(uid, rid, me.id).run();
      await lvRevokeMany(env, me.id, [{ kind: 'react', ref: `${uid}:${rid}` }]);
      await lvRevokeMany(env, uid, [{ kind: 'got_react', ref: `${me.id}:${rid}` }]);
      return json({ ok: true, removed: true });
    }
    // реакция — только на то, что у друга есть и видно ему: иначе скрипт ставил бы реакции на выдуманные id
    // и собирал за них опыт и достижения
    if (!(await reactTarget(env, uid, rid))) return fail(404, rid.startsWith('t.') ? 'Нет такого тир-листа.' : 'Нет такой оценки.');
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO reactions (owner_id, rid, from_id, emoji, text, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, rid, from_id) DO UPDATE SET emoji = excluded.emoji, text = excluded.text, at = excluded.at'
    ).bind(uid, rid, me.id, emoji, text || null, now).run();
    await later(waitUntil, pokePresence(env, { what: 'notify', to: uid, n: { kind: 'react', from: pubUser(me), rid, emoji, text } }));
    if (uid !== me.id) tgLater(env, request, uid, 'react', { from: pubUser(me), emoji, text });
    if (levelsOn(env)) {
      const [nope, tr] = await env.DB.batch([
        env.DB.prepare("SELECT COUNT(*) AS n FROM reactions WHERE from_id = ? AND emoji = 'nope'").bind(me.id),
        env.DB.prepare('SELECT COUNT(*) AS n FROM reactions WHERE owner_id = ? AND rid = ?').bind(uid, rid),
      ]);
      const cnt = (r) => +((r.results || [])[0] || {}).n || 0;
      await lvGive(env, request, me, me.id, [{ kind: 'react', ref: `${uid}:${rid}`, peer: uid }], { metrics: { nope: cnt(nope) } });
      await lvGive(env, request, me, uid, [{ kind: 'got_react', ref: `${me.id}:${rid}`, peer: me.id }], { metrics: /^t\./.test(rid) ? { tierReacts: cnt(tr) } : {} });
    }
    return json({ ok: true, at: now });
  },
  // все реакции на оценки человека: видят он сам и его друзья
  async 'GET /reacts/:id'({ env, request, me, arg }) {
    const seen = await canSee(env, me, arg);
    if (!seen && !(await adminActiveCached(env, request, me))) return fail(403, 'Реакции видны только друзьям.');
    const { results } = await env.DB.prepare(
      'SELECT r.rid, r.from_id, u.username, u.uname, r.emoji, r.text, r.at FROM reactions r JOIN users u ON u.id = r.from_id WHERE r.owner_id = ? ORDER BY r.at DESC LIMIT 2000'
    ).bind(arg).all();
    // другу — без реакций на то, что ему не видно (оценки «только я», закрытые тир-листы); хозяину и админу — все
    const hide = seen && arg !== me.id ? await hiddenReacts(env, arg) : null;
    return json({ items: results.filter((x) => !hide || !hide.has(x.rid)).map((x) => ({ rid: x.rid, from: { id: x.from_id, username: x.username, handle: x.uname }, emoji: x.emoji || null, text: x.text || '', at: x.at })) });
  },

  // ---------- ссылки на отзыв ----------
  // Ссылка открывает оценку всем, у кого она есть, без входа. Код случайный (12 знаков), угадать нельзя;
  // хозяин может закрыть ссылку, а удалённая оценка по ссылке больше не показывается.
  async 'POST /share'({ env, request, me }) {
    if (burst('share:' + me.id, 30, 600e3)) return tooMany(10);
    const { rid } = await readBody(request);
    if (typeof rid !== 'string' || !RID_RE.test(rid)) return fail(400, 'Нет такой оценки.');
    const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first());
    const r = s.ratings.find((x) => x && x.id === rid && !x.example);
    if (!r) return fail(404, 'Оценка ещё не дошла до сервера. Подожди пару секунд и попробуй снова.');
    if (r.vis === 'private') return fail(403, 'Эту оценку видишь только ты. Чтобы поделиться ссылкой, открой её друзьям или всем.');
    const had = await env.DB.prepare('SELECT id FROM shares WHERE owner_id = ? AND rid = ?').bind(me.id, rid).first();
    if (had) return json({ id: had.id });
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares WHERE owner_id = ?').bind(me.id).first();
    if (c && c.n >= 500) return fail(413, 'Слишком много открытых ссылок. Закрой старые.');
    const id = shareId();
    await env.DB.prepare('INSERT INTO shares (id, owner_id, rid, created_at) VALUES (?, ?, ?, ?)').bind(id, me.id, rid, Date.now()).run();
    return json({ id });
  },
  async 'GET /shares'({ env, me }) {
    const { results } = await env.DB.prepare('SELECT id, rid FROM shares WHERE owner_id = ? LIMIT 500').bind(me.id).all();
    return json({ items: results });
  },
  async 'DELETE /share/:id'({ env, me, arg }) {
    await env.DB.prepare('DELETE FROM shares WHERE id = ? AND owner_id = ?').bind(arg, me.id).run();
    return json({ ok: true });
  },
  // картинка отзыва (для страницы /r/<код> и превью в чатах): только если ссылка есть и оценка жива
  async 'GET /share/:id/img'({ env, request, arg }) {
    if (burst('shareimg:' + netOf(clientIp(request)), 240, 60e3)) return new Response(null, { status: 429 });
    const sh = await env.DB.prepare('SELECT s.owner_id, s.rid, u.banned FROM shares s LEFT JOIN users u ON u.id = s.owner_id WHERE s.id = ?').bind(arg).first();
    if (!sh || sh.banned) return new Response(null, { status: 404 });
    let row, cache = 'public, max-age=600';
    // то же, что страница /r/<код> (functions/r/[id].js): ставшее «только я» по ссылке не открывается — и картинка тоже
    if (sh.rid.startsWith('t.')) {
      // картинка тир-листа: отдаём только те, что есть в этом тир-листе
      const k = new URL(request.url).searchParams.get('k') || '';
      const tl = await env.DB.prepare('SELECT data, private FROM tierlists WHERE user_id = ? AND id = ?').bind(sh.owner_id, sh.rid.slice(2)).first();
      if (!tl || tl.data == null || tl.private || !tierImgs(JSON.parse(tl.data)).includes(k)) return new Response(null, { status: 404 });
      row = await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${sh.owner_id}:${k}`).first();
    } else if (sh.rid.startsWith('c.')) {
      // обложка из подборки: ?i — место в списке, и только если collectionView эту оценку показывает
      const i = new URL(request.url).searchParams.get('i');
      const view = await sharedCollection(env, sh.owner_id, sh.rid);
      const it = view && view.items.find((x) => x.rid !== undefined && String(x.i) === i);
      if (!it) return new Response(null, { status: 404 });
      cache = 'no-store'; // оценку могут закрыть в любой момент
      row = (await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${sh.owner_id}:${it.rid}.t`).first())
        || (await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${sh.owner_id}:${it.rid}`).first());
    } else {
      const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(sh.owner_id).first());
      if (!s.ratings.some((r) => r && r.id === sh.rid && !r.example && r.vis !== 'private')) return new Response(null, { status: 404 });
      row = (await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${sh.owner_id}:${sh.rid}.t`).first())
        || (await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${sh.owner_id}:${sh.rid}`).first());
    }
    const m = row && /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(row.data);
    if (!m) return new Response(null, { status: 404 });
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': m[1], 'cache-control': cache, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  },

  // советы «Тебе может понравиться» (functions/_lib/recs.js): подбор долгий, поэтому хранится сутки и пересчитывается, когда меняются любимые оценки
  async 'GET /recs'({ env, request, me }) {
    await recsTable(env);
    const ratings = (readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first()).ratings || []).filter((r) => r && !r.example);
    const sig = seedSig(ratings);
    const row = await env.DB.prepare('SELECT data, sig, at, hidden FROM recs WHERE user_id = ?').bind(me.id).first();
    const hidden = row && row.hidden ? JSON.parse(row.hidden) : [];
    const age = row && row.data ? Date.now() - row.at : Infinity;
    const force = new URL(request.url).searchParams.get('fresh') === '1';
    const fresh = age < 864e5 && (row.sig === sig || age < 1800e3);
    if ((fresh && !force) || burst('recsbuild:' + me.id, force ? 4 : 8, 3600e3)) {
      if (row && row.data) return json(recsView(await recsFriendsNow(env, me.id, JSON.parse(row.data)), hidden, ratings));
      return fail(429, 'Советы скоро будут, попробуй чуть позже.');
    }
    const { results: fr } = await env.DB.prepare(
      "SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AS id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted'"
    ).bind(me.id).all();
    const people = new Map(fr.slice(0, 90).map((x) => [x.id, pubUser(x)]));
    const friends = [];
    if (people.size) {
      const ids = [...people.keys()];
      const { results: shelves } = await env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
      const unsealed = await sealReader(env, me.id, ids);
      for (const sh of shelves) { try { friends.push({ user: people.get(sh.user_id), ratings: unsealed(sh.user_id, readShelf(sh).ratings) }); } catch (e) {} }
    }
    const data = await computeRecs({ ratings, friends, hidden });
    await env.DB.prepare('INSERT INTO recs (user_id, data, sig, at, hidden) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id) DO UPDATE SET data = ?2, sig = ?3, at = ?4')
      .bind(me.id, JSON.stringify(data), sig, data.at, JSON.stringify(hidden)).run();
    return json(recsView(data, hidden, ratings));
  },
  // «Не интересно»: совет больше не показывается
  async 'POST /recs/hide'({ env, request, me }) {
    const { key } = await readBody(request);
    if (typeof key !== 'string' || !/^[\p{L}\p{N}:._-]{1,200}$/u.test(key)) return fail(400, 'Нет такого совета.');
    await recsTable(env);
    const row = await env.DB.prepare('SELECT hidden FROM recs WHERE user_id = ?').bind(me.id).first();
    const hidden = row && row.hidden ? JSON.parse(row.hidden) : [];
    if (!hidden.includes(key)) hidden.push(key);
    await env.DB.prepare('INSERT INTO recs (user_id, data, sig, at, hidden) VALUES (?1, NULL, NULL, 0, ?2) ON CONFLICT(user_id) DO UPDATE SET hidden = ?2')
      .bind(me.id, JSON.stringify(hidden.slice(-500))).run();
    return json({ ok: true });
  },

  // рейтинг IMDb у фильмов (functions/_lib/imdb.js): виден всем, даже без входа; OMDb отвечает по ключу OMDB_KEY.
  // Гостю — только то, что уже в базе: ищут и спрашивают OMDb (1000 запросов в сутки на весь сайт) только вошедшие
  async 'POST /imdb'({ env, request }) {
    if (burst('imdb:' + netOf(clientIp(request)), 40, 60e3)) return tooMany(1);
    let me = null;
    try { me = await currentUser(env, request); } catch (e) {}
    if (me && me.banned) me = null;
    if (me && burst('imdb-u:' + me.id, 40, 60e3)) return tooMany(1);
    const { items } = await readBody(request);
    if (!Array.isArray(items)) return fail(400, 'Нужен список фильмов.');
    // ?why=1 — причины сбоев поиска (для проверки)
    const why = new URL(request.url).searchParams.get('why') ? {} : null;
    return json({ items: await imdbLookup(env, items, why, { cacheOnly: !me }), on: !!env.OMDB_KEY, ...(why ? { why } : {}) });
  },

  // лента: свежие оценки друзей
  async 'GET /feed'({ env, me }) {
    const { results: fr } = await env.DB.prepare(
      "SELECT CASE WHEN f.a = ?1 THEN f.b ELSE f.a END AS id, u.username, u.uname FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0"
    ).bind(me.id).all();
    if (!fr.length) return json({ friends: 0, items: [] });
    const ids = fr.slice(0, 90).map((x) => x.id);
    const people = new Map(fr.map((x) => [x.id, pubUser(x)]));
    const marks = ids.map(() => '?').join(',');
    const items = [];
    // одной пачкой; печати читаются после полок, чтобы запечатанное между двумя чтениями не проскочило открытым
    const [shelves, rx, mineRx, tl, myTl, mineCm] = (await env.DB.batch([
      env.DB.prepare(`SELECT user_id, data FROM shelves WHERE user_id IN (${marks})`).bind(...ids),
      // реакции на оценки друзей
      env.DB.prepare(`SELECT owner_id, rid, emoji, text FROM reactions WHERE owner_id IN (${marks})`).bind(...ids),
      // друзья отреагировали на мои оценки
      env.DB.prepare(`SELECT rid, from_id, emoji, text, at FROM reactions WHERE owner_id = ? AND from_id IN (${marks}) ORDER BY at DESC LIMIT 15`).bind(me.id, ...ids),
      // тир-листы друзей и мои (названия для того, что под ними написали)
      env.DB.prepare(`SELECT user_id, id, meta, at FROM tierlists WHERE user_id IN (${marks}) AND data IS NOT NULL AND private = 0 ORDER BY at DESC LIMIT 10`).bind(...ids),
      env.DB.prepare('SELECT id, meta FROM tierlists WHERE user_id = ? AND data IS NOT NULL').bind(me.id),
      // друзья написали мне: на стене профиля или под моей оценкой
      env.DB.prepare(`SELECT target, from_id, text, at FROM comments WHERE owner_id = ? AND from_id IN (${marks}) ORDER BY at DESC LIMIT 15`).bind(me.id, ...ids),
    ])).map((x) => x.results || []);
    // моя полка нужна только за названиями — читается не больше раза
    const myNames = mineRx.length || mineCm.length
      ? new Map(readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first()).ratings.map((r) => [r.id, r.name]))
      : new Map();
    const unsealed = await sealReader(env, me.id, ids);
    for (const sh of shelves) {
      let list = [];
      try { list = unsealed(sh.user_id, readShelf(sh).ratings); } catch (e) { continue; }
      // дата из будущего не держит оценку наверху ленты
      list.map((r) => ({ r, at: Math.min(stampOf(r), Date.now()) })).sort((a, b) => b.at - a.at).slice(0, 15).forEach(({ r, at }) => {
        if (!r || !r.name || !at || r.vis === 'private') return;
        items.push({
          kind: 'rating', at, user: people.get(sh.user_id),
          rating: { id: clip(r.id, 120), name: clip(r.name, 120), total: numOrNull(r.total), cat: clip(r.catLabel, 80), status: clip(r.status, 60), fav: !!r.fav, sealed: r.sealed, photo: r.photo && (r.photo.remote || r.photo.url) ? { remote: !!r.photo.remote, url: typeof r.photo.url === 'string' && SAFE_URL.test(r.photo.url) ? r.photo.url : '' } : null, edited: !!(r.updatedAt && r.createdAt && stampOf({ updatedAt: r.updatedAt }) - stampOf({ createdAt: r.createdAt }) > 60e3) },
        });
      });
    }
    // реакции на эти оценки друзей: счётчики у строк ленты
    const rids = items.filter((x) => x.kind === 'rating').map((x) => x.user.id + ':' + x.rating.id);
    if (rids.length) {
      const sum = new Map();
      for (const x of rx) {
        const k = x.owner_id + ':' + x.rid;
        const o = sum.get(k) || Object.fromEntries(REACTIONS.map((r) => [r, 0]).concat([['text', 0]]));
        if (x.emoji && o[x.emoji] != null) o[x.emoji]++;
        if (x.text) o.text++;
        sum.set(k, o);
      }
      items.forEach((x) => { if (x.kind === 'rating') { const o = sum.get(x.user.id + ':' + x.rating.id); if (o) x.reacts = o; } });
    }
    for (const x of mineRx) {
      if (!myNames.has(x.rid)) continue;
      items.push({ kind: 'react', at: x.at, user: people.get(x.from_id), react: { rid: x.rid, name: String(myNames.get(x.rid)).slice(0, 120), emoji: x.emoji || null, text: x.text || '' } });
    }
    // тир-листы друзей и то, что друзья написали под моими
    for (const x of tl) {
      try { const m = JSON.parse(x.meta); items.push({ kind: 'tier', at: x.at, user: people.get(x.user_id), tier: { id: x.id, title: clip(m.title, 120), count: +m.count || 0 } }); } catch (e) {}
    }
    const tierName = new Map();
    for (const x of myTl) { try { tierName.set(x.id, clip(JSON.parse(x.meta).title, 120) || 'Без названия'); } catch (e) {} }
    for (const x of mineRx) {
      if (!x.rid.startsWith('t.') || !tierName.has(x.rid.slice(2))) continue;
      items.push({ kind: 'react', at: x.at, user: people.get(x.from_id), react: { rid: x.rid, tier: x.rid.slice(2), name: tierName.get(x.rid.slice(2)), emoji: x.emoji || null, text: x.text || '' } });
    }
    for (const x of mineCm) {
      if (x.target.startsWith('t.')) {
        const t = x.target.slice(2);
        if (tierName.has(t)) items.push({ kind: 'comment', at: x.at, user: people.get(x.from_id), comment: { rid: null, tier: t, name: tierName.get(t), text: String(x.text).slice(0, 200) } });
        continue;
      }
      const rid = x.target === 'wall' ? null : x.target.slice(2);
      if (rid && !myNames.has(rid)) continue;
      items.push({ kind: 'comment', at: x.at, user: people.get(x.from_id), comment: { rid, name: rid ? String(myNames.get(rid)).slice(0, 120) : '', text: String(x.text).slice(0, 200) } });
    }
    items.sort((a, b) => b.at - a.at);
    return json({ friends: fr.length, items: items.slice(0, 40) });
  },

  // ---------- комментарии: стена профиля («wall») и ветка под оценкой («r.<id оценки>»); видят хозяин и его друзья ----------
  // реакции и комментарии друзей на моё: новые сверху, свои и от заблокированных не берём, под удалённым — тоже
  // ?count=1 — только цифра для кнопки, одним COUNT: полку не читаем, поэтому удалённая оценка числится, пока не открыли окно
  async 'GET /activity'({ env, request, me }) {
    // первый заход: прочитанным считаем всё старше недели, а не показываем всю историю новой
    let row = await env.DB.prepare('SELECT at FROM activity_seen WHERE user_id = ?').bind(me.id).first();
    if (!row) {
      row = { at: Date.now() - 7 * 86400e3 };
      await env.DB.prepare('INSERT OR IGNORE INTO activity_seen (user_id, at) VALUES (?, ?)').bind(me.id, row.at).run();
    }
    const seen = row.at;
    // только принятые друзья и не заблокированные
    const from = `FROM (
         SELECT 'react' AS kind, CASE WHEN substr(rid, 1, 2) = 't.' THEN rid ELSE 'r.' || rid END AS target, from_id, emoji, text, at FROM reactions WHERE owner_id = ?1 AND from_id <> ?1
         UNION ALL SELECT 'comment', target, from_id, NULL, text, at FROM comments WHERE owner_id = ?1 AND from_id <> ?1
         UNION ALL SELECT 'advice', 'a.' || rid, from_id, NULL, NULL, at FROM advice WHERE to_id = ?1
       ) x JOIN users u ON u.id = x.from_id AND COALESCE(u.banned, 0) = 0
       JOIN friendships f ON f.status = 'accepted' AND ((f.a = ?1 AND f.b = x.from_id) OR (f.a = x.from_id AND f.b = ?1))`;
    // личные сообщения читаются в своём окне (/dm.js), но цифра на кнопке «Друзья» — общая
    const letters = Object.values(await dmUnread(env, me.id)).reduce((s, n) => s + n, 0);
    if (new URL(request.url).searchParams.get('count')) {
      const c = await env.DB.prepare(`SELECT COUNT(*) AS n ${from} WHERE x.at > ?2`).bind(me.id, seen).first();
      return json({ unread: c.n + letters });
    }
    const { results } = await env.DB.prepare(`SELECT x.kind, x.target, x.emoji, x.text, x.at, x.from_id, u.username, u.uname ${from} ORDER BY x.at DESC LIMIT 200`).bind(me.id).all();
    const names = new Map([['wall', '']]);
    if (results.length) {
      const shelf = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(me.id).first());
      for (const r of shelf.ratings) if (r && r.id) names.set('r.' + r.id, String(r.name || '').slice(0, 80));
      const tiers = await env.DB.prepare('SELECT id, meta FROM tierlists WHERE user_id = ? AND data IS NOT NULL').bind(me.id).all();
      for (const t of tiers.results || []) {
        let title = '';
        try { title = String(JSON.parse(t.meta).title || '').slice(0, 80); } catch (e) {}
        names.set('t.' + t.id, title);
      }
    }
    // совет — это оценка друга, а не моя: название берём из его полки
    const advised = await adviceRatings(env, results.filter((x) => x.kind === 'advice').map((x) => x.from_id));
    const adviceOf = (x) => advised.get(x.from_id + '.' + x.target.slice(2));
    const live = results.filter((x) => (x.kind === 'advice' ? adviceOf(x) : names.has(x.target)));
    return json({
      items: live.slice(0, 30).map((x) => ({
        kind: x.kind, from: { id: x.from_id, username: x.username, handle: x.uname || '' },
        target: x.kind === 'advice' ? 'a.' + x.from_id : x.target, name: x.kind === 'advice' ? adviceOf(x).name : names.get(x.target), emoji: x.emoji || '', text: x.text || '', at: x.at, new: x.at > seen,
      })),
      unread: live.filter((x) => x.at > seen).length + letters,
      // до какого времени отметить прочитанным: вместе с удалёнными целями, иначе счётчик COUNT не обнулится
      upto: results.length && results[0].at > seen ? results[0].at : 0,
    });
  },
  // at — самое позднее из показанного: пришедшее, пока окно открывалось, остаётся новым
  async 'POST /activity/seen'({ env, request, me }) {
    const body = await readBody(request);
    const at = Math.min(Date.now(), +body.at || Date.now());
    await env.DB.prepare('INSERT INTO activity_seen (user_id, at) VALUES (?1, ?2) ON CONFLICT(user_id) DO UPDATE SET at = MAX(at, ?2)').bind(me.id, at).run();
    return json({ ok: true });
  },
  async 'GET /comments/:uid/:target'({ env, request, me, arg }) {
    const [uid, target] = arg;
    const seen = await canSee(env, me, uid);
    if (!seen && !(await adminActiveCached(env, request, me))) return fail(403, 'Комментарии видны только друзьям.');
    // ветка под тем, что другу уже не видно (стало «только я», скрыто) — как пустая; админ читает всё
    if (seen && uid !== me.id && !(await talkOpen(env, uid, target))) return json({ items: [] });
    const { results } = await env.DB.prepare(
      'SELECT c.id, c.from_id, c.text, c.at, c.parent, u.username, u.uname FROM comments c LEFT JOIN users u ON u.id = c.from_id WHERE c.owner_id = ? AND c.target = ? ORDER BY c.at DESC LIMIT 200'
    ).bind(uid, target).all();
    return json({
      items: results.reverse().map((x) => ({
        id: x.id, text: x.text, at: x.at, ...(x.parent ? { parent: x.parent } : {}),
        from: { id: x.from_id, username: x.username || 'удалённый аккаунт', handle: x.uname || '' },
        canDelete: x.from_id === me.id || uid === me.id,
      })),
    });
  },
  async 'POST /comments/:uid/:target'({ env, request, me, arg, waitUntil }) {
    const [uid, target] = arg;
    if (!(await canSee(env, me, uid))) return fail(403, 'Писать можно только себе и друзьям.');
    if (uid !== me.id && !(await talkOpen(env, uid, target))) return fail(404, target.startsWith('t.') ? 'Нет такого тир-листа.' : 'Нет такой оценки.');
    if (burst('cm:' + me.id, 12, 60e3)) return tooMany(1);
    const wait = await overLimit(env, 'cm:' + me.id, 'comment');
    if (wait) return tooMany(wait);
    const body = await readBody(request);
    // переносы строк оставляем (не больше двух подряд), остальное — как в реакциях: без невидимых и «переворачивающих» символов
    const text = String(body.text || '').replace(SPOOF_RE, '').replace(/\r\n?/g, '\n').replace(/[ \t\f\v ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, CM_MAX);
    if (!text) return fail(400, 'Напиши что-нибудь.');
    // ответ: на комментарий этой же ветки; ветка в один уровень — ответ на ответ встаёт под тот же верхний
    let parent = null, replyTo = null;
    if (body.parent) {
      const p = await env.DB.prepare('SELECT id, from_id, parent FROM comments WHERE id = ? AND owner_id = ? AND target = ?').bind(String(body.parent), uid, target).first();
      if (!p) return fail(404, 'Комментарий уже удалён.');
      parent = p.parent || p.id;
      replyTo = p.from_id;
    }
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM comments WHERE owner_id = ?').bind(uid).first();
    if (n && n.n >= 5000) return fail(413, 'У этого профиля слишком много комментариев.');
    await hit(env, 'cm:' + me.id, 'comment');
    const id = randHex(10), now = Date.now();
    await env.DB.prepare('INSERT INTO comments (id, owner_id, target, from_id, text, at, parent) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, uid, target, me.id, text, now, parent).run();
    // уведомляем хозяина и того, кому ответили; второму — только пока ему видна эта страница
    const told = [];
    if (uid !== me.id) told.push([uid, replyTo === uid ? 'reply' : 'comment']);
    if (replyTo && replyTo !== me.id && replyTo !== uid && (await canSee(env, { id: replyTo }, uid)) && (await talkOpen(env, uid, target))) told.push([replyTo, 'reply']);
    for (const [to, kind] of told) {
      await later(waitUntil, pokePresence(env, { what: 'notify', to, n: { kind, from: pubUser(me), target, owner: uid, text: text.slice(0, 140) } }));
      tgLater(env, request, to, 'comment', { from: pubUser(me), text });
    }
    // опыт — за комментарий от 10 знаков, и автору, и тому, кому написали: иначе «+» на стене приносил бы опыт хозяину
    if (text.length >= 10) await lvGive(env, request, me, me.id, [{ kind: 'comment', ref: id, peer: uid === me.id ? 'self' : uid }]);
    if (uid !== me.id && text.length >= 10) await lvGive(env, request, me, uid, [{ kind: 'got_comment', ref: id, peer: me.id }]);
    return json({ item: { id, text, at: now, from: pubUser(me), canDelete: true, ...(parent ? { parent } : {}) } });
  },
  // удалить может автор комментария и хозяин профиля, на чьей стене или оценке он написан
  async 'DELETE /comment/:id'({ env, me, arg }) {
    const c = levelsOn(env) ? await env.DB.prepare('SELECT from_id, owner_id FROM comments WHERE id = ? AND (from_id = ? OR owner_id = ?)').bind(arg, me.id, me.id).first() : null;
    await env.DB.prepare('DELETE FROM comments WHERE id = ? AND (from_id = ? OR owner_id = ?)').bind(arg, me.id, me.id).run();
    if (c) {
      await lvRevokeMany(env, c.from_id, [{ kind: 'comment', ref: arg }]);
      await lvRevokeMany(env, c.owner_id, [{ kind: 'got_comment', ref: arg }]);
    }
    return json({ ok: true });
  },
  // сколько комментариев под оценками человека: число 💬 у строк рейтинга

  // ?meta=1 — только когда фото менялось (телефон не качает аватар заново, если он тот же);
  // ?thumb=1 — маленькое превью «<id>.t», а если его ещё нет, то полное фото
  // история аватарок или баннеров: только список (что есть и когда), сами картинки грузятся по одной
  async 'GET /photo-history/:kind'({ env, me, arg }) {
    const { results } = await env.DB.prepare('SELECT key, updated_at FROM photos WHERE user_id = ? AND key LIKE ? ORDER BY key DESC LIMIT ?').bind(me.id, `${me.id}:${arg}.h.%`, HIST_MAX).all();
    return json({ items: results.map((r) => ({ id: r.key.slice(me.id.length + 1), at: r.updated_at })) });
  },
  async 'GET /photo/:uid/:rid'({ env, request, me, arg }) {
    const [uid, rid] = arg;
    if (HIST_RE.test(rid) && !(me && uid === me.id)) return json({ data: null }); // историю аватарок и баннеров видит только хозяин
    const q = new URL(request.url).searchParams, base = rid.replace(/\.t$/, '').replace(PIC_RE, ''); // доп. фото оценки («<id>.x…») — с теми же правами, что и она
    const seen = await canSee(env, me, uid), adm = !seen && (await adminActiveCached(env, request, me));
    if (!seen && !adm) {
      // не другу: аватарка, баннер и фото оценок, открытых всем
      const open = await publicOf(env, uid);
      if (!open.any || !(rid === 'avatar' || rid === 'banner' || open.ids.includes(base))) return fail(403, 'Фото видны только друзьям.');
    } else if (!(me && uid === me.id) && !adm && !HIST_KINDS.has(base) && (await privateOf(env, uid)).has(base)) {
      // другу — без фото оценок «только я»: ответ как у оценки без фото, по нему не понять, что она есть
      // (аватарку и баннер спрашивают чаще всего — у них не проверяем, это не оценки)
      return json(q.has('meta') ? { updatedAt: null } : { data: null });
    } else if (!(me && uid === me.id) && !adm && TIER_IMG_RE.test(base) && !(await tierImgKeys(env, uid, false)).has(base)) {
      return json(q.has('meta') ? { updatedAt: null } : { data: null }); // картинка тир-листа «только я» (или ничьего)
    }
    if (q.has('meta')) {
      const m = await env.DB.prepare('SELECT updated_at FROM photos WHERE key = ?').bind(`${uid}:${rid}`).first();
      return json({ updatedAt: m ? m.updated_at : null });
    }
    let row = null;
    if (q.has('thumb')) row = await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${uid}:${rid}.t`).first();
    if (!row) row = await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${uid}:${rid}`).first();
    // фото нет — это обычное дело (нет аватарки, баннера), не ошибка: браузер не сыплет 404 в консоль
    return json({ data: row ? row.data : null });
  },
};

// новые пароли: от 8 символов и не из самых частых (старые, покороче, продолжают работать при входе)
const COMMON_PASS = new Set(['12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '11223344', 'password', 'password1', 'qwertyui', 'qwerty123', 'qwertyuiop', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'abcd1234', 'iloveyou', 'sunshine', 'football', 'baseball', 'princess', 'superman', 'starwars', 'whatever', 'trustno1', 'asdfghjk', 'йцукенгш', 'пароль123', 'casualhub', 'mnenie123']);
const weakPass = (p) => p.length < 8 || p.length > 200 || COMMON_PASS.has(p.toLowerCase()) || /^(.)\1+$/.test(p);
const WEAK_PASS = 'Пароль: от 8 символов и не из самых простых вроде «12345678» или «password».';
const NAME_HINT = 'Ник: от 2 до 24 символов, буквы, цифры, пробел, точка, дефис или подчёркивание.';
const HANDLE_HINT = 'Юзернейм: от 3 до 20 символов, латинские буквы, цифры, «_» и «.» (точка не в начале и не в конце).';
// история аватарок и баннеров: ключ «<id>:avatar.h.<время>», хранятся 8 последних
const HIST_KINDS = new Set(['avatar', 'banner']);
const HIST_RE = /\.h\.\d+$/;
const HIST_MAX = 8;
// картинка без «#pos=x,y» (у баннера — какая часть видна): та же картинка с другим положением — та же картинка
const photoBare = (d) => String(d || '').replace(/#pos=\d{1,3},\d{1,3}$/, '');
// строки истории с этой картинкой при любом положении (сравнение точное, без LIKE: base64 различает регистр)
const HIST_SAME = "user_id = ? AND key LIKE ? AND substr(data, 1, ?) = ? AND (length(data) = ? OR substr(data, ? + 1, 5) = '#pos=')";
async function toHistory(env, uid, kind, next) {
  const old = await env.DB.prepare('SELECT data FROM photos WHERE key = ?').bind(`${uid}:${kind}`).first();
  if (!old || !old.data || old.data === next) return;
  const like = `${uid}:${kind}.h.%`, now = Date.now();
  const same = (d) => { const b = photoBare(d); return env.DB.prepare(`DELETE FROM photos WHERE ${HIST_SAME}`).bind(uid, like, b.length, b, b.length, b.length); };
  const writes = [];
  // сдвинули только видимую часть баннера — это не новый баннер, в историю он не уходит
  if (!next || photoBare(next) !== photoBare(old.data)) {
    // прежняя картинка — наверх истории, одной строкой: её копии с другим положением больше не нужны
    writes.push(same(old.data), env.DB.prepare('INSERT OR REPLACE INTO photos (key, user_id, data, updated_at) VALUES (?, ?, ?, ?)').bind(`${uid}:${kind}.h.${now}`, uid, old.data, now));
  }
  // новая картинка теперь текущая: если её вернули из истории, там ей больше не место (ни с каким положением)
  if (next) writes.push(same(next));
  if (writes.length) await env.DB.batch(writes);
  const { results } = await env.DB.prepare('SELECT key FROM photos WHERE user_id = ? AND key LIKE ? ORDER BY key DESC LIMIT -1 OFFSET ?').bind(uid, `${uid}:${kind}.h.%`, HIST_MAX).all();
  if (results.length) await env.DB.batch(results.map((r) => env.DB.prepare('DELETE FROM photos WHERE key = ?').bind(r.key)));
}
const PIC_RE = /\.x[a-z0-9]{6,16}$/;
const MAX_PHOTOS = 1200; // фото, превью, аватар и баннер вместе
const MAX_PHOTO = 1900000; // символов в data URL, предел строки в D1 около 2 МБ
const PHOTO_DAY_USER = 60e6, PHOTO_DAY_IP = 100e6; // сколько символов фото можно залить за сутки
// сколько фото аккаунт может хранить и сколько сайт принимает за сутки (база общая на всех). Обычный аккаунт с тысячей фото
// и картинками тир-листов — это десятки миллионов символов
const PHOTO_TOTAL_USER = 150e6, PHOTO_DAY_ALL = 500e6; // общий потолок намного выше личного: один человек не должен закрыть загрузку всем
// готовый отказ или null; key — какую строку фото перепишут (её нынешний размер не в счёт)
async function photoLimit(env, request, me, key, size) {
  const c = await env.DB.prepare('SELECT COALESCE(SUM(octet_length(data)), 0) AS n FROM photos WHERE user_id = ? AND key != ?').bind(me.id, key).first();
  if (c.n + size > PHOTO_TOTAL_USER) return fail(413, 'Фото в аккаунте занимают слишком много места. Удали старые оценки с фото или картинки тир-листов.');
  const wait = (error, min) => new Response(JSON.stringify({ error }), { status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': String(min * 60) } });
  const over = Math.max(await spend(env, 'photo:' + me.id, size, PHOTO_DAY_USER), await spend(env, 'photoip:' + netOf(clientIp(request)), size, PHOTO_DAY_IP));
  if (over) return wait('На сегодня лимит загрузки фото исчерпан. Остальные дойдут завтра сами.', over);
  // общий лимит тратят только те, кто прошёл свои
  const all = await spend(env, 'photoall', size, PHOTO_DAY_ALL);
  return all ? wait('Сайт сегодня принял слишком много фото. Остальные дойдут завтра сами.', all) : null;
}
// сколько оценок на полке: сама база считает длину списка, старый формат полки — просто список
const SHELF_COUNT = "CASE json_type(data) WHEN 'array' THEN json_array_length(data) ELSE COALESCE(json_array_length(data, '$.ratings'), 0) END";
// время в оценке не позже cap (у полки — сейчас или прошлая запись): тип поля (строка ISO или число) остаётся прежним
function notAfter(r, cap) {
  if (!r || typeof r !== 'object') return r;
  let o = r;
  for (const k of ['createdAt', 'updatedAt']) {
    if (r[k] == null || !(+new Date(r[k]) > cap)) continue;
    if (o === r) o = { ...r };
    o[k] = typeof r[k] === 'number' ? cap : new Date(cap).toISOString();
  }
  return o;
}
// id оценок «только я»: их фото друзьям не отдаём. Список пишет PUT /shelf (колонка priv); у полки, записанной раньше,
// он один раз считается из самих оценок прямо в базе и запоминается. Полка старого вида — просто список оценок (как в SHELF_COUNT)
const PRIV_SQL = "(SELECT json_group_array(json_extract(j.value, '$.id')) FROM json_each(CASE json_type(shelves.data) WHEN 'array' THEN shelves.data ELSE json_extract(shelves.data, '$.ratings') END) j WHERE json_extract(j.value, '$.vis') = 'private')";
// советы от друзей лежат в кэше до суток: показываем только от тех, кто в друзьях сейчас, и без оценок, ставших «только я»
async function recsFriendsNow(env, uid, d) {
  if (!d || !Array.isArray(d.friends) || !d.friends.length) return d;
  const { results: fr } = await env.DB.prepare("SELECT CASE WHEN a = ?1 THEN b ELSE a END AS id FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'").bind(uid).all();
  const pals = new Set((fr || []).map((x) => x.id));
  // подбор берёт не больше 90 друзей (GET /recs), так что и разных авторов в нём не больше; срез — только граница для IN
  const ids = [...new Set(d.friends.flatMap((x) => (x && Array.isArray(x.by) ? x.by : []).map((w) => w && w.id)))].filter((id) => pals.has(id)).slice(0, 90);
  const priv = new Map();
  if (ids.length) {
    // у полки, записанной до колонки priv, список считается тут же, в том же запросе (без обращения к базе на каждого друга).
    // Список не прочитался (испорченная полка) — советов этого друга не показываем: лучше меньше, чем лишнее
    let results = [];
    try {
      ({ results } = await env.DB.prepare(`SELECT user_id, CASE WHEN priv IS NOT NULL THEN priv WHEN json_valid(data) THEN ${PRIV_SQL} END AS priv FROM shelves WHERE user_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all());
    } catch (e) { console.error('recs priv', e && e.message); }
    for (const r of results || []) {
      let list = null;
      try { list = JSON.parse(r.priv); } catch (e) {}
      if (Array.isArray(list)) priv.set(r.user_id, new Set(list));
    }
  }
  const friends = d.friends.map((x) => x && ({ ...x, by: (Array.isArray(x.by) ? x.by : []).filter((w) => w && priv.has(w.id) && !priv.get(w.id).has(w.rid)) })).filter((x) => x && x.by.length);
  return { ...d, friends };
}
async function privateOf(env, uid) {
  let row = await env.DB.prepare('SELECT priv FROM shelves WHERE user_id = ?').bind(uid).first();
  if (row && row.priv == null) row = await env.DB.prepare(`UPDATE shelves SET priv = ${PRIV_SQL} WHERE user_id = ? RETURNING priv`).bind(uid).first();
  let ids = [];
  try { ids = JSON.parse((row && row.priv) || '[]'); } catch (e) {}
  return new Set(Array.isArray(ids) ? ids : []);
}
// на что ставят реакцию: тир-лист друга («t.<id>», не скрытый) или его оценка — та, что видна другу в профиле
// (не «только я» и не пример)
async function reactTarget(env, uid, rid) {
  if (rid.startsWith('t.')) return !!(await env.DB.prepare('SELECT 1 AS ok FROM tierlists WHERE user_id = ? AND id = ? AND data IS NOT NULL AND private = 0').bind(uid, rid.slice(2)).first());
  return ratingOpen(env, uid, rid);
}
async function ratingOpen(env, uid, rid) {
  const s = readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(uid).first());
  return s.ratings.some((r) => r && r.id === rid && r.vis !== 'private' && !r.example);
}
// ветка комментариев под оценкой («r.<id>») или тир-листом («t.<id>»): другу — только пока он видит саму оценку или
// тир-лист, как у реакций. Стала «только я» (или её нет) — ни читать ветку, ни писать в неё
const talkOpen = (env, uid, target) => target === 'wall' || (target.startsWith('t.') ? reactTarget(env, uid, target) : ratingOpen(env, uid, target.slice(2)));
// реакции на то, что другу не видно: оценки «только я» и закрытые тир-листы
async function hiddenReacts(env, uid) {
  const { results } = await env.DB.prepare('SELECT id FROM tierlists WHERE user_id = ? AND private = 1 AND data IS NOT NULL').bind(uid).all();
  return new Set([...(await privateOf(env, uid)), ...(results || []).map((t) => 't.' + t.id)]);
}
// реакции и комментарии под тем, что удалили (оценки, тир-лист), уходят вместе с ним — и опыт за них, как при удалении
// комментария: кому что снять. ref — как при начислении: react у друга «хозяин:id», got_react у хозяина «друг:id»,
// comment у автора и got_comment у хозяина — номер комментария
function talkItems(owner, reacts, comments) {
  const by = new Map();
  const add = (uid, item) => { if (!by.has(uid)) by.set(uid, []); by.get(uid).push(item); };
  for (const r of reacts || []) { add(r.from_id, { kind: 'react', ref: `${owner}:${r.rid}` }); add(owner, { kind: 'got_react', ref: `${r.from_id}:${r.rid}` }); }
  for (const c of comments || []) { add(c.from_id, { kind: 'comment', ref: c.id }); if (c.from_id !== owner) add(owner, { kind: 'got_comment', ref: c.id }); }
  return by;
}
// чужой опыт — у всех сразу, одной пачкой (revokeAcross в levels.js): сколько бы человек ни реагировало и ни писало,
// это одно обращение к базе, и запрос не упрётся в их лимит. Раньше снималось только у первых 10
async function revokeOthers(env, owner, talk) {
  const others = new Map([...talk].filter(([uid]) => uid && uid !== owner));
  if (others.size) await lvRevokeAcross(env, others);
}
// оформление профиля: до 6 витрин (топ-3/5/10 из темы, лучшие по баллу или выбранные вручную) и видимость блоков
// тир-листы: только ожидаемые поля, чтобы в страницу друга не попало лишнее
const MAX_TIERS = 100, MAX_TIER = 150e3, MAX_TIER_IMG = 200e3, MAX_TIER_IMGS = 800;
const TIER_ID_RE = /^\w{1,40}$/, TIER_IMG_RE = /^ti_\w{1,40}$/, TIER_COLOR_RE = /^#[0-9a-f]{6}$/i;
const TIER_ITEM_RE = /^(?!__proto__$|constructor$|prototype$)[\w.:-]{1,80}$/;
const TIER_SRC_RE = /^\/wheel\/hub\/(?!.*\.\.)[\w\-\/.]{1,120}\.(png|webp|gif|jpe?g)$/i;
function cleanTierList(raw, id) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items) ? raw.items : {};
  const items = {};
  for (const k of Object.keys(src).slice(0, 500)) {
    const it = src[k];
    if (!TIER_ITEM_RE.test(k) || !it || typeof it !== 'object') continue;
    const o = { id: k, name: clip(it.name, 80).trim(), kind: 'text' };
    if (it.kind === 'img' && TIER_IMG_RE.test(String(it.img))) { o.kind = 'img'; o.img = String(it.img); }
    else if (it.kind === 'url' && TIER_SRC_RE.test(String(it.src))) { o.kind = 'url'; o.src = String(it.src); }
    else if (!o.name) continue;
    items[k] = o;
  }
  const seen = new Set();
  const own = (a) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && Object.prototype.hasOwnProperty.call(items, x) && !seen.has(x) && seen.add(x));
  const rows = (Array.isArray(raw.rows) ? raw.rows : []).slice(0, 20).filter((r) => r && typeof r === 'object').map((r) => ({
    id: TIER_ID_RE.test(String(r.id)) ? String(r.id) : randHex(4),
    label: clip(r.label, 40).trim(),
    color: TIER_COLOR_RE.test(String(r.color)) ? String(r.color) : '#9AA0AE',
    items: own(r.items),
  }));
  if (!rows.length) return null;
  const pool = own(raw.pool);
  Object.keys(items).forEach((k) => { if (!seen.has(k)) { seen.add(k); pool.push(k); } });
  return { id, title: clip(raw.title, 80).trim(), rows, pool, items, captions: !!raw.captions, private: raw.vis === 'private' || (raw.vis !== 'public' && !!raw.private), vis: raw.vis === 'public' || raw.vis === 'private' ? raw.vis : undefined, fav: !!raw.fav, at: +raw.at || 0 };
}
// ключи картинок из тир-листов хозяина, которые видно другим (pubOnly — только открытые всем)
const tierImgKeys = async (env, uid, pubOnly) => {
  const { results } = await env.DB.prepare(`SELECT data FROM tierlists WHERE user_id = ? AND private = 0${pubOnly ? ' AND pub = 1' : ''} AND data IS NOT NULL AND EXISTS (SELECT 1 FROM users u WHERE u.id = tierlists.user_id AND COALESCE(u.banned, 0) = 0)`).bind(uid).all();
  return new Set(results.flatMap((x) => { try { return tierImgs(JSON.parse(x.data)); } catch (e) { return []; } }));
};
const tierImgs = (l) => Object.values((l && l.items) || {}).map((it) => it && it.img).filter((k) => typeof k === 'string' && TIER_IMG_RE.test(k));
// короткое описание для ленты друзей: разбирать сами тир-листы ради карточек в списке было бы дорого
const tierMeta = (l) => ({
  title: l.title, count: Object.keys(l.items).length,
  rows: l.rows.slice(0, 6).map((r) => ({
    label: clip(r.label, 12), color: r.color, n: r.items.length,
    items: r.items.slice(0, 7).map((id) => { const it = l.items[id]; return { name: clip(it.name, 24), ...(it.img ? { img: it.img } : {}), ...(it.src ? { src: it.src } : {}) }; }),
  })),
});

// ---------- лоты по ссылке ----------
const MAX_LOT_ROOMS = 30;
const LOT_KINDS = ['game', 'movie', 'anime', 'book', 'music', 'any'];
const lotKey = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// ---------- похожие названия: «outlast» и «ooutlast» — одна и та же игра ----------
// Сравниваются не строки, а «отпечаток»: буквы без пробелов и знаков, кириллица-двойники латиницы («О» вместо «O»),
// повторы букв сжаты («oo» → «o»), «III» = «3», год в скобках, пустые слова (the, edition…) отброшены.
// Цифры и номера частей должны совпасть: «Outlast» и «Outlast 2» — разные игры, как «Hades» и «Hades II».
const HOMO = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', ј: 'j', ѕ: 's' };
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const NOISE = new Set(['the', 'a', 'an', 'game', 'edition', 'remastered', 'definitive', 'deluxe', 'goty', 'hd']);
function lotSig(name) {
  let t = String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const years = [];
  t = t.replace(/\b(?:19|20)\d\d\b/g, (y) => { years.push(y); return ' '; });
  const words = t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  const nums = [];
  let letters = '';
  words.forEach((w, i) => {
    if (/^\d+$/.test(w)) nums.push(String(+w));
    else if (ROMAN[w] && i > 0) nums.push(String(ROMAN[w])); // римская цифра не первым словом: «Final Fantasy VII»
    else if (!NOISE.has(w)) letters += [...w].map((c) => HOMO[c] || c).join('');
  });
  letters = letters.replace(/(.)\1+/gu, '$1'); // «ooutlast» → «outlast»
  return { letters, nums: nums.join(','), year: years[0] || '' };
}
// расстояние Дамерау — Левенштейна: вставка, удаление, замена и перестановка соседних букв («outlsat»)
function lotDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const A = [...a], B = [...b];
  let prev2 = null, prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    prev2 = prev; prev = cur;
  }
  return prev[B.length];
}
// одна ли это игра: точное совпадение всегда; при fuzzy — ещё и по сходству названий
function lotSame(a, b, fuzzy) {
  if (lotKey(a) === lotKey(b)) return true;
  if (!fuzzy) return false;
  const x = lotSig(a), y = lotSig(b);
  if (!x.letters || !y.letters || x.nums !== y.nums) return false;
  if (x.year && y.year && x.year !== y.year) return false; // Doom (1993) и Doom (2016)
  const n = Math.max(x.letters.length, y.letters.length);
  const max = n <= 4 ? 0 : n <= 8 ? 1 : n <= 15 ? 2 : 3;
  return lotDist(x.letters, y.letters, max) <= max;
}
// что уже стоит на колесе у ведущего (в том числе вписанное им самим): сравниваем и с этим
function liveNames(room) {
  try {
    const l = room.live ? JSON.parse(room.live) : null;
    return l ? [...(Array.isArray(l.segs) ? l.segs.map((x) => x && x.n) : []), ...(Array.isArray(l.out) ? l.out : [])].filter((n) => typeof n === 'string' && n) : [];
  } catch (e) { return []; }
}
// лоты, которые ведущий уже убрал со своего колеса, а в сборе они остались: их удаляет вкладка ведущего,
// но она может быть закрыта или старой версии. Лот был на колесе (среди первых live.seen по времени добавления),
// а теперь его нет ни среди секторов (по id лота или названию), ни среди вылетевших. lots — по created_at
function lotsGone(room, lots) {
  let live = null;
  try { live = room.live ? JSON.parse(room.live) : null; } catch (e) {}
  if (!live) return new Set();
  const segs = Array.isArray(live.segs) ? live.segs : [];
  const ids = new Set(segs.map((x) => x && x.l).filter(Boolean));
  const names = new Set([...segs.map((x) => x && x.n), ...(Array.isArray(live.out) ? live.out : [])].filter((n) => typeof n === 'string').map((n) => n.toLowerCase()));
  return new Set(lotsSeen(live, lots).filter((l) => !ids.has(l.id) && !names.has(String(l.name).toLowerCase())).map((l) => l.id));
}
// лоты, которые вкладка ведущего уже забрала на колесо: по списку id; у снимков старой версии — первые seen по времени
function lotsSeen(live, lots) {
  if (Array.isArray(live.ids)) { const s = new Set(live.ids); return lots.filter((l) => s.has(l.id)); }
  return lots.slice(0, Math.max(0, Math.min(lots.length, Math.round(+live.seen || 0))));
}
// перед добавлением или заменой: убранные ведущим лоты той же игры и свои убранные лоты удаляем,
// чтобы игра не считалась занятой, а место в лимите освободилось. Возвращает оставшиеся лоты
async function dropGone(env, room, have, lot, me) {
  const gone = lotsGone(room, have);
  if (!gone.size) return have;
  // свои убранные — только по точному снимку (со списком забранных id): по номеру в очереди после удалений
  // можно ошибиться и принять за убранный свой же лот, который ведущий ещё не забрал
  let exact = false;
  try { exact = Array.isArray(JSON.parse(room.live || 'null').ids); } catch (e) {}
  const drop = have.filter((x) => gone.has(x.id) && ((exact && x.user_id === me.id) || x.ref === lot.ref || lotSame(x.name, lot.name, !!room.fuzzy)));
  if (!drop.length) return have;
  await env.DB.batch(drop.map((x) => env.DB.prepare('DELETE FROM lots WHERE room_id = ? AND id = ?').bind(room.id, x.id)));
  return have.filter((x) => !drop.includes(x));
}
// есть ли среди names такая же или похожая игра (кроме лота skip). Возвращает найденное название или ''
const lotTwin = (room, names, name) => names.find((n) => lotSame(n, name, !!room.fuzzy)) || '';
async function steamGames(q) {
  const d = await cachedJson('https://store.steampowered.com/api/storesearch/?l=russian&cc=US&term=' + encodeURIComponent(q), null, 86400);
  return (d.items || []).filter((x) => x && x.type === 'app' && Number.isInteger(x.id) && x.name && !/\b(soundtrack|ost|artbook|dlc)\b/i.test(x.name)).slice(0, 8).map((x) => ({ appId: x.id, name: clip(x.name, LOT_NAME), img: httpsOnly(x.tiny_image), sub: 'Steam' }));
}
// только сами игры: без серий, персонажей, студий и турниров
const WIKI_GAME = { en: /\bvideo game(?: (?:by|from|developed|for)\b.*)?$|\bcomputer game$/i, ru: /компьютерная игра|видеоигра/i };
const wikiApi = (lang) => `https://${lang}.wikipedia.org/w/api.php?format=json&action=query&redirects=1&prop=pageimages%7Cdescription&piprop=thumbnail&pithumbsize=500&pilicense=any&`;
function wikiCard(p, lang) {
  if (!p || !p.title || p.missing !== undefined || !WIKI_GAME[lang].test(p.description || '')) return null;
  const year = (/\b(19|20)\d\d\b/.exec(p.description) || [''])[0];
  const base = p.title.replace(/\s*\([^)]*\)\s*$/, '');
  // у одноимённых игр разные годы: Doom (1993) и Doom (2016)
  const name = clip(base !== p.title && year ? `${base} (${year})` : base, LOT_NAME).trim();
  return { wiki: p.title, lang, name, img: httpsOnly(p.thumbnail && p.thumbnail.source), sub: year || 'Игра', link: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` };
}
async function wikiGames(q, lang) {
  const word = lang === 'ru' ? ' компьютерная игра' : ' video game';
  const d = await cachedJson(wikiApi(lang) + 'generator=search&gsrlimit=15&gsrsearch=' + encodeURIComponent(q + word), null, 86400);
  return Object.values((d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index).map((p) => wikiCard(p, lang)).filter(Boolean).slice(0, 8).map(({ link, ...x }) => x);
}
async function wikiGame(title, lang) {
  const d = await cachedJson(wikiApi(lang) + 'titles=' + encodeURIComponent(clip(title, 200)), null, 86400);
  return Object.values((d.query && d.query.pages) || {}).map((p) => wikiCard(p, lang)).find(Boolean) || null;
}
// что именно добавляют: название и картинку берём из каталога, а не со слов браузера. Текст свободный только в категории «что угодно» и у игры, которой нет в каталогах
async function lotItem(kind, b) {
  if (kind === 'any') {
    const name = clip(b.name, LOT_NAME).replace(SPOOF_RE, '').trim();
    if (!lotKey(name)) return { error: 'Впиши название.' };
    return { ref: 'any:' + lotKey(name), name, img: '', link: '' };
  }
  if (kind === 'game') {
    // игры нет ни в одном каталоге: хватит названия
    if (typeof b.custom === 'string') {
      const name = clip(b.custom, LOT_NAME).replace(SPOOF_RE, '').trim();
      if (lotKey(name).length < 2) return { error: 'Впиши название игры.' };
      return { ref: 'game:' + lotKey(name), name, img: '', link: '' };
    }
    if (typeof b.wiki === 'string') {
      const lang = b.lang === 'ru' ? 'ru' : 'en', g = await wikiGame(b.wiki, lang);
      if (!g) return { error: 'Выбери из списка.' };
      return { ref: 'wiki:' + lang + ':' + lotKey(b.wiki), name: g.name, img: g.img, link: g.link };
    }
    const appId = b.appId;
    if (!Number.isInteger(appId) || appId <= 0 || appId > 9999999999) return { error: 'Это не игра из Steam.' };
    const g = ((await cachedJson(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=russian&cc=US&filters=basic`, null, 86400)) || {})[appId];
    if (!g || !g.success || !g.data || !g.data.name) return { status: 404, error: 'Такой игры нет в Steam.' };
    if (g.data.type !== 'game') return { error: 'Это не игра, а дополнение или что-то другое. Выбери саму игру.' };
    return { ref: 'steam:' + appId, name: clip(g.data.name, LOT_NAME).trim(), img: httpsOnly(g.data.header_image), link: `https://store.steampowered.com/app/${appId}/` };
  }
  const title = clip(b.title, 140).trim(), artist = clip(b.artist, 80).trim();
  if (!lotKey(title)) return { error: 'Выбери из списка.' };
  const found = await COVER_FIND[kind](artist ? artist + ' ' + title : title);
  const hit = found.find((x) => lotKey(x.title) === lotKey(title) && (!artist || lotKey(x.artist) === lotKey(artist)));
  if (!hit) return { error: 'Выбери из списка.' };
  const name = clip(hit.artist ? hit.artist + ' — ' + hit.title : hit.title, LOT_NAME).trim();
  return { ref: kind + ':' + lotKey(name), name, img: httpsOnly(hit.art), link: '' };
}
const lotLimit = (v) => Math.max(1, Math.min(5, Math.round(+v) || 3));
const lotTitle = (v) => clip(v, 60).replace(SPOOF_RE, '').trim();
const lotEnds = (minutes, now) => { const m = Math.round(+minutes) || 0; return m > 0 ? now + Math.min(m, 1440) * 60e3 : null; };
async function lotEditable(env, code, lotId, me) {
  const room = await env.DB.prepare('SELECT * FROM lot_rooms WHERE id = ?').bind(code).first();
  if (!room) return { res: fail(404, 'Такого сбора нет.') };
  const lot = await env.DB.prepare('SELECT id, user_id, name FROM lots WHERE room_id = ? AND id = ?').bind(code, lotId).first();
  if (!lot) return { res: fail(404, 'Такого лота уже нет.') };
  if (lot.user_id !== me.id) return { res: fail(403, 'Это не твой лот.') };
  if (!room.edit_own) return { res: fail(403, 'Ведущий не разрешил убирать и менять лоты.') };
  if (room.closed || (room.ends_at && Date.now() >= room.ends_at)) return { res: fail(403, 'Сбор закрыт: лоты уже нельзя менять.') };
  // снимок, доведённый до этого момента: прокрутка, которая уже кончилась, не держит лоты
  const settled = await settledLive(env, code, room.live);
  if (settled.wrote) { room.live = JSON.stringify(settled.live); await pokeRoom(env, code, 'live'); }
  const live = settled.live;
  // пока колесо крутится, лоты не меняются: выпавший сектор видно по углу прокрутки — свой лот убрали бы из-под вылета
  if (live && liveBusy(live, Date.now())) return { res: fail(409, 'Колесо крутится, подожди конца прокрутки.') };
  // лот, который уже вылетел с колеса, или сбор, где объявлен победитель, — окончательные. Вылетел — по id (outIds): при
  // разрешённых повторах второй «Hades» ещё на колесе; у старых снимков без outIds — по названию
  const out = live && (Array.isArray(live.outIds) ? live.outIds.includes(lot.id) : Array.isArray(live.out) && live.out.some((n) => lotKey(n) === lotKey(lot.name)));
  if (live && (out || live.winner)) return { res: fail(403, 'Этот лот уже играл на колесе, его нельзя менять.') };
  return { room, lot };
}
// ---------- комната лотов вживую (Durable Object LotRoomDO в Worker'е casualhub-rt) ----------
// Включена, когда у Pages есть привязка LOT_RT и переменная LOTS_RT не "0". Тогда в ответе сбора rt: true — новые
// страницы подключают WebSocket, а прокрутки, вылеты и «до победителя» доводит комната по будильникам.
// Откат: LOTS_RT = "0" — всё снова идёт через опрос, снимок в D1 тот же
const rtOn = (env) => !!env.LOT_RT && env.LOTS_RT !== '0';
// версия страницы сбора, которую понимает PUT /lots/:code/live: прокрутку и вылеты ведёт сервер, лоты под вето на колесо
// не ставятся (lots/app.js шлёт v: 3)
const LIVE_CLIENT = 3;
const rtRoom = (env, code) => env.LOT_RT.get(env.LOT_RT.idFromName(code));
// ---------- присутствие вживую (Durable Object PresenceDO в том же Worker'е, одна комната на весь сайт) ----------
// «В сети» по подключению и отключению, счётчик «N на сайте», объявление, заявки в друзья и уведомления о реакциях
// и комментариях приходят по WebSocket. Включено, когда есть привязка PRESENCE и переменная PRESENCE_RT не "0".
// Откат: PRESENCE_RT = "0" — страницы снова спрашивают сервер раз в минуту (POST /ping) и объявление раз в 15 секунд
const presenceOn = (env) => !!env.PRESENCE && env.PRESENCE_RT !== '0';
const presenceRoom = (env) => env.PRESENCE.get(env.PRESENCE.idFromName('global'));
// ---------- резервные копии (Durable Object BackupDO в том же Worker'е, rt/backup.js) ----------
// Копию каждую ночь делает сама комната по cron, здесь только админка: состояние, «Сделать копию сейчас» и скачать.
// Без привязки BACKUP копий нет: вкладка «Копии» так и пишет
const BACKUP_ID_RE = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ(-\d{1,3})?$/;
const BACKUP_OFF = 'Копии не включены: нужен Worker casualhub-rt с хранилищем R2, порядок в README, раздел «Резервные копии».';
// запрос к комнате копий: null — копий нет (нет привязки или у Worker'а нет R2), { down } — комната не ответила
async function backupCall(env, path, init) {
  if (!env.BACKUP) return null;
  try {
    const r = await env.BACKUP.get(env.BACKUP.idFromName('backup')).fetch('https://rt' + path, init);
    return r.headers.get('x-backup-off') ? null : r;
  } catch (e) {
    console.error('backup room', path, e && e.message);
    return { down: true };
  }
}
const BACKUP_DOWN = 'Не получилось достучаться до копий, попробуй ещё раз через минуту.';
// что-то поменялось у людей: { what: 'users' | 'drop' | 'announce' | 'notify', ids?, to?, n? }
async function pokePresence(env, body) {
  if (!presenceOn(env)) return;
  try { await presenceRoom(env).fetch('https://rt/poke', { method: 'POST', body: JSON.stringify(body) }); }
  catch (e) { console.error('presence poke', body && body.what, e && e.message); }
}
// ---------- уровни: начисление из запросов (правила — functions/_lib/levels.js) ----------
// Новые награды того, кто сделал запрос, — заголовок x-levels в ответе: страница заберёт плашки (/api/levels/news).
// Награды другому человеку (реакция на его оценку, комментарий ему) — ему по сокету, а без сокета — при следующем заходе.
const lvNews = new WeakMap();
async function lvGive(env, request, me, uid, items, opts = {}) {
  if (!levelsOn(env) || !uid || !items.length) return null;
  const mine = !!me && uid === me.id;
  const res = await lvAwardMany(env, uid, items, { ...opts, tz: mine ? tzOf(request) : undefined });
  if (res && res.news && res.news.length) {
    if (mine) lvNews.set(request, true);
    else await later(laterOf.get(request), pokePresence(env, { what: 'notify', to: uid, n: { kind: 'award' } }));
  }
  return res;
}
// после записи в D1 комната перечитывает снимок, рассылает его и заводит будильник. what: live | lots | room | gone
async function pokeRoom(env, code, what) {
  if (!rtOn(env)) return;
  try { await rtRoom(env, code).fetch('https://rt/poke', { method: 'POST', headers: { 'x-rt-code': code }, body: JSON.stringify({ what }) }); }
  catch (e) { console.error('lots rt poke', code, what, e && e.message); }
}
// conditional — ответ с ETag: опрос без перемен получает 304 без тела, а не снимок до 90 КБ
async function lotAnswer(env, id, me, knownVer, request, conditional) {
  const row = await env.DB.prepare('SELECT r.*, u.username AS owner_name, u.banned AS owner_banned FROM lot_rooms r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?').bind(id).first();
  if (!row || row.owner_banned) return fail(404, 'Такого сбора нет.');
  const own = !!me && row.owner_id === me.id;
  const out = { room: { id: row.id, title: row.title, kind: row.kind, perUser: row.per_user, endsAt: row.ends_at, closed: !!row.closed, ver: row.ver, own, owner: row.owner_name || '', editOwn: !!row.edit_own, uniq: !!row.uniq, fuzzy: !!row.fuzzy }, now: Date.now(), live: null, rt: rtOn(env) };
  // прокрутка кончилась, а итог ещё не записан: записывает тот запрос, который первым это заметил, — от ведущего или зрителя
  const settled = await settledLive(env, id, row.live);
  if (settled.wrote) await pokeRoom(env, id, 'live');
  // выпавший лот не отдаём; «Настройка лотов» — только для админа: ни ведущий, ни зрители этих списков не получают
  out.live = liveView(settled.live, !!(request && (await adminActiveCached(env, request, me))));
  // список лотов отдаём, только если он поменялся: страница спрашивает часто
  if (String(knownVer) !== String(row.ver)) {
    let { results } = await env.DB.prepare('SELECT l.id, l.ref, l.name, l.img, l.link, l.user_id, l.via, l.via_name, u.id AS uid, u.username FROM lots l LEFT JOIN users u ON u.id = l.user_id WHERE l.room_id = ? ORDER BY l.created_at LIMIT ?').bind(id, MAX_LOTS).all();
    // лоты аккаунтов, которых больше нет (удалены раньше, чем это начали чистить): убираем из сбора насовсем
    if (results.some((x) => !x.uid)) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM lots WHERE room_id = ? AND user_id NOT IN (SELECT id FROM users)').bind(id),
        env.DB.prepare('UPDATE lot_rooms SET ver = ver + 1 WHERE id = ?').bind(id),
      ]);
      results = results.filter((x) => x.uid);
      out.room.ver = row.ver + 1;
    }
    // вето «Вечера с друзьями» (veto): такой лот сервер в прокрутку не берёт (liveLots) — вкладка ведущего не ставит его на колесо
    const wheel = new Set((await liveLots(env, id)).map((x) => x.id));
    // лот из чата Twitch: «от кого» — ник в чате, а не ведущий (строка — от него)
    out.lots = results.map((x) => ({ id: x.id, ref: x.ref, name: x.name, img: x.img, link: x.link, by: x.via ? x.via_name || x.via.slice(3) : x.username || '', ...(x.via ? { tw: true } : {}), ...(wheel.has(x.id) ? {} : { veto: true }), mine: !!me && x.user_id === me.id }));
  }
  if (!conditional) return json(out);
  // метка — от всего ответа, кроме часов сервера: в нём и то, что видит именно этот человек (свой сбор, свои лоты)
  const tag = '"' + (await sha256(JSON.stringify({ ...out, now: 0 }))).slice(0, 32) + '"';
  const seen = (request.headers.get('if-none-match') || '').split(',').map((x) => x.trim().replace(/^W\//, ''));
  if (seen.includes(tag)) return new Response(null, { status: 304, headers: { etag: tag, 'cache-control': 'no-store' } });
  const res = json(out);
  res.headers.set('etag', tag);
  return res;
}

// ---------- поиск музыки ----------
const httpsOnly = (s) => (/^https:\/\/[^\s"'<>()\\]{1,500}$/.test(String(s || '')) ? String(s) : '');
// караоке, каверы и «в стиле»: это не сами исполнители, даже если лежит в каталоге
const NOT_OFFICIAL = /karaoke|tribute|made famous|originally performed|in the style of|as made|cover version|covered by|cover of|covers|(piano|guitar|acoustic|instrumental) cover|караоке|минусовка|кавер/i;
const YTM_HEADERS = { 'content-type': 'application/json', origin: 'https://music.youtube.com', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36' };
async function ytMusicSearch(q) {
  // раздел «Песни»: туда попадают только релизы исполнителей, без чужих роликов
  const d = await cachedJson('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', { method: 'POST', headers: YTM_HEADERS, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20250101.01.00', hl: 'ru', gl: 'US' } }, query: q, params: 'EgWKAQIIAWoMEA4QChADEAQQCRAF' }) }, 86400);
  const rows = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 24 || rows.length >= 8) return;
    if (o.musicResponsiveListItemRenderer) { rows.push(o.musicResponsiveListItemRenderer); return; }
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  };
  walk(d, 0);
  return rows.map((x) => {
    const cols = (x.flexColumns || []).map((c) => (((c.musicResponsiveListItemFlexColumnRenderer || {}).text || {}).runs || []).map((t) => t.text).join(''));
    const parts = String(cols[1] || '').split(' • ');
    const id = x.playlistItemData && x.playlistItemData.videoId;
    const th = (((x.thumbnail || {}).musicThumbnailRenderer || {}).thumbnail || {}).thumbnails || [];
    const url = th.length ? String(th[th.length - 1].url || '') : '';
    return { title: cols[0], artist: parts[0], album: parts.length > 2 ? parts[1] : '', kind: 'Трек', art: url.replace(/=w\d+-h\d+.*$/, '=w600-h600-l90-rj'), thumb: url, source: 'YouTube Music', link: id ? 'https://music.youtube.com/watch?v=' + id : '' };
  }).filter((x) => x.link);
}
async function deezerMusicSearch(q, album) {
  const d = await cachedJson(`https://api.deezer.com/search/${album ? 'album' : 'track'}?limit=20&q=${encodeURIComponent(q)}`, null, 86400);
  return (d.data || []).map((x) => {
    const al = album ? x : x.album || {};
    return { title: x.title, artist: (x.artist || {}).name, album: album ? '' : al.title, kind: album ? 'Альбом' : 'Трек', art: al.cover_xl || al.cover_big || '', thumb: al.cover_medium || '', source: 'Deezer', link: x.link };
  });
}
async function appleMusicSearch(q, album) {
  const d = await cachedJson(`https://itunes.apple.com/search?media=music&entity=${album ? 'album' : 'song'}&limit=20&country=US&term=${encodeURIComponent(q)}`, null, 86400);
  return (d.results || []).map((x) => {
    const a = String(x.artworkUrl100 || '');
    return { title: album ? x.collectionName : x.trackName, artist: x.artistName, album: album ? '' : x.collectionName, year: String(x.releaseDate || '').slice(0, 4), kind: album ? 'Альбом' : 'Трек', art: a.replace(/\/\d+x\d+bb\./, '/600x600bb.'), thumb: a.replace(/\/\d+x\d+bb\./, '/200x200bb.'), source: 'Apple Music', link: album ? x.collectionViewUrl : x.trackViewUrl };
  });
}
let spotifyAuth = { token: '', until: 0 };
async function spotifySearch(env, q, album) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) return [];
  if (Date.now() >= spotifyAuth.until) {
    const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', signal: AbortSignal.timeout(6000), headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(env.SPOTIFY_CLIENT_ID + ':' + env.SPOTIFY_CLIENT_SECRET) }, body: 'grant_type=client_credentials' });
    if (!r.ok) return [];
    const t = await r.json();
    spotifyAuth = { token: t.access_token, until: Date.now() + ((+t.expires_in || 3600) - 60) * 1000 };
  }
  const r = await fetch(`https://api.spotify.com/v1/search?type=${album ? 'album' : 'track'}&limit=8&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(6000), headers: { authorization: 'Bearer ' + spotifyAuth.token } });
  if (!r.ok) return [];
  const d = await r.json();
  return (((album ? d.albums : d.tracks) || {}).items || []).filter(Boolean).map((x) => {
    const al = album ? x : x.album || {};
    const imgs = al.images || [];
    return { title: x.name, artist: (x.artists || []).map((a) => a.name).join(', '), album: album ? '' : al.name, year: String(al.release_date || '').slice(0, 4), kind: album ? 'Альбом' : 'Трек', art: (imgs[0] || {}).url || '', thumb: (imgs[imgs.length - 1] || {}).url || '', source: 'Spotify', link: (x.external_urls || {}).spotify || '' };
  });
}
async function musicSearch(env, q, album) {
  const lists = await Promise.all([
    spotifySearch(env, q, album).catch(() => []),
    album ? [] : ytMusicSearch(q).catch(() => []),
    appleMusicSearch(q, album).catch(() => []),
    deezerMusicSearch(q, album).catch(() => []),
  ]);
  const norm = (v) => String(v || '').toLowerCase().replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+(single|ep)$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const LINK_ORDER = ['Spotify', 'YouTube Music', 'Apple Music', 'Deezer'];
  const seen = new Map();
  lists.flat().forEach((x, pos) => {
    if (!x.title || !x.artist || !/^https:\/\//.test(String(x.art || '')) || NOT_OFFICIAL.test(x.title + ' ' + x.artist + ' ' + (x.album || ''))) return;
    const k = norm(x.artist.split(/,|&| и | feat.? | ft.? | x /i)[0]) + '|' + norm(x.title);
    const cur = seen.get(k);
    if (!cur) { seen.set(k, { ...x, n: 1, pos }); return; }
    cur.n += 1; // тот же трек в другом каталоге — верный признак настоящего релиза
    if (!cur.year && x.year) cur.year = x.year;
    if (LINK_ORDER.indexOf(x.source) < LINK_ORDER.indexOf(cur.source) && x.link) { cur.link = x.link; cur.source = x.source; }
  });
  // настоящий релиз есть сразу в нескольких каталогах, а залитое кем попало — обычно в одном. Такое показываем, только если другого нет
  const all = [...seen.values()].sort((a, b) => b.n - a.n || a.pos - b.pos);
  const sure = all.filter((x) => x.n > 1);
  return (sure.length ? sure : all).slice(0, 8).map((x) => ({
    title: clip(x.title, 140), artist: clip(x.artist, 80), album: clip(x.album, 80), year: /^(19|20)\d{2}$/.test(x.year || '') ? x.year : '', kind: x.kind,
    art: httpsOnly(x.art), thumb: httpsOnly(x.thumb) || httpsOnly(x.art), source: x.source, link: MUSIC_LINK_RE.test(String(x.link || '')) ? x.link : '',
  }));
}

const LAYOUT_SECTIONS = ['stats', 'titles', 'podium', 'all', 'badges', 'taste', 'friends', 'hist', 'cats'];
function cleanLayout(l) {
  const one = (x) => String(x == null ? '' : x).replace(SPOOF_RE, '');
  const showcases = (Array.isArray(l.showcases) ? l.showcases : []).filter((s) => s && typeof s === 'object').slice(0, 6).map((s) => ({
    id: /^[\w-]{1,40}$/.test(String(s.id)) ? String(s.id) : 'sc' + Math.random().toString(36).slice(2, 8),
    title: one(s.title).slice(0, 60),
    cat: one(s.cat).slice(0, 60),
    n: [3, 5, 10].includes(+s.n) ? +s.n : 5,
    mode: s.mode === 'pick' ? 'pick' : 'auto',
    ids: (Array.isArray(s.ids) ? s.ids : []).filter((id) => typeof id === 'string' && RID_RE.test(id)).slice(0, 10),
    style: s.style === 'list' ? 'list' : 'posters',
  }));
  // блоки профиля: видимость, порядок и размер (витрины — ключи sc:<id>), выбранные звания
  const WKEY = /^(stats|podium|all|badges|taste|friends|hist|cats|sc:[\w-]{1,40})$/;
  const sections = {};
  if (l.sections && typeof l.sections === 'object') {
    for (const k of LAYOUT_SECTIONS) if (typeof l.sections[k] === 'boolean') sections[k] = l.sections[k];
    Object.keys(l.sections).filter((k) => /^sc:[\w-]{1,40}$/.test(k) && typeof l.sections[k] === 'boolean').slice(0, 12).forEach((k) => { sections[k] = l.sections[k]; });
  }
  const order = (Array.isArray(l.order) ? l.order : []).filter((k) => typeof k === 'string' && WKEY.test(k)).slice(0, 30);
  const size = {};
  if (l.size && typeof l.size === 'object') for (const [k, v] of Object.entries(l.size).slice(0, 30)) if (WKEY.test(k) && ['s', 'm', 'l', 'f'].includes(v)) size[k] = v;
  const grid = {};
  if (l.grid && typeof l.grid === 'object') {
    for (const [k, v] of Object.entries(l.grid).slice(0, 30)) {
      if (!WKEY.test(k) || !v || typeof v !== 'object') continue;
      const x = Math.round(+v.x), y = Math.round(+v.y), w = Math.round(+v.w), h = Math.round(+v.h);
      if (!(x >= 0 && x <= 11 && w >= 1 && w <= 12 && y >= 0 && y <= 20000)) continue;
      grid[k] = { x, y, w };
      if (h >= 5 && h <= 600) grid[k].h = h; // высота вручную (в строках по 8px), без неё — по содержимому
    }
  }
  const out = { showcases, sections, order, size, grid, at: +l.at };
  // «Любимое»: по баллу или свой выбор, можно по одной теме; мест три
  if (l.podium && typeof l.podium === 'object') {
    out.podium = {
      title: one(l.podium.title).slice(0, 60), cat: one(l.podium.cat).slice(0, 60), mode: l.podium.mode === 'pick' ? 'pick' : 'auto',
      ids: (Array.isArray(l.podium.ids) ? l.podium.ids : []).filter((id) => typeof id === 'string' && RID_RE.test(id)).slice(0, 3),
    };
  }
  // цифры в профиле: id из каталога (count, s:plan, k:movie:done, c:<отпечаток категории>…)
  if (Array.isArray(l.stats)) out.stats = l.stats.filter((s) => typeof s === 'string' && /^[a-z]{1,10}(:[a-z0-9]{1,16}){0,2}$/.test(s)).slice(0, 12);
  if (Array.isArray(l.titles)) out.titles = l.titles.filter((t) => typeof t === 'string' && /^[\w:-]{1,40}$/.test(t)).slice(0, 4);
  return out;
}
// 🔥 огонь, 💀 жесть, 🙅 не согласен, 😂 ору, 😍 обожаю, 👍 согласен, 👎 мимо, 🤔 спорно, 😭 до слёз, 🤡 клоунада, 🗿 база, 🐐 GOAT
const REACTIONS = ['fire', 'skull', 'nope', 'lol', 'love', 'like', 'dislike', 'think', 'cry', 'clown', 'moai', 'goat'];
const GENIUS_IMG = /^https:\/\/(images|assets|t2)\.genius\.com\/|^https:\/\/images\.rapgenius\.com\/|^https:\/\/(cdn-images|e-cdns-images)\.dzcdn\.net\//;
let geniusPause = 0; // после 429 Genius минуту не трогаем (в пределах одного экземпляра сервера)
function geniusArtists(d) {
  const seen = new Set();
  const out = [];
  for (const h of (d && d.response && d.response.hits) || []) {
    const a = h && h.result && h.result.primary_artist;
    if (!a || seen.has(a.id) || typeof a.image_url !== 'string' || /default_avatar|default_cover/.test(a.image_url)) continue;
    seen.add(a.id);
    out.push({ name: String(a.name || '').slice(0, 80), image: a.image_url, source: 'Genius' });
    if (out.length >= 4) break;
  }
  return out;
}
// Deezer: сначала точное совпадение имени, потом самые популярные; без пустых заглушек вместо фото
function deezerArtists(d, q) {
  const k = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const want = k(q);
  return ((d && d.data) || [])
    .filter((a) => a && typeof a.picture_big === 'string' && /^https:\/\//.test(a.picture_big) && !/\/artist\/\//.test(a.picture_big))
    .map((a) => ({ name: String(a.name || '').slice(0, 80), image: a.picture_big, source: 'Deezer', score: (k(a.name) === want ? 1e12 : 0) + (+a.nb_fan || 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ score, ...a }) => a);
}
async function geniusFetch(env, url, ttl) {
  const cache = caches.default;
  const key = new Request('https://genius-cache.casualhub/' + encodeURIComponent(url));
  const hitRes = await cache.match(key);
  if (hitRes) return hitRes;
  const headers = { 'user-agent': 'CasualHub/1.0 (+https://casualhub.pages.dev)', accept: url.startsWith('https://api.genius.com/') ? 'application/json' : 'image/*' };
  if (url.startsWith('https://api.genius.com/')) headers.authorization = 'Bearer ' + String(env.GENIUS_TOKEN).trim();
  const res = await fetch(url, { headers });
  if (!res.ok) return res;
  const copy = new Response(res.body, res);
  copy.headers.set('cache-control', 'public, max-age=' + ttl);
  await cache.put(key, copy.clone());
  return copy;
}
// ---------- поиск обложек ----------
async function cachedJson(url, init, ttl) {
  const cache = caches.default;
  const key = new Request('https://covers-cache.casualhub/' + encodeURIComponent(url + '|' + ((init && init.body) || '')));
  const hitRes = await cache.match(key);
  if (hitRes) return hitRes.json();
  // долго молчащий сайт не держит поиск: через 6 секунд (init.wait — своё время) переходим к следующему источнику
  const { wait, ...opts } = init || {};
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(wait || 6000), headers: { 'user-agent': 'CasualHub/1.0 (+https://casualhub.pages.dev)', accept: 'application/json', ...((init && init.headers) || {}) } });
  if (!res.ok) throw new Error('covers ' + res.status);
  const data = await res.json();
  await cache.put(key, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=' + ttl } }));
  return data;
}
// русское название → до двух английских: «Дота 2» → Dota 2, «Созданные в бездне» → Made in Abyss
const CYR = /[а-яё]/i;
async function latinTitles(q, kind) {
  const want = kind === 'game' ? /video game|computer game|\bgame\b/i : /anime|manga|light novel|novel series|franchise|television series/i;
  const out = [];
  const add = (t) => {
    const v = String(t || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (v && !CYR.test(v) && !out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  const W = 'https://www.wikidata.org/w/api.php?format=json&';
  const RU = 'https://ru.wikipedia.org/w/api.php?format=json&action=query&';
  // 1) Wikidata по русским названиям и синонимам: подходящие по описанию («video game», «anime») первыми
  try {
    const d = await cachedJson(W + 'action=wbsearchentities&type=item&limit=7&language=ru&uselang=en&search=' + encodeURIComponent(q), null, 604800);
    const hits = (d.search || []).filter((x) => x && x.label && !CYR.test(x.label));
    hits.filter((x) => want.test(x.description || '')).concat(hits).slice(0, 2).forEach((x) => add(x.label));
  } catch (e) {}
  // 2) русская Википедия: статья часто и называется по-английски, иначе берём ссылку на английскую статью
  if (out.length < 2) {
    try {
      const d = await cachedJson(RU + 'list=search&srlimit=1&srsearch=' + encodeURIComponent(q), null, 604800);
      const t = d.query && d.query.search && d.query.search[0] && d.query.search[0].title;
      if (t && !CYR.test(t)) add(t);
      else if (t) {
        const l = await cachedJson(RU + 'prop=langlinks&lllang=en&titles=' + encodeURIComponent(t), null, 604800);
        const pg = Object.values((l.query && l.query.pages) || {})[0];
        if (pg && pg.langlinks && pg.langlinks[0]) add(pg.langlinks[0]['*']);
      }
    } catch (e) {}
  }
  // 3) полнотекстовый поиск Wikidata, если ничего не нашлось
  if (!out.length) {
    try {
      const d = await cachedJson(W + 'action=query&list=search&srlimit=5&srsearch=' + encodeURIComponent(q), null, 604800);
      const ids = ((d.query && d.query.search) || []).map((x) => x.title).filter((x) => /^Q\d+$/.test(x)).join('|');
      if (ids) {
        const e = await cachedJson(W + 'action=wbgetentities&props=labels|descriptions&languages=en&ids=' + ids, null, 604800);
        const list = Object.values(e.entities || {}).map((x) => ({ label: x.labels && x.labels.en && x.labels.en.value, desc: (x.descriptions && x.descriptions.en && x.descriptions.en.value) || '' })).filter((x) => x.label);
        list.filter((x) => want.test(x.desc) && !/character/i.test(x.desc)).slice(0, 2).forEach((x) => add(x.label));
      }
    } catch (e) {}
  }
  // 4) ничего не нашлось: может, это транслит («Элден ринг» → Elden ring)
  if (!out.length) add(translit(q));
  return out.slice(0, 2);
}
// таблица TR (кириллица → латиница) объявлена в начале файла
const translit = (s) => String(s).replace(/[а-яё]/gi, (c) => { const t = TR[c.toLowerCase()] || ''; return c === c.toLowerCase() ? t : t.charAt(0).toUpperCase() + t.slice(1); });
// adult — только взрослое (категория «Хентай»): обычный поиск аниме 18+ не показывает никогда.
// У взрослого кроме жанров берутся и теги AniList (hentaiGenres): у хентая жанр почти всегда один — «Hentai»
async function aniList(q, adult = false) {
  const body = JSON.stringify({ query: `query($s:String){Page(perPage:10){media(search:$s,sort:SEARCH_MATCH,isAdult:${adult ? 'true' : 'false'}){type format title{romaji english}startDate{year}genres${adult ? ' idMal tags{name rank isMediaSpoiler}' : ''} coverImage{extraLarge large}}}}`, variables: { s: q } });
  const d = await cachedJson('https://graphql.anilist.co', { method: 'POST', body, headers: { 'content-type': 'application/json' } }, 86400);
  const list = (d && d.data && d.data.Page && d.data.Page.media) || [];
  // сначала аниме, потом манга: категория обычно про аниме
  return list.filter((m) => m && m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)).sort((x, y) => (x.type === 'MANGA') - (y.type === 'MANGA')).map((m) => ({
    title: String((m.title && (m.title.english || m.title.romaji)) || '').slice(0, 140), sub: ANI_KIND[m.format] || (m.type === 'MANGA' ? 'Манга' : 'Аниме'),
    year: m.startDate && m.startDate.year ? String(m.startDate.year) : '', art: m.coverImage.extraLarge || m.coverImage.large, thumb: m.coverImage.large || m.coverImage.extraLarge, tall: true,
    genres: adult ? hentaiGenres(m.genres, m.tags) : genresRu(m.genres),
    ...(adult && Number.isInteger(m.idMal) ? { id: String(m.idMal) } : {}), // по нему — русское название (Shikimori) и теги
  }));
}
// теги AniList для категории 18+ — по-русски и только из этого списка (остальные, в том числе про возраст персонажей, не берём)
const HTAG_RU = {
  Vanilla: 'ванилла', Netorare: 'NTR', Netori: 'нетори', Cheating: 'измена', 'Female Harem': 'гарем', 'Male Harem': 'обратный гарем',
  Yuri: 'юри', "Boys' Love": 'яой', Tentacles: 'тентакли', 'Monster Girl': 'монстродевушки', Elf: 'эльфы', Demons: 'демоны',
  Succubus: 'суккубы', Vampire: 'вампиры', Maids: 'горничные', Nurse: 'медсёстры', Teacher: 'учителя', 'Office Lady': 'офис', MILF: 'милфы',
  'Large Breasts': 'большая грудь', Futanari: 'футанари', Exhibitionism: 'эксгибиционизм', Bondage: 'бондаж', BDSM: 'BDSM', Femdom: 'фемдом',
  'Mind Control': 'контроль разума', Defloration: 'первый раз', Pregnant: 'беременность', Tsundere: 'цундэрэ', Isekai: 'исекай', Cosplay: 'косплей',
};
function hentaiGenres(genres, tags) {
  const out = genresRu((genres || []).filter((g) => g !== 'Hentai'));
  for (const t of (tags || []).filter((x) => x && !x.isMediaSpoiler && (+x.rank || 0) >= 60).sort((a, b) => b.rank - a.rank)) {
    const ru = HTAG_RU[t.name];
    if (ru && !out.includes(ru)) out.push(ru);
  }
  return out.slice(0, 6);
}
// жанры и теги тайтла с MyAnimeList (обложка пришла оттуда): AniList знает его по idMal
async function hentaiInfo(idMal) {
  const body = JSON.stringify({ query: 'query($id:Int){Media(idMal:$id,type:ANIME){genres tags{name rank isMediaSpoiler}}}', variables: { id: +idMal } });
  const d = await cachedJson('https://graphql.anilist.co', { method: 'POST', body, headers: { 'content-type': 'application/json' } }, 7 * 86400);
  const m = (d && d.data && d.data.Media) || {};
  return { ru: '', genres: hentaiGenres(m.genres, m.tags) };
}
const KITSU_KIND = { TV: 'Аниме', movie: 'Аниме-фильм', OVA: 'OVA', ONA: 'ONA', special: 'Спецвыпуск', music: 'Клип' };
async function kitsu(q) {
  const d = await cachedJson('https://kitsu.io/api/edge/anime?page[limit]=8&filter[text]=' + encodeURIComponent(q), { headers: { accept: 'application/vnd.api+json' } }, 86400);
  return (d.data || []).map((x) => x && x.attributes).filter((a) => a && a.posterImage && (a.posterImage.large || a.posterImage.original)).map((a) => ({
    title: String((a.titles && a.titles.en) || a.canonicalTitle || '').slice(0, 140), sub: KITSU_KIND[a.subtype] || 'Аниме', year: String(a.startDate || '').slice(0, 4),
    art: a.posterImage.large || a.posterImage.original, thumb: a.posterImage.medium || a.posterImage.large, tall: true,
  }));
}
async function jikan(q, adult = false) {
  // взрослое — жанр Hentai (12) на MyAnimeList, обычное — с фильтром sfw
  const d = await cachedJson('https://api.jikan.moe/v4/anime?limit=8&' + (adult ? 'genres=12' : 'sfw=true') + '&q=' + encodeURIComponent(q), null, 86400);
  return (d.data || []).filter((a) => a && a.images && a.images.jpg && a.images.jpg.large_image_url).map((a) => ({
    title: String(a.title_english || a.title || '').slice(0, 140), sub: a.type === 'Movie' ? 'Аниме-фильм' : 'Аниме', year: a.year ? String(a.year) : '',
    art: a.images.jpg.large_image_url, thumb: a.images.jpg.image_url || a.images.jpg.large_image_url, tall: true,
    genres: genresRu((a.genres || []).map((g) => g && g.name)),
  }));
}
// MyAnimeList: быстрый поиск сайта (без ключа), в нём есть и взрослые тайтлы — для категории 18+, когда AniList не ответил
// (с адресов Cloudflare он бывает недоступен). Картинка в выдаче уменьшенная (/r/116x180/…): полная — тот же путь без /r/…
// и с «l» перед расширением
const MAL_KIND = { TV: 'Аниме', Movie: 'Аниме-фильм', OVA: 'OVA', ONA: 'ONA', Special: 'Спецвыпуск', 'TV Special': 'Спецвыпуск', Music: 'Клип' };
async function malSearch(q) {
  const d = await cachedJson('https://myanimelist.net/search/prefix.json?type=anime&v=1&keyword=' + encodeURIComponent(q), null, 86400);
  const items = ((d && d.categories) || []).flatMap((c) => (c && c.items) || []);
  return items.filter((a) => a && /^https:\/\/cdn\.myanimelist\.net\//.test(a.image_url || '') && !/questionmark/.test(a.image_url)).map((a) => {
    const thumb = a.image_url, art = thumb.replace(/\/r\/\d+x\d+\//, '/').replace(/\?.*$/, '').replace(/(\.\w+)$/, 'l$1');
    const p = a.payload || {};
    return { id: Number.isInteger(a.id) ? String(a.id) : '', title: String(a.name || '').slice(0, 140), sub: MAL_KIND[p.media_type] || 'Аниме', year: p.start_year ? String(p.start_year) : '', art, thumb, tall: true };
  });
}
// Shikimori: русские названия аниме, в том числе 18+ (censored=false). shikimori.one переехал на shikimori.io
const SHIKI = 'https://shikimori.io';
const SHIKI_KIND = { tv: 'Аниме', movie: 'Аниме-фильм', ova: 'OVA', ona: 'ONA', special: 'Спецвыпуск', tv_special: 'Спецвыпуск', music: 'Клип' };
async function shikiSearch(q) {
  const d = await cachedJson(`${SHIKI}/api/animes?limit=10&censored=false&search=` + encodeURIComponent(q), null, 86400);
  return (Array.isArray(d) ? d : []).filter((a) => a && Number.isInteger(a.id)).map((a) => {
    const img = a.image && typeof a.image.original === 'string' && /^\/system\//.test(a.image.original) && !/missing/.test(a.image.original) ? SHIKI + a.image.original : '';
    return { id: String(a.id), title: String(a.name || '').slice(0, 140), ru: String(a.russian || '').slice(0, 140), sub: SHIKI_KIND[a.kind] || 'Аниме',
      year: /^\d{4}/.test(a.aired_on || '') ? a.aired_on.slice(0, 4) : '', art: img, thumb: img && a.image.preview ? SHIKI + a.image.preview : img, tall: true, adult: a.rating === 'rx' || !a.rating };
  }).filter((a) => a.art || a.ru);
}
// жанры по-русски, только основные: из меток Wikidata («научно-фантастический фильм», «фильм-триллер»)
// и английских названий AniList / MyAnimeList (Sci-Fi, Slice of Life). Порядок — от самых определяющих
const GENRE_RULES = [
  ['мультфильм', /анимац|мультфильм|мультипликац|аниме|animation/], ['ужасы', /ужас|хоррор|сплэттер|horror/], ['фантастика', /фантаст|sci-?fi|mecha/],
  ['фэнтези', /фэнтез|fantasy/], ['супергерои', /супергер/], ['комедия', /комеди|юмор|comedy/], ['боевик', /боевик|экшн|^action$/],
  ['триллер', /триллер|саспенс|thriller|suspense/], ['криминал', /криминал|ограблен|гангстер|crime/], ['детектив', /детектив|тайна|нуар|mystery/],
  ['мелодрама', /мелодрам|романтич|romance/], ['приключения', /приключен|adventure/], ['психологический', /психолог|psychological/],
  ['сверхъестественное', /сверхъестеств|supernatural/], ['повседневность', /повседневн|slice of life/], ['военный', /военн/],
  ['вестерн', /вестерн/], ['мюзикл', /мюзикл|музыкальн|^music$/], ['исторический', /историч/], ['биография', /биограф/],
  ['документальный', /документ/], ['спорт', /спортивн|^sports?$/], ['семейный', /семейн|детск/], ['драма', /(?<!мело)драм|drama/],
];
function genresRu(list) {
  const got = new Set();
  for (const g of list || []) {
    const t = String(g || '').toLowerCase();
    for (const [name, re] of GENRE_RULES) if (re.test(t)) got.add(name);
  }
  return GENRE_RULES.map(([name]) => name).filter((n) => got.has(n)).slice(0, 3);
}
// by — режиссёр: имя на языке сайта (lang — ru, uk или en), нет такого — по-английски. Его подставляет «Новая оценка»
async function filmInfo(imdb, lang = 'ru') {
  const q = `SELECT ?ru (GROUP_CONCAT(DISTINCT ?g; separator="|") AS ?gs) (SAMPLE(COALESCE(?d1, ?d2)) AS ?dir) WHERE { ?f wdt:P345 "${imdb}". OPTIONAL { ?f rdfs:label ?ru FILTER(lang(?ru) = "ru") } OPTIONAL { ?f wdt:P136 ?gg. ?gg rdfs:label ?g FILTER(lang(?g) = "ru") } `
    + `OPTIONAL { ?f wdt:P57 ?dd. OPTIONAL { ?dd rdfs:label ?d1 FILTER(lang(?d1) = "${lang}") } OPTIONAL { ?dd rdfs:label ?d2 FILTER(lang(?d2) = "en") } } } GROUP BY ?ru LIMIT 1`;
  const d = await cachedJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { accept: 'application/sparql-results+json' } }, 7 * 86400);
  const b = ((d && d.results && d.results.bindings) || [])[0] || {};
  return { ru: b.ru ? String(b.ru.value).slice(0, 140) : '', genres: genresRu(b.gs ? String(b.gs.value).split('|') : []), by: b.dir ? String(b.dir.value).slice(0, 80) : '' };
}
// by — разработчик (первый из списка Steam)
async function gameInfo(appid) {
  const d = await cachedJson(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=russian&cc=US&filters=basic,genres,developers`, null, 7 * 86400);
  const g = (d && d[appid] && d[appid].success && d[appid].data) || {};
  const genres = (g.genres || []).map((x) => String((x && x.description) || '').toLowerCase()).filter(Boolean).slice(0, 3);
  const dev = Array.isArray(g.developers) && typeof g.developers[0] === 'string' ? g.developers[0].slice(0, 80) : '';
  return { ru: typeof g.name === 'string' ? g.name.slice(0, 140) : '', genres, by: dev };
}
const STEAM_ART = (id, file) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${file}`;
const ANI_KIND = { TV: 'Аниме', TV_SHORT: 'Аниме', MOVIE: 'Аниме-фильм', OVA: 'OVA', ONA: 'ONA', SPECIAL: 'Спецвыпуск', MANGA: 'Манга', ONE_SHOT: 'Манга', NOVEL: 'Ранобэ' };
// карточки игр Steam по кодам: list — [{ id, name }], пустое name берётся из Steam. Вертикальная обложка, у старых игр
// её может не быть — тогда шапка магазина. У новых игр картинки лежат по путям с хешем (…/apps/<id>/<хеш>/library_capsule.jpg):
// по старому пути без хеша Steam отдаёт серую заглушку, а у DLC — 404 (так было с Battlefield 6). Настоящие пути и тип
// (0 — игра, 4 — DLC) отдаёт IStoreBrowseService/GetItems одним запросом; не ответил — старые пути, как раньше
async function steamCards(list) {
  const found = (list || []).filter((i) => i && Number.isInteger(i.id));
  if (!found.length) return [];
  let info = null;
  try {
    const input = { ids: found.map((i) => ({ appid: i.id })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true } };
    const r = await cachedJson('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify(input)), null, 86400);
    info = new Map(((r && r.response && r.response.store_items) || []).filter((it) => it && it.appid).map((it) => [it.appid, it]));
  } catch (e) { info = null; }
  const asset = (it, file) => (file ? 'https://shared.akamai.steamstatic.com/store_item_assets/' + String(it.assets.asset_url_format || '').replace('${FILENAME}', file) : '');
  const out = [];
  for (const i of found) {
    const it = info && info.get(i.id);
    if (it && it.type !== 0) continue; // дополнения, паки, саундтреки — не игра
    const name = String(i.name || (it && it.name) || '').slice(0, 140);
    if (!name) continue;
    const a = it && it.assets && it.assets.asset_url_format ? it.assets : null;
    out.push({ id: String(i.id), title: name, sub: 'Игра', year: '',
      art: a ? asset(it, a.library_capsule_2x || a.library_capsule || a.header) : STEAM_ART(i.id, 'library_600x900.jpg'),
      alt: a ? asset(it, a.header || a.main_capsule) : STEAM_ART(i.id, 'header.jpg'), tall: true });
  }
  return out;
}
// обложки по названию для /covers и /works: по-русски Steam и сайты аниме ничего не находят — для кириллицы сначала
// ищем английское название (Wikidata, русская Википедия), потом транслит («Элден ринг» → Elden ring).
// У 18+ русское название понимает сам поиск (Shikimori), перевод не нужен
async function coverSearch(kind, q) {
  if (!Object.prototype.hasOwnProperty.call(COVER_FIND, kind)) return [];
  const ru = (kind === 'game' || kind === 'anime') && CYR.test(q);
  let items = ru ? [] : await COVER_FIND[kind](q).catch(() => []);
  if (ru) {
    const found = [];
    const titles = await latinTitles(q, kind);
    for (const t of titles) found.push(...(await COVER_FIND[kind](t).catch(() => [])));
    const tr = translit(q);
    if (!found.length && !titles.some((t) => t.toLowerCase() === tr.toLowerCase())) found.push(...(await COVER_FIND[kind](tr).catch(() => [])));
    items = found.concat(items);
  }
  const seen = new Set();
  return items.filter((c) => c.title && /^https:\/\//.test(c.art) && !seen.has(c.art) && seen.add(c.art));
}
const DZ_IMG = /^https:\/\/(cdn-images|e-cdns-images)\.dzcdn\.net\//;
const DZ_KIND = { album: 'Альбом', ep: 'EP', single: 'Сингл', compile: 'Сборник' };
const COVER_FIND = {
  // музыка: Deezer. iTunes браузер спрашивает сам, но небольших исполнителей там часто нет. Сначала альбомы, потом треки
  async music(q) {
    const get = (what) => cachedJson(`https://api.deezer.com/search/${what}?limit=8&q=${encodeURIComponent(q)}`, null, 86400).catch(() => ({}));
    const [al, tr] = await Promise.all([get('album'), get('track')]);
    const out = [];
    for (const a of al.data || []) {
      if (!a || !DZ_IMG.test(a.cover_xl || '')) continue;
      out.push({ id: '', title: String(a.title || '').slice(0, 140), artist: String((a.artist && a.artist.name) || '').slice(0, 80), sub: DZ_KIND[a.record_type] || 'Альбом', year: '', art: a.cover_xl, thumb: DZ_IMG.test(a.cover_medium || '') ? a.cover_medium : a.cover_xl, tall: false });
    }
    for (const t of tr.data || []) {
      const a = t && t.album;
      if (!a || !DZ_IMG.test(a.cover_xl || '')) continue;
      out.push({ id: '', title: String(t.title || '').slice(0, 140), artist: String((t.artist && t.artist.name) || '').slice(0, 80), sub: 'Трек', year: '', art: a.cover_xl, thumb: DZ_IMG.test(a.cover_medium || '') ? a.cover_medium : a.cover_xl, tall: false });
    }
    return out;
  },
  // Steam: вертикальная обложка, у старых игр её может не быть — тогда шапка магазина.
  // У новых игр картинки лежат по путям с хешем (…/apps/<id>/<хеш>/library_capsule.jpg): по старому пути без хеша
  // Steam отдаёт серую заглушку, а у DLC — 404 (так было с Battlefield 6). Настоящие пути и тип (0 — игра, 4 — DLC)
  // отдаёт IStoreBrowseService/GetItems одним запросом; не ответил — старые пути, как раньше
  async game(q) {
    const d = await cachedJson('https://store.steampowered.com/api/storesearch/?l=english&cc=US&term=' + encodeURIComponent(q), null, 86400);
    return steamCards((d.items || []).filter((i) => i && Number.isInteger(i.id) && !/\b(soundtrack|ost|artbook|dlc)\b/i.test(i.name || '')).slice(0, 12));
  },
  async movie(q) {
    const d = await cachedJson(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q.toLowerCase())}.json`, null, 86400);
    return (d.d || []).filter((i) => i && i.i && typeof i.i.imageUrl === 'string' && IMDB_KIND[i.qid]).map((i) => {
      const art = i.i.imageUrl.replace(/\._V1_[^/]*\.jpg$/, '._V1_QL80_UX600_.jpg');
      return { id: /^tt\d{5,10}$/.test(i.id) ? i.id : '', title: String(i.l || '').slice(0, 140), sub: IMDB_KIND[i.qid], year: i.y ? String(i.y) : '', art, thumb: art.replace('UX600', 'UX240'), tall: true };
    });
  },
  async book(q) {
    const d = await cachedJson('https://openlibrary.org/search.json?limit=12&fields=title,author_name,first_publish_year,cover_i&q=' + encodeURIComponent(q), null, 86400);
    return (d.docs || []).filter((b) => b && Number.isInteger(b.cover_i)).map((b) => ({
      title: String(b.title || '').slice(0, 140), sub: (b.author_name || []).slice(0, 2).join(', ').slice(0, 80), year: b.first_publish_year ? String(b.first_publish_year) : '',
      art: `https://covers.openlibrary.org/b/id/${b.cover_i}-L.jpg`, thumb: `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, tall: true,
    }));
  },
  // аниме: AniList, если он не ответил (с адресов Cloudflare бывает 403/429) — Kitsu, потом Jikan (MyAnimeList)
  async anime(q) {
    for (const find of [aniList, kitsu, jikan]) {
      try { const r = await find(q); if (r.length) return r; } catch (e) {}
    }
    return [];
  },
  // категория «Хентай» (18+): AniList со взрослыми тайтлами, не ответил — быстрый поиск MyAnimeList, потом Jikan по жанру Hentai.
  // Kitsu взрослое без входа не отдаёт. На страницах эти обложки размыты, пока не включён «Контент 18+»
  // Русские названия — с Shikimori (исключение: только для 18+, по просьбе владельца
  // сайта): его id совпадают с MyAnimeList, поэтому русское название приклеивается к любой найденной обложке (поле ru).
  // Запрос по-русски Shikimori переводит в оригинальное название; ничего не нашлось нигде — его же обложки
  async hentai(q) {
    const shiki = await shikiSearch(q).catch(() => []);
    const ruOf = new Map(shiki.map((a) => [a.id, a.ru]));
    const queries = CYR.test(q) ? [...new Set(shiki.slice(0, 2).map((a) => a.title))] : [q];
    let out = [];
    for (const s of queries) {
      for (const find of [(x) => aniList(x, true), malSearch, (x) => jikan(x, true)]) {
        try { const r = await find(s); if (r.length) { out.push(...r); break; } } catch (e) {}
      }
    }
    if (!out.length) out = shiki.filter((a) => a.adult);
    return out.map((c) => (c.id && ruOf.get(c.id) && !c.ru ? { ...c, ru: ruOf.get(c.id) } : c));
  },
};
// тип картинки по первым байтам (заголовкам чужих сайтов верить нельзя)
// ссылка наружу: только http(s), без внутренних имён и голых IP-адресов (в том числе записанных хитро: 0x7f.1, 2130706433), стандартные порты
function publicUrl(u) {
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (u.port && u.port !== '80' && u.port !== '443') return false;
  const h = u.hostname.toLowerCase().replace(/\.+$/, ''); // «localhost.» с точкой на конце — тот же localhost
  if (!h.includes('.') || /^[\d.]+$|^0x|^\[|:/.test(h)) return false;
  if (/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|arpa)$/.test(h)) return false;
  return true;
}
async function readCapped(res, max) {
  if (!res.body) return new ArrayBuffer(0);
  const reader = res.body.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await reader.cancel(); } catch (e) {} return null; }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out.buffer;
}
function imageType(buf) {
  const h = new Uint8Array(buf.slice(0, 16));
  if (h[0] === 0xff && h[1] === 0xd8) return 'image/jpeg';
  if (h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47) return 'image/png';
  if (h[0] === 0x47 && h[1] === 0x49 && h[2] === 0x46) return 'image/gif';
  if (h[0] === 0x52 && h[1] === 0x49 && h[8] === 0x57 && h[9] === 0x45) return 'image/webp';
  if (String.fromCharCode(...h.slice(4, 12)) === 'ftypavif') return 'image/avif';
  return '';
}
const b64 = (buf) => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};

// журнал для админки: без верного ключа — null
async function openNotes(key) {
  try {
    const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (ch) => ch.charCodeAt(0));
    const raw = b64(String(key));
    if (raw.length !== 32) return null;
    const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const box = b64(NOTES);
    const items = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12) }, k, box.slice(12))));
    return Array.isArray(items) ? items : null;
  } catch (e) { return null; }
}
// что человек открыл всем: id публичных оценок и есть ли хоть что-то открытое (оценка или тир-лист)
async function publicOf(env, uid) {
  const row = await env.DB.prepare('SELECT pub FROM shelves WHERE user_id = ?').bind(uid).first();
  let ids = [];
  try { ids = JSON.parse((row && row.pub) || '[]'); } catch (e) {}
  if (!Array.isArray(ids)) ids = [];
  const t = ids.length ? null : await env.DB.prepare('SELECT COUNT(*) AS n FROM tierlists WHERE user_id = ? AND pub = 1 AND private = 0 AND data IS NOT NULL').bind(uid).first();
  return { ids, any: ids.length > 0 || !!(t && t.n) };
}
async function canSee(env, me, uid) {
  if (!me) return false;
  if (uid === me.id) return true;
  const row = await link(env, me.id, uid);
  return !!row && row.status === 'accepted';
}

// смотреть чужое (профиль, друзья, реакции, комментарии, фото): друг или админ со входом в админку — как друг, но только читать.
// Реагировать и писать по-прежнему через canSee. Админ видит и оценки «только я», и закрытые тир-листы и фото (друзьям они не отдаются)
async function canView(env, request, me, uid) {
  if (await canSee(env, me, uid)) return true;
  return !!me && (await adminActiveCached(env, request, me));
}

// объявление из уровней и магазина (сезоны, тематическая неделя, скидка) — те же правила, что у вкладки «Объявление»
const annHelpers = {
  getAnnounce: async (env) => {
    const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'announce'").first();
    try { return r ? JSON.parse(r.v) : null; } catch (e) { return null; }
  },
  setAnnounce: async (env, a) => {
    if (!a) await env.DB.prepare("DELETE FROM meta WHERE k = 'announce'").run();
    else {
      const v = { id: String(a.id || randHex(6)).slice(0, 40), title: clip(String(a.title || ''), 80), text: clip(String(a.text || ''), 600), note: clip(String(a.note || '').trim(), 300), kind: ['info', 'warn', 'party', 'event'].includes(a.kind) ? a.kind : 'info', at: Date.now(), until: +a.until || 0, by: a.by || '' };
      await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('announce', ?)").bind(JSON.stringify(v)).run();
    }
    announceCache.at = 0;
    await pokePresence(env, { what: 'announce' });
  },
};
// адреса уровней (/api/levels/…, /api/admin/levels…) — в functions/_lib/levels-api.js
Object.assign(routes, makeLevelsRoutes({
  json, fail, readBody, adminActive, isAdmin, adminCandidate, adminLog,
  // новое в почте: человеку — сигнал по сокету, всем — по всем открытым сокетам
  poke: (env, uid) => pokePresence(env, { what: 'notify', to: uid, n: { kind: 'award' } }),
  pokeAll: (env) => pokePresence(env, { what: 'mail' }),
  // неделя началась или кончилась без своего объявления: вкладки с сокетом сами /api/announce не опрашивают
  pokeAnnounce: (env) => pokePresence(env, { what: 'announce' }),
  markNews: (request, r) => { if (r && r.news && r.news.length) lvNews.set(request, true); },
  // объявление (то же, что вкладка «Объявление» в админке): сезоны пишут о сбросе званий, неделя — о себе
  ...annHelpers,
}));
// сезон закрылся (первый запрос после срока или «Сбросить сейчас»): всем открытым вкладкам — «загляни за новостями»,
// там плашка «Новый сезон» и письмо в почте
onSeasonClose((env) => pokePresence(env, { what: 'mail' }));
// магазин за рофланы (/api/shop/…, /api/admin/shop…) — в functions/_lib/shop-api.js
Object.assign(routes, makeShopRoutes({ json, fail, readBody, adminActive, isAdmin, adminCandidate, adminLog, ...annHelpers }));

// письма об обновлениях (/api/mail/*, /api/admin/mailout*) — functions/_lib/mailout.js
Object.assign(routes, makeMailoutRoutes({
  json, fail, readBody, adminActive, adminLog, burst, clientIp, langOf, maskMail,
  pokeAll: (env) => pokePresence(env, { what: 'mail' }),
}));

// прогнозы на победителя сбора (/api/lots/:code/predict) — functions/_lib/lots-predict.js
Object.assign(routes, makePredictRoutes({ json, fail, readBody, burst, currentUser, lvGive, adminActiveCached }));
// загадка дня (/api/riddle…) — functions/_lib/riddle.js
Object.assign(routes, makeRiddleRoutes({ json, fail, readBody, burst, lvGive }));
Object.assign(routes, makeCatchRoutes({ json, fail, readBody, burst, lvGive })); // «Васян ловит еду» (/api/games/catch…) — functions/_lib/game-catch.js, страница /games/catch/
// «Угадай по пикселям» (/api/games/pixel…, только со входом) — functions/_lib/game-pixel.js, страница /games/pixel/
Object.assign(routes, makePixelRoutes({ json, fail, readBody, burst, lvGive, currentUser, clientIp, works: { cover: coverSearch, latin: latinTitles, translit, steam: steamCards, genres: genresRu } }));
Object.assign(routes, makeChronoRoutes({ json, fail, readBody, burst, clientIp, currentUser, lvGive, cachedJson })); // «Хронология» (/api/games/chrono…, и без входа) — functions/_lib/game-chrono.js, страница games/chrono/
// мини-игра «Выше или ниже» (/api/games/hilo…, только со входом) — functions/_lib/game-hilo.js, страница /games/hilo/
Object.assign(routes, makeHiloRoutes({ json, fail, readBody, burst, lvGive, currentUser, clientIp }));
// мини-игра «Васян Арена» (/api/games/arena…, только со входом; гость играет без сохранения) — functions/_lib/game-arena.js, страница /games/arena/
Object.assign(routes, makeArenaRoutes({ json, fail, readBody, burst, lvGive }));
// мини-игра «Тыгыдык» (/api/games/tygydyk…, только со входом; гость прыгает без сохранения) — functions/_lib/game-tygydyk.js, страница /games/tygydyk/
Object.assign(routes, makeTygydykRoutes({ json, fail, readBody, burst, lvGive }));
// головоломка «Логика Васяна» (/api/games/logic…, только со входом; гость решает без сохранения) — functions/_lib/game-logic.js,
// движок и уровни — games/logic/engine.js и levels.js (сервер сам прогоняет решение), страница /games/logic/
Object.assign(routes, makeLogicRoutes({ json, fail, readBody, burst, lvGive }));
// хоррор «Не-Васян» (/api/games/night…, только со входом; гость играет без сохранения) — functions/_lib/game-night.js,
// квартиры и ночь дня — games/night/maps.js (общий с сервером), страница /games/night/
Object.assign(routes, makeNightRoutes({ json, fail, readBody, burst, lvGive }));
// тир «Огуречная оборона» (/api/games/cukes…, только со входом) — functions/_lib/game-cukes.js, страница /games/cukes/
Object.assign(routes, makeCukesRoutes({ json, fail, readBody, burst, lvGive }));
// «Змейка с Васяном» и «Васян-сапёр» (/api/games/snake…, /api/games/mines…, только со входом) — functions/_lib/game-simple.js,
// game-snake.js, game-mines.js, game-cellar.js, страницы /games/snake/, /games/mines/ и /games/cellar/
Object.assign(routes, makeSnakeRoutes({ json, fail, readBody, burst, lvGive }));
Object.assign(routes, makeCellarRoutes({ json, fail, readBody, burst, lvGive }));
Object.assign(routes, makeMinesRoutes({ json, fail, readBody, burst, lvGive }));
// «Казуалстоун» (/api/games/duel…, только со входом) — functions/_lib/game-duel.js, страница /games/duel/
Object.assign(routes, makeDuelRoutes({ json, fail, readBody, burst, lvGive }));
Object.assign(routes, makeDuelPvpRoutes({ json, fail, readBody, burst, lvGive, link,
  poke: (env, uid, me, id, text) => pokePresence(env, { what: 'notify', to: uid, n: { kind: 'duel', from: pubUser(me), target: id, text: text || '' } }),
}));
// «Неделя игр» (/api/games/week, только со входом): очки недели по всем Играм Казуала, таблица с друзьями, награды топ-3 —
// functions/_lib/games-week.js, блок на странице /games/ (games/week.js)
Object.assign(routes, makeGamesWeekRoutes({ json, fail }));
// «Васян в гостях» (/api/vasyan/…, только со входом): Васян друга в его профиле — погладить и угостить, отношения к гостю,
// новости хозяину — functions/_lib/vasyan-visit.js, страница — /vasyan-visit.js (профиль), у хозяина — vasyan.js
Object.assign(routes, makeVasyanVisitRoutes({ json, fail, readBody, burst, adminCandidate, isAdmin }));
// «Ёлка» в профиле: игрушки, пожелания и подарки друзей к Новому году — functions/_lib/tree.js, страница — /tree.js
Object.assign(routes, makeTreeRoutes({ json, fail, readBody, burst, adminCandidate, isAdmin }));
// «Угадай оценку друга» (/api/guess) — functions/_lib/guess.js
Object.assign(routes, makeGuessRoutes({ json, fail, readBody, burst, lvGive }));
Object.assign(routes, makeAdviceRoutes({ json, fail, readBody, burst, poke: pokePresence }));
Object.assign(routes, makeDmRoutes({ json, fail, readBody, burst, poke: pokePresence }));
// уведомления в Telegram (/api/tg…, вебхук /api/tg/hook — в PUBLIC) — functions/_lib/tg.js
Object.assign(routes, makeDustRoutes({ json, fail, readBody, burst, tooMany }));
Object.assign(routes, makeTgRoutes({ json, fail, readBody, adminActive, passOk, bump, tooMany }));
// импорт игр из Steam в Мнение (/api/steam/…, ключ STEAM_KEY) — functions/_lib/steam.js
Object.assign(routes, makeSteamRoutes({ json, fail, burst }));
// «Вечер с друзьями»: вето в сборе лотов (/api/lots/:code/veto, /evening) — functions/_lib/lots-evening.js
Object.assign(routes, makeEveningRoutes({ json, fail, readBody, burst, currentUser, pokeRoom }));
// бинго для стрима в сборе лотов (/api/lots/:code/bingo) — functions/_lib/bingo.js
Object.assign(routes, makeBingoRoutes({ json, fail, readBody, burst, currentUser, lvGive, pokeRoom }));
// «Царь Горы» — турниры по ссылке (/api/king…) — functions/_lib/king.js, страница /king/
Object.assign(routes, makeKingRoutes({ json, fail, readBody, burst, clientIp, currentUser, lvGive, sha256 }));
// подборки оценок по ссылке (/api/collections…) — functions/_lib/collections.js
Object.assign(routes, makeCollectionRoutes({ json, fail, readBody, burst, tooMany, shareId }));
// публичные оценки произведения (GET /api/ratings/public) — functions/_lib/public-ratings.js
Object.assign(routes, makePublicRatingRoutes({ json, fail, burst, tooMany }));
// описание и трейлер для карточки «В планах» на колесе (functions/_lib/plan-info.js)
// «Приговор Васяна» и «Биржа рофланов» (/api/verdict…, /api/exchange…)
Object.assign(routes, makeVerdictRoutes({ json, fail, readBody, burst, clean: (v) => String(v == null ? '' : v).replace(SPOOF_RE, '').replace(/\s+/g, ' ') }), makeExchangeRoutes({ json, fail, readBody, burst }), makeCasinoRoutes({ json, fail, readBody, burst, isAdmin: async (env, request, me) => adminCandidate(me, env) && adminActive(env, request, me) }), makeMarketRoutes({ json, fail, readBody, burst, isAdmin: async (env, request, me) => adminCandidate(me, env) && adminActive(env, request, me) }), makeBankRoutes({ json, fail, readBody, burst }), makeFuturesRoutes({ json, fail, readBody, burst, clean: (v) => String(v == null ? '' : v).replace(SPOOF_RE, '').replace(/\s+/g, ' ') }));
Object.assign(routes, makePlanInfoRoutes({ json, fail, burst, clientIp }));
// «Тир-лист вместе» (/api/tiercoop…) — functions/_lib/tiercoop.js, страница tierlist/coop.js
Object.assign(routes, makeTierCoopRoutes({ json, fail, readBody, burst, currentUser, lvGive }));
// чат в комнатах — сбор лотов и «Царь Горы» (/api/chat…) — functions/_lib/chat.js, виджет /chat.js
Object.assign(routes, makeChatRoutes({ json, fail, readBody, burst, clientIp, currentUser, adminCandidate, adminActive, adminActiveCached, adminLog }));
// вход без пароля: по QR-коду и по коду из приложения (/api/qr/new, /api/qr/poll и /api/login/code — без входа,
// в PUBLIC) — functions/_lib/qr-login.js
const gate = makeGate({ json, fail, readBody, bump, tooMany, clientIp, netOf, sha256, randHex, sameHex, byLang, langOf, deviceLabel, newSession, ownUser, createUser, invited, passOk, cleanEmail, NEW_MAIL_RE,
  mailOn, sendMail, mailToken, isAdmin: isAdminAccount, NO_FREE_SQL, totpOf, secondFactor: secondFactorLimited, dropped: async (env, uid) => { await dropQr(env, uid); await pokePresence(env, { what: 'drop', ids: [uid] }); } });
Object.assign(routes, gate.routes);
Object.assign(routes, makeQrLoginRoutes({ json, fail, readBody, burst, bump, tooMany, clientIp, sha256, randHex, newSession, ownUser, deviceLabel, findLogin, totpOf, totpStep, secondFactor: secondFactorLimited, passOk, BAD_CODE, deviceGate: gate.deviceGate, loggedIn: gate.loggedIn }));

const OPTIONAL = new Set(['GET /users/resolve', 'GET /shelf/:id', 'GET /photo/:uid/:rid']);
const PUBLIC = new Set(['POST /register/confirm', 'POST /login/device', 'POST /login/notme', 'GET /chat', 'GET /chat/ws', 'GET /king/img', 'GET /plan/info', 'GET /lots/:code/predict', 'GET /lots/:code/veto', 'GET /lots/:code/bingo', 'GET /shop/look', 'GET /auth/options', 'POST /password/forgot', 'POST /password/reset', 'POST /email/verify', 'POST /imdb', 'POST /register', 'POST /login', 'POST /logout', 'POST /qr/new', 'POST /qr/poll', 'POST /login/code', 'POST /ping', 'GET /share/:id/img', 'GET /announce', 'GET /lots/:code', 'GET /lots/:code/hub', 'GET /lots/:code/ws', 'GET /presence/ws', 'GET /tierlist/:uid/:id', 'POST /tierlist-imgs/:uid', 'GET /mail/unsub', 'POST /mail/unsub', 'GET /levels/invite/who', 'POST /tg/hook']);
// код ссылки на отзыв: 12 знаков из 62 — около 71 бита случайности
const SHARE_RE = /^[A-Za-z0-9]{12}$/;
function shareId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return [...crypto.getRandomValues(new Uint8Array(24))].filter((b) => b < 248).slice(0, 12).map((b) => abc[b % 62]).join('').padEnd(12, 'x');
}
const onlineCache = { n: 0, at: 0 };
const announceCache = { v: null, at: 0 };
async function currentAnnounce(env) {
  const now = Date.now();
  if (announceCache.at < now - 5e3) {
    try { const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'announce'").first(); announceCache.v = r ? JSON.parse(r.v) : null; } catch (e) { announceCache.v = null; }
    announceCache.at = now;
  }
  const a = announceCache.v;
  return a && a.text && (!a.until || a.until > now) ? { id: a.id, title: a.title || '', text: a.text, note: a.note || '', kind: a.kind, until: +a.until || 0 } : null;
}
// идущая тематическая неделя для всех (и гостей): таймер внизу страницы. За какие действия — подписями
async function eventPub(env) {
  if (!levelsOn(env)) return null;
  let ev = null;
  try { ev = await currentEvent(env); } catch (e) {}
  return ev ? { id: ev.id, title: ev.title, mult: ev.mult, until: ev.until, kinds: (ev.kinds || []).map((k) => KIND_LABEL[k] || k), cats: (ev.cats || []).map((c) => (CAT_GROUPS[c] || {}).label || c) } : null;
}
let annSeenReady = false;
async function ensureAnnSeen(env) {
  if (annSeenReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS ann_seen (user_id TEXT NOT NULL, ann_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, ann_id))').run();
  annSeenReady = true;
}

// уведомление в Telegram — после ответа (waitUntil), чтобы не задерживать сам запрос
const laterOf = new WeakMap();
function tgLater(env, request, uid, kind, data) {
  const p = tgNotify(env, uid, kind, data, new URL(request.url).origin);
  const w = laterOf.get(request);
  if (w) { try { w(p); } catch (e) {} }
}

let dustDay = ''; // чтобы не ходить в базу за отметкой на каждый запрос
export async function onRequest({ request, env, params, waitUntil }) {
  const at = new Date(), today = at.toISOString().slice(0, 10);
  if (env.DB && typeof waitUntil === 'function' && dustDay !== today && at.getUTCHours() >= DAILY_HOUR) {
    dustDay = today;
    waitUntil(dustDaily(env).catch((e) => { dustDay = ''; console.error('dust daily', e && e.message); }));
  }
  if (typeof waitUntil === 'function') laterOf.set(request, waitUntil);
  const segs = [].concat(params.path || []);
  const path = '/' + segs.join('/');
  if (path === '/health') return json({ ok: !!env.DB });
  if (!env.DB) return fail(503, 'Сервер друзей ещё не подключён: нет базы данных.');

  let key = `${request.method} ${path}`;
  let arg = null;
  if (!routes[key] && segs.length === 2 && segs[0] === 'shelf') { key = `${request.method} /shelf/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'friends' && segs[1] === 'of') { key = `${request.method} /friends/of/:id`; arg = segs[2]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'dm') { key = `${request.method} /dm/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'advice' && segs[1] === 'with') { key = `${request.method} /advice/with/:id`; arg = segs[2]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'photo' && RID_RE.test(segs[1])) { key = `${request.method} /photo/:rid`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'photo' && RID_RE.test(segs[2])) { key = `${request.method} /photo/:uid/:rid`; arg = [segs[1], segs[2]]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'react' && RID_RE.test(segs[2])) { key = `${request.method} /react/:uid/:rid`; arg = [segs[1], segs[2]]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'admin' && ['ban', 'kick', 'rename', 'delete'].includes(segs[1]) && /^[0-9a-f]{24}$/.test(segs[2])) { key = `${request.method} /admin/${segs[1]}/:id`; arg = segs[2]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'admin' && segs[1] === 'comment' && /^[0-9a-f]{20}$/.test(segs[2])) { key = `${request.method} /admin/comment/:id`; arg = segs[2]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'comments' && CM_TARGET_RE.test(segs[2])) { key = `${request.method} /comments/:uid/:target`; arg = [segs[1], segs[2]]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'comment' && /^[0-9a-f]{20}$/.test(segs[1])) { key = `${request.method} /comment/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'photo-history' && HIST_KINDS.has(segs[1])) { key = `${request.method} /photo-history/:kind`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'tierlist' && TIER_ID_RE.test(segs[2])) { key = `${request.method} /tierlist/:uid/:id`; arg = [segs[1], segs[2]]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'tierlist' && TIER_ID_RE.test(segs[1])) { key = `${request.method} /tierlist/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'tierlist-img' && TIER_IMG_RE.test(segs[1])) { key = `${request.method} /tierlist-img/:key`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'tierlist-imgs') { key = `${request.method} /tierlist-imgs/:uid`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'reacts') { key = `${request.method} /reacts/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'lots' && SHARE_RE.test(segs[1])) { key = `${request.method} /lots/:code`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && /^[0-9a-f]{16}$/.test(segs[2])) { key = `${request.method} /lots/:code/:lot`; arg = [segs[1], segs[2]]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'live') { key = `${request.method} /lots/:code/live`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'drop') { key = `${request.method} /lots/:code/drop`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'spin') { key = `${request.method} /lots/:code/spin`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'twitch') { key = `${request.method} /lots/:code/twitch`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'ws') { key = `${request.method} /lots/:code/ws`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'hub') { key = `${request.method} /lots/:code/hub`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && segs[2] === 'predict') { key = `${request.method} /lots/:code/predict`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'lots' && SHARE_RE.test(segs[1]) && (segs[2] === 'veto' || segs[2] === 'evening' || segs[2] === 'bingo')) { key = `${request.method} /lots/:code/${segs[2]}`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'sessions' && /^[0-9a-f]{16}$/.test(segs[1])) { key = `${request.method} /sessions/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 2 && segs[0] === 'share' && SHARE_RE.test(segs[1])) { key = `${request.method} /share/:id`; arg = segs[1]; }
  if (!routes[key] && segs.length === 3 && segs[0] === 'share' && segs[2] === 'img' && SHARE_RE.test(segs[1])) { key = `${request.method} /share/:id/img`; arg = segs[1]; }
  const handler = routes[key];
  if (!handler) return fail(404, 'Нет такого адреса.');
  const ip = netOf(clientIp(request));
  // щедро: за одним адресом бывает много людей (мобильный интернет), а доска друга с фото — это десятки запросов
  const slow = burst('all:' + ip, 900, 60e3) || (request.method !== 'GET' && burst('w:' + ip, 150, 60e3));
  if (slow) return new Response(JSON.stringify({ error: 'Слишком много запросов, подожди немного.' }), { status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': String(slow) } });

  try {
    await ensureScheme(env);
    let me = null;
    if (OPTIONAL.has(key)) { // профиль по ссылке: гость тоже читает, но только открытое всем
      try { me = await currentUser(env, request); } catch (e) {}
      if (me && me.banned) me = null;
    } else if (!PUBLIC.has(key)) {
      me = await currentUser(env, request);
      if (!me) return fail(401, 'Нужно войти в онлайн-аккаунт.');
      if (me.banned) return fail(403, 'Аккаунт заблокирован администрацией' + (me.ban_reason ? ': ' + me.ban_reason : '.'));
    }
    // и для открытых адресов тоже: вошедший без почты не пишет ничего от имени аккаунта
    if (request.method !== 'GET' && !GATE_OK.has(key) && mailOn(env) && gated(env, me || await currentUser(env, request))) {
      return json({ error: NEED_EMAIL, needEmail: true }, 403);
    }
    const res = await handler({ env, request, me, arg, waitUntil });
    if (lvNews.has(request) && res && res.headers) { try { res.headers.set('x-levels', '1'); } catch (e) {} }
    return res;
  } catch (e) {
    if (e instanceof TooBig) return fail(413, 'Слишком большой запрос.');
    console.error(e);
    return fail(500, 'Ошибка сервера, попробуй ещё раз.');
  }
}
