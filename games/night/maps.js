/* Казуал Хаб: квартиры «Не-Васяна» и ночь дня — одни у страницы (games/night/app.js), сервера (functions/_lib/game-night.js:
   быстрее minTime ночь не пройти) и тестов (tests/game-night.test.mjs: всё достижимо). Обычный скрипт: CasualNightMaps —
   в window или globalThis.
   Клетки: # обои, k кафель (кухня, ванная), w окно (лунный свет), . пол, B лежанка (начало и конец), o место, где может
   лежать корм, S диван, X коробка (под диваном и в коробке можно спрятаться), T телевизор, p точка обхода Не-Васяна,
   M где он стоит в начале. Ночь дня — квартира и FOOD мест для корма из «o» по зерну дня (у всех одни). */
(function (root) {
  const MAPS = [
    { name: 'Квартира', rows: [
      '################',
      '#B..o.#p..o#...w',
      '#.....#....#.p.#',
      '#..p.......#...#',
      '#.....#..T.....#',
      '###.###....#####',
      '#.o...#..S..p.o#',
      '#..X..#........#',
      '#..p..###.######',
      '#.....#..p.....#',
      'w.....#.....o..#',
      '###.###........#',
      '#..o.....M..X..#',
      '#..p....#......#',
      '#o......#..p.o.#',
      '################',
    ] },
    { name: 'Коммуналка', rows: [
      '################',
      'w..o..#B....#..#',
      '#.p...#..p..#o.#',
      '#.....#.....#..#',
      '###.###.S...#.p#',
      '#...........#..#',
      '#.o.#####.###..#',
      '#.p.#kkk#......w',
      '#...#.o.#..T...#',
      '###.k.p.k..p...#',
      '#.......k......#',
      '#.X.#####.###.##',
      '#...#..o..#..o.#',
      '#.p.#..M..#.p..#',
      '#o..#.....X....#',
      '################',
    ] },
  ];
  // повёрнутые зеркально — ещё по квартире на каждую
  const all = [];
  for (const m of MAPS) { all.push(m); all.push({ name: m.name, mirror: true, rows: m.rows.map((r) => [...r].reverse().join('')) }); }
  const FOOD = 6;
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function rng(seed) { let a = hash(String(seed)); return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // разбор: стены, пол, где что
  function parse(m) {
    const rows = m.rows, h = rows.length, w = rows[0].length;
    const out = { w, h, wall: [], solid: [], spots: [], points: [], hides: [], tv: null, bed: null, monster: null, map: m };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x], i = y * w + x;
      out.wall[i] = ch === '#' || ch === 'k' || ch === 'w' ? ch : '';
      out.solid[i] = !!out.wall[i] || ch === 'S' || ch === 'X' || ch === 'T';
      if (ch === 'o') out.spots.push(i);
      if (ch === 'p') out.points.push(i);
      if (ch === 'S' || ch === 'X') out.hides.push({ i, k: ch });
      if (ch === 'T') out.tv = i;
      if (ch === 'B') out.bed = i;
      if (ch === 'M') out.monster = i;
    }
    return out;
  }
  // ночь дня: квартира и места корма — по зерну
  function nightOf(day) {
    const r = rng('night:' + day), m = all[Math.floor(r() * all.length)], p = parse(m);
    const spots = p.spots.slice();
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    return { ...p, food: spots.slice(0, FOOD).sort((a, b) => a - b), seed: 'night:' + day };
  }
  // кратчайшие расстояния по полу (клетки, 4 стороны)
  function dist(p, from) {
    const d = new Array(p.w * p.h).fill(-1), q = [from];
    d[from] = 0;
    for (let k = 0; k < q.length; k++) {
      const i = q[k], x = i % p.w, y = Math.floor(i / p.w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, n = ny * p.w + nx;
        if (nx < 0 || ny < 0 || nx >= p.w || ny >= p.h || p.solid[n] || d[n] >= 0) continue;
        d[n] = d[i] + 1; q.push(n);
      }
    }
    return d;
  }
  // самый короткий обход: от лежанки через весь корм обратно, в клетках (перебор порядков — корма шесть)
  function route(n) {
    const pts = [n.bed, ...n.food], D = pts.map((a) => dist(n, a));
    const idx = n.food.map((_, i) => i + 1);
    let best = Infinity;
    const perm = (left, at, sum) => {
      if (sum >= best) return;
      if (!left.length) { best = Math.min(best, sum + D[at][pts[0]]); return; }
      for (let i = 0; i < left.length; i++) { const k = left[i]; perm(left.slice(0, i).concat(left.slice(i + 1)), k, sum + D[at][pts[k]]); }
    };
    perm(idx, 0, 0);
    return best;
  }
  // быстрее этого ночь не пройти: обход бегом (RUN клеток в секунду), минус запас на срезанные углы
  const RUN = 2.6;
  const minTime = (n) => Math.floor((route(n) * 0.8) / RUN * 1000);
  root.CasualNightMaps = Object.freeze({ MAPS: all, FOOD, RUN, parse, nightOf, dist, route, minTime, rng, hash });
})(typeof window !== 'undefined' ? window : globalThis);
