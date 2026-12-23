import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// кусок «const ИМЯ = …;» верхнего уровня (или с отступом в util.js) — значение целиком
const decl = (code, name, end) => {
  const m = code.match(new RegExp(`const ${name} = ([\\s\\S]*?${end});`));
  assert.ok(m, `нет объявления ${name}`);
  return vm.runInNewContext(`(${m[1]})`);
};

test('стандартные категории и критерии Мнения переводятся: все их названия есть в UI_NAMES (util.js)', () => {
  const app = src('opinion/app.js');
  const templates = [...decl(app, 'STARTERS', '\\n\\]'), ...decl(app, 'CAT_TEMPLATES', '\\n\\]'),
    { criteria: decl(app, 'NEW_CAT_CRITERIA', '\\n\\]') }];
  const names = templates.flatMap((t) => [t.name, ...t.criteria.map((c) => c.name)]).filter(Boolean);
  const ui = decl(src('util.js'), 'UI_NAMES', '\\]\\)');
  const has = new Set([...ui]);
  assert.deepEqual([...new Set(names)].filter((n) => !has.has(n)), []);
});
