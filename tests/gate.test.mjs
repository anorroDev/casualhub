// Экран «Войди, чтобы играть» (games/gate.js). node --test tests/gate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('экран «Войди» берёт цвета темы сайта (--panel, --ink, --accent): в тёмной теме карточка не белая', () => {
  const g = readFileSync(new URL('../games/gate.js', import.meta.url), 'utf8');
  assert.ok(g.includes('var(--panel,') && g.includes('var(--ink,') && g.includes('var(--accent,'));
  assert.ok(!g.includes('--surface'), '--surface в темах не определён: тёмный текст был бы на белом');
});

