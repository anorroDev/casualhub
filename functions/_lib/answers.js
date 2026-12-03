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
