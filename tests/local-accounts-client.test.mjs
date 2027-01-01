import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../opinion/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// функция верхнего уровня целиком: от объявления до закрывающей скобки в начале строки
const fn = (name) => src.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`, 'm'))[0];

test('artist rename leaves ratings of other local accounts alone', async () => {
  const mine = { artist: 'x', author: { id: 'me' } }, theirs = { artist: 'x', author: { id: 'other' } };
  const ctx = vm.createContext({ state: { mode: 'local', user: { id: 'me' }, ratings: [mine, theirs] }, artistParts: (a) => [a], keyOf: (s) => s, saveLocalRatings() {}, renderBoard() {} });
  vm.runInContext(fn('foreignRating') + fn('patchArtistRatings'), ctx);
  await ctx.patchArtistRatings('x', () => ({ artist: 'y' }));
  assert.equal(mine.artist, 'y');
  assert.equal(theirs.artist, 'x');
});

test('a restored edit draft shows the stored photo unless it was removed', () => {
  const ctx = vm.createContext({ state: { ratings: [{ id: 'r', photo: { id: 'p', w: 1, h: 1 } }] } });
  vm.runInContext(fn('fillDraftFromRating'), ctx);
  ctx.form = { editingId: 'r', photo: null };
  ctx.fillDraftFromRating();
  assert.equal(ctx.form.photo.id, 'p');
  ctx.form = { editingId: 'r', photo: null, photoRemoved: true };
  ctx.fillDraftFromRating();
  assert.equal(ctx.form.photo, null);
});
