/* Казуал Хаб: правила «Васянской рыбалки» — кто водится в пруду, что клюёт на каком забросе и как идёт вываживание. Лежат
   отдельно от игры (app.js), потому что по этим числам сервер проверяет улов: DURATION, CYCLE и FISH (очки, длина борьбы,
   лимит за игру) — копия из functions/_lib/game-catch.js. tests/game-catch.test.mjs сверяет их и ловит рыбу ботом на каждой
   сложности. Время — секунды игры без пауз. Сложность d — номер 0–4, как в games/diff.js. Без d — «Дефолтный». */
(() => {
  const DURATION = 90; // секунд на игру; начатое вываживание доигрывается
  const FLIGHT = 0.6, WAIT_MIN = 1.5; // полёт поплавка и самое короткое ожидание: вместе — CYCLE, меньше на улов не уходит
  const CYCLE = FLIGHT + WAIT_MIN;
  const FIGHT_MAX = 30; // дольше рыба не борется: уходит
  // points — очки, len — секунд непрерывной подмотки (быстрее не вытащить), force — как растёт натяжение,
  // max — не больше раз за игру
  const FISH = {
    boot: { points: 0, len: 0.8, force: 0.4 }, can: { points: 0, len: 0.8, force: 0.4 }, weed: { points: 0, len: 0.8, force: 0.4 },
    karas: { points: 10, len: 1.2, force: 0.8 }, okun: { points: 20, len: 1.8, force: 0.9 }, lesch: { points: 30, len: 2.4, force: 1 },
    shuka: { points: 50, len: 3.2, force: 1.1 }, chest: { points: 60, len: 3, force: 0.7, max: 1 },
    som: { points: 80, len: 4.2, force: 1.2, max: 3 }, gold: { points: 100, len: 3, force: 1.15, max: 2 },
    tsar: { points: 200, len: 5.5, force: 1.3, max: 1 },
  };
  // три дальности заброса: что клюёт (веса) и сколько ждать
  const ZONES = [
    { to: 0.4, wait: [1.5, 3], fish: { karas: 50, okun: 20, boot: 10, can: 8, weed: 12 } },
    { to: 0.75, wait: [1.8, 4], fish: { karas: 15, okun: 30, lesch: 25, shuka: 12, weed: 8, boot: 5, chest: 5 } },
    { to: 1, wait: [2.5, 5.5], fish: { okun: 10, lesch: 22, shuka: 30, som: 18, gold: 10, tsar: 5, chest: 5 } },
  ];
  // сложность: hooks — сколько раз можно порвать леску, bite — секунд на подсечку, ten — как быстро растёт натяжение,
  // tug — как часто рыба дёргает. «Дефолтный» — всё ×1. desc — подпись на кнопке
  const DIFF = [
    { id: 'casual', desc: 'Крючков пять, клюёт с запасом, леска крепче', hooks: 5, bite: 1.5, ten: 0.7, tug: 0.6 },
    { id: 'default', desc: 'Как задумано', hooks: 3, bite: 1, ten: 1, tug: 1 },
    { id: 'hard', desc: 'Рыба дёргает чаще, подсекай быстрее', hooks: 3, bite: 0.8, ten: 1.12, tug: 1.2 },
    { id: 'cruel', desc: 'Леска тоньше, крючков два', hooks: 2, bite: 0.65, ten: 1.25, tug: 1.35 },
    { id: 'hardcore', desc: 'Один крючок и самая злая рыба', hooks: 1, bite: 0.55, ten: 1.35, tug: 1.5 },
  ].map((x) => Object.freeze(x));
  const dif = (d) => DIFF[d] || DIFF[1];
  const zoneOf = (power) => (power <= ZONES[0].to ? 0 : power <= ZONES[1].to ? 1 : 2);
  // сколько ждать поклёвки (секунд после того, как поплавок сел)
  const waitFor = (zone, rnd) => { const [a, b] = ZONES[zone].wait; return Math.max(WAIT_MIN, a + (b - a) * rnd()); };
  // кто клюнул: got — сколько раз уже выловлено (редкие не клюют сверх лимита)
  function pick(zone, got, rnd) {
    const list = Object.entries(ZONES[zone].fish).filter(([k]) => !FISH[k].max || (got[k] || 0) < FISH[k].max);
    let left = rnd() * list.reduce((n, [, w]) => n + w, 0);
    for (const [k, w] of list) { left -= w; if (left < 0) return k; }
    return list[list.length - 1][0];
  }
  // вываживание: prog — вытянуто 0–1, ten — натяжение 0–1 (1 — леска лопнула), tug — сколько ещё дёргает, next — через
  // сколько следующий рывок (за WARN секунд до него поплавок дрожит), slack — сколько леска висит свободно
  const WARN = 0.45;
  const fight = (id, rnd) => ({ id, t: 0, prog: 0, ten: 0.3, tug: 0, next: 0.9 + rnd() * 1.2, slack: 0 });
  // шаг: hold — мотаем. Возвращает 'caught' | 'snap' | 'slack' | 'timeout' | null
  function step(f, hold, dt, d, rnd) {
    const F = FISH[f.id], D = dif(d), junk = !F.points;
    f.t += dt;
    if (f.tug > 0) f.tug -= dt;
    else if (!junk) {
      f.next -= dt;
      if (f.next <= 0) { f.tug = 0.45 + rnd() * 0.55; f.next = (1.1 + rnd() * 1.6) / D.tug; }
    }
    const pulls = f.tug > 0;
    if (hold) {
      f.prog += dt / F.len * (pulls ? 0.3 : 1); // быстрее 1/len не бывает — на этом стоит проверка сервера
      f.ten += dt * (pulls ? 0.95 : 0.22) * F.force * D.ten;
    } else {
      f.prog = Math.max(0, f.prog - dt * (junk ? 0 : pulls ? 0.09 : 0.035));
      f.ten -= dt * 0.75;
    }
    f.ten = Math.max(0, f.ten);
    f.slack = !hold && f.ten <= 0 ? f.slack + dt : 0;
    if (f.ten >= 1) return 'snap';
    if (f.prog >= 1) return 'caught';
    if (f.slack > 1.5) return 'slack';
    return f.t >= FIGHT_MAX ? 'timeout' : null;
  }
  window.CasualCatchRules = Object.freeze({ DURATION, FLIGHT, WAIT_MIN, CYCLE, FIGHT_MAX, WARN, FISH, ZONES, DIFF: Object.freeze(DIFF), dif, zoneOf, waitFor, pick, fight, step });
})();
