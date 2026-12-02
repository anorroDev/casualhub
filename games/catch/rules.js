/* Казуал Хаб: правила «Васян ловит еду» — что, когда и как быстро падает. Лежат отдельно от игры (app.js), потому что по
   этим числам сервер проверяет счёт: SPAWN, POINTS и частота появления по сложности (DIFF[].gap) — копия из
   functions/_lib/game-catch.js. tests/game-catch.test.mjs сверяет их и прогоняет pick много раз на каждой сложности: очков
   по этим правилам не бывает больше, чем пропускает сервер (maxScore).
   Время — секунды игры без пауз. Мир — 180×120 пикселей спрайтов, скорости — в них же.
   Сложность d — номер 0–4, как в games/diff.js (там же названия и множитель очков, его считает сервер). Без d — «Дефолтный». */
(() => {
  // первая штука — на first, следующая — через max(gapMin, gap0 − gapK·t) после предыдущей; тортик, сосиска и рыбка —
  // [с какой секунды, не чаще чем раз в столько секунд]
  const SPAWN = { first: 0.8, gap0: 1.05, gapK: 0.0078, gapMin: 0.34, fish: [0, 1.2], sausage: [5, 3], cake: [12, 9] };
  const POINTS = { kibble: 1, fish: 3, sausage: 5, cake: 10 };
  // шанс выпасть, когда перерыв уже прошёл (иначе — корм)
  const CHANCE = { cake: 0.35, sausage: 0.3, fish: 0.35 };
  // огурец — вместо еды, с from-й секунды, всё чаще: доля p0 + k·t, не больше max
  const HAZ = { from: 4, p0: 0.1, k: 0.0025, max: 0.3 };
  // тучка с дождём — своим расписанием: первая на from-й секунде, дальше через every секунд (после late — через everyLate)
  const CLOUD = { from: 40, every: [9, 14], late: 90, everyLate: [7, 11] };
  // скорость падения, пикселей в секунду: от v0 растёт на k каждую секунду, до max; у капель — в drop раз быстрее
  const FALL = { v0: 44, k: 0.9, max: 120, drop: 1.5 };
  // сложность: fall — множитель скорости падения; gap — перерыва между появлениями (меньше — чаще: огурцов больше, а еды в
  // секунду столько же — её доля меньше); haz — доли огурцов; cloud — перерыва до тучки и между тучками; lives — жизни.
  // «Дефолтный» — прежняя игра. desc — подпись на кнопке. gap сервер берёт из своей копии (GAP в game-catch.js)
  const DIFF = [
    { id: 'casual', desc: 'Медленнее, огурцов меньше, жизней — пять', fall: 0.8, gap: 1, haz: 0.5, cloud: 1.5, lives: 5 },
    { id: 'default', desc: 'Как задумано', fall: 1, gap: 1, haz: 1, cloud: 1, lives: 3 },
    { id: 'hard', desc: 'Быстрее и чаще, огурцов больше', fall: 1.12, gap: 0.92, haz: 1.2, cloud: 0.85, lives: 3 },
    { id: 'cruel', desc: 'Ещё быстрее, тучки чаще, жизней — две', fall: 1.25, gap: 0.85, haz: 1.4, cloud: 0.72, lives: 2 },
    { id: 'hardcore', desc: 'Одна жизнь, а падает всё очень быстро', fall: 1.35, gap: 0.8, haz: 1.5, cloud: 0.65, lives: 1 },
  ].map((x) => Object.freeze(x));
  const dif = (d) => DIFF[d] || DIFF[1];

  const gapAt = (t, d) => Math.max(SPAWN.gapMin, SPAWN.gap0 - SPAWN.gapK * t) * dif(d).gap;
  const fallAt = (t, d) => Math.min(FALL.max, FALL.v0 + FALL.k * t) * dif(d).fall;
  const hazardAt = (t, d) => (t < HAZ.from ? 0 : Math.min(HAZ.max, HAZ.p0 + HAZ.k * t) * dif(d).haz);
  const cloudFrom = (d) => CLOUD.from * dif(d).cloud;
  const cloudGap = (t, rnd, d) => { const [a, b] = t >= CLOUD.late ? CLOUD.everyLate : CLOUD.every; return (a + (b - a) * rnd()) * dif(d).cloud; };
  // что появится на секунде s (время по цепочке gapAt, а не кадра). last — когда последний раз выпадали тортик, сосиска
  // и рыбка ({ cake, sausage, fish }), обновляется здесь; rnd — случай от 0 до 1
  function pick(s, last, rnd, d) {
    if (rnd() < hazardAt(s, d)) return 'cucumber';
    for (const k of ['cake', 'sausage', 'fish']) {
      const [from, gap] = SPAWN[k], l = last[k];
      if (s >= from && (l == null || s - l >= gap) && rnd() < CHANCE[k]) { last[k] = s; return k; }
    }
    return 'kibble';
  }
  window.CasualCatchRules = Object.freeze({ SPAWN, POINTS, CHANCE, HAZ, CLOUD, FALL, DIFF: Object.freeze(DIFF), gapAt, fallAt, hazardAt, cloudFrom, cloudGap, pick });
})();
