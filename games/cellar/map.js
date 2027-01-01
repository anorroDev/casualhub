/* «Затопленный подвал»: случайный этаж — связная сетка из 7–10 комнат. Старт, бои, а босс, сокровищница и лавка —
   тупики (у каждой ровно один сосед), поэтому закрытая на ключ дверь не отрезает путь. */
(() => {
  const DIRS = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
  const SPECIAL = ['boss', 'treasure', 'shop'];
  function floor(rnd = Math.random) {
    const total = 7 + Math.floor(rnd() * 4);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    for (;;) {
      const rooms = [{ x: 0, y: 0, type: 'start', d: 0 }];
      const at = (x, y) => rooms.find((r) => r.x === x && r.y === y);
      const near = (x, y) => Object.values(DIRS).map(([dx, dy]) => at(x + dx, y + dy)).filter(Boolean);
      // свободные клетки рядом с обычными комнатами; leaf — только с одним соседом
      const free = (leaf) => rooms.filter((r) => !SPECIAL.includes(r.type)).flatMap((r) => Object.values(DIRS)
        .map(([dx, dy]) => ({ x: r.x + dx, y: r.y + dy, d: r.d + 1 }))
        .filter((c) => !at(c.x, c.y) && (!leaf || near(c.x, c.y).length === 1)));
      while (rooms.length < total - SPECIAL.length) rooms.push({ ...pick(free()), type: 'fight' });
      for (const type of SPECIAL) {
        let cells = free(true);
        if (!cells.length) break;
        if (type === 'boss') { const far = Math.max(...cells.map((c) => c.d)); cells = cells.filter((c) => c.d === far); }
        rooms.push({ ...pick(cells), type });
      }
      if (rooms.length === total) return rooms;
    }
  }
  window.CellarMap = Object.freeze({ floor, DIRS });
})();
