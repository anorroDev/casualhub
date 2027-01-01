// «Затопленный подвал»: потолок счёта, этажи и регистрация игры
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { maxScore, MAX_SCORE, PLAY_MIN } from '../functions/_lib/game-cellar.js';
import { RULES } from '../functions/_lib/levels.js';
import { WEEK_GAMES } from '../functions/_lib/games-week.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('потолок счёта растёт со временем, но конечен', () => {
  assert.equal(maxScore(0), 150);
  assert.ok(maxScore(60e3) > maxScore(10e3));
  assert.equal(maxScore(Number.MAX_SAFE_INTEGER), MAX_SCORE);
  // полный забег: 30 комнат, 180 врагов, 3 босса и победа — за 4 минуты проходит
  assert.ok(maxScore(240e3) >= 30 * 10 + 180 + 300 + 200);
  assert.ok(PLAY_MIN > 0 && PLAY_MIN < maxScore(0));
});

test('этаж: 7–10 связных комнат, особые комнаты — тупики', () => {
  const window = {};
  new Function('window', src('games/cellar/map.js'))(window);
  const near = (rooms, r) => rooms.filter((q) => Math.abs(q.x - r.x) + Math.abs(q.y - r.y) === 1);
  for (let i = 0; i < 500; i++) {
    const rooms = window.CellarMap.floor();
    assert.ok(rooms.length >= 7 && rooms.length <= 10);
    assert.equal(new Set(rooms.map((r) => r.x + ',' + r.y)).size, rooms.length);
    for (const type of ['start', 'boss', 'treasure', 'shop']) assert.equal(rooms.filter((r) => r.type === type).length, 1, type);
    for (const r of rooms.filter((q) => ['boss', 'treasure', 'shop'].includes(q.type))) assert.equal(near(rooms, r).length, 1, r.type);
    const seen = new Set([rooms[0]]);
    for (const r of seen) for (const q of near(rooms, r)) seen.add(q);
    assert.equal(seen.size, rooms.length, 'все комнаты достижимы');
  }
});

test('игра подключена: опыт, неделя игр, API, карточка и картинки', () => {
  assert.equal(RULES.cellar_play.day, 1);
  assert.ok(WEEK_GAMES.some((g) => g.id === 'cellar'));
  assert.match(src('functions/api/[[path]].js'), /makeCellarRoutes\(\{/);
  assert.match(src('rt/backup.js'), /'cellar_runs'/);
  assert.match(src('games/index.html'), /href="\/games\/cellar\/"/);
  assert.match(src('games/sound.js'), /\n {4}cellar: \{/);
  const html = src('games/cellar/index.html');
  for (const s of ['/games/gate.js', '/games/full.js', '/games/sound.js', '/games/simple.js', '/games/cellar/map.js', 'id="clOver"']) assert.ok(html.includes(s), s);
  assert.doesNotMatch(html, /\son[a-z]+="/);
  const names = src('games/cellar/app.js').match(/for \(const n of '([^']+)'/)[1].split(' ');
  for (const n of names) assert.ok(existsSync(new URL(`../games/cellar/art/${n}.webp`, import.meta.url)), n);
  // каждый враг этажа и каждый босс — с картинкой в списке загрузки
  const app = src('games/cellar/app.js');
  const foes = app.slice(app.indexOf('const POOLS'), app.indexOf('const SKIN'));
  for (const [, n] of foes.matchAll(/(?:n: |[[,] )'([a-z]+)'/g)) assert.ok(names.includes(n), n);
});
