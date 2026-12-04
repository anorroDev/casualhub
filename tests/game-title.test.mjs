// Заголовок игр по буквам (games/title.js): у всех игр с <h1 id="cgTitle"> подключён. node --test tests/game-title.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('игры с заголовком cgTitle подключают games/title.js; у тех, у кого буквы уже в своём app.js, его нет (не дважды)', () => {
  for (const g of ['tygydyk', 'arena', 'catch', 'cukes', 'logic', 'night']) {
    const html = src('games/' + g + '/index.html');
    assert.ok(html.includes('id="cgTitle"'), g);
    assert.ok(html.includes('<script src="/games/title.js"></script>'), g + ': title.js');
  }
  for (const g of ['chrono', 'hilo', 'pixel']) assert.ok(!src('games/' + g + '/index.html').includes('/games/title.js'), g + ': буквы уже в app.js');
  const js = src('games/title.js');
  assert.ok(js.includes('ch-wave') && js.includes('ch-in') && js.includes('u-hop'), 'волна по кадрам и виды');
  assert.ok(js.includes('prefers-reduced-motion: reduce'), 'при «меньше движения» не трогаем');
});
