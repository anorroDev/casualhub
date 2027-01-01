/* Казуал Хаб: эффекты «Казуалстоуна» — частицы на одном холсте поверх стола и движения карт при ударе.
   Координаты — местные пиксели блока stage. Кадры идут, только пока есть что рисовать; при calm() ничего не летает.
   Ожидания здесь на setTimeout, а не на кадрах: в фоновой вкладке rAF стоит, а партия должна идти дальше. */
window.CasualFx = (stage, calm) => {
  const cv = document.createElement('canvas');
  cv.className = 'du-canvas';
  cv.setAttribute('aria-hidden', 'true');
  stage.appendChild(cv);
  const ctx = cv.getContext('2d');
  const MAX = 700, TAU = Math.PI * 2;
  let parts = [], raf = 0, last = 0, W = 0, H = 0, dpr = 1;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const one = (list) => list[Math.floor(Math.random() * list.length)];
  const later = (ms) => new Promise((r) => setTimeout(r, ms));

  // цвета, форма, скорость, тяжесть (минус — вверх), жизнь, размер, число
  const KINDS = {
    hit: { c: ['#fff6c8', '#ffb03a', '#ff5138'], s: 'spark', v: [90, 330], g: 420, l: [0.25, 0.6], z: [2, 4], n: 16 },
    heal: { c: ['#6ff09a', '#c9ffd9', '#2fbf6a'], s: 'plus', v: [15, 70], g: -110, l: [0.6, 1], z: [3, 6], n: 14 },
    buff: { c: ['#ffd76a', '#ff9d2e'], s: 'spark', v: [40, 140], g: -240, l: [0.4, 0.8], z: [2, 4], n: 18 },
    armor: { c: ['#c9d4e3', '#7f91a8', '#eef4ff'], s: 'square', v: [50, 150], g: 160, l: [0.4, 0.8], z: [3, 6], n: 16 },
    shield: { c: ['#ffe38a', '#fff7d6'], s: 'dot', v: [70, 130], g: 0, l: [0.35, 0.6], z: [2, 4], n: 18, ring: 1 },
    freeze: { c: ['#9fe8ff', '#e6fbff', '#59bfff'], s: 'diamond', v: [30, 130], g: 60, l: [0.6, 1.1], z: [3, 6], n: 20, ring: 1 },
    magic: { c: ['#c77dff', '#f0d9ff', '#7b4bd6'], s: 'dot', v: [30, 150], g: -30, l: [0.5, 0.9], z: [3, 8], n: 22, ring: 1 },
    dust: { c: ['#b8a58c', '#8f7d68', '#d8c9b0'], s: 'smoke', v: [40, 130], g: -20, l: [0.35, 0.7], z: [4, 9], n: 16, flat: 0.3 },
    ash: { c: ['#8c8794', '#4f4a58', '#c4bfca', '#ff7b39'], s: 'shard', v: [40, 200], g: 380, l: [0.5, 1], z: [3, 8], n: 26 },
  };

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const born = [];
    parts = parts.filter((p) => (p.t += dt) < p.life);
    for (const p of parts) if (p.t >= 0) draw(p, dt, born);
    parts.push(...born.slice(0, MAX - parts.length));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    raf = parts.length ? requestAnimationFrame(frame) : 0;
  }
  function start() {
    if (raf) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = stage.offsetWidth;
    H = stage.offsetHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function add(p) {
    if (parts.length >= MAX) return;
    parts.push(Object.assign({ t: 0, vx: 0, vy: 0, g: 0, rot: rnd(0, TAU), vr: rnd(-7, 7) }, p));
    start();
  }

  function draw(p, dt, born) {
    const k = p.t / p.life;
    ctx.globalCompositeOperation = 'source-over';
    if (p.s === 'shot') {
      // снаряд по дуге, за ним хвост
      const e = k * k * (3 - 2 * k), u = 1 - e;
      const x = u * u * p.x0 + 2 * u * e * p.xm + e * e * p.x1, y = u * u * p.y0 + 2 * u * e * p.ym + e * e * p.y1;
      for (let i = 0; i < 2; i++) born.push({ s: 'dot', x: x + rnd(-4, 4), y: y + rnd(-4, 4), vx: rnd(-25, 25), vy: rnd(-25, 25), g: 0, t: 0, life: rnd(0.18, 0.4), z: rnd(2, 5), color: p.color, glow: 1, rot: 0, vr: 0 });
      ctx.globalCompositeOperation = 'lighter';
      glow(x, y, 17, p.color);
      glow(x, y, 7, '#ffffff');
      return;
    }
    p.vy += p.g * dt;
    p.x += (p.vx + (p.sway ? Math.sin(p.t * 4 + p.rot) * p.sway : 0)) * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
    ctx.globalAlpha = Math.min(1, (1 - k) * (p.hold || 1.6));
    ctx.fillStyle = ctx.strokeStyle = p.color;
    const z = p.z;
    if (p.glow || p.s === 'spark' || p.s === 'flash' || p.s === 'ring') ctx.globalCompositeOperation = 'lighter';
    if (p.s === 'spark') {
      ctx.lineWidth = z * (1 - k * 0.6);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke();
    } else if (p.s === 'ring') {
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, z * (0.35 + k), 0, TAU); ctx.stroke();
    } else if (p.s === 'flash') {
      glow(p.x, p.y, z * (0.6 + k * 0.6), p.color);
    } else if (p.s === 'dot' || p.s === 'smoke') {
      if (p.s === 'smoke') ctx.globalAlpha *= 0.55;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s === 'smoke' ? z * (0.7 + k) : z * (1 - k * 0.5), 0, TAU); ctx.fill();
    } else {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.s === 'plus' ? 0 : p.rot);
      if (p.s === 'piece') {
        // осколок портрета: треугольник, вырезанный из картинки
        ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
        if (p.img) { ctx.clip(); ctx.drawImage(p.img, p.sx, p.sy, p.sw, p.sh, p.ox, p.oy, p.w, p.h); } else ctx.fill();
      } else if (p.s === 'plus') {
        ctx.fillRect(-z, -z / 3, z * 2, z / 1.5); ctx.fillRect(-z / 3, -z, z / 1.5, z * 2);
      } else if (p.s === 'diamond' || p.s === 'shard') {
        ctx.beginPath(); ctx.moveTo(0, -z * 1.4); ctx.lineTo(z * 0.6, 0); ctx.lineTo(0, z * (p.s === 'shard' ? 0.5 : 1.4)); ctx.lineTo(-z * 0.6, 0); ctx.fill();
      } else if (p.s === 'confetti') {
        ctx.fillRect(-z / 2, -z * Math.abs(Math.cos(p.t * 6 + p.z)), z, z * 2 * Math.abs(Math.cos(p.t * 6 + p.z)));
      } else ctx.fillRect(-z / 2, -z / 2, z, z);
      ctx.restore();
    }
  }
  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  function burst(x, y, kind, { n, delay = 0, power = 1 } = {}) {
    if (calm()) return;
    const k = KINDS[kind], count = n || k.n;
    if (kind === 'hit') add({ s: 'flash', x, y, z: 30 * power, color: '#fff1c0', life: 0.18, t: -delay });
    if (k.ring) add({ s: 'ring', x, y, z: 38, color: k.c[0], life: 0.45, t: -delay });
    for (let i = 0; i < count; i++) {
      const a = rnd(0, TAU), v = rnd(k.v[0], k.v[1]) * power;
      add({ s: k.s, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * (k.flat || 1), g: k.g, drag: 1.6, z: rnd(k.z[0], k.z[1]), color: one(k.c), life: rnd(k.l[0], k.l[1]), t: -delay });
    }
  }
  // снаряд из a в b ({cx, cy}); обещание выполняется, когда долетел
  function shot(a, b, color, delay = 0) {
    if (calm()) return Promise.resolve();
    const dx = b.cx - a.cx, dy = b.cy - a.cy, d = Math.hypot(dx, dy), bend = rnd(0.12, 0.28) * (Math.random() < 0.5 ? -1 : 1);
    const life = Math.min(0.5, 0.22 + d / 1600);
    add({ s: 'shot', x0: a.cx, y0: a.cy, x1: b.cx, y1: b.cy, xm: a.cx + dx / 2 - dy * bend, ym: a.cy + dy / 2 + dx * bend, color, life, t: -delay / 1000 });
    return later(life * 1000 + delay);
  }
  // замах, рывок в цель и назад; обещание выполняется в миг удара
  function dash(node, dx, dy) {
    if (calm() || !node.animate) return later(220);
    const d = Math.hypot(dx, dy) || 1, k = Math.max(0.3, 1 - (node.offsetHeight * 0.55) / d), tilt = dx > 0 ? 9 : -9;
    const swing = node.animate([
      { transform: 'none', zIndex: 9 },
      { transform: `translate(${-dx * 0.12}px, ${-dy * 0.12}px) scale(1.14) rotate(${-tilt}deg)`, zIndex: 9, offset: 0.38, easing: 'cubic-bezier(.7,0,1,.7)' },
      { transform: `translate(${dx * k}px, ${dy * k}px) scale(1.12) rotate(${tilt}deg)`, zIndex: 9, offset: 0.56 },
      { transform: `translate(${dx * k * 0.9}px, ${dy * k * 0.9}px) scale(1.05)`, zIndex: 9, offset: 0.68, easing: 'ease-out' },
      { transform: 'none', zIndex: 9 },
    ], { duration: 620 });
    return Object.assign(later(347), { cancel: () => swing.cancel() });
  }
  // отдача и вспышка: translate и scale складываются с рывком (тот на transform)
  function recoil(node, dx, dy, n) {
    if (calm() || !node.animate) return;
    const d = Math.hypot(dx, dy) || 1, a = Math.min(22, 7 + n * 2.2), x = (dx / d) * a, y = (dy / d) * a;
    node.animate([
      { translate: '0 0', scale: 1, filter: 'brightness(2.6) sepia(1) saturate(5) hue-rotate(-35deg)' },
      { translate: `${x}px ${y}px`, scale: 0.9, offset: 0.25 },
      { translate: `${-x * 0.3}px ${-y * 0.3}px`, scale: 1.04, offset: 0.65 },
      { translate: '0 0', scale: 1, filter: 'none' },
    ], { duration: 320, easing: 'ease-out' });
  }
  function shake(node, n) {
    if (calm() || !node.animate || n < 1) return;
    const a = Math.min(15, 1 + n * 1.7);
    node.animate([
      { translate: '0 0' }, { translate: `${-a}px ${a * 0.5}px` }, { translate: `${a * 0.8}px ${-a * 0.45}px` },
      { translate: `${-a * 0.5}px ${-a * 0.2}px` }, { translate: `${a * 0.25}px ${a * 0.15}px` }, { translate: '0 0' },
    ], { duration: Math.min(520, 220 + n * 30) });
  }
  // портрет разлетается на осколки; b — {x, y, w, h}, img — картинка портрета (object-fit: cover, 50% 20%) или её нет
  function shatter(b, img) {
    if (calm()) return;
    const ok = img && img.complete && img.naturalWidth;
    let crop = null;
    if (ok) {
      const s = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight), sw = b.w / s, sh = b.h / s;
      crop = { img, sx: (img.naturalWidth - sw) / 2, sy: (img.naturalHeight - sh) * 0.2, sw, sh };
    }
    const COLS = 4, ROWS = 5, w = b.w / COLS, h = b.h / ROWS;
    for (let i = 0; i < COLS; i++) {
      for (let j = 0; j < ROWS; j++) {
        for (const tri of [[[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]]]) {
          const mx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, my = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          const x = b.x + (i + mx) * w, y = b.y + (j + my) * h;
          add(Object.assign({
            s: 'piece', x, y, vx: (x - b.cx) * rnd(3, 8), vy: (y - b.cy) * rnd(3, 7) - rnd(40, 200), g: 620, rot: 0, vr: rnd(-9, 9),
            life: rnd(0.9, 1.5), hold: 2.5, color: one(['#c79a45', '#8a5a2a', '#46231f']),
            pts: tri.map(([px, py]) => [(px - mx) * w, (py - my) * h]), ox: -(i + mx) * w, oy: -(j + my) * h, w: b.w, h: b.h,
          }, crop));
        }
      }
    }
    add({ s: 'flash', x: b.cx, y: b.cy, z: b.w * 1.8, color: '#fff6d0', life: 0.4 });
    add({ s: 'ring', x: b.cx, y: b.cy, z: b.w * 1.5, color: '#ffd76a', life: 0.6 });
    burst(b.cx, b.cy, 'hit', { n: 60, power: 1.8 });
    burst(b.cx, b.cy, 'ash', { n: 40, power: 1.4 });
  }
  // победа — золотое конфетти, поражение — пепел
  function rain(won) {
    if (calm()) return;
    const w = stage.offsetWidth, h = stage.offsetHeight;
    for (let i = 0; i < (won ? 170 : 90); i++) {
      add({
        s: won ? 'confetti' : 'shard', x: rnd(0, w), y: rnd(-20, -4), vx: rnd(-20, 20), vy: won ? rnd(90, 230) : rnd(25, 80), sway: won ? 45 : 22,
        g: won ? 40 : 5, z: won ? rnd(5, 9) : rnd(2, 5), color: one(won ? ['#ffd76a', '#f6b73c', '#fff1bd', '#c98a16', '#ff7a5c'] : ['#6d6975', '#47434f', '#98949f']),
        life: Math.min(won ? 4.2 : 6, (h / (won ? 150 : 55)) * rnd(0.8, 1.2)), hold: 3, t: -rnd(0, won ? 1.1 : 2.4),
      });
    }
  }
  function clear() {
    parts = [];
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    ctx.clearRect(0, 0, W, H);
  }
  return { burst, shot, dash, recoil, shake, shatter, rain, clear };
};
