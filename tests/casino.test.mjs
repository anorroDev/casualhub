// «Казино»: выплаты рулетки и ракетки, ставки и баланс
// node --test tests/casino.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BETS, readRound, rand, MAX_BET, crashFrom, rocketAt, rocketDue, ROCKET_MAX } from '../functions/_lib/casino.js';

test('рулетка: у каждого вида ставки возврат ровно 36/37, как с одним нулём', () => {
  for (const [t, [pay, check, won]] of Object.entries(BETS)) {
    for (const v of check ? [0, 1, 2, 3, 17, 36].filter(check) : [undefined]) {
      let back = 0;
      for (let n = 0; n <= 36; n++) if (won(n, v)) back += pay;
      assert.equal(back, 36, `${t} ${v}`);
    }
  }
});

test('ставки: лишнее и кривое не принимается', () => {
  const ok = { game: 'roulette', bets: [{ t: 'red', amount: 5 }, { t: 'n', v: 0, amount: 1 }] };
  assert.equal(readRound(ok).stake, 6);
  assert.equal(readRound({ game: 'roulette', bets: [{ t: 'red', amount: MAX_BET }] }).stake, MAX_BET);
  for (const bad of [{ game: 'slots', amount: 5 }, { game: 'roulette', bets: [{ t: 'red', amount: 0 }] }, { game: 'roulette', bets: [{ t: 'red', amount: 1.5 }] }, { game: 'roulette', bets: [{ t: 'red', amount: MAX_BET + 1 }] }, { game: 'roulette', bets: [] },
    { game: 'roulette', bets: [{ t: 'n', v: 37, amount: 1 }] }, { game: 'roulette', bets: [{ t: '__proto__', amount: 1 }] },
    { game: 'roulette', bets: [{ t: 'red', amount: -5 }] }, { game: 'roulette', bets: [{ t: 'red', amount: 60 }, { t: 'black', amount: 60 }] }, { game: 'poker' }]) {
    assert.equal(readRound(bad), null, JSON.stringify(bad));
  }
});

test('случай: в пределах и выпадает всё', () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i++) { const n = rand(37); assert.ok(n >= 0 && n < 37); seen.add(n); }
  assert.equal(seen.size, 37);
});

test('ракетка: дожить до ×m — 97 % / m, взрыв не меньше ×1 и не больше потолка', () => {
  const N = 100000;
  for (const m of [1.5, 2, 10]) {
    let n = 0;
    for (let i = 0; i < N; i++) if (crashFrom(i / N) > m) n++;
    assert.ok(Math.abs(n / N - 0.97 / m) < 0.01, `${m}: ${n / N}`);
  }
  assert.equal(crashFrom(0), 1);
  assert.equal(crashFrom(0.999999999), ROCKET_MAX);
  assert.equal(rocketAt(0), 1);
});

test('ракетка: автозабор платит свой множитель, только если ракета до него дотянула', () => {
  const late = 60000; // к этому времени взорвалась любая
  assert.deepEqual(rocketDue({ stake: 10, x: 3, auto: 2 }, late), { out: 2, win: 20 });
  assert.deepEqual(rocketDue({ stake: 10, x: 2, auto: 2 }, late), { out: 2, win: 20 });
  assert.deepEqual(rocketDue({ stake: 10, x: 1.5, auto: 2 }, late), { win: 0 });
  assert.deepEqual(rocketDue({ stake: 10, x: 1.5 }, late), { win: 0 });
  assert.equal(rocketDue({ stake: 10, x: 3, auto: 2 }, 0), null);
});
