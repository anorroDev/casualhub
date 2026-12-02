// Сложность Игр Казуала: пять уровней одни у страницы (games/diff.js), сервера (functions/_lib/game-diff.js) и «Васян
// Арены» (games/arena/rules.js); выбор запоминается для каждой игры; кнопки. node --test tests/game-diff.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DIFF, DIFF_DEF, diffOf, isRated, scoreIn } from '../functions/_lib/game-diff.js';
import { DIFF as ARENA_DIFF } from '../functions/_lib/game-arena.js';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));
function page(store = {}) {
  const head = { children: [], appendChild(n) { this.children.push(n); } };
  const ctx = {
    window: {}, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { head, getElementById: (id) => head.children.find((n) => n.id === id) || null, createElement: () => ({}) },
  };
  vm.createContext(ctx);
  vm.runInContext(src('games/diff.js'), ctx);
  return { D: ctx.window.CasualDiff, store, head };
}

test('пять уровней — одни у страницы, сервера и Арены; «Дефолтный» по умолчанию, «Казуальный» — не в зачёт', () => {
  const { D } = page();
  assert.deepEqual(plain(D.LIST.map(({ id, score, rated }) => ({ id, score, rated }))), plain(DIFF));
  assert.deepEqual(plain(D.LIST.map((d) => d.name)), ['Казуальный', 'Дефолтный', 'Сложный', 'Жестокий', 'Хардкорщик']);
  assert.deepEqual(plain(ARENA_DIFF), plain(DIFF), 'Арена — на общем списке');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src('games/arena/rules.js'), ctx);
  assert.deepEqual(plain(ctx.window.CasualArenaRules.DIFF.map(({ id, name, score, rated }) => ({ id, name, score, rated }))), plain(D.LIST), 'названия Арены — общие');
  assert.equal(D.DEF, DIFF_DEF);
  assert.equal(DIFF[DIFF_DEF].id, 'default');
  assert.deepEqual([diffOf(0), diffOf(4), diffOf(5), diffOf(-1), diffOf('2'), diffOf(null)], [0, 4, 1, 1, 1, 1]);
  assert.deepEqual(DIFF.map((_, d) => isRated(d)), [false, true, true, true, true]);
  assert.deepEqual(DIFF.map((_, d) => scoreIn(101, d)), [51, 101, 152, 202, 303]);
});

test('выбор помнится для каждой игры отдельно; чужое в хранилище — «Дефолтный»', () => {
  const { D, store } = page({ 'casualhub.diff.v1': JSON.stringify({ catch: 3, pixel: 9 }) });
  assert.deepEqual([D.get('catch'), D.get('pixel'), D.get('cukes')], [3, 1, 1]);
  D.set('cukes', 4);
  D.set('cukes', 7); // нет такого — не меняет
  assert.deepEqual(JSON.parse(store['casualhub.diff.v1']), { catch: 3, pixel: 9, cukes: 4 });
  assert.equal(page({ 'casualhub.diff.v1': 'не json' }).D.get('catch'), 1);
});

test('кнопки: выбранная нажата, закрытый выбор — остальные недоступны, множитель — только у игр с очками', () => {
  const { D, head } = page();
  const h = D.html(2, ['а', 'б', 'в', 'г', 'д']);
  assert.equal((h.match(/data-diff="/g) || []).length, 5);
  assert.match(h, /data-diff="2" aria-pressed="true"/);
  assert.match(h, /очки ×1,5/);
  assert.ok(!/очки ×/.test(D.html(1, null, { noScore: true })));
  const locked = D.html(3, null, { lock: true });
  assert.equal((locked.match(/disabled/g) || []).length, 4);
  assert.ok(!/data-diff="3"[^>]*disabled/.test(locked));
  assert.match(D.note(0), /тренировки/);
  assert.equal(D.note(1), '');
  assert.equal(head.children.filter((n) => n.id === 'cd-style').length, 1, 'стили — один раз');
});
