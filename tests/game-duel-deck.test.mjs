// своя колода и бестиарий «Казуалстоуна»
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

await import('../games/duel/engine.js');
const E = globalThis.CasualDuel;

const full = (hero) => E.pool(hero).flatMap((c) => [c.key, c.key]).slice(0, E.DECK);

test('своя колода: 20 карт из нейтральных и своих, не больше двух одинаковых', () => {
  const keys = full('dealer'), deck = E.customDeck('dealer', keys);
  assert.deepEqual(deck.map((c) => c.key), keys);
  assert.notEqual(deck[0], deck[1], 'копии независимы');
  assert.equal(E.customDeck('dealer', keys.slice(1)), null, '19 карт');
  assert.equal(E.customDeck('dealer', [keys[0], keys[0], keys[0], ...keys.slice(3)]), null, 'три одинаковые');
  assert.equal(E.customDeck('dealer', ['ash_urn', ...keys.slice(1)]), null, 'карта чужого героя');
  assert.equal(E.customDeck('dealer', ['coin', ...keys.slice(1)]), null, 'монетка не из колоды');
  assert.equal(E.customDeck('dealer', 'imp'), null);
  assert.equal(E.customDeck('dealer', [null, ...keys.slice(1)]), null);
});

test('лор есть у каждого героя, карты и призываемого, и переведён', async () => {
  globalThis.window = globalThis;
  await import('../games/duel/lore.js');
  const lore = globalThis.CasualDuelLore;
  const keys = E.HEROES.map((h) => h.id).concat(E.BASE.map((c) => c.key), Object.keys(E.TOKENS), 'coin');
  assert.deepEqual(keys.filter((k) => !lore[k]), []);
  for (const lang of ['uk', 'en']) {
    const dict = fs.readFileSync(new URL(`../lang-${lang}.js`, import.meta.url), 'utf8');
    assert.deepEqual(keys.filter((k) => !dict.includes(JSON.stringify(lore[k]) + ':')), [], lang);
  }
});

test('в тексте силы героя те же числа, что в её действии', () => {
  for (const h of E.HEROES) if (h.power.fx.n) assert.ok(h.power.text.includes(String(h.power.fx.n)), h.id + ': ' + h.power.text);
});
