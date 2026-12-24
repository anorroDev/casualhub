/* Казуал Хаб: общий набор для пиксельных игр на холсте (/games/arena, tygydyk, logic, night, cukes; «Васян ловит еду» —
   со своим набором в app.js, отсюда берёт только подгонку поля). CasualPix:
   - цвета темы: theme('--panel-2', запасной) → [r, g, b] (через пробный элемент — понимается любая запись цвета), rgb, mix;
   - спрайты из сеток: fromRows(строки, палитра) → { w, h, px }, outlined (контур цветом INK или своим), mirror, rot90,
     toCanvas (холст и где на нём рисунок), toSvg (для иконок в разметке: off — блёклая, цветом текста), colorsOf;
   - цифры пиксельным шрифтом 3×5 с обводкой: text(строка, цвет, фон) — только цифры и знаки «+-:/%x», слов на холсте нет
     (их не перевести);
   - fitter(box, frame, canvas, W, H, долю окна по высоте) — целое число точек экрана на пиксель мира: пиксели ровные; высота —
     сколько оставляет полю окно (CasualFull.room из /games/full.js, во весь экран — экран), доля окна — если full.js нет;
     place(frame, W, H, ширина) — тот же расчёт для своей подгонки;
   - looper(tick) — цикл по времени (CasualUtil.loop), run(fps) / halt();
   - api(method, path, body) — запрос к /api с токеном вошедшего; token(); rng(зерно-строка) — повторяемый случай. */
(() => {
  const U = window.CasualUtil || {};
  const read = U.read || ((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } });
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  async function api(method, path, body) {
    const t = token();
    let r;
    try {
      r = await fetch('/api' + path, { method, cache: 'no-store', headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new Error('Нет связи с сервером. Счёт не сохранился'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const er = new Error(d.error || 'Не получилось, попробуй ещё раз'); er.status = r.status; throw er; }
    return d;
  }

  // ---------- цвета темы ----------
  let probe = null;
  function rgbOf(s) {
    let m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s || '');
    if (m) return [+m[1], +m[2], +m[3]].map(Math.round);
    m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s || '');
    return m ? [+m[1], +m[2], +m[3]].map((v) => Math.round(v * 255)) : null;
  }
  function theme(v, fb) {
    if (!probe) { probe = document.createElement('i'); probe.hidden = true; document.body.appendChild(probe); }
    probe.style.color = `var(${v}, ${fb})`;
    return rgbOf(getComputedStyle(probe).color) || rgbOf(fb) || [128, 128, 128];
  }
  const rgb = (c, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
  const mix = (a, c, t) => a.map((v, i) => Math.round(v + (c[i] - v) * t));

  // ---------- спрайты ----------
  const INK = '#1B1B1F';
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // новая графика (CasualUtil.art): объём спрайта — свет на верхней и левой кромке, тень на нижней и правой
  const FLAT = !!(window.CasualUtil && window.CasualUtil.art && window.CasualUtil.art.old);
  const tone = (v, k) => {
    if (!/^#[0-9a-f]{6}$/i.test(v)) return v;
    const n = parseInt(v.slice(1), 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
    return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('');
  };
  // skip — клетки контура («x,y»), которые добавил outlined: их не красим, и для спрайта они край
  function volume(p, skip) {
    const open = (x, y) => { const v = p.px[y] && p.px[y][x]; return !v || v === INK || skip.has(x + ',' + y); };
    const px = p.px.map((row, y) => row.map((v, x) => {
      if (!v || v === INK || skip.has(x + ',' + y)) return v;
      if (open(x, y - 1) || open(x - 1, y)) return tone(v, 0.3);
      if (open(x, y + 1) || open(x + 1, y)) return tone(v, -0.26);
      if (open(x, y - 2) || open(x - 2, y)) return tone(v, 0.12);
      if (open(x, y + 2) || open(x + 2, y)) return tone(v, -0.1);
      return v;
    }));
    return { w: p.w, h: p.h, px };
  }
  // vol — объём наложит outlined, уже после того как выбрал цвет контура по неосветлённым клеткам
  const fromRows = (rows, pal) => {
    const w = Math.max(...rows.map((r) => r.length));
    return { w, h: rows.length, px: rows.map((r) => [...r.padEnd(w, '.')].map((ch) => (ch === '.' ? null : pal[ch] || null))), vol: !FLAT };
  };
  function inkOf(px) {
    const n = new Map();
    px.forEach((row, y) => row.forEach((v, x) => { if (v && DIRS.some(([dx, dy]) => !(px[y + dy] && px[y + dy][x + dx]))) n.set(v, (n.get(v) || 0) + 1); }));
    if (n.has(INK)) return INK;
    let best = INK, k = 0;
    for (const [v, c] of n) if (c > k) { best = v; k = c; }
    return best;
  }
  function outlined(p, ink = inkOf(p.px)) {
    const w = p.w + 2, h = p.h + 2;
    const px = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (p.px[y - 1] && p.px[y - 1][x - 1]) || null));
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!px[y][x] && DIRS.some(([dx, dy]) => { const v = px[y + dy] && px[y + dy][x + dx]; return v && v !== ink && v !== INK; })) add.push([x, y]);
    }
    add.forEach(([x, y]) => { px[y][x] = ink; });
    return p.vol ? volume({ w, h, px }, new Set(add.map(([x, y]) => x + ',' + y))) : { w, h, px };
  }
  const mirror = (p) => ({ w: p.w, h: p.h, px: p.px.map((r) => r.slice().reverse()) });
  const rot90 = (p) => ({ w: p.h, h: p.w, px: Array.from({ length: p.w }, (_, y) => Array.from({ length: p.h }, (_, x) => p.px[p.h - 1 - x][y])) });
  // перекрасить: все пиксели одним цветом (вспышка от удара, тень)
  const tint = (p, c) => ({ w: p.w, h: p.h, px: p.px.map((r) => r.map((v) => (v ? c : null))) });
  function toCanvas(p) {
    const c = document.createElement('canvas');
    c.width = p.w; c.height = p.h;
    const g = c.getContext('2d');
    let x0 = p.w, x1 = 0, y0 = p.h, y1 = 0;
    p.px.forEach((row, y) => row.forEach((v, x) => {
      if (!v) return;
      g.fillStyle = v; g.fillRect(x, y, 1, 1);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }));
    return { cv: c, w: p.w, h: p.h, x0, x1, y0, y1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, hw: (x1 - x0 + 1) / 2, hh: (y1 - y0 + 1) / 2 };
  }
  function toSvg(p, k, off) {
    const ink = inkOf(p.px), by = new Map();
    p.px.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const v = row[x];
        if (!v) { x++; continue; }
        let e = x + 1;
        while (e < row.length && row[e] === v) e++;
        const key = off ? (v === ink ? 'o' : 'f') : v;
        by.set(key, (by.get(key) || '') + `M${x} ${y}h${e - x}v1h-${e - x}z`);
        x = e;
      }
    });
    let out = '';
    for (const [v, d] of by) out += off ? `<path fill="currentColor" opacity="${v === 'o' ? '.75' : '.2'}" d="${d}"/>` : `<path fill="${v}" d="${d}"/>`;
    return `<svg viewBox="0 0 ${p.w} ${p.h}" width="${p.w * k}" height="${p.h * k}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${out}</svg>`;
  }
  const colorsOf = (p) => [...new Set(p.px.flat().filter((v) => v && v !== INK))];

  // ---------- цифры ----------
  const GLYPH = {
    0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
    3: ['111', '001', '011', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
    6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
    9: ['111', '101', '111', '001', '111'], '+': ['000', '010', '111', '010', '000'], '-': ['000', '000', '111', '000', '000'],
    ':': ['000', '010', '000', '010', '000'], '/': ['001', '001', '010', '100', '100'], '%': ['101', '001', '010', '100', '101'],
    x: ['000', '101', '010', '101', '000'], '!': ['010', '010', '010', '000', '010'],
  };
  const texts = new Map();
  function text(s, color, bg) {
    const key = s + '|' + color + '|' + bg;
    let t = texts.get(key);
    if (t) return t;
    const w = s.length * 4 + 1, h = 7, dots = [];
    [...s].forEach((ch, i) => (GLYPH[ch] || []).forEach((row, y) => [...row].forEach((v, x) => { if (v === '1') dots.push([1 + i * 4 + x, 1 + y]); })));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (bg) { g.fillStyle = bg; for (const [x, y] of dots) for (const [dx, dy] of DIRS) g.fillRect(x + dx, y + dy, 1, 1); }
    g.fillStyle = color;
    for (const [x, y] of dots) g.fillRect(x, y, 1, 1);
    t = { cv: c, w, h };
    if (texts.size > 256) texts.clear(); // числа урона разные: с малым запасом холстики пересоздавались бы каждые пару секунд
    texts.set(key, t);
    return t;
  }
  const clearText = () => texts.clear();

  // ---------- поле на экране ----------
  // целое число точек экрана на пиксель мира: не шире коробки и не выше места, которое остаётся полю в окне (во весь экран —
  // в экране): CasualFull.room из /games/full.js; без него — доля окна frac. place(frame, W, H, cw) — то же для игр со своей
  // подгонкой («Логика»): { k, w, h } — точек на пиксель и размер поля в пикселях страницы
  function place(frame, W, H, cw, frac = 0.7) {
    const dpr = devicePixelRatio || 1, F = window.CasualFull;
    const maxH = F && F.room ? F.room(frame) : Math.max(150, Math.min(innerHeight * frac, innerHeight - 150));
    const k = Math.max(1, Math.min(Math.floor(cw * dpr / W + 1e-6), Math.floor(maxH * dpr / H + 1e-6)));
    const w = W * k / dpr, h = H * k / dpr;
    // по ширине поля — строка счёта и кнопки во весь экран (правила — в full.js)
    const st = frame.closest && frame.closest('.cg-stage');
    if (st && st.style && st.style.setProperty) st.style.setProperty('--cf-w', Math.round(w) + 'px');
    return { k, w, h };
  }
  function fitter(box, frame, cv, W, H, frac = 0.7, extra) {
    let kNow = 0;
    const fit = () => {
      const { k, w, h } = place(frame, W, H, box.clientWidth || 320, frac);
      if (k !== kNow) { kNow = k; cv.width = W * k; cv.height = H * k; }
      frame.style.aspectRatio = 'auto';
      frame.style.width = w + 'px';
      frame.style.height = h + 'px';
      if (extra) extra();
    };
    let t = 0;
    const soon = () => { clearTimeout(t); t = setTimeout(fit, 40); };
    if (window.ResizeObserver) new ResizeObserver(soon).observe(box);
    addEventListener('resize', soon);
    // во весь экран и обратно: размер окна браузер сообщит сам, но разворот на окно (iPhone) окна не меняет
    document.addEventListener('casualhub:full', () => { fit(); soon(); });
    (function watchDpr() {
      // при размере сайта не 100 % devicePixelRatio подменён (util.js, sizeShim), а @media смотрит на настоящую плотность
      const z = (U.size && U.size.get ? U.size.get() : 100) / 100 || 1;
      const mq = matchMedia(`(resolution: ${(devicePixelRatio || 1) / z}dppx)`);
      const f = () => { soon(); if (mq.removeEventListener) mq.removeEventListener('change', f); watchDpr(); };
      if (mq.addEventListener) mq.addEventListener('change', f);
    })();
    return fit;
  }
  // ---------- цикл ----------
  function looper(tick) {
    let stop = null, fps = 0;
    return {
      run(f) {
        if (stop && fps === f) return;
        if (stop) stop();
        fps = f;
        const fn = (k) => tick(k / 60);
        if (U.loop) { stop = U.loop(fn, f); return; }
        let raf = 0, last = 0;
        const step = (now) => { raf = requestAnimationFrame(step); const k = last ? Math.min(4, (now - last) / (1000 / 60)) : 1; last = now; if (!document.hidden) fn(k); };
        raf = requestAnimationFrame(step);
        stop = () => cancelAnimationFrame(raf);
      },
      halt() { if (stop) stop(); stop = null; fps = 0; },
    };
  }
  // ---------- случай ----------
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function rng(seed) {
    let a = hash(String(seed));
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // день по Киеву (как у сервера): зерно игр дня
  const kyivDay = (now = Date.now()) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kiev', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); } catch (e) { return new Date(now).toISOString().slice(0, 10); } };
  const mmss = (sec) => { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  window.CasualPix = Object.freeze({ token, api, theme, rgb, mix, INK, DIRS, fromRows, inkOf, outlined, mirror, rot90, tint, toCanvas, toSvg, colorsOf, text, clearText, place, fitter, looper, hash, rng, kyivDay, mmss });
})();
