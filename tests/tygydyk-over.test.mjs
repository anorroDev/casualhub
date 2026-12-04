// Окно итога «Тыгыдыка» не просвечивает: чтобы текст читался, фон окна — почти непрозрачный. node --test tests/tygydyk-over.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('фон .cg-over в Тыгыдыке — не менее 95% --panel: башня и Васян не просвечивают через итог', () => {
  const css = readFileSync(new URL('../games/tygydyk/index.html', import.meta.url), 'utf8');
  const m = /\.cg-over \{[^}]*background: color-mix\(in srgb, var\(--panel\) (\d+)%, transparent\)/.exec(css);
  assert.ok(m, '.cg-over с фоном найден');
  assert.ok(+m[1] >= 95, 'непрозрачность ' + m[1] + '%');
});

