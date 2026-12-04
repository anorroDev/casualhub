// Описания «Хронологии» не говорят «пять»: карточек 4–8 по сложности. node --test tests/chrono-desc.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../functions/_lib/game-chrono.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('карточка и описания Хронологии: «от 4 до 8 карточек» совпадает с LEVELS, «пяти» нигде нет', () => {
  const ns = LEVELS.map((l) => l.n);
  assert.deepEqual([Math.min(...ns), Math.max(...ns)], [4, 8]);
  for (const f of ['games/index.html', 'games/chrono/index.html', 'functions/_lib/levels.js']) {
    assert.ok(!/[Пп]ять игр|пять игр/.test(src(f)), f);
  }
  assert.ok(src('games/chrono/index.html').includes('от 4 до 8 карточек'));
});

