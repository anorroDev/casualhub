// Ответы игр зашифрованы (functions/_lib/answers.js): шифр открывается только своим ключом, в открытом репозитории ответов
// открытым текстом нет, а с ключом внутри — все загадки и решения всех задач дня. node --test tests/answers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { seal, open, answers, sipHash, loadOrderKey, keyedRng } from '../functions/_lib/answers.js';
import SEALED from '../functions/_lib/answers.sealed.js';
import '../games/logic/levels.js';
import { ANSWERS_KEY, NO_KEY } from './answers-key.mjs';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const has = (f) => existsSync(new URL('../' + f, import.meta.url));

test('шифр: открывается тем же ключом, чужой ключ и порча — ошибка', async () => {
  const k = randomBytes(32).toString('base64url'), other = randomBytes(32).toString('base64url');
  const data = { v: 1, riddles: [{ a: 'Тест', y: 2000 }], logic: { d1: [{ i: 1, k: 'c' }] } };
  const s = await seal(data, k);
  assert.match(s, /^aesgcm1\.[\w-]+\.[\w-]+$/);
  assert.notEqual(await seal(data, k), s, 'каждый раз новый iv');
  assert.deepEqual(await open(s, k), data);
  await assert.rejects(open(s, other));
  await assert.rejects(open(s.slice(0, -4) + 'AAAA', k));
  await assert.rejects(seal(data, 'короткий'), /32 байта/);
});

test('шифр: формат строгий — хвост, пробелы, чужая метка и iv другой длины не принимаются', async () => {
  const k = randomBytes(32).toString('base64url');
  const s = await seal({ v: 1, riddles: [], logic: {} }, k);
  const [p, iv, ct] = s.split('.');
  assert.equal(iv.length, 16, 'iv — 12 байт');
  for (const bad of [s + '.хвост', s + '.AAAA', ' ' + s, s + '\n', 'aesgcm2.' + iv + '.' + ct, p + '.' + iv + 'AAAA.' + ct, p + '.' + iv.slice(4) + '.' + ct, p + '.' + iv + '.', p + '.' + iv + '.' + ct.slice(0, 8) + ' ' + ct.slice(8), '', null]) {
    await assert.rejects(open(bad, k), /не того формата/, String(bad).slice(0, 12));
  }
  // шифр с iv не в 12 байт — настоящий AES-GCM тем же ключом, но не наш формат
  const raw = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), 'AES-GCM', false, ['encrypt']);
  const iv16 = randomBytes(16), ct16 = Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv16 }, raw, Buffer.from('{"v":1}')));
  await assert.rejects(open('aesgcm1.' + iv16.toString('base64url') + '.' + ct16.toString('base64url'), k), /не того формата/);
});

// выдуманные загадки: POOL здесь никто не расшифровывал (loadPool не зовётся), в него кладутся свои строки
test('порядок и названия, посчитанные по пустому POOL, не запоминаются навсегда', async () => {
  const { POOL, riddleOf, namesOf } = await import('../functions/_lib/riddle.js');
  const pixel = await import('../functions/_lib/game-pixel.js');
  assert.equal(POOL.length, 0, 'в этом файле POOL не расшифрован');
  assert.equal(riddleOf('2026-12-03').r, undefined); // кто-то позвал раньше loadPool
  assert.equal(riddleOf('2027-02-03').r, undefined, 'и в днях по ключу — без ключа и без зацикливания');
  assert.deepEqual(namesOf(), []);
  assert.deepEqual(pixel.namesOf(), []);
  assert.deepEqual(pixel.candidatesOf('2026-12-03'), []);
  try {
    POOL.push(...Array.from({ length: 7 }, (_, i) => ({ t: 'game', a: 'Выдумка ' + i, en: 'Fiction ' + i, y: 1990 + i, g: 'жанр', by: 'кто-то', d: 'описание' })));
    const seen = new Set();
    // дни до SECRET_FROM: с него круги считаются по ключу, а его в этом файле нет
    for (let i = 0; i < 7; i++) { const r = riddleOf('2026-11-2' + i).r; assert.ok(r && r.a, 'загадка дня есть'); seen.add(r.a); }
    assert.equal(seen.size, 7, 'за круг — все загадки');
    assert.equal(namesOf().length, 14);
    assert.equal(pixel.namesOf().length, 7);
    const c = pixel.candidatesOf('2026-12-03');
    assert.equal(c.length, 6, 'все, кроме загадки дня');
    assert.ok(c.every((i) => POOL[i]));
  } finally { POOL.length = 0; }
});

test('в репозитории ответов открытым текстом нет', () => {
  assert.match(SEALED, /^aesgcm1\.[\w-]+\.[\w-]+$/, 'ответы — только шифром');
  assert.ok(!/\{ t: '(game|movie|series|anime)'/.test(src('functions/_lib/riddle.js')), 'загадок в riddle.js нет');
  assert.ok(!has('functions/_lib/logic-sol.js'), 'решений задач дня открытым текстом нет');
  assert.ok(!has('tests/logic-solver.mjs'), 'решатель — только в secret/');
  assert.ok(/^secret\/$/m.test(src('.gitignore')), 'secret/ — в .gitignore');
  assert.ok(/^\/tools\/\*/m.test(src('_redirects')), 'tools/ сайту не отдаётся');
  // корень репозитория — это сайт: при выкладке из папки (wrangler pages deploy .) .gitignore не действует
  assert.ok(/^\/secret\/\*\s+\/\s+302$/m.test(src('_redirects')), 'secret/ (ключ и открытый текст) сайту не отдаётся');
  for (const L of globalThis.CasualLogicLevels.DAILY) assert.ok(!('sol' in L), 'у задачи дня на странице нет решения: ' + L.id);
});

test('без ключа ответы не открываются', async () => {
  await assert.rejects(answers({}), /ANSWERS_KEY/);
});

test('с ключом: все загадки и решения всех задач дня', { skip: NO_KEY }, async () => {
  const d = await answers({ ANSWERS_KEY });
  assert.ok(Array.isArray(d.riddles) && d.riddles.length >= 60, 'загадок: ' + (d.riddles || []).length);
  for (const r of d.riddles) assert.ok(r.t && r.a && Number.isInteger(r.y), 'загадка: ' + r.a);
  assert.deepEqual(Object.keys(d.logic), globalThis.CasualLogicLevels.DAILY.map((L) => L.id), 'решения — у всех задач дня, по порядку');
});

// порядок дней загадки, «Пикселей» и «Хронологии» с SECRET_FROM (riddle.js) — случай по ключу: SipHash-2-4 по ключу,
// выведенному из ANSWERS_KEY, даёт зерно sfc32 на каждую метку
test('SipHash-2-4: эталонные значения из статьи авторов', () => {
  const k0 = 0x0706050403020100n, k1 = 0x0f0e0d0c0b0a0908n; // ключ 00 01 … 0f
  assert.equal(sipHash(k0, k1, new Uint8Array(0)), 0x726fdb47dd0e0e31n);
  assert.equal(sipHash(k0, k1, Uint8Array.from({ length: 15 }, (_, i) => i)), 0xa129ca6149be45e5n);
});

test('случай по ключу ответов: та же метка — те же числа, другая метка или другой ключ — другие', async () => {
  const take = (r) => Array.from({ length: 12 }, () => r());
  await loadOrderKey({ ANSWERS_KEY: 'ключ-один' });
  const a = take(keyedRng('riddle:1'));
  assert.deepEqual(take(keyedRng('riddle:1')), a);
  assert.ok(a.every((x) => x >= 0 && x < 1) && new Set(a).size === a.length);
  assert.notDeepEqual(take(keyedRng('riddle:2')), a);
  await loadOrderKey({ ANSWERS_KEY: 'ключ-два' });
  assert.notDeepEqual(take(keyedRng('riddle:1')), a);
  await assert.rejects(loadOrderKey({}), /ANSWERS_KEY/);
});
