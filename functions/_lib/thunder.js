// Слот «Гром Васяна» (вкладка в /casino/): поле 6×5 без линий — платят 8 и больше одинаковых где угодно,
// выигравшие взрываются и сверху падают новые. Шаровые молнии — множители, храмы — бонус из бесплатных спинов.
// Весь спин вместе с бонусом считается здесь сразу; страница только проигрывает. Числа — под возврат около 96 %
// (tests/thunder.test.mjs): поменял выплаты, веса или молнии — прогони его.
// Поле — 30 чисел по столбцам (сверху вниз): 0–7 символ из SYMS, 8 — храм, отрицательное −m — молния ×m.

export const COLS = 6, ROWS = 5, SCATTER = 8;
export const SYMS = ['crown', 'bowl', 'ringball', 'fish', 'gem-red', 'gem-green', 'gem-blue', 'gem-orange'];
// выплата в десятых долях ставки за 8–9, 10–11 и 12+ одинаковых
export const PAYS = [[53, 124, 248], [12, 50, 124], [10, 25, 74], [7, 10, 59], [5, 7, 50], [4, 6, 40], [3, 5, 25], [2, 4, 19]];
export const SCATTER_PAY = { 4: 30, 5: 50, 6: 1000 };
export const BETS = [20, 40, 80, 100]; // кратны 20: выплаты в десятых и надбавка «анте» выходят целыми
export const FREE_SPINS = 15, MORE_SPINS = 5, MAX_SPINS = 100;
export const BUY = 100; // купить бонус — столько ставок
export const MAX_WIN = 5000; // потолок выигрыша за спин, ставок

// веса клетки: восемь символов, храм, молния. ante и free — свои веса храма и молнии
export const WEIGHTS = [350, 450, 550, 650, 800, 900, 1000, 1100];
export const RATE = { spin: { scatter: 92, orb: 30 }, ante: { scatter: 115, orb: 30 }, free: { scatter: 90, orb: 158 } };
export const ORBS = [[2, 260], [3, 200], [4, 150], [5, 110], [6, 80], [8, 60], [10, 45], [12, 30], [15, 25], [20, 16], [25, 12], [50, 7], [100, 3], [250, 1], [500, 1]];

const total = (list) => list.reduce((s, w) => s + w, 0);
const BASE = total(WEIGHTS), ORB_SUM = total(ORBS.map((o) => o[1]));

function orb(rand) {
  let at = rand(ORB_SUM);
  for (const [m, w] of ORBS) if ((at -= w) < 0) return -m;
  return -2;
}
function cell(rand, rate) {
  let at = rand(BASE + rate.scatter + rate.orb);
  for (let i = 0; i < WEIGHTS.length; i++) if ((at -= WEIGHTS[i]) < 0) return i;
  return at < rate.scatter ? SCATTER : orb(rand);
}

// один спин со всеми падениями: шаги (поле и что на нём выиграло), сумма в десятых, молнии и сколько храмов
export function spin(rand, rate, forced = 0) {
  let grid = Array.from({ length: COLS * ROWS }, () => cell(rand, rate));
  // купленный бонус: на поле точно `forced` храмов, по одному в столбце
  if (forced) {
    grid = grid.map((v) => (v === SCATTER ? rand(WEIGHTS.length) : v));
    const cols = Array.from({ length: COLS }, (_, i) => i);
    for (let i = 0; i < forced; i++) grid[cols.splice(rand(cols.length), 1)[0] * ROWS + rand(ROWS)] = SCATTER;
  }
  const steps = [];
  let pay = 0;
  for (;;) {
    const count = new Array(SYMS.length).fill(0);
    for (const v of grid) if (v >= 0 && v < SCATTER) count[v]++;
    const wins = [];
    count.forEach((n, s) => { if (n >= 8) wins.push([s, n, PAYS[s][n >= 12 ? 2 : n >= 10 ? 1 : 0]]); });
    steps.push({ g: grid, w: wins });
    if (!wins.length) break;
    for (const [, , p] of wins) pay += p;
    const gone = new Set(wins.map((w) => w[0]));
    const next = [];
    for (let c = 0; c < COLS; c++) {
      const rest = grid.slice(c * ROWS, (c + 1) * ROWS).filter((v) => !gone.has(v));
      while (rest.length < ROWS) rest.unshift(cell(rand, rate));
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

// mode: spin | ante | buy → { spins: [{ steps, win, mult, bank, free }], tenths, bonus, max }; tenths — выигрыш в десятых ставки
export function play(rand, mode) {
  const rate = mode === 'ante' ? RATE.ante : RATE.spin;
  const cap = MAX_WIN * 10;
  const first = spin(rand, rate, mode === 'buy' ? 4 : 0);
  // в обычной игре молнии складываются и умножают выигрыш этого спина
  let mult = first.pay && first.orbs ? first.orbs : 1;
  let tenths = first.pay * mult + scatterPay(first.scatters);
  const spins = [{ steps: first.steps, win: tenths, mult, bank: 0, free: 0, scatters: first.scatters }];
  const bonus = first.scatters >= 4;
  if (bonus) {
    let left = FREE_SPINS, done = 0, bank = 0;
    while (left > 0 && done < MAX_SPINS && tenths < cap) {
      const s = spin(rand, RATE.free);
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

export const stakeOf = (bet, mode) => (mode === 'buy' ? bet * BUY : mode === 'ante' ? bet * 5 / 4 : bet);
