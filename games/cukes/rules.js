/* Казуал Хаб: правила «Огуречной обороны» — волны, очки, огурцы (игра — app.js). WAVE, POINTS, PER_SPAWN, countOf,
   spawnsBy, bossesBy и число огурцов по сложности (DIFF[].count) — копия из functions/_lib/game-cukes.js: по ним сервер
   проверяет счёт (tests/game-cukes.test.mjs сверяет). Мир — 180×120 пикселей, скорости — пикселей в секунду.
   Сложность d — номер 0–4, как в games/diff.js (там же названия и множитель очков, его считает сервер). Без d — «Дефолтный». */
(() => {
  const WAVE = { sec: 20, n0: 6, nK: 2, bossEvery: 5 };
  const POINTS = { cuke: 1, pickle: 2, zig: 2, zuc: 3, split: 2, mini: 1, drone: 3, boss: 30 };
  const PER_SPAWN = 4;
  // сложность: spd — множитель скорости огурцов (гигант идёт как на «Дефолтном»: иначе на «Хардкорщике» его не успеть
  // добить), count — сколько их в волне, boss — здоровье гиганта, lives — корма в миске, power — шанс усиления.
  // «Дефолтный» — прежняя игра. desc — подпись на кнопке. count сервер берёт из своей копии (COUNT в game-cukes.js)
  const DIFF = [
    { id: 'casual', desc: 'Огурцы медленнее и реже, корма больше', spd: 0.8, count: 0.75, boss: 0.7, lives: 7, power: 1.4 },
    { id: 'default', desc: 'Как задумано', spd: 1, count: 1, boss: 1, lives: 5, power: 1 },
    { id: 'hard', desc: 'Огурцов больше, и они быстрее', spd: 1.12, count: 1.15, boss: 1.15, lives: 5, power: 0.85 },
    { id: 'cruel', desc: 'Ещё больше и быстрее, корма — четыре', spd: 1.25, count: 1.3, boss: 1.3, lives: 4, power: 0.7 },
    { id: 'hardcore', desc: 'Корма — три, гигант крепче, усилений мало', spd: 1.4, count: 1.45, boss: 1.45, lives: 3, power: 0.55 },
  ].map((x) => Object.freeze(x));
  const dif = (d) => DIFF[d] || DIFF[1];
  const countOf = (n, d) => Math.round((WAVE.n0 + WAVE.nK * (n - 1)) * dif(d).count);
  function spawnsBy(t, d) {
    if (t < 0) return 0;
    let n = 0;
    for (let w = 1; (w - 1) * WAVE.sec <= t; w++) { const c = countOf(w, d), gap = WAVE.sec / c, t0 = (w - 1) * WAVE.sec; n += Math.min(c, Math.floor((t - t0) / gap + 1e-9) + 1); }
    return n;
  }
  const bossesBy = (t) => (t < 0 ? 0 : Math.floor((Math.floor(t / WAVE.sec + 1e-9) + 1) / WAVE.bossEvery));
  // секунды игры, когда выходят огурцы n-й волны
  const spawnTimes = (n, d) => { const c = countOf(n, d), out = []; for (let k = 0; k < c; k++) out.push((n - 1) * WAVE.sec + k * WAVE.sec / c); return out; };
  // огурцы: hp, скорость вниз, радиус, с какой волны, вес; zig — вбок волной, drone — летит поперёк, split — делится надвое
  const FOES = {
    cuke: { hp: 1, vy: 11, r: 4, from: 1, w: 10 },
    pickle: { hp: 1, vy: 22, r: 3, from: 2, w: 5 },
    zig: { hp: 1, vy: 12, r: 4, from: 3, w: 4, zig: [26, 2.2] },
    zuc: { hp: 3, vy: 8, r: 5, from: 4, w: 3 },
    split: { hp: 2, vy: 10, r: 5, from: 6, w: 3 },
    drone: { hp: 2, vy: 5, r: 5, from: 7, w: 2, fly: 34 },
    mini: { hp: 1, vy: 18, r: 3 },
    boss: { hp: 30, vy: 4.5, r: 11 },
  };
  const SPEED_UP = 0.045; // с каждой волной огурцы быстрее на столько
  const FIRE = 0.26, SHOT = 170, LIVES = 5; // LIVES — корм на «Дефолтном»; у сложности — свой (DIFF[].lives)
  // здоровье гиганта: k-й по счёту — hp·(1 + 0.5·(k − 1)), на сложности — ещё ×boss (целое: бьют по единице)
  const bossHp = (k, d) => Math.round(FOES.boss.hp * (1 + 0.5 * (k - 1)) * dif(d).boss);
  // усиления: шанс выпасть с огурца (на сложности — ×power); на сколько секунд
  const POWER = { chance: 0.05, triple: 9, laser: 6, cold: 6 };
  window.CasualCukesRules = Object.freeze({ WAVE, POINTS, PER_SPAWN, DIFF: Object.freeze(DIFF), countOf, spawnsBy, bossesBy, spawnTimes, FOES, SPEED_UP, FIRE, SHOT, LIVES, bossHp, POWER });
})();
