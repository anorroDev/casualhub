/* Казуал Хаб: котик Васян живёт на страницах сайта — только у своих 10 хозяев.
   Это подарок «Первой десятке» (первые 10 аккаунтов): письмо в почте уровней, «Забрать котика».
   Хозяин ли этот браузер, помнит levels-ui.js (casualhub.vasyan.own) и шлёт событие casualhub:vasyan.
   Как Shimeji: ходит не только по низу экрана, но и по верхним краям карточек и блоков, прыгает между ними,
   падает, если блок уехал при прокрутке; его можно схватить мышкой (висит за шкирку) и бросить — упадёт на то, что ниже.
   Как oneko: остановил курсор — может прибежать к нему или подкрасться и прыгнуть. Клик — погладить (мурчит, сердечки),
   много кликов подряд — пугается. Спит — Zzz, ест из миски (корм — кликом по миске), голоден при пустой миске —
   думает о еде. Голод копится и между заходами (localStorage, только в этом браузере).
   Миска — вещь с весом: её можно утащить мышкой и поставить на карточку или на пол — отпустил, и она падает (брошенная —
   кувыркается). Встала на новое место — Васян бежит к ней, прыгая по плиткам, поесть (пустую — понюхать). Карточку с миской
   прокрутили — миска падает, а Васян за ней. Сам он иногда подкрадывается и толкает миску лапой — с карточки, как коты
   со стола. Упала вверх дном — корм рассыпался рядом, Васян ест с пола; клик по перевёрнутой миске ставит её обратно.
   Лоток (тоже можно перетащить): поел — через пару минут идёт в лоток, копает, делает, закапывает и носится по полу.
   Кучки копятся — лоток надо убирать кликом; грязный — «Фу!», злится и делает рядом (и это убирать тоже).
   Злится, если часто тыкать, бросать или ронять с высоты: глаза-щёлочки, венка, сидит спиной, шипит; отходит от еды,
   уборки, редкой ласки и со временем. Корм и еда в миске и на полу каждый раз лежат по-разному, кусочки не одинаковые.
   Ещё повадки: смотрит на курсор, машет хвостом, умывается, зевает, чихает, потягивается, точит когти, лежит буханкой,
   перекатывается на спину, сидит на краю карточки свесив лапы, играет с клубком или игрушечной мышкой.
   Скины: окрас (палитра шерсти, глаз и носа), наряд (слой поверх головы) и миска (цвета и узор; часть — в магазине,
   четыре — за тайные достижения); ещё еда — что лежит в миске и о чём он думает, когда голоден (сухой корм у всех,
   остальная открывается по одной за уровень или покупается в магазине).
   Выбор — в Настройках → Внешний вид: этот файл сам заполняет блок data-vasyan-skins. Хранится в casualhub.vasyan.v1
   (skin, outfit, food, bowlSkin; порции в миске — bowl; где миска на полу — bx, вверх дном — flip, рассыпанное — spill)
   и сразу доходит до других вкладок.
   Выключается там же («Котик Васян на сайте», data-vasyan). При «меньше движения» не ходит, не прыгает и не кувыркается.
   Отрисовка — объёмные фигуры ниже (svg с мягким светом и тенью, для игр — пиксельная сетка с тонами); картинок не грузит. Подключает util.js. */
(() => {
  if (window.CasualVasyan || /^\/(admin|r)\//.test(location.pathname)) return;
  const KEY = 'casualhub.vasyan.v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // на страницах игр (/games/…) котик не гуляет: там он сам герой игры и рисуется на холсте — кадры берёт CasualVasyan.pixels
  const NO_PET = /^\/games(\/|$)/.test(location.pathname);

  // ---------- графика: новая (объёмная) и прежняя (пиксельная) ----------
  // какая — решает Настройки → «Внешний вид» → «Графика» (CasualUtil.art, casualhub.art.v1); смена перезагружает страницу
  let coat, outfit, bowlSkin, boxSkin;
  // новая: фигуры с мягким светом и тенью
  function newArt() {
  // ---------- окрасы и наряды ----------
  const INK = '#1B1B1F';
  // окрас: M — шерсть, O и K — пятна, уши и хвост, E — глаза, N — нос, ink — контур (если не обычный: у тёмных он светлее,
  // чтобы котик читался и на тёмной теме). id общие с магазином (vasyan.skin.<id>); classic — бесплатно у всех
  const COATS = [
    { id: 'classic', name: 'Классика', M: '#F4F4F0', O: '#F5924A', K: '#3D4252', E: INK, N: '#F59AC4' },
    { id: 'ginger', name: 'Рыжий', M: '#F8B466', O: '#E8812C', K: '#C2641C', E: INK, N: '#F08AA8' },
    { id: 'black', name: 'Чёрный', M: '#454A59', O: '#353946', K: '#2C2F3A', E: '#F6CE4E', N: '#B0708A', ink: '#7C829A' },
    { id: 'tabby', name: 'Серый полосатый', M: '#C3C9D3', O: '#8E97A6', K: '#646E80', E: INK, N: '#E99AB0' },
    // коричневый табби: тёплая коричневая шерсть, тёмные полосы и хвост, зелёные глаза
    { id: 'btabby', name: 'Коричневый табби', M: '#C79263', O: '#8A5A34', K: '#644026', E: '#8CC24F', N: '#D98E86' },
    { id: 'siamese', name: 'Сиамский', M: '#F5EBDA', O: '#80604E', K: '#553A2D', E: '#3E97E0', N: '#C9857F' },
    // трёхцветный: пятна на голове чёрные, хвост рыжий — не путается с «Классикой»
    { id: 'calico', name: 'Трёхцветный', M: '#FFFBF4', O: '#353842', K: '#EC8230', E: INK, N: '#F59AC4' },
    { id: 'white', name: 'Белый', M: '#FFFFFF', O: '#EDF0F6', K: '#D5DBE7', E: '#3E97E0', N: '#F7A7C0' },
    // призрак: полупрозрачная шерсть и мягкий голубой контур
    { id: 'ghost', name: 'Призрак', M: '#EEF4FFCC', O: '#D2E0FFCC', K: '#B2C6F5CC', E: '#5B74FF', N: '#C9B8FF', ink: '#8EA6E0' },
    { id: 'choco', name: 'Шоколадный', M: '#99694A', O: '#74492E', K: '#573522', E: '#F6CE4E', N: '#D9928A', ink: '#3A2418' },
    { id: 'smoke', name: 'Дымчатый', M: '#A4AFC2', O: '#808CA2', K: '#636E85', E: '#EBCB4A', N: '#D798AE' },
    { id: 'peach', name: 'Персиковый', M: '#FCE5C5', O: '#F2C187', K: '#D89A58', E: INK, N: '#F2A0A8' },
    { id: 'neon', name: 'Неоновый', M: '#424769', O: '#FF5FB0', K: '#36E2D4', E: '#FFFFFF', N: '#FF5FB0', ink: '#7E86C4' },
  ];
  const coatOf = (id) => COATS.find((c) => c.id === id) || COATS[0];

  // ---------- фигуры ----------
  // Картинка — список фигур в клетках кадра (та же сетка, что и раньше: по ней стоят физика и наряды). Из неё выходят
  // гладкий svg с мягким светом и тенью (sprite) и пиксельная сетка с тонами для игр на холсте (cells).
  // Фигура: эллипс, многоугольник, «трубка» (лапа, хвост) или штрих (рот, усы). c — цвет: #hex или буква окраса
  const n2 = (v) => Math.round(v * 100) / 100;
  const E = (x, y, rx, ry, c, o) => ({ t: 'e', x, y, rx, ry, c, ...o });
  const P = (pts, c, o) => ({ t: 'p', pts, c, ...o });
  // трубка по точкам: сглаживается, концы круглые; r — полутолщина
  function smooth(pts) {
    if (pts.length < 3) return pts;
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], d = pts[i + 2] || pts[i + 1];
      for (let s = 0; s < 5; s++) {
        const t = s / 5, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)));
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  const L = (pts, r, c, o) => ({ t: 'l', line: smooth(pts), r, c, ...o });
  const S = (pts, w, c, o) => ({ t: 's', pts, w, c, ...o });
  // контур трубки многоугольником: правый бок, круглый конец, левый бок, круглое начало
  function tubePts(line, r) {
    const dir = line.map((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    });
    const at = (p, a) => [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
    const out = [], last = line.length - 1;
    line.forEach((p, i) => out.push(at(p, dir[i] - Math.PI / 2)));
    for (let k = 1; k < 6; k++) out.push(at(line[last], dir[last] - Math.PI / 2 + (Math.PI * k) / 6));
    for (let i = last; i >= 0; i--) out.push(at(line[i], dir[i] + Math.PI / 2));
    for (let k = 1; k < 6; k++) out.push(at(line[0], dir[0] + Math.PI / 2 + (Math.PI * k) / 6));
    return out;
  }
  // картинка: W×H клеток; parts — фигуры снизу вверх
  const model = (W, H, parts, extra) => ({ W, H, parts: parts.flat(9).filter(Boolean), ...extra });
  // тень на полу под котиком
  const groundAt = (x, y, rx) => E(x, y, rx, 0.55, '#000000', { floor: true });

  // ---------- цельный силуэт ----------
  // Кот — не набор шаров: голова, туловище с лапами и хвост — каждый одна форма. Фигуры с одним grp сливаются: общий
  // контур, общий объём (свет по верхнему краю, тень по нижнему), пятна (patch) обрезаются по всему силуэту
  // гладкая замкнутая форма по точкам
  const B = (pts, c, o) => {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n], b = pts[i], c2 = pts[(i + 1) % n], d = pts[(i + 2) % n];
      for (let s = 0; s < 5; s++) {
        const t = s / 5, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c2[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c2[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c2[k] + d[k]) * t3)));
      }
    }
    return P(out, c, o);
  };
  const group = (grp, parts) => parts.flat(9).filter(Boolean).map((p) => ({ out: !p.patch, ...p, grp }));
  // пятно: заливка поверх силуэта, лишнее срезается по его краю
  const spot = (pts, c, o) => B(pts, c, { patch: true, ...o });
  // складка: тонкая мягкая линия (между лапами, бедро)
  const crease = (pts) => S(pts, 0.22, 'ink', { a: 0.28 });
  const toes = (x, y) => [-0.32, 0.32].map((d) => S([[x + d, y - 0.32], [x + d, y + 0.16]], 0.15, 'ink', { a: 0.4, fine: true }));

  // ---------- голова ----------
  // cx, cy, rx, ry — череп; eyes: open | blink | left | right | up | wide | angry; mouth: '' | yawn | sneeze | hiss | tongue;
  // ear — дёрнувшееся правое ухо; flat — прижатое; cheeks — румянец (мурчит)
  const TABBY = ['tabby', 'btabby'];
  function head(cx, cy, rx, ry, o = {}) {
    const eyes = o.eyes || 'open', out = [];
    const at = (x, y) => [cx + rx * x, cy + ry * y];
    const ats = (a) => a.map(([x, y]) => at(x, y));
    // уши: s = -1 — левое, 1 — правое
    const earTip = (s) => (s > 0 && o.flat ? [1.14, -1.08] : [s * (0.86 + (s > 0 && o.ear ? 0.22 : 0)), s > 0 && o.ear ? -1.32 : -1.43]);
    const ear = (s) => {
      const [tx, ty] = earTip(s);
      return P(ats([[s * 1, -0.15], [(s + tx) / 2 + s * 0.03, (-0.15 + ty) / 2 - 0.12], [tx, ty + 0.06], [tx - s * 0.1, ty], [tx - s * 0.26, ty + 0.06], [s * 0.3, -0.98], [s * 0.3, -0.5]]), 'M');
    };
    out.push(group('head', [
      ear(-1), ear(1),
      B(ats([[0, -1], [0.62, -0.88], [0.95, -0.4], [1.02, 0.18], [1.06, 0.52], [0.7, 0.87], [0, 1.02], [-0.7, 0.87], [-1.06, 0.52], [-1.02, 0.18], [-0.95, -0.4], [-0.62, -0.88]]), 'M'),
      spot(ats([[-1.7, -1.9], [-0.25, -1.6], [-0.08, -0.9], [-0.22, -0.5], [-0.46, -0.44], [-0.62, -0.26], [-0.9, -0.3], [-1.6, 0.05]]), 'O'),
      spot(ats([[0.12, -1.5], [1.7, -1.9], [1.6, 0.3], [0.98, 0.24], [0.72, 0.02], [0.66, -0.3], [0.36, -0.46], [0.24, -0.78]]), 'K'),
      ...[-0.19, 0.04, 0.27].map((d) => spot(ats([[d - 0.1, -1.15], [d + 0.1, -1.15], [d + 0.03, -0.56], [d, -0.48], [d - 0.03, -0.56]]), 'K', { only: TABBY })),
      ...[-1, 1].map((s) => spot(ats([[s * 1.3, 0.14], [s * 0.72, 0.26], [s * 1.3, 0.34]]), 'K', { only: TABBY })),
      spot(ats([[0, -0.02], [0.34, 0.2], [0.56, 0.55], [0.3, 0.86], [0, 0.9], [-0.3, 0.86], [-0.56, 0.55], [-0.34, 0.2]]), 'K', { only: ['siamese'], a: 0.88 }),
    ]));
    // внутри ушей
    for (const s of [-1, 1]) {
      const [tx, ty] = earTip(s);
      out.push(P(ats([[s * 0.86, -0.56], [tx - s * 0.08, ty + 0.3], [s * 0.46, -0.84]]), 'N', { a: 0.8, flat: true }));
    }
    // мордочка — одна мягкая светлая подушечка
    out.push(B(ats([[-0.46, 0.5], [-0.25, 0.27], [0, 0.34], [0.25, 0.27], [0.46, 0.5], [0.3, 0.77], [0, 0.8], [-0.3, 0.77]]), '#FFFFFF', { a: 0.5, flat: true, fine: true }));
    if (o.cheeks) for (const s of [-1, 1]) out.push(E(cx + s * rx * 0.7, cy + ry * 0.4, rx * 0.19, ry * 0.13, '#FF6F91', { a: 0.55, flat: true }));
    // глаза
    const er = rx * 0.165, eh = ry * 0.29, dx = eyes === 'left' ? -0.28 : eyes === 'right' ? 0.28 : 0, dy = eyes === 'up' ? -0.3 : 0;
    for (const s of [-1, 1]) {
      const x = cx + s * rx * 0.43, y = cy + ry * 0.02;
      if (eyes === 'blink') { out.push(S([[x - er * 1.15, y - eh * 0.05], [x, y + eh * 0.5], [x + er * 1.15, y - eh * 0.05]], 0.3, INK, { dot: true })); continue; }
      if (eyes === 'wide') {
        out.push(E(x, y, er * 1.4, eh * 1.22, '#FFFFFF', { flat: true }), E(x, y, er * 0.85, eh * 0.75, INK, { flat: true, dot: true }),
          E(x - er * 0.3, y - eh * 0.3, er * 0.32, er * 0.32, '#FFFFFF', { flat: true, fine: true }));
        continue;
      }
      out.push(E(x + dx, y + dy, er, eh, INK, { flat: true, dot: 'iris' }),
        E(x + dx, y + dy + eh * 0.12, er * 0.78, eh * 0.7, 'E', { flat: true, fine: true }),
        E(x + dx, y + dy + eh * 0.05, er * 0.45, eh * 0.62, INK, { flat: true, fine: true }),
        E(x + dx - er * 0.3, y + dy - eh * 0.42, er * 0.42, er * 0.45, '#FFFFFF', { flat: true, fine: true }),
        E(x + dx + er * 0.36, y + dy + eh * 0.36, er * 0.2, er * 0.2, '#FFFFFF', { flat: true, fine: true }));
      if (eyes === 'angry') out.push(P([[x - s * er * 1.5, y - eh * 0.15], [x + s * er * 1.5, y - eh * 1.15], [x - s * er * 1.5, y - eh * 1.4]], 'M', { flat: true, fine: true }),
        S([[x - s * er * 1.4, y - eh * 0.1], [x + s * er * 1.4, y - eh * 1.05]], 0.3, 'ink'));
    }
    const ny = cy + ry * 0.37;
    // нос и рот
    out.push(B([[cx - rx * 0.11, ny - ry * 0.03], [cx, ny - ry * 0.06], [cx + rx * 0.11, ny - ry * 0.03], [cx, ny + ry * 0.11]], 'N', { flat: true, dot: true }));
    const mouth = ny + ry * 0.13;
    if (o.mouth === 'yawn' || o.mouth === 'hiss') {
      const h = o.mouth === 'yawn' ? ry * 0.32 : ry * 0.23;
      out.push(E(cx, mouth + h * 0.85, rx * 0.2, h, '#7E2432', { flat: true }), E(cx, mouth + h * 1.3, rx * 0.13, h * 0.42, '#F2788C', { flat: true, fine: true }));
      if (o.mouth === 'hiss') for (const s of [-1, 1]) out.push(P([[cx + s * rx * 0.16, mouth + h * 0.25], [cx + s * rx * 0.05, mouth + h * 0.25], [cx + s * rx * 0.1, mouth + h * 1.05]], '#FFFFFF', { flat: true, fine: true }));
    } else {
      if (o.mouth === 'sneeze') out.push(E(cx, mouth + ry * 0.16, rx * 0.11, ry * 0.15, '#7E2432', { flat: true }));
      else out.push(S([[cx - rx * 0.18, mouth + ry * 0.08], [cx - rx * 0.09, mouth + ry * 0.15], [cx, mouth], [cx + rx * 0.09, mouth + ry * 0.15], [cx + rx * 0.18, mouth + ry * 0.08]], 0.17, INK, { a: 0.7 }));
      if (o.mouth === 'tongue') out.push(E(cx + rx * 0.1, mouth + ry * 0.23, rx * 0.1, ry * 0.17, '#F2607A', { flat: true, dot: true }));
    }
    // усы
    for (const s of [-1, 1]) for (const d of [-0.02, 0.17]) out.push(S([[cx + s * rx * 0.62, ny + ry * (d * 0.5 + 0.09)], [cx + s * rx * 1.18, ny + ry * d]], 0.09, 'ink', { a: 0.4 }));
    return out;
  }
  // якорь наряда (L, top, neck — как раньше) и сам череп: по нему наряды садятся на любой кадр
  const anchor = (cx, cy, rx, ry, extra) => ({ cx, cy, rx, ry, ...extra });

  // ---------- тело ----------
  const paw = (x, y, o = {}) => [E(x, y, o.rx || 1.02, o.ry || 0.68, 'M'), spot([[x - 1.3, y - 0.45], [x + 1.3, y - 0.45], [x + 1.3, y + 1], [x - 1.3, y + 1]], 'K', { only: ['siamese'] })];
  // нога растёт из туловища: толще у бедра, внизу лапа
  const leg = (x0, y0, x1, y1) => [L([[x0, y0], [x1, y1]], 0.78, 'M'), L([[x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2]], 0.98, 'M'), paw(x1 + 0.2, y1 + 0.14, { rx: 1, ry: 0.66 })];
  // дальняя пара ног — своей формой позади, темнее
  const farLegs = (legs) => group('far', legs.map(([x0, y0, x1, y1]) => [L([[x0, y0], [x1, y1]], 0.74, 'M', { k: -0.18 }), E(x1 + 0.2, y1 + 0.14, 0.9, 0.6, 'M', { k: -0.18 })]));
  const tail = (pts, r, c = 'K') => group('tail', [L(pts, r, c)]);
  // распушённый: толстый хвост с клочками шерсти по бокам
  const fluff = (pts, r) => {
    const line = smooth(pts), tufts = [];
    for (let i = 2; i < line.length; i += 3) {
      const a = line[i - 1], b = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      for (const s of [-1, 1]) {
        const nx = -uy * s, ny = ux * s;
        tufts.push(P([[b[0] + nx * r * 0.7 - ux * 0.55, b[1] + ny * r * 0.7 - uy * 0.55], [b[0] + nx * (r + 0.3) + ux * 0.6, b[1] + ny * (r + 0.3) + uy * 0.6], [b[0] + nx * r * 0.7 + ux * 0.55, b[1] + ny * r * 0.7 + uy * 0.55]], 'K'));
      }
    }
    return group('tail', [tufts, L(pts, r, 'K')]);
  };
  // туловище одной формой и его пятна: O на спине, K на крупе
  const torso = (x, y, rx, ry) => {
    const at = (a) => a.map(([u, v]) => [x + rx * u, y + ry * v]);
    return [
      B(at([[-1.04, -0.05], [-0.8, -0.95], [-0.2, -0.98], [0.3, -0.86], [0.74, -0.98], [1.02, -0.4], [0.9, 0.62], [0.3, 0.96], [-0.45, 0.98], [-0.9, 0.7]]), 'M'),
      spot(at([[-0.44, -1.8], [0.5, -1.8], [0.46, -0.3], [0.26, 0.08], [0.04, 0], [-0.18, 0.2], [-0.42, -0.22]]), 'O'),
      spot(at([[-1.5, -0.6], [-0.72, -0.5], [-0.56, -0.12], [-0.64, 0.3], [-0.5, 0.56], [-0.86, 0.66], [-1.5, 0.6]]), 'K'),
      ...[-0.5, -0.14, 0.22, 0.56].map((d) => spot(at([[d - 0.11, -1.5], [d + 0.11, -1.5], [d + 0.07, -0.4], [d + 0.02, -0.14], [d - 0.04, -0.42]]), 'K', { only: TABBY })),
    ];
  };

  // идёт: голова справа. legs — x задних и передних лап
  const HEAD_WALK = { L: 13, top: 1, neck: 7 }, HEAD_SIT = { L: 12, top: 1, neck: 7 };
  function walker(pose) {
    const b = pose.b, f = pose.f, ty = pose.tail || 0;
    return model(19, 13, [
      pose.air ? null : groundAt(10, 12.45, 7.6),
      farLegs([[b[2], 9, b[3], 11.5], [f[0], 9, f[1], 11.5]]),
      tail([[4.6, 8.2], [2.5 - ty, 7], [1.5 - ty, 4.6], [2 - ty, 2], [3.6 - ty, 1.2], [4.8 - ty, 2]], 0.74),
      group('body', [torso(8.9, 8.3, 5.1, 2.5), leg(b[0], 8.8, b[1], 11.55), leg(f[2], 8.8, f[3], 11.55),
        B([[11.6, 6.4], [14.5, 6], [15.6, 8], [14, 9.6], [11.6, 9.4]], 'M')]),
      crease([[b[0] + 1.3, 8.6], [b[0] + 0.9, 9.9]]),
      head(15.3, 4.9, 3.35, 2.8),
    ], { head: { ...HEAD_WALK, ...anchor(15.3, 4.9, 3.35, 2.8) } });
  }
  const WALK_A = walker({ b: [5, 4.4, 7.6, 7.9], f: [12.4, 12.1, 14.9, 15.7] });
  const WALK_B = walker({ b: [5.4, 5.9, 8, 8.2], f: [11.8, 11.6, 14.4, 14.2], tail: 0.8 });
  const JUMP = walker({ b: [5.2, 2.9, 7.4, 4.9], f: [12.4, 14.4, 14.6, 16.9], air: true, tail: 0.4 });

  // ---------- сидит ----------
  const TAILS = {
    down: [[11, 11.8], [8.4, 12.7], [5.2, 12.6], [3.2, 11.5]],
    mid: [[11, 11.8], [8.2, 12.6], [5, 12.2], [2.5, 10.8], [2, 9.5]],
    up: [[11, 12.1], [7.6, 12.4], [4.4, 11.3], [3, 9], [2.9, 7.3]],
    puff: [[11, 11.8], [7, 11.8], [3.6, 10.2], [2.5, 7.8]],
  };
  // поднятая лапа: растёт от груди к (x, y) — одной формой, с розовой подушечкой
  const raised = (x, y) => [group('arm', [
    L([[14.6, 11], [Math.max(14.8, x + 0.4), (11 + y) / 2 + 1.1], [x, y]], 0.8, 'M'), E(x, y, 0.95, 0.85, 'M'),
  ]), E(x + 0.05, y, 0.45, 0.4, 'N', { flat: true, dot: true })];
  // pose: base | yawn | sneeze | hiss | chest (вылизывает грудь) | lick | lickB | cheek | ear | kneadA | kneadB
  const sitMemo = new Map();
  function sitRows(eyes = 'open', pose = 'base', tailK = 'down', cheeks = false, ear = false) {
    const key = [eyes, pose, tailK, cheeks, ear].join('|');
    let m = sitMemo.get(key);
    if (m) return m;
    const low = pose === 'chest' ? 1 : 0;
    const hx = 15.35, hy = 4.55 + low;
    const mouth = pose === 'yawn' || pose === 'sneeze' ? pose : pose === 'hiss' ? 'hiss' : pose === 'lick' || low ? 'tongue' : '';
    const liftL = pose === 'kneadA', liftR = pose === 'kneadB';
    const oneUp = ['lick', 'lickB', 'cheek', 'ear'].includes(pose);
    m = model(20, 14, [
      groundAt(12, 13.45, 8),
      tailK === 'puff' ? fluff(TAILS.puff, 1.15) : tail(TAILS[tailK], 0.85),
      group('body', [
        B([[13.2, 6], [17.4, 6], [18.5, 8.2], [18.3, 10.4], [18, 11.6], [18.4, 13], [17, 13.45], [15.7, 13.1], [14.4, 13.45], [12.6, 13.3], [10.4, 13.45], [8.9, 12.2], [9, 10.3], [10.6, 8.8], [12.4, 7.7]], 'M'),
        liftL ? L([[14, 10.4], [13.2, 11.9]], 0.82, 'M') : null,
        liftR ? L([[17, 10.4], [18.3, 11.9]], 0.82, 'M') : null,
        spot([[7, 7], [11.6, 8], [12.9, 9.1], [12.5, 10], [13, 10.9], [11.6, 11.6], [10, 11.2], [7, 11.6]], 'O'),
        spot([[7, 11.8], [9.8, 11.7], [10.7, 12.4], [10.2, 13.1], [10.8, 14.6], [7, 14.6]], 'K'),
        ...[[9.9, 9.9], [9.5, 11.3]].map(([x, y]) => spot([[x - 1.5, y - 0.6], [x + 1.6, y], [x + 1.5, y + 0.45], [x - 1.5, y + 0.2]], 'K', { only: TABBY })),
        spot([[14.4, 7.5], [17.3, 7.5], [17.6, 9.8], [16, 11.3], [14.4, 10]], '#FFFFFF', { a: 0.55, soft: true }),
        spot([[11.6, 13], [19.5, 12.7], [19.5, 14.5], [11.6, 14.5]], 'K', { only: ['siamese'] }),
        // тень под подбородком
        E(hx - 0.2, hy + 3, 3, 0.9, '#3a1530', { patch: true, soft: true, a: 0.3 }),
      ]),
      crease([[11.1, 11], [12.4, 10.7], [13.3, 11.6], [13.4, 12.7]]),
      toes(11.6, 12.9),
      liftL || oneUp ? null : [crease([[14.3, 11.7], [14.35, 13]]), toes(13.5, 12.9)],
      liftR ? null : [crease([[16.9, 11.7], [16.95, 13]]), toes(17.5, 12.9)],
      crease([[15.65, 11.4], [15.7, 13]]),
      head(hx, hy, 4.05, 3.15, { eyes, mouth, cheeks, ear, flat: pose === 'ear' }),
      pose === 'lick' ? raised(16.4, 8.3) : null,
      pose === 'lickB' ? raised(16.7, 8) : null,
      pose === 'cheek' ? raised(18, 5.6) : null,
      pose === 'ear' ? raised(18.3, 2.8) : null,
    ], { head: { ...HEAD_SIT, neck: 7 + low, ...anchor(hx, hy, 4.05, 3.15) }, args: [eyes, pose, tailK, cheeks] });
    sitMemo.set(key, m);
    return m;
  }
  const SIT = sitRows(), BLINK = sitRows('blink');
  const YAWN = sitRows('blink', 'yawn'), SNEEZE = sitRows('blink', 'sneeze');
  const WASH_A = sitRows('blink', 'chest'), WASH_B = sitRows('blink', 'base', 'down', false, true);
  const PURR = sitRows('blink', 'base', 'down', true), PURR_B = sitRows('blink', 'base', 'mid', true);
  const SCARED = sitRows('wide', 'base', 'puff');
  // умывается по-настоящему: лижет поднятую лапу (с языком) и проводит ей по щеке и за ухом (ухо прижато)
  const LICK_A = sitRows('blink', 'lick'), LICK_B = sitRows('blink', 'lickB');
  const WIPE_A = sitRows('blink', 'cheek'), WIPE_B = sitRows('blink', 'ear');
  // топчет лапками перед сном: передние лапы по очереди, глаза прикрыты, щёки — мурчит
  const KNEAD_A = sitRows('blink', 'kneadA', 'down', true), KNEAD_B = sitRows('blink', 'kneadB', 'down', true);
  // ухо дёрнулось (правое — вбок): поверх любого сидячего кадра, на пару кадров
  const earFlick = (rows) => sitRows(...rows.args, true);
  // умывание по шагам по 320 мс: лизнуть лапу — по щеке — за ухом — ещё раз — снова лизнуть — вылизать грудь
  const WASH_SEQ = ['lick', 'lick', 'lick', 'lick', 'cheek', 'ear', 'cheek', 'ear', 'lick', 'lick', 'lick', 'cheek', 'ear', 'chest', 'chest', 'chest'];
  // злой: шипит — шерсть дыбом, глаза-щёлочки; в лотке — сидит, хвост трубой, глаза зажмурены (тужится)
  const HISS = sitRows('angry', 'hiss', 'puff'), POTTY = sitRows('blink', 'base', 'up');

  // ---------- остальные позы ----------
  const sleeper = (g) => model(18, 9, [
    groundAt(9.5, 8.55, 8),
    group('body', [torso(10.4 + g * 0.15, 5.7 - g * 0.15, 6.4 + g * 0.25, 2.7 + g * 0.18),
      E(7.4, 6.6, 1.6, 2, '#3a1530', { patch: true, soft: true, a: 0.3 })]),
    crease([[12, 4.8], [14.4, 5.4], [14.6, 7.4]]),
    head(5.3, 5.3, 3.15, 2.55, { eyes: 'blink' }),
    tail([[16.2, 6], [15, 7.8], [10.5, 8], [6.4, 7.9], [4.6, 7.7]], 0.68),
  ], { head: { L: 3, top: 1, neck: 6, face: 'l', ...anchor(5.3, 5.3, 3.15, 2.55) } });
  const SLEEP = sleeper(0), SLEEP_B = sleeper(1);
  // за шкирку: висит, лапки болтаются
  const hanger = (s) => model(13, 14, [
    tail([[7, 10.6], [8.8, 11.4], [9.9 - s, 13]], 0.68),
    group('body', [
      B([[4.8, 5.5], [8.2, 5.5], [9.1, 8], [9, 10.4], [7.8, 11.4], [6.5, 11], [5.2, 11.4], [4, 10.4], [3.9, 8]], 'M'),
      L([[4.8, 7], [3.6 + s * 0.4, 9.4], [3.6 + s, 10.6]], 0.7, 'M'), L([[8.2, 7], [9.4 - s * 0.4, 9.4], [9.4 - s, 10.6]], 0.7, 'M'),
      L([[5.4, 10], [4.8 + s, 12.1]], 0.78, 'M'), paw(4.8 + s, 12.3, { rx: 0.9 }),
      L([[7.6, 10], [8.2 - s, 12.1]], 0.78, 'M'), paw(8.2 - s, 12.3, { rx: 0.9 }),
      spot([[2, 6], [5.6, 6.6], [5.8, 8.4], [4.6, 9], [2, 9.4]], 'O'),
      spot([[11, 8.6], [7.6, 9.4], [7.4, 10.8], [11, 11.4]], 'K'),
      spot([[5.3, 7], [7.7, 7], [7.6, 10], [6.5, 10.6], [5.4, 10]], '#FFFFFF', { a: 0.55, soft: true }),
    ]),
    crease([[5, 7.4], [4.6, 9]]), crease([[8, 7.4], [8.4, 9]]),
    head(6.5, 4.05, 3.6, 2.85, { eyes: 'open' }),
  ], { head: { L: 4, top: 0, neck: 6, ...anchor(6.5, 4.05, 3.6, 2.85) } });
  const HANG = hanger(0), HANG_B = hanger(0.9);
  // буханка: лапы спрятаны, хвост обёрнут вокруг
  const loafer = (eyes) => model(22, 12, [
    groundAt(11, 11.45, 10),
    group('body', [torso(10.4, 8.5, 7.5, 2.95), E(14.8, 7.6, 3, 2, '#3a1530', { patch: true, soft: true, a: 0.28 })]),
    head(16, 5.2, 3.85, 2.9, { eyes }),
    group('paws', [paw(16.4, 10.8, { rx: 1.25, ry: 0.62 }), paw(18.7, 10.8, { rx: 1.25, ry: 0.62 })]),
    crease([[17.55, 10.4], [17.55, 11.3]]),
    tail([[3.4, 9.4], [4.2, 10.9], [8, 11.1], [14.4, 11]], 0.74),
  ], { head: { L: 13, top: 1, neck: 7, ...anchor(16, 5.2, 3.85, 2.9) } });
  const LOAF = loafer('open'), LOAF_BLINK = loafer('blink');
  // крадётся: низко, хвост прямо назад. legs — x задних и передних лап
  function crawler(o) {
    const b = o.b || [4.8, 4.2, 7.4, 7.6], f = o.f || [11.4, 11.8, 14, 15];
    const hy = o.hy || 7.2, top = o.top === undefined ? 3 : o.top, neck = o.neck || 8;
    return model(20, 13, [
      groundAt(10, 12.45, 8.8),
      farLegs([[b[2], 10, b[3], 11.6], [f[0], 10, f[1], 11.6]]),
      tail(o.tail || [[4.4, 9.6], [2.2, 9.4], [0.8, 8], [0.7, 5.8], [1.8, 4.4], [3.2, 4.5]], 0.72),
      group('body', [torso(8.9, 9.6 + (o.butt || 0), 5.6, 2.15), leg(b[0], 10, b[1], 11.6),
        o.paw ? null : leg(f[2], 10, f[3], 11.6), E(14.2, hy + 2.2, 2.4, 0.9, '#3a1530', { patch: true, soft: true, a: 0.28 })]),
      o.paw ? group('arm', [L(o.paw, 0.8, 'M'), paw(o.paw[o.paw.length - 1][0], o.paw[o.paw.length - 1][1])]) : null,
      crease([[b[0] + 1.4, 9.6], [b[0] + 1, 10.9]]),
      head(15.9, hy, 3.35, 2.7, { eyes: o.eyes }),
    ], { head: { L: 13, top, neck, ...anchor(15.9, hy, 3.35, 2.7) } });
  }
  const STALK_A = crawler({}), STALK_B = crawler({ b: [5.6, 5.8, 8, 8.2], f: [11, 11, 13.4, 13.2] });
  // перед прыжком виляет задом, кончик хвоста дёргается
  const WIGGLE = crawler({ tail: [[4.4, 9.4], [2.2, 8.6], [1, 6.4], [1.2, 3.8], [2.6, 2.4], [4, 2.6]], butt: -0.45 });
  // играет: лапа вперёд по полу, потом — удар
  const PLAY_A = crawler({ paw: [[13.5, 10.2], [16.5, 11.2], [18.4, 11.6]] }), PLAY_B = crawler({ paw: [[13.5, 10], [17, 9.4], [18.7, 10.2]] });
  // потягивается: зад вверх, передние лапы вытянуты вперёд; точит когти — лапы ходят вперёд-назад
  const stretcher = (reach) => model(24, 12, [
    groundAt(12, 11.45, 11),
    farLegs([[7, 6, 7.4, 10.4], [15, 9.2, reach - 1.6, 10.5]]),
    tail([[4, 4.6], [2.3, 3.4], [1.9, 1.6]], 0.75),
    group('body', [
      B([[3.2, 4.6], [5.4, 2.8], [8, 3.2], [11, 5.4], [15, 7], [18.4, 8], [19, 10], [17, 10.9], [13, 10.2], [9, 8.8], [6, 8.6], [3.6, 7.2]], 'M'),
      leg(4.8, 6, 4.4, 10.45), L([[16.5, 9.6], [reach, 10.6]], 0.85, 'M'), paw(reach + 0.1, 10.75),
      spot([[5, 0], [9.6, 0], [9.4, 4.8], [8, 5.6], [7, 5], [5.6, 5.4]], 'O'),
      spot([[11.6, 4], [15, 5], [14.4, 7.8], [13.2, 8.2], [11.8, 7.4]], 'K'),
      ...[10, 12.6].map((x) => spot([[x - 0.3, 3], [x + 0.6, 3], [x + 0.4, 7], [x, 7.8]], 'K', { only: TABBY })),
    ]),
    crease([[6.6, 6], [6, 8]]),
    head(20, 7.2, 3.35, 2.7, { eyes: 'open' }),
  ], { head: { L: 18, top: 4, neck: 9, ...anchor(20, 7.2, 3.35, 2.7) } });
  const STRETCH = stretcher(22.4), SCRATCH = stretcher(20.6);
  // сидит на краю карточки, лапы и хвост свешены вниз (3 клетки ниже линии, на которой сидит)
  const edger = (s, eyes) => model(16, 13, [
    E(7.4, 10, 5.6, 0.55, '#000000', { floor: true }),
    tail([[10.4, 8.8], [12.4, 9.4], [12.6 + s * 0.8, 12]], 0.7),
    group('body', [
      B([[3.2, 7.4], [5.6, 6], [9.4, 6], [11.6, 7.8], [11.4, 9.6], [9, 10.3], [5.4, 10.3], [3, 9.4]], 'M'),
      L([[5, 9], [4.6 - s * 0.7, 11.6]], 0.82, 'M'), paw(4.6 - s * 0.7, 11.9, { rx: 1 }),
      L([[8.8, 9], [9.1 + s * 0.7, 11.6]], 0.82, 'M'), paw(9.1 + s * 0.7, 11.9, { rx: 1 }),
      spot([[1, 5], [4.8, 6.8], [5, 8.6], [3.8, 9], [1, 9.4]], 'O'),
      spot([[13, 7], [10, 7.8], [9.6, 9], [13, 10]], 'K'),
      E(6.9, 7.2, 3.2, 0.9, '#3a1530', { patch: true, soft: true, a: 0.3 }),
    ]),
    crease([[5.6, 9], [5.4, 10.4]]), crease([[8.2, 9], [8.4, 10.4]]),
    head(6.9, 4.5, 3.7, 2.95, { eyes }),
  ], { drop: 3, head: { L: 4, top: 1, neck: 7, ...anchor(6.9, 4.5, 3.7, 2.95) } });
  const EDGE = edger(0, 'open'), EDGE_B = edger(1, 'open'), EDGE_BLINK = edger(0, 'blink');
  // ест из миски: пригнулся, голова опущена в миску, глаза довольно прищурены, хвост трубой. Два кадра — жуёт
  const eatFrame = (dy) => crawler({ eyes: 'blink', hy: 7.2 + dy * 0.9, top: 3 + dy, neck: 8 + dy, tail: [[4.4, 9.4], [2.4, 7.6], [1.6, 4.6], [2.2, 2.2], [3.8, 1.6]] });
  const EAT_A = eatFrame(2), EAT_B = eatFrame(3);

  // ---------- мелочи ----------
  const heartPts = (x, y, s) => [[x, y + 0.9 * s], [x - 0.75 * s, y - 0.1 * s], [x - 1.9 * s, y], [x - 3.1 * s, y - 0.2 * s], [x - 3.2 * s, y - 1.6 * s], [x - 2.2 * s, y - 2.6 * s], [x - 0.9 * s, y - 2.5 * s], [x, y - 1.5 * s],
    [x + 0.9 * s, y - 2.5 * s], [x + 2.2 * s, y - 2.6 * s], [x + 3.2 * s, y - 1.6 * s], [x + 3.1 * s, y - 0.2 * s], [x + 1.9 * s, y], [x + 0.75 * s, y - 0.1 * s]];
  const HEART = model(7, 6, [P([[3.5, 5.8], [1.6, 4.3], [0.4, 2.8], [0.3, 1.6], [1, 0.6], [2.1, 0.4], [3, 0.8], [3.5, 1.6], [4, 0.8], [4.9, 0.4], [6, 0.6], [6.7, 1.6], [6.6, 2.8], [5.4, 4.3]], '#F0463F', { out: true })]);
  // злой: венка над головой, как в аниме
  const VEIN = model(5, 5, [[[1, 1, -1, -1], [4, 1, 1, -1], [1, 4, -1, 1], [4, 4, 1, 1]].map(([x, y, sx, sy]) => L([[x + sx * 0.5, y - sy * 0.1], [x - sx * 0.1, y - sy * 0.1], [x - sx * 0.1, y + sy * 0.5]], 0.34, '#E8483B', { out: true }))]);
  // игрушки: клубок (два кадра — катится) и мышка
  const yarn = (turn) => model(6, 6, [
    E(3, 3, 2.8, 2.8, '#F2679A', { out: true }),
    ...(turn ? [[[0.6, 1.8], [3, 3.2], [5.6, 2.6]], [[1.6, 0.8], [2.2, 3.4], [1.6, 5]], [[2.6, 5.4], [4.2, 3.6], [5.2, 4.4]]]
      : [[[1, 4.4], [2.8, 2.4], [5, 1.4]], [[0.6, 2.6], [3.2, 3.4], [4.6, 5.2]], [[3.6, 0.5], [4.6, 2.4], [5.6, 3.4]]]).map((pts) => S(pts, 0.34, '#C2185B', { dot: true })),
  ]);
  const YARN_A = yarn(false), YARN_B = yarn(true);
  const MOUSE = model(10, 5, [
    S([[2.6, 3.8], [1.2, 2.8], [0.3, 3.8]], 0.34, '#8D94A3', { dot: true }),
    E(6.6, 1.3, 1.05, 1.05, '#B9BFCB', { out: true }), E(6.6, 1.35, 0.55, 0.55, '#F59AC4', { flat: true, dot: true }),
    E(5.2, 2.8, 2.9, 1.75, '#A9AFBC', { out: true }),
    E(7.7, 3.1, 1.7, 1.2, '#A9AFBC', { out: true }),
    E(7.8, 2.6, 0.36, 0.36, INK, { flat: true, dot: true }), E(9.3, 3.4, 0.45, 0.45, '#F59AC4', { flat: true, dot: true }),
    E(3.6, 4.4, 0.7, 0.4, '#8D94A3', { flat: true }), E(6.6, 4.4, 0.7, 0.4, '#8D94A3', { flat: true }),
  ]);

  // ---------- наряды ----------
  // части — от черепа кадра (h: cx, cy, rx, ry); id общие с магазином (vasyan.outfit.<id>); none — у всех
  const OUTFITS = [
    { id: 'none', name: 'Без наряда' },
    { id: 'hat', name: 'Шляпа', draw: ({ cx, cy, ry }) => { const y = cy - ry * 0.78; return [
      E(cx, y, 2.9, 0.62, '#7A5233', { out: true }),
      P([[cx - 1.6, y], [cx - 1.45, y - 1.5], [cx - 1.1, y - 1.95], [cx, y - 1.75], [cx + 1.1, y - 1.95], [cx + 1.45, y - 1.5], [cx + 1.6, y]], '#8A5E3A', { out: true }),
      P([[cx - 1.58, y - 0.15], [cx - 1.52, y - 0.8], [cx + 1.52, y - 0.8], [cx + 1.58, y - 0.15]], '#D63A4A', {})]; } },
    { id: 'crown', name: 'Корона', draw: ({ cx, cy, ry }) => { const y = cy - ry * 0.76; return [
      P([[cx - 2.2, y], [cx - 2.45, y - 2.1], [cx - 1.15, y - 1.05], [cx, y - 2.5], [cx + 1.15, y - 1.05], [cx + 2.45, y - 2.1], [cx + 2.2, y]], '#F7C531', { out: true }),
      P([[cx - 2.2, y], [cx - 2.25, y - 0.55], [cx + 2.25, y - 0.55], [cx + 2.2, y]], '#C8901A', {}),
      E(cx, y - 0.95, 0.45, 0.5, '#E8483B', { dot: true }), E(cx - 2.45, y - 2.15, 0.34, 0.34, '#FFE58A', {}), E(cx + 2.45, y - 2.15, 0.34, 0.34, '#FFE58A', {}), E(cx, y - 2.55, 0.34, 0.34, '#FFE58A', {})]; } },
    { id: 'glasses', name: 'Очки', draw: ({ cx, cy, rx, ry }) => { const y = cy + ry * 0.02, d = rx * 0.4, r = rx * 0.29;
      const ring = (x) => S(Array.from({ length: 13 }, (_, i) => [x + Math.cos((i * Math.PI) / 6) * r, y + Math.sin((i * Math.PI) / 6) * r * 0.92]), 0.3, '#15161B', { line: true });
      return [E(cx - d, y, r, r * 0.92, '#BFE6FF', { a: 0.28, flat: true, fine: true }), E(cx + d, y, r, r * 0.92, '#BFE6FF', { a: 0.28, flat: true, fine: true }), ring(cx - d), ring(cx + d),
        S([[cx - d + r, y - 0.2], [cx, y - 0.45], [cx + d - r, y - 0.2]], 0.28, '#15161B', { dot: true }), S([[cx - d - r, y], [cx - rx * 0.98, y - 0.4]], 0.28, '#15161B', { dot: true }), E(cx - d - r, y, 0.3, 0.3, '#15161B', { flat: true, dot: true }), E(cx + d + r, y, 0.3, 0.3, '#15161B', { flat: true, dot: true })]; } },
    { id: 'scarf', name: 'Шарф', draw: ({ cx, cy, rx, ry }) => { const y = cy + ry * 0.82; return [
      L([[cx - rx * 0.62, y + 0.1], [cx - rx * 0.9, y + 1.3], [cx - rx * 0.86, y + 2.5]], 0.62, '#E5484D', { out: true }),
      E(cx - rx * 0.88, y + 2.1, 0.62, 0.3, '#F8F8F8', { flat: true }),
      L([[cx - rx * 0.8, y - 0.35], [cx - rx * 0.4, y + 0.3], [cx + rx * 0.15, y + 0.45], [cx + rx * 0.8, y - 0.35]], 0.66, '#E5484D', { out: true }),
      ...[-0.45, 0.1, 0.58].map((d) => E(cx + rx * d, y + 0.34 - Math.abs(d) * 0.35, 0.3, 0.58, '#F8F8F8', { flat: true, dot: true }))]; } },
    { id: 'headphones', name: 'Наушники', draw: ({ cx, cy, rx, ry }) => [
      L([[cx - rx * 1.05, cy], [cx - rx * 0.85, cy - ry * 0.9], [cx, cy - ry * 1.18], [cx + rx * 0.85, cy - ry * 0.9], [cx + rx * 1.05, cy]], 0.42, '#4C5266', { out: true }),
      ...[-1, 1].map((s) => [E(cx + s * rx * 1.04, cy + ry * 0.08, 0.95, 1.4, '#5B74FF', { out: true }), E(cx + s * rx * 1.14, cy + ry * 0.08, 0.45, 0.85, '#3E50C8', { flat: true, dot: true })]).flat()] },
    { id: 'bow', name: 'Бантик', draw: ({ cx, cy, rx, ry }) => { const x = cx + rx * 0.42, y = cy - ry * 0.86; return [
      P([[x, y], [x - 1.9, y - 1.15], [x - 2.2, y], [x - 1.9, y + 1.05]], '#FF6FB5', { out: true }),
      P([[x, y], [x + 1.9, y - 1.15], [x + 2.2, y], [x + 1.9, y + 1.05]], '#FF6FB5', { out: true }),
      E(x, y, 0.68, 0.72, '#D2438C', { out: true, dot: true })]; } },
    { id: 'party', name: 'Колпак', draw: ({ cx, cy, ry }) => { const y = cy - ry * 0.74; return [
      P([[cx - 1.85, y], [cx - 0.12, y - 3.6], [cx + 0.12, y - 3.6], [cx + 1.85, y], [cx + 1, y + 0.3], [cx, y + 0.4], [cx - 1, y + 0.3]], '#8B6CFF', { out: true }),
      S([[cx - 1.25, y - 0.7], [cx + 0.9, y - 1.7]], 0.42, '#FFD54A', { dot: true }), S([[cx - 0.7, y - 2], [cx + 0.5, y - 2.55]], 0.42, '#FFD54A', { dot: true }),
      E(cx, y - 3.75, 0.68, 0.68, '#FFFFFF', { out: true, dot: true })]; } },
    { id: 'bell', name: 'Колокольчик', draw: ({ cx, cy, rx, ry }) => { const y = cy + ry * 0.82; return [
      L([[cx - rx * 0.68, y - 0.15], [cx - rx * 0.3, y + 0.32], [cx + rx * 0.3, y + 0.32], [cx + rx * 0.68, y - 0.15]], 0.34, '#D9363E', { out: true }),
      E(cx, y + 1.35, 0.95, 0.95, '#F7C531', { out: true }), E(cx, y + 1.75, 0.55, 0.18, '#8A6410', { flat: true, dot: true })]; } },
  ];
  const outfitOf = (id) => OUTFITS.find((o) => o.id === id) || OUTFITS[0];
  // фигуры наряда на кадре; мордой влево — зеркально (бант на другом ухе, конец шарфа сзади)
  function wear(h, o) {
    const parts = o.draw(h);
    if (h.face !== 'l') return parts;
    const mx = (x) => 2 * h.cx - x, pts = (a) => a.map(([x, y]) => [mx(x), y]);
    return parts.map((p) => (p.t === 'e' ? { ...p, x: mx(p.x) } : p.t === 'l' ? { ...p, line: pts(p.line) } : { ...p, pts: pts(p.pts) }));
  }

  // ---------- еда ----------
  // id общие с магазином (vasyan.food.<id>): сухой корм — у всех, остальное открывается по одной за уровень или покупается.
  // Картинка лежит в миске и снится Васяну, когда он голоден; цвета у еды свои, окрас их не меняет.
  // w×h — место в клетках; draw — фигуры внутри него
  // зерно → одни и те же «случайные» числа: горка корма выглядит одинаково, пока её не тронули (насыпали — новое зерно)
  const rnd = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  // кусочек сухого корма — один из пяти оттенков, от тёмного до светлого
  const KIB = ['#8A5228', '#A8693A', '#C27D45', '#D39A5E', '#E8BC86'];
  const kib = (r) => { const v = r(); return KIB[v < 0.18 ? 0 : v < 0.44 ? 1 : v < 0.66 ? 2 : v < 0.86 ? 3 : 4]; };
  const bit = (x, y, c, o) => E(x, y, 0.82, 0.7, c, { out: true, edge: true, ...o });
  const FOODS = [
    { id: 'kibble', name: 'Сухой корм', w: 8, h: 5, draw: () => [[4, 0.9, 3], [2.6, 2, 1], [5.3, 2.1, 2], [2, 3.5, 2], [4, 3.3, 4], [6.1, 3.6, 0], [3, 4.3, 1], [5, 4.3, 3]].map(([x, y, i]) => bit(x, y, KIB[i])) },
    { id: 'fish', name: 'Рыбка', w: 8, h: 6, draw: () => [
      P([[5.6, 2.8], [7.8, 1.1], [7.4, 2.8], [7.8, 4.7]], '#5FA8DC', { out: true }), P([[2.2, 1.6], [3.6, 0.3], [4.6, 1.8]], '#5FA8DC', { out: true }),
      E(3.4, 3, 3.2, 2, '#8CC8F0', { out: true }), E(3.2, 3.8, 2.4, 0.9, '#FFFFFF', { a: 0.5, flat: true }),
      E(1.8, 2.5, 0.55, 0.55, INK, { flat: true, dot: true }), S([[3.1, 1.9], [3.7, 3], [3.1, 4.1]], 0.2, '#4A8CC0')] },
    { id: 'milk', name: 'Молоко', w: 6, h: 7, draw: () => [
      P([[1.6, 0.4], [4.4, 0.4], [4.3, 1.8], [5.6, 3], [5.6, 6.3], [5, 6.8], [1, 6.8], [0.4, 6.3], [0.4, 3], [1.7, 1.8]], '#F7F9FC', { out: true }),
      E(3, 0.55, 1.5, 0.45, '#4F8BE8', { out: true }), P([[0.45, 3.5], [5.55, 3.5], [5.55, 5.7], [0.45, 5.7]], '#4F8BE8', { a: 0.95 }),
      E(3, 4.6, 1.1, 0.7, '#FFFFFF', { flat: true, dot: true })] },
    { id: 'sausage', name: 'Сосиска', w: 10, h: 4, draw: () => [
      L([[1.8, 2.3], [5, 1.7], [8.2, 2.3]], 1.55, '#D9765C', { out: true }), S([[2.2, 1.6], [5, 1.05], [7.8, 1.6]], 0.45, '#F7C3AE', { dot: true }),
      E(0.6, 2.6, 0.45, 0.45, '#8E3B2A', { dot: true }), E(9.4, 2.6, 0.45, 0.45, '#8E3B2A', { dot: true })] },
    { id: 'cheese', name: 'Сыр', w: 7, h: 5, draw: () => [
      P([[0.3, 3], [6.7, 0.3], [6.7, 4.7], [0.3, 4.7]], '#F6C343', { out: true }), P([[0.3, 3], [6.7, 0.3], [6.7, 1.5]], '#FFE083', { flat: true }),
      E(2.4, 3.8, 0.65, 0.55, '#D89A1E', { flat: true, dot: true }), E(5, 2.7, 0.8, 0.75, '#D89A1E', { flat: true, dot: true }), E(4.3, 4.2, 0.4, 0.4, '#D89A1E', { flat: true })] },
    { id: 'chicken', name: 'Курочка', w: 8, h: 7, draw: () => [
      L([[4.6, 3.8], [6.3, 5.6]], 0.55, '#F4EFE4', { out: true }), E(6.9, 5.6, 0.65, 0.65, '#F4EFE4', { out: true }), E(6, 6.3, 0.65, 0.65, '#F4EFE4', { out: true }),
      E(3.2, 2.7, 3, 2.5, '#D08A4A', { out: true }), E(2.3, 1.8, 1.4, 1, '#F2B673', { a: 0.75, flat: true }), E(3.8, 4, 1.7, 0.9, '#9A5A2B', { a: 0.6, flat: true })] },
    { id: 'pelmeni', name: 'Пельмени', w: 9, h: 4, draw: () => [[2.2, 2.4], [6.8, 2.4]].map(([x, y]) => [
      E(x, y, 2.05, 1.4, '#F7EBD3', { out: true, edge: true }), S([[x - 1.4, y - 0.1], [x, y - 0.95], [x + 1.4, y - 0.1]], 0.32, '#D6BC8E', { dot: true })]).flat().concat(E(4.5, 0.75, 0.7, 0.5, '#5BB04F', { out: true, dot: true })) },
    { id: 'noodles', name: 'Доширак', w: 8, h: 7, draw: () => [
      S([[5.4, 3], [7.4, 0.3]], 0.45, '#B8BFCB', { dot: true }), S([[1.4, 2.8], [2.2, 1], [3, 2.6], [3.9, 0.9], [4.6, 2.6], [5.4, 1.3], [6.4, 2.8]], 0.55, '#F2D06B', { dot: true }),
      E(4, 2.8, 3.7, 0.9, '#F2D06B', { out: true }), P([[0.3, 2.8], [1.8, 6.4], [2.6, 6.8], [5.4, 6.8], [6.2, 6.4], [7.7, 2.8], [6, 3.6], [4, 3.8], [2, 3.6]], '#E04A3A', { out: true }),
      E(4, 5.1, 2, 0.8, '#FFFFFF', { flat: true, dot: true })] },
    { id: 'shrimp', name: 'Креветки', w: 8, h: 6, draw: () => [
      L([[6.2, 1.9], [4.2, 0.9], [1.9, 1.5], [1.4, 3.3], [2.5, 4.7], [4.4, 5]], 0.9, '#F28E5C', { out: true }),
      S([[5.6, 1.3], [3.6, 1], [2.1, 2]], 0.35, '#FBC4A8', { dot: true }), P([[4.3, 4.8], [7.4, 3.9], [6.6, 5], [7.4, 5.9]], '#E0663A', { out: true }),
      E(6.3, 2.2, 0.45, 0.45, INK, { flat: true, dot: true })] },
    { id: 'pizza', name: 'Пицца', w: 7, h: 5, draw: () => [
      P([[0.4, 0.9], [6.6, 0.9], [3.5, 4.9]], '#F6C343', { out: true }), L([[0.7, 0.8], [3.5, 0.45], [6.3, 0.8]], 0.55, '#C98A4B', { out: true }),
      E(2.3, 1.9, 0.6, 0.55, '#D9443B', { flat: true, dot: true }), E(4.6, 1.8, 0.6, 0.55, '#D9443B', { flat: true, dot: true }), E(3.5, 3.2, 0.55, 0.5, '#D9443B', { flat: true, dot: true })] },
    { id: 'watermelon', name: 'Арбуз', w: 10, h: 5, draw: () => [
      P([[0.3, 0.6], [9.7, 0.6], [8.8, 2.8], [7, 4.3], [5, 4.8], [3, 4.3], [1.2, 2.8]], '#3FA34D', { out: true }),
      P([[0.8, 0.6], [9.2, 0.6], [8.2, 2.5], [6.7, 3.6], [5, 4], [3.3, 3.6], [1.8, 2.5]], '#E9F5D8', { flat: true }),
      P([[1.4, 0.6], [8.6, 0.6], [7.7, 2.1], [6.4, 3], [5, 3.3], [3.6, 3], [2.3, 2.1]], '#E8484F', {}),
      ...[[2.8, 1.4], [4.9, 2.2], [7.1, 1.4]].map(([x, y]) => E(x, y, 0.3, 0.45, INK, { flat: true, dot: true }))] },
    { id: 'sushi', name: 'Суши', w: 8, h: 4, draw: () => [
      P([[0.8, 1.8], [7.2, 1.8], [7.4, 3.3], [6.8, 3.85], [1.2, 3.85], [0.6, 3.3]], '#F4F4F0', { out: true }),
      P([[3.2, 1.6], [4.9, 1.6], [4.9, 3.85], [3.2, 3.85]], '#1E2A22', {}),
      L([[1.3, 1.6], [4, 1], [6.7, 1.6]], 0.8, '#F28E5C', { out: true }), S([[2, 1], [2.9, 1.7]], 0.25, '#FBC4A8'), S([[4.9, 0.7], [5.8, 1.5]], 0.25, '#FBC4A8')] },
    { id: 'shawarma', name: 'Шаурма', w: 7, h: 6, draw: () => [
      E(2, 1.1, 1.2, 0.9, '#5BB04F', { out: true }), E(3.6, 0.8, 1.1, 0.8, '#D9443B', { out: true }), E(5, 1.2, 1.1, 0.9, '#8A5530', { out: true }),
      P([[0.4, 1.6], [3.5, 2.3], [6.6, 1.6], [6, 5.4], [5.2, 5.85], [1.8, 5.85], [1, 5.4]], '#E9C891', { out: true }),
      P([[0.75, 3.6], [6.3, 3.6], [6, 5.4], [5.2, 5.85], [1.8, 5.85], [1, 5.4]], '#F4F4F0', {}),
      S([[0.9, 3.7], [3.5, 4.4], [6.2, 3.7]], 0.25, '#B9BFCB')] },
    { id: 'cake', name: 'Тортик', w: 8, h: 6, draw: () => [
      P([[0.3, 2], [7.7, 2], [7.7, 5.3], [7, 5.85], [1, 5.85], [0.3, 5.3]], '#F2D9A6', { out: true }),
      P([[0.3, 3.4], [7.7, 3.4], [7.7, 4.2], [0.3, 4.2]], '#F59AC4', {}),
      E(4, 2.1, 3.7, 0.95, '#FFF6F0', { out: true }), E(1.6, 2.6, 0.55, 0.75, '#F59AC4', {}), E(4.4, 3, 0.55, 0.75, '#F59AC4', {}), E(6.6, 2.5, 0.55, 0.7, '#F59AC4', {}),
      E(4, 1.1, 0.95, 0.9, '#D9443B', { out: true, dot: true }), E(3.7, 0.8, 0.28, 0.28, '#FFB0AA', { flat: true, fine: true })] },
  ];
  const foodOf = (id) => FOODS.find((f) => f.id === id) || FOODS[0];
  function shade(hex, k) {
    const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
    if (!m || !k) return hex;
    const n = parseInt(m[1], 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
    const ch = (v) => Math.round(v + (to - v) * a).toString(16).padStart(2, '0');
    return '#' + ch(n >> 16) + ch((n >> 8) & 255) + ch(n & 255) + (m[2] || '');
  }
  // сдвинуть фигуры в (dx, dy); flip — зеркально внутри ширины w, k — светлее или темнее
  function place(parts, dx, dy, w = 0, flip = false, k = 0) {
    const mx = (x) => (flip ? w - x : x) + dx, pts = (a) => a.map(([x, y]) => [mx(x), y + dy]);
    return parts.map((p) => {
      const q = { ...p, c: k ? shade(p.c, k) : p.c };
      if (p.t === 'e') { q.x = mx(p.x); q.y = p.y + dy; }
      else if (p.t === 'l') q.line = pts(p.line);
      else q.pts = pts(p.pts);
      return q;
    });
  }
  // ещё одна штука той же еды — не копия первой: зеркально, светлее или темнее
  const foodCopy = (f, i, flip, dx, dy) => place(f.draw(), dx, dy, f.w, flip, [0, 0.14, -0.14][i % 3]);
  FOODS.forEach((f) => { f.rows = model(f.w, f.h, [f.draw()]); });

  // ---------- миски ----------
  // id общие с магазином (vasyan.bowl.<id>): стальная — у всех, часть продаётся, часть открывают достижения: secret —
  // тайные (какое — знает только сервер), ach — обычные (название — из магазина, CasualShop.achOf).
  // pal — цвета: G — край и тень, L — сама миска, I — блик, H — внутри; deco — узор на боку (x, y — середина бока)
  const BOWL_PAL = { G: '#8E96A6', L: '#C9D0DB', I: '#F7F9FC', H: '#565D6C' };
  const dot = (x, y, r, c) => E(x, y, r, r, c, { flat: true, dot: true });
  const star = (x, y, c) => P([[x, y - 0.8], [x + 0.22, y - 0.22], [x + 0.8, y], [x + 0.22, y + 0.22], [x, y + 0.8], [x - 0.22, y + 0.22], [x - 0.8, y], [x - 0.22, y - 0.22]], c, { flat: true, dot: true });
  const box4 = (x, y, w, h, c) => P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], c, { flat: true });
  const BOWLS = [
    { id: 'steel', name: 'Стальная', pal: {}, deco: () => [] },
    { id: 'red', name: 'Красная', pal: { G: '#A8362F', L: '#E8584D', I: '#FF9C8F', H: '#70201B' } },
    { id: 'dots', name: 'В горошек', pal: { G: '#8E96A6', L: '#FFFFFF', I: '#FFFFFF', H: '#5E6573', D: '#4F8BE8' },
      deco: (y, p) => [[4, -0.6], [6.5, 0.9], [9, -0.6], [11.5, 0.9], [14, -0.6]].map(([x, d]) => dot(x, y + d, 0.6, p.D)) },
    { id: 'wood', name: 'Деревянная', pal: { G: '#6E4A2A', L: '#B07A45', I: '#D9A46A', H: '#4A3018', D: '#8A5A30' },
      deco: (y, p) => [[[2.5, -0.6], [6, -0.2], [10, -0.9], [15.5, -0.4]], [[3.5, 0.8], [8, 1.3], [12, 0.6], [14.5, 0.9]]].map((pts) => S(pts.map(([x, d]) => [x, y + d]), 0.32, p.D, { dot: true })) },
    { id: 'sea', name: 'С рыбкой', pal: { G: '#3F7FB0', L: '#8CC8F0', I: '#D4EDFC', H: '#2A5A80', D: '#F28E4C', Q: '#1B1B1F' },
      deco: (y, p) => [P([[10.4, y], [12.4, y - 1.1], [12, y], [12.4, y + 1.1]], p.D, { flat: true }), E(8.6, y, 2.2, 1.1, p.D, { dot: true }), dot(7.6, y - 0.25, 0.3, p.Q)] },
    { id: 'gold', name: 'Золотая', pal: { G: '#A8780E', L: '#F2C230', I: '#FFF2A8', H: '#6E4E06', T: '#FFFFFF' },
      deco: (y, p) => [star(12.6, y - 0.5, p.T), star(5.2, y + 0.6, p.T), S([[3, y], [9, y + 0.5], [15, y]], 0.3, p.I)] },
    { id: 'moon', name: 'Лунная', secret: true, pal: { G: '#1F2A52', L: '#33427A', I: '#5466A8', H: '#141B38', Y: '#F2C94C', T: '#FFFFFF' },
      deco: (y, p) => [E(7.2, y, 1.4, 1.4, p.Y, { dot: true }), E(7.9, y - 0.45, 1.15, 1.15, p.L, { flat: true }), star(11.4, y - 0.4, p.T), dot(13.6, y + 0.5, 0.3, p.T), dot(4.4, y + 0.4, 0.3, p.T)] },
    { id: 'ref', name: 'Судейская', secret: true, pal: { G: '#1B1B1F', L: '#F4F4F0', I: '#FFFFFF', H: '#111114', D: '#1B1B1F' },
      deco: (y, p) => [3.6, 7.2, 10.8, 14.4].map((x) => box4(x - 0.7, y - 1.6, 1.4, 3.1, p.D)) },
    { id: 'nope', name: 'Несогласная', secret: true, pal: { G: '#8E1E25', L: '#D9363E', I: '#F27A80', H: '#5C1418', X: '#FFFFFF' },
      deco: (y, p) => [S([[7.8, y - 1.1], [10.2, y + 1.1]], 0.65, p.X, { dot: true }), S([[10.2, y - 1.1], [7.8, y + 1.1]], 0.65, p.X, { dot: true })] },
    { id: 'home', name: 'Домашняя', secret: true, pal: { G: '#B0507A', L: '#F59AC4', I: '#FFD4E8', H: '#7A3354', R: '#D9363E' },
      deco: (y, p) => [P(heartPts(9, y + 0.95, 0.68), p.R, { flat: true, dot: true })] },
    { id: 'paw', name: 'С лапкой', ach: true, pal: { G: '#8E96A6', L: '#FFFFFF', I: '#FFFFFF', H: '#5E6573', R: '#F59AC4' },
      deco: (y, p) => [E(9, y + 0.5, 1.1, 0.85, p.R, { dot: true }), dot(7.5, y - 0.45, 0.45, p.R), dot(9, y - 0.95, 0.45, p.R), dot(10.5, y - 0.45, 0.45, p.R)] },
    { id: 'note', name: 'Нотная', ach: true, pal: { G: '#1B1B1F', L: '#3A3E4B', I: '#5E6573', H: '#111114', D: '#F2C94C' },
      deco: (y, p) => [E(7.8, y + 0.9, 0.85, 0.65, p.D, { dot: true }), E(10.8, y + 0.5, 0.85, 0.65, p.D, { dot: true }), S([[8.5, y + 0.9], [8.5, y - 1.1], [11.5, y - 1.5], [11.5, y + 0.5]], 0.36, p.D)] },
    { id: 'chess', name: 'Шахматная', ach: true, pal: { G: '#5E6573', L: '#F4F4F0', I: '#FFFFFF', H: '#3A3E4B', D: '#1B1B1F' },
      deco: (y, p) => [0, 1, 2, 3, 4, 5, 6].map((i) => box4(3.75 + i * 1.5, y - 1.2 + (i % 2) * 1.3, 1.5, 1.3, p.D)) },
  ];
  const bowlOf = (id) => BOWLS.find((b) => b.id === id) || BOWLS[0];
  const palOf = (b) => ({ ...BOWL_PAL, ...b.pal });
  // миска, край — на строке y (до низа — 6 клеток): бок, узор, край и тёмное нутро; lip — передний край поверх еды
  function bowlBody(b, y) {
    const p = palOf(b);
    return [
      P([[0.3, y + 0.55], [0.9, y + 2.4], [2.1, y + 4.2], [3.5, y + 5.4], [5, y + 5.85], [13, y + 5.85], [14.5, y + 5.4], [15.9, y + 4.2], [17.1, y + 2.4], [17.7, y + 0.55]], p.L, { out: true }),
      E(9, y + 5.45, 5.4, 0.5, p.G, { a: 0.7, flat: true }),
      ...(b.deco ? b.deco(y + 3.1, p) : []),
      S([[2, y + 2], [3, y + 3.6], [4.4, y + 4.6]], 0.55, p.I, { a: 0.75, dot: true }),
      E(9, y + 0.55, 8.75, 1, p.G, { out: true }),
      E(9, y + 0.55, 7.7, 0.68, p.H, { flat: true }),
    ];
  }
  const lip = (b, y) => { const p = palOf(b), at = (a) => [9 + Math.cos(a) * 8.2, y + 0.55 + Math.sin(a) * 0.84]; return S(Array.from({ length: 11 }, (_, i) => at((Math.PI * i) / 10)), 0.42, p.I, { a: 0.9 }); };
  // поилка — та же миска (скин миски), вместо еды вода: чем больше налито (0–3), тем шире гладь; полная — с бликом
  const WATER = { W: '#4FA3F7', V: '#D4EDFC' };
  function waterRows(n, b = bowlSkin) {
    return memo('water|' + n + '|' + b.id, () => {
      const rx = [0, 2.4, 4.8, 7.4][n] || 0;
      return model(18, 9, [bowlBody(b, 3), n ? E(9, 3.62, rx, 0.56, WATER.W, {}) : null, n >= 3 ? E(6.4, 3.45, 1.3, 0.2, WATER.V, { flat: true, dot: true }) : null, lip(b, 3)]);
    });
  }
  // мысль «пить хочу» — капля
  const DROP = model(5, 5, [P([[2.5, 0.2], [3.4, 1.5], [4.4, 2.8], [4.4, 3.8], [3.6, 4.7], [2.5, 4.9], [1.4, 4.7], [0.6, 3.8], [0.6, 2.8], [1.6, 1.5]], WATER.W, { out: true }), E(1.7, 3.2, 0.5, 0.75, WATER.V, { flat: true, dot: true })]);
  // горка корма в миске: снизу шире, кверху уже, края и верх неровные, кусочки разных оттенков
  function kibblePile(n, seed, y) {
    const r = rnd(seed), spans = n >= 3 ? [15, 11, 6] : n === 2 ? [13, 8] : [11], out = [];
    spans.forEach((w, i) => {
      const count = Math.round(w / 1.3);
      for (let j = 0; j < count; j++) {
        const edge = !j || j === count - 1 || i === spans.length - 1;
        if (edge && r() < 0.2) continue;
        out.push(bit(9 - w / 2 + (j + 0.5) * (w / count) + (r() - 0.5) * 0.5, y + 0.4 - i * 0.95 - r() * 0.25, kib(r)));
      }
    });
    return out;
  }
  // одни и те же ключи — одна и та же картинка: sprite() помнит svg по ней, и миска не перерисовывается зря
  const rowsMemo = new Map();
  const artOf = (key) => {
    const [t, a, b, c] = key.split('|');
    if (t === 'flip') return { t, id: a };
    if (t === 'water' || t === 'box') return { t, n: +a, id: b };
    if (t === 'boxfront') return { t, id: a };
    if (t === 'spill') return { t, n: +a, food: b };
    return c !== undefined && /^\d$/.test(t) ? { t: 'bowl', n: +t, food: a, id: b } : undefined;
  };
  const memo = (key, make) => {
    let out = rowsMemo.get(key);
    if (!out) { if (rowsMemo.size > 400) rowsMemo.clear(); out = make(); out.art = artOf(key); rowsMemo.set(key, out); }
    return out;
  };
  // seed — зерно этой порции: еда в миске лежит каждый раз немного по-другому
  function bowlRows(n, f, b = bowlSkin, seed = st.seed) {
    return memo(n + '|' + f.id + '|' + b.id + '|' + seed, () => {
      if (!n) return model(18, 9, [bowlBody(b, 3), lip(b, 3)]);
      if (f.id === 'kibble') return model(18, 9, [bowlBody(b, 3), kibblePile(n, seed, 3), lip(b, 3)]);
      const { w, h } = f, mid = Math.floor((18 - w) / 2);
      // широкая еда (сосиска, арбуз) рядом не помещается — кладётся стопкой
      const spots = w > 8 ? Array.from({ length: n }, (_, i) => [mid + (i % 2), i * 2])
        : n === 1 ? [[mid, 0]] : [[1, 0], [17 - w, 0]];
      if (n >= 3 && w <= 8) spots.push([mid, h - 2]);
      const up = Math.max(...spots.map((s) => s[1])) + h - 1;
      // каждая штука своя: зеркально, светлее, темнее — как выпало по зерну
      const flip0 = rnd(seed)() < 0.5;
      return model(18, up + 6, [bowlBody(b, up), spots.map(([sx, lift], i) => foodCopy(f, i, i === 1 ? !flip0 : flip0, sx, up - lift - (h - 1))), lip(b, up)]);
    });
  }
  // миска вверх дном: дно сверху, край — на полу
  const flipRows = (b = bowlSkin) => memo('flip|' + b.id, () => {
    const p = palOf(b);
    return model(18, 6, [
      P([[0.3, 5.1], [0.9, 3.4], [2.1, 1.7], [3.5, 0.6], [5, 0.2], [13, 0.2], [14.5, 0.6], [15.9, 1.7], [17.1, 3.4], [17.7, 5.1]], p.L, { out: true }),
      E(9, 0.6, 4.6, 0.42, p.G, { flat: true }), S([[2.2, 3.8], [3.2, 2.2], [4.8, 1.2]], 0.55, p.I, { a: 0.8, dot: true }),
      b.deco ? b.deco(2.9, p) : null,
      E(9, 5.15, 8.75, 0.72, p.G, { out: true }),
    ]);
  });
  // рассыпанная еда на полу: сухой корм — плоской горкой (шире, чем больше порций, гуще к середине, пара кусочков
  // укатилась), остальное — штуками вразброс: каждая своя и чуть выше или ниже соседней
  function spillRows(n, f, seed = 1) {
    return memo('spill|' + n + '|' + f.id + '|' + seed, () => {
      const r = rnd(seed);
      if (f.id === 'kibble') {
        const w = 8 + 4 * n, out = [];
        for (let i = 1; i < w - 1; i += 1.25) {
          const mid = 1 - Math.abs(i - (w - 1) / 2) / (w / 2);
          if (r() < 0.55 + mid * 0.4) out.push(bit(i + 0.4, 1.3, kib(r), { ry: 0.6, rx: 0.75 }));
          if (r() < mid * 0.6) out.push(bit(i + 0.7, 0.7, kib(r), { ry: 0.6, rx: 0.72 }));
        }
        out.push(bit(r() < 0.5 ? 0.7 : w - 0.7, 1.35, kib(r), { ry: 0.55, rx: 0.65 }));
        return model(w, 2, out);
      }
      const { w, h } = f, flip0 = r() < 0.5, out = [];
      for (let i = 0; i < n; i++) {
        const dy = r() < 0.5 ? 0 : 1;
        out.push(foodCopy(f, i, i % 2 ? !flip0 : flip0, i * (w + 1), 1 - dy));
      }
      return model(n * (w + 1) - 1, h + 1, out);
    });
  }

  // ---------- лоток ----------
  // вид спереди-сверху: задний бортик, наполнитель, передний бортик и стенка. Кучки лежат на наполнителе (видно до
  // трёх; с трёх лоток грязный). Пока котик в лотке, поверх него рисуется только передняя стенка (boxFrontRows)
  const BOX_PAL = { T: '#2E4F8C', U: '#4F7FD0', V: '#86ACEB', X: '#E3CF9E', Y: '#C4AA72' };
  const POO_SPOTS = [4, 10, 15], BOX_FULL = 3;
  const pooAt = (x, y) => [E(x + 2.5, y + 2.35, 2.4, 0.75, '#6B4423', { out: true, edge: true }), E(x + 2.5, y + 1.55, 1.65, 0.68, '#7E5230', { out: true, edge: true }), E(x + 2.45, y + 0.8, 0.95, 0.66, '#94643A', { out: true, edge: true })];
  // скины лотка: id общие с магазином (vasyan.box.<id>), синий — у всех, часть продаётся, часть открывают достижения
  // (ach). pal — цвета (T — бортики, U — стенка, V — блик; наполнитель X и Y — у всех свой), deco — узор на стенке
  const BOXES = [
    { id: 'blue', name: 'Синий', pal: {} },
    { id: 'pink', name: 'Розовый', pal: { T: '#A84473', U: '#F28DB8', V: '#FFC7DF' } },
    { id: 'green', name: 'Зелёный', pal: { T: '#2F7A3E', U: '#55B86A', V: '#9BE0A8' } },
    { id: 'wood', name: 'Деревянный', pal: { T: '#5C3D22', U: '#B07A45', V: '#D9A46A', D: '#8A5A30' },
      deco: (p) => [[[2, 4.7], [8, 4.5], [13, 4.9]], [[9, 5.7], [16, 5.4], [22, 5.8]]].map((pts) => S(pts, 0.32, p.D, { dot: true })) },
    { id: 'tiger', name: 'Тигровый', pal: { T: '#1B1B1F', U: '#F28E4C', V: '#FFC08A', D: '#1B1B1F' },
      deco: (p) => [3.5, 7.5, 11.5, 15.5, 19.5].map((x) => P([[x, 3.9], [x + 1.4, 3.9], [x + 0.2, 6.3]], p.D, { flat: true })) },
    { id: 'gold', name: 'Золотой', pal: { T: '#A8780E', U: '#F2C230', V: '#FFF2A8', W: '#FFFFFF' },
      deco: (p) => [star(8, 5, p.W), star(17.5, 4.8, p.W), star(13, 5.6, p.W)] },
    // за достижения: «В ритме», «Критик», «Исполнительный», «Участник события»
    { id: 'retro', name: 'Ретро', ach: true, pal: { T: '#3A3E4B', U: '#9AA1AE', V: '#D3D8E0', W: '#5E6573', D: '#E8483B', E: '#4F8BE8' },
      deco: (p) => [box4(4, 4.3, 5, 1.6, p.W), dot(17.5, 5.1, 0.6, p.D), dot(20, 5.1, 0.6, p.E)] },
    { id: 'space', name: 'Космос', ach: true, pal: { T: '#141B38', U: '#33427A', V: '#5466A8', W: '#FFFFFF', D: '#F2C94C' },
      deco: (p) => [star(6, 5.1, p.W), dot(10, 4.6, 0.3, p.W), E(14, 5.1, 0.9, 0.9, p.D, { dot: true }), S([[12.3, 5.5], [15.7, 4.6]], 0.25, p.D), dot(18.5, 5.6, 0.3, p.W), star(21, 4.8, p.W)] },
    { id: 'crown', name: 'Королевский', ach: true, pal: { T: '#C9971A', U: '#7A3FB0', V: '#A96BE0', D: '#F2C230', R: '#E8483B' },
      deco: (p) => [P([[9.5, 6.1], [9, 4.1], [10.7, 5], [12, 3.9], [13.3, 5], [15, 4.1], [14.5, 6.1]], p.D, { flat: true }), dot(12, 5.3, 0.5, p.R), dot(5, 5.1, 0.45, p.D), dot(19.5, 5.1, 0.45, p.D)] },
    { id: 'party', name: 'Праздничный', ach: true, pal: { T: '#8E96A6', U: '#FFFFFF', V: '#FFFFFF', A: '#E8483B', B: '#4F8BE8', C: '#F2C230', E: '#43C97A' },
      deco: (p) => [[3.5, 4.4, p.A], [6, 5.6, p.B], [8.5, 4.6, p.C], [11, 5.5, p.E], [13.5, 4.3, p.A], [16, 5.6, p.B], [18.5, 4.5, p.C], [20.8, 5.4, p.E]].map(([x, y, c]) => dot(x, y, 0.55, c)) },
  ];
  const boxSkinOf = (id) => BOXES.find((b) => b.id === id) || BOXES[0];
  function boxWall(b) {
    const p = { ...BOX_PAL, ...b.pal };
    return [
      P([[0.2, 3.3], [23.8, 3.3], [23.6, 4.6], [22.8, 6.3], [21.6, 6.9], [2.4, 6.9], [1.2, 6.3], [0.4, 4.6]], p.U, { out: true }),
      b.deco ? b.deco(p) : null,
      S([[1.4, 4.3], [1.9, 5.6], [2.9, 6.2]], 0.5, p.V, { a: 0.8, dot: true }),
      L([[0.6, 3.4], [23.4, 3.4]], 0.48, p.T, { out: true }),
      S([[1.2, 3.2], [22.8, 3.2]], 0.18, p.V, { a: 0.8 }),
    ];
  }
  // n — сколько кучек: низ кучки — на наполнителе, верх — над задним бортиком
  const boxRows = (n, b = boxSkin) => memo('box|' + Math.min(3, n) + '|' + b.id, () => {
    const p = { ...BOX_PAL, ...b.pal };
    return model(24, 7, [
      P([[1, 1.2], [23, 1.2], [23.8, 3.5], [0.2, 3.5]], p.T, { out: true }),
      P([[2, 1.6], [22, 1.6], [22.8, 3.5], [1.2, 3.5]], p.X, { flat: true }),
      [[3, 2.4], [7.5, 2.9], [9, 2.2], [13.5, 2.7], [18.6, 2.3], [20.5, 2.9], [16, 3]].map(([x, y]) => E(x, y, 0.42, 0.28, p.Y, { flat: true, dot: true })),
      POO_SPOTS.slice(0, Math.min(3, n)).map((x) => pooAt(x, 0)),
      boxWall(b),
    ]);
  });
  const boxFrontRows = (b = boxSkin) => memo('boxfront|' + b.id, () => model(24, 7, [boxWall(b)]));
  const pooRows = () => memo('poo', () => model(5, 3, [pooAt(0, 0)]));
  // вонь над грязным лотком — волнистые линии
  const STINK = model(10, 4, [1, 5, 9].map((x) => S([[x, 3.8], [x - 0.7, 2.8], [x + 0.2, 1.8], [x - 0.6, 0.9], [x, 0.2]], 0.55, '#8BC34A')));

  // ---------- «Новый дизайн»: миски, еда, лотки и игрушки — картинками из /art/v3/items/ ----------
  // модели выше остаются для физики и размеров: картинка ставится в те же клетки, по нижнему краю
  const itemsOn = () => (document.documentElement.dataset || {}).ui === 'v3' && !((window.CasualUtil && window.CasualUtil.art) || {}).old;
  const pic = (path, x, y, w, h, fit = 'xMidYMax meet') => `<image href="/art/v3/items/${path}.webp" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${fit}"/>`;
  // нижняя часть картинки (с доли top) — передняя стенка, поверх еды и котика
  const front = (path, x, y, w, h, top) => `<svg x="${x}" y="${y + h * top}" width="${w}" height="${h * (1 - top)}" viewBox="0 ${top * 100} 100 ${(1 - top) * 100}" preserveAspectRatio="none" overflow="hidden">${pic(path, 0, 0, 100, 100, 'none')}</svg>`;
  const SPOTS = [[[0.5, 0.48]], [[0.36, 0.48], [0.64, 0.48]], [[0.5, 0.28], [0.32, 0.5], [0.68, 0.5]]];
  // горка: сухой корм — одной картинкой (чем больше порций, тем шире), остальное — штуками
  function heap(food, n, x, y, bw, bh) {
    if (!n) return '';
    if (food === 'kibble') {
      const fw = bw * [0.5, 0.64, 0.76][Math.min(3, n) - 1], fh = bh * 0.8;
      return pic('food/kibble', x + (bw - fw) / 2, y + bh * 0.48 - fh, fw, fh);
    }
    const fw = bw * 0.42, fh = fw * 0.68;
    return SPOTS[Math.min(3, n) - 1].map(([sx, sy]) => pic('food/' + food, x + bw * sx - fw / 2, y + bh * sy - fh, fw, fh)).join('');
  }
  function itemSvg(a, w, h, k) {
    if (a.t === 'bowl' || a.t === 'water' || a.t === 'flip') {
      const bw = w * 0.9, bh = bw / 1.52, x = (w - bw) / 2, y = h - bh, bowl = 'bowl/' + a.id;
      if (a.t === 'flip') return `<g transform="matrix(1 0 0 -1 0 ${2 * h - bh * 0.8})">${pic(bowl, x, h - bh * 0.8, bw, bh * 0.8, 'none')}</g>`;
      let body = pic(bowl, x, y, bw, bh, 'none');
      if (a.t === 'water') {
        const ww = bw * [0, 0.44, 0.57, 0.68][Math.min(3, a.n)];
        if (ww) body += pic('bowl/water' + Math.min(3, a.n), x + (bw - ww) / 2, y + bh * 0.26 - bh * 0.15, ww, bh * 0.3, 'none');
      } else if (a.n) body += heap(a.food, a.n, x, y, bw, bh) + front(bowl, x, y, bw, bh, 0.42);
      return body;
    }
    if (a.t === 'box' || a.t === 'boxfront') {
      const bw = w * 0.86, bh = bw / 1.5, x = (w - bw) / 2, y = h - bh, box = 'box/' + a.id;
      if (a.t === 'boxfront') return front(box, x, y, bw, bh, 0.55);
      let body = pic(box, x, y, bw, bh, 'none');
      const poo = a.n ? sprite(pooRows(), k, true, 'classic', 'none').svg : '';
      for (let i = 0; i < Math.min(3, a.n || 0); i++) body += `<g transform="translate(${x + bw * [0.18, 0.62, 0.4][i]} ${y + bh * 0.16})">${poo}</g>`;
      return body;
    }
    if (a.t === 'spill') {
      if (a.food === 'kibble') return pic('food/kibble', 0, 0, w, h);
      const fw = Math.min(w, h * 1.6), step = a.n > 1 ? (w - fw) / (a.n - 1) : 0;
      return Array.from({ length: a.n }, (_, i) => pic('food/' + a.id, a.n > 1 ? i * step : (w - fw) / 2, 0, fw, h)).join('');
    }
    const g = a.t === 'toy' ? 1.15 : 1.3;
    return pic((a.t === 'toy' ? 'toy/' : 'food/') + a.id, (w - w * g) / 2, h - h * g, w * g, h * g);
  }
  function itemSprite(rows, k) {
    const w = rows.W * k, h = rows.H * k, a = rows.art;
    return {
      svg: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" overflow="visible" aria-hidden="true">${itemSvg(a.t === 'spill' ? { ...a, id: a.food } : a, w, h, k)}</svg>`,
      w, h, ox: 0, oy: 0, cw: w, ch: h,
    };
  }
  const marked = (rows, art) => { rows.art = art; return rows; };
  FOODS.forEach((f) => marked(f.rows, { t: 'food', id: f.id }));
  marked(MOUSE, { t: 'toy', id: 'mouse' });
  marked(YARN_A, { t: 'toy', id: 'yarn' });
  marked(YARN_B, { t: 'toy', id: 'yarn' });

  const cache = new WeakMap();
  // ---------- отрисовка ----------
  const colorOf = (p, c) => {
    const v = p.c === 'ink' ? c.ink || INK : p.c === 'M' || p.c === 'O' || p.c === 'K' || p.c === 'E' || p.c === 'N' ? c[p.c] : p.c;
    return p.k ? shade(v, p.k) : v;
  };
  const fits = (p, c) => !p.only || p.only.includes(c.id);
  // фигуры кадра с нарядом и поля под него: вылезающий наряд расширяет кадр — сверху и симметрично по бокам,
  // чтобы при развороте кот не съезжал
  function dress(rows, o, edge) {
    const extra = rows.head && o.draw ? wear(rows.head, o) : [];
    let minX = 0, minY = 0, maxX = rows.W;
    for (const p of extra) {
      const r = p.t === 'l' ? p.r : p.t === 's' ? p.w / 2 : 0;
      const pts = p.t === 'e' ? [[p.x - p.rx, p.y - p.ry], [p.x + p.rx, p.y + p.ry]] : p.t === 'l' ? p.line : p.pts;
      for (const [x, y] of pts) { minX = Math.min(minX, x - r); minY = Math.min(minY, y - r); maxX = Math.max(maxX, x + r); }
    }
    const padY = extra.length ? Math.max(0, Math.ceil(edge - minY - 0.05)) : 0;
    const padX = extra.length ? Math.max(0, Math.ceil(Math.max(edge - minX, maxX - rows.W + edge) - 0.05)) : 0;
    return { parts: rows.parts.concat(extra), padX, padY };
  }
  // свет и тень — общие градиенты на всю страницу: один раз на документ
  const DEFS = '<defs><radialGradient id="vy3s" cx=".36" cy=".28" r=".82" fx=".32" fy=".22">'
    + '<stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".34" stop-color="#fff" stop-opacity=".14"/>'
    + '<stop offset=".58" stop-color="#3a2040" stop-opacity="0"/><stop offset="1" stop-color="#3a2040" stop-opacity=".36"/></radialGradient>'
    + '<radialGradient id="vy3f"><stop offset=".25" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
    + '<filter id="vy3g" x="-60%" y="-60%" width="220%" height="220%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation=".32"/></filter>'
    // от силуэта остаются только кромки: тень снизу справа, свет сверху слева
    + '<filter id="vy3b" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">'
    + '<feOffset in="SourceAlpha" dx="-.65" dy="-.95"/><feComposite in="SourceAlpha" operator="out"/><feGaussianBlur stdDeviation=".42" result="low"/>'
    + '<feFlood flood-color="#3a1438" flood-opacity=".4"/><feComposite in2="low" operator="in"/><feComposite in2="SourceAlpha" operator="in" result="sh"/>'
    + '<feOffset in="SourceAlpha" dx=".45" dy=".75"/><feComposite in="SourceAlpha" operator="out"/><feGaussianBlur stdDeviation=".34" result="top"/>'
    + '<feFlood flood-color="#fff" flood-opacity=".55"/><feComposite in2="top" operator="in"/><feComposite in2="SourceAlpha" operator="in" result="hi"/>'
    + '<feMerge><feMergeNode in="sh"/><feMergeNode in="hi"/></feMerge></filter></defs>';
  let defsOn = false;
  function defs() {
    if (defsOn) return;
    try {
      const s = document.createElement('div');
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      s.innerHTML = `<svg width="0" height="0">${DEFS}</svg>`;
      (document.body || document.documentElement).appendChild(s);
      defsOn = true;
    } catch (e) {}
  }
  const ring = (pts) => 'M' + pts.map(([x, y]) => n2(x) + ' ' + n2(y)).join('L') + 'Z';
  const oval = (p) => `M${n2(p.x - p.rx)} ${n2(p.y)}a${n2(p.rx)} ${n2(p.ry)} 0 1 0 ${n2(p.rx * 2)} 0a${n2(p.rx)} ${n2(p.ry)} 0 1 0 ${n2(-p.rx * 2)} 0Z`;
  const pathOf = (p) => (p.t === 'e' ? oval(p) : p.t === 'l' ? ring(tubePts(p.line, p.r)) : ring(p.pts));
  // штрих: плавная линия через точки (у кольца очков — как есть)
  const strokeOf = (p) => {
    const q = p.line === true ? p.pts : smooth(p.pts);
    return 'M' + q.map(([x, y]) => n2(x) + ' ' + n2(y)).join('L');
  };
  // одна фигура в svg: заливка (и пятна внутри), поверх — объём
  function paint(p, c) {
    if (!fits(p, c)) return '';
    const a = p.a === undefined ? '' : ` opacity="${p.a}"`;
    if (p.t === 's') return `<path fill="none" stroke="${colorOf(p, c)}" stroke-width="${p.w}" stroke-linecap="round" stroke-linejoin="round" d="${strokeOf(p)}"${a}/>`;
    if (p.floor) return `<path fill="url(#vy3f)" d="${oval(p)}"/>`;
    const d = pathOf(p);
    // мягкое пятно (грудка, тень под подбородком) — размыто
    if (p.soft) return `<path fill="${colorOf(p, c)}" filter="url(#vy3g)" d="${d}"${a}/>`;
    // edge — мягкая кромка своего же цвета: лапа читается на груди того же цвета
    let out = `<path fill="${colorOf(p, c)}" d="${d}"${p.edge ? ` stroke="${shade(c.ink || INK, 0.2)}" stroke-opacity=".5" stroke-width=".22"` : ''}${a}/>`;
    if (p.patches) out += p.patches.map((q) => paint(q, c)).join('');
    if (!p.flat) out += `<path fill="url(#vy3s)" d="${d}"${a}/>`;
    return out;
  }
  // подряд идущие фигуры с одним grp — одна форма; остальные — по одной пачке между ними
  function blocks(parts) {
    const out = [];
    for (const p of parts) {
      const last = out[out.length - 1];
      if (last && last.grp === p.grp) last.push(p); else out.push(Object.assign([p], { grp: p.grp }));
    }
    return out;
  }
  // метка id обрезки: у каждой вставки картинки свой номер. С общим id пятна всех копий обрезались бы по первой,
  // а если она в скрытом блоке (display: none) — не обрезались бы вовсе
  const CLIP = 'vyc~';
  let clipN = 0, uses = 0;
  const unique = (svg) => (svg.includes(CLIP) ? svg.split(CLIP).join(`vyc${++uses}-`) : svg);
  // общий контур формы, ровная заливка, пятна внутри силуэта и объём по его краю (свет сверху, тень снизу)
  function paintGroup(b, c, outline, ink) {
    const solid = b.filter((p) => !p.patch && fits(p, c)), spots = b.filter((p) => p.patch && fits(p, c));
    const ds = solid.map(pathOf), id = CLIP + (++clipN);
    let out = '';
    if (outline) out += `<g fill="${ink}" stroke="${ink}" stroke-width=".52" stroke-linejoin="round">${solid.map((p, i) => (p.out ? `<path d="${ds[i]}"/>` : '')).join('')}</g>`;
    out += solid.map((p, i) => `<path fill="${colorOf(p, c)}" d="${ds[i]}"/>`).join('');
    if (spots.length) out += `<clipPath id="${id}">${ds.map((d) => `<path d="${d}"/>`).join('')}</clipPath><g clip-path="url(#${id})">${spots.map((p) => paint({ ...p, flat: true }, c)).join('')}</g>`;
    return out + `<g filter="url(#vy3b)">${ds.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  }
  // кадр → svg. ox и oy — поля под наряд, cw и ch — размер самого кота
  function sprite(rows, k, outline = true, cId, oId) {
    const c = cId ? coatOf(cId) : coat, o = oId ? outfitOf(oId) : outfit;
    const asItem = !!rows.art && itemsOn();
    const key = k + '|' + outline + '|' + c.id + '|' + o.id + (asItem ? '|i' : '');
    let m = cache.get(rows);
    if (!m) { m = new Map(); cache.set(rows, m); }
    let out = m.get(key);
    defs();
    if (out) return out;
    if (asItem) { out = itemSprite(rows, k); m.set(key, out); return out; }
    const { parts, padX, padY } = dress(rows, o, 0.4);
    const W = rows.W + padX * 2, H = rows.H + padY;
    let r = '';
    // контур — под всеми фигурами: виден только по краю силуэта
    if (outline) {
      const ink = (rows.head && c.ink) || INK;
      r += `<g fill="${ink}" stroke="${ink}" stroke-width=".66" stroke-linejoin="round">${parts.filter((p) => p.out && fits(p, c)).map((p) => `<path d="${pathOf(p)}"/>`).join('')}</g>`;
      // тень на полу — под контуром
      const fl = parts.filter((p) => p.floor).map((p) => paint(p, c)).join('');
      r = fl + r;
    }
    r += blocks(parts).map((b) => (b.grp ? paintGroup(b, c, outline, (rows.head && c.ink) || INK)
      : b.filter((p) => !p.floor || !outline).map((p) => paint(p, c)).join(''))).join('');
    const raw = `<svg viewBox="${-padX} ${-padY} ${W} ${H}" width="${W * k}" height="${H * k}" overflow="visible" aria-hidden="true" focusable="false">${r}</svg>`;
    out = { get svg() { return unique(raw); },
      w: W * k, h: H * k, ox: padX * k, oy: padY * k, cw: rows.W * k, ch: rows.H * k };
    m.set(key, out);
    return out;
  }
  // накрывает ли фигура точку; если да — насколько она повёрнута к свету (−1…1)
  function hit(p, x, y) {
    let nx, ny;
    if (p.t === 'e') {
      nx = (x - p.x) / p.rx; ny = (y - p.y) / p.ry;
      if (nx * nx + ny * ny > 1) return null;
    } else if (p.t === 'l') {
      let best = 1e9;
      for (let i = 0; i < p.line.length - 1; i++) {
        const [ax, ay] = p.line[i], [bx, by] = p.line[i + 1], dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const qx = x - ax - dx * t, qy = y - ay - dy * t, d = qx * qx + qy * qy;
        if (d < best) { best = d; nx = qx / p.r; ny = qy / p.r; }
      }
      if (best > p.r * p.r) return null;
    } else {
      let inside = false, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0, j = p.pts.length - 1; i < p.pts.length; j = i++) {
        const [ax, ay] = p.pts[i], [bx, by] = p.pts[j];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
        x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); y0 = Math.min(y0, ay); y1 = Math.max(y1, ay);
      }
      if (!inside) return null;
      nx = ((x - x0) / (x1 - x0 || 1)) * 2 - 1; ny = ((y - y0) / (y1 - y0 || 1)) * 2 - 1;
    }
    return -0.55 * nx - 0.75 * ny;
  }
  // полупрозрачный цвет поверх уже нарисованного
  function mixOver(top, under, a) {
    if (!under || a === undefined || a >= 1) return top;
    const u = parseInt(under.slice(1, 7), 16), t = parseInt(top.slice(1, 7), 16);
    const ch = (s) => Math.round(((u >> s) & 255) * (1 - a) + ((t >> s) & 255) * a).toString(16).padStart(2, '0');
    return '#' + ch(16) + ch(8) + ch(0) + under.slice(7);
  }
  // кадр → пиксельная сетка цветов (null — пусто) с тонами света и тени и контуром: её берут игры на холсте
  // (CasualVasyan.pixels). Мелочь, которая не держится в клетку (блики, усы), пропускается; глаза и нос — по клетке
  function cells(rows, outline, c, o) {
    const { parts, padX, padY } = dress(rows, o, outline ? 1 : 0);
    const W = rows.W + padX * 2, H = rows.H + padY;
    const g = Array.from({ length: H }, () => Array(W).fill(null));
    const put = (x, y, v) => { if (g[y] && x >= 0 && x < W) g[y][x] = v; };
    const draw = (p, clip) => {
      if (!fits(p, c) || p.floor || p.fine) return;
      const col = colorOf(p, c);
      // мелочь (глаз, нос, пуговица) — клеткой в своём центре
      if (p.dot) {
        const pts = p.t === 'e' ? [[p.x, p.y]] : p.t === 's' ? smooth(p.pts) : p.t === 'l' ? p.line : [[p.pts.reduce((s, q) => s + q[0], 0) / p.pts.length, p.pts.reduce((s, q) => s + q[1], 0) / p.pts.length]];
        const v = p.dot === 'iris' ? c.E : p.dot === 'E' ? shade(c.M, -0.6) : col;
        if (p.t === 'e' && p.dot !== 'iris' && (p.rx >= 0.9 || p.ry >= 0.9)) { /* крупное — как обычная фигура */ } else {
          for (const [x, y] of pts) put(Math.floor(x + padX), Math.floor(y + padY), v);
          return;
        }
      }
      if (p.t === 's') return;
      const cover = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const px = x - padX + 0.5, py = y - padY + 0.5;
        if (clip && hit(clip, px, py) === null) continue;
        const lit = hit(p, px, py);
        if (lit === null) continue;
        const tone = p.flat ? 0 : lit > 0.45 ? 0.2 : lit < -0.72 ? -0.2 : lit < -0.45 ? -0.09 : 0;
        const under = clip || p.a !== undefined ? g[y][x] : null;
        if (p.a !== undefined && !under) continue;
        g[y][x] = mixOver(shade(col, tone), under, p.a);
        cover.push(x);
      }
      if (p.patches && cover.length) p.patches.forEach((q) => draw(q, p));
    };
    const drawGroup = (b) => {
      const solid = b.filter((p) => !p.patch && fits(p, c)), spots = b.filter((p) => p.patch && fits(p, c));
      const top = (x, y) => { for (let i = solid.length - 1; i >= 0; i--) if (hit(solid[i], x, y) !== null) return solid[i]; return null; };
      const mine = new Set();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const px = x - padX + 0.5, py = y - padY + 0.5, s = top(px, py);
        if (!s) continue;
        mine.add(y * W + x);
        let col = colorOf(s, c);
        const tone = !top(px + 0.7, py + 0.9) ? -0.2 : !top(px - 0.6, py - 0.8) ? 0.2 : 0;
        for (const q of spots) if (hit(q, px, py) !== null) col = mixOver(colorOf(q, c), col, q.a);
        g[y][x] = shade(col, tone);
      }
      // голова и поднятая лапа отделяются от тела того же цвета тенью вокруг
      if (b.grp === 'head' || b.grp === 'arm') for (const i of mine) for (const d of [-1, 1, -W, W]) {
        const n = i + d;
        if (mine.has(n) || (d * d === 1 && Math.floor(n / W) !== Math.floor(i / W))) continue;
        const row = g[Math.floor(n / W)], x = n % W;
        if (row && row[x]) row[x] = shade(row[x], -0.3);
      }
    };
    blocks(parts).forEach((b) => (b.grp ? drawGroup(b) : b.forEach((p) => draw(p, null))));
    if (outline) {
      const ink = (rows.head && c.ink) || INK, add = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
        if (!g[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const v = g[y + dy] && g[y + dy][x + dx]; return v && v !== INK && v !== ink; })) add.push([x, y]);
      add.forEach(([x, y]) => { g[y][x] = ink; });
    }
    return { g, W, H, W0: rows.W, H0: rows.H, padX, padY };
  }
  const FACE_LOOK = [{ eyes: 'angry', flat: true }, { eyes: 'left' }, { eyes: 'open' }, { eyes: 'blink' }, { eyes: 'blink', cheeks: true }];
  const faceMemo = [];
  const face = (lv) => sprite(faceMemo[lv] || (faceMemo[lv] = model(11, 9, [head(5.5, 5, 4.5, 3.5, FACE_LOOK[lv])], { head: anchor(5.5, 5, 4.5, 3.5) })), 3, true, coat.id, 'none').svg;
  // цвета крошек, когда еда вылетает из миски или кучки
  const crumbColors = (f) => [...new Set(f.draw().map((p) => p.c))];
  return { COATS, coatOf, OUTFITS, outfitOf, WALK_A, WALK_B, JUMP, sitRows, SIT, BLINK, YAWN, SNEEZE, WASH_A, WASH_B, PURR, PURR_B, SCARED, LICK_A, LICK_B, WIPE_A, WIPE_B, KNEAD_A, KNEAD_B, earFlick, WASH_SEQ, HISS, POTTY, SLEEP, SLEEP_B, HANG, HANG_B, LOAF, LOAF_BLINK, STALK_A, STALK_B, WIGGLE, PLAY_A, PLAY_B, STRETCH, SCRATCH, EDGE, EDGE_B, EDGE_BLINK, EAT_A, EAT_B, HEART, VEIN, YARN_A, YARN_B, MOUSE, FOODS, foodOf, BOWLS, bowlOf, WATER, waterRows, DROP, bowlRows, flipRows, spillRows, BOX_PAL, BOX_FULL, BOXES, boxSkinOf, boxRows, boxFrontRows, pooRows, STINK, sprite, cells, face, crumbColors };
  }

  // прежняя: пиксельные сетки, как до новой графики. Не развиваем — только чтобы её можно было вернуть
  function classicArt() {
  // ---------- окрасы и наряды ----------
  const INK = '#1B1B1F';
  // окрас: M — шерсть, O и K — пятна и хвост, E — глаза, N — нос, ink — контур (если не обычный).
  // id общие с магазином (vasyan.skin.<id>); classic — бесплатно у всех
  const COATS = [
    { id: 'classic', name: 'Классика', M: '#F4F4F0', O: '#F28E4C', K: '#353A47', E: INK, N: '#F59AC4' },
    { id: 'ginger', name: 'Рыжий', M: '#F7B26A', O: '#E5822F', K: '#B85E1F', E: INK, N: '#F08AA8' },
    { id: 'black', name: 'Чёрный', M: '#3A3E4B', O: '#2C2F39', K: '#22242C', E: '#F2C94C', N: '#9A5B72' },
    { id: 'tabby', name: 'Серый полосатый', M: '#BFC5CF', O: '#8E97A6', K: '#5D6677', E: INK, N: '#E99AB0' },
    // коричневый табби: тёплая коричневая шерсть, тёмные полосы и хвост, зелёные глаза
    { id: 'btabby', name: 'Коричневый табби', M: '#C08A5B', O: '#8A5A34', K: '#5C3A20', E: '#7FB24A', N: '#D98E86' },
    { id: 'siamese', name: 'Сиамский', M: '#F3E8D6', O: '#7A5644', K: '#4D3327', E: '#3E8FD6', N: '#C9857F' },
    // трёхцветный: пятна на голове чёрные, хвост рыжий — не путается с «Классикой»
    { id: 'calico', name: 'Трёхцветный', M: '#FFFDF8', O: '#26282F', K: '#E8772A', E: INK, N: '#F59AC4' },
    { id: 'white', name: 'Белый', M: '#FFFFFF', O: '#EEF1F6', K: '#D3D9E4', E: '#3E8FD6', N: '#F7A7C0' },
    // призрак: полупрозрачная шерсть и мягкий голубой контур
    { id: 'ghost', name: 'Призрак', M: '#EEF4FFCC', O: '#D2E0FFCC', K: '#B2C6F5CC', E: '#5B74FF', N: '#C9B8FF', ink: '#8EA6E0' },
    { id: 'choco', name: 'Шоколадный', M: '#8F6342', O: '#6E472C', K: '#4F311D', E: '#F2C94C', N: '#D9928A' },
    { id: 'smoke', name: 'Дымчатый', M: '#9FAABD', O: '#7F8BA1', K: '#5F6A80', E: '#E8C547', N: '#D798AE' },
    { id: 'peach', name: 'Персиковый', M: '#FBE3C1', O: '#F0BF83', K: '#D29554', E: INK, N: '#F2A0A8' },
    { id: 'neon', name: 'Неоновый', M: '#3B3F5C', O: '#FF5FB0', K: '#36E2D4', E: '#FFFFFF', N: '#FF5FB0' },
  ];
  // общие цвета: сердечко, рыбка, миска и корм; строчные буквы — наряды и игрушки (окрас их не меняет)
  const PAL = { R: '#E8483B', W: '#FFFFFF', S: '#8CC8F0', L: '#D3D8E0', G: '#9AA1AE', H: '#5E6573', I: '#F7F9FC', F: '#A8693A', J: '#D39A5E',
    a: '#F2C230', b: '#C8901A', c: '#4FA3F7', d: '#4C5266', e: '#5B74FF', f: '#3E50C8', g: '#15161B', h: '#6B4A2E', i: '#946A44',
    j: '#D63A4A', k: '#D9363E', n: '#F06292', o: '#B0185A', p: '#8B6CFF', q: '#FFD54A', r: '#E8483B', s: '#E5484D', t: '#F8F8F8',
    u: '#A3A9B6', v: '#FF6FB5', w: '#FFFFFF', x: '#D2438C', z: '#6C7383' };
  // наряд: части относительно головы кадра (L — столбец левого уха, top — строка ушей, neck — шея).
  // id общие с магазином (vasyan.outfit.<id>); none — у всех
  const OUTFITS = [
    { id: 'none', name: 'Без наряда', parts: [] },
    { id: 'hat', name: 'Шляпа', parts: [{ g: ['.hhh.', '.hih.', '.jjj.', 'hhhhh'], at: (h) => [h.L, h.top - 2] }] },
    { id: 'crown', name: 'Корона', parts: [{ g: ['a.a.a', 'aaaaa', 'arcra'], at: (h) => [h.L, h.top - 1] }] },
    { id: 'glasses', name: 'Очки', parts: [{ g: ['gwggggg', '.gg.gg.'], at: (h) => [h.L - 1, h.top + 3] }] },
    { id: 'scarf', name: 'Шарф', parts: [{ g: ['stststs', 'ts.....', 'st.....'], at: (h) => [h.L - 1, h.neck] }] },
    { id: 'headphones', name: 'Наушники', parts: [{ g: ['..ddddd..', '.d.....d.', '.d.....d.', 'ee.....ee', 'ef.....fe', 'ee.....ee'], at: (h) => [h.L - 2, h.top - 1] }] },
    { id: 'bow', name: 'Бантик', parts: [{ g: ['v...v', 'vvxvv', 'v...v'], at: (h) => [h.L + 2, h.top - 1] }] },
    { id: 'party', name: 'Колпак', parts: [{ g: ['..w..', '..p..', '.pqp.', '.qpq.', '.pqp.'], at: (h) => [h.L, h.top - 4] }] },
    { id: 'bell', name: 'Колокольчик', parts: [{ g: ['kkkkk', '..a..', '..b..'], at: (h) => [h.L, h.neck] }] },
  ];
  const coatOf = (id) => COATS.find((c) => c.id === id) || COATS[0];
  const outfitOf = (id) => OUTFITS.find((o) => o.id === id) || OUTFITS[0];

  // ---------- спрайты ----------
  // голова кадра — для наряда; face: 'l' — кадр нарисован мордой влево; drop — строк ниже линии лап (свесил лапы)
  const F = (rows, head, extra) => Object.assign(rows, { head }, extra);
  const HEAD_WALK = { L: 13, top: 1, neck: 7 }, HEAD_SIT = { L: 12, top: 1, neck: 7 };
  const WALK_A = F(['...................', '..K..........O...K.', '..K.........OOO.KKK', '..K.........OOMMKKK', '..K.........OEMMMEK', '..KK........MEMNMEM', '...K........MMMMMMM', '...KKKMMMMMOOMMMMM.', '....MMMMMOOOMMMMM..', '....MMKKMMMMMMMMM..', '....MM.MM...MM.MM..', '....MM.MM...MM.MM..', '...................'], HEAD_WALK);
  const WALK_B = F(WALK_A.slice(), HEAD_WALK);
  WALK_B[1] = '.K...........O...K.'; WALK_B[2] = '.K..........OOO.KKK'; WALK_B[10] = '.....MM.MM.MM.MM...'; WALK_B[11] = '.....MM.MM.MM.MM...';
  const JUMP = F(WALK_A.slice(), HEAD_WALK); JUMP[10] = '...MM........MM....'; JUMP[11] = '..MM..........MM...';

  // сидит: голова (глаза, щёки), а ниже — левая часть (хвост) и правая (грудь, лапы, рот) собираются из кусков
  const SIT_HEAD = ['....................', '............O...K...', '...........OOO.KKK..', '...........OOOOKKKK.'];
  const EYES = {
    open: ['...........OMEMMEMK.', '...........MMEMMEMM.'],
    blink: ['...........OMMMMMMK.', '...........MEEMMEEM.'],
    left: ['...........OEMMEMMK.', '...........MEMMEMMM.'],
    right: ['...........OMMEMMEK.', '...........MMMEMMEM.'],
    up: ['...........OMEMMEMK.', '...........MMMMMMMM.'],
    wide: ['...........OEEMEEMK.', '...........MEEMEEMM.'],
    // злой: глаза-щёлочки углом «\ /»
    angry: ['...........OEMMMMEK.', '...........MMEMMEMM.'],
  };
  const NOSE = '...........MMMNNMMM.', CHEEKS = '...........MNMNNMNM.';
  const TAILS = {
    down: ['.........', '.........', '........O', '........O', '..KKK...O', '..KKKKKKK'],
    mid: ['.........', '.........', '........O', '.KK.....O', '..KK....O', '...KKKKKK'],
    up: ['..K......', '..K......', '..KK....O', '...KK...O', '....KKK.O', '......KKK'],
    puff: ['.KK......', '.KK......', '.KKK....O', '..KKK...O', '...KKK..O', '.....KKKK'],
  };
  const BASE = ['.MMMMMMMM..', 'OOMMMMMMM..', 'OOMMMMMMM..', 'OMMMMMMMK..', 'MMMMMMMKK..', 'KKMMMMMMM..'];
  const POSES = {
    base: BASE,
    yawn: ['.MMMERREM..', 'OOMMMEEMM..', ...BASE.slice(2)],
    sneeze: ['.MMMMEEMM..', ...BASE.slice(1)],
    washA: ['.MMMMNMMMM.', 'OOMMMMMMMM.', 'OOMMMMMMMM.', BASE[3], BASE[4], 'KKMMMMM....'],
    washB: [BASE[0], 'OOMMMMMMMM.', 'OOMMMMMMMM.', 'OMMMMMMMKM.', BASE[4], 'KKMMMMM....'],
  };
  const sitMemo = new Map();
  function sitRows(eyes = 'open', pose = 'base', tail = 'down', cheeks = false) {
    const key = eyes + '|' + pose + '|' + tail + '|' + cheeks;
    let r = sitMemo.get(key);
    if (!r) {
      r = [...SIT_HEAD, ...EYES[eyes], cheeks ? CHEEKS : NOSE];
      for (let i = 0; i < 6; i++) r.push(TAILS[tail][i] + POSES[pose][i]);
      r.push('....................');
      sitMemo.set(key, F(r, HEAD_SIT));
    }
    return r;
  }
  const SIT = sitRows(), BLINK = sitRows('blink');
  const YAWN = sitRows('blink', 'yawn'), SNEEZE = sitRows('blink', 'sneeze');
  const WASH_A = sitRows('blink', 'washA'), WASH_B = sitRows('blink', 'washB');
  const PURR = sitRows('blink', 'base', 'down', true), PURR_B = sitRows('blink', 'base', 'mid', true);
  const SCARED = sitRows('wide', 'base', 'puff');
  // умывается по-настоящему: лижет поднятую лапу (язык — R) и проводит ей по щеке и за ухом (ухо прижато). У лапы тёмная
  // кромка (K) и розовая подушечка (N): белая лапа на белой груди иначе не видна. Строки — поверх кадра с закрытыми глазами
  const over = (base, rows) => { const r = base.slice(); for (const [i, s] of rows) r[i] = s; return F(r, base.head); };
  const PAW_UP = [12, '..KKKKKKKKKMMMMM....']; // одна передняя лапа поднята — внизу её нет
  const LICK_A = over(BLINK, [[6, '...........MMMNNMKNM'], [7, '..........MMMMMMRKMM'], [8, '.........OOMMMMMMKM.'], [9, '........OOOMMMMMMKM.'], PAW_UP]);
  const LICK_B = over(LICK_A, [[7, '..........MMMMMMMKMM']]);
  const WIPE_A = over(BLINK, [[3, '...........OOOOKKKN.'], [4, '...........OMMMMMKMM'], [5, '...........MEEMMKMMM'], [6, '...........MMMNNKMM.'], [7, '..........MMMMMMKM..'], [8, '.........OOMMMMMKM..'], PAW_UP]);
  const WIPE_B = over(BLINK, [[1, '............O.......'], [2, '...........OOO.KKNM.'], [3, '...........OOOOKKMMM'], [4, '...........OMMMMKMM.'], [5, '...........MEEMKMMM.'], [6, '...........MMMNKMM..'], [7, '..........MMMMMKM...'], [8, '.........OOMMMMKMM..'], PAW_UP]);
  // топчет лапками перед сном: передние лапы по очереди, глаза прикрыты, щёки — мурчит
  const KNEAD_A = over(PURR, [[11, '..KKK...OMMMMMMMKKM.'], PAW_UP]);
  const KNEAD_B = over(PURR, [[12, '..KKKKKKKKKMMM..MM..']]);
  // ухо дёрнулось (правое — вбок): поверх любого сидячего кадра, на пару кадров
  const earMemo = new WeakMap();
  const earFlick = (rows) => { let r = earMemo.get(rows); if (!r) { r = over(rows, [[1, '............O.......'], [2, '...........OOO..KKK.']]); earMemo.set(rows, r); } return r; };
  // умывание по шагам по 320 мс: лизнуть лапу — по щеке — за ухом — ещё раз — снова лизнуть — вылизать грудь
  const WASH_SEQ = ['lick', 'lick', 'lick', 'lick', 'cheek', 'ear', 'cheek', 'ear', 'lick', 'lick', 'lick', 'cheek', 'ear', 'chest', 'chest', 'chest'];
  // злой: шипит — шерсть дыбом, глаза-щёлочки; в лотке — сидит, хвост трубой, глаза зажмурены (тужится)
  const HISS = sitRows('angry', 'base', 'puff'), POTTY = sitRows('blink', 'base', 'up');
  // венка над головой, когда злой (как в аниме)
  const VEIN = ['.R.R.', 'RR.RR', '.....', 'RR.RR', '.R.R.'];

  const SLEEP = F(['..................', '...O...K..........', '..OOO.KKK.........', '..OOOMMKKMMMMMMM..', '..MEEMEEMMMOOOMMM.', '..MMMNNMMMMOOOMMMM', '..MMMMMMMMMMMMMMMM', '...KKKKKKKKKKKKKKM', '..................'], { L: 3, top: 1, neck: 6, face: 'l' });
  const SLEEP_B = F(SLEEP.slice(), SLEEP.head); SLEEP_B[3] = '..OOOMMKKMMMMMMMM.'; SLEEP_B[6] = '..MMMMMMMMMMMMMMMMM';
  // за шкирку: висит, лапки болтаются
  const HANG = F(['....O...K....', '...OOO.KKK...', '...OOOOKKKK..', '...OMEMMEMK..', '...MMEMMEMM..', '...MMMNNMMM..', '....MMMMMM...', '...MMMMMMMM..', '...OMMMMMMK..', '...OOMMMMKK..', '...MM.MM.MM..', '...MM....MM..', '.........KK..', '..........K..'], { L: 4, top: 0, neck: 6 });
  const HANG_B = F(HANG.slice(), HANG.head); HANG_B[10] = '...MM.MMMM...'; HANG_B[11] = '....MM..MM...'; HANG_B[12] = '........KK...'; HANG_B[13] = '........K....';
  // буханка: лапы спрятаны, хвост обёрнут вокруг
  const LOAF = F(['......................', '.............O...K....', '............OOO.KKK...', '............OOOOKKKK..', '............OMEMMEMK..', '.....MMMMMMMMMEMMEMM..', '...MMMMOOOMMMMMNNMMM..', '..MMMMOOOOOMMMMMMMMM..', '..MMMMMOOOMMMMMMMMMM..', '..KMMMMMMMMMMMMMMMMM..', '...KKKKKKKKKKKKKKKKK..', '......................'], { L: 13, top: 1, neck: 7 });
  const LOAF_BLINK = F(LOAF.slice(), LOAF.head); LOAF_BLINK[4] = '............OMMMMMMK..'; LOAF_BLINK[5] = '.....MMMMMMMMEEMMEEM..';
  // крадётся: низко, хвост прямо назад
  const STALK_A = F(['....................', '....................', '....................', '.............O...K..', '............OOO.KKK.', '............OOMMKKK.', '............OEMMMEK.', '............MEMNMEM.', '.KKKK.MMMMMMMMMMMMM.', '....MMMMMOOOMMMMMM..', '....MMKKMMMMMMMMM...', '...MM.MM...MM.MM....', '....................'], { L: 13, top: 3, neck: 8 });
  const STALK_B = F(STALK_A.slice(), STALK_A.head); STALK_B[11] = '....MMMM...MMMM.....';
  // перед прыжком виляет задом, кончик хвоста дёргается
  const WIGGLE = F(STALK_A.slice(), STALK_A.head); WIGGLE[7] = '.K..........MEMNMEM.'; WIGGLE[8] = '..KKK.MMMMMMMMMMMMM.';
  // играет: лапа вперёд по полу, потом — удар
  const PLAY_A = F(STALK_A.slice(), STALK_A.head); PLAY_A[11] = '...MM.MM...MM.MM.MM.';
  const PLAY_B = F(STALK_A.slice(), STALK_A.head); PLAY_B[10] = '....MMKKMMMMMMMMMMMM'; PLAY_B[11] = '...MM.MM...MM.......';
  // потягивается: зад вверх, передние лапы вытянуты вперёд; точит когти — лапы ходят вперёд-назад
  const STRETCH = F(['........................', '.K......................', '.K......................', '.KK.MMMMM...............', '..KMMMMMMMM.......O...K.', '...MMOOMMMMMM....OOO.KKK', '...MMOOOMMMMMMM..OOMMKKK', '...MM..MMMMMMMMMMOEMMMEK', '...MM....MMMMMMMMMEMNMEM', '...MM......MMMMMMMMMMMMM', '...MM....MMMMMMMMMMMMM..', '........................'], { L: 18, top: 4, neck: 9 });
  const SCRATCH = F(STRETCH.slice(), STRETCH.head); SCRATCH[10] = '...MM.......MMMMMMMMMM..';
  // сидит на краю карточки, лапы и хвост свешены вниз (3 строки ниже линии, на которой сидит)
  const EDGE = F(['................', '....O...K.......', '...OOO.KKK......', '...OOOOKKKK.....', '...OMEMMEMK.....', '...MMEMMEMM.....', '...MMMNNMMM.....', '...MMMMMMMM.....', '..OOMMMMMMMM....', '..OOMMMMMMMMKK..', '...MM..MM...K...', '...MM..MM...K...', '............K...'], { L: 4, top: 1, neck: 7 }, { drop: 3 });
  const EDGE_B = F(EDGE.slice(), EDGE.head, { drop: 3 }); EDGE_B[10] = '...MM..MM....K..'; EDGE_B[11] = '..MM....MM...K..'; EDGE_B[12] = '.............K..';
  const EDGE_BLINK = F(EDGE.slice(), EDGE.head, { drop: 3 }); EDGE_BLINK[4] = '...OMMMMMMK.....'; EDGE_BLINK[5] = '...MEEMMEEM.....';

  // ест из миски: пригнулся, голова опущена в миску (на dy строк ниже, чем когда крадётся), глаза довольно прищурены,
  // хвост трубой. Два кадра — голова чуть ниже и чуть выше: жуёт
  function eatFrame(dy) {
    const h = STALK_A.head, W = 20, g = STALK_A.map((r) => [...r.padEnd(W, '.')]);
    const out = g.map((r, y) => r.map((ch, x) => (y >= h.neck || x < h.L - 1 ? ch : '.')));
    for (let x = 0; x < 6; x++) if (out[8][x] === 'K') out[8][x] = '.';
    [[4, 2], [5, 2], [6, 2], [7, 2], [7, 3], [8, 3], [8, 4], [8, 5]].forEach(([y, x]) => { out[y][x] = 'K'; });
    for (let y = h.top; y < h.neck; y++) for (let x = h.L - 1; x < W; x++) {
      let ch = g[y][x];
      if (ch === '.' || y + dy >= out.length) continue;
      if (y === h.top + 3 && ch === 'E') ch = 'M';
      out[y + dy][x] = ch;
    }
    return F(out.map((r) => r.join('')), { L: h.L, top: h.top + dy, neck: h.neck + dy });
  }
  const EAT_A = eatFrame(2), EAT_B = eatFrame(3);

  const HEART = ['.RR.RR.', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'];
  // игрушки: клубок (два кадра — катится) и мышка
  const YARN_A = ['..nn..', '.nonn.', 'nnoonn', 'nonnon', '.nnon.', '..nn..'];
  const YARN_B = ['..nn..', '.nnon.', 'nonnon', 'nnoonn', '.nonn.', '..nn..'];
  const MOUSE = ['.....uv...', '...uuuuuu.', 'z.uuuuugu.', '.zuuuuuuuv', '..z.u..u..'];

  // ---------- еда ----------
  // id общие с магазином (vasyan.food.<id>): сухой корм — у всех, остальное открывается по одной за уровень или покупается.
  // Картинка лежит в миске и снится Васяну, когда он голоден; у каждой еды своя палитра (pal), окрас её не трогает
  const FOODS = [
    // A, C, P — ещё три оттенка кусочков корма (к J и F из PAL): горка не из одинаковых зёрен
    { id: 'kibble', name: 'Сухой корм', pal: { b: '#A8693A', c: '#D39A5E', A: '#8A5228', C: '#C27D45', P: '#E8BC86' }, g: ['.bb..bb.', 'bcbbbbcb', 'bbb.bbbb', '.bbbcb..', '..bbb...'] },
    { id: 'fish', name: 'Рыбка', pal: { s: '#8CC8F0', t: '#5FA8DC', w: '#FFFFFF' }, g: ['..s.....', '.ssss.s.', 'sswssss.', 'ssssssss', '.sttt.s.', '..s.....'] },
    { id: 'milk', name: 'Молоко', pal: { t: '#C9D3E3', w: '#F7F9FC', b: '#4F8BE8' }, g: ['..tt..', '.tttt.', 'wwwwww', 'wbbbbw', 'wbwwbw', 'wbbbbw', 'wwwwww'] },
    { id: 'sausage', name: 'Сосиска', pal: { p: '#D9765C', h: '#F2B39E', r: '#8E3B2A' }, g: ['..pppppp..', '.phhhhhpp.', 'rppppppppr', '.pppppppp.'] },
    { id: 'cheese', name: 'Сыр', pal: { y: '#F6C343', o: '#D89A1E' }, g: ['....yyy', '..yyyyy', 'yyyoyyy', 'yoyyyoy', 'yyyyyyy'] },
    { id: 'chicken', name: 'Курочка', pal: { b: '#9A5A2B', c: '#D08A4A', w: '#F4EFE4' }, g: ['..bbb...', '.bcccb..', 'bcccccb.', 'bccccb..', '.bbbb...', '....ww..', '....w.w.'] },
    { id: 'pelmeni', name: 'Пельмени', pal: { p: '#F7EBD3', d: '#D6BC8E', g: '#5BB04F' }, g: ['.dd.g.dd.', 'dppd.dppd', 'dppd.dppd', '.dd...dd.'] },
    { id: 'noodles', name: 'Доширак', pal: { y: '#F2D06B', r: '#E04A3A', w: '#FFFFFF', g: '#9AA1AE' }, g: ['......g.', '.y.y.yg.', 'yyyyyyyy', 'rrrrrrrr', 'rwwrrwwr', '.rrrrrr.', '..rrrr..'] },
    { id: 'shrimp', name: 'Креветки', pal: { o: '#F28E5C', h: '#FBC4A8', k: '#1B1B1F', t: '#E0663A' }, g: ['..oooo..', '.oohhok.', 'oo......', 'oo......', '.oo..tt.', '..oooott'] },
    { id: 'pizza', name: 'Пицца', pal: { b: '#C98A4B', y: '#F6C343', r: '#D9443B' }, g: ['bbbbbbb', 'yryyyry', '.yyyyy.', '..yry..', '...y...'] },
    { id: 'watermelon', name: 'Арбуз', pal: { r: '#E8484F', k: '#1B1B1F', w: '#E9F5D8', g: '#3FA34D' }, g: ['rrrrrrrrrr', 'rrkrrrrkrr', '.rrrrkrrr.', '..wwwwww..', '...gggg...'] },
    { id: 'sushi', name: 'Суши', pal: { o: '#F28E5C', h: '#FBC4A8', w: '#F4F4F0', n: '#1E2A22' }, g: ['.oooooo.', 'ohohohoo', 'wwwnnwww', '.wwnnww.'] },
    { id: 'shawarma', name: 'Шаурма', pal: { g: '#5BB04F', m: '#8A5530', r: '#D9443B', p: '#E9C891', w: '#F4F4F0' }, g: ['.gmrmg.', 'ppppppp', 'ppppppp', 'wwwwwww', 'wwwwwww', '.wwwww.'] },
    { id: 'cake', name: 'Тортик', pal: { r: '#D9443B', w: '#FFF6F0', p: '#F59AC4', c: '#F2D9A6' }, g: ['...r....', '.wwwwww.', 'pppppppp', 'cccccccc', 'pppppppp', 'cccccccc'] },
  ];
  FOODS.forEach((f) => { f.rows = Object.assign(f.g.slice(), { pal: f.pal }); });
  const foodOf = (id) => FOODS.find((f) => f.id === id) || FOODS[0];
  // зерно → одни и те же «случайные» числа: горка корма выглядит одинаково, пока её не тронули (насыпали — новое зерно)
  const rnd = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  // кусочек сухого корма — один из пяти оттенков, от тёмного до светлого
  const kib = (r) => { const v = r(); return v < 0.3 ? 'F' : v < 0.55 ? 'J' : v < 0.74 ? 'C' : v < 0.9 ? 'A' : 'P'; };
  // ещё одна штука той же еды — не копия первой: зеркально, светлее или темнее. У каждой копии свои буквы (палитра
  // у спрайта одна на всё), а цвета — те же, сдвинутые по яркости
  const COPY_KEYS = 'абвгдежзийклмнопрстуфхцчшщъыьэюя';
  function shade(hex, k) {
    const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex);
    if (!m || !k) return hex;
    const n = parseInt(m[1], 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
    const ch = (v) => Math.round(v + (to - v) * a).toString(16).padStart(2, '0');
    return '#' + ch(n >> 16) + ch((n >> 8) & 255) + ch(n & 255) + (m[2] || '');
  }
  function foodCopy(f, i, flip) {
    const w = Math.max(...f.g.map((r) => r.length)), v = i % 3, k = [0, 0.14, -0.14][v], map = {}, pal = {};
    Object.keys(f.pal).forEach((ch, j) => { const nk = v ? COPY_KEYS[(v - 1) * 16 + j] : ch; map[ch] = nk; pal[nk] = shade(f.pal[ch], k); });
    const g = f.g.map((r) => { const row = [...r.padEnd(w, '.')].map((ch) => (ch === '.' ? ch : map[ch] || ch)); return (flip ? row.reverse() : row).join(''); });
    return { g, pal };
  }

  // ---------- миски ----------
  // id общие с магазином (vasyan.bowl.<id>): стальная — у всех, часть продаётся, часть открывают достижения: secret —
  // тайные (какое — знает только сервер), ach — обычные (название — из магазина, CasualShop.achOf).
  // pal — цвета: G — край и тень, L — сама миска, I — блик, H — дно;
  // body — свой узор на верхних строках тела (остальные — как у стальной). Буквы узоров заглавные: строчные — у еды
  const BOWLS = [
    { id: 'steel', name: 'Стальная', pal: {} },
    { id: 'red', name: 'Красная', pal: { G: '#A8362F', L: '#E8584D', I: '#FF9C8F', H: '#70201B' } },
    { id: 'dots', name: 'В горошек', pal: { G: '#8E96A6', L: '#FFFFFF', I: '#FFFFFF', H: '#5E6573', D: '#4F8BE8' },
      body: ['GIIILLLDLLLLDLLLLG', '.GLILDLLLLDLLLLDG.', '..GGLLLDLLLLDLGG..'] },
    { id: 'wood', name: 'Деревянная', pal: { G: '#6E4A2A', L: '#B07A45', I: '#D9A46A', H: '#4A3018', D: '#8A5A30' },
      body: ['GIIILLLDDDLLLLDDLG', '.GLIDDLLLLDDDLLLG.', '..GGLLLDDDLLLLGG..'] },
    { id: 'sea', name: 'С рыбкой', pal: { G: '#3F7FB0', L: '#8CC8F0', I: '#D4EDFC', H: '#2A5A80', D: '#F28E4C', Q: '#1B1B1F' },
      body: ['GIIILLLLDDLDLLLLLG', '.GLILLLQDDDDLLLLG.', '..GGLLLLDDLDLLGG..'] },
    { id: 'gold', name: 'Золотая', pal: { G: '#A8780E', L: '#F2C230', I: '#FFF2A8', H: '#6E4E06', T: '#FFFFFF' },
      body: ['GIIILLLLLLLLLTLLLG', '.GLILLLLLLLLLLLLG.', '..GGLLLLLLLLLTGG..'] },
    { id: 'moon', name: 'Лунная', secret: true, pal: { G: '#1F2A52', L: '#33427A', I: '#5466A8', H: '#141B38', Y: '#F2C94C', T: '#FFFFFF' },
      body: ['GIIILLYYLLLLLTLLLG', '.GLILYLLLLTLLLLLG.', '..GGLLYYLLLLLTGG..'] },
    { id: 'ref', name: 'Судейская', secret: true, pal: { G: '#1B1B1F', L: '#F4F4F0', I: '#FFFFFF', H: '#111114', D: '#1B1B1F' },
      body: ['GIIDDLLDDLLDDLLDDG', '.GLDDLLDDLLDDLLDG.', '..GGDLLDDLLDDLGG..'] },
    { id: 'nope', name: 'Несогласная', secret: true, pal: { G: '#8E1E25', L: '#D9363E', I: '#F27A80', H: '#5C1418', X: '#FFFFFF' },
      body: ['GIIILLLXLXLLLLLLLG', '.GLILLLLXLLLLLLLG.', '..GGLLLXLXLLLLGG..'] },
    { id: 'home', name: 'Домашняя', secret: true, pal: { G: '#B0507A', L: '#F59AC4', I: '#FFD4E8', H: '#7A3354', R: '#D9363E' },
      body: ['GIIILLRRLRRLLLLLLG', '.GLILLRRRRRLLLLLG.', '..GGLLLRRRLLLLGG..'] },
    { id: 'paw', name: 'С лапкой', ach: true, pal: { G: '#8E96A6', L: '#FFFFFF', I: '#FFFFFF', H: '#5E6573', R: '#F59AC4' },
      body: ['GIIILLLRLRLRLLLLLG', '.GLILLLLRRRLLLLLG.', '..GGLLLLRRRLLLGG..'] },
    { id: 'note', name: 'Нотная', ach: true, pal: { G: '#1B1B1F', L: '#3A3E4B', I: '#5E6573', H: '#111114', D: '#F2C94C' },
      body: ['GIIILLLDDLLLLDDLLG', '.GLILLLDLLLLLDLLG.', '..GGLLDDLLLLDDGG..'] },
    { id: 'chess', name: 'Шахматная', ach: true, pal: { G: '#5E6573', L: '#F4F4F0', I: '#FFFFFF', H: '#3A3E4B', D: '#1B1B1F' },
      body: ['GIIIDDLLDDLLDDLLDG', '.GLILLDDLLDDLLDDG.', '..GGDDLLDDLLDDGG..'] },
  ];
  const bowlOf = (id) => BOWLS.find((b) => b.id === id) || BOWLS[0];
  // миска с бликом; в ней — выбранная еда: сухой корм горкой, остальное картинками
  // (одна, две рядом, три — горкой), нижний ряд картинки лежит на кромке миски
  const BOWL_RIM = 'GLLLLLLLLLLLLLLLLG', BOWL_EMPTY = 'GLLHHHHHHHHHHHHLLG', BLANK = '..................';
  const BOWL_BODY = ['GIIILLLLLLLLLLLLLG', '.GLILLLLLLLLLLLLG.', '..GGLLLLLLLLLLGG..', '...HGGGGGGGGGGH...', '....HHHHHHHHHH....'];
  const bodyOf = (b) => (b.body ? [...b.body, ...BOWL_BODY.slice(b.body.length)] : BOWL_BODY);
  // поилка — та же миска (скин миски), вместо еды вода: чем больше налито (0–3), тем шире гладь по кромке; полная — с бликом
  const WATER_PAL = { W: '#4FA3F7', V: '#D4EDFC' };
  function waterRows(n, b = bowlSkin) {
    return memo('water|' + n + '|' + b.id, () => {
      const rim = [...BOWL_EMPTY], half = [0, 2, 4, 6][n] || 0;
      for (let i = 9 - half; i < 9 + half; i++) if (rim[i] === 'H') rim[i] = 'W';
      if (n >= 3) rim[6] = 'V';
      return Object.assign([BLANK, BLANK, BLANK, rim.join(''), ...bodyOf(b)], { pal: { ...b.pal, ...WATER_PAL } });
    });
  }
  // мысль «пить хочу» — капля
  const DROP = Object.assign(['..W..', '.WWW.', 'WWVWW', 'WWWWW', '.WWW.'], { pal: WATER_PAL });
  // горка корма в миске: снизу шире, кверху уже, края и верх неровные, зёрна разных оттенков
  function kibblePile(n, seed) {
    const r = rnd(seed), spans = n >= 3 ? [16, 12, 6] : n === 2 ? [14, 8] : [12], rows = [BLANK, BLANK, BLANK];
    spans.forEach((w, i) => {
      const a = Math.floor((18 - w) / 2) + (i && r() < 0.5 ? 1 : 0), row = [...BLANK], top = i === spans.length - 1;
      for (let xx = a; xx < Math.min(17, a + w); xx++) {
        if ((xx === a || xx === a + w - 1 || top) && r() < 0.3) continue;
        row[xx] = kib(r);
      }
      rows[2 - i] = row.join('');
    });
    return rows;
  }
  // одни и те же строки — один и тот же массив: sprite() помнит картинку по нему, и миска не перерисовывается зря
  const rowsMemo = new Map();
  const memo = (key, make) => {
    let out = rowsMemo.get(key);
    if (!out) { if (rowsMemo.size > 400) rowsMemo.clear(); out = make(); rowsMemo.set(key, out); }
    return out;
  };
  // seed — зерно этой порции: еда в миске лежит каждый раз немного по-другому
  function bowlRows(n, f, b = bowlSkin, seed = st.seed) {
    return memo(n + '|' + f.id + '|' + b.id + '|' + seed, () => {
      const body = bodyOf(b), extra = {};
      let out;
      if (!n) out = [BLANK, BLANK, BLANK, BOWL_EMPTY, ...body];
      else if (f.id === 'kibble') out = [...kibblePile(n, seed), BOWL_RIM, ...body];
      else {
        const w = Math.max(...f.g.map((r) => r.length)), h = f.g.length, mid = Math.floor((18 - w) / 2);
        // широкая еда (сосиска, арбуз) рядом не помещается — кладётся стопкой
        const spots = w > 8 ? Array.from({ length: n }, (_, i) => [mid + (i % 2), i * 2])
          : n === 1 ? [[mid, 0]] : [[1, 0], [17 - w, 0]];
        if (n >= 3 && w <= 8) spots.push([mid, h - 2]);
        const up = Math.max(...spots.map((s) => s[1])) + h - 1;
        const grid = Array.from({ length: up + 1 + body.length }, () => Array(18).fill('.'));
        [BOWL_RIM, ...body].forEach((r, i) => { [...r].forEach((ch, x) => { grid[up + i][x] = ch; }); });
        // каждая штука своя: зеркально, светлее, темнее — как выпало по зерну
        const flip0 = rnd(seed)() < 0.5;
        spots.forEach(([sx, lift], i) => {
          const c = foodCopy(f, i, i === 1 ? !flip0 : flip0);
          Object.assign(extra, c.pal);
          c.g.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.' && sx + x >= 0 && sx + x < 18) grid[up - lift - (h - 1) + y][sx + x] = ch; }));
        });
        out = grid.map((r) => r.join(''));
      }
      return Object.assign(out, { pal: { ...b.pal, ...(n ? f.pal : {}), ...extra } });
    });
  }
  // миска вверх дном: дно сверху, край — на полу
  const flipRows = (b = bowlSkin) => memo('flip|' + b.id, () => Object.assign([...bodyOf(b)].reverse().concat([BOWL_EMPTY]), { pal: b.pal }));
  // рассыпанная еда на полу: сухой корм — плоской горкой (шире, чем больше порций, гуще к середине, пара зёрен
  // укатилась), остальное — штуками вразброс: каждая своя и чуть выше или ниже соседней
  function spillRows(n, f, seed = 1) {
    return memo('spill|' + n + '|' + f.id + '|' + seed, () => {
      const r = rnd(seed);
      if (f.id === 'kibble') {
        const w = 8 + 4 * n, top = Array(w).fill('.'), low = Array(w).fill('.');
        for (let i = 1; i < w - 1; i++) {
          const mid = 1 - Math.abs(i - (w - 1) / 2) / (w / 2);
          if (r() < 0.45 + mid * 0.5) low[i] = kib(r);
          if (r() < mid * 0.6) top[i] = kib(r);
        }
        low[r() < 0.5 ? 0 : w - 1] = kib(r);
        return Object.assign([top.join(''), low.join('')], { pal: f.pal });
      }
      const w = Math.max(...f.g.map((q) => q.length)), h = f.g.length, flip0 = r() < 0.5, pal = {};
      const grid = Array.from({ length: h + 1 }, () => Array(n * (w + 1) - 1).fill('.'));
      for (let i = 0; i < n; i++) {
        const c = foodCopy(f, i, i % 2 ? !flip0 : flip0), dy = r() < 0.5 ? 0 : 1;
        Object.assign(pal, c.pal);
        c.g.forEach((q, yy) => [...q].forEach((ch, xx) => { if (ch !== '.') grid[yy + 1 - dy][i * (w + 1) + xx] = ch; }));
      }
      return Object.assign(grid.map((q) => q.join('')), { pal });
    });
  }

  // ---------- лоток ----------
  // вид спереди-сверху: задний бортик, наполнитель, передний бортик и стенка. Кучки лежат на наполнителе (видно до
  // трёх; с трёх лоток грязный). Пока котик в лотке, поверх него рисуется только передняя стенка (boxFrontRows)
  const BOX_PAL = { T: '#2E4F8C', U: '#4F7FD0', V: '#86ACEB', X: '#E3CF9E', Y: '#C4AA72', p: '#6B4423', q: '#94643A' };
  const BOX_BLANK = '........................';
  const BOX_BACK = ['.TTTTTTTTTTTTTTTTTTTTTT.', 'TXXYXXXXXYXXXXXXYXXXXYXT'];
  const BOX_FRONT = ['TTTTTTTTTTTTTTTTTTTTTTTT', 'TUVUUUUUUUUUUUUUUUUUUUUT', 'TUUUUUUUUUUUUUUUUUUUUUUT', '.TTTTTTTTTTTTTTTTTTTTTT.'];
  const POO = ['..p..', '.pqp.', 'ppppp'], POO_SPOTS = [4, 10, 15], BOX_FULL = 3;
  // скины лотка: id общие с магазином (vasyan.box.<id>), синий — у всех, часть продаётся, часть открывают достижения
  // (ach). pal — цвета (T — бортики, U — стенка, V — блик; наполнитель X и Y — у всех свой), front — свой узор на двух
  // средних строках передней стенки
  const BOXES = [
    { id: 'blue', name: 'Синий', pal: {} },
    { id: 'pink', name: 'Розовый', pal: { T: '#A84473', U: '#F28DB8', V: '#FFC7DF' } },
    { id: 'green', name: 'Зелёный', pal: { T: '#2F7A3E', U: '#55B86A', V: '#9BE0A8' } },
    { id: 'wood', name: 'Деревянный', pal: { T: '#5C3D22', U: '#B07A45', V: '#D9A46A', D: '#8A5A30' },
      front: ['TUVUUUDDDUUUUUUDDDUUUUUT', 'TUUDDDUUUUUUDDDUUUUDDDUT'] },
    { id: 'tiger', name: 'Тигровый', pal: { T: '#1B1B1F', U: '#F28E4C', V: '#FFC08A', D: '#1B1B1F' },
      front: ['TUVDUUDUUDUUDUUDUUDUUDUT', 'TUDUUDUUDUUDUUDUUDUUDUUT'] },
    { id: 'gold', name: 'Золотой', pal: { T: '#A8780E', U: '#F2C230', V: '#FFF2A8', W: '#FFFFFF' },
      front: ['TUVUUUUUWUUUUUUUUWUUUUUT', 'TUUUUWUUUUUUUWUUUUUUUWUT'] },
    // за достижения: «В ритме», «Критик», «Исполнительный», «Участник события»
    { id: 'retro', name: 'Ретро', ach: true, pal: { T: '#3A3E4B', U: '#9AA1AE', V: '#D3D8E0', W: '#5E6573', D: '#E8483B', E: '#4F8BE8' },
      front: ['TUVUWWWUUUUUUUUUUUUDUEUT', 'TUUUWWWUUUUUUUUUUUUUUUUT'] },
    { id: 'space', name: 'Космос', ach: true, pal: { T: '#141B38', U: '#33427A', V: '#5466A8', W: '#FFFFFF', D: '#F2C94C' },
      front: ['TUVUUWUUUUUUDUUUUUUWUUUT', 'TUUUUUUUWUUUUUUWUUUUUDUT'] },
    { id: 'crown', name: 'Королевский', ach: true, pal: { T: '#C9971A', U: '#7A3FB0', V: '#A96BE0', D: '#F2C230', R: '#E8483B' },
      front: ['TUVUUUUUUUUUUUUUUUUUUUUT', 'TUUDUUURUUUDUUURUUUDUUUT'] },
    { id: 'party', name: 'Праздничный', ach: true, pal: { T: '#8E96A6', U: '#FFFFFF', V: '#FFFFFF', A: '#E8483B', B: '#4F8BE8', C: '#F2C230', E: '#43C97A' },
      front: ['TUVAUUBUUCUUEUUAUUBUUCUT', 'TUUUCUUEUUAUUBUUCUUEUUUT'] },
  ];
  const boxSkinOf = (id) => BOXES.find((b) => b.id === id) || BOXES[0];
  const frontOf = (b) => (b.front ? [BOX_FRONT[0], ...b.front, BOX_FRONT[3]] : BOX_FRONT);
  // n — сколько кучек: низ кучки — на наполнителе, верх — над задним бортиком
  const boxRows = (n, b = boxSkin) => memo('box|' + Math.min(3, n) + '|' + b.id, () => {
    const rows = [BOX_BLANK, ...BOX_BACK, ...frontOf(b)].map((r) => [...r]);
    for (let i = 0; i < Math.min(3, n); i++) POO.forEach((r, yy) => [...r].forEach((ch, xx) => { if (ch !== '.') rows[yy][POO_SPOTS[i] + xx] = ch; }));
    return Object.assign(rows.map((r) => r.join('')), { pal: { ...BOX_PAL, ...b.pal } });
  });
  const boxFrontRows = (b = boxSkin) => memo('boxfront|' + b.id, () => Object.assign([BOX_BLANK, BOX_BLANK, BOX_BLANK, ...frontOf(b)], { pal: { ...BOX_PAL, ...b.pal } }));
  const pooRows = () => memo('poo', () => Object.assign(POO.slice(), { pal: BOX_PAL }));
  // вонь над грязным лотком — три волнистые линии
  const STINK = Object.assign(['.s...s...s', 's...s...s.', '.s...s...s', 's...s...s.'], { pal: { s: '#8BC34A' } });

  const cache = new WeakMap();
  // кадр → сетка цветов (null — пусто): окрас, наряд поверх головы и контур. Наряд, который вылезает за кадр, расширяет
  // поле — сверху и симметрично по бокам, чтобы при развороте кот не съезжал. Из сетки sprite() ниже собирает svg,
  // а игры на холсте берут её как есть (CasualVasyan.pixels)
  function cells(rows, outline, c, o) {
    const W0 = Math.max(...rows.map((r) => r.length)), H0 = rows.length;
    const put = [];
    if (rows.head && o.parts.length) for (const p of o.parts) {
      let [x0, y0] = p.at(rows.head), g = p.g;
      const w = Math.max(...g.map((r) => r.length));
      // кадр мордой влево — наряд зеркально (бант на другом ухе, конец шарфа сзади)
      if (rows.head.face === 'l') { g = g.map((r) => [...r.padEnd(w, '.')].reverse().join('')); x0 = 2 * rows.head.L + 4 - x0 - w + 1; }
      put.push({ g, x0, y0, w });
    }
    let minX = 0, minY = 0, maxX = W0 - 1;
    for (const p of put) { minX = Math.min(minX, p.x0); minY = Math.min(minY, p.y0); maxX = Math.max(maxX, p.x0 + p.w - 1); }
    const padY = put.length && outline ? Math.max(0, 1 - minY) : Math.max(0, -minY);
    const padX = put.length ? Math.max(0, (outline ? 1 : 0) - minX, maxX - (W0 - 1) + (outline ? 1 : 0)) : 0;
    const W = W0 + padX * 2, H = H0 + padY;
    const g = Array.from({ length: H }, () => Array(W).fill(null));
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const ch = r[x]; if (ch === '.') continue; const v = (rows.pal && rows.pal[ch]) || c[ch] || PAL[ch]; if (v) g[y + padY][x + padX] = v; } });
    for (const p of put) p.g.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) {
        const v = r[x] === '.' ? null : PAL[r[x]];
        const gy = p.y0 + y + padY, gx = p.x0 + x + padX;
        if (v && g[gy] && gx >= 0 && gx < W) g[gy][gx] = v;
      }
    });
    if (outline) {
      const ink = (rows.head && c.ink) || INK, add = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
        if (!g[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const v = g[y + dy] && g[y + dy][x + dx]; return v && v !== INK && v !== ink; })) add.push([x, y]);
      add.forEach(([x, y]) => { g[y][x] = ink; });
    }
    return { g, W, H, W0, H0, padX, padY };
  }
  // кадр → svg. Пиксели одного цвета — одним path (подряд по строке — одним прямоугольником): меньше узлов при смене кадра.
  // ox и oy — поля под наряд, cw и ch — размер самого кота
  function sprite(rows, k, outline = true, cId, oId) {
    const c = cId ? coatOf(cId) : coat, o = oId ? outfitOf(oId) : outfit;
    const key = k + '|' + outline + '|' + c.id + '|' + o.id;
    let m = cache.get(rows);
    if (!m) { m = new Map(); cache.set(rows, m); }
    let out = m.get(key);
    if (out) return out;
    const { g, W, H, W0, H0, padX, padY } = cells(rows, outline, c, o);
    const by = new Map();
    for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
      const v = g[y][x];
      if (!v) { x++; continue; }
      let e = x + 1;
      while (e < W && g[y][e] === v) e++;
      by.set(v, (by.get(v) || '') + `M${x} ${y}h${e - x}v1h-${e - x}z`);
      x = e;
    }
    let r = '';
    for (const [v, d] of by) r += `<path fill="${v}" d="${d}"/>`;
    out = { svg: `<svg viewBox="0 0 ${W} ${H}" width="${W * k}" height="${H * k}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${r}</svg>`,
      w: W * k, h: H * k, ox: padX * k, oy: padY * k, cw: W0 * k, ch: H0 * k };
    m.set(key, out);
    return out;
  }
  // мордочки ступеней отношений (11×9)
  const FACES = ["<svg viewBox=\"0 0 11 9\" width=\"33\" height=\"27\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><rect x=\"0\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"3\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"9\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"5\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"6\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"5\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"7\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/></svg>","<svg viewBox=\"0 0 11 9\" width=\"33\" height=\"27\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><rect x=\"1\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"8\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"9\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"6\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/></svg>","<svg viewBox=\"0 0 11 9\" width=\"33\" height=\"27\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><rect x=\"1\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"8\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"9\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"3\" width=\"1\" height=\"1\" fill=\"#FFF3E6\"/><rect x=\"5\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"3\" width=\"1\" height=\"1\" fill=\"#FFF3E6\"/><rect x=\"9\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"5\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"5\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"5\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"7\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"6\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/></svg>","<svg viewBox=\"0 0 11 9\" width=\"33\" height=\"27\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><rect x=\"1\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"8\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"9\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"4\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"3\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"8\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"3\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"5\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"7\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"4\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"9\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"5\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"2\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"5\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"5\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"5\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"7\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"5\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"10\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"6\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/></svg>","<svg viewBox=\"0 0 11 9\" width=\"33\" height=\"27\" shape-rendering=\"crispEdges\" aria-hidden=\"true\"><rect x=\"1\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"0\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"8\" y=\"1\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"9\" y=\"1\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"2\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"3\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"5\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"7\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"9\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"3\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"3\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"4\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"5\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"7\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"8\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"9\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"4\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"4\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E4553F\"/><rect x=\"8\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"10\" y=\"5\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"0\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"6\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"2\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"5\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"6\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"7\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"6\" width=\"1\" height=\"1\" fill=\"#F5A3B5\"/><rect x=\"10\" y=\"6\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"1\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"7\" width=\"1\" height=\"1\" fill=\"#3A2A22\"/><rect x=\"6\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"9\" y=\"7\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"2\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"3\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"4\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"5\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"6\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"7\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/><rect x=\"8\" y=\"8\" width=\"1\" height=\"1\" fill=\"#E08A3C\"/></svg>"];
  const face = (lv) => FACES[lv];
  const WATER = WATER_PAL;
  const crumbColors = (f) => Object.values(f.pal || {});
  return { COATS, coatOf, OUTFITS, outfitOf, WALK_A, WALK_B, JUMP, sitRows, SIT, BLINK, YAWN, SNEEZE, WASH_A, WASH_B, PURR, PURR_B, SCARED, LICK_A, LICK_B, WIPE_A, WIPE_B, KNEAD_A, KNEAD_B, earFlick, WASH_SEQ, HISS, POTTY, SLEEP, SLEEP_B, HANG, HANG_B, LOAF, LOAF_BLINK, STALK_A, STALK_B, WIGGLE, PLAY_A, PLAY_B, STRETCH, SCRATCH, EDGE, EDGE_B, EDGE_BLINK, EAT_A, EAT_B, HEART, VEIN, YARN_A, YARN_B, MOUSE, FOODS, foodOf, BOWLS, bowlOf, WATER, waterRows, DROP, bowlRows, flipRows, spillRows, BOX_PAL, BOX_FULL, BOXES, boxSkinOf, boxRows, boxFrontRows, pooRows, STINK, sprite, cells, face, crumbColors };
  }

  const { COATS, coatOf, OUTFITS, outfitOf, WALK_A, WALK_B, JUMP, sitRows, SIT, BLINK, YAWN, SNEEZE, WASH_A, WASH_B, PURR, PURR_B, SCARED, LICK_A, LICK_B, WIPE_A, WIPE_B, KNEAD_A, KNEAD_B, earFlick, WASH_SEQ, HISS, POTTY, SLEEP, SLEEP_B, HANG, HANG_B, LOAF, LOAF_BLINK, STALK_A, STALK_B, WIGGLE, PLAY_A, PLAY_B, STRETCH, SCRATCH, EDGE, EDGE_B, EDGE_BLINK, EAT_A, EAT_B, HEART, VEIN, YARN_A, YARN_B, MOUSE, FOODS, foodOf, BOWLS, bowlOf, WATER, waterRows, DROP, bowlRows, flipRows, spillRows, BOX_PAL, BOX_FULL, BOXES, boxSkinOf, boxRows, boxFrontRows, pooRows, STINK, sprite, cells, face, crumbColors } = window.CasualUtil && window.CasualUtil.art && window.CasualUtil.art.old ? classicArt() : newArt();
  coat = COATS[0]; outfit = OUTFITS[0]; bowlSkin = BOWLS[0]; boxSkin = BOXES[0];

  // ---------- разметка ----------
  const css = document.createElement('style');
  css.textContent = `
.vy-cat, .vy-bowl { position: fixed; z-index: 40; padding: 0; margin: 0; border: 0; background: none; cursor: pointer; line-height: 0; -webkit-tap-highlight-color: transparent; }
.vy-cat { left: 0; top: 0; touch-action: none; cursor: grab; }
.vy-cat.drag { cursor: grabbing; z-index: 60; }
.vy-cat svg, .vy-bowl svg, .vy-toy svg { display: block; }
.vy-body { display: block; transform-origin: 50% 50%; } /* строчный span не принимает transform — без этого Васян не разворачивался и ходил задом */
.vy-cat.flip .vy-body { transform: scaleX(-1); }
.vy-cat.belly .vy-body { transform: rotate(180deg); }
.vy-cat.flip.belly .vy-body { transform: scaleX(-1) rotate(180deg); }
.vy-cat.rolling .vy-body { transition: transform .45s steps(4, jump-none); }
.vy-cat.hop .vy-body { animation: vy-hop .35s steps(3, jump-none); }
@keyframes vy-hop { 50% { translate: 0 -8px; } }
/* приземление: присел от удара (от лап, не от середины) */
.vy-cat.land .vy-body { transform-origin: 50% 100%; animation: vy-land .3s steps(3, jump-none); }
@keyframes vy-land { 0% { scale: 1.18 .78; } 55% { scale: .94 1.07; } }
/* сальто на длинном прыжке: оборот за время полёта, по шагам, как пиксельный спрайт */
.vy-cat.flipjump .vy-body { animation: vy-flip var(--fd, .7s) steps(8, jump-none) both; }
@keyframes vy-flip { to { rotate: var(--fr, 360deg); } }
/* пыль из-под лап */
/* поилка: как миска — место ставит transform, наклон в руке и приземление — у .vy-water-in */
.vy-water { position: fixed; z-index: 40; left: 0; top: 0; padding: 0; margin: 0; border: 0; background: none; line-height: 0; touch-action: none; cursor: grab; -webkit-tap-highlight-color: transparent; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .18)); }
.vy-water.drag { cursor: grabbing; z-index: 60; }
.vy-water-in { display: block; transform-origin: 50% 55%; }
.vy-water.land .vy-water-in { transform-origin: 50% 100%; animation: vy-land .3s steps(3, jump-none); }
.vy-water.add svg { animation: vy-hop .3s steps(2, jump-none); }
.vy-water:focus-visible { outline: 2px solid var(--accent, #5B74FF); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .vy-water.land .vy-water-in, .vy-water.add svg { animation: none; } }
.vy-crumb { position: fixed; z-index: 41; width: 4px; height: 4px; pointer-events: none; animation: vy-crumb .6s steps(6, jump-none) forwards; }
@keyframes vy-crumb { 45% { translate: calc(var(--dx, 0px) * .6) -12px; } to { translate: var(--dx, 0px) 5px; opacity: 0; } }
.vy-bowl.nom svg { animation: vy-nom .22s steps(2, jump-none); }
@keyframes vy-nom { 50% { transform: translateX(1px) rotate(-3deg); } }
.vy-dust { position: fixed; z-index: 39; width: 6px; height: 6px; margin: -3px 0 0 -3px; background: var(--ink-3, #8a8f9c); opacity: .75; pointer-events: none; animation: vy-dust .5s steps(4, jump-none) forwards; }
@keyframes vy-dust { to { translate: var(--dx, 10px) -9px; opacity: 0; } }
/* миска: место ставит transform (как у котика), поворот в полёте — у вложенного .vy-bowl-in */
.vy-bowl { left: 0; top: 0; touch-action: none; cursor: grab; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .18)); }
.vy-bowl.drag { cursor: grabbing; z-index: 60; }
.vy-bowl-in { display: block; transform-origin: 50% 55%; }
.vy-bowl.land .vy-bowl-in { transform-origin: 50% 100%; animation: vy-land .3s steps(3, jump-none); }
.vy-bowl.add svg, .vy-box.add svg { animation: vy-hop .3s steps(2, jump-none); }
/* рассыпанная еда — под миской и котиком */
.vy-spill { position: fixed; left: 0; top: 0; z-index: 39; line-height: 0; cursor: grab; touch-action: none; -webkit-tap-highlight-color: transparent; }
.vy-spill.drag { cursor: grabbing; z-index: 60; }
/* приземлился — сплющился и выпрямился (кадрами, как пиксели) */
.vy-spill.land svg { animation: vy-pland .3s steps(5, jump-none); transform-origin: 50% 100%; }
@keyframes vy-pland { 0% { transform: scale(1.2, .7); } 55% { transform: scale(.92, 1.08); } 100% { transform: none; } }
@media (prefers-reduced-motion: reduce) { .vy-spill.land svg { animation: none; } }
/* кусок еды маленький: хватать можно и рядом с ним; текст под ним не выделяется */
.vy-spill { -webkit-user-select: none; user-select: none; }
.vy-spill::before { content: ""; position: absolute; inset: -9px -7px -5px; }
/* отношения — пять пиксельных сердечек над котиком (по 20 очков, половинка — 10); пока он говорит, летит или в руке — не видно */
/* карточка Васяна при наведении (и после поглаживания пальцем): мордочка ступени отношений, полоски, настроение,
   еда, лоток. Над котиком; у края окна сдвигается (--dx); пока он говорит, летит или в руке — не видно */
.vy-card { position: absolute; left: 50%; bottom: calc(100% + 10px); transform: translateX(calc(-50% + var(--dx, 0px))); min-width: 196px; padding: 10px 12px 11px; border-radius: 12px; background: var(--panel, #1b1d24); color: var(--ink, #f3f4f6); border: 1px solid var(--line, #2b2e38); box-shadow: 0 12px 30px -14px rgb(0 0 0 / .55); font: 600 12px/1.35 system-ui, -apple-system, sans-serif; text-align: left; white-space: nowrap; line-height: 1.35; pointer-events: none; opacity: 0; visibility: hidden; transition: opacity .15s, visibility .15s; }
.vy-card.on { opacity: 1; visibility: visible; }
.vy-card.below { bottom: auto; top: calc(100% + 10px); }
.vy-card .vc-top { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.vy-card .vc-top svg { display: block; flex: none; }
.vy-card .vc-top b { display: block; font-size: 14px; }
.vy-card .vc-top small { display: block; font-size: 12px; color: #E4553F; }
.vy-card .vc-grid { display: grid; grid-template-columns: auto 1fr; gap: 5px 12px; align-items: center; }
.vy-card .vc-grid > span { color: var(--ink-2, #a3a8b5); font-weight: 500; }
.vy-card .vc-bar { display: block; height: 6px; border-radius: 4px; background: color-mix(in srgb, var(--ink, #fff) 12%, transparent); overflow: hidden; }
.vy-card .vc-bar i { display: block; height: 100%; border-radius: inherit; background: #E4553F; }
.vy-card .vc-bar.food i { background: #EAA92C; }
.vy-card .vc-warn { display: block; margin-top: 8px; color: #E4553F; font-size: 11.5px; white-space: normal; }
.vy-card .vc-pals { display: block; margin-top: 8px; font-size: 11.5px; white-space: normal; }
.vy-card .vc-pals small { opacity: .75; }
/* мокрый — мелко дрожит, стряхивает воду — мотает телом из стороны в сторону (кадрами) */
.vy-cat.wet .vy-body { animation: vy-shiver .2s steps(2, jump-none) infinite; filter: saturate(.75) brightness(.95); }
@keyframes vy-shiver { 50% { translate: 1px 0; } }
.vy-cat.shaking .vy-body { animation: vy-shake .36s steps(4, jump-none) 3; }
@keyframes vy-shake { 25% { rotate: -14deg; } 50% { rotate: 0deg; } 75% { rotate: 14deg; } }
@media (prefers-reduced-motion: reduce) { .vy-cat.wet .vy-body, .vy-cat.shaking .vy-body { animation: none; } }
.vy-cat:has(> .vy-bub) .vy-card, .vy-cat:has(> .vy-guest) .vy-card, .vy-cat.drag .vy-card { opacity: 0; visibility: hidden; }
/* «Васян в гостях»: кто гладил и угощал, пока тебя не было — надпись над котиком, держится несколько секунд */
.vy-guest { position: absolute; left: 50%; bottom: calc(100% + 12px); transform: translateX(calc(-50% + var(--dx, 0px))); display: grid; gap: 2px; padding: 7px 11px; border-radius: 12px; background: var(--panel, #1b1d24); color: var(--ink, #f3f4f6); border: 1px solid var(--line, #2b2e38); box-shadow: 0 12px 30px -14px rgb(0 0 0 / .55); font: 600 12.5px/1.35 system-ui, -apple-system, sans-serif; text-align: center; white-space: nowrap; pointer-events: none; animation: vy-guest 7s linear forwards; }
.vy-guest b { color: var(--accent, #8C9BFF); }
.vy-guest.below { bottom: auto; top: calc(100% + 12px); }
@keyframes vy-guest { 0% { opacity: 0; } 4%, 88% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .vy-guest { animation: none; } }
@media (prefers-reduced-motion: reduce) { .vy-card { transition: none; } }
.vy-spill svg { display: block; }
/* лоток — за котиком; пока он в лотке, поверх него — только передняя стенка (.vy-box-front) */
.vy-box, .vy-poo { position: fixed; left: 0; top: 0; z-index: 39; padding: 0; margin: 0; border: 0; background: none; line-height: 0; -webkit-tap-highlight-color: transparent; }
.vy-box { touch-action: none; cursor: grab; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .18)); }
.vy-box.drag { cursor: grabbing; z-index: 60; }
.vy-box-in { display: block; transform-origin: 50% 60%; }
.vy-box.land .vy-box-in { transform-origin: 50% 100%; animation: vy-land .3s steps(3, jump-none); }
.vy-box-front { position: fixed; left: 0; top: 0; z-index: 41; pointer-events: none; line-height: 0; }
.vy-poo { cursor: pointer; }
.vy-box svg, .vy-box-front svg, .vy-poo svg, .vy-stink svg { display: block; }
.vy-box:focus-visible, .vy-poo:focus-visible { outline: 2px solid var(--accent, #5B74FF); outline-offset: 3px; }
/* вонь над грязным лотком и кучкой мимо */
.vy-stink { position: absolute; left: 50%; bottom: 100%; transform: translateX(-50%); pointer-events: none; line-height: 0; animation: vy-stink 2.4s steps(6) infinite; }
@keyframes vy-stink { from { translate: 0 6px; opacity: 0; } 35% { opacity: .9; } to { translate: 0 -10px; opacity: 0; } }
/* наполнитель летит из лотка, пока копает */
.vy-sand { position: fixed; z-index: 42; width: 3px; height: 3px; pointer-events: none; animation: vy-crumb .55s steps(5, jump-none) forwards; }
.vy-bub.hiss, .vy-bub.ugh, .vy-bub.hmph, .vy-bub.vein { animation: vy-love 1.4s steps(7) forwards; }
.vy-cat:focus-visible, .vy-bowl:focus-visible { outline: 2px solid var(--accent, #5B74FF); outline-offset: 3px; }
.vy-toy { position: fixed; left: 0; top: 0; z-index: 40; pointer-events: none; line-height: 0; }
.vy-toy.flip svg { transform: scaleX(-1); }
.vy-bub { position: absolute; left: 50%; bottom: calc(100% + 4px); transform: translateX(-50%); pointer-events: none; line-height: 0; }
.vy-bub.think { padding: 6px 7px; background: #fff; border-radius: 12px; box-shadow: 0 0 0 2px #1B1B1F; }
.vy-bub.think::after { content: ""; position: absolute; left: 30%; bottom: -10px; width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 2px #1B1B1F; }
.vy-bub.txt { bottom: calc(100% + 9px); padding: 5px 8px; font: 700 15px/1 var(--font-display, system-ui), sans-serif; letter-spacing: .04em; color: #1B1B1F; background: #fff; border: 2px solid #1B1B1F; border-radius: 12px; white-space: nowrap; }
.vy-bub.txt::after { content: ""; position: absolute; left: calc(50% - 4px); top: calc(100% - 2px); box-sizing: content-box; width: 6px; height: 6px; background: inherit; border: solid #1B1B1F; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.vy-bub.txt.hiss { color: #C9261B; font-size: 17px; }
.vy-bub.zz { letter-spacing: .08em; animation: vy-zz 2.4s steps(6) infinite; }
@keyframes vy-zz { from { translate: 0 6px; opacity: .3; } to { translate: 8px -10px; opacity: 1; } }
.vy-bub.bang { font-size: 24px; background: #F2C230; animation: vy-pop .45s steps(3, jump-none) both; }
@keyframes vy-pop { from { scale: .4; } 60% { scale: 1.3; } }
.vy-bub.love, .vy-bub.achoo, .vy-bub.purr, .vy-bub.meow { animation: vy-love 1.4s steps(7) forwards; }
@keyframes vy-love { to { translate: 0 -22px; opacity: 0; } }
.vy-heart { position: absolute; bottom: 78%; margin-left: -9px; pointer-events: none; line-height: 0; animation: vy-love 1.3s steps(7) forwards; }
.vy-plus { position: fixed; z-index: 41; font: 700 14px/1 var(--font-display, system-ui), sans-serif; color: var(--good, #43C97A); text-shadow: 1px 1px 0 #1B1B1F; pointer-events: none; animation: vy-love .9s steps(5) forwards; }
.vy-plus.long { animation-duration: 2.4s; }
@media (prefers-reduced-motion: reduce) { .vy-box.land .vy-box-in, .vy-stink, .vy-sand, .vy-bub.hiss, .vy-bub.ugh, .vy-bub.hmph, .vy-bub.vein, .vy-cat.land .vy-body, .vy-bowl.land .vy-bowl-in, .vy-cat.flipjump .vy-body, .vy-dust, .vy-crumb, .vy-bowl.nom svg, .vy-cat.hop .vy-body, .vy-bowl.add svg, .vy-box.add svg, .vy-bub.zz, .vy-bub.love, .vy-bub.bang, .vy-bub.achoo, .vy-bub.purr, .vy-bub.yum, .vy-bub.meow, .vy-heart, .vy-plus { animation: none; } .vy-cat.rolling .vy-body { transition: none; } }
@media print { .vy-cat, .vy-bowl, .vy-toy, .vy-spill, .vy-box, .vy-box-front, .vy-poo { display: none; } }
/* выбор окраса и наряда в Настройках (блок data-vasyan-skins) */
.vy-skins { display: grid; gap: 12px; margin-top: 4px; }
.vy-sk-g { display: grid; gap: 6px; }
.vy-sk-t { font-size: 12.5px; font-weight: 700; color: var(--ink-3, #8a8f9e); }
.vy-sk-row { display: flex; flex-wrap: wrap; gap: 6px; }
/* плитка: картинка и название — сверху у всех плиток ряда (с align-content: end короткие плитки прижимались к низу),
   подпись — под названием, «В магазин» — внизу плитки; замок — значком в углу, а не первым «словом» названия.
   Слово длиннее плитки («Исполнительный» в подписи, широкий шрифт вида) не рвётся: плитка становится шире (min-content) */
.vy-sk { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 88px; min-width: min-content; padding: 6px 4px 6px; border-radius: 12px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink, #f3f4f6); font: inherit; font-weight: 600; font-size: 11px; line-height: 1.15; cursor: pointer; }
.vy-sk:hover { border-color: color-mix(in srgb, var(--accent, #5B74FF) 45%, var(--line, #2b2e38)); }
.vy-sk[aria-pressed="true"] { border-color: var(--accent, #5B74FF); box-shadow: inset 0 0 0 1px var(--accent, #5B74FF); }
.vy-sk:focus-visible { outline: 2px solid var(--accent, #5B74FF); outline-offset: 2px; }
.vy-sk-pic { height: 40px; display: flex; align-items: flex-end; justify-content: center; }
/* без hyphens: auto — Chrome с ним делил слово дефисом при любом переносе («Деревян-ная») */
.vy-sk-n { max-width: 100%; text-align: center; overflow-wrap: break-word; }
.vy-sk.locked { cursor: default; color: var(--ink-3, #8a8f9e); border-style: dashed; }
.vy-sk.locked .vy-sk-pic { filter: grayscale(1); opacity: .5; }
.vy-lock { display: inline-block; vertical-align: -1px; margin-right: 3px; }
.vy-sk .vy-lock { position: absolute; top: 5px; right: 5px; margin: 0; }
.vy-sk-lv { font-size: 10.5px; font-weight: 600; color: var(--ink-3, #8a8f9e); text-align: center; }
.vy-sk-shop { margin-top: auto; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--accent, #5B74FF); font: inherit; font-weight: 600; font-size: 11px; line-height: 1.1; cursor: pointer; white-space: nowrap; }
.vy-sk-shop:focus-visible { outline: 2px solid var(--accent, #5B74FF); outline-offset: 2px; }
@media (max-width: 400px) { .vy-sk { width: calc(33.33% - 4px); } }`;

  const K = innerWidth < 480 ? 2.5 : 3; // размер «пикселя» котика
  let st = read();
  const now0 = Date.now();
  // голод копится и пока сайт закрыт: 1 пункт за 12 секунд, но не больше чем до «очень голоден»
  st.hunger = Math.min(100, (+st.hunger || 0) + (st.at ? Math.max(0, now0 - st.at) / 12000 : 0));
  st.thirst = Math.min(100, (+st.thirst || 0) + (st.at ? Math.max(0, now0 - st.at) / 10000 : 0));
  // bowl — сколько порций в миске (0–3), food — какая еда (id). Раньше порции лежали в food числом — переносим
  st.bowl = Math.max(0, Math.min(3, st.bowl != null ? +st.bowl || 0 : typeof st.food === 'number' ? st.food : 2));
  st.food = foodOf(typeof st.food === 'string' ? st.food : 'kibble').id;
  // рассыпанное (миска упала вверх дном): кучки [{ n — порций, food, seed — как лежат зёрна }]
  const newSeed = () => 1 + Math.floor(Math.random() * 2e9);
  // каждый кусок еды — отдельная кучка (n: 1): её тащат, бросают и съедают отдельно. Кучки прежних версий с n 2–3
  // разбираются на куски (зерно следующего — от первого, одинаково во всех вкладках). Не больше MAX_PILES
  const MAX_PILES = 8;
  const normSpill = (list) => (Array.isArray(list) ? list : list ? [list] : []).filter((q) => q && +q.n > 0)
    .flatMap((q) => { const n = Math.min(3, Math.max(1, Math.round(+q.n))), seed = (+q.seed >>> 0) || newSeed(), food = foodOf(q.food).id;
      return Array.from({ length: n }, (_, i) => ({ n: 1, food, seed: i ? ((seed + i * 7919) >>> 0) || newSeed() : seed })); })
    .slice(-MAX_PILES);
  // кучки мимо лотка: x — где лежит, id — чтобы вкладки узнавали одну и ту же кучку
  const normPoos = (list) => (Array.isArray(list) ? list : []).filter((q) => q && Number.isFinite(+q.x)).slice(-3).map((q) => ({ x: +q.x, id: (+q.id >>> 0) || newSeed() }));
  st.spill = normSpill(st.spill);
  // зерно порции в миске: насыпали — новое, и корм лежит по-другому
  st.seed = (+st.seed >>> 0) || newSeed();
  // лоток: где стоит на полу (x; null — справа), сколько в нём кучек (n). Кучки рядом с лотком на полу (сделал мимо,
  // потому что лоток был грязный) — poos [{ x }]. pooAt — когда захочет в лоток (после еды)
  st.box = { x: st.box && Number.isFinite(+st.box.x) && st.box.x !== null ? +st.box.x : null, n: Math.max(0, Math.min(4, Math.round(+(st.box && st.box.n) || 0))) };
  st.poos = normPoos(st.poos);
  st.pooAt = +st.pooAt || 0;
  // поилка: сколько налито (0–3; у нового котика — 2), где стоит на полу (null — рядом с миской), жажда 0–100
  // мокрый до (облили из поилки; потом стряхнёт воду), ушёл навсегда — когда (отношения упали до нуля)
  st.wetUntil = +st.wetUntil || 0;
  st.gone = +st.gone || 0;
  // дошло ли до сервера, что ушёл (POST /shop/vasyan/gone; не дошло — отправится снова), и время возврата, которое этот
  // браузер уже видел (вернули в магазине: время сервера из /levels/me, casualhub.vasyan.back)
  st.goneSent = st.goneSent ? 1 : 0;
  st.backAt = +st.backAt || 0;
  st.water = st.water == null ? 2 : Math.max(0, Math.min(3, Math.round(+st.water || 0)));
  st.wx = st.wx != null && Number.isFinite(+st.wx) ? +st.wx : null;
  // злость 0–100 (много кликов, бросили, грязный лоток): проходит сама, пока сайт закрыт — тоже (1 пункт за 5 секунд)
  st.anger = Math.max(0, Math.min(100, (+st.anger || 0) - (st.at ? Math.max(0, now0 - st.at) / 5000 : 0)));
  st.at = now0;
  // отношения 0–100 (BOND ниже): у нового котика — «Привыкает», у того, кого уже много гладили, — повыше
  st.bond = Number.isFinite(+st.bond) ? Math.max(0, Math.min(100, +st.bond)) : (+st.pets || 0) > 30 ? 45 : 25;
  coat = coatOf(st.skin); outfit = outfitOf(st.outfit); bowlSkin = bowlOf(st.bowlSkin); boxSkin = boxSkinOf(st.boxSkin);
  // эти поля пишутся всегда: по ним другая вкладка отличает запись этой версии от записи старой (там их нет совсем)
  st.bowlSkin = bowlSkin.id; st.boxSkin = boxSkin.id; st.flip = !!st.flip;
  // рассыпанное и кучки мимо лотка пишет только та вкладка, которая их меняла (dirty): остальные оставляют в записи то,
  // что там лежит, — вкладка, пропустившая чужую запись (спала, закрывается), не сотрёт корм и кучки своей старой копией
  const dirty = { spill: false, poos: false };
  // сервер узнаёт отношения с Васяном, чтобы админка могла их показать: при первом сохранении и не чаще раза в 5 минут,
  // если число изменилось (POST /shop/vasyan/bond; не дошло — уйдёт со следующим сохранением)
  let bondSent = { v: -1, at: 0 };
  function sendBond() {
    const v = Math.round(st.bond), now = Date.now();
    if (v === bondSent.v || now - bondSent.at < 300e3) return;
    try {
      const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null'), tk = u && (JSON.parse(localStorage.getItem('casualhub.tokens.v1') || 'null') || {})[u.id];
      if (!tk || localStorage.getItem('casualhub.vasyan.own') !== '1') return;
      bondSent = { v, at: now };
      fetch('/api/shop/vasyan/bond', { method: 'POST', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: JSON.stringify({ bond: v }) })
        .then((r) => { if (!r.ok) bondSent = { v: -1, at: now }; }).catch(() => { bondSent = { v: -1, at: now }; });
    } catch (e) {}
  }
  const save = () => {
    st.at = Date.now();
    sendBond();
    const out = { ...st };
    if (!dirty.spill || !dirty.poos) {
      const cur = read();
      if (!dirty.spill && Array.isArray(cur.spill)) out.spill = cur.spill;
      if (!dirty.poos && Array.isArray(cur.poos)) out.poos = cur.poos;
    }
    dirty.spill = dirty.poos = false;
    write(out);
  };

  let cat, body, bubble, bowl, bowlIn, box, boxIn, boxFront, water = null, waterIn = null, card = null, cardOn = false, cardT = 0, cardAt = 0, cardLast = '', lastPtr = '', alive = false, raf = 0;
  // положение: x — левый край, y — линия лап (в координатах окна). surf — блок, на котором стоит (null — пол)
  let x = 120, y = 0, vy = 0, dir = 1, mode = 'sit', until = 0, target = 0, frame = 0, lastFrame = 0, saveT = 0, floor = 0, lastT = 0;
  let surf = null, jump = null, after = null, prep = null, climb = null, thudT = 0, size = { w: 57, h: 39 };
  let mouse = { x: -1, y: -1, t: 0 }, chaseT = 0, measureT = 0;
  let press = null, dragged = false, shown = null, turnUntil = 0, faced = 1;
  let wagFrom = 0, wagUntil = 0, earUntil = 0, washT0 = 0, roll = null, toy = null, play = '', playT = 0, sneezeAt = 0, runMood = '', lastAct = '';
  // оглядывается, кружится (за хвостом и перед сном), жуёт: когда началось, что потом, на каком «укусе» сыпались крошки
  let lookT0 = 0, spinT0 = 0, spinThen = '', biteN = -1;
  // бросили (летит с размаху), уронили сами (откуда — fallY0), когда в последний раз показывал венку, когда копал
  let vx = 0, thrown = false, dropped = false, fallY0 = 0, veinT = 0, sandT = 0;
  const clicks = [];

  function mount() {
    if (alive || NO_PET || st.gone) return; // ушёл навсегда — не возвращается
    alive = true;
    if (!css.isConnected) document.head.appendChild(css);
    bowl = document.createElement('button');
    bowl.type = 'button'; bowl.className = 'vy-bowl';
    bowl.dataset.noPress = ''; // без «проседания» из fx.js: его scale сжимает и наш transform-сдвиг
    bowl.innerHTML = '<span class="vy-bowl-in"></span>';
    bowlIn = bowl.firstChild;
    bowl.addEventListener('pointerdown', (e) => tdown(e, bw));
    // клик — насыпать корм (перевёрнутую — поставить); после перетаскивания клик не считается
    bowl.addEventListener('click', (e) => { e.preventDefault(); if (bw.dragged) { bw.dragged = false; return; } bowlClick(); });
    // лоток: клик — убрать, перетащить — как миску. Передняя стенка — отдельно, поверх котика, пока он в лотке
    box = document.createElement('button');
    box.type = 'button'; box.className = 'vy-box';
    box.dataset.noPress = '';
    box.innerHTML = '<span class="vy-box-in"></span>';
    boxIn = box.firstChild;
    box.addEventListener('pointerdown', (e) => tdown(e, lt));
    box.addEventListener('click', (e) => { e.preventDefault(); if (lt.dragged) { lt.dragged = false; return; } cleanBox(); });
    // поилка: клик — налить воды, перетащить — как миску
    water = document.createElement('button');
    water.type = 'button'; water.className = 'vy-water';
    water.dataset.noPress = '';
    water.innerHTML = '<span class="vy-water-in"></span>';
    waterIn = water.firstChild;
    water.addEventListener('pointerdown', (e) => tdown(e, wb));
    water.addEventListener('click', (e) => { e.preventDefault(); if (wb.dragged) { wb.dragged = false; return; } pour(); });
    boxFront = document.createElement('span');
    boxFront.className = 'vy-box-front';
    boxFront.setAttribute('aria-hidden', 'true');
    boxFront.hidden = true;
    cat = document.createElement('button');
    cat.type = 'button'; cat.className = 'vy-cat';
    // fx.js при нажатии уменьшает кнопку (scale: .94), а scale применяется поверх transform: translate —
    // весь сдвиг сжимался к левому верхнему углу, и схваченный Васян висел далеко от курсора
    cat.dataset.noPress = '';
    cat.setAttribute('aria-label', 'Котик Васян: нажми, чтобы погладить, или перетащи');
    cat.innerHTML = '<span class="vy-body"></span>';
    body = cat.firstChild;
    // карточка: мышью — при наведении, с клавиатуры — в фокусе, пальцем — на пару секунд после поглаживания
    card = document.createElement('span');
    card.className = 'vy-card';
    card.id = 'vyCard';
    card.setAttribute('role', 'tooltip');
    cat.appendChild(card);
    cat.setAttribute('aria-describedby', 'vyCard');
    cat.addEventListener('pointerdown', (e) => { lastPtr = e.pointerType; });
    cat.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') cardShow(); });
    cat.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cardHide(); });
    cat.addEventListener('focus', () => cardShow());
    cat.addEventListener('blur', () => cardHide());
    cat.addEventListener('pointerdown', down);
    cat.addEventListener('click', (e) => { e.preventDefault(); if (dragged) { dragged = false; return; } pet(); if (lastPtr === 'touch' || lastPtr === 'pen') cardShow(2500); });
    // любит — встречает сердечком, когда открываешь страницу
    if (bondLv() >= 3) setTimeout(() => { if (alive && cat && !BUSY.includes(mode) && !grumpy()) { hearts(2); say('love'); } }, 1500);
    document.body.append(box, water, bowl, cat, boxFront);
    measure();
    x = Math.min(innerWidth - 80, 90 + Math.random() * Math.max(40, innerWidth / 3));
    y = floorAt(x + 28); surf = null; shown = null; goal = null; wantEat = false; vx = 0; thrown = dropped = false;
    placeBowl(); placeBox(); placeWater();
    // только что вернули — приходит из-за левого края экрана и садится поодаль (сначала ждёт за краем, пока закроется
    // окно магазина); давний возврат — просто здесь
    if (comeIn && Date.now() - comeIn < 864e5) {
      x = -size.w - 24; y = floorAt(0); target = 60 + Math.random() * 140;
      mode = 'back'; dir = faced = 1; turnUntil = performance.now() + 1400;
    } else decide();
    comeIn = 0;
    lastT = performance.now(); mountedAt = lastT;
    raf = requestAnimationFrame(loop);
    // «Васян в гостях»: друзья видят его в этом окрасе и наряде; кто гладил и угощал, пока тебя не было, — через пару секунд
    sendLook();
    setTimeout(checkGuests, 2000);
  }
  function unmount() {
    alive = false; cancelAnimationFrame(raf);
    stopPlay(); tup(); up(); clearTimeout(bowlT);
    [cat, bowl, box, boxFront, water].forEach((el) => { if (el) el.remove(); });
    // в st.spill и st.poos остаётся: включат снова — рассыпанное у миски, кучки у лотка
    sps.forEach((q) => q.el.remove()); sps = [];
    poos.forEach((q) => q.el.remove()); poos = [];
    water = waterIn = waterSpr = null;
    cat = bowl = bowlIn = box = boxIn = boxFront = bubble = bowlSpr = boxSpr = card = null; cardOn = false; clearTimeout(cardT); roll = null; goal = null;
  }

  // ---------- пол и блоки ----------
  // пол — над закреплёнными внизу панелями (полоса «Сохранить» в Мнении, кнопка «?», нижние меню).
  // Свой для каждой полосы шириной 30 px: панель может занимать только часть ширины (полоса «Сохранить» —
  // средняя колонка), и рядом с ней пол остаётся у самого низа экрана — там стоит и миска
  const COL = 30;
  let cols = [];
  function measure() {
    let top = innerHeight;
    cols = [];
    for (let px = COL / 2; px < innerWidth; px += COL) {
      let t = innerHeight;
      for (const el of document.elementsFromPoint(px, innerHeight - 12)) {
        if (mine(el) || el === document.body || el === document.documentElement) continue;
        let n = el, found = false;
        while (n && n !== document.body) {
          const p = getComputedStyle(n).position;
          if (p === 'fixed' || p === 'sticky') { const r = n.getBoundingClientRect(); if (r.height < innerHeight * 0.5) t = Math.min(t, r.top); found = true; break; }
          n = n.parentElement;
        }
        if (found) break;
      }
      cols.push(t);
      top = Math.min(top, t);
    }
    floor = Math.max(0, innerHeight - top);
  }
  // линия пола под точкой x (в координатах окна)
  const floorAt = (px) => (cols.length ? cols[Math.max(0, Math.min(cols.length - 1, Math.floor(px / COL)))] : innerHeight) - 2;
  const mine = (el) => !!el && (el === cat || el === bowl || (cat && cat.contains(el)) || (bowl && bowl.contains(el)) || (toy && toy.el === el) || sps.some((q) => q.el.contains(el)) || (box && (el === box || box.contains(el))) || (water && (el === water || water.contains(el))) || (boxFront && boxFront.contains(el)) || poos.some((q) => q.el === el || q.el.contains(el)));
  const floorY = () => innerHeight - floor - 2;
  // выше, чем на REACH, за один прыжок не запрыгивает (прокрутка вверх, путь к миске) — идёт по плиткам
  const REACH = 320;
  // блоки, по верху которых можно ходить: крупные карточки, верхний край виден и ничем не закрыт.
  // Баннер профиля — «место в профиле»: котик садится не на верх баннера, а на его нижний край, рядом с аватаркой
  // (правее котика из профиля, если он есть) — туда он приходит, когда страницу домотали до самого верха
  const PLAT = '.card, .app, .lv-box, .panel, .feed-list > li, .tl-tile, .recs, .feed, section, .banner';
  const isSeat = (s) => !!(s && s.classList && s.classList.contains('banner'));
  // линия, на которой котик стоит: верх блока, у баннера — низ
  const edgeOf = (s, r = s.getBoundingClientRect()) => (isSeat(s) ? r.bottom : r.top);
  function seatLeft(r) {
    let left = r.left + 2;
    for (const el of document.querySelectorAll('#avaWrap, #avaWrap > .lv-pet')) { const q = el.getBoundingClientRect(); if (q.width && q.bottom > r.bottom - 160) left = Math.max(left, q.right + 12); }
    return left;
  }
  // можно ли встать на блок el: { el, r, top, seat } или null
  function platOf(el, fy = floorY()) {
    if (mine(el)) return null;
    const r = el.getBoundingClientRect(), seat = isSeat(el), top = seat ? r.bottom : r.top;
    if (r.width < 150 || r.height < 50 || top < (seat ? 110 : 80) || top > fy - 60 || r.left < 0 || r.right > innerWidth) return null;
    if (seat && r.right - seatLeft(r) < size.w + 20) return null; // рядом с аватаркой нет места
    const hit = document.elementFromPoint(r.left + r.width / 2, seat ? top - 3 : top + 3);
    return hit && (el === hit || el.contains(hit)) ? { el, r, top, seat } : null;
  }
  // все такие блоки; у вложенных с общим верхним краем остаётся внешний (первый по порядку)
  // плитки ищутся по всей странице — дорого: падает несколько вещей сразу (прокрутка уронила куски еды) — каждая
  // спрашивала заново, и сайт подлагивал. Ответ живёт 32 мс (два кадра)
  let platC = null, platAt = -1e9;
  function platforms() {
    const now = performance.now();
    if (platC && now - platAt < 32) return platC;
    platAt = now;
    platC = platScan();
    return platC;
  }
  function platScan() {
    const fy = floorY(), out = [];
    for (const el of document.querySelectorAll(PLAT)) {
      const p = platOf(el, fy);
      if (!p || out.some((q) => Math.abs(q.top - p.top) < 6 && Math.abs(q.r.left - p.r.left) < 6)) continue;
      out.push(p);
      if (out.length > 40) break;
    }
    return out;
  }
  const surfTop = (s, px = x) => (s ? edgeOf(s) : floorAt(px + size.w / 2));
  function bounds(s) {
    if (!s) return [6, innerWidth - size.w - 6];
    const r = s.getBoundingClientRect(), a = isSeat(s) ? seatLeft(r) : r.left + 2;
    return [a, Math.max(a, r.right - size.w - 2)];
  }
  const surfaceOk = (s) => {
    if (!s) return true;
    if (!s.isConnected) return false;
    const r = s.getBoundingClientRect(), top = edgeOf(s, r);
    return r.width >= 100 && top > 60 && top < floorY() - 30;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- миска: где стоит, как падает, рассыпанное ----------
  // x — левый край, y — линия, на которой стоит (как у котика); s — блок под ней (null — пол), ox — сдвиг от левого края
  // блока: блок уезжает при прокрутке — миска едет с ним. mode: rest — стоит, slide — едет по блоку (толкнули),
  // fall — падает, drag — в руке. rot — поворот в полёте (градусы), av — скорость вращения, tilt — наклон в руке;
  // flip — лежит вверх дном; by — отчего упала: drop (отпустили), scroll (уехал блок), push (столкнул Васян)
  const bw = { x: 10, y: 0, s: null, ox: 0, vx: 0, vy: 0, rot: 0, av: 0, tilt: 0, mode: 'rest', flip: false, by: '', w: 18 * K, h: 9 * K, dragged: false };
  // лоток — такая же вещь, только не кувыркается и его не толкают (mode: rest | fall | drag)
  const wb = { x: 0, y: 0, s: null, ox: 0, vx: 0, vy: 0, tilt: 0, mode: 'rest', by: '', w: 18 * K, h: 9 * K, dragged: false }; // поилка
  const lt = { x: 0, y: 0, s: null, ox: 0, vx: 0, vy: 0, tilt: 0, mode: 'rest', by: '', w: 24 * K, h: 7 * K, dragged: false };
  // рассыпанная еда — кучки там, где миска упала вверх дном (не больше трёх, самая старая пропадает):
  // [{ n, food, seed, el, x, y, s, ox, w, h, mode: rest | fall, vy }]; poos — кучки мимо лотка (до трёх), те же поля
  let sps = [], poos = [], bowlSpr = null, boxSpr = null, waterSpr = null, bowlT = 0, tpress = null;
  // вещь o (миска или рассыпанное) — на блок s (или на пол) в точку px; на карточке хоть 60 % вещи — на ней
  // рассыпанная еда (у неё есть поле food) на карточки не ложится — только на пол, иначе куски висят посреди страницы
  function setOn(o, s, px) {
    if (o.food !== undefined) s = null;
    o.s = s;
    if (s) {
      const r = s.getBoundingClientRect(), lo = isSeat(s) ? seatLeft(r) : r.left;
      px = clamp(px, lo - o.w * 0.3, Math.max(lo - o.w * 0.3, r.right - o.w * 0.7));
      o.ox = px - r.left;
    } else px = clamp(px, 4, Math.max(4, innerWidth - o.w - 4));
    o.x = px;
    onSurf(o);
  }
  // стоит — держится своего блока: x и y заново от его места
  function onSurf(o) {
    if (o.s) { const r = o.s.getBoundingClientRect(); o.x = r.left + o.ox; o.y = edgeOf(o.s, r); }
    else o.y = floorAt(o.x + o.w / 2);
  }
  // куда упала вещь, пролетев от prev до o.y: блок, через верх которого пролетела, пол (null) или ещё летит (undefined)
  function hitBelow(o, prev) {
    const cx = o.x + o.w / 2;
    const p = o.food === undefined && platforms().find((q) => cx >= (q.seat ? seatLeft(q.r) : q.r.left) && cx <= q.r.right && q.top >= prev - 2 && q.top <= o.y);
    if (p) return p.el;
    return o.y >= floorAt(cx) ? null : undefined;
  }
  function drawBowl() {
    if (!bowl) return;
    const s = sprite(bw.flip ? flipRows() : bowlRows(st.bowl, foodOf(st.food)), K);
    if (s !== bowlSpr) { bowlIn.innerHTML = s.svg; bowlSpr = s; bw.w = s.cw; bw.h = s.ch; }
    bowl.setAttribute('aria-label', bw.flip ? 'Миска Васяна вверх дном: нажми, чтобы поставить' : 'Миска Васяна: нажми, чтобы насыпать корм, или перетащи');
  }
  function paintBowl() {
    if (!bowl) return;
    // в полёте крутится шагами по 45°, как пиксельный спрайт; в руке — наклон по ходу
    const deg = bw.mode === 'fall' ? Math.round(bw.rot / 45) * 45 : bw.mode === 'drag' ? bw.tilt : 0;
    bowl.style.transform = `translate(${Math.round(bw.x)}px, ${Math.round(bw.y - bw.h)}px)`;
    bowlIn.style.transform = deg ? `rotate(${deg}deg)` : '';
  }
  // на место из прошлого захода: на полу, где оставили (bx), вверх дном — если так и лежала; рядом — рассыпанное
  function placeBowl() {
    Object.assign(bw, { mode: 'rest', flip: !!st.flip, vx: 0, vy: 0, rot: 0, av: 0, tilt: 0 });
    bowlSpr = null; drawBowl();
    setOn(bw, null, Number.isFinite(+st.bx) ? +st.bx : 10);
    // рассыпанное из прошлого захода — кусками у миски, рядком
    sps.forEach((q) => q.el.remove()); sps = [];
    st.spill.forEach((q, k) => makeSpill(1, q.food, q.seed, k));
    paintBowl();
  }
  function hopBowl() { if (!bowl) return; bowl.classList.remove('add'); void bowl.offsetWidth; bowl.classList.add('add'); }
  // приземлилась: присела от удара, пыль из-под края
  function bowlThud() {
    if (!bowl || calm) return;
    bowl.classList.remove('land'); void bowl.offsetWidth; bowl.classList.add('land');
    setTimeout(() => { if (bowl) bowl.classList.remove('land'); }, 320);
    dust(bw.x + bw.w / 2, bw.y, bw.w * 0.4);
  }
  // начала падать: why — отчего; vx, vy — с какой скоростью бросили, av — как крутится (градусов в секунду)
  function bowlFall(why, vx = 0, av = 0, vy = 0) {
    Object.assign(bw, { mode: 'fall', s: null, vx, vy, av: calm ? 0 : av, rot: 0, by: why });
    if (calm) {
      // «меньше движения»: без полёта — сразу туда, куда упала бы
      bowlLand(below(bw));
    }
  }
  function bowlLand(s) {
    // как легла: по повороту в полёте (и тому, как лежала до него) — дном вниз или вверх
    const turn = ((((bw.flip ? 180 : 0) + bw.rot) % 360) + 540) % 360 - 180;
    const flipNow = Math.abs(turn) > 90, was = bw.flip, why = bw.by;
    Object.assign(bw, { mode: 'rest', vx: 0, vy: 0, av: 0, rot: 0, tilt: 0, flip: flipNow });
    drawBowl(); // вверх дном — другая картинка (и высота): сначала она, потом место
    setOn(bw, s, bw.x);
    let spilt = false;
    if (flipNow && !was && st.bowl > 0) { spillOut(); spilt = true; }
    st.flip = bw.flip;
    if (!bw.s) st.bx = Math.round(bw.x);
    save();
    bowlThud();
    afterBowl(why, spilt);
  }
  // упала вверх дном — то, что было в миске, рассыпалось рядом
  function spillOut() {
    const n = st.bowl;
    st.bowl = 0;
    for (let i = 0; i < n; i++) makeSpill(1, st.food, undefined, i, true); // каждая порция — свой кусок, рядком
    save();
  }
  // кусок еды — рядом с миской, со стороны, где на блоке больше места; k — какой по счёту (кладутся рядком дальше от
  // миски); seed — как лёг
  // fly — вылетает из миски дугой (рассыпалась, насыпали через край), иначе — сразу на месте (загрузка, другая вкладка)
  function makeSpill(n, food, seed = newSeed(), k = 0, fly = false) {
    const q = { n, food, seed, x: 0, y: 0, s: null, ox: 0, w: 0, h: 0, mode: 'rest', vy: 0, el: document.createElement('span') };
    q.el.className = 'vy-spill';
    q.el.setAttribute('aria-hidden', 'true');
    q.el.dataset.noPress = '';
    // кучку можно утащить и бросить, как миску: где встанет — туда Васян и пойдёт доедать (pileLand)
    // preventDefault: иначе нажатие на кусок начинало выделять текст страницы под ним, и кусок не тащился
    q.el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); tdown(e, q); });
    document.body.insertBefore(q.el, bowl && bowl.parentNode === document.body ? bowl : null);
    sps.push(q);
    if (sps.length > MAX_PILES) sps.shift().el.remove();
    drawSpill(q);
    const r = bw.s ? bw.s.getBoundingClientRect() : null, lo = r ? r.left : 0, hi = r ? r.right : innerWidth;
    const step = (q.w + K) * k, left = bw.x - lo > hi - (bw.x + bw.w);
    setOn(q, bw.s, clamp(left ? bw.x - q.w + 2 * K - step : bw.x + bw.w - 2 * K + step, lo + 2, hi - q.w - 2));
    // из миски — вверх и в сторону, где больше места (каждый следующий кусок дальше), кувыркаясь; упадёт — stepPile
    if (fly && !calm && bowl) {
      Object.assign(q, { mode: 'fall', s: null, x: bw.x + bw.w / 2 - q.w / 2, y: bw.y - bw.h * 0.55,
        vx: (left ? -1 : 1) * (80 + k * 60 + Math.random() * 50), vy: -(260 + Math.random() * 140), av: (Math.random() < 0.5 ? -1 : 1) * (300 + Math.random() * 420), rot: 0 });
    }
    paintPile(q);
    keepSpills();
  }
  const keepSpills = () => { st.spill = sps.map((q) => ({ n: q.n, food: q.food, seed: q.seed })); dirty.spill = true; };
  // куда вещь встанет, если упадёт отсюда: ближний блок под ней или пол (null) — для «меньше движения», без полёта
  function below(o) {
    const cx = o.x + o.w / 2;
    const p = platforms().filter((q) => cx >= (q.seat ? seatLeft(q.r) : q.r.left) && cx <= q.r.right && q.top >= o.y - 2).sort((a, b) => a.top - b.top)[0];
    return p ? p.el : null;
  }
  function drawSpill(q) { const s = sprite(spillRows(q.n, foodOf(q.food), q.seed), K); q.el.innerHTML = s.svg; q.w = s.cw; q.h = s.ch; }
  // место не поменялось — стиль не трогаем: куски лежат, а кадры идут
  function paintPile(q) { const tf = `translate(${Math.round(q.x)}px, ${Math.round(q.y - q.h)}px)${q.rot ? ` rotate(${Math.round(q.rot)}deg)` : ''}`; if (q.tf !== tf) { q.tf = tf; q.el.style.transform = tf; } }
  function dropSpill(q) { q.el.remove(); sps = sps.filter((v) => v !== q); keepSpills(); }
  // куски на одном блоке не лежат друг на друге и не залезают в миску, лоток и поилку. Раньше куски только отталкивались
  // от соседей — в тесноте (между миской и поилкой) застревали внахлёст и в поилке и дёргались. Теперь у каждого куска
  // своё место: ближайшее свободное к тому, где он лежит (миска, лоток и поилка заняты, занятое кусками раньше по списку sps —
  // тоже), и кусок плавно, по паре пикселей за кадр, едет к нему; край блока или экрана держит. Порядок — по списку, а не по x:
  // при сортировке по x кучки в тесноте перескакивали друг через друга, порядок менялся каждый кадр, и они не останавливались
  function nudge(q, d) {
    const r = q.s ? q.s.getBoundingClientRect() : null;
    const nx = clamp(q.x + d, r ? (isSeat(q.s) ? seatLeft(r) : r.left) : 4, (r ? r.right : innerWidth - 4) - q.w);
    if (q.s) q.ox += nx - q.x;
    q.x = nx;
  }
  // ближайшее к want место шириной w в [lo, hi], не задевающее занятые отрезки busy ([от, до]); места нет — want
  function freeSpot(want, w, lo, hi, busy) {
    let best = null;
    for (const c0 of [want, ...busy.flatMap(([a, b]) => [a - w, b])]) {
      const c = clamp(c0, lo, Math.max(lo, hi - w));
      if (busy.some(([a, b]) => c < b - 0.5 && c + w > a + 0.5)) continue;
      if (best === null || Math.abs(c - want) < Math.abs(best - want)) best = c;
    }
    return best === null ? clamp(want, lo, Math.max(lo, hi - w)) : best;
  }
  function separate(dt) {
    const step = Math.max(1, 150 * dt), on = new Map();
    for (const q of sps) if (q.mode === 'rest') { const k = q.s || null; if (!on.has(k)) on.set(k, []); on.get(k).push(q); }
    for (const [s, list] of on) {
      const r = s ? s.getBoundingClientRect() : null;
      const lo = r ? (isSeat(s) ? seatLeft(r) : r.left) : 4, hi = r ? r.right : innerWidth - 4;
      const busy = [[bw, bowl], [lt, box], [wb, water]].filter(([o, el]) => el && o.mode === 'rest' && o.s === s).map(([o]) => [o.x - K, o.x + o.w + K]);
      for (const q of list) {
        const x = freeSpot(q.x, q.w, lo, hi, busy);
        busy.push([x, x + q.w]);
        if (Math.abs(x - q.x) > 0.5) nudge(q, Math.sign(x - q.x) * Math.min(Math.abs(x - q.x), step));
      }
    }
  }
  // кусок долетел до воды в поилке
  function inWater(q) {
    if (!water || !st.water || wb.mode !== 'rest') return false;
    const cx = q.x + q.w / 2, top = wb.y - wb.h * 0.6;
    return cx > wb.x && cx < wb.x + wb.w && q.y >= top && q.y <= wb.y + 6;
  }
  // кучку корма отпустили или бросили: летит и падает на блок или пол («меньше движения» — сразу туда)
  function pileFall(q, vx = 0, vy = 0) {
    Object.assign(q, { mode: 'fall', s: null, vx, vy });
    if (calm) { q.mode = 'rest'; q.vx = q.vy = 0; setOn(q, below(q), q.x); pileLand(q); }
  }
  // кучка корма встала на новое место (перенесли, бросили, уехала при прокрутке) — Васян идёт её собирать
  function pileLand() { keepSpills(); afterBowl('drop'); }
  // кучка (рассыпанное, кучка мимо лотка): держится своего блока, блок уехал — падает; в руке — за пальцем (tmove)
  function stepPile(q, dt) {
    if (q.mode === 'drag') { paintPile(q); return; }
    if (q.mode === 'fall') {
      const prev = q.y;
      q.vy = Math.min(1700, q.vy + 2200 * dt); q.y += q.vy * dt;
      if (q.vx) {
        q.x += q.vx * dt; q.vx *= Math.max(0, 1 - 1.5 * dt);
        if (q.x < 4) { q.x = 4; q.vx = Math.abs(q.vx) * 0.4; } else if (q.x > innerWidth - q.w - 4) { q.x = innerWidth - q.w - 4; q.vx = -Math.abs(q.vx) * 0.4; }
      }
      if (q.av) q.rot = (q.rot || 0) + q.av * dt; // кувыркается в полёте
      if (q.vy > 0 && !q.splashed && inWater(q)) { // кусок плюхнулся в поилку: брызги, и он выскакивает рядом
        splash(q.x + q.w / 2, wb.y - wb.h * 0.6, 14, 80);
        const dir = q.x + q.w / 2 < wb.x + wb.w / 2 ? -1 : 1;
        Object.assign(q, { splashed: true, vy: -220, vx: dir * 110, av: dir * 420 });
      }
      const hit = q.vy > 0 ? hitBelow(q, prev) : undefined;
      if (hit !== undefined) {
        setOn(q, hit, q.x);
        // с размаху — подпрыгивает разок, потом ложится; приземлился — сплющился (.land)
        if (!calm && !q.bounced && q.vy > 420) { Object.assign(q, { bounced: true, mode: 'fall', s: null, vy: -q.vy * 0.3, vx: (q.vx || 0) * 0.5, av: (q.av || 0) * 0.5 }); q.y -= 1; }
        else {
          Object.assign(q, { mode: 'rest', vy: 0, vx: 0, av: 0, rot: 0, bounced: false, splashed: false });
          if (!calm) { q.el.classList.remove('land'); void q.el.offsetWidth; q.el.classList.add('land'); }
          if (sps.includes(q)) pileLand(q);
        }
      }
    } else if (q.s && !surfaceOk(q.s)) {
      // «меньше движения»: без полёта — сразу туда, куда упала бы (как миска)
      if (calm) setOn(q, below(q), q.x); else { q.mode = 'fall'; q.s = null; q.vy = 0; }
    } else onSurf(q);
    paintPile(q);
  }
  // миска, лоток и кучки — каждый кадр: полёт, скольжение, держатся своего блока (уехал при прокрутке — падают)
  function stepThings(dt) {
    if (!bowl || !box) return;
    if (bw.mode === 'fall') {
      const prev = bw.y;
      bw.vy = Math.min(1700, bw.vy + 2200 * dt); bw.y += bw.vy * dt; bw.x += bw.vx * dt; bw.rot += bw.av * dt;
      if (bw.x < 4) { bw.x = 4; bw.vx = Math.abs(bw.vx) * 0.4; } else if (bw.x > innerWidth - bw.w - 4) { bw.x = innerWidth - bw.w - 4; bw.vx = -Math.abs(bw.vx) * 0.4; }
      if (bw.vy > 0) { const hit = hitBelow(bw, prev); if (hit !== undefined) bowlLand(hit); }
    } else if (bw.mode !== 'drag') {
      // карточку прокрутили: падает, бывает — кувырком
      if (bw.s && !surfaceOk(bw.s)) bowlFall('scroll', 0, Math.random() < 0.45 ? (Math.random() < 0.5 ? -1 : 1) * (240 + Math.random() * 360) : 0);
      else { if (bw.mode === 'slide') slideBowl(dt); if (bw.mode !== 'fall') onSurf(bw); }
    }
    paintBowl();
    if (lt.mode === 'fall') {
      const prev = lt.y;
      lt.vy = Math.min(1700, lt.vy + 2200 * dt); lt.y += lt.vy * dt; lt.x += lt.vx * dt;
      if (lt.x < 4) { lt.x = 4; lt.vx = Math.abs(lt.vx) * 0.4; } else if (lt.x > innerWidth - lt.w - 4) { lt.x = innerWidth - lt.w - 4; lt.vx = -Math.abs(lt.vx) * 0.4; }
      if (lt.vy > 0) { const hit = hitBelow(lt, prev); if (hit !== undefined) boxLand(hit); }
    } else if (lt.mode !== 'drag') {
      if (lt.s && !surfaceOk(lt.s)) boxFall('scroll'); else onSurf(lt);
    }
    paintBox();
    if (water) {
      if (wb.mode === 'fall') {
        const prev = wb.y;
        wb.vy = Math.min(1700, wb.vy + 2200 * dt); wb.y += wb.vy * dt; wb.x += wb.vx * dt;
        if (wb.x < 4) { wb.x = 4; wb.vx = Math.abs(wb.vx) * 0.4; } else if (wb.x > innerWidth - wb.w - 4) { wb.x = innerWidth - wb.w - 4; wb.vx = -Math.abs(wb.vx) * 0.4; }
        // летит с водой и задела котика — облила его
        if (st.water > 0 && !wb.splashed && cat && !cat.hidden && !leaving && wb.x < x + size.w && wb.x + wb.w > x && wb.y - wb.h < y && wb.y > y - size.h) { wb.splashed = true; splashCat(); }
        if (wb.vy > 0) { const hit = hitBelow(wb, prev); if (hit !== undefined) waterLand(hit); }
      } else if (wb.mode !== 'drag') {
        if (wb.s && !surfaceOk(wb.s)) waterFall('scroll'); else onSurf(wb);
      }
      paintWater();
    }
    for (const q of sps) stepPile(q, dt);
    separate(dt);
    for (const q of poos) stepPile(q, dt);
  }
  // толкнули: едет по блоку и тормозит; съехала за край карточки — падает, кувыркаясь в ту же сторону
  function slideBowl(dt) {
    const d = bw.vx * dt;
    bw.vx *= Math.max(0, 1 - 2.4 * dt);
    if (bw.s) {
      bw.ox += d;
      const r = bw.s.getBoundingClientRect(), c = r.left + bw.ox + bw.w / 2;
      if (c < (isSeat(bw.s) ? seatLeft(r) : r.left) || c > r.right) {
        bw.x = r.left + bw.ox;
        bowlFall('push', bw.vx, Math.sign(bw.vx) * (260 + Math.random() * 380));
        return;
      }
    } else {
      bw.x += d;
      if (bw.x < 4) { bw.x = 4; bw.vx = Math.abs(bw.vx) * 0.4; } else if (bw.x > innerWidth - bw.w - 4) { bw.x = innerWidth - bw.w - 4; bw.vx = -Math.abs(bw.vx) * 0.4; }
    }
    if (Math.abs(bw.vx) < 10) { bw.vx = 0; bw.mode = 'rest'; if (!bw.s) { st.bx = Math.round(bw.x); save(); } }
  }

  // ---------- миску, лоток и кучки корма можно утащить мышкой или пальцем ----------
  // o — bw (миска), lt (лоток) или кучка корма из sps; o.dragged — тащили, и клик после этого — не клик
  const elOf = (o) => (o === bw ? bowl : o === lt ? box : o === wb ? water : o && o.el && o.el.isConnected ? o.el : null);
  function tdown(e, o) {
    if (e.button > 0 || o.mode === 'fall' || tpress) return;
    tpress = { o, x: e.clientX, y: e.clientY, id: e.pointerId, pts: [[performance.now(), e.clientX, e.clientY]] };
    o.dragged = false;
    addEventListener('pointermove', tmove); addEventListener('pointerup', tup); addEventListener('pointercancel', tup);
  }
  function tmove(e) {
    const p = tpress;
    if (!p || e.pointerId !== p.id || !elOf(p.o)) return;
    // кнопку отпустили где-то, где pointerup не дошёл, — отпустить и здесь
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) { tup(e); return; }
    const o = p.o;
    if (!o.dragged && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
    const t = performance.now(), pts = p.pts;
    if (!o.dragged) { o.dragged = true; Object.assign(o, { mode: 'drag', s: null, vx: 0, vy: 0 }); elOf(o).classList.add('drag'); }
    pts.push([t, e.clientX, e.clientY]);
    while (pts.length > 2 && t - pts[0][0] > 100) pts.shift();
    // в руке покачивается по ходу — шагами по 15°
    const v = t > pts[0][0] ? (e.clientX - pts[0][1]) / ((t - pts[0][0]) / 1000) : 0;
    o.tilt = calm ? 0 : clamp(Math.round(v / 500) * 15, -30, 30);
    o.x = e.clientX - o.w / 2; o.y = e.clientY + o.h / 2;
  }
  function tup(e) {
    if (e && tpress && e.pointerId !== tpress.id) return;
    removeEventListener('pointermove', tmove); removeEventListener('pointerup', tup); removeEventListener('pointercancel', tup);
    const p = tpress;
    tpress = null;
    if (!p || !p.o.dragged || !elOf(p.o)) return;
    const o = p.o;
    elOf(o).classList.remove('drag');
    // отпустили — падает; брошенная (скорость за последние ~0,1 с) летит, миска ещё и кувыркается. Подержал на месте
    // и отпустил — просто падает, без броска
    const a = p.pts[0], b = p.pts[p.pts.length - 1], dt = b[0] > a[0] && performance.now() - b[0] < 80 ? (b[0] - a[0]) / 1000 : 0;
    const tvx = dt ? clamp((b[1] - a[1]) / dt, -1500, 1500) : 0, tvy = dt ? clamp((b[2] - a[2]) / dt, -1200, 1500) : 0;
    o.tilt = 0;
    if (o === bw) bowlFall('drop', tvx * 0.8, clamp(tvx * 0.6, -720, 720), tvy * 0.8);
    else if (o === lt) boxFall('drop', tvx * 0.5, tvy * 0.6);
    else if (o === wb) waterFall('drop', tvx * 0.5, tvy * 0.6);
    else pileFall(o, tvx * 0.5, tvy * 0.6);
  }
  // клик: перевёрнутую — поставить обратно (пустой: всё рассыпалось), иначе — насыпать
  function bowlClick() {
    if (bw.mode !== 'rest' && bw.mode !== 'slide') return;
    if (bw.flip) { bw.flip = false; st.flip = false; save(); drawBowl(); hopBowl(); return; }
    feed();
  }

  // ---------- лоток: рисунок, место, падение, уборка; кучки мимо лотка ----------
  function drawBox() {
    if (!box) return;
    const s = sprite(boxRows(st.box.n, boxSkin), K);
    if (s !== boxSpr) { boxIn.innerHTML = s.svg; boxSpr = s; lt.w = s.cw; lt.h = s.ch; boxFront.innerHTML = sprite(boxFrontRows(boxSkin), K).svg; }
    // грязный — над ним вонь
    const dirty = st.box.n >= BOX_FULL;
    let sk = box.querySelector('.vy-stink');
    if (dirty && !sk) { sk = document.createElement('span'); sk.className = 'vy-stink'; sk.innerHTML = sprite(STINK, K * 0.8, false).svg; box.appendChild(sk); }
    else if (!dirty && sk) sk.remove();
    box.setAttribute('aria-label', st.box.n ? 'Лоток Васяна: нажми, чтобы убрать, или перетащи' : 'Лоток Васяна: чистый, его можно перетащить');
  }
  function paintBox() {
    if (!box) return;
    const tr = `translate(${Math.round(lt.x)}px, ${Math.round(lt.y - lt.h)}px)`;
    box.style.transform = tr;
    boxIn.style.transform = lt.mode === 'drag' && lt.tilt ? `rotate(${lt.tilt}deg)` : '';
    // передняя стенка — поверх котика, пока он в лотке
    const inBox = mode === 'litter' && lt.mode === 'rest';
    if (boxFront.hidden === inBox) boxFront.hidden = !inBox;
    if (inBox) boxFront.style.transform = tr;
  }
  // на место из прошлого захода: на полу, где оставили (ещё не двигали — справа); кучки мимо — тоже на полу
  function placeBox() {
    Object.assign(lt, { mode: 'rest', vx: 0, vy: 0, tilt: 0 });
    boxSpr = null; drawBox();
    setOn(lt, null, st.box.x != null ? st.box.x : innerWidth * 0.72);
    poos.forEach((q) => q.el.remove()); poos = [];
    st.poos.forEach((p) => makePoo(null, p.x, p.id));
    paintBox();
  }
  function hopBox() { if (!box) return; box.classList.remove('add'); void box.offsetWidth; box.classList.add('add'); }
  function boxFall(why, fvx = 0, fvy = 0) {
    Object.assign(lt, { mode: 'fall', s: null, vx: fvx, vy: fvy, by: why });
    if (calm) boxLand(below(lt));
  }
  function boxLand(s) {
    Object.assign(lt, { mode: 'rest', vx: 0, vy: 0, tilt: 0 });
    setOn(lt, s, lt.x);
    if (!lt.s) { st.box.x = Math.round(lt.x); save(); }
    if (!box || calm) return;
    box.classList.remove('land'); void box.offsetWidth; box.classList.add('land');
    setTimeout(() => { if (box) box.classList.remove('land'); }, 320);
    dust(lt.x + lt.w / 2, lt.y, lt.w * 0.4);
  }
  // ---------- поилка: рисунок, место, падение, налить, попить ----------
  function drawWater() {
    if (!water) return;
    const s = sprite(waterRows(st.water, bowlSkin), K);
    if (s !== waterSpr) { waterIn.innerHTML = s.svg; waterSpr = s; wb.w = s.cw; wb.h = s.ch; }
    water.setAttribute('aria-label', st.water ? 'Поилка Васяна: нажми, чтобы долить воды, или перетащи' : 'Поилка Васяна: пустая — нажми, чтобы налить воды');
  }
  function paintWater() {
    if (!water) return;
    water.style.transform = `translate(${Math.round(wb.x)}px, ${Math.round(wb.y - wb.h)}px)`;
    waterIn.style.transform = wb.mode === 'drag' && wb.tilt ? `rotate(${wb.tilt}deg)` : '';
  }
  // на место из прошлого захода (на полу); ещё не двигали — рядом с миской
  function placeWater() {
    Object.assign(wb, { mode: 'rest', vx: 0, vy: 0, tilt: 0 });
    waterSpr = null; drawWater();
    setOn(wb, null, st.wx != null ? st.wx : Math.min(innerWidth - wb.w - 8, bw.x + bw.w + 70));
    paintWater();
  }
  function hopWater() { if (!water) return; water.classList.remove('add'); void water.offsetWidth; water.classList.add('add'); }
  function waterFall(why, fvx = 0, fvy = 0) {
    wb.splashed = false;
    Object.assign(wb, { mode: 'fall', s: null, vx: fvx, vy: fvy, by: why });
    if (calm) waterLand(below(wb));
  }
  function waterLand(s) {
    Object.assign(wb, { mode: 'rest', vx: 0, vy: 0, tilt: 0 });
    setOn(wb, s, wb.x);
    if (!wb.s) { st.wx = Math.round(wb.x); save(); }
    // поставили поилку с водой туда, куда можно дойти, а он хочет пить — пойдёт
    if (st.thirst > 50 && st.water > 0) setTimeout(() => { if (alive && cat && !awayNow() && !BUSY.includes(mode) && !['eat', 'goEat', 'drink', 'drag', 'fall', 'jump', 'climb', 'prep', 'push', 'scared', 'litter'].includes(mode)) goDrink(); }, 500);
    if (!water || calm) return;
    water.classList.remove('land'); void water.offsetWidth; water.classList.add('land');
    setTimeout(() => { if (water) water.classList.remove('land'); }, 320);
    dust(wb.x + wb.w / 2, wb.y, wb.w * 0.4);
  }
  // налить: по одному, до трёх («+1»); полную — уже некуда. Хочет пить — сразу идёт
  function pour() {
    if (wb.mode !== 'rest') return;
    if (st.water >= 3) { hopWater(); return; }
    st.water += 1; save(); drawWater(); hopWater();
    floatText(water, '+1');
    if (st.thirst > 50 && !['eat', 'goEat', 'drink', 'drag', 'fall', 'jump', 'climb', 'prep', 'push'].includes(mode)) goDrink();
  }
  // облили из поилки: вода вылилась, Васян мокрый и злой, отношения сильно вниз; несколько секунд ходит и дрожит,
  // потом стряхивает воду (shakeOff)
  function splash(cx, cy, n, spread) {
    if (calm) return;
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.className = 'vy-crumb';
      c.setAttribute('aria-hidden', 'true');
      c.style.left = Math.round(cx + (Math.random() - 0.5) * spread * 0.5) + 'px';
      c.style.top = Math.round(cy + (Math.random() - 0.5) * 14) + 'px';
      c.style.background = Math.random() < 0.5 ? WATER.W : WATER.V;
      c.style.setProperty('--dx', Math.round((Math.random() - 0.5) * spread) + 'px');
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 640);
    }
  }
  function splashCat() {
    const t = performance.now();
    st.water = 0; drawWater();
    st.wetUntil = Date.now() + 8000 + Math.random() * 3000;
    annoy(45); bond(-15, 'splash', 3000);
    save();
    splash(x + size.w / 2, y - size.h / 2, 12, 70);
    if (cat) cat.classList.add('wet');
    if (leaving) return;
    if (!BUSY.includes(mode)) { stopPlay(); goal = null; mode = 'hiss'; until = t + 950; dir = wb.x + wb.w / 2 < x + size.w / 2 ? -1 : 1; faced = dir; hop(); }
    say('hiss');
  }
  function shakeOff(t) {
    st.wetUntil = 0; save();
    if (!cat) return;
    cat.classList.remove('wet');
    stopPlay(); goal = null;
    mode = 'shake'; until = t + 1100;
    cat.classList.remove('shaking'); void cat.offsetWidth; cat.classList.add('shaking');
    splash(x + size.w / 2, y - size.h / 2, 16, 110);
  }
  // ---------- уход навсегда: отношения упали до нуля ----------
  // спрыгивает на пол, молча идёт к ближнему краю экрана и уходит. Сервер запоминает (POST /shop/vasyan/gone):
  // Васяна больше нет ни на одном устройстве аккаунта. Миска, лоток и поилка уходят вместе с ним
  let leaving = false, dripT = 0;
  function startLeave() {
    if (leaving || st.gone || !cat) return;
    leaving = true; stopPlay(); goal = null; wantEat = false;
    if (surf && !BUSY.includes(mode)) { jumpTo(null, x); return; } // встанет на пол — decide → leaveWalk
    if (!BUSY.includes(mode)) leaveWalk();
  }
  function leaveWalk() {
    dir = x + size.w / 2 < innerWidth / 2 ? -1 : 1; faced = dir;
    target = dir < 0 ? -size.w - 20 : innerWidth + 20;
    mode = 'leave'; say('hmph');
  }
  function goneForever() {
    if (st.gone) return;
    st.gone = Date.now(); st.goneSent = 0; save();
    bigText('Васян ушёл навсегда');
    sendGone();
    unmount();
    document.dispatchEvent(new CustomEvent('casualhub:vasyan-gone'));
  }
  // надпись над котиком, подольше обычной: «Васян ушёл навсегда», «Васян вернулся»
  function bigText(text) {
    const p = document.createElement('span');
    p.className = 'vy-plus long'; p.textContent = text;
    p.style.left = Math.round(clamp(x, 10, innerWidth - 180)) + 'px'; p.style.top = Math.round(y - 60) + 'px';
    document.body.appendChild(p); setTimeout(() => p.remove(), 2600);
  }
  // сервер узнаёт, что Васян ушёл: не дошло (нет сети, нет входа) — отправится снова, когда хозяин зайдёт (homeCheck)
  function sendGone() {
    try {
      const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null'), tk = u && (JSON.parse(localStorage.getItem('casualhub.tokens.v1') || 'null') || {})[u.id];
      if (!tk) return;
      fetch('/api/shop/vasyan/gone', { method: 'POST', headers: { authorization: 'Bearer ' + tk } })
        .then((r) => { if (r.ok && st.gone && !st.goneSent) { st.goneSent = 1; save(); } }).catch(() => {});
    } catch (e) {}
  }

  // ---------- вернули ----------
  // ушёл навсегда — вернуть можно в магазине: письмо с извинениями и рофланы (POST /shop/vasyan/back). Когда вернули, знает
  // сервер (/levels/me → levels-ui.js → casualhub.vasyan.back, время сервера). Возврат новее того, что этот браузер уже
  // видел (st.backAt), — Васян снова здесь, но сторонится: дружбу заслуживать заново. Свежий — приходит из-за края экрана
  const BACK_KEY = 'casualhub.vasyan.back', BACK_BOND = 15;
  let comeIn = 0; // когда вернули, если котик должен прийти из-за края экрана, как только появится на странице
  function checkBack() {
    let back = 0;
    try { back = +localStorage.getItem(BACK_KEY) || 0; } catch (e) {}
    if (back > st.backAt) comeBack(back);
  }
  function comeBack(back) {
    const fresh = Date.now() - back < 864e5;
    // вернулся к тому, кто его довёл, — сторонится; давний возврат (новый браузер) отношения здесь не трогает
    if (st.gone || fresh) { st.bond = BACK_BOND; st.anger = 0; st.wetUntil = 0; }
    st.backAt = back; st.gone = 0; st.goneSent = 0; leaving = false;
    save();
    if (alive) { cardRefresh(); return; }
    comeIn = fresh ? back : 0;
    if (own() && !st.off) mount();
  }
  function goDrink() { return st.water > 0 && !!water && wb.mode === 'rest' && goToThing(wb, 'drink'); }
  // лакает — капли брызгают из поилки
  function drops() {
    if (calm || !water) return;
    const r = water.getBoundingClientRect();
    for (let i = 0; i < 2; i++) {
      const c = document.createElement('i');
      c.className = 'vy-crumb';
      c.setAttribute('aria-hidden', 'true');
      c.style.left = Math.round(r.left + r.width * (0.3 + Math.random() * 0.4)) + 'px';
      c.style.top = Math.round(r.top + r.height * 0.3) + 'px';
      c.style.background = i ? WATER.V : WATER.W;
      c.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 24) + 'px');
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 640);
    }
  }
  // попил: воды меньше на одно, жажда прошла; умывается
  function finishDrink(t) {
    drank(); goal = null;
    mode = 'wash'; washT0 = t; until = t + 2600 + Math.random() * 1400;
  }
  // надпись над вещью и вверх: «+1» у миски, «чисто!» у лотка
  function floatText(el, text) {
    const r = el.getBoundingClientRect(), p = document.createElement('span');
    p.className = 'vy-plus'; p.textContent = text;
    p.style.left = Math.round(r.left + r.width / 2 - 12) + 'px'; p.style.top = Math.round(r.top - 18) + 'px';
    document.body.appendChild(p); setTimeout(() => p.remove(), 1000);
  }
  // убрать лоток (и кучки мимо него): чисто — Васян добреет, а рядом — ещё и радуется
  function cleanBox() {
    if (lt.mode !== 'rest') return;
    if (!st.box.n && !poos.length) { hopBox(); return; }
    st.box.n = 0;
    poos.forEach((q) => q.el.remove()); poos = []; keepPoos();
    soothe(12); bond(3, 'clean', 20000); save(); drawBox(); hopBox();
    floatText(box, 'чисто!');
    if (alive && !grumpy() && !BUSY.includes(mode) && Math.abs(lt.x + lt.w / 2 - (x + size.w / 2)) < 420) hearts(2);
  }
  // кучка мимо лотка (лоток был грязный): на блоке s (или полу) в точке px; клик — убрать
  function makePoo(s, px, id = newSeed()) {
    const q = { id, x: 0, y: 0, s: null, ox: 0, w: 0, h: 0, mode: 'rest', vy: 0, el: document.createElement('button') };
    q.el.type = 'button'; q.el.className = 'vy-poo'; q.el.dataset.noPress = '';
    q.el.setAttribute('aria-label', 'Убрать за Васяном');
    const sp = sprite(pooRows(), K);
    q.el.innerHTML = sp.svg + `<span class="vy-stink">${sprite(STINK, K * 0.6, false).svg}</span>`;
    q.w = sp.cw; q.h = sp.ch;
    q.el.addEventListener('click', (e) => { e.preventDefault(); floatText(q.el, 'чисто!'); q.el.remove(); poos = poos.filter((v) => v !== q); keepPoos(); soothe(4); save(); });
    document.body.insertBefore(q.el, box && box.parentNode === document.body ? box : null);
    poos.push(q);
    if (poos.length > 3) poos.shift().el.remove();
    setOn(q, s, px);
    paintPile(q);
  }
  const keepPoos = () => { st.poos = poos.map((q) => ({ x: Math.round(q.x), id: q.id })); dirty.poos = true; };

  // ---------- корм и ласка ----------
  function feed() {
    // полная — насыпали через край: порция просыпается рядом кучкой (её можно унести куда угодно, Васян найдёт)
    if (st.bowl >= 3) {
      if (bw.mode !== 'rest' || sps.length >= MAX_PILES) { say('love'); return; }
      makeSpill(1, st.food, undefined, sps.filter((q) => q.s === bw.s && q.mode === 'rest').length, true); save(); hopBowl();
      afterBowl('drop');
      return;
    }
    st.bowl += 1; st.seed = newSeed(); save(); drawBowl(); // насыпали — корм лёг по-новому
    hopBowl();
    floatText(bowl, '+1');
    if (st.hunger > 60 && !['eat', 'goEat', 'drink', 'drag', 'fall', 'jump', 'climb', 'prep', 'push'].includes(mode)) goEat();
  }
  // крошки еды, пока ест (цвета — из палитры еды); миска при этом подрагивает
  function crumbs(o) {
    const el = o && o !== bw ? o.el : bowl;
    if (!el) return;
    if (el === bowl) { bowl.classList.remove('nom'); void bowl.offsetWidth; bowl.classList.add('nom'); }
    if (calm) return;
    const r = el.getBoundingClientRect(), cols = crumbColors(foodOf(el === bowl ? st.food : o.food));
    for (let i = 0; i < 2; i++) {
      const c = document.createElement('i');
      c.className = 'vy-crumb';
      c.setAttribute('aria-hidden', 'true');
      c.style.left = Math.round(r.left + r.width * (0.3 + Math.random() * 0.45)) + 'px';
      c.style.top = Math.round(r.top + r.height * 0.35) + 'px';
      c.style.background = cols.length ? cols[Math.floor(Math.random() * cols.length)] : '#D39A5E';
      c.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 30) + 'px');
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 640);
    }
  }
  function hop() { if (!cat) return; cat.classList.remove('hop'); void cat.offsetWidth; cat.classList.add('hop'); }
  // несколько сердечек вразлёт
  function hearts(n) {
    if (!cat) return;
    n = Math.min(n, 8 - cat.querySelectorAll('.vy-heart').length);
    for (let i = 0; i < n; i++) {
      const h = document.createElement('span');
      h.className = 'vy-heart';
      h.innerHTML = sprite(HEART, K * 0.75).svg;
      h.style.left = 25 + Math.random() * 50 + '%';
      h.style.animationDelay = i * 0.2 + 's';
      cat.appendChild(h);
      setTimeout(() => h.remove(), 1400 + i * 200);
    }
  }
  // ---------- злость ----------
  // st.anger 0–100: тыкают часто (больше трёх кликов за пару секунд), напугали, бросили, уронили с высоты, лоток
  // грязный — злится. Гладят по одному разу, кормят, убирают лоток — отходит; и само, по пункту за 5 секунд.
  // С GRUMPY дуется: не мурчит, не бежит к курсору и на зов. С CROSS злой: глаза-щёлочки, венка над головой, сидит
  // спиной, тронешь — шипит и отмахивается лапой, назло толкает миску
  const GRUMPY = 30, CROSS = 55;
  const grumpy = () => st.anger >= GRUMPY, cross = () => st.anger >= CROSS;

  // ---------- отношения ----------
  // st.bond 0–100 — насколько Васян к тебе привязан. Растёт от заботы: погладил без спешки, поел (в том числе корм,
  // который ты разложил), убрал лоток. Падает, когда его бросают, пугают частыми кликами, шипит на тебя, лоток грязный.
  // Ступени — BOND: на нижней от ласки иногда отходит («хмф»), с «Любит» мурчит дольше, сердечек больше и встречает
  // сердечком, когда открываешь страницу. Ступень — в подсказке у котика, в магазине (CasualVasyan.bond) и надписью,
  // когда меняется. У одного действия — пауза (bondCd), чтобы закликиванием дружбу не набить
  const BOND = [[0, 'Сторонится', 'Васян тебя сторонится'], [20, 'Привыкает', 'Васян к тебе привыкает'], [40, 'Доверяет', 'Васян тебе доверяет'],
    [60, 'Любит', 'Васян тебя любит'], [80, 'Обожает', 'Васян тебя обожает']];
  const bondLv = (v = st.bond) => BOND.reduce((k, [min], i) => (v >= min ? i : k), 0);
  const bondInfo = () => { const lv = bondLv(); return { v: Math.round(st.bond), lv, name: BOND[lv][1], text: BOND[lv][2], next: BOND[lv + 1] ? BOND[lv + 1][0] : null, levels: BOND.map(([min, name]) => ({ min, name })) }; };
  const moodText = () => st.wetUntil ? 'Мокрый и злой' : cross() ? 'Злится' : grumpy() ? 'Дуется' : 'Доволен';
  const bondCd = {};
  // мордочки ступеней отношений (11×9): сторонится, привыкает, доверяет, любит, обожает
  // мордочки ступеней отношений (11×9): сторонится, привыкает, доверяет, любит, обожает
  function cardHTML() {
    const b = bondInfo(), full = clamp(100 - Math.round(st.hunger), 0, 100);
    const mood = moodText();
    const food = st.hunger > 80 ? 'Голоден' : st.hunger > 60 ? 'Проголодался' : 'Сыт';
    const tray = st.box.n >= BOX_FULL ? 'Грязный' : st.box.n || poos.length ? 'Пора убрать' : 'Чистый';
    const drink = st.thirst > 80 ? 'Очень хочет пить' : st.thirst > 60 ? 'Хочет пить' : 'Напился';
    return `<span class="vc-top">${face(b.lv)}<span><b>Васян</b><small>${b.name}</small></span></span>`
      + `<span class="vc-grid"><span>Отношения</span><span class="vc-bar"><i style="width:${b.v}%"></i></span>`
      + `<span>Сытость</span><span class="vc-bar food"><i style="width:${full}%"></i></span>`
      + `<span>Настроение</span><b>${mood}</b><span>Еда</span><b>${food}</b><span>Вода</span><b>${drink}</b><span>Лоток</span><b>${tray}</b></span>`
      + (palsList.length ? `<span class="vc-pals"><span>Дружит с</span> ${palsList.slice(0, 3).map((p) => `<b translate="no">${escH(p.handle ? '@' + p.handle : p.name)}</b> <small>${escH(p.levelName)}</small>`).join(', ')}</span>` : '')
      + (b.v < 10 ? '<span class="vc-warn">Отношения почти на нуле: ещё немного — и Васян уйдёт навсегда</span>' : '');
  }
  // у края окна карточка сдвигается внутрь (--dx), чтобы не уходить за экран; у верха окна (котик на высокой карточке,
  // на баннере профиля) — встаёт под котика, если там она вылезает меньше
  function cardClamp() {
    if (!card || !cat) return;
    card.style.setProperty('--dx', '0px');
    card.classList.remove('below');
    let r = card.getBoundingClientRect();
    if (r.top < 8) {
      card.classList.add('below');
      const b = card.getBoundingClientRect();
      if (b.bottom - (innerHeight - 8) < 8 - r.top) r = b; else card.classList.remove('below');
    }
    const dx = r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0;
    if (dx) card.style.setProperty('--dx', Math.round(dx) + 'px');
  }
  // содержимое меняется — перерисовать (только если правда поменялось: перевод страницы не дёргается каждые полсекунды)
  function cardRefresh() {
    if (!card || !cardOn) return;
    const h = cardHTML();
    // у мордочки свои id на каждую вставку (см. unique) — при сравнении их не считаем
    const same = h.replace(/vyc\d+-/g, 'vyc-');
    if (same !== cardLast) { cardLast = same; card.innerHTML = h; }
    cardClamp();
  }
  function cardShow(ms) {
    if (!card) return;
    cardOn = true; card.classList.add('on'); cardRefresh(); loadPals();
    clearTimeout(cardT);
    if (ms) cardT = setTimeout(cardHide, ms);
  }
  function cardHide() { if (!card) return; cardOn = false; card.classList.remove('on'); clearTimeout(cardT); }
  function bond(n, key, gap = 0) {
    const now = Date.now();
    if (key && gap && now - (bondCd[key] || 0) < gap) return;
    if (key) bondCd[key] = now;
    const was = bondLv();
    const before = st.bond;
    st.bond = clamp(Math.round((st.bond + n) * 10) / 10, 0, 100);
    cardRefresh();
    // на краю — предупреждает; ноль — уходит навсегда
    if (st.bond <= 0 && n < 0) { save(); startLeave(); return; }
    if (before >= 10 && st.bond < 10 && cat) floatText(cat, 'Васян вот-вот уйдёт');
    const lv = bondLv();
    if (lv === was) return;
    if (cat) floatText(cat, BOND[lv][2]);
    if (lv > was && cat && !BUSY.includes(mode)) hearts(3);
    document.dispatchEvent(new CustomEvent('casualhub:vasyan-bond', { detail: bondInfo() }));
  }
  function annoy(n) {
    const was = cross();
    st.anger = Math.min(100, st.anger + n);
    if (!was && cross() && cat && !BUSY.includes(mode)) { say('hiss'); hop(); }
  }
  // отошёл совсем — мурлычет: помирились
  function soothe(n) {
    const was = grumpy();
    st.anger = Math.max(0, st.anger - n);
    if (was && !grumpy() && cat && !BUSY.includes(mode) && mode !== 'sleep') say('purr');
  }
  function hiss(t) {
    stopPlay();
    mode = 'hiss'; until = t + 950;
    dir = mouse.t && mouse.x < x + size.w / 2 ? -1 : 1; faced = dir;
    hop(); say('hiss');
  }

  // погладили: мурчит; гладят часто и много — пугается и злится; злой — шипит
  const BUSY = ['drag', 'fall', 'jump', 'climb'];
  function pet() {
    const t = performance.now();
    // уже напуган, шипит или удирает — ещё клик только злит
    if (mode === 'scared' || mode === 'hiss' || (mode === 'run' && runMood)) { hop(); annoy(3); return mode === 'hiss' ? 'hiss' : 'scared'; }
    clicks.push(t);
    while (clicks.length && t - clicks[0] > 2200) clicks.shift();
    if (cross() && !BUSY.includes(mode)) { annoy(4); hiss(t); bond(-1, 'hiss', 5000); return 'hiss'; }
    if (clicks.length >= 5 && !BUSY.includes(mode)) { clicks.length = 0; annoy(15); scare(t); bond(-2, 'scare', 5000); return 'scared'; }
    if (clicks.length >= 3) annoy(5); else soothe(3);
    st.pets = (+st.pets || 0) + 1;
    // ещё сторонится — от ласки иногда отходит, но понемногу привыкает
    if (bondLv() === 0 && !BUSY.includes(mode) && clicks.length < 3 && Math.random() < 0.4) { bond(0.5, 'shy', 8000); save(); stopPlay(); hop(); say('hmph'); return 'hmph'; }
    if (clicks.length < 3) bond(1, 'pet', 12000);
    save();
    // дуется — терпит, но не мурчит
    if (grumpy()) { if (!BUSY.includes(mode)) { stopPlay(); mode = 'sit'; until = t + 2500; } hop(); say('hmph'); return 'hmph'; }
    const fond = bondLv() >= 3; // любит — мурчит дольше, сердечек больше
    if (!BUSY.includes(mode)) { stopPlay(); mode = 'purr'; until = t + 2400 + clicks.length * 400 + (fond ? 1500 : 0); }
    hop();
    hearts(Math.min(fond ? 5 : 4, 1 + clicks.length + (fond ? 1 : 0)));
    if (clicks.length >= 3) say('purr');
    return 'purr';
  }
  function scare(t) {
    stopPlay();
    mode = 'scared'; until = t + 750;
    hop(); say('bang');
  }

  // ---------- перетаскивание (как Shimeji) ----------
  function down(e) {
    if (e.button > 0) return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, pts: [[performance.now(), e.clientX, e.clientY]] };
    dragged = false;
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  function move(e) {
    if (!press) return;
    if (!dragged && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    if (!dragged) { dragged = true; mode = 'drag'; jump = null; after = null; prep = null; climb = null; goal = null; stopPlay(); clearBubble(); cat.classList.remove('flipjump'); cat.classList.add('drag'); }
    const t = performance.now(), pts = press.pts;
    pts.push([t, e.clientX, e.clientY]);
    while (pts.length > 2 && t - pts[0][0] > 100) pts.shift();
    const s = sprite(HANG, K);
    x = e.clientX - s.cw / 2; y = e.clientY + s.ch - 6;
  }
  // отпустили — падает; бросили с размаху (быстрее 650 px/с за последние ~0,1 с) — летит и злится, просто
  // таскали — чуть недоволен
  function up() {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    const p = press;
    press = null;
    if (!dragged || !cat || !p) return;
    cat.classList.remove('drag'); mode = 'fall'; vy = 0; vx = 0; surf = null; dropped = true; fallY0 = y;
    const a = p.pts[0], b = p.pts[p.pts.length - 1], dt = b[0] > a[0] && performance.now() - b[0] < 80 ? (b[0] - a[0]) / 1000 : 0;
    const tvx = dt ? (b[1] - a[1]) / dt : 0, tvy = dt ? (b[2] - a[2]) / dt : 0;
    if (!calm && Math.hypot(tvx, tvy) > 650) { thrown = true; vx = clamp(tvx * 0.7, -1300, 1300); vy = clamp(tvy * 0.7, -1100, 1300); annoy(22); bond(-5, 'throw', 3000); }
    else annoy(3);
  }

  // ---------- что делать дальше ----------
  // насколько ниже края висит, когда зацепился: голова над краем, лапы болтаются
  const HANG_DY = () => (HANG.length - 4) * K;
  function jumpTo(s, tx) {
    const [a, b] = bounds(s);
    tx = Math.max(a, Math.min(b, tx));
    const top = surfTop(s, tx), dist = Math.hypot(tx - x, top - y);
    // высоко — не долетает: цепляется за край и вскарабкивается; далеко — иногда сальто
    const climbIt = !!s && y - top > 110 && Math.random() < 0.75;
    const flip = !calm && !climbIt && dist > 240 && Math.random() < 0.22;
    jump = { s, x0: x, y0: y, x1: tx, t0: performance.now(), dur: Math.min(900, 380 + dist * 0.9), climb: climbIt };
    dir = tx >= x ? 1 : -1;
    mode = 'jump'; prep = null; clearBubble('zz');
    if (cat) {
      cat.classList.toggle('flipjump', flip);
      if (flip) { cat.style.setProperty('--fd', jump.dur + 'ms'); cat.style.setProperty('--fr', (dir > 0 ? 360 : -360) + 'deg'); }
    }
  }
  // наверх — сначала присесть и повилять задом, как перед охотой; вниз и на пол — прыгает сразу
  function prepJump(s, tx, ms) {
    const [a, b] = bounds(s), gx = Math.max(a, Math.min(b, tx));
    if (calm || surfTop(s, gx) > y - 24) { jumpTo(s, tx); return; }
    prep = { s, tx, until: performance.now() + (ms || 380 + Math.random() * 420) };
    dir = gx >= x ? 1 : -1;
    mode = 'prep'; clearBubble('zz');
  }
  // приземление: присел от удара и пыль из-под лап
  function thud() {
    if (!cat || calm) return;
    cat.classList.remove('land'); void cat.offsetWidth; cat.classList.add('land');
    clearTimeout(thudT); thudT = setTimeout(() => { if (cat) cat.classList.remove('land'); }, 320);
    dust(x + size.w / 2, y, size.w * 0.3);
  }
  // пыль в обе стороны от точки cx на линии ly
  function dust(cx, ly, spread) {
    for (const dx of [-1, 1]) {
      const d = document.createElement('i');
      d.className = 'vy-dust';
      d.setAttribute('aria-hidden', 'true');
      d.style.left = Math.round(cx + dx * spread) + 'px';
      d.style.top = Math.round(ly - 3) + 'px';
      d.style.setProperty('--dx', dx * 12 + 'px');
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 540);
    }
  }

  // ---------- к миске: поесть, понюхать, столкнуть ----------
  // goal: { o — миска (bw) или кучка рассыпанного (из sps), act — eat | sniff | push, d — куда толкать, side — с какой стороны
  // встал, tries — сколько прыжков уже сделал по пути }. wantEat — миску переставили с едой: сходить поесть, даже
  // если не голоден (как только она встанет и он сам будет на лапах)
  let goal = null, wantEat = false, thinkUntil = 0, lastPush = -1e9;
  const thingOk = (o) => (o === bw ? !!bowl && bw.mode === 'rest' : o === lt ? !!box && lt.mode === 'rest' : o === wb ? !!water && wb.mode === 'rest' && st.water > 0 : sps.includes(o) && o.n > 0 && o.mode === 'rest');
  // где есть еда: сначала рассыпанная, потом — в миске (не вверх дном); то, что летит или в руке, — пока нет
  function foodSpot() {
    // из кучек — та, что на его блоке, потом ближняя
    const ok = sps.filter((q) => q.n > 0 && q.mode === 'rest');
    if (ok.length) return ok.sort((a, b) => (a.s !== surf) - (b.s !== surf) || Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    if (bowl && st.bowl > 0 && !bw.flip && bw.mode === 'rest') return bw;
    return null;
  }
  const foodAvail = () => sps.some((q) => q.n > 0) || (st.bowl > 0 && !bw.flip);
  function goEat() { const o = foodSpot(); return !!o && goToThing(o, 'eat'); }
  // пойти к вещи: она на другом блоке — сначала туда (по плиткам), дальше — пешком (mode goEat)
  function goToThing(o, act, d) {
    if (!goal || goal.o !== o || goal.act !== act) goal = { o, act, d, tries: 0, side: 0 };
    if (o.s !== surf) {
      // не добраться — бросает
      if (++goal.tries > 6) { goal = null; wantEat = false; return false; }
      // «меньше движения»: не прыгает и не летит — сразу оказывается на том же блоке (или на полу), дальше пешком
      if (calm) {
        surf = o.s; jump = null; prep = null; climb = null; after = null;
        const [a, b] = bounds(surf);
        x = clamp(o.x + o.w / 2 - size.w / 2, a, b); y = surfTop(surf);
        mode = 'goEat';
        return true;
      }
      routeTo(o.s, o.x + o.w / 2 - size.w / 2);
      after = 'goal';
      return true;
    }
    mode = 'goEat';
    return true;
  }
  // встал на лапы (прыжок, падение) — продолжить путь к вещи
  function resumeGoal() {
    if (goal && thingOk(goal.o)) return goToThing(goal.o, goal.act, goal.d);
    goal = null;
    return !!(wantEat && goEat());
  }
  // цель пропала (миску схватили, она падает, её доели) — передумать. Ел — «мяу?»; еда упадёт — afterBowl позовёт снова
  function replan() {
    const g = goal;
    if (mode === 'eat' || mode === 'drink') say('meow');
    goal = null;
    if (g && g.act !== 'eat' && thingOk(g.o) && goToThing(g.o, g.act, g.d)) return;
    if ((wantEat || st.hunger > 60) && goEat()) return;
    decide();
  }
  // дойти до блока s (null — пол): вниз прыгает сразу, вверх — по плиткам, не выше REACH за прыжок
  function routeTo(s, tx) {
    if (!s) { jumpTo(null, tx); return; }
    const top = edgeOf(s);
    if (top >= y - REACH) { prepJump(s, tx, 240); return; }
    const gx = tx + size.w / 2, mid = (p) => (p.r.left + p.r.right) / 2, cost = (p) => (p.top - top) + Math.abs(mid(p) - gx) * 0.35;
    const step = platforms().filter((p) => p.el !== surf && p.el !== s && !p.seat && p.top < y - 20 && p.top >= y - REACH && p.top > top).sort((a, b) => cost(a) - cost(b))[0];
    if (step) { const [a, b] = bounds(step.el); prepJump(step.el, clamp(gx - size.w / 2, a, b), 200); } else prepJump(s, tx, 240);
  }
  // где встать у вещи: есть и нюхать — головой над ней, с ближней стороны (если там есть место);
  // толкать — с той стороны, откуда толкают, мордой туда, куда покатится
  function spotOf(g) {
    const o = g.o, [a, b] = bounds(o.s), ov = 4 * K;
    if (g.act === 'push') return { x: clamp(g.d > 0 ? o.x - size.w + ov : o.x + o.w - ov, a, b), dir: g.d };
    // в лоток — посередине; сделать рядом — вплотную сбоку, где есть место
    if (g.act === 'potty') { if (!g.side) g.side = x + size.w / 2 > o.x + o.w / 2 ? -1 : 1; return { x: clamp(o.x + o.w / 2 - size.w / 2, a, b), dir: g.side }; }
    if (g.act === 'beside') {
      const L = o.x - size.w - 2, R = o.x + o.w + 2, right = R <= b && (L < a || x > o.x);
      return { x: clamp(right ? R : L, a, b), dir: right ? -1 : 1 };
    }
    const L = o.x - size.w + ov, R = o.x + o.w - ov, fits = (v) => v >= a - 2 && v <= b + 2;
    if (!g.side) g.side = x + size.w / 2 > o.x + o.w / 2 ? 1 : -1;
    if (!fits(g.side > 0 ? R : L) && fits(g.side > 0 ? L : R)) g.side = -g.side;
    return { x: clamp(g.side > 0 ? R : L, a, b), dir: g.side > 0 ? -1 : 1 };
  }
  // дошёл: есть, толкать или нюхать
  function arrive(t) {
    const p = spotOf(goal);
    dir = p.dir; faced = dir;
    if (goal.act === 'eat') { mode = 'eat'; until = t + 3200; wantEat = false; biteN = -1; clearBubble(); } // пока ест, над головой ничего: еда — только в миске
    else if (goal.act === 'drink') { mode = 'drink'; until = t + 2600; biteN = -1; }
    else if (goal.act === 'push') { mode = 'push'; goal.t0 = t; goal.hit = false; }
    else if (goal.act === 'potty') { mode = 'litter'; goal.t0 = t; goal.done = false; goal.turned = 0; }
    else if (goal.act === 'refuse') { mode = 'refuse'; until = t + 1300; }
    else if (goal.act === 'beside') { mode = 'squat'; until = t + 2000; }
    else { mode = 'sniff'; until = t + 1500; }
  }
  // эффект порции и глотка (им же пользуется Домик, /domik/)
  function ate() {
    st.hunger = Math.max(0, st.hunger - 70); st.thirst = Math.min(100, (+st.thirst || 0) + 15); // поел — захотелось пить
    bond(2, 'eat', 30000); // накормили — благодарен
    if (!st.pooAt) st.pooAt = Date.now() + (90 + Math.random() * 150) * 1000;
    soothe(20); save();
  }
  function drank() {
    st.water = Math.max(0, st.water - 1); drawWater(); st.thirst = Math.max(0, st.thirst - 65);
    bond(1, 'drink', 30000); soothe(5); save();
  }
  // доел порцию: из рассыпанного или из миски
  function finishEat(t) {
    const o = goal && goal.o;
    if (o && o !== bw) { o.n -= 1; if (o.n > 0) { drawSpill(o); keepSpills(); } else dropSpill(o); }
    else { st.bowl = Math.max(0, st.bowl - 1); drawBowl(); }
    goal = null;
    // корм, разложенный по сайту, собирает весь, и сытый: осталась кучка — умоется и пойдёт к ней (decide → goEat)
    if (sps.some((q) => q.n > 0)) wantEat = true;
    ate();
    clearBubble('think'); say('love'); mode = 'wash'; washT0 = t; until = t + 3200 + Math.random() * 1800;
  }
  // толкнуть миску можно, если она стоит там же, где он, недалеко, и он давно её не толкал
  const pushOk = () => !calm && !!bowl && bw.mode === 'rest' && bw.s === surf && performance.now() - lastPush > 25000 && Math.abs(bw.x + bw.w / 2 - (x + size.w / 2)) < 650;
  function hitBowl(d) {
    lastPush = performance.now();
    if (bw.mode !== 'rest' || bw.s !== surf || Math.abs(bw.x + bw.w / 2 - (x + size.w / 2)) > size.w + bw.w) return;
    bw.mode = 'slide'; bw.vx = d * (150 + Math.random() * 190); bw.by = 'push';
    hopBowl();
  }
  // миска встала на новое место: Васян идёт к ней — поесть, если есть что, или понюхать пустую. Сам столкнул —
  // сначала смотрит, что вышло (рассыпал — «!»), а к еде идёт, только если голоден
  function afterBowl(why, spilt) {
    if (!alive || !cat || calm || awayNow()) return; // в гостях — не видит; вернётся — решит сам (decide)
    if (why === 'push') { if (spilt) say('bang'); if (st.hunger <= 60) return; }
    wantEat = foodAvail();
    if (BUSY.includes(mode) || mode === 'prep' || mode === 'push') return; // встанет на лапы — пойдёт сам (land → resumeGoal)
    clearTimeout(bowlT);
    bowlT = setTimeout(() => {
      if (!alive || !cat || BUSY.includes(mode) || ['prep', 'push', 'eat', 'drink', 'scared'].includes(mode)) return;
      if (wantEat && foodSpot()) { stopPlay(); clearBubble('zz'); goEat(); return; }
      if (mode !== 'sleep' && thingOk(bw)) { stopPlay(); goToThing(bw, 'sniff'); }
    }, why === 'push' ? 900 : 350 + Math.random() * 300);
  }
  // ---------- лоток: захотел — идёт, копает ямку, делает, закапывает и носится ----------
  // st.pooAt — когда захочет (ставится после еды, через 1,5–4 минуты). Лоток грязный (BOX_FULL кучек) — нюхает,
  // «Фу!», злится и делает рядом на полу: эту кучку убирают кликом (или вместе с лотком)
  const POTTY_FREE = ['sit', 'walk', 'loaf', 'look', 'edge', 'wash', 'knead', 'sulk'];
  let pottyT = 0;
  function goPotty() {
    if (!box || lt.mode !== 'rest') return false;
    return goToThing(lt, st.box.n >= BOX_FULL ? 'refuse' : 'potty');
  }
  // сделал дело — носится по полу (как коты после лотка)
  function zoomies(t) {
    const [a, b] = bounds(surf);
    if (calm || b - a < 160) { mode = 'sit'; until = t + 3000; return; }
    mode = 'run'; runMood = 'zoom'; target = x - a > b - x ? a : b;
    hop();
  }
  // наполнитель летит из-под лап, пока копает
  function sand() {
    if (calm || !box) return;
    for (let i = 0; i < 2; i++) {
      const c = document.createElement('i');
      c.className = 'vy-sand';
      c.setAttribute('aria-hidden', 'true');
      c.style.left = Math.round(x + size.w / 2 + (Math.random() - 0.5) * size.w * 0.6) + 'px';
      c.style.top = Math.round(lt.y - lt.h * 0.6) + 'px';
      c.style.background = Math.random() < 0.5 ? BOX_PAL.X : BOX_PAL.Y;
      c.style.setProperty('--dx', Math.round(-dir * (8 + Math.random() * 24)) + 'px');
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 600);
    }
  }
  // случайное действие с весами; только что сделанное — реже, чтобы кот не повторялся
  function pick(opts) {
    const list = opts.filter((o) => o[1] > 0).map(([k, w]) => [k, k === lastAct ? w * 0.35 : w]);
    let r = Math.random() * list.reduce((s, o) => s + o[1], 0);
    for (const [k, w] of list) if ((r -= w) <= 0) return k;
    return list[0][0];
  }
  function decide() {
    const t = performance.now();
    if (leaving) { if (surf) jumpTo(null, x); else leaveWalk(); return; } // уходит навсегда: сначала на пол, потом к краю экрана
    if ((st.hunger > 60 || wantEat) && goEat()) return;
    if (st.thirst > 60 && goDrink()) return;
    // собрался в гости: ждёт ответа сервера сидя на полу. Иначе успевал запрыгнуть на карточку или лечь спать — поход на
    // сервере записан (раз в день), хозяину того Васяна ушла новость, а сам он никуда не уходил
    if (walkGo && (Date.now() - walkGo.at > 10 * 60e3 || tokenNow().id !== walkGo.id || leaving || st.gone || awayNow())) walkGo = null;
    if (walkGo) { if (surf) jumpTo(null, x); else walkOff(); return; } // поход прервали — сначала на пол, потом к краю
    if (walkDue()) { startWalk(); mode = 'sit'; until = t + 4000; return; }
    // хочет пить, а пить нечего — думает о воде
    if (st.thirst > 75 && !st.water && Math.random() < 0.35) say('thirst');
    // при «меньше движения» — только спокойные позы на месте. Миску рядом иногда толкает (с карточки — охотнее)
    const opts = cross()
      ? (calm ? [['sulk', 3], ['loaf', 2], ['sit', 1]] : [['sulk', 4], ['loaf', 1.2], ['walk', 1], ['wash', 1], ['sit', 0.8], ['jump', 0.6], ['push', pushOk() ? 1.6 : 0]])
      : calm
      ? [['sit', 3], ['loaf', 2], ['sleep', 2], ['wash', 1.6], ['yawn', 0.6], ['look', 1]]
      : [['walk', 3.2], ['jump', 2.4], ['sit', 2], ['loaf', 1.3], ['sleep', 1], ['wash', 1.6], ['stretch', 0.7], ['scratch', 0.5],
        ['roll', 0.6], ['yawn', 0.5], ['sneeze', 0.25], ['look', 1.1], ['spin', 0.35], ['play', isSeat(surf) ? 0 : surf ? 0.4 : 0.7], ['edge', surf && !isSeat(surf) ? 1.8 : 0],
        ['push', pushOk() ? (surf ? 1.4 : 0.45) : 0]];
    act(pick(opts), t);
  }
  function act(k, t = performance.now()) {
    lastAct = k;
    goal = null;
    switch (k) {
      case 'walk': { const [a, b] = bounds(surf); mode = 'walk'; target = a + Math.random() * Math.max(10, b - a); return; }
      case 'jump': {
        // прыжок на другой блок недалеко (или вниз, на пол)
        const ps = platforms().filter((p) => p.el !== surf && Math.abs((p.r.left + p.r.right) / 2 - x) < 520 && Math.abs(p.top - y) < 420);
        if (ps.length && Math.random() < 0.8) { const p = ps[Math.floor(Math.random() * ps.length)], [a, b] = bounds(p.el); prepJump(p.el, a + Math.random() * Math.max(10, b - a)); return; }
        if (surf) { jumpTo(null, x + (Math.random() - 0.5) * 200); return; }
        act('walk', t); return;
      }
      case 'loaf': mode = 'loaf'; until = t + 8000 + Math.random() * 9000; return;
      // перед сном кружится на месте, как кот устраивается
      case 'sleep': if (!calm) { mode = 'knead'; until = t + 1600 + Math.random() * 1400; say('purr'); return; } mode = 'sleep'; until = t + 10000 + Math.random() * 15000; return;
      case 'look': mode = 'look'; lookT0 = t; until = t + 2600; return;
      // гоняется за хвостом
      case 'spin': if (calm) break; mode = 'spin'; spinT0 = t; until = t + 1500; spinThen = ''; hop(); return;
      case 'wash': mode = 'wash'; washT0 = t; until = t + 3600 + Math.random() * 3000; return;
      case 'yawn': mode = 'yawn'; until = t + 1500; return;
      case 'stretch': mode = 'stretch'; until = t + 1700; return;
      case 'scratch': mode = 'scratch'; until = t + 2200 + Math.random() * 1200; return;
      case 'sneeze': mode = 'sneeze'; sneezeAt = t + 800; until = t + 1500; return;
      case 'roll': mode = 'roll'; roll = { ph: 'over', t: t + 450 }; cat.classList.add('rolling', 'belly'); return;
      case 'play': startPlay(t); return;
      case 'edge': if (surf) { mode = 'edge'; until = t + 7000 + Math.random() * 8000; return; } break;
      case 'scared': scare(t); return;
      // дуется: сидит спиной к курсору, хвост хлещет
      case 'sulk': mode = 'sulk'; until = t + 5000 + Math.random() * 5000; return;
      // в лоток (для проверки — сразу, не дожидаясь, пока захочет)
      case 'potty': if (goPotty()) return; break;
      case 'push': {
        if (!pushOk()) break;
        // на карточке — к ближнему краю (сталкивает, как коты со стола), на полу — туда, где больше места
        const r = surf ? surf.getBoundingClientRect() : null, c = bw.x + bw.w / 2;
        const d = r ? (c - r.left < r.right - c ? -1 : 1) : (c < innerWidth / 2 ? 1 : -1);
        if (goToThing(bw, 'push', d)) return;
        break;
      }
      default: break;
    }
    mode = 'sit'; until = t + 3000 + Math.random() * 6000;
  }
  // как oneko: курсор остановился неподалёку — прибежать к нему, а то и подкрасться и прыгнуть
  function chase(t) {
    if (calm || grumpy() || !['sit', 'walk', 'loaf'].includes(mode) || t - chaseT < 7000) return;
    if (mouse.t === 0 || t - mouse.t < 1100 || t - mouse.t > 1400 || Math.random() < 0.4) return;
    chaseT = t;
    const ps = platforms();
    let best = null;
    for (const p of ps) if (mouse.x >= p.r.left && mouse.x <= p.r.right && p.top >= mouse.y - 12 && (!best || p.top < best.top)) best = p;
    const s = best ? best.el : null;
    const tx = mouse.x - size.w / 2;
    if (s === surf) {
      const [a, b] = bounds(s), goal = clamp(tx, a, b);
      // охота: подбегает поближе, последние шаги крадётся, виляет задом и прыгает; иначе — просто подбегает
      const d = goal - x, sg = Math.sign(d);
      if (Math.abs(d) > 130 && Math.random() < 0.6) {
        lastAct = 'hunt';
        if (Math.abs(d) > 300) { mode = 'run'; runMood = 'hunt'; target = goal - sg * 220; }
        else { mode = 'stalk'; target = goal - sg * 70; }
      } else { mode = 'run'; target = goal; runMood = ''; }
    } else prepJump(s, tx, 220);
  }
  function pounce() {
    const [a, b] = bounds(surf);
    jumpTo(surf, clamp(mouse.x - size.w / 2, a, b));
    after = 'caught';
  }

  // ---------- игрушки: клубок или мышка ----------
  function startPlay(t) {
    const [a, b] = bounds(surf);
    if (b - a < 180) { mode = 'sit'; until = t + 3000; return; }
    const kind = Math.random() < 0.5 ? 'yarn' : 'mouse';
    const spr = sprite(kind === 'yarn' ? YARN_A : MOUSE, K * 0.8);
    const el = document.createElement('span');
    el.className = 'vy-toy';
    el.innerHTML = spr.svg;
    document.body.appendChild(el);
    const front = x + size.w + 14 + spr.w < b + size.w - 4;
    toy = { el, kind, w: spr.w, h: spr.h, x: front ? x + size.w + 14 : x - spr.w - 14, vx: 0, s: surf, f: 0, ft: 0, bats: 3 + Math.floor(Math.random() * 3), end: t + 16000 };
    if (kind === 'mouse' && !front) el.classList.add('flip');
    mode = 'play'; play = 'go';
  }
  function stopPlay() { if (toy) { toy.el.remove(); toy = null; } play = ''; }
  function toyBounds(s, w) {
    if (!s) return [6, innerWidth - w - 6];
    const r = s.getBoundingClientRect();
    return [r.left + 2, Math.max(r.left + 2, r.right - w - 2)];
  }
  function moveToy(t, dt) {
    const [lo, hi] = toyBounds(toy.s, toy.w);
    toy.x += toy.vx * dt;
    toy.vx *= Math.max(0, 1 - 2.4 * dt);
    if (toy.x < lo) { toy.x = lo; toy.vx = Math.abs(toy.vx) * 0.45; }
    if (toy.x > hi) { toy.x = hi; toy.vx = -Math.abs(toy.vx) * 0.45; }
    if (Math.abs(toy.vx) < 5) toy.vx = 0;
    // клубок катится — меняет кадр; мышка смотрит туда, куда едет
    if (toy.kind === 'yarn' && toy.vx && t - toy.ft > 110) { toy.ft = t; toy.f ^= 1; toy.el.innerHTML = sprite(toy.f ? YARN_B : YARN_A, K * 0.8).svg; }
    if (toy.kind === 'mouse' && toy.vx) toy.el.classList.toggle('flip', toy.vx < 0);
    const top = toy.s ? toy.s.getBoundingClientRect().top : floorAt(toy.x + toy.w / 2);
    toy.el.style.transform = `translate(${Math.round(toy.x)}px, ${Math.round(top - toy.h + K)}px)`;
  }

  // ---------- реплики над головой ----------
  const TXT = { zz: 'Zzz…', bang: '!', achoo: 'Апчхи!', purr: 'мрр…', meow: 'мяу?', hiss: 'Ш-ш-ш!', ugh: 'Фу!', hmph: 'Хмф' };
  function say(kind) {
    if (!cat) return;
    if (bubble) bubble.remove();
    bubble = document.createElement('span');
    bubble.className = 'vy-bub ' + kind + (TXT[kind] ? ' txt' : '');
    if (kind === 'love') bubble.innerHTML = sprite(HEART, K * 0.9).svg;
    else if (kind === 'thirst') bubble.innerHTML = sprite(DROP, K * 0.9).svg;
    else if (kind === 'vein') bubble.innerHTML = sprite(VEIN, K * 0.8).svg;
    // голоден — думает о своей еде (облачко белое: на тёмной теме видно, что это мысль, а не летящая рыба)
    else if (kind === 'think') bubble.innerHTML = sprite(foodOf(st.food).rows, K * 0.8).svg;
    else bubble.textContent = TXT[kind] || '';
    cat.appendChild(bubble);
    // у края экрана облачко сдвигается внутрь (margin: transform занят анимациями)
    const br = bubble.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    const dx = br.left < 4 ? 4 - br.left : Math.min(0, vw - 4 - br.right);
    if (br.width && dx) bubble.style.marginLeft = dx + 'px';
    if (kind !== 'zz' && kind !== 'think') { const b = bubble; setTimeout(() => { if (b === bubble) { b.remove(); bubble = null; } }, 1400); }
  }
  function clearBubble(kind) { if (bubble && (!kind || bubble.classList.contains(kind))) { bubble.remove(); bubble = null; } }

  // ---------- взгляд и хвост, пока сидит ----------
  // глаза — туда, где курсор (если он рядом и недавно двигался); спрайт развёрнут — лево и право меняются местами
  function lookEyes(t) {
    if (!mouse.t || t - mouse.t > 4000) return 'open';
    const flipped = cat.classList.contains('flip');
    const hx = x + size.w * (flipped ? 0.3 : 0.7), hy = y - size.h * 0.75;
    const dx = mouse.x - hx, dy = mouse.y - hy;
    if (Math.hypot(dx, dy) > 450) return 'open';
    if (dy < -50 && Math.abs(dx) < 90) return 'up';
    if (Math.abs(dx) < 24) return 'open';
    return (dx > 0) !== flipped ? 'right' : 'left';
  }
  function sitFrame(t) {
    // время от времени машет хвостом: вниз — середина — вверх — середина
    if (t >= wagUntil && Math.random() < 0.004) { wagFrom = t; wagUntil = t + 1300; }
    const tail = t < wagUntil ? ['mid', 'up', 'mid', 'down'][Math.floor((t - wagFrom) / 160) % 4] : 'down';
    const eyes = frame % 18 === 17 ? 'blink' : grumpy() ? 'angry' : lookEyes(t);
    // ухо иногда дёргается
    if (t >= earUntil + 2000 && Math.random() < 0.004) earUntil = t + 260;
    return t < earUntil ? earFlick(sitRows(eyes, 'base', tail)) : sitRows(eyes, 'base', tail);
  }

  // ---------- кадр ----------
  const GROUND = new Set(['look', 'spin', 'prep', 'sit', 'walk', 'run', 'sleep', 'goEat', 'eat', 'drink', 'sniff', 'push', 'litter', 'refuse', 'squat', 'hiss', 'sulk', 'loaf', 'wash', 'knead', 'yawn', 'stretch', 'scratch', 'roll', 'play', 'edge', 'stalk', 'wiggle', 'scared', 'sneeze', 'purr']);
  function land(s) {
    const air = mode === 'jump' || mode === 'fall', wasThrown = thrown;
    // уронили сами с большой высоты — ещё недоволен
    if (dropped && y - fallY0 > 350) annoy(6);
    surf = s; y = surfTop(s); jump = null; vx = 0; thrown = dropped = false;
    if (air) thud();
    // бросили: злой — шипит, нет — «!»
    if (wasThrown) { after = null; if (cross()) { hiss(performance.now()); return; } say('bang'); }
    // шёл к миске (или к рассыпанному) по плиткам — дальше к ней
    if (after === 'goal') { after = null; if (!resumeGoal()) decide(); }
    else if (after === 'caught') { after = null; mode = 'sit'; until = performance.now() + 3500; say('love'); }
    // позвали в чате и он запрыгнул к чату: сел, сердечки
    else if (after === 'called') { after = null; mode = 'sit'; until = performance.now() + 4500; hop(); hearts(3); say('love'); }
    // упал или бросили, а миску переставили с едой — к ней
    else if (!resumeGoal()) decide();
  }
  function needs(dt) {
    st.hunger = Math.min(100, st.hunger + dt / 12);
    st.thirst = Math.min(100, st.thirst + dt / 10);
  }
  // котика нет на экране (гуляет или в домике): голод, жажда и обида идут своим чередом; испуг, шипение и мокрота
  // проходят по времени, а начатые переходы (к миске, прыжок) не зависают — на лапы
  function idle(t, dt) {
    needs(dt);
    st.anger = Math.max(0, st.anger - dt * 0.2);
    if (mode !== 'leave' && !((mode === 'scared' || mode === 'hiss') && t < until)) { mode = 'sit'; runMood = ''; goal = null; }
    if (st.wetUntil && Date.now() > st.wetUntil) { st.wetUntil = 0; cat.classList.remove('wet'); save(); }
    if (t - saveT > 15000) { saveT = t; save(); }
  }
  // ---------- «Новый дизайн»: кот нарисован живой моделью на холсте (/ui/vasyan-rig.js) ----------
  // Физика и поведение прежние: кадры и размеры берутся у пиксельного спрайта, меняется только картинка.
  const newLook = () => (document.documentElement.dataset || {}).ui === 'v3';
  const rigOn = () => newLook() && !!window.HubVasyan && !(window.CasualUtil.art || {}).old; // «Старая графика» — прежний кот
  const RIG_W = 26; // ширина холста в «пикселях» котика
  const RIG_FEET = 0.88; // где в кадре стоят лапы
  let rigNames = null, rigNow = null, rigRaf = 0;
  function rigPose(rows) {
    if (!rigNames) rigNames = new Map([[SIT, 'sit'], [BLINK, 'sit'], [WALK_A, 'walk'], [WALK_B, 'walk'], [JUMP, 'jump'], [PURR, 'purr'], [PURR_B, 'purr'], [EAT_A, 'eat'], [EAT_B, 'eat'],
      [SCARED, 'scared'], [HANG, 'hang'], [HANG_B, 'hang'], [YAWN, 'yawn'], [SNEEZE, 'sneeze'], [HISS, 'hiss'], [POTTY, 'dig'], [STALK_A, 'stalk'], [STALK_B, 'stalk'], [WIGGLE, 'wiggle'],
      [PLAY_A, 'play'], [PLAY_B, 'play'], [STRETCH, 'stretch'], [SCRATCH, 'scratch'], [EDGE, 'edge'], [EDGE_B, 'edge'], [EDGE_BLINK, 'edge'], [LOAF, 'loaf'], [LOAF_BLINK, 'loaf'],
      [SLEEP, 'sleep'], [SLEEP_B, 'sleep'], [LICK_A, 'wash'], [LICK_B, 'wash'], [WIPE_A, 'wash'], [WIPE_B, 'wash'], [WASH_A, 'wash'], [WASH_B, 'wash'], [KNEAD_A, 'knead'], [KNEAD_B, 'knead']]);
    if (mode === 'drag') return 'grab';
    if (mode === 'fall') return 'fall';
    if (mode === 'shake') return 'wet';
    if (mode === 'sulk') return 'angry';
    const p = rigNames.get(rows) || 'sit';
    if (p === 'walk' && mode === 'run') return 'run';
    return p === 'eat' && mode === 'drink' ? 'drink' : p;
  }
  // модель по умолчанию смотрит влево, кадры — вправо (спящий — влево): разворот дальше делает CSS, как у спрайта
  const rigFlip = (rows) => !(rows.head && rows.head.face === 'l');
  function rigPaint(cv, w, h, seconds, pose, coatId, outfitId, flip) {
    const d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d');
    c.clearRect(0, 0, W, H);
    window.HubVasyan.draw(c, seconds, pose, coatId, outfitId, flip);
  }
  // где холст лежит внутри прежней коробки спрайта: по центру кота, лапами на его нижней линии
  function rigRect(rows, s, k) {
    const w = RIG_W * k, h = w / 1.2;
    return { w, h, x: s.ox + s.cw / 2 - w / 2, y: s.h - (rows.drop || 0) * k - h * RIG_FEET };
  }
  function rigTick(t) {
    const r = rigNow;
    if (!r || !r.cv.isConnected || !rigOn()) { rigRaf = 0; rigNow = null; return; }
    rigRaf = requestAnimationFrame(rigTick);
    if (document.hidden || t - r.drawn < 33) return;
    r.drawn = t;
    rigPaint(r.cv, r.w, r.h, calm ? 0 : (t - r.t0) / 1000, r.pose, coat.id, outfit.id, r.flip);
  }
  function rigShow(rows, s) {
    let box = body.firstElementChild;
    if (!box || box.className !== 'vy-rig') {
      body.innerHTML = '<span class="vy-rig" style="position:relative;display:block"><canvas style="position:absolute;pointer-events:none"></canvas></span>';
      box = body.firstElementChild;
      shown = null; // вернёмся к спрайту — нарисовать его заново
    }
    const cv = box.firstChild, r = rigRect(rows, s, K), pose = rigPose(rows);
    box.style.width = `${s.w}px`; box.style.height = `${s.h}px`;
    Object.assign(cv.style, { width: `${r.w}px`, height: `${r.h}px`, left: `${r.x}px`, top: `${r.y}px` });
    const t0 = rigNow && rigNow.cv === cv && rigNow.pose === pose ? rigNow.t0 : performance.now();
    rigNow = { cv, w: r.w, h: r.h, pose, flip: rigFlip(rows), t0, drawn: rigNow && rigNow.cv === cv ? rigNow.drawn : 0 };
    if (!rigRaf) rigRaf = requestAnimationFrame(rigTick);
  }
  // неподвижная картинка для Домика, гостя в профиле и карточек выбора — строкой svg той же величины, что и спрайт
  function rigStatic(rows, s, k, coatId, outfitId) {
    const r = rigRect(rows, s, k), cv = document.createElement('canvas');
    rigPaint(cv, r.w, r.h, 0, rigPose(rows), coatId, outfitId, rigFlip(rows));
    return `<svg viewBox="0 0 ${s.w} ${s.h}" width="${s.w}" height="${s.h}" overflow="visible" aria-hidden="true" focusable="false"><image href="${cv.toDataURL()}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/></svg>`;
  }
  const catSvg = (rows, k, coatId, outfitId) => {
    const s = sprite(rows, k, true, coatId, outfitId);
    return rigOn() ? rigStatic(rows, s, k, coatId, outfitId) : s.svg;
  };
  // выбрали «Новый дизайн» — подгрузить модель и перерисовать; вышли из него — вернуть спрайт
  function loadRig() {
    shown = null;
    const tell = () => { shown = null; repaintSkins(); document.dispatchEvent(new CustomEvent('casualhub:vasyan')); };
    if (newLook() && !window.HubVasyan) window.CasualUtil.script('/ui/vasyan-rig.js', () => !!window.HubVasyan).then(tell, () => {});
    else tell();
  }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (document.hidden || !cat) { lastT = t; return; }
    if (awayNow()) {
      if (!cat.hidden) { cat.hidden = true; cardHide(); clearBubble(); stopPlay(); }
      // котика нет, а миска, лоток, поилка и кучки держатся своих блоков и падают, как обычно: иначе при прокрутке висели бы на месте
      if (t - lastT >= 12.5) { const dt = Math.min(100, t - lastT) / 1000; lastT = t; if (t - measureT > 2000) { measureT = t; measure(); } stepThings(dt); idle(t, dt); }
      return;
    }
    if (cat.hidden) comeHome(t);
    // на 120–240 Гц шаг не каждый кадр: котику хватает ~60 в секунду, а страница не греет процессор (движение — по времени, dt)
    if (t - lastT < 12.5) return;
    const dt = Math.min(100, t - lastT) / 1000; lastT = t;
    needs(dt);
    if (t - lastFrame > 160) { frame++; lastFrame = t; }
    if (t - measureT > 2000) { measureT = t; measure(); }
    stepThings(dt);
    chase(t);
    if (st.anger) soothe(dt * 0.2);
    const hungry = st.hunger > 60, canEat = hungry && !!foodSpot();
    // кувырок прервали (схватили, упал, погладили) — сразу на лапы; игру тоже
    if (mode !== 'roll' && roll) { roll = null; cat.classList.remove('belly', 'rolling'); }
    if (mode !== 'play' && toy) stopPlay();

    // блок уехал при прокрутке или исчез — падаем
    if (GROUND.has(mode) && !surfaceOk(surf)) { mode = 'fall'; vy = 0; surf = null; clearBubble('zz'); }
    // миска (или рассыпанное), к которой шёл или из которой ест, пропала, упала или уехала — передумать
    if (['goEat', 'eat', 'drink', 'sniff', 'litter', 'refuse'].includes(mode) && (!goal || !thingOk(goal.o) || goal.o.s !== surf || (mode !== 'goEat' && Math.abs(spotOf(goal).x - x) > 16))) replan();
    // захотел в лоток — идёт, как только свободен
    if (st.pooAt && Date.now() > st.pooAt && POTTY_FREE.includes(mode) && t - pottyT > 3000) { pottyT = t; if (!goPotty()) st.pooAt = Date.now() + 60e3; }
    // злой — время от времени венка над головой
    if (cross() && !bubble && t - veinT > 4500 && GROUND.has(mode) && mode !== 'sleep') { veinT = t; say('vein'); }
    if (mode === 'push' && (!goal || goal.o !== bw)) { goal = null; decide(); }

    let rows;
    if (mode === 'drag') rows = frame % 4 < 2 ? HANG : HANG_B;
    else if (mode === 'fall') {
      const prev = y; vy = Math.min(1600, vy + 2200 * dt); y += vy * dt;
      // брошенный летит и вбок, отскакивая от краёв окна
      if (vx) {
        x += vx * dt; vx *= Math.max(0, 1 - 0.6 * dt);
        if (x < 0) { x = 0; vx = Math.abs(vx) * 0.5; } else if (x > innerWidth - size.w) { x = innerWidth - size.w; vx = -Math.abs(vx) * 0.5; }
      }
      rows = thrown ? (frame % 2 ? JUMP : WALK_A) : HANG_B;
      // приземлиться на блок, через верх которого пролетели, или на пол
      const cx = x + size.w / 2;
      const hit = platforms().find((p) => cx >= (p.seat ? seatLeft(p.r) : p.r.left) && cx <= p.r.right && p.top >= prev - 2 && p.top <= y); // в профиле — только правее аватарки
      if (hit) land(hit.el); else if (y >= floorAt(cx)) land(null);
    } else if (mode === 'jump' && jump) {
      const k = Math.min(1, (t - jump.t0) / jump.dur), y1 = surfTop(jump.s, jump.x1) + (jump.climb ? HANG_DY() : 0);
      const h = 50 + Math.max(0, jump.y0 - y1) * 0.6;
      x = jump.x0 + (jump.x1 - jump.x0) * k;
      y = jump.y0 + (y1 - jump.y0) * k - h * 4 * k * (1 - k);
      rows = jump.climb && k > 0.6 ? (frame % 2 ? HANG : HANG_B) : k < 0.5 ? JUMP : WALK_A;
      if (k >= 1) {
        if (!surfaceOk(jump.s)) { mode = 'fall'; vy = 0; surf = null; jump = null; }
        else if (jump.climb) { climb = { s: jump.s, t0: t }; jump = null; mode = 'climb'; }
        else land(jump.s);
      }
    } else if (mode === 'climb' && climb) {
      // висит на краю и сучит лапами, потом подтягивается
      const k = Math.min(1, (t - climb.t0) / 680), top = surfTop(climb.s, x), hang = top + HANG_DY();
      if (!surfaceOk(climb.s)) { climb = null; mode = 'fall'; vy = 0; surf = null; rows = HANG_B; }
      else {
        if (k < 0.65) { rows = frame % 2 ? HANG : HANG_B; y = hang; }
        else { rows = JUMP; y = hang + (top - hang) * ((k - 0.65) / 0.35); }
        if (k >= 1) { const cs = climb.s; climb = null; land(cs); hop(); }
      }
    } else {
      y = surfTop(surf);
      if (mode === 'walk' || mode === 'run' || mode === 'goEat' || mode === 'stalk' || mode === 'leave' || mode === 'walkoff' || mode === 'back' || (mode === 'play' && play === 'go')) {
        if (mode === 'play') target = toy.x > x ? toy.x - size.w + 4 : toy.x + toy.w - 4;
        if (mode === 'goEat') target = spotOf(goal).x; // миска могла уехать с карточкой — место у неё каждый кадр заново
        const dx = target - x; dir = dx >= 0 ? 1 : -1;
        // сменил направление — сначала разворачивается на месте, потом идёт мордой вперёд
        if (dir !== faced && Math.abs(dx) > 1) { faced = dir; turnUntil = t + 220; }
        // толкать миску идёт крадучись
        const sneak = mode === 'goEat' && goal.act === 'push';
        const speed = mode === 'leave' || mode === 'back' || mode === 'walkoff' ? 50 : mode === 'walk' ? 42 : mode === 'stalk' ? 30 : mode === 'play' ? 64 : sneak ? 48 : runMood === 'zoom' ? 270 : 110;
        if (t >= turnUntil) x += dir * Math.min(Math.abs(dx), speed * dt);
        const low = mode === 'stalk' || mode === 'play' || sneak;
        rows = t < turnUntil ? (low ? STALK_A : SIT) : low ? (frame % 2 ? STALK_B : STALK_A) : frame % 2 ? WALK_B : WALK_A;
        if (Math.abs(target - x) < 1.5) {
          if (mode === 'leave') { goneForever(); return; } // ушёл — кота больше нет, кадр дальше не рисуем
          else if (mode === 'walkoff') { goAway('walk'); return; } // ушёл в гости — вернётся (loop → comeHome)
          else if (mode === 'back' && backFrom) { mode = 'sit'; until = t + 2600; homeAgain(); } // вернулся из гостей
          else if (mode === 'back') { mode = 'sit'; until = t + 2600; say('meow'); bigText('Васян вернулся'); } // пришёл — осторожное «мяу?»
          else if (mode === 'goEat') arrive(t);
          else if (mode === 'run' && runMood === 'hunt') {
            // добежал до курсора поближе — дальше крадётся
            const [a, b] = bounds(surf), goal = clamp(mouse.x - size.w / 2, a, b);
            runMood = ''; mode = 'stalk'; target = goal - Math.sign(goal - x || 1) * 70;
          } else if (mode === 'run') { mode = 'sit'; until = t + (runMood ? 3000 : 4000); if (runMood === 'zoom') hop(); else if (!runMood) say('love'); runMood = ''; }
          else if (mode === 'stalk') { mode = 'wiggle'; until = t + 750; }
          else if (mode === 'play') { play = 'bat'; playT = t + 380; dir = toy.x > x ? 1 : -1; }
          else decide();
        }
      } else if (mode === 'prep') {
        // перед прыжком наверх: присел, смотрит на цель и виляет задом
        rows = frame % 2 ? WIGGLE : STALK_A;
        if (!prep) decide();
        else if (t > prep.until) { const pj = prep; prep = null; if (!pj.s || surfaceOk(pj.s)) jumpTo(pj.s, pj.tx); else decide(); }
      } else if (mode === 'wiggle') {
        rows = frame % 2 ? WIGGLE : STALK_A;
        dir = mouse.x > x + size.w / 2 ? 1 : -1;
        if (t > until) pounce();
      } else if (mode === 'play') {
        if (!toy || toy.s !== surf) { stopPlay(); decide(); rows = SIT; }
        else if (play === 'bat') {
          rows = t < playT - 190 ? PLAY_A : PLAY_B;
          if (t >= playT) {
            toy.vx = dir * (150 + Math.random() * 150); toy.bats -= 1;
            play = toy.bats > 0 && t < toy.end ? 'watch' : 'done'; playT = t + 600;
          }
        } else if (play === 'watch') {
          rows = frame % 12 === 11 ? STALK_B : STALK_A;
          dir = toy.x + toy.w / 2 > x + size.w / 2 ? 1 : -1;
          if (t > playT && !toy.vx) play = 'go';
        } else { stopPlay(); mode = 'sit'; until = t + 4000; say('love'); rows = SIT; }
      } else if (mode === 'eat') {
        // ест: голова в миске (или у рассыпанного на полу), жуёт (голова вверх-вниз), на каждый укус — крошки
        const n = Math.floor(frame / 2);
        rows = n % 2 ? EAT_B : EAT_A;
        if (n % 2 && n !== biteN) { biteN = n; crumbs(goal.o); }
        // доел — облизывает лапу
        if (t > until) finishEat(t);
      } else if (mode === 'shake') {
        // стряхивает воду: сидит и мотает телом (.shaking)
        rows = SIT;
        if (t > until) { if (cat) cat.classList.remove('shaking'); mode = 'sit'; until = t + 1500; say('hmph'); }
      } else if (mode === 'drink') {
        // лакает: голова к воде и обратно, на каждый глоток — капли
        const n = Math.floor(frame / 2);
        rows = n % 2 ? EAT_B : EAT_A;
        if (n % 2 && n !== biteN) { biteN = n; drops(); }
        if (t > until) finishDrink(t);
      } else if (mode === 'sniff') {
        // нюхает пустую миску: голову к ней и обратно, потом сидит рядом и думает о еде
        rows = frame % 4 < 2 ? EAT_A : STALK_A;
        if (t > until) { goal = null; mode = 'sit'; until = t + 3500 + Math.random() * 2000; thinkUntil = t + 2600; }
      } else if (mode === 'push') {
        // лапа назад — удар: миска поехала; смотрит ей вслед. Не упала — бывает, толкает ещё раз
        const k = t - goal.t0;
        rows = k < 300 ? PLAY_A : k < 560 ? PLAY_B : frame % 12 === 11 ? STALK_B : STALK_A;
        dir = goal.d;
        if (k >= 300 && !goal.hit) { goal.hit = true; hitBowl(goal.d); }
        if (k > 1500) {
          const g = goal;
          if (bw.mode === 'rest' && bw.s === surf && (g.n || 0) < 2 && Math.random() < 0.45) { g.n = (g.n || 0) + 1; g.hit = false; lastPush = -1e9; goToThing(bw, 'push', g.d); }
          else { goal = null; mode = 'sit'; until = t + 2500 + Math.random() * 2500; }
        }
      } else if (mode === 'litter') {
        // в лотке: копает ямку, разворачивается, садится (хвост трубой, зажмурился), закапывает — и носится
        const k = t - goal.t0;
        if (k < 1300 || (k >= 3500 && k < 4700)) { rows = frame % 2 ? PLAY_B : PLAY_A; if (t - sandT > 140) { sandT = t; sand(); } }
        else {
          if (!goal.turned) { goal.turned = 1; dir = -dir; }
          rows = k < 1500 ? SIT : POTTY;
          if (k > 2600 && !goal.done) { goal.done = true; st.box.n = Math.min(4, st.box.n + 1); st.pooAt = 0; save(); drawBox(); hopBox(); }
        }
        if (k >= 3500 && goal.turned === 1) { goal.turned = 2; dir = -dir; }
        if (k >= 4700) { goal = null; zoomies(t); }
      } else if (mode === 'refuse') {
        // лоток грязный: нюхает, фыркает — «Фу!» — злится и идёт делать рядом
        rows = frame % 4 < 2 ? EAT_A : STALK_A;
        if (t > until) { say('ugh'); annoy(10); bond(-2, 'ugh', 60000); goal = null; if (!goToThing(lt, 'beside')) { st.pooAt = Date.now() + 60e3; decide(); } }
      } else if (mode === 'squat') {
        // делает рядом с лотком: кучка — за ним, на том же блоке
        rows = POTTY;
        if (t > until) { makePoo(surf, x + size.w / 2 - 2.5 * K - dir * size.w * 0.25); keepPoos(); st.pooAt = 0; save(); goal = null; zoomies(t); }
      } else if (mode === 'hiss') {
        // шипит: шерсть дыбом, глаза-щёлочки, отмахивается лапой
        rows = frame % 4 < 2 ? HISS : PLAY_B;
        if (t > until) { mode = 'sulk'; until = t + 4000 + Math.random() * 3000; }
      } else if (mode === 'sulk') {
        // дуется: сидит спиной к курсору, хвост хлещет, глаза-щёлочки
        dir = mouse.t && mouse.x > x + size.w / 2 ? -1 : 1;
        rows = sitRows(frame % 18 === 17 ? 'blink' : 'angry', 'base', ['mid', 'up', 'mid', 'down'][Math.floor(t / 140) % 4]);
        if (t > until) decide();
      } else if (mode === 'sleep') {
        rows = Math.floor(frame / 6) % 2 ? SLEEP_B : SLEEP;
        if (!bubble || !bubble.classList.contains('zz')) say('zz');
        // проснулся — потягивается (а голодный и с кормом — сразу к миске)
        if (t > until || canEat) { clearBubble('zz'); if (!calm && !canEat) { mode = 'stretch'; until = t + 1700; } else decide(); }
      } else if (mode === 'look') {
        // оглядывается: влево, вправо, вверх и снова прямо
        const seq = ['left', 'left', 'right', 'right', 'up', 'open'];
        rows = sitRows(seq[Math.min(seq.length - 1, Math.floor((t - lookT0) / 420))]);
        if (t > until) { mode = 'sit'; until = t + 2000 + Math.random() * 2500; }
      } else if (mode === 'spin') {
        // кружится: за хвостом или перед сном (как устраивается). Разворот каждые 140 мс
        rows = frame % 2 ? WALK_B : WALK_A;
        dir = Math.floor((t - spinT0) / 140) % 2 ? 1 : -1;
        if (t > until) {
          if (spinThen === 'sleep') { spinThen = ''; mode = 'sleep'; until = t + 10000 + Math.random() * 15000; }
          else { mode = 'sit'; until = t + 2500 + Math.random() * 2000; hop(); }
        }
      } else if (mode === 'loaf') {
        rows = frame % 24 === 23 ? LOAF_BLINK : LOAF;
        if (t > until || canEat) decide();
      } else if (mode === 'wash') {
        // умывается: лижет лапу (язык то наружу, то нет) — по щеке — за ухом — снова лижет; в конце вылизывает грудь
        const ph = WASH_SEQ[Math.floor((t - washT0) / 320) % WASH_SEQ.length];
        rows = ph === 'lick' ? (frame % 2 ? LICK_B : LICK_A) : ph === 'cheek' ? WIPE_A : ph === 'ear' ? WIPE_B : Math.floor(frame / 2) % 2 ? WASH_B : WASH_A;
        if (t > until) { mode = 'sit'; until = t + 2000 + Math.random() * 3000; }
      } else if (mode === 'knead') {
        // топчет лапками перед сном и мурчит, потом кружится на месте и ложится
        rows = Math.floor(frame / 2) % 2 ? KNEAD_B : KNEAD_A;
        if (t > until) { clearBubble('purr'); mode = 'spin'; spinT0 = t; until = t + 900; spinThen = 'sleep'; }
      } else if (mode === 'yawn') {
        rows = t > until - 1200 && t < until - 250 ? YAWN : BLINK;
        if (t > until) { if (Math.random() < 0.4) act('loaf', t); else { mode = 'sit'; until = t + 2500 + Math.random() * 3000; } }
      } else if (mode === 'stretch') {
        rows = STRETCH;
        if (t > until) act('walk', t);
      } else if (mode === 'scratch') {
        rows = frame % 2 ? SCRATCH : STRETCH;
        if (t > until) { mode = 'sit'; until = t + 2500 + Math.random() * 2500; }
      } else if (mode === 'roll') {
        // перекатывается на спину (поворот спрайта шагами), болтает лапами в воздухе, встаёт
        if (roll.ph === 'over') { rows = SIT; if (t > roll.t) roll = { ph: 'belly', t: t + 2500 + Math.random() * 2500 }; }
        else if (roll.ph === 'belly') { rows = Math.floor(frame / 2) % 2 ? WALK_B : WALK_A; if (t > roll.t) { cat.classList.remove('belly'); roll = { ph: 'back', t: t + 450 }; } }
        else { rows = SIT; if (t > roll.t) { cat.classList.remove('rolling'); roll = null; mode = 'sit'; until = t + 2500; } }
      } else if (mode === 'edge') {
        // сидит на краю карточки и болтает лапами
        rows = frame % 20 === 19 ? EDGE_BLINK : Math.floor(frame / 4) % 2 ? EDGE_B : EDGE;
        if (t > until || canEat) decide();
      } else if (mode === 'scared') {
        rows = SCARED;
        if (t > until) {
          // отбегает подальше от курсора и косится на него
          if (calm) { mode = 'sit'; until = t + 3000; }
          else {
            const [a, b] = bounds(surf), away = mouse.x > x + size.w / 2 ? -1 : 1;
            mode = 'run'; runMood = 'wary'; target = clamp(x + away * (140 + Math.random() * 90), a, b);
            if (Math.abs(target - x) < 20) { mode = 'sit'; until = t + 3000; runMood = ''; }
          }
        }
      } else if (mode === 'sneeze') {
        rows = t < sneezeAt ? (frame % 2 ? BLINK : SIT) : SNEEZE;
        if (sneezeAt && t >= sneezeAt) { sneezeAt = 0; hop(); say('achoo'); }
        if (t > until) { mode = 'sit'; until = t + 2500 + Math.random() * 2000; }
      } else if (mode === 'purr') {
        rows = Math.floor(frame / 3) % 2 ? PURR_B : PURR;
        if (t > until) { mode = 'sit'; until = t + 3000 + Math.random() * 3000; }
      } else {
        rows = sitFrame(t);
        if (t > until) decide();
      }
    }
    if (mode !== 'sleep') clearBubble('zz');
    // понюхал пустую миску — думает о еде; голоден, а корма нет ни в миске, ни на полу — тоже (по несколько секунд, с перерывами)
    if (t < thinkUntil && mode === 'sit') { if (!bubble) say('think'); }
    else if (hungry && !foodAvail() && ['sit', 'walk', 'loaf'].includes(mode)) { if (frame % 40 < 18) { if (!bubble) say('think'); } else clearBubble('think'); }
    else clearBubble('think');
    if (toy) moveToy(t, dt);

    const s = sprite(rows, K);
    if (rigOn()) rigShow(rows, s);
    else if (shown !== s) { body.innerHTML = s.svg; shown = s; }
    if (rows === WALK_A || rows === WALK_B) size = { w: s.cw, h: s.ch };
    // спрайты нарисованы мордой вправо, спящий — влево
    if (!['walk', 'run', 'goEat', 'stalk', 'play'].includes(mode)) faced = dir;
    const face = rows.head && rows.head.face === 'l' ? -1 : 1;
    cat.classList.toggle('flip', dir * face < 0);
    if (mode !== 'jump' && cat.classList.contains('flipjump')) cat.classList.remove('flipjump');
    if (mode !== 'drag' && mode !== 'fall' && mode !== 'jump' && mode !== 'climb' && mode !== 'leave' && mode !== 'walkoff' && mode !== 'back') {
      const [a, b] = surf ? bounds(surf) : [6, innerWidth - s.cw - 6];
      x = Math.max(a, Math.min(b, x));
    }
    // лапы — на линии y; свесил лапы — часть кадра ниже неё; на спине — поле под наряд оказывается внизу
    const ty = y - s.h + (rows.drop || 0) * K + (roll && cat.classList.contains('belly') ? s.oy : 0);
    cat.style.transform = `translate(${Math.round(x - s.ox)}px, ${Math.round(ty)}px)`;
    if (t - saveT > 15000) { saveT = t; save(); }
    // мокрый: с него капает; высох по времени и стоит на лапах — стряхивает воду
    if (st.wetUntil && cat) {
      if (!cat.classList.contains('wet') && mode !== 'shake') cat.classList.add('wet');
      if (!calm && t - dripT > 650) { dripT = t; splash(x + size.w * (0.3 + Math.random() * 0.4), y - size.h * 0.4, 1, 6); }
      if (Date.now() > st.wetUntil && !BUSY.includes(mode) && !['hiss', 'scared', 'eat', 'drink', 'litter', 'squat', 'leave', 'prep'].includes(mode)) shakeOff(t);
    }
    if (cardOn && t - cardAt > 500) { cardAt = t; cardRefresh(); } // голод, лоток, настроение меняются сами
  }

  // ---------- скины, миски и еда: что своё и выбор в Настройках ----------
  // своё знает магазин (CasualShop.owned('vasyan.skin.<id>' / 'vasyan.outfit.<id>' / 'vasyan.bowl.<id>' / 'vasyan.food.<id>')):
  // куплено, еда — ещё и открыта уровнем, миска — тайным достижением. classic, none, стальная миска и сухой корм — у всех;
  // пока магазина на странице нет — доступно всё
  const shopOn = () => !!(window.CasualShop && typeof window.CasualShop.owned === 'function');
  const FREE = new Set(['skin.classic', 'outfit.none', 'food.kibble', 'bowl.steel', 'box.blue']);
  function owned(kind, id) {
    if (FREE.has(kind + '.' + id) || !shopOn()) return true;
    try { return !!window.CasualShop.owned('vasyan.' + kind + '.' + id); } catch (e) { return true; }
  }
  // за какое обычное достижение миска или лоток — знает магазин ('' — не знает)
  const achOf = (kind, id) => { try { return (window.CasualShop && typeof window.CasualShop.achOf === 'function' && String(window.CasualShop.achOf('vasyan.' + kind + '.' + id) || '')) || ''; } catch (e) { return ''; } };
  const escH = (v) => (window.CasualUtil && window.CasualUtil.esc ? window.CasualUtil.esc(v) : String(v).replace(/[&<>"']/g, ''));
  // с какого уровня открывается еда — знает магазин (0 — не знает)
  const unlockAt = (id) => { try { return (window.CasualShop && typeof window.CasualShop.unlockAt === 'function' && +window.CasualShop.unlockAt('vasyan.food.' + id)) || 0; } catch (e) { return 0; } };
  // надетое, но не своё — снять (когда магазин уже знает покупки: ready не false)
  function enforceOwned() {
    if (!shopOn() || !own()) return;
    let changed = false;
    if (!owned('skin', coat.id)) { coat = COATS[0]; st.skin = coat.id; changed = true; }
    if (!owned('outfit', outfit.id)) { outfit = OUTFITS[0]; st.outfit = outfit.id; changed = true; }
    if (!owned('food', st.food)) { st.food = FOODS[0].id; changed = true; drawBowl(); }
    if (!owned('bowl', bowlSkin.id)) { bowlSkin = BOWLS[0]; st.bowlSkin = bowlSkin.id; changed = true; drawBowl(); }
    if (!owned('box', boxSkin.id)) { boxSkin = BOXES[0]; st.boxSkin = boxSkin.id; changed = true; drawBox(); }
    if (changed) { save(); shown = null; sendLook(); }
  }
  const LOCK = '<svg class="vy-lock" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  function paintSkins(box) {
    if (!css.isConnected) document.head.appendChild(css);
    box.dataset.vyFilled = '1';
    // lock: 'secret' — за тайное достижение, 'ach' — за обычное (подпись — его название); в магазине их не купить,
    // кнопки «В магазин» нет
    const tile = (kind, id, name, svg, lock) => {
      if (!owned(kind, id)) {
        const lv = kind === 'food' ? unlockAt(id) : 0, ach = lock === 'ach' ? achOf(kind, id) : '';
        const note = lock === 'secret' ? '<span class="vy-sk-lv">Тайное достижение</span>'
          : lock === 'ach' ? `<span class="vy-sk-lv">За достижение${ach ? ` «<span>${escH(ach)}</span>»` : ''}</span>`
          : lv ? `<span class="vy-sk-lv">С ${lv}-го уровня</span>` : '';
        return `<div class="vy-sk locked"><span class="vy-sk-pic">${svg}</span><span class="vy-sk-n">${LOCK}${name}</span>${note}${lock ? '' : '<button type="button" class="vy-sk-shop" data-vy-shop>В магазин</button>'}</div>`;
      }
      const on = kind === 'skin' ? id === coat.id : kind === 'outfit' ? id === outfit.id : kind === 'bowl' ? id === bowlSkin.id : kind === 'box' ? id === boxSkin.id : id === st.food;
      return `<button type="button" class="vy-sk" data-vy-${kind}="${id}" aria-pressed="${on}"><span class="vy-sk-pic">${svg}</span><span class="vy-sk-n">${name}</span></button>`;
    };
    const group = (title, label, html) => `<div class="vy-sk-g"><span class="vy-sk-t">${title}</span><div class="vy-sk-row" role="group" aria-label="${label}">${html}</div></div>`;
    box.innerHTML = '<div class="vy-skins">'
      + group('Окрас', 'Окрас Васяна', COATS.map((c) => tile('skin', c.id, c.name, catSvg(SIT, 2, c.id, outfit.id))).join(''))
      + group('Наряд', 'Наряд Васяна', OUTFITS.map((o) => tile('outfit', o.id, o.name, catSvg(SIT, 2, coat.id, o.id))).join(''))
      + group('Миска', 'Миска Васяна', BOWLS.map((b) => tile('bowl', b.id, b.name, sprite(bowlRows(0, FOODS[0], b), 3).svg, b.secret ? 'secret' : b.ach ? 'ach' : '')).join(''))
      + group('Лоток', 'Лоток Васяна', BOXES.map((b) => tile('box', b.id, b.name, sprite(boxRows(0, b), 3).svg, b.ach ? 'ach' : '')).join(''))
      + group('Еда', 'Еда Васяна', FOODS.map((f) => tile('food', f.id, f.name, sprite(f.rows, 3).svg)).join(''))
      + '</div>';
  }
  const repaintSkins = () => document.querySelectorAll('[data-vasyan-skins]').forEach(paintSkins);
  function applyLook() { shown = null; drawBowl(); repaintSkins(); sendLook(); }
  function setSkin(id) { if (!owned('skin', id)) return false; coat = coatOf(id); st.skin = coat.id; save(); applyLook(); return true; }
  function setOutfit(id) { if (!owned('outfit', id)) return false; outfit = outfitOf(id); st.outfit = outfit.id; save(); applyLook(); return true; }
  // насыпать другую еду: что было в миске, то и остаётся по количеству, но уже новая
  function setFood(id) { if (!FOODS.some((f) => f.id === id) || !owned('food', id)) return false; st.food = id; save(); applyLook(); if (bubble && bubble.classList.contains('think')) say('think'); return true; }
  // другой лоток: те же кучки, то же место
  function setBox(id) { if (!BOXES.some((b) => b.id === id) || !owned('box', id)) return false; boxSkin = boxSkinOf(id); st.boxSkin = boxSkin.id; save(); boxSpr = null; drawBox(); repaintSkins(); return true; }
  // другая миска: та же еда, то же место (лежит вверх дном — так и лежит, только другая)
  function setBowl(id) { if (!BOWLS.some((b) => b.id === id) || !owned('bowl', id)) return false; bowlSkin = bowlOf(id); st.bowlSkin = bowlSkin.id; save(); applyLook(); return true; }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-vy-skin], [data-vy-outfit], [data-vy-bowl], [data-vy-box], [data-vy-food], [data-vy-shop]');
    if (!b) return;
    if (b.hasAttribute('data-vy-shop')) { if (window.CasualShop && typeof window.CasualShop.open === 'function') window.CasualShop.open('vasyan'); return; }
    if (b.dataset.vySkin) setSkin(b.dataset.vySkin); else if (b.dataset.vyOutfit) setOutfit(b.dataset.vyOutfit); else if (b.dataset.vyBowl) setBowl(b.dataset.vyBowl); else if (b.dataset.vyBox) setBox(b.dataset.vyBox); else setFood(b.dataset.vyFood);
  });
  // магазин загрузился или что-то купили (или уровень открыл еду) — проверить своё и перерисовать выбор
  document.addEventListener('casualhub:shop', () => { enforceOwned(); repaintSkins(); });
  // картинка для карточки в магазине: окрас — без наряда, наряд — на «Классике», еда — в стальной миске,
  // миска — с сухим кормом. Вид — из id (vasyan.<вид>.<id>): у еды и мисок бывают одинаковые короткие id
  function preview(id, k = 3) {
    const m = /^vasyan\.(skin|outfit|food|bowl|box)\.(.+)$/.exec(String(id || ''));
    const kind = m ? m[1] : '', bare = m ? m[2] : String(id || '');
    if ((!kind || kind === 'skin') && COATS.some((c) => c.id === bare)) return catSvg(SIT, k, bare, 'none');
    if ((!kind || kind === 'outfit') && OUTFITS.some((o) => o.id === bare)) return catSvg(SIT, k, 'classic', bare);
    if ((!kind || kind === 'food') && FOODS.some((f) => f.id === bare)) return sprite(bowlRows(2, foodOf(bare), BOWLS[0]), k, true, 'classic', 'none').svg;
    if (kind === 'bowl' && BOWLS.some((b) => b.id === bare)) return sprite(bowlRows(2, FOODS[0], bowlOf(bare)), k, true, 'classic', 'none').svg;
    if (kind === 'box' && BOXES.some((b) => b.id === bare)) return sprite(boxRows(0, boxSkinOf(bare)), k, true, 'classic', 'none').svg;
    return '';
  }
  // миска домика: выбранная (или примеряемая) посуда с выбранной едой
  // demo — примерка: в пустой миске не видно еды, поэтому показываем хотя бы две порции
  const bowlPic = (bowlId, foodId, k = 3, demo = false) => sprite(bowlRows(demo ? Math.max(2, st.bowl) : st.bowl, foodOf(foodId), bowlOf(bowlId)), k, true, 'classic', 'none').svg;
  const boxPic = (boxId, k = 3) => sprite(boxRows(st.box.n, boxSkinOf(boxId)), k, true, 'classic', 'none').svg;
  // окно Настроек рисуется позже: ждём блок data-vasyan-skins (только у хозяина; свои кадры Васяна не считаем)
  let mo = null;
  function watchSkins() {
    if (mo || !own() || !document.body) return;
    const fill = () => document.querySelectorAll('[data-vasyan-skins]:not([data-vy-filled])').forEach(paintSkins);
    fill();
    mo = new MutationObserver((list) => {
      for (const m of list) {
        if (!m.addedNodes.length || (m.target.closest && m.target.closest('.vy-cat, .vy-bowl, .vy-toy, .vy-spill'))) continue;
        fill(); return;
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }
  // выбор в другой вкладке — сразу и здесь
  addEventListener('storage', (e) => {
    // вошли, вышли или сменили аккаунт в другой вкладке — Васян здесь тоже появляется или уходит
    if (e.key === null || ['casualhub.vasyan.own', 'ocenshik.user.v1', 'casualhub.tokens.v1', BACK_KEY].includes(e.key)) {
      homeCheck(); // вернули в другой вкладке (магазин) — и здесь
      if (own() && !st.off) { watchSkins(); mount(); } else unmount();
      if (e.key !== null) return;
    }
    if (e.key !== KEY || !e.newValue) return;
    try { adopt(JSON.parse(e.newValue) || {}); } catch (er) {}
  });
  // запись другой вкладки (v) — сюда. Берётся только то, что в записи есть: вкладка со старым vasyan.js пишет состояние
  // без миски, лотка, рассыпанного и кучек — эти поля от её записи не меняются
  function adopt(v) {
    const was = { ...dirty }; // то, что здесь достроится и уберётся по чужой записи, — не «меняла эта вкладка»
    const food = typeof v.food === 'string' ? foodOf(v.food).id : st.food; // старая вкладка пишет в food число — его не трогаем
    const bs = 'bowlSkin' in v ? bowlOf(v.bowlSkin).id : bowlSkin.id, xs = 'boxSkin' in v ? boxSkinOf(v.boxSkin).id : boxSkin.id;
    if ((v.skin || 'classic') !== coat.id || (v.outfit || 'none') !== outfit.id || food !== st.food || bs !== bowlSkin.id || xs !== boxSkin.id) {
      st.skin = v.skin; st.outfit = v.outfit; st.food = food; st.bowlSkin = bs; st.boxSkin = xs;
      coat = coatOf(v.skin); outfit = outfitOf(v.outfit); bowlSkin = bowlOf(bs); boxSkin = boxSkinOf(xs); boxSpr = null; drawBox(); applyLook();
    }
    // голод, злость, когда в лоток, сколько погладили — как там
    for (const k of ['hunger', 'anger', 'pooAt', 'pets', 'bond', 'thirst', 'awayUntil', 'awayFrom']) if (Number.isFinite(+v[k])) st[k] = +v[k];
    if (typeof v.awayTo === 'string') st.awayTo = v.awayTo;
    // налили или выпили там — здесь та же поилка; где стоит на полу — как там
    if (Number.isFinite(+v.water)) { const wl = clamp(Math.round(+v.water), 0, 3); if (wl !== st.water) { st.water = wl; drawWater(); } }
    if (v.wx != null && Number.isFinite(+v.wx) && +v.wx !== st.wx) { st.wx = +v.wx; if (alive && wb.mode === 'rest' && !wb.s) setOn(wb, null, st.wx); }
    cardRefresh(); // отношения поменялись в другой вкладке — карточка как там
    // насыпали, перевернули, убрали — здесь та же миска и тот же лоток
    const portions = Math.max(0, Math.min(3, +v.bowl || 0)), flip = 'flip' in v ? !!v.flip : !!st.flip;
    if (portions !== st.bowl || flip !== !!st.flip || (+v.seed >>> 0) !== st.seed) {
      st.bowl = portions; st.flip = flip; st.seed = (+v.seed >>> 0) || st.seed;
      if (bw.mode === 'rest' || bw.mode === 'slide') { bw.flip = st.flip; drawBowl(); }
    }
    const n = v.box ? Math.max(0, Math.min(4, Math.round(+v.box.n || 0))) : st.box.n;
    if (n !== st.box.n) { st.box.n = n; drawBox(); }
    // где миска и лоток стоят на полу — как там; здесь вещь переезжает, только если сама стоит на полу в покое
    if (v.bx != null && Number.isFinite(+v.bx) && +v.bx !== st.bx) { st.bx = +v.bx; if (alive && bw.mode === 'rest' && !bw.s) setOn(bw, null, st.bx); }
    if (v.box && v.box.x != null && Number.isFinite(+v.box.x) && +v.box.x !== st.box.x) { st.box.x = +v.box.x; if (alive && lt.mode === 'rest' && !lt.s) setOn(lt, null, st.box.x); }
    // рассыпанное (кучку узнаём по зерну) и кучки мимо лотка (по id): убрали или съели там — нет и здесь, появились
    // там — появляются и здесь (у миски, у лотка на полу). Васяна на странице нет — просто запоминаем
    if (Array.isArray(v.spill)) {
      const sp = normSpill(v.spill);
      if (!alive) st.spill = sp;
      else {
        for (const q of [...sps]) {
          const w = sp.find((u) => u.seed === q.seed);
          if (!w) { q.el.remove(); q.n = 0; sps = sps.filter((u) => u !== q); } else if (w.n !== q.n || w.food !== q.food) { q.n = w.n; q.food = w.food; drawSpill(q); }
        }
        for (const w of sp) if (!sps.some((q) => q.seed === w.seed)) makeSpill(1, w.food, w.seed, sps.length);
        keepSpills();
      }
    }
    if (Array.isArray(v.poos)) {
      const pp = normPoos(v.poos.filter((q) => q && (+q.id >>> 0)));
      if (!alive) st.poos = pp;
      else {
        for (const q of [...poos]) if (!pp.some((u) => u.id === q.id)) { q.el.remove(); poos = poos.filter((u) => u !== q); }
        for (const w of pp) if (!poos.some((q) => q.id === w.id)) makePoo(null, w.x, w.id);
        keepPoos();
      }
    }
    Object.assign(dirty, was);
    // ушёл навсегда в другой вкладке — и здесь
    if (v.gone && !st.gone) { st.gone = +v.gone; st.goneSent = v.goneSent ? 1 : 0; unmount(); return; }
    if (v.goneSent && st.gone) st.goneSent = 1;
    // вернули в другой вкладке — и здесь; время возврата, которое уже видели, у вкладок общее
    if (+v.backAt > st.backAt) { if (st.gone && !v.gone) comeBack(+v.backAt); else st.backAt = +v.backAt; }
    if (Number.isFinite(+v.wetUntil)) st.wetUntil = +v.wetUntil;
    // выключили в Настройках другой вкладки
    if (!!v.off !== !!st.off) {
      st.off = !!v.off;
      if (st.off) unmount(); else if (own()) mount();
      document.querySelectorAll('[data-vasyan]').forEach((c) => { c.checked = !st.off; });
    }
  }
  // вкладка могла пропустить чужие записи (спала в фоне, вернулась из кэша «назад»): снова на виду — сверить с тем, что записано
  const resync = () => { try { const raw = localStorage.getItem(KEY); if (raw) adopt(JSON.parse(raw) || {}); } catch (er) {} };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resync(); });
  addEventListener('pageshow', (e) => { if (e.persisted) resync(); });

  // ---------- «Васян в гостях» (functions/_lib/vasyan-visit.js, у друзей — vasyan-visit.js в профиле) ----------
  // друзья видят Васяна в профиле в том окрасе и наряде, что надет здесь: сервер узнаёт надетое (POST /api/vasyan/look),
  // когда оно поменялось. Что уже отправлено — casualhub.vasyan.look («аккаунт|окрас|наряд», общее для вкладок, не в st);
  // не дошло — ключ стирается, и уйдёт снова
  const LOOK_KEY = 'casualhub.vasyan.look';
  const tokenNow = () => { const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null'); return u ? { id: u.id, tk: (JSON.parse(localStorage.getItem('casualhub.tokens.v1') || 'null') || {})[u.id] } : {}; };
  // через секунду после последней смены: окрас и наряд, выбранные подряд, уходят одним запросом (два вдогонку могли бы
  // прийти на сервер в обратном порядке)
  let lookT = 0;
  function sendLook() { clearTimeout(lookT); lookT = setTimeout(sendLookNow, 1000); }
  function sendLookNow() {
    try {
      const { id, tk } = tokenNow();
      if (!tk || !own()) return;
      const sig = id + '|' + coat.id + '|' + outfit.id;
      if (localStorage.getItem(LOOK_KEY) === sig) return;
      localStorage.setItem(LOOK_KEY, sig);
      const forget = () => { try { if (localStorage.getItem(LOOK_KEY) === sig) localStorage.removeItem(LOOK_KEY); } catch (e) {} };
      fetch('/api/vasyan/look', { method: 'POST', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: JSON.stringify({ skin: coat.id, outfit: outfit.id }) })
        .then((r) => { if (!r.ok) forget(); }, forget);
    } catch (e) {}
  }
  // друзья гладили и угощали Васяна у себя в профиле: новости забираются с сервера один раз (POST /api/vasyan/guests) —
  // при заходе и когда вкладка снова на виду, не чаще раза в GUEST_EVERY на все вкладки (когда и за какой аккаунт
  // спрашивали — casualhub.vasyan.guests { u, at }). Над котиком — надпись «@ник гладил Васяна», угощение ложится
  // кусочком у миски (вылетает дугой, как рассыпанное, — и Васян идёт есть)
  const GUESTS_KEY = 'casualhub.vasyan.guests', GUEST_EVERY = 120e3;
  function checkGuests() {
    // вкладка в фоне (открыли средней кнопкой) — не спрашиваем: новости отдаются один раз, и надпись на 7 секунд
    // показалась бы там, где её никто не видит. Вернутся на вкладку — спросит visibilitychange ниже
    // Васян в гостях (спрятан) — тоже не спрашиваем: надпись висит над ним. Вернётся — спросит homeAgain
    if (!alive || !cat || !own() || document.hidden || awayNow() || cat.hidden) return;
    try {
      const { id, tk } = tokenNow();
      if (!tk) return;
      const now = Date.now(), was = JSON.parse(localStorage.getItem(GUESTS_KEY) || 'null'), last = was && was.u === id ? +was.at || 0 : 0;
      if (last <= now && now - last < GUEST_EVERY) return;
      localStorage.setItem(GUESTS_KEY, JSON.stringify({ u: id, at: now }));
      fetch('/api/vasyan/guests', { method: 'POST', headers: { authorization: 'Bearer ' + tk } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && Array.isArray(d.guests) && d.guests.length && tokenNow().id === id) guestsCame(d.guests); }, () => {}); // пока ждали, вошёл другой аккаунт — гости не его
    } catch (e) {}
  }
  function guestsCame(list) {
    if (!alive || !cat) return;
    let k = 0;
    for (const g of list) for (const f of g.treats || []) if (FOODS.some((x) => x.id === f)) makeSpill(1, f, undefined, k++, true);
    if (k) save();
    const pets = list.filter((g) => +g.pets > 0), fed = list.filter((g) => (g.treats || []).length), pals = list.filter((g) => +g.pals > 0);
    if (!pets.length && !fed.length && !pals.length) return;
    // ответ пришёл, когда Васян уже ушёл в гости (спрятан): надпись — когда вернётся (homeAgain)
    if (awayNow() || cat.hidden) { guestsHeld = (guestsHeld || []).concat(list); return; }
    guestsNote(list);
  }
  let guestsHeld = null;
  function guestsNote(list) {
    if (!alive || !cat) return;
    const pets = list.filter((g) => +g.pets > 0), fed = list.filter((g) => (g.treats || []).length), pals = list.filter((g) => +g.pals > 0);
    // ники — текст людей: без перевода; подпись — отдельно, её переводит движок
    const who = (arr) => arr.slice(0, 3).map((g) => `<b translate="no">@${escH(String(g.handle || g.name || '').slice(0, 32))}</b>`).join(', ')
      + (arr.length > 3 ? ` <span>и ещё ${arr.length - 3}</span>` : '');
    const line = (arr, one, many) => `<span class="vy-gl">${who(arr)} <span>${arr.length > 1 ? many : one}</span></span>`;
    cat.querySelectorAll(':scope > .vy-guest').forEach((n) => n.remove());
    const note = document.createElement('span');
    note.className = 'vy-guest';
    note.setAttribute('role', 'status');
    note.innerHTML = (pets.length ? line(pets, 'гладил Васяна', 'гладили Васяна') : '') + (fed.length ? line(fed, 'угостил Васяна', 'угостили Васяна') : '')
      + (pals.length ? line(pals, '— его Васян заходил в гости', '— их Васяны заходили в гости') : '');
    cat.appendChild(note);
    // у края окна — сдвинуть внутрь, как карточку; у верха окна — под котика
    let r = note.getBoundingClientRect();
    if (r.top < 8) { note.classList.add('below'); r = note.getBoundingClientRect(); }
    const dx = r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0;
    if (dx) note.style.setProperty('--dx', Math.round(dx) + 'px');
    setTimeout(() => note.remove(), 7000);
    if (!BUSY.includes(mode) && mode !== 'sleep') { hop(); hearts(3); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkGuests(); });

  // ---------- кошачья дружба (functions/_lib/vasyan-visit.js: vasyan_pals) ----------
  // Васян дружит с Васянами друзей. Встречи — в профиле друга (vasyan-visit.js): пока мой Васян там, на баннере, здесь
  // его нет (событие casualhub:vasyan-away { on }), потом он приходит из-за левого края. А раз в день он ходит в гости
  // сам (POST /api/vasyan/pals/walk): уходит за край экрана, гостит WALK_AWAY и возвращается с надписью «Гостил у Васяна
  // @ника». Пока гостит — st.awayUntil, откуда ушёл — st.awayFrom (-1 — влево, 1 — вправо), у кого — st.awayTo: это общее
  // для вкладок (adopt), в других вкладках его тоже нет. Когда в последний раз пробовал — casualhub.vasyan.walk («аккаунт|день»)
  const WALK_KEY = 'casualhub.vasyan.walk', WALK_AWAY = [45e3, 75e3], WALK_CHANCE = 0.05;
  let visitAway = false, awayKind = '', backFrom = '', mountedAt = 0, palsList = [], palsAt = 0;
  // поход в гости, который сервер уже записал: { id, at } — пока Васян не дошёл до края (погладили, схватили, прокрутка —
  // decide вернёт его к походу). Без этого поход терялся до завтра, а другу уже ушла новость «заходил в гости»
  let walkGo = null;
  const awayNow = () => visitAway || (+st.awayUntil || 0) > Date.now();
  const walkDay = () => new Date().toISOString().slice(0, 10);
  function walkDue() {
    if (calm || leaving || st.gone || !own() || surf || BUSY.includes(mode) || st.hunger > 60 || st.thirst > 60) return false;
    if (performance.now() - mountedAt < 120e3 || Math.random() > WALK_CHANCE) return false; // только пришёл на страницу — пусть посидит
    try { const { id } = tokenNow(); return !!id && localStorage.getItem(WALK_KEY) !== id + '|' + walkDay(); } catch (e) { return false; }
  }
  // спросить сервер, к кому идти; ответ придёт, когда Васян уже чем-то занят, — уйдёт, если стоит на полу и свободен
  function startWalk() {
    const { id, tk } = tokenNow();
    if (!tk) return;
    try { localStorage.setItem(WALK_KEY, id + '|' + walkDay()); } catch (e) {}
    fetch('/api/vasyan/pals/walk', { method: 'POST', headers: { authorization: 'Bearer ' + tk } })
      .then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!d || !d.ok || !d.friend || !alive || !cat || tokenNow().id !== id || leaving || surf || awayNow() || cat.hidden || BUSY.includes(mode) || ['eat', 'drink', 'litter', 'squat', 'sleep', 'back'].includes(mode)) return;
        st.awayTo = String(d.friend.handle ? '@' + d.friend.handle : d.friend.name || '').slice(0, 40);
        walkGo = { id, at: Date.now() };
        walkOff();
      }, () => {});
  }
  function walkOff() {
    stopPlay(); goal = null; clearBubble();
    dir = x + size.w / 2 < innerWidth / 2 ? -1 : 1; faced = dir;
    target = dir < 0 ? -size.w - 20 : innerWidth + 20;
    mode = 'walkoff';
  }
  // дошёл до края — в гостях: прячется до st.awayUntil (общее для вкладок)
  function goAway(kind) {
    awayKind = kind;
    if (kind === 'walk') walkGo = null;
    st.awayFrom = dir < 0 ? -1 : 1;
    if (kind === 'walk') { st.awayUntil = Date.now() + WALK_AWAY[0] + Math.random() * (WALK_AWAY[1] - WALK_AWAY[0]); save(); }
    mode = 'sit';
    if (cat) { cat.hidden = true; cardHide(); clearBubble(); }
  }
  // вернулся: из-за того края, куда ушёл (со встречи у друга — слева), идёт на место; дошёл — homeAgain
  function comeHome(t) {
    cat.hidden = false;
    backFrom = awayKind || (st.awayTo ? 'walk' : 'visit'); awayKind = '';
    const from = backFrom === 'visit' ? -1 : (+st.awayFrom < 0 ? -1 : 1);
    surf = null; goal = null;
    x = from < 0 ? -size.w - 24 : innerWidth + 24; y = floorAt(from < 0 ? 0 : innerWidth - 1);
    target = from < 0 ? 40 + Math.random() * 160 : innerWidth - size.w - 40 - Math.random() * 160;
    mode = 'back'; dir = faced = -from; turnUntil = t;
    // «меньше движения»: через экран не идёт — сразу сидит на месте
    if (calm) { x = target; y = floorAt(x + size.w / 2); mode = 'sit'; until = t + 2600; homeAgain(); }
  }
  function homeAgain() {
    if (backFrom === 'walk' && st.awayTo) bigText('Гостил у Васяна ' + st.awayTo);
    say('love'); hearts(3);
    backFrom = ''; st.awayTo = ''; st.awayUntil = 0; save();
    // кто заходил, пока его не было: надпись о гостях — после «Гостил у…»; не спрашивали — спросить сейчас
    const held = guestsHeld; guestsHeld = null;
    setTimeout(() => { if (held) guestsNote(held); else checkGuests(); }, 2700);
  }
  // встреча в профиле друга (vasyan-visit.js): пока мой Васян на баннере, здесь его нет
  document.addEventListener('casualhub:vasyan-away', (e) => {
    const on = !!(e.detail && e.detail.on);
    if (on === visitAway) return;
    visitAway = on;
    if (on) { awayKind = 'visit'; walkGo = null; stopPlay(); goal = null; if (alive && mode === 'walkoff') mode = 'sit'; }
  });
  // с кем дружит (для карточки): не чаще раза в минуту
  function loadPals() {
    const now = Date.now();
    if (now - palsAt < 60e3) return;
    palsAt = now;
    const { id, tk } = tokenNow();
    if (!tk) return;
    fetch('/api/vasyan/pals', { headers: { authorization: 'Bearer ' + tk } })
      .then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (!d || !Array.isArray(d.pals) || tokenNow().id !== id) return;
        const names = Array.isArray(d.levels) ? d.levels.map((l) => l.name) : [];
        palsList = d.pals.map((p) => ({ handle: String(p.handle || '').slice(0, 32), name: String(p.name || '').slice(0, 32), levelName: names[+p.level] || '' }));
        cardRefresh();
      }, () => { palsAt = 0; });
  }

  // ---------- включение и выключение ----------
  // хозяин и вошёл в аккаунт: флаг ставит levels-ui.js по ответу /levels/me
  const own = () => {
    try {
      if (localStorage.getItem('casualhub.vasyan.own') !== '1') return false;
      const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null');
      return !!(u && (JSON.parse(localStorage.getItem('casualhub.tokens.v1') || 'null') || {})[u.id]);
    } catch (e) { return false; }
  };
  // у хозяина: вернули, пока этой страницы не было, — возвращается; ушёл, а сервер об этом не узнал, — сказать ещё раз
  // уход и возвращение — дело аккаунта, а не браузера: вошёл другой — уход прошлого откладывается под его номер,
  // иначе чужой «ушёл» ушёл бы на сервер с новым токеном и у вошедшего пропал бы котик
  function ownerCheck() {
    let uid = '';
    try { const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null'); uid = (u && (u.serverId || u.id)) || ''; } catch (e) {}
    if (!uid || st.uid === uid) return;
    st.goneBy = st.goneBy || {};
    if (st.uid) {
      st.goneBy[st.uid] = { gone: st.gone, goneSent: st.goneSent, backAt: st.backAt };
      const mine = st.goneBy[uid] || {};
      st.gone = mine.gone || 0; st.goneSent = mine.goneSent || 0; st.backAt = mine.backAt || 0;
      leaving = false;
    }
    st.uid = uid;
    save();
  }
  const homeCheck = () => { ownerCheck(); if (!own()) return; checkBack(); if (st.gone && !st.goneSent) sendGone(); };
  const start = () => { enforceOwned(); watchSkins(); homeCheck(); if (!st.off && own()) mount(); };
  document.addEventListener('casualhub:ui', loadRig);
  if (newLook()) loadRig();
  document.addEventListener('casualhub:vasyan', () => { if (own()) watchSkins(); homeCheck(); if (own() && !st.off) mount(); else unmount(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  addEventListener('resize', () => {
    if (!alive) return;
    measure();
    for (const o of [bw, lt, ...(water ? [wb] : []), ...sps, ...poos]) if (o.mode === 'rest' || o.mode === 'slide') setOn(o, o.s && o.s.isConnected ? o.s : null, o.x);
  });
  addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
  addEventListener('pagehide', () => { if (alive) save(); });
  // вернулся на вкладку после перерыва — котик радуется: подпрыгивает и сердечки (спящего не будит)
  let awayAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { awayAt = Date.now(); return; }
    if (!alive || !cat || !awayAt || Date.now() - awayAt < 30000 || BUSY.includes(mode) || mode === 'sleep' || grumpy()) return;
    awayAt = 0;
    hop(); hearts(2); say('love');
    if (['sit', 'loaf', 'look', 'walk'].includes(mode)) { mode = 'sit'; until = performance.now() + 3000; }
  });
  // позвали в чате (в сообщении есть «васян», событие шлёт chat.js): ушки на макушке — подпрыгнул, «мяу?», посмотрел
  // вверх, повернулся к чату и бежит к нему: запрыгивает на карточку чата, если её верх виден и на него можно встать,
  // иначе подбегает по своей плитке (или полу) под чат. Чат не виден (другая вкладка страницы, прокручен) или
  // «меньше движения» — только отзывается на месте. Ест — отзывается, но от миски не уходит. Не чаще раза в 5 с
  let callT = 0, callTimer = 0;
  function called(d) {
    if (!alive || !cat) return;
    const t = performance.now();
    if (t - callT < 5000) { if (!BUSY.includes(mode)) hop(); return; }
    callT = t;
    clearTimeout(callTimer);
    if (mode === 'drag') { say('meow'); return; } // в руках — только отзывается
    // в прыжке, падает или вскарабкивается — отзовётся, когда встанет на лапы
    if (BUSY.includes(mode) || mode === 'prep') { callTimer = setTimeout(() => { callT = 0; called(d); }, 700); return; }
    if (grumpy()) { hop(); say('hmph'); if (!['eat', 'goEat', 'drink', 'litter', 'squat'].includes(mode)) { dir = -dir; faced = dir; } return; }
    hop(); say('meow');
    if (['eat', 'goEat', 'drink', 'scared', 'litter', 'refuse', 'squat', 'hiss'].includes(mode)) return;
    stopPlay();
    const el = d && d.el && d.el.isConnected ? d.el : null, r = el && el.getBoundingClientRect();
    const seen = !!(r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight);
    if (seen) { dir = r.left + r.width / 2 > x + size.w / 2 ? 1 : -1; faced = dir; }
    mode = 'look'; lookT0 = t - 4 * 420; until = t + 900; // сразу «вверх»: ушки на макушке
    if (calm || !seen) return;
    callTimer = setTimeout(() => toChat(el), 650);
  }
  function toChat(el) {
    if (!alive || !cat || !el.isConnected || BUSY.includes(mode) || mode === 'prep' || mode === 'eat' || mode === 'drink' || mode === 'goEat') return;
    const r = el.getBoundingClientRect(), tx = r.left + r.width / 2 - size.w / 2;
    // карточку чата проверяем саму: в общем списке её может заменить внешний блок с тем же верхним краем.
    // Уже стоит на этом краю (на ней или на таком блоке) — не прыгает, а идёт по нему
    const onIt = surf === el || (surf && Math.abs(surfTop(surf) - r.top) < 6);
    if (!onIt && platOf(el)) { after = 'called'; prepJump(el, tx, 300); return; }
    const [a, b] = bounds(surf), goal = clamp(tx, a, b);
    if (Math.abs(goal - x) < 6) { mode = 'sit'; until = performance.now() + 4500; hearts(3); say('love'); return; }
    mode = 'run'; runMood = ''; target = goal; // добежит — сядет с сердечком (как всегда после бега)
  }
  document.addEventListener('casualhub:vasyan-call', (e) => called(e.detail));

  // прокрутка страницы: вниз — котик спрыгивает на плитку ниже (а с нижней — на пол), вверх — запрыгивает на ближайшую
  // плитку выше, не дальше REACH за прыжок (по плиточкам, а не сразу наверх). Домотали до самого верха — приходит
  // в профиль: садится на низ баннера рядом с аватаркой. Не чаще раза в ~0,6 с, не посреди прыжка и не когда его держат;
  // при «меньше движения» — как раньше
  let scrollY0 = scrollY, scrollHop = 0, scrollLook = 0;
  addEventListener('scroll', () => {
    const dy = scrollY - scrollY0;
    scrollY0 = scrollY;
    if (!alive || !cat || calm || Math.abs(dy) < 2) return;
    const t = performance.now();
    // очень резкая прокрутка (рывок колесом или «в начало») — иногда пугается: хвост трубой, «!»
    if (Math.abs(dy) > 900 && !BUSY.includes(mode) && mode !== 'scared' && Math.random() < 0.35) { stopPlay(); scrollHop = t; scare(t); return; }
    if (t - scrollHop < 600 || ['drag', 'jump', 'climb', 'fall', 'prep', 'eat', 'drink', 'goEat', 'sniff', 'push', 'scared', 'litter', 'refuse', 'squat', 'hiss', 'walkoff', 'back', 'leave'].includes(mode)) return;
    if ((dy > 0 && !surf) || t - scrollLook < 160) return; // на полу и листают вниз — прыгать некуда; площадки ищем не на каждое событие
    scrollLook = t;
    const cx = x + size.w / 2, near = (p) => Math.abs((p.r.left + p.r.right) / 2 - cx);
    const ps = platforms().filter((p) => p.el !== surf && near(p) < 700);
    let next;
    if (dy > 0) next = ps.filter((p) => !p.seat && p.top > y + 20).sort((a, b) => a.top - b.top || near(a) - near(b))[0];
    else {
      // наверху страницы — место в профиле (если оно есть и котик ещё не там), иначе ближайшая плитка выше в пределах прыжка
      const seat = scrollY < 40 && !isSeat(surf) ? ps.find((p) => p.seat) : null;
      next = seat || ps.filter((p) => !p.seat && p.top < y - 30 && p.top >= y - REACH).sort((a, b) => b.top - a.top || near(a) - near(b))[0];
    }
    if (!next && (dy < 0 || !surf)) return; // выше прыгать некуда / уже на полу
    scrollHop = t;
    stopPlay(); clearBubble('zz');
    jumpTo(next ? next.el : null, x); // место на плитке — ближе к тому, где стоял (bounds в jumpTo)
  }, { passive: true });
  // переключатель в Настройках → Внешний вид
  document.addEventListener('change', (e) => {
    const c = e.target.closest && e.target.closest('[data-vasyan]');
    if (!c) return;
    st.off = !c.checked; save();
    if (st.off) unmount(); else mount();
    document.querySelectorAll('[data-vasyan]').forEach((x) => { x.checked = c.checked; });
  });
  // skins — все окрасы, наряды, миски и еда для магазина: { id, kind: 'skin' | 'outfit' | 'bowl' | 'food', name };
  // preview(id) — svg для карточки. act(вид) — показать повадку сразу (для проверки): sit, walk, jump, loaf, sleep, wash,
  // yawn, stretch, scratch, sneeze, roll, play, edge (только на карточке), scared, push (миска рядом, там же, где он)
  const kindOf = (id) => {
    const m = /^vasyan\.(skin|outfit|food|bowl|box)\./.exec(String(id || ''));
    if (m) return m[1];
    return COATS.some((c) => c.id === id) ? 'skin' : FOODS.some((f) => f.id === id) ? 'food' : BOWLS.some((b) => b.id === id) ? 'bowl' : BOXES.some((b) => b.id === id) ? 'box' : 'outfit';
  };
  // для игр на холсте (games/catch): кадр Васяна или еда пиксельной сеткой — { w, h, px }, px[y][x] — цвет CSS или null.
  // name — кадр из PIX или id еды из FOODS («food.» в начале можно); { coat, outfit } — id окраса и наряда, без них —
  // «Классика» без наряда (свой окрас и наряд страница берёт из skin() и outfit(), если own()). Только чтение: сетка каждый раз новая
  const PIX = { walkA: WALK_A, walkB: WALK_B, jump: JUMP, sit: SIT, blink: BLINK, purr: PURR, purrB: PURR_B, eatA: EAT_A, eatB: EAT_B, scared: SCARED, hang: HANG, hangB: HANG_B, heart: HEART,
    yawn: YAWN, sneeze: SNEEZE, hiss: HISS, potty: POTTY, stalkA: STALK_A, stalkB: STALK_B, wiggle: WIGGLE, playA: PLAY_A, playB: PLAY_B, stretch: STRETCH, scratch: SCRATCH,
    edge: EDGE, edgeB: EDGE_B, edgeBlink: EDGE_BLINK, loafBlink: LOAF_BLINK, mouse: MOUSE, vein: VEIN, drop: DROP, lickA: LICK_A, lickB: LICK_B, wipeA: WIPE_A, wipeB: WIPE_B, kneadA: KNEAD_A, kneadB: KNEAD_B, yarnA: YARN_A, yarnB: YARN_B, washA: WASH_A, washB: WASH_B, loaf: LOAF, sleep: SLEEP, sleepB: SLEEP_B };
  const pixRows = (name) => {
    const id = String(name || '').replace(/^food\./, '');
    return Object.prototype.hasOwnProperty.call(PIX, id) ? PIX[id] : FOODS.some((f) => f.id === id) ? foodOf(id).rows : null;
  };
  // «Новый дизайн»: для игр тот же кадр рисует новая модель, уменьшенная в клетки прежнего кадра (физика и хитбоксы те же)
  function rigBig(rows, name, o) {
    const R = window.HubVasyan, id = String(name);
    const pose = id === 'blink' ? 'blink' : rigPose(rows);
    const phase = id === 'blink' || id === 'jump' ? 0.5 : /B$/.test(id) ? 0.5 : 0;
    const big = document.createElement('canvas');
    big.width = 360; big.height = 300;
    const bc = big.getContext('2d', { willReadFrequently: true });
    R.draw(bc, phase * (R.cycles[pose] || 1), pose, coatOf(o && o.coat).id, outfitOf(o && o.outfit).id, rigFlip(rows));
    const data = bc.getImageData(0, 0, 360, 300).data;
    let x0 = 360, y0 = 300, x1 = 0, y1 = 0;
    for (let y = 0; y < 300; y++) for (let x = 0; x < 360; x++) if (data[(y * 360 + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x1 <= x0 || y1 <= y0 ? null : { big, x0, y0, x1, y1 };
  }
  // крупный кадр модели (только «Новый дизайн»): для игр, где Васян нарисован гладко
  function hires(name, o) {
    const rows = pixRows(name), r = rows && rows.head && rigOn() ? rigBig(rows, name, o) : null;
    if (!r) return null;
    const c = document.createElement('canvas');
    c.width = r.x1 - r.x0 + 1; c.height = r.y1 - r.y0 + 1;
    c.getContext('2d').drawImage(r.big, r.x0, r.y0, c.width, c.height, 0, 0, c.width, c.height);
    return c;
  }
  function rigPixels(rows, name, o) {
    const r = rigBig(rows, name, o);
    if (!r) return null;
    const { big, x0, y0, x1, y1 } = r;
    const W = rows.W, H = rows.H, k = Math.min(W / (x1 - x0 + 1), H / (y1 - y0 + 1)), w = (x1 - x0 + 1) * k, h = (y1 - y0 + 1) * k;
    const small = document.createElement('canvas');
    small.width = W; small.height = H;
    const sc = small.getContext('2d', { willReadFrequently: true });
    sc.imageSmoothingQuality = 'high';
    sc.drawImage(big, x0, y0, x1 - x0 + 1, y1 - y0 + 1, (W - w) / 2, H - h, w, h);
    const d = sc.getImageData(0, 0, W, H).data, hex = (n) => n.toString(16).padStart(2, '0');
    const px = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
      const i = (y * W + x) * 4;
      return d[i + 3] > 110 ? '#' + hex(d[i]) + hex(d[i + 1]) + hex(d[i + 2]) : null;
    }));
    return { w: W, h: H, px };
  }
  function pixels(name, o) {
    const rows = pixRows(name);
    if (!rows) return null;
    if (rows.head && rigOn()) { const p = rigPixels(rows, name, o); if (p) return p; }
    const { g, W, H } = cells(rows, true, coatOf(o && o.coat), outfitOf(o && o.outfit));
    return { w: W, h: H, px: g };
  }
  // тот же кадр svg-строкой (k — размер «пикселя»): чужой Васян в профиле друга (vasyan-visit.js), окрас и наряд — его
  const svgOf = (name, o, k = 3) => { const rows = pixRows(name); if (!rows) return '';
    const c = coatOf(o && o.coat).id, f = outfitOf(o && o.outfit).id;
    return rows.head ? catSvg(rows, k, c, f) : sprite(rows, k, true, c, f).svg; // голова есть только у кадров кота
  };
  // Домик (/domik/): те же действия и то же состояние, что у котика внизу экрана (его там нет — casualhub:vasyan-away)
  const out = () => (+st.awayUntil || 0) > Date.now();
  const home = {
    state: () => ({ alive, gone: !!st.gone, out: out(), hunger: st.hunger, thirst: st.thirst, mood: moodText(), bowl: st.bowl, water: st.water, dirt: st.box.n + poos.length, box: st.box.n, bond: bondInfo() }),
    pet: () => { if (!alive || out()) return false; const r = pet(); save(); return r; },
    // без bowlClick/feed: рассыпанную через край кучку в домике не видно, а к миске идти некому
    feed: () => {
      if (!alive) return false;
      if (bw.mode !== 'rest' && bw.mode !== 'slide') return 'falling';
      if (bw.flip) { bowlClick(); return 'flipped'; }
      const full = st.bowl >= 3;
      if (!full) { st.bowl += 1; st.seed = newSeed(); hopBowl(); }
      const eats = !out() && st.hunger > 2; // в домике докармливаем до полной шкалы
      if (eats) st.bowl -= 1;
      drawBowl();
      if (eats) ate(); else save();
      return !full ? true : eats ? 'ate' : 'full';
    },
    water: () => { if (!alive) return false; pour(); if (!out() && st.thirst > 2 && st.water > 0) drank(); return true; },
    clean: () => { if (!alive) return false; cleanBox(); return true; },
  };
  window.CasualVasyan = {
    home,
    pixels, hires, svg: svgOf,
    // новую модель игры ждут до того, как строить спрайты
    rig: () => (newLook() && !(window.CasualUtil.art || {}).old && !window.HubVasyan ? window.CasualUtil.script('/ui/vasyan-rig.js', () => !!window.HubVasyan).catch(() => {}) : Promise.resolve()),
    on: () => !st.off, own,
    skins: [...COATS.map((c) => ({ id: c.id, kind: 'skin', name: c.name })), ...OUTFITS.map((o) => ({ id: o.id, kind: 'outfit', name: o.name })),
      ...BOWLS.map((b) => ({ id: b.id, kind: 'bowl', name: b.name })), ...BOXES.map((b) => ({ id: b.id, kind: 'box', name: b.name })),
      ...FOODS.map((f) => ({ id: f.id, kind: 'food', name: f.name }))],
    preview, bowlPic, boxPic, owned: (id) => owned(kindOf(id), String(id || '').replace(/^vasyan\.(skin|outfit|food|bowl|box)\./, '')),
    skin: () => coat.id, outfit: () => outfit.id, food: () => st.food, bowl: () => bowlSkin.id, box: () => boxSkin.id, setSkin, setOutfit, setFood, setBowl, setBox,
    act: (k) => { if (alive && !BUSY.includes(mode)) act(k); },
    bond: bondInfo, // отношения: { v, lv, name, text, next, levels } — магазин; меняются — событие casualhub:vasyan-bond
  };
})();
