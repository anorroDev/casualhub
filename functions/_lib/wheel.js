// «Колесо Васяна» (вкладка в /casino/): живое колесо на 54 сектора — числа и четыре бонусные игры, над ним
// «верхний множитель». Весь раунд считается здесь сразу, страница только проигрывает. Возврат около 96 % у любой
// ставки (tests/wheel.test.mjs считает его точно): поменял секторы или числа — прогони тест.

// ставка → сколько у неё секторов из 54; q — как часто верхний множитель срабатывает, когда колесо встало на неё
export const SPOTS = {
  1: { n: 21, q: 0.24 }, 2: { n: 13, q: 0.25 }, 5: { n: 7, q: 0.145 }, 10: { n: 4, q: 0.1 },
  coin: { n: 4, q: 0.15 }, yarn: { n: 2, q: 0.15 }, hunt: { n: 2, q: 0.15 }, wild: { n: 1, q: 0.15 },
};
export const KEYS = Object.keys(SPOTS);
export const NUMBERS = ['1', '2', '5', '10'];
// порядок секторов на колесе: одинаковые разнесены по кругу (каждый ставится туда, где ему пора)
export const SEGMENTS = (() => {
  const list = KEYS.flatMap((k) => Array.from({ length: SPOTS[k].n }, (_, i) => ({ k, at: (i + 0.5) / SPOTS[k].n })));
  return list.sort((a, b) => a.at - b.at || KEYS.indexOf(a.k) - KEYS.indexOf(b.k)).map((x) => x.k);
})();
export const TOP = [[2, 60], [3, 25], [5, 10], [10, 5]]; // [множитель, вес]
export const MAX_MULT = 500;
// множители бонусных игр: [значение, вес]
export const COIN = [[2, 18], [3, 18], [5, 22], [7, 12], [10, 13], [15, 8], [25, 6], [50, 5]];
export const YARN = [[7, 16], [10, 24], [15, 24], [20, 18], [30, 8], [50, 6], [100, 3]];
export const HUNT = [[5, 14], [10, 26], [15, 22], [20, 16], [30, 12], [50, 7], [100, 2]];
// бонус «Васян-Тайм»: своё колесо; дабл ('x2') и трипл ('x3') умножают все его числа и крутят ещё раз
export const WILD = [20, 25, 'x2', 30, 20, 40, 20, 50, 'x3', 20, 20, 70, 25, 30, 25, 40];
export const WILD_DOUBLES = 3; // даблов и триплов подряд — не больше трёх
export const TILES = 12, BALLS = 9;

const sum = (list) => list.reduce((s, x) => s + x[1], 0);
export function draw(rand, list) {
  let at = rand(sum(list));
  for (const [v, w] of list) if ((at -= w) < 0) return v;
  return list[0][0];
}

function bonus(rand, k, pick) {
  if (k === 'coin') {
    const sides = [draw(rand, COIN), draw(rand, COIN)], side = rand(2);
    return { kind: k, sides, side, mult: sides[side] };
  }
  if (k === 'yarn') {
    const slots = Array.from({ length: BALLS }, () => draw(rand, YARN)), slot = rand(BALLS);
    return { kind: k, slots, slot, mult: slots[slot] };
  }
  if (k === 'hunt') {
    // все миски случайны и независимы, поэтому выбранная заранее ничем не лучше и не хуже остальных
    const tiles = Array.from({ length: TILES }, () => draw(rand, HUNT));
    return { kind: k, tiles, pick, mult: tiles[pick] };
  }
  const spins = [];
  let x = 1;
  for (let d = 0; ; d++) {
    let at = rand(WILD.length);
    while (d >= WILD_DOUBLES && typeof WILD[at] === 'string') at = rand(WILD.length);
    spins.push(at);
    if (typeof WILD[at] !== 'string') return { kind: k, spins, mult: WILD[at] * x };
    x *= +WILD[at].slice(1);
  }
}

// bets: [{ t, amount }] → { win, n (сектор), top: { t, m }, bonus }. pick — миска, выбранная для «Рыбной охоты»
export function play(rand, bets, pick = 0) {
  const n = rand(SEGMENTS.length), k = SEGMENTS[n];
  // верхний множитель: сработал — показывает выпавшее, нет — какое-нибудь другое
  const hit = rand(1000) < SPOTS[k].q * 1000;
  const others = KEYS.filter((x) => x !== k);
  const top = { t: hit ? k : others[rand(others.length)], m: draw(rand, TOP) };
  const boost = hit ? top.m : 1;
  const extra = NUMBERS.includes(k) ? null : bonus(rand, k, pick);
  const mult = Math.min(MAX_MULT, (extra ? extra.mult : +k) * boost);
  const win = bets.reduce((s, b) => s + (b.t === k ? b.amount * (mult + 1) : 0), 0);
  return { win, n, top, mult, bonus: extra };
}
