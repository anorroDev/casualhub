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
      for (const [sym, n, p, pat, cells] of step.w) {
        if (pat === undefined) {
          assert.ok(n >= 8);
          assert.equal(step.g.filter((v) => v === sym).length, n);
          assert.equal(p, T.PAYS[sym][n >= 12 ? 2 : n >= 10 ? 1 : 0]);
        } else {
          assert.equal(cells.length, n);
          assert.ok(cells.every((c) => step.g[c] === sym));
          assert.equal(p, T.PATTERNS[pat].pay[sym < T.GEM_FROM ? 1 : 0]);
        }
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

test('бонус: каждый храм даёт ещё один спин', () => {
  const rand = seeded(9);
  let extra = 0;
  for (let k = 0; k < 300; k++) {
    const r = T.play(rand, 'buy');
    if (r.max) continue;
    const got = r.spins.slice(1).reduce((s, x) => s + x.scatters, 0);
    assert.equal(r.spins.length - 1, T.FREE_SPINS + got);
    extra += got;
  }
  assert.ok(extra > 0, 'храмы в бонусе вообще выпадают');
});

test('игра: сумма сходится со спинами, купленные бонусы начинаются, потолок держится', () => {
  const rand = seeded(2);
  for (const [mode, kind, temples] of [['buy', 1, 4], ['super', 2, 5]]) {
    for (let k = 0; k < 300; k++) {
      const r = T.play(rand, mode);
      assert.equal(r.bonus, kind);
      assert.ok(r.spins[0].scatters >= temples, 'падения могут принести ещё храм');
      assert.ok(r.spins.length >= T.FREE_SPINS + 1 || r.max);
      assert.equal(r.tenths, Math.min(r.spins.reduce((s, x) => s + x.win, 0), T.MAX_WIN * 10));
    }
  }
});

test('возврат около 96 % у спина, анте и обоих бонусов; с анте бонус чаще', () => {
  const rtp = (mode, n, seed) => {
    const rand = seeded(seed);
    let sum = 0, bonus = 0;
    for (let i = 0; i < n; i++) { const r = T.play(rand, mode); sum += r.tenths; if (r.bonus) bonus++; }
    return { rtp: sum / n / (T.stakeOf(20, mode) / 20 * 10), every: n / bonus };
  };
  const spin = rtp('spin', 400000, 11), ante = rtp('ante', 400000, 12), buy = rtp('buy', 60000, 13), sup = rtp('super', 60000, 14);
  // разброс большой, поэтому и коридор широкий
  assert.ok(spin.rtp > 0.9 && spin.rtp < 0.99, `спин ${spin.rtp}`);
  assert.ok(ante.rtp > 0.89 && ante.rtp < 0.99, `анте ${ante.rtp}`);
  assert.ok(buy.rtp > 0.91 && buy.rtp < 0.99, `бонус ${buy.rtp}`);
  assert.ok(sup.rtp > 0.91 && sup.rtp < 0.99, `гнев ${sup.rtp}`);
  assert.ok(spin.every > 43 && spin.every < 60, `бонус раз в ${spin.every}`);
  assert.ok(ante.every > 24 && ante.every < 37, `с анте раз в ${ante.every}`);
});

test('ставки: от 1 до 500, анте — только где четверть целая, покупка сто ставок', () => {
  assert.equal(T.BETS[0], 1);
  assert.equal(T.BETS.at(-1), 500);
  assert.equal(readRound({ game: 'thunder', amount: 7 }), null);
  assert.equal(readRound({ game: 'thunder', amount: 1000 }), null);
  assert.equal(readRound({ game: 'thunder', amount: 20, mode: 'free' }), null);
  assert.equal(readRound({ game: 'thunder', amount: 2, mode: 'ante' }), null);
  assert.equal(readRound({ game: 'thunder', amount: 40, mode: 'ante' }).stake, 50);
  assert.equal(readRound({ game: 'thunder', amount: 500, mode: 'buy' }).stake, 5000);
  assert.equal(readRound({ game: 'thunder', amount: 500, mode: 'super' }).stake, 25000);
  for (const b of T.BETS) {
    const out = readRound({ game: 'thunder', amount: b }).play();
    assert.ok(Number.isInteger(out.win) && out.win >= 0);
  }
});

test('выигрыш в рофланах: хвост доплачивается по случаю, в среднем ровно', () => {
  const rand = seeded(5);
  assert.equal(T.coinsOf(50, 4, rand), 20);
  let sum = 0;
  for (let i = 0; i < 100000; i++) sum += T.coinsOf(4, 1, rand); // 0,4 рофлана
  assert.ok(Math.abs(sum / 100000 - 0.4) < 0.01, String(sum / 100000));
});

test('страница показывает те же выплаты и символы, что считает сервер', () => {
  const src = readFileSync(new URL('../casino/thunder.js', import.meta.url), 'utf8');
  const pick = (name) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);`).exec(src)[1].replace(/'/g, '"'));
  assert.deepEqual(pick('PAYS'), T.PAYS);
  assert.deepEqual(pick('SYMS'), T.SYMS);
  assert.deepEqual(pick('BETS'), T.BETS);
  assert.deepEqual(pick('PATTERNS').map(([, pay, shape]) => [pay, shape]), T.PATTERNS.map((p) => [p.pay, p.shape]));
});

test('узоры: платят и без восьми одинаковых, каждый вид — раз на символ', () => {
  // поле без выигрыша: символы 0–7 по кругу по столбцам
  const plain = () => Array.from({ length: 30 }, (_, i) => [0, 1, 2, 3, 4, 5, 6, 7][(Math.floor(i / 5) * 3 + i) % 8]);
  const put = (cells, s) => { const g = plain().map((v) => (v === s ? (s + 1) % 8 : v)); for (const i of cells) g[i] = s; return g; };
  const of = (g, s) => T.winsOf(g).filter((w) => w[0] === s).map((w) => T.PATTERNS[w[3]]?.id);
  assert.deepEqual(of(put([0, 1, 5, 6], 0), 0), ['square']);
  assert.deepEqual(of(put([1, 5, 6, 7, 11], 1), 1), ['cross']);
  assert.deepEqual(of(put([0, 4, 25, 29], 2), 2), ['corners']);
  assert.deepEqual(of(put([0, 5, 10, 15, 20, 25], 5), 5), ['row']);
  assert.deepEqual(of(put([4, 8, 12, 16, 20], 4), 4), ['diagonal']);
  const two = put([0, 1, 5, 6, 18, 19, 23, 24], 3); // два квадрата — платит один раз, плюс восемь одинаковых
  assert.equal(T.winsOf(two).filter((w) => w[0] === 3 && w[3] !== undefined && T.PATTERNS[w[3]].id === 'square').length, 1);
  assert.ok(T.winsOf(two).some((w) => w[0] === 3 && w[1] === 8 && w[3] === undefined));
});
