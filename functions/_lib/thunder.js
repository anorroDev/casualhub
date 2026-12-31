// Слот «Гром Васяна» (вкладка в /casino/): поле 6×5 без линий — платят 8 и больше одинаковых где угодно и узоры
// (PATTERNS). Выигравший символ взрывается весь и сверху падают новые. Шаровые молнии — множители, храмы — бонус из бесплатных спинов.
// Весь спин вместе с бонусом считается здесь сразу; страница только проигрывает. Числа — под возврат около 96 %
// (tests/thunder.test.mjs): поменял выплаты, веса или молнии — прогони его.
// Поле — 30 чисел по столбцам (сверху вниз): 0–7 символ из SYMS, 8 — храм, отрицательное −m — молния ×m.

export const COLS = 6, ROWS = 5, SCATTER = 8;
export const SYMS = ['crown', 'bowl', 'ringball', 'fish', 'gem-red', 'gem-green', 'gem-blue', 'gem-orange'];
// выплата в десятых долях ставки за 8–9, 10–11 и 12+ одинаковых
export const PAYS = [[32, 75, 150], [8, 26, 70], [6, 17, 44], [4, 10, 32], [3, 7, 22], [2, 6, 18], [2, 5, 15], [2, 4, 12]];
// узоры платят и без восьми одинаковых, сверх выплаты за количество: каждый вид — раз на символ за падение.
// pay — в десятых ставки [за гемы, за предметы]; shape — клетки [столбец, строка], узор ищется по всему полю
export const PATTERNS = [
  { id: 'square', pay: [2, 4], shape: ['##', '##'] },
  { id: 'cross', pay: [8, 16], shape: ['.#.', '###', '.#.'] },
  { id: 'xcross', pay: [8, 16], shape: ['#.#', '.#.', '#.#'] },
  { id: 'corners', pay: [15, 30], shape: ['#....#', '......', '......', '......', '#....#'] },
  { id: 'diagonal', pay: [20, 40], shape: ['#....', '.#...', '..#..', '...#.', '....#'], mirror: true },
  { id: 'column', pay: [20, 40], shape: ['#', '#', '#', '#', '#'] },
  { id: 'row', pay: [100, 200], shape: ['######'] },
];
export const GEM_FROM = 4; // с этого номера в SYMS идут гемы
// все положения каждого узора на поле — списки номеров клеток
const PLACES = PATTERNS.map(({ shape, mirror }) => {
  const out = [];
  for (const form of mirror ? [shape, shape.map((l) => [...l].reverse().join(''))] : [shape]) {
    for (let x = 0; x + form[0].length <= 6; x++) {
      for (let y = 0; y + form.length <= 5; y++) {
        const cells = [];
        form.forEach((line, dy) => [...line].forEach((c, dx) => { if (c === '#') cells.push((x + dx) * 5 + y + dy); }));
        out.push(cells);
      }
    }
  }
  return out;
});
// что выиграло на поле: [символ, сколько, выплата] за количество и [символ, клеток, выплата, узор, клетки] за узоры
export function winsOf(grid) {
  const count = new Array(SYMS.length).fill(0);
  for (const v of grid) if (v >= 0 && v < SCATTER) count[v]++;
  const wins = [];
  count.forEach((n, s) => { if (n >= 8) wins.push([s, n, PAYS[s][n >= 12 ? 2 : n >= 10 ? 1 : 0]]); });
  PLACES.forEach((places, p) => {
    const done = new Set();
    for (const cells of places) {
      const s = grid[cells[0]];
      if (s < 0 || s >= SCATTER || done.has(s) || !cells.every((i) => grid[i] === s)) continue;
      done.add(s);
      wins.push([s, cells.length, PATTERNS[p].pay[s < GEM_FROM ? 1 : 0], p, cells]);
    }
  });
  return wins;
}
export const SCATTER_PAY = { 4: 20, 5: 50, 6: 500 };
export const BETS = [1, 2, 4, 8, 12, 20, 40, 80, 100, 200, 300, 500];
export const anteOk = (bet) => bet % 4 === 0; // «анте» — ставка и ещё четверть: только где четверть выходит целой
// выплата считается в десятых ставки: хвост меньше рофлана доплачивается с такой же вероятностью — возврат не зависит от ставки
export const coinsOf = (tenths, bet, rand) => Math.floor(tenths * bet / 10) + (rand(10) < (tenths * bet) % 10 ? 1 : 0);
export const FREE_SPINS = 10, MORE_SPINS = 3, MAX_SPINS = 100;
// два бонуса: обычный (4 храма) и «Гнев Олимпа» (5 и больше) — молнии в нём крупнее; купить можно оба
export const BUY = 10, SUPER = 50; // цена в ставках
export const MAX_WIN = 5000; // потолок выигрыша за спин, ставок

// веса клетки: восемь символов, храм, молния. ante и free — свои веса храма и молнии
export const WEIGHTS = [350, 450, 550, 650, 800, 900, 1000, 1100];
export const RATE = { spin: { scatter: 171, orb: 30 }, ante: { scatter: 208, orb: 30 }, free: { scatter: 90, orb: 6 }, super: { scatter: 90, orb: 22 } };
export const ORBS = [[2, 260], [3, 200], [4, 150], [5, 110], [6, 80], [8, 60], [10, 45], [12, 30], [15, 25], [20, 16], [25, 12], [50, 7], [100, 3], [250, 1], [500, 1]];

// в бонусах свои молнии: их мало, но крупные не редкость
export const BONUS_ORBS = [[2, 400], [3, 200], [5, 80], [10, 60], [25, 50], [50, 40], [100, 30], [250, 15], [500, 10]];
export const SUPER_ORBS = [[5, 400], [10, 150], [25, 80], [50, 60], [100, 80], [250, 50], [500, 30]];
const total = (list) => list.reduce((s, w) => s + w, 0);
const BASE = total(WEIGHTS);
const ORB_SUM = new Map([ORBS, BONUS_ORBS, SUPER_ORBS].map((t) => [t, total(t.map((o) => o[1]))]));

function orb(rand, table) {
  let at = rand(ORB_SUM.get(table));
  for (const [m, w] of table) if ((at -= w) < 0) return -m;
  return -2;
}
function cell(rand, rate, table) {
  let at = rand(BASE + rate.scatter + rate.orb);
  for (let i = 0; i < WEIGHTS.length; i++) if ((at -= WEIGHTS[i]) < 0) return i;
  return at < rate.scatter ? SCATTER : orb(rand, table);
}

// один спин со всеми падениями: шаги (поле и что на нём выиграло), сумма в десятых, молнии и сколько храмов
export function spin(rand, rate, forced = 0, table = ORBS) {
  let grid = Array.from({ length: COLS * ROWS }, () => cell(rand, rate, table));
  // купленный бонус: на поле точно `forced` храмов, по одному в столбце
  if (forced) {
    grid = grid.map((v) => (v === SCATTER ? rand(WEIGHTS.length) : v));
    const cols = Array.from({ length: COLS }, (_, i) => i);
    for (let i = 0; i < forced; i++) grid[cols.splice(rand(cols.length), 1)[0] * ROWS + rand(ROWS)] = SCATTER;
  }
  const steps = [];
  let pay = 0;
  for (;;) {
    const wins = winsOf(grid);
    steps.push({ g: grid, w: wins });
    if (!wins.length) break;
    for (const [, , p] of wins) pay += p;
    const gone = new Set(wins.map((w) => w[0]));
    const next = [];
    for (let c = 0; c < COLS; c++) {
      const rest = grid.slice(c * ROWS, (c + 1) * ROWS).filter((v) => !gone.has(v));
      while (rest.length < ROWS) rest.unshift(cell(rand, rate, table));
      next.push(...rest);
    }
    grid = next;
  }
  return {
    steps, pay,
    orbs: grid.reduce((s, v) => (v < 0 ? s - v : s), 0),
    scatters: grid.filter((v) => v === SCATTER).length,
  };
}

const scatterPay = (n) => (n >= 4 ? SCATTER_PAY[Math.min(6, n)] : 0);

// mode: spin | ante | buy | super → { spins: [{ steps, win, mult, bank, free }], tenths, bonus: 0 | 1 | 2, max }; tenths — в десятых ставки
export function play(rand, mode) {
  const rate = mode === 'ante' ? RATE.ante : RATE.spin;
  const cap = MAX_WIN * 10;
  const first = spin(rand, rate, mode === 'buy' ? 4 : mode === 'super' ? 5 : 0);
  // в обычной игре молнии складываются и умножают выигрыш этого спина
  let mult = first.pay && first.orbs ? first.orbs : 1;
  let tenths = first.pay * mult + scatterPay(first.scatters);
  const spins = [{ steps: first.steps, win: tenths, mult, bank: 0, free: 0, scatters: first.scatters }];
  // купленный обычный бонус остаётся обычным, даже если падения принесли пятый храм
  const bonus = mode === 'buy' ? 1 : first.scatters >= 5 ? 2 : first.scatters >= 4 ? 1 : 0;
  if (bonus) {
    let left = FREE_SPINS, done = 0, bank = 0;
    while (left > 0 && done < MAX_SPINS && tenths < cap) {
      const s = bonus === 2 ? spin(rand, RATE.super, 0, SUPER_ORBS) : spin(rand, RATE.free, 0, BONUS_ORBS);
      left--; done++;
      // в бонусе молнии выигравших спинов копятся и умножают каждый следующий выигрыш с молнией
      mult = 1;
      if (s.pay && s.orbs) { bank += s.orbs; mult = bank; }
      const win = s.pay * mult + scatterPay(s.scatters);
      if (s.scatters >= 3) left += MORE_SPINS;
      tenths += win;
      spins.push({ steps: s.steps, win, mult, bank, free: left, scatters: s.scatters });
    }
  }
  const max = tenths >= cap;
  return { spins, bonus, max, tenths: Math.min(tenths, cap) };
}

export const stakeOf = (bet, mode) => (mode === 'buy' ? bet * BUY : mode === 'super' ? bet * SUPER : mode === 'ante' ? bet * 5 / 4 : bet);
