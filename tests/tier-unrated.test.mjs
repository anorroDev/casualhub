// Тир-вид в статистике Мнения (opinion/app.js, renderTierView): оценки без итогового балла — отдельный последний ряд «Не оценено», не в D.
// node --test tests/tier-unrated.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../opinion/app.js', import.meta.url), 'utf8');
const body = (name) => { const i = src.indexOf('function ' + name + '('); assert.ok(i > 0, name); return src.slice(i, src.indexOf('\n}\n', i)); };

test('тир-вид статистики: ряд «Не оценено» собирается из оценок без балла и стоит после D', () => {
  const view = body('renderTierView');
  assert.ok(/const unrated = base\.filter\(r => r\.total == null/.test(view), 'отбор оценок без балла');
  assert.ok(view.includes('hasGenres(r)') && view.includes('sel.includes(catKey(r))'), 'те же категории и жанры, что у остальных рядов');
  assert.ok(view.indexOf('tierBuckets(list)') < view.indexOf('data-unrated'), 'ряд после S–D');
  assert.ok(view.includes('<small>Не оценено</small>') && view.includes('<b>?</b>'));
  assert.ok(view.includes('list.length || unrated.length'), 'только неоценённые — тоже не пустой тир-лист');
  assert.ok(view.includes("r.total == null ? '—' : fmt(r.total)"), 'у карточки без балла — тире, а не NaN');
  // в D попадают только оценки с баллом
  assert.ok(/base\.filter\(r => r\.total != null/.test(body('tierPool').replace('state.ratings.filter(r => !r.example)', 'base')) || body('tierPool').includes('r.total != null'));
});
