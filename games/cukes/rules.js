/* Казуал Хаб: правила «Огуречной обороны» — волны, очки, огурцы (игра — app.js). WAVE, POINTS, PER_SPAWN, countOf,
   spawnsBy, bossesBy — копия из functions/_lib/game-cukes.js: по ним сервер проверяет счёт (tests/game-cukes.test.mjs
   сверяет). Мир — 180×120 пикселей, скорости — пикселей в секунду. */
(() => {
  const WAVE = { sec: 20, n0: 6, nK: 2, bossEvery: 5 };
  const POINTS = { cuke: 1, pickle: 2, zig: 2, zuc: 3, split: 2, mini: 1, drone: 3, boss: 30 };
  const PER_SPAWN = 4;
  const countOf = (n) => WAVE.n0 + WAVE.nK * (n - 1);
  function spawnsBy(t) {
    if (t < 0) return 0;
    let n = 0;
    for (let w = 1; (w - 1) * WAVE.sec <= t; w++) { const c = countOf(w), gap = WAVE.sec / c, t0 = (w - 1) * WAVE.sec; n += Math.min(c, Math.floor((t - t0) / gap + 1e-9) + 1); }
    return n;
  }
  const bossesBy = (t) => (t < 0 ? 0 : Math.floor((Math.floor(t / WAVE.sec + 1e-9) + 1) / WAVE.bossEvery));
  // секунды игры, когда выходят огурцы n-й волны
  const spawnTimes = (n) => { const c = countOf(n), out = []; for (let k = 0; k < c; k++) out.push((n - 1) * WAVE.sec + k * WAVE.sec / c); return out; };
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
  const FIRE = 0.26, SHOT = 170, LIVES = 5;
  // усиления: шанс выпасть с огурца; на сколько секунд
  const POWER = { chance: 0.05, triple: 9, laser: 6, cold: 6 };
  window.CasualCukesRules = Object.freeze({ WAVE, POINTS, PER_SPAWN, countOf, spawnsBy, bossesBy, spawnTimes, FOES, SPEED_UP, FIRE, SHOT, LIVES, POWER });
})();
