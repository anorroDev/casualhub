// «Гром Васяна»: правила поля, потолок, возврат и согласие страницы с сервером. Запуск: node --test tests/thunder.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as T from '../functions/_lib/thunder.js';
import { readRound } from '../functions/_lib/casino.js';

// повторяемый генератор (mulberry32): тест не должен падать от случая
const seeded = (seed) => {
  let a = seed;
  return (n) => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n);
  };
};

test('спин: выигрывают 8 и больше, выигравшие исчезают, уцелевшие падают вниз', () => {
  const rand = seeded(1);
  for (let k = 0; k < 3000; k++) {
    const s = T.spin(rand, T.RATE.spin);
    let pay = 0;
    s.steps.forEach((step, i) => {
      assert.equal(step.g.length, T.COLS * T.ROWS);
      for (const [sym, n, p] of step.w) {
        assert.ok(n >= 8);
        assert.equal(step.g.filter((v) => v === sym).length, n);
        assert.equal(p, T.PAYS[sym][n >= 12 ? 2 : n >= 10 ? 1 : 0]);
        pay += p;
      }
      assert.equal(step.w.length > 0, i < s.steps.length - 1, 'последний шаг — без выигрыша');
      if (!step.w.length) return;
      const gone = new Set(step.w.map((w) => w[0]));
      for (let c = 0; c < T.COLS; c++) {
        const kept = step.g.slice(c * T.ROWS, (c + 1) * T.ROWS).filter((v) => !gone.has(v));
        const after = s.steps[i + 1].g.slice(c * T.ROWS, (c + 1) * T.ROWS);
        assert.deepEqual(after.slice(T.ROWS - kept.length), kept);
      }
    });
    assert.equal(s.pay, pay);
  }
});

test('игра: сумма сходится с показанными спинами, купленный бонус всегда начинается, потолок держится', () => {
  const rand = seeded(2);
  for (let k = 0; k < 400; k++) {
    const r = T.play(rand, 'buy');
    assert.equal(r.bonus, true);
    assert.ok(r.spins[0].scatters >= 4, "падения могут принести ещё храм");
    assert.ok(r.spins.length >= T.FREE_SPINS + 1 || r.max);
    const sum = r.spins.reduce((s, x) => s + x.win, 0);
    assert.equal(r.tenths, Math.min(sum, T.MAX_WIN * 10));
  }
});

test('возврат около 96 %, бонус вдвое чаще с анте', () => {
  const rtp = (mode, n, seed) => {
    const rand = seeded(seed);
    let sum = 0, bonus = 0;
    for (let i = 0; i < n; i++) { const r = T.play(rand, mode); sum += r.tenths; if (r.bonus) bonus++; }
    return { rtp: sum / n / (T.stakeOf(20, mode) / 20 * 10), every: n / bonus };
  };
  const spin = rtp('spin', 300000, 11), ante = rtp('ante', 300000, 12), buy = rtp('buy', 20000, 13);
  assert.ok(spin.rtp > 0.91 && spin.rtp < 1.01, `спин ${spin.rtp}`);
  assert.ok(ante.rtp > 0.91 && ante.rtp < 1.01, `анте ${ante.rtp}`);
  assert.ok(buy.rtp > 0.91 && buy.rtp < 1.01, `покупка ${buy.rtp}`);
  assert.ok(spin.every > 350 && spin.every < 460, `бонус раз в ${spin.every}`);
  assert.ok(ante.every > 170 && ante.every < 230, `с анте раз в ${ante.every}`);
});

test('ставки: только из списка, анте и покупка дороже, выигрыш целый', () => {
  assert.equal(readRound({ game: 'thunder', amount: 7 }), null);
  assert.equal(readRound({ game: 'thunder', amount: 20, mode: 'free' }), null);
  assert.equal(readRound({ game: 'thunder', amount: 40, mode: 'ante' }).stake, 50);
  assert.equal(readRound({ game: 'thunder', amount: 100, mode: 'buy' }).stake, 10000);
  for (let i = 0; i < 200; i++) {
    const out = readRound({ game: 'thunder', amount: 20 }).play();
    assert.ok(Number.isInteger(out.win) && out.win >= 0);
    assert.equal(out.script.spins.reduce((s, x) => s + x.win, 0) * 2 >= out.win, true);
  }
});

test('страница показывает те же выплаты и символы, что считает сервер', () => {
  const src = readFileSync(new URL('../casino/thunder.js', import.meta.url), 'utf8');
  const pick = (name) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);`).exec(src)[1].replace(/'/g, '"'));
  assert.deepEqual(pick('PAYS'), T.PAYS);
  assert.deepEqual(pick('SYMS'), T.SYMS);
  for (const b of T.BETS) assert.ok(readFileSync(new URL('../casino/index.html', import.meta.url), 'utf8').includes(`>${b}</option>`));
});
