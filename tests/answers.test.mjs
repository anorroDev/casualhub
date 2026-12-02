// Ответы игр зашифрованы (functions/_lib/answers.js): шифр открывается только своим ключом, в открытом репозитории ответов
// открытым текстом нет, а с ключом внутри — все загадки и решения всех задач дня. node --test tests/answers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { seal, open, answers } from '../functions/_lib/answers.js';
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

test('в репозитории ответов открытым текстом нет', () => {
  assert.match(SEALED, /^aesgcm1\.[\w-]+\.[\w-]+$/, 'ответы — только шифром');
  assert.ok(!/\{ t: '(game|movie|series|anime)'/.test(src('functions/_lib/riddle.js')), 'загадок в riddle.js нет');
  assert.ok(!has('functions/_lib/logic-sol.js'), 'решений задач дня открытым текстом нет');
  assert.ok(!has('tests/logic-solver.mjs'), 'решатель — только в secret/');
  assert.ok(/^secret\/$/m.test(src('.gitignore')), 'secret/ — в .gitignore');
  assert.ok(/^\/tools\/\*/m.test(src('_redirects')), 'tools/ сайту не отдаётся');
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
