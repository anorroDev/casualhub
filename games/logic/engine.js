/* Казуал Хаб: движок «Логики Васяна» — один и тот же у страницы (games/logic/app.js), сервера (functions/_lib/game-logic.js
   проверяет решение задачи дня и уровней, прогоняя его здесь же) и тестов. Решателя здесь нет — он только у разработчиков (secret/, в git не идёт):
   страница его не грузит, иначе задачу дня решала бы одна строка в консоли. Обычный скрипт: кладёт CasualLogicEngine в window или globalThis — так его подключает и страница
   (<script>), и сервер (import ради побочного действия).
   Поле — строки: . пол, # стена, ~ вода, = мокрый пол, B лежанка (цель), f корм, X коробка, c огурец, y клубок,
   > < ^ v — Васян и куда смотрит. Игрок до запуска ставит на пустой пол вещи из запаса уровня: огурцы (c), коробки (X),
   клубки (y) и рыбок (r).
   Правила Васяна (ход за ходом, без случайностей):
   1) запах: видит корм или рыбку по прямой в любую из четырёх сторон (видно сквозь пол, мокрый пол, воду и вещи, кроме
      стены, коробки и огурца) — поворачивается к ближнему (при равенстве: прямо, направо, налево, назад). Когда корма не
      осталось — так же манит лежанка;
   2) огурец прямо перед ним — пугается: разворачивается и стоит;
   3) впереди стена, край или вода — поворачивает направо и стоит;
   4) впереди коробка — толкает её на клетку дальше, если там пол, мокрый пол или вода (в воде коробка тонет и становится
      мостиком, по мокрому — едет, пока он не кончится); не толкается — поворачивает направо;
   5) шагнул: корм и рыбку съедает, на клубке поворачивает налево; на мокром полу не нюхает и не пугается — скользит
      прямо, пока под лапами мокро (упёрся — останавливается и поворачивает направо; въехал в огурец — разворачивается);
   6) пришёл на лежанку, когда корма не осталось, — победа. Ходит по кругу (повторилось положение) или 500 ходов —
      не вышло. */
(function (root) {
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0]; // 0 вверх, 1 вправо, 2 вниз, 3 влево
  const FACE = { '^': 0, '>': 1, 'v': 2, '<': 3 };
  const ITEMS = ['c', 'X', 'y', 'r']; // огурец, коробка, клубок, рыбка
  const MAX_STEPS = 500;

  // уровень → начальное состояние: клетки (пол, стены, вода, мокрый, лежанка) и вещи по своим наборам
  function parse(level) {
    const rows = level.map, h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const tiles = [], food = new Set(), boxes = new Set(), cukes = new Set(), yarns = new Set(), fish = new Set();
    let start = null;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x] || '#', i = y * w + x;
      let t = '.';
      if (ch === '#' || ch === '~' || ch === '=' || ch === 'B') t = ch;
      else if (ch === 'f') food.add(i);
      else if (ch === 'X') boxes.add(i);
      else if (ch === 'c') cukes.add(i);
      else if (ch === 'y') yarns.add(i);
      else if (ch === 'r') fish.add(i);
      else if (ch in FACE) start = { i, d: FACE[ch] };
      tiles.push(t);
    }
    if (!start) throw new Error('нет Васяна на поле: ' + level.id);
    return { w, h, tiles, food, boxes, cukes, yarns, fish, start };
  }
  // куда можно поставить вещь: пустой пол (без вещей, не лежанка и не Васян)
  function free(p, i) {
    return p.tiles[i] === '.' && !p.food.has(i) && !p.boxes.has(i) && !p.cukes.has(i) && !p.yarns.has(i) && !p.fish.has(i) && p.start.i !== i;
  }
  const SET = { c: 'cukes', X: 'boxes', y: 'yarns', r: 'fish' };
  // расстановка [{ i, k }] → ошибка ('' — можно): только на пустой пол и не больше, чем в запасе
  function checkPlace(level, p, place) {
    const n = {}, used = new Set();
    for (const q of place || []) {
      if (!q || !ITEMS.includes(q.k) || !Number.isInteger(q.i) || q.i < 0 || q.i >= p.tiles.length) return 'Такой вещи или клетки нет.';
      if (used.has(q.i) || !free(p, q.i)) return 'Сюда ничего не поставить.';
      used.add(q.i);
      n[q.k] = (n[q.k] || 0) + 1;
      if (n[q.k] > ((level.items || {})[q.k] || 0)) return 'Столько таких вещей нет.';
    }
    return '';
  }

  // прогон: { ok, why: 'win' | 'loop' | 'long', frames } — frames — что было на каждом ходу (для показа на странице)
  function simulate(level, place, opts = {}) {
    const p = parse(level);
    const bad = checkPlace(level, p, place);
    if (bad) return { ok: false, why: 'bad', error: bad, frames: [] };
    const tiles = p.tiles.slice(), w = p.w, h = p.h;
    const S = { food: new Set(p.food), boxes: new Set(p.boxes), cukes: new Set(p.cukes), yarns: new Set(p.yarns), fish: new Set(p.fish) };
    for (const q of place || []) S[SET[q.k]].add(q.i);
    let pos = p.start.i, d = p.start.d, slide = false, ver = 0; // ver — сколько раз менялось поле (съел, толкнул, утопил)
    const frames = [], seen = new Set(), keep = opts.frames !== false;
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
    const at = (i, dir) => { const x = i % w + DX[dir], y = Math.floor(i / w) + DY[dir]; return inside(x, y) ? y * w + x : -1; };
    const solid = (i) => i < 0 || tiles[i] === '#';
    const blocksSight = (i) => i < 0 || tiles[i] === '#' || S.boxes.has(i) || S.cukes.has(i);
    const takesBox = (i) => i >= 0 && (tiles[i] === '.' || tiles[i] === '=' || tiles[i] === '~') && !S.boxes.has(i) && !S.cukes.has(i) && !S.food.has(i) && !S.fish.has(i) && !S.yarns.has(i) && i !== pos;
    // ближний манящий по прямой: корм и рыбка, а когда корма нет — лежанка
    function seek() {
      let best = -1, bd = Infinity;
      for (const k of [0, 1, 3, 2]) {
        const dir = (d + k) % 4;
        let i = pos, n = 0;
        for (;;) {
          i = at(i, dir); n++;
          if (blocksSight(i)) break;
          if (S.food.has(i) || S.fish.has(i) || (!S.food.size && tiles[i] === 'B')) { if (n < bd) { bd = n; best = dir; } break; }
        }
      }
      return best;
    }
    const frame = (ev, extra) => { if (keep) frames.push({ i: pos, d, ev, ...extra }); };
    for (let step = 0; step < MAX_STEPS; step++) {
      // то же место, взгляд и скольжение при том же поле — ходит по кругу
      const key = ((ver * 4096 + pos) * 4 + d) * 2 + (slide ? 1 : 0);
      if (seen.has(key)) { frame('loop'); return { ok: false, why: 'loop', frames, steps: step }; }
      seen.add(key);
      if (!slide) {
        const t = seek();
        if (t >= 0 && t !== d) d = t;
        if (S.cukes.has(at(pos, d))) { d = (d + 2) % 4; frame('scare'); continue; }
      }
      const n = at(pos, d);
      if (solid(n) || tiles[n] === '~') { slide = false; d = (d + 1) % 4; frame('turn'); continue; }
      if (S.cukes.has(n)) { slide = false; d = (d + 2) % 4; frame('scare'); continue; }
      let push = null;
      if (S.boxes.has(n)) {
        let to = at(n, d);
        if (!takesBox(to)) { slide = false; d = (d + 1) % 4; frame('turn'); continue; }
        // по мокрому коробка едет дальше, пока мокро и свободно; в воде тонет
        while (tiles[to] === '=') { const k = at(to, d); if (!takesBox(k)) break; to = k; if (tiles[to] === '~') break; }
        S.boxes.delete(n);
        if (tiles[to] === '~') { tiles[to] = '.'; push = { from: n, to, sink: true }; } else { S.boxes.add(to); push = { from: n, to }; }
        ver++;
      }
      pos = n;
      const eat = S.food.delete(pos) ? 'food' : S.fish.delete(pos) ? 'fish' : '';
      if (eat) ver++;
      if (S.yarns.has(pos)) d = (d + 3) % 4;
      slide = tiles[pos] === '=';
      if (tiles[pos] === 'B' && !S.food.size) { frame('win', { push, eat }); return { ok: true, why: 'win', frames, steps: step + 1 }; }
      frame(slide ? 'slide' : 'move', { push, eat, yarn: S.yarns.has(pos) });
    }
    frame('long');
    return { ok: false, why: 'long', frames, steps: MAX_STEPS };
  }

  root.CasualLogicEngine = Object.freeze({ DX, DY, FACE, ITEMS, MAX_STEPS, parse, free, checkPlace, simulate });
})(typeof window !== 'undefined' ? window : globalThis);
