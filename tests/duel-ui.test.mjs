// «Казуалстоун», страница: в app.js нет двух функций с одним именем — вторая молча перекрывает первую
// (так перестало работать перетаскивание карт). node --test tests/duel-ui.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('казуалстоун: имена функций в app.js не повторяются', () => {
  const src = readFileSync(new URL('../games/duel/app.js', import.meta.url), 'utf8');
  const seen = new Set(), twice = [];
  for (const [, name] of src.matchAll(/^  (?:async )?function (\w+)\(/gm)) { if (seen.has(name)) twice.push(name); seen.add(name); }
  assert.deepEqual(twice, []);
});
