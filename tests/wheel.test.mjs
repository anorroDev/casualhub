// «Колесо Васяна»: точный возврат каждой ставки, секторы и розыгрыш
// node --test tests/wheel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../functions/_lib/wheel.js';
import { readRound, rand, MAX_BET } from '../functions/_lib/casino.js';

const mean = (list) => list.reduce((s, [v, w]) => s + v * w, 0) / list.reduce((s, [, w]) => s + w, 0);
// «Васян-Тайм» считаем перебором всех веток: потолок ×500 срезает даблы и триплы, средним его не учесть
function wildRtp() {
  const { n, q } = W.SPOTS.wild;
  const total = W.TOP.reduce((s, x) => s + x[1], 0);
  const hit = Math.ceil(q * 1000) / 1000;
  const boosts = [[1, 1 - hit], ...W.TOP.map(([m, w]) => [m, (hit * w) / total])];
  let out = 0;
  const walk = (x, d, p) => {
    const pool = d >= W.WILD_DOUBLES ? W.WILD.filter((v) => typeof v === 'number') : W.WILD;
    for (const v of pool) {
      const part = p / pool.length;
      if (typeof v === 'string') walk(x * +v.slice(1), d + 1, part);
      else for (const [m, pm] of boosts) out += part * pm * (Math.min(W.MAX_MULT, v * x * m) + 1);
    }
  };
  walk(1, 0, 1);
  return (n / W.SEGMENTS.length) * out;
}

export const rtp = (k) => {
  if (k === 'wild') return wildRtp();
  const { n, q } = W.SPOTS[k];
  const base = W.NUMBERS.includes(k) ? +k : mean({ coin: W.COIN, yarn: W.YARN, hunt: W.HUNT }[k]);
  return (n / W.SEGMENTS.length) * (base * (1 + q * (mean(W.TOP) - 1)) + 1);
};

test('возврат каждой ставки — от 94 до 97,5 %', () => {
  for (const k of W.KEYS) assert.ok(rtp(k) > 0.94 && rtp(k) < 0.975, `${k}: ${rtp(k).toFixed(4)}`);
});

test('колесо: 54 сектора, у каждой ставки своё число, выплата — ставка × (множитель + 1)', () => {
  assert.equal(W.SEGMENTS.length, 54);
  for (const k of W.KEYS) assert.equal(W.SEGMENTS.filter((x) => x === k).length, W.SPOTS[k].n);
  const bets = W.KEYS.map((t) => ({ t, amount: 3 }));
  const seen = new Set();
  for (let i = 0; i < 4000; i++) {
    const r = W.play(rand, bets, i % W.TILES), k = W.SEGMENTS[r.n];
    seen.add(k);
    assert.equal(r.win, 3 * (r.mult + 1));
    assert.ok(Number.isInteger(r.win) && r.mult <= W.MAX_MULT);
    assert.equal(!!r.bonus, !W.NUMBERS.includes(k));
    if (r.bonus) assert.equal(r.mult, Math.min(W.MAX_MULT, r.bonus.mult * (r.top.t === k ? r.top.m : 1)));
  }
  assert.equal(seen.size, W.KEYS.length);
});

test('ставки колеса: лимит на каждое поле, лишнее не принимается', () => {
  const ok = { game: 'wheel', bets: [{ t: '1', amount: 5 }, { t: 'wild', amount: 1 }], pick: 3 };
  assert.equal(readRound(ok).stake, 6);
  assert.equal(readRound({ game: 'wheel', bets: W.KEYS.map((t) => ({ t, amount: MAX_BET })) }).stake, MAX_BET * W.KEYS.length);
  for (const bad of [{ bets: [] }, { bets: [{ t: '3', amount: 1 }] }, { bets: [{ t: '__proto__', amount: 1 }] }, { bets: [{ t: '1', amount: 0 }] },
    { bets: [{ t: '1', amount: MAX_BET + 1 }] }, { bets: [{ t: '1', amount: MAX_BET }, { t: '1', amount: 1 }] }, { bets: [{ t: '1', amount: 1 }], pick: 12 }, { bets: [{ t: '1', amount: 1 }], pick: -1 }]) {
    assert.equal(readRound({ game: 'wheel', ...bad }), null, JSON.stringify(bad));
  }
});

test('страница колеса показывает то же колесо, что считает сервер', () => {
  const js = readFileSync(new URL('../casino/wheel.js', import.meta.url), 'utf8');
  const grab = (name) => Function('return ' + js.match(new RegExp('const ' + name + ' = ([\\[{][^;]*[\\]}]);'))[1])();
  assert.deepEqual(grab('SPOTS'), Object.fromEntries(Object.entries(W.SPOTS).map(([k, v]) => [k, v.n])));
  assert.deepEqual(grab('KEYS'), ['1', '2', '5', '10', 'coin', 'yarn', 'hunt', 'wild']);
  assert.deepEqual(grab('WILD'), W.WILD);
});
