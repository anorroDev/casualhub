// Казуал Хаб: ответы игр — зашифрованы. Репозиторий открытый, поэтому ответы «Загадки дня» (из того же списка — картинки
// «Угадай по пикселям» и годы «Хронологии») и решения задач дня «Логики Васяна» лежат в answers.sealed.js шифром
// AES-GCM: { v, riddles: [загадки, формат — в riddle.js], logic: { id задачи дня: решение } }.
// Ключ — секрет ANSWERS_KEY (32 байта в base64url): в Cloudflare Pages (переменные проекта, тип «секрет») и локально —
// secret/answers.key (папка secret/ в git не идёт; ключ передавать только лично, не в git и не в чат). Без ключа answers()
// бросает ошибку, а тесты с ответами пропускаются. Править ответы: node tools/answers.mjs open → secret/answers.json →
// правка → node tools/answers.mjs seal (порядок загадок и задач не менять, новые — в конец).
// Работает и в Worker'е, и в Node: только WebCrypto, atob и btoa.
import SEALED from './answers.sealed.js';

const PREFIX = 'aesgcm1';
const enc = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const dec = (s) => {
  const b = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const t = atob(b + '='.repeat((4 - (b.length % 4)) % 4)), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
};
async function keyOf(k, use) {
  let raw = null;
  try { raw = dec(String(k || '').trim()); } catch (e) { /* не base64url */ }
  if (!raw || raw.length !== 32) throw new Error('Ключ ответов — 32 байта в base64url.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
}
// зашифровать (tools/answers.mjs): каждый раз новый iv, поэтому шифр меняется, даже если ответы те же
export async function seal(data, k) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(k, 'encrypt'), new TextEncoder().encode(JSON.stringify(data))));
  return `${PREFIX}.${enc(iv)}.${enc(ct)}`;
}
export async function open(sealed, k) {
  // ровно три части, только буквы base64url, iv — 12 байт (16 знаков): хвост после шифра, пробелы и iv другой длины — не наш шифр
  const m = /^([a-z0-9]+)\.([\w-]{16})\.([\w-]+)$/.exec(String(sealed || ''));
  if (!m || m[1] !== PREFIX) throw new Error('Шифр ответов — не того формата.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dec(m[2]) }, await keyOf(k, 'decrypt'), dec(m[3]));
  return JSON.parse(new TextDecoder().decode(pt));
}

// ответы — один раз на процесс (в Worker'е — на изолят): расшифровка ~миллисекунда, дальше из памяти
let cache = null, pending = null;
export async function answers(env) {
  if (cache) return cache;
  const k = env && env.ANSWERS_KEY;
  if (!k) throw new Error('Нет ключа ответов (ANSWERS_KEY).');
  if (!pending) pending = open(SEALED, k).then((d) => (cache = d), (e) => { pending = null; throw e; });
  return pending;
}

// непрозрачный номер для страницы (id карточек «Хронологии»): HMAC-SHA256 от метки, 12 знаков base64url. Ключ HMAC — свой,
// выведенный из ANSWERS_KEY (не тот же, что у шифра): без ключа по номеру не узнать, что за ним стоит, — например, место
// тайтла в POOL, по которому и открытому порядку дней считаются загадки и картинки будущих дней
const macs = new Map(); // ANSWERS_KEY → обещание ключа HMAC
export async function blindId(env, label) {
  const k = env && env.ANSWERS_KEY;
  if (!k) throw new Error('Нет ключа ответов (ANSWERS_KEY).');
  let p = macs.get(k);
  if (!p) {
    p = crypto.subtle.digest('SHA-256', new TextEncoder().encode('casualhub-blind-id:' + k))
      .then((raw) => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
    macs.set(k, p);
    p.catch(() => macs.delete(k));
  }
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await p, new TextEncoder().encode(String(label))));
  return enc(sig.slice(0, 9));
}

// ---------- случай по ключу (порядок дней) ----------
// С SECRET_FROM (riddle.js) загадка дня, картинка «Пикселей» и набор «Хронологии» выбираются случаем по ключу, а не открытым
// зерном: старый список загадок с подсказками утёк (PR #6–28 и клоны до 2 декабря 2026), и по открытому порядку из него
// считался бы ответ любого будущего дня. Ключ SipHash-2-4 (128 бит) выводится из ANSWERS_KEY (свой, не тот, что у шифра и
// blindId); по метке («riddle:3», «chrono:2026-12-05:hard») SipHash даёт 128 бит зерна sfc32. Синхронно: riddleOf,
// candidatesOf и chronoOf остаются обычными функциями, ключ заранее грузит loadOrderKey (его зовёт loadPool).
const M64 = 0xffffffffffffffffn;
const rotl = (x, b) => ((x << b) | (x >> (64n - b))) & M64;
const le64 = (u8, at) => { let x = 0n; for (let i = 7; i >= 0; i--) x = (x << 8n) | BigInt(u8[at + i]); return x; };
export function sipHash(k0, k1, msg) {
  const m = typeof msg === 'string' ? new TextEncoder().encode(msg) : msg;
  let v0 = k0 ^ 0x736f6d6570736575n, v1 = k1 ^ 0x646f72616e646f6dn, v2 = k0 ^ 0x6c7967656e657261n, v3 = k1 ^ 0x7465646279746573n;
  const round = () => {
    v0 = (v0 + v1) & M64; v1 = rotl(v1, 13n) ^ v0; v0 = rotl(v0, 32n);
    v2 = (v2 + v3) & M64; v3 = rotl(v3, 16n) ^ v2;
    v0 = (v0 + v3) & M64; v3 = rotl(v3, 21n) ^ v0;
    v2 = (v2 + v1) & M64; v1 = rotl(v1, 17n) ^ v2; v2 = rotl(v2, 32n);
  };
  const word = (w) => { v3 ^= w; round(); round(); v0 ^= w; };
  const n = m.length, end = n - (n % 8);
  for (let i = 0; i < end; i += 8) word(le64(m, i));
  let last = BigInt(n & 255) << 56n;
  for (let i = end; i < n; i++) last |= BigInt(m[i]) << BigInt(8 * (i - end));
  word(last);
  v2 ^= 0xffn; round(); round(); round(); round();
  return v0 ^ v1 ^ v2 ^ v3;
}
let ORDER_KEY = null; // { src: ANSWERS_KEY, k0, k1, gen }
let orderGen = 0;
export async function loadOrderKey(env) {
  const k = env && env.ANSWERS_KEY;
  if (!k) throw new Error('Нет ключа ответов (ANSWERS_KEY).');
  if (ORDER_KEY && ORDER_KEY.src === k) return;
  const raw = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('casualhub-day-order:' + k)));
  ORDER_KEY = { src: k, k0: le64(raw, 0), k1: le64(raw, 8), gen: ++orderGen };
}
// меняется вместе с ключом: посчитанное по прошлому ключу (круги загадок, наборы «Хронологии») — пересчитать
export const orderKeyGen = () => (ORDER_KEY ? ORDER_KEY.gen : 0);
// случайные числа [0, 1) по метке — sfc32 со 128-битным зерном из SipHash
export function keyedRng(tag) {
  if (!ORDER_KEY) throw new Error('Ключ порядка дней не загружен (loadOrderKey).');
  const a = sipHash(ORDER_KEY.k0, ORDER_KEY.k1, tag + '#0'), b = sipHash(ORDER_KEY.k0, ORDER_KEY.k1, tag + '#1');
  let s0 = Number(a & 0xffffffffn) | 0, s1 = Number(a >> 32n) | 0, s2 = Number(b & 0xffffffffn) | 0, s3 = Number(b >> 32n) | 0;
  const next = () => {
    const t = (((s0 + s1) | 0) + s3) | 0;
    s3 = (s3 + 1) | 0;
    s0 = s1 ^ (s1 >>> 9);
    s1 = (s2 + (s2 << 3)) | 0;
    s2 = (((s2 << 21) | (s2 >>> 11)) + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 15; i++) next();
  return next;
}
