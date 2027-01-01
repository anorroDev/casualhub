/* Казуал Хаб: «Не-Васян» — хоррор от первого лица (/games/night/; квартиры и ночь дня — maps.js, сервер —
   functions/_lib/game-night.js, пиксельный набор — /games/pix.js). Рейкастер на холсте 160×100: стены с узором, пол и
   потолок по пикселю, спрайты (корм, диван, коробка, телевизор, лежанка, Не-Васян) с глубиной по столбцам. Камера низко —
   кошачьи глаза: стены над головой огромные. Темно: видно на полтора шага; «кошачьи глаза» (F) — зелёное ночное зрение
   на четыре шага, садятся и медленно заряжаются. Окна светят луной.
   Не-Васян — высокая чёрная тень кота с белыми глазами (глаза видно и в темноте): обходит комнаты (точки p), иногда
   замирает в проёме; идёт на шум (бег, удар о стену, хруст корма); увидел — гонится быстрее шага, но медленнее бега;
   потерял — ищет там, где видел, и уходит. Спрятаться (E) — под диван или в коробку рядом: если он видел, как прятался, —
   найдёт; если подошёл близко — нужно не дышать (пробел), пока хватает дыхания. Поймал — скример (лицо и визг, Web Audio;
   «без скримеров» и «меньше движения» — без вспышек и тряски, тише).
   Звук — главное: сердце чаще, когда он близко; дыхание; шаги за стенкой (слева или справа); мяуканье голосом Васяна из
   другой комнаты; скрежет; пылесос гудит в темноте; телевизор сам включается с шипением и светом. Всё синтезом, без файлов.
   Счёт — время: собрал весь корм и вернулся на лежанку. Ночь дня одна на всех; вошёл — start в начале, finish в конце.
   Сложность (NM.DIFF, кнопки — /games/diff.js) выбирается перед ночью и уходит в start: скорость, зрение и слух Не-Васяна,
   сколько он ещё не ищет, «глаза» и силы на бег. «Казуальный» — тренировка: ночь засчитана как сыгранная, но в рекорды,
   список друзей и «Неделю игр» не идёт. */
(() => {
  const U = window.CasualUtil || {}, NM = window.CasualNightMaps, X = window.CasualPix, CD = window.CasualDiff;
  const $ = (id) => document.getElementById(id);
  const cv = $('nvCanvas'), frame = $('nvFrame'), box = $('nvBox'), over = $('nvOver'), tipEl = $('nvTip');
  if (!cv || !NM || !X) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)'), finePtr = matchMedia('(pointer: fine)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const KEY = 'casualhub.night.v1';
  let soft = (() => { try { return (JSON.parse(localStorage.getItem(KEY) || 'null') || {}).soft === true; } catch (e) { return false; } })();
  const W = 160, H = 100, EYE = 0.24, KP = H * 0.92, PLANE = 0.7, TEX = 16;
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const oc = off.getContext('2d');
  const img = oc.createImageData(W, H), px = new Uint32Array(img.data.buffer);
  const zbuf = new Float32Array(W);
  const clamp = (v, a, c) => Math.max(a, Math.min(c, v));
  const pack = (r, g, b) => (255 << 24) | (clamp(b | 0, 0, 255) << 16) | (clamp(g | 0, 0, 255) << 8) | clamp(r | 0, 0, 255);

  // ---------- текстуры (16×16, цвета ночи) ----------
  const T = {};
  function texture(fn) { const t = new Array(TEX * TEX); for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) t[y * TEX + x] = fn(x, y); return t; }
  T['#'] = texture((x, y) => { const s = (x % 8 === 0) ? 0.82 : 1, d = ((x + y * 3) % 16 === 0) ? 1.12 : 1; return [118 * s * d, 104 * s * d, 128 * s * d]; }); // обои с полоской
  T.k = texture((x, y) => (x % 8 === 0 || y % 8 === 0 ? [150, 156, 160] : [196, 206, 210])); // кафель
  T.w = texture((x, y) => (x === 0 || x === 15 || y === 0 || y === 15 || x === 8 || y === 8 ? [70, 60, 52] : [64 + y * 3, 92 + y * 3, 150 + y * 2])); // окно и луна
  const FLOOR = texture((x, y) => { const plank = Math.floor(y / 4) % 2 ? 0.9 : 1, seam = y % 4 === 0 ? 0.7 : 1; return [120 * plank * seam, 86 * plank * seam, 58 * plank * seam]; });

  // ---------- спрайты ----------
  const SPR = {};
  function sprite(rows, pal, glow) {
    const h = rows.length, w = Math.max(...rows.map((r) => r.length)), p = new Array(w * h).fill(null), e = new Uint8Array(w * h);
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.' && pal[ch]) { p[y * w + x] = pal[ch]; if (glow && glow.includes(ch)) e[y * w + x] = 1; } }));
    // новая графика: свет на верхней и левой кромке, тень на нижней и правой (светящиеся клетки не трогаются)
    if (!(window.CasualUtil && window.CasualUtil.art && window.CasualUtil.art.old)) {
      const at = (x, y) => (x >= 0 && x < w && y >= 0 && y < h ? p[y * w + x] : null);
      const lit = [];
      p.forEach((c, i) => {
        const x = i % w, y = Math.floor(i / w);
        if (!c || e[i]) return;
        const k = !at(x, y - 1) || !at(x - 1, y) ? 1.45 : !at(x, y + 1) || !at(x + 1, y) ? 0.65 : 1;
        if (k !== 1) lit.push([i, c.map((v) => Math.min(255, Math.round(v * k + (k > 1 ? 14 : 0))))]);
      });
      lit.forEach(([i, c]) => { p[i] = c; });
    }
    return { w, h, p, e };
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const P = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
  // Не-Васян: слишком высокий, слишком тонкий, глаза — белые и светятся (E)
  const NV_ROWS = ['..k.......k..', '..kk.....kk..', '..kkk...kkk..', '..kkkkkkkkk..', '.kkkkkkkkkkk.', '.kkEEkkkEEkk.', '.kkEEkkkEEkk.', '.kkkkkkkkkkk.', '.kkkkknkkkkk.', '..kkkkkkkkk..', '...kkkkkkk...', '...kkkkkkk...', '..kkkkkkkkk..', '..kkkkkkkkk..', '.kkkkkkkkkkk.', '.kkkkkkkkkkk.', '.kkkkkkkkkkk.', '.kkkkkkkkkkk.', '..kkkkkkkkk..', '..kkkkkkkkk..', '..kkk...kkk..', '..kkk...kkk..', '..kk.....kk..', '..kk.....kk..', '.kkk.....kkk.'];
  const NV_ROWS_B = NV_ROWS.slice(0, 20).concat(['..kkkkkkkkk..', '...kkk.kkk...', '...kk...kk...', '..kkk...kk...', '..kk....kkk..']);
  function makeSprites() {
    const V = window.CasualVasyan;
    const kib = V.pixels('kibble');
    SPR.food = { w: kib.w, h: kib.h, p: kib.px.flat().map((c) => (c ? hex(c.slice(0, 7)) : null)), e: new Uint8Array(kib.w * kib.h) };
    SPR.sofa = sprite(['.RRRRRRRRRRRRRR.', 'RrrrrrrrrrrrrrrR', 'RrrrrrrrrrrrrrrR', 'RRRRRRRRRRRRRRRR', 'RrrrrrrrrrrrrrrR', 'RrrrrrrrrrrrrrrR', 'RRRRRRRRRRRRRRRR', 'N..............N'], P({ R: '#5A3A58', r: '#7A4E76', N: '#2A1E18' }));
    SPR.box = sprite(['NnnnnnnnnnN', 'nNcccccccNn', 'nnnnnnnnnnn', 'nnnnnnnnnnn', 'nnnnnnnnnnn', 'nnnnnnnnnnn', 'nnnnnnnnnnn', 'NnnnnnnnnnN'], P({ N: '#6E472C', n: '#A8693A', c: '#D39A5E' }));
    SPR.tv = sprite(['kkkkkkkkkkkk', 'kssssssssssk', 'kssssssssssk', 'kssssssssssk', 'kssssssssssk', 'kkkkkkkkkkkk', '....kkkk....', '...kkkkkk...'], P({ k: '#16171C', s: '#22252E' }));
    SPR.tvOn = sprite(['kkkkkkkkkkkk', 'kssSssSssSsk', 'kSssSssSssSk', 'ksSssSssSssk', 'kssSssSssSsk', 'kkkkkkkkkkkk', '....kkkk....', '...kkkkkk...'], P({ k: '#16171C', s: '#C9D3E3', S: '#FFFFFF' }), 'sS');
    SPR.bed = sprite(['.QQQQQQQQQQQQ.', 'QPPPPPPPPPPPPQ', 'QPqqqqqqqqqqPQ', 'QPqqqqqqqqqqPQ', 'QPPPPPPPPPPPPQ', '.QQQQQQQQQQQQ.'], P({ Q: '#3E2E7A', P: '#6A55C8', q: '#9C8AE8' }));
    SPR.nv = sprite(NV_ROWS, P({ k: '#050507', E: '#F4F4F8', n: '#26262E' }), 'E');
    SPR.nvB = sprite(NV_ROWS_B, P({ k: '#050507', E: '#F4F4F8', n: '#26262E' }), 'E');
  }

  // ---------- звук (Web Audio, синтез) ----------
  const A = { ctx: null, master: null, noise: null, drone: null };
  const soundOn = () => !(window.CasualSound && window.CasualSound.on && !window.CasualSound.on());
  // громкость звуков (ползунок «Звуки» в sound.js): 0–100 %, слышимость — квадратом, как у остальных звуков игр
  const sfxK = () => { const CS = window.CasualSound, v = CS && CS.vol ? +CS.vol().sfx : 100; return Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) ** 2 : 1; };
  // музыка (тревожный эмбиент из sound.js) — пока идёт ночь
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  function audioStart() {
    if (A.ctx || !soundOn()) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      A.ctx = new AC();
      const comp = A.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 8;
      A.master = A.ctx.createGain(); A.master.gain.value = 0.75 * sfxK();
      A.master.connect(comp).connect(A.ctx.destination);
      const len = A.ctx.sampleRate * 2, buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      A.noise = buf;
      // гул квартиры: низкий, едва слышный
      const o = A.ctx.createOscillator(), g = A.ctx.createGain(), lp = A.ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 41; lp.type = 'lowpass'; lp.frequency.value = 120; g.gain.value = 0.05;
      o.connect(lp).connect(g).connect(A.master); o.start();
      A.drone = { o, g };
    } catch (e) { A.ctx = null; }
  }
  function audioStop() { try { if (A.ctx) A.ctx.close(); } catch (e) {} A.ctx = null; A.master = null; }
  // ночь кончилась: когда доиграют скример или рассвет, звук засыпает — иначе гул квартиры тянулся бы под окном итога и
  // в фоновой вкладке. Новая ночь будит его в start()
  function audioIdle() {
    const c = A.ctx;
    if (c) setTimeout(() => { if (A.ctx === c && g.state !== 'play' && g.state !== 'caught') c.suspend().catch(() => {}); }, 1500);
  }
  // кнопка «Звук» и ползунок «Звуки» посреди ночи: выключили — тишина (и гул тоже), включили — звук появляется
  function audioSync() {
    const on = soundOn() && sfxK() > 0;
    if (on && !A.ctx && g.state === 'play') audioStart();
    if (A.master) { const v = on ? 0.75 * sfxK() : 0; if (Math.abs(A.master.gain.value - v) > 1e-4) A.master.gain.value = v; }
  }
  const now = () => A.ctx.currentTime;
  function out(node, pan) { if (pan != null && A.ctx.createStereoPanner) { const p = A.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node.connect(p).connect(A.master); } else node.connect(A.master); }
  function env(g, t, vol, att, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec); }
  function tone(o) {
    if (!A.ctx || !soundOn()) return;
    const t = now() + (o.delay || 0), osc = A.ctx.createOscillator(), g = A.ctx.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.dur || 0.2));
    if (o.f3) osc.frequency.exponentialRampToValueAtTime(o.f3, t + (o.dur || 0.2) * 1.6);
    let n = osc;
    if (o.vib) { const l = A.ctx.createOscillator(), lg = A.ctx.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f * 0.03; l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + (o.dur || 0.2) * 2); }
    if (o.lp) { const f = A.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
    n.connect(g); env(g, t, o.vol || 0.1, o.att || 0.01, o.dur || 0.2);
    out(g, o.pan);
    osc.start(t); osc.stop(t + (o.att || 0.01) + (o.dur || 0.2) + 0.05);
  }
  function hiss(o) {
    if (!A.ctx || !soundOn()) return;
    const t = now() + (o.delay || 0), s = A.ctx.createBufferSource(), g = A.ctx.createGain();
    s.buffer = A.noise; s.loop = true;
    let n = s;
    for (const [type, f] of [['bandpass', o.bp], ['lowpass', o.lp], ['highpass', o.hp]]) if (f) { const fl = A.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (type === 'bandpass') fl.Q.value = o.q || 1; n.connect(fl); n = fl; }
    n.connect(g); env(g, t, o.vol || 0.1, o.att || 0.01, o.dur || 0.2);
    out(g, o.pan);
    s.start(t, Math.random()); s.stop(t + (o.att || 0.01) + (o.dur || 0.2) + 0.05);
  }
  const SFX = {
    heart: (v) => { tone({ f: 62, f2: 38, dur: 0.14, vol: 0.22 * v }); tone({ f: 58, f2: 36, dur: 0.12, vol: 0.16 * v, delay: 0.17 }); },
    breath: (v, out) => hiss({ bp: out ? 900 : 650, q: 0.8, dur: 0.55, att: 0.25, vol: 0.05 * v }),
    step: (pan, v) => hiss({ lp: 220, dur: 0.09, vol: 0.18 * v, pan }),
    myStep: (v) => hiss({ lp: 900, hp: 200, dur: 0.05, vol: 0.03 * v }),
    crunch: () => { for (let i = 0; i < 4; i++) hiss({ bp: 1800 + i * 300, q: 3, dur: 0.05, vol: 0.12, delay: i * 0.06 }); },
    meow: (pan, far) => tone({ type: 'triangle', f: 480, f2: 820, f3: 520, dur: 0.42, att: 0.06, vol: far ? 0.09 : 0.16, vib: 7, lp: far ? 900 : 2400, pan }),
    scratch: (pan) => { for (let i = 0; i < 7; i++) hiss({ hp: 2600, dur: 0.06, att: 0.005, vol: 0.06 + Math.random() * 0.05, delay: i * 0.09 + Math.random() * 0.04, pan }); },
    vacuum: (pan) => { tone({ type: 'sawtooth', f: 58, dur: 3.2, att: 0.8, vol: 0.12, lp: 420, pan }); hiss({ bp: 500, q: 0.6, dur: 3.2, att: 0.8, vol: 0.05, pan }); },
    tv: (pan) => hiss({ bp: 3200, q: 0.7, dur: 3.5, att: 0.02, vol: 0.2, pan }),
    knock: (pan) => { for (let i = 0; i < 3; i++) tone({ f: 120, f2: 60, dur: 0.1, vol: 0.25, delay: i * 0.32, pan }); },
    scream: (quiet) => {
      if (quiet) { tone({ f: 300, f2: 120, dur: 1.2, vol: 0.12, type: 'triangle' }); return; }
      for (const f of [880, 940, 1260]) tone({ type: 'sawtooth', f, f2: 160, dur: 0.9, att: 0.01, vol: 0.32 });
      hiss({ hp: 900, dur: 0.9, att: 0.005, vol: 0.5 });
    },
    pick: () => tone({ f: 990, f2: 1320, dur: 0.08, vol: 0.05, type: 'square' }),
    dawn: () => { for (const [f, d] of [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.45]]) tone({ f, dur: 0.5, vol: 0.08, type: 'triangle', delay: d }); },
  };

  // ---------- состояние ----------
  // state: load → ready → play ⇄ pause → over (поймал — caught, пока идёт скример)
  // diff — сложность, выбранная перед ночью (запоминается для игры в CasualDiff); runDiff — сложность идущей ночи
  const g = { state: 'load', n: null, t: 0, food: new Set(), got: 0, eyes: 1, eyesOn: false, run: 1, running: false, hidden: null, breath: 1, holding: false, heartT: 0, breathT: 0,
    stepT: 0, nextEvent: 0, tvT: 0, tvOn: false, flash: 0, shake: 0, scare: 0, why: '', runP: null, overT: 0, guard: 0, tip: '', caughtT: 0, seenHide: false, found: 0,
    diff: CD ? CD.get('night') : 1, runDiff: 1, nightN: 0 };
  if (!NM.DIFF[g.diff]) g.diff = 1;
  const dif = () => NM.DIFF[g.runDiff] || NM.DIFF[1];
  const rated = () => !!(CD ? CD.LIST[g.runDiff] || CD.LIST[1] : { rated: true }).rated; // «Казуальный» — не в рекорды
  const pl = { x: 0, y: 0, a: 0 };
  const mon = { x: 0, y: 0, a: 0, path: [], st: 'patrol', t: 0, wait: 0, target: -1, seen: 0, lastX: 0, lastY: 0, stepT: 0, anim: 0, speed: NM.MON.patrol };
  const keys = {};
  let touch = null, best = 0, seenToken = null;
  const tileOf = (x, y) => Math.floor(y) * g.n.w + Math.floor(x);
  const solidAt = (x, y) => { const i = tileOf(x, y); return x < 0 || y < 0 || x >= g.n.w || y >= g.n.h || g.n.solid[i]; };
  const center = (i) => [i % g.n.w + 0.5, Math.floor(i / g.n.w) + 0.5];

  function newNight() {
    g.n = NM.nightOf(X.kyivDay());
    Object.assign(g, { t: 0, food: new Set(g.n.food), got: 0, eyes: 1, eyesOn: false, run: 1, running: false, hidden: null, breath: 1, holding: false, heartT: 0, breathT: 0, stepT: 0,
      nextEvent: 14 + Math.random() * 10, tvT: 0, tvOn: false, flash: 0, shake: 0, scare: 0, why: '', overT: 0, caughtT: 0, found: 0, near: null, seenHide: false, tip: '', runDiff: g.diff });
    const [bx, by] = center(g.n.bed);
    // лицом к открытой стороне
    let a = 0;
    for (const [dx, dy, aa] of [[1, 0, 0], [0, 1, Math.PI / 2], [-1, 0, Math.PI], [0, -1, -Math.PI / 2]]) if (!solidAt(bx + dx, by + dy)) { a = aa; break; }
    Object.assign(pl, { x: bx, y: by, a });
    const [mx, my] = center(g.n.monster);
    Object.assign(mon, { x: mx, y: my, a: 0, path: [], st: 'patrol', t: 0, wait: 6, target: -1, seen: 0, lastX: mx, lastY: my, stepT: 0, anim: 0, speed: NM.MON.patrol * dif().spd });
  }

  // ---------- путь ----------
  function pathTo(from, to) {
    const n = g.n, prev = new Int32Array(n.w * n.h).fill(-1), q = [from];
    prev[from] = from;
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      if (i === to) break;
      for (const o of [1, -1, n.w, -n.w]) { const j = i + o; if (j < 0 || j >= n.w * n.h || n.solid[j] || prev[j] >= 0) continue; prev[j] = i; q.push(j); }
    }
    if (prev[to] < 0) return [];
    const out = [];
    for (let i = to; i !== from; i = prev[i]) out.push(i);
    return out.reverse();
  }
  // видно ли по прямой (стены закрывают, мебель — нет)
  function sees(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), steps = Math.ceil(d * 4);
    for (let k = 1; k < steps; k++) { const x = ax + dx * k / steps, y = ay + dy * k / steps; if (g.n.wall[tileOf(x, y)]) return false; }
    return true;
  }
  // шум на r клеток: Не-Васян слышит его на r × hear (сложность) и идёт посмотреть
  function noise(x, y, r) {
    if (mon.st === 'chase') return;
    const D = dif();
    if (Math.hypot(mon.x - x, mon.y - y) <= r * D.hear) { mon.st = 'hunt'; mon.path = pathTo(tileOf(mon.x, mon.y), tileOf(x, y)); mon.speed = NM.MON.hunt * D.spd; }
  }

  // ---------- шаг ----------
  function step(dt) {
    g.t += dt;
    const D = dif();
    // ходьба и поворот
    let fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    let turn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (touch) { fwd = clamp(-(touch.cy - touch.y0) / 40, -1, 1); turn = clamp((touch.cx - touch.x0) / 40, -1, 1); if (Math.abs(fwd) < 0.15) fwd = 0; if (Math.abs(turn) < 0.15) turn = 0; }
    g.running = (keys.ShiftLeft || keys.ShiftRight || touchRun) && fwd > 0 && g.run > 0.05 && !g.hidden;
    if (!g.hidden) {
      pl.a += turn * 2.4 * dt;
      const sp = (g.running ? NM.RUN : NM.WALK) * fwd * dt;
      const nx = pl.x + Math.cos(pl.a) * sp, ny = pl.y + Math.sin(pl.a) * sp, r = 0.22;
      let bumped = false;
      if (!solidAt(nx + Math.sign(nx - pl.x) * r, pl.y) && !solidAt(nx, pl.y + r) && !solidAt(nx, pl.y - r)) pl.x = nx; else bumped = sp !== 0;
      if (!solidAt(pl.x, ny + Math.sign(ny - pl.y) * r) && !solidAt(pl.x + r, ny) && !solidAt(pl.x - r, ny)) pl.y = ny; else bumped = bumped || sp !== 0;
      if (fwd) {
        g.stepT -= dt;
        if (g.stepT <= 0) { g.stepT = g.running ? 0.28 : 0.45; SFX.myStep(g.running ? 1 : 0.5); noise(pl.x, pl.y, g.running ? 6 : 1.4); }
      }
      if (bumped && g.running && Math.random() < dt * 3) { noise(pl.x, pl.y, 3.5); SFX.knock(0); }
    }
    // силы на бег: хватает на D.run[0] секунд, восстанавливаются за D.run[1]
    g.run = clamp(g.run + (g.running ? -dt / D.run[0] : dt / D.run[1]), 0, 1);
    // кошачьи глаза: светят D.eyes[0] секунд, заряжаются за D.eyes[1]
    if (g.eyesOn) { g.eyes -= dt / D.eyes[0]; if (g.eyes <= 0) { g.eyes = 0; g.eyesOn = false; touchSync(); } } else g.eyes = Math.min(1, g.eyes + dt / D.eyes[1]);
    // корм и лежанка
    for (const i of g.food) { const [fx, fy] = center(i); if (Math.hypot(fx - pl.x, fy - pl.y) < 0.42) { g.food.delete(i); g.got++; SFX.crunch(); noise(pl.x, pl.y, 2.5); hudFood(); if (g.got === 3) tvOn(); if (!g.food.size) { if (mon.st === 'patrol') mon.speed = NM.MON.late * D.spd; say('Весь корм собран. Теперь — на лежанку'); } } }
    if (!g.food.size && tileOf(pl.x, pl.y) === g.n.bed && !g.hidden) { win(); return; }
    // прятки: рядом диван или коробка
    const hideNear = g.hidden ? null : g.n.hides.find((h) => { const [hx, hy] = center(h.i); return Math.hypot(hx - pl.x, hy - pl.y) < 1.05; });
    // подсказки — под то, чем играют: с клавиатуры — клавиши, пальцем — кнопки поверх поля (их видно, когда мыши нет)
    const kb = finePtr.matches, near2 = Math.hypot(mon.x - pl.x, mon.y - pl.y) < 2.6;
    g.tip = g.hidden ? (near2 ? (kb ? 'Он рядом. Не дыши (пробел)' : 'Он рядом. Не дыши — держи кнопку') : (kb ? 'Ты спрятался. E — вылезти' : 'Ты спрятался. Ещё раз «Спрятаться» — вылезти'))
      : hideNear ? (hideNear.k === 'S' ? (kb ? 'E — спрятаться под диван' : '«Спрятаться» — под диван') : (kb ? 'E — спрятаться в коробку' : '«Спрятаться» — в коробку')) : '';
    g.near = hideNear;
    // дыхание
    if (g.hidden) {
      const close = Math.hypot(mon.x - pl.x, mon.y - pl.y) < 2.6;
      if (g.holding && g.breath > 0) g.breath = Math.max(0, g.breath - dt / 7);
      else { g.breath = Math.min(1, g.breath + dt / 4); if (close) g.found += dt; }
      if (g.holding && g.breath <= 0) { g.holding = false; SFX.breath(1.6, true); if (close) g.found += 0.8; }
      if (!close) g.found = Math.max(0, g.found - dt);
      if ((close && g.found > 1.3) || (g.seenHide && Math.hypot(mon.x - pl.x, mon.y - pl.y) < 1.6)) { caught(); return; }
    } else g.breath = Math.min(1, g.breath + dt / 3);
    monster(dt);
    if (g.state !== 'play') return;
    events(dt);
    // сердце и дыхание
    const dm = Math.hypot(mon.x - pl.x, mon.y - pl.y), fear = clamp(1 - (dm - 1) / 7, 0, 1);
    g.heartT -= dt;
    if (g.heartT <= 0) { g.heartT = 1.1 - fear * 0.65; SFX.heart(0.35 + fear * 0.9); if (fear > 0.55 && !calm && !soft) g.shake = 0.12; }
    g.breathT -= dt;
    if (g.breathT <= 0 && !g.holding) { g.breathT = g.running ? 0.6 : 1.6 - fear * 0.6; SFX.breath(g.running ? 1.4 : 0.6 + fear, false); }
    g.flash = Math.max(0, g.flash - dt); g.shake = Math.max(0, g.shake - dt); g.scare = Math.max(0, g.scare - dt);
    hud();
  }
  // Не-Васян
  function monster(dt) {
    const n = g.n, mt = tileOf(mon.x, mon.y), d = Math.hypot(pl.x - mon.x, pl.y - mon.y), D = dif();
    mon.t += dt;
    // видит? впереди (на «Дефолтном» ±60°) до 5,5 шага, или совсем рядом; спрятанного не видит; первые 8 секунд ночи — ещё
    // не ищет (сколько видит, насколько рядом и сколько не ищет — от сложности)
    const ang = Math.atan2(pl.y - mon.y, pl.x - mon.x), off = Math.abs(((ang - mon.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const visible = g.t > D.grace && !g.hidden && (d < D.near || (d < D.see && off < D.cone)) && sees(mon.x, mon.y, pl.x, pl.y);
    if (visible) {
      if (mon.st !== 'chase') { g.scare = 1; SFX.scream(true); }
      mon.st = 'chase'; mon.seen = 0; mon.lastX = pl.x; mon.lastY = pl.y; mon.speed = NM.MON.chase * D.spd;
    } else if (mon.st === 'chase') { mon.seen += dt; if (mon.seen > 3.5) { mon.st = 'search'; mon.wait = 2.5; mon.speed = NM.MON.search * D.spd; mon.path = pathTo(mt, tileOf(mon.lastX, mon.lastY)); } }
    if (mon.st === 'chase') {
      if (mon.t > 0.35 || !mon.path.length) { mon.t = 0; mon.path = pathTo(mt, g.hidden ? tileOf(mon.lastX, mon.lastY) : tileOf(pl.x, pl.y)); }
      if (!g.hidden && d < 0.55) { caught(); return; }
    }
    if (!mon.path.length) {
      if (mon.wait > 0) { mon.wait -= dt; mon.a += Math.sin(mon.t * 1.3) * dt * 0.8; }
      else {
        // следующая точка обхода; иногда — стоит в проёме подольше
        const pts = n.points.filter((i) => i !== mt);
        const target = !g.food.size && Math.random() < 0.5 ? n.bed : pts[Math.floor(Math.random() * pts.length)];
        mon.path = pathTo(mt, target);
        mon.st = 'patrol'; mon.speed = (g.food.size ? NM.MON.patrol : NM.MON.late) * D.spd;
        mon.wait = Math.random() < 0.35 ? 3 + Math.random() * 4 : 0.6 + Math.random() * 1.4;
      }
    } else {
      const [tx, ty] = center(mon.path[0]), dx = tx - mon.x, dy = ty - mon.y, l = Math.hypot(dx, dy), v = mon.speed * dt;
      if (l <= v) { mon.x = tx; mon.y = ty; mon.path.shift(); } else { mon.x += dx / l * v; mon.y += dy / l * v; }
      const want = Math.atan2(dy, dx);
      mon.a += clamp(((want - mon.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -6 * dt, 6 * dt);
      mon.anim += dt * mon.speed;
      mon.stepT -= dt;
      if (mon.stepT <= 0) { mon.stepT = 0.9 / mon.speed; const dd = Math.hypot(pl.x - mon.x, pl.y - mon.y); if (dd < 9) SFX.step(panOf(mon.x, mon.y), clamp(1.2 - dd / 8, 0.08, 1) * (sees(mon.x, mon.y, pl.x, pl.y) ? 1 : 0.55)); }
    }
  }
  const panOf = (x, y) => { const a = Math.atan2(y - pl.y, x - pl.x) - pl.a; return Math.sin(a); };
  // страшное само по себе: мяуканье из другой комнаты, скрежет за стеной, пылесос в темноте, стук, телевизор
  function events(dt) {
    if (g.tvOn) { g.tvT -= dt; if (g.tvT <= 0) g.tvOn = false; }
    g.nextEvent -= dt;
    if (g.nextEvent > 0) return;
    g.nextEvent = 18 + Math.random() * 22;
    const k = ['meow', 'scratch', 'vacuum', 'knock', 'meow', 'tv'][Math.floor(Math.random() * 6)];
    const a = Math.random() * Math.PI * 2, pan = Math.sin(a - pl.a);
    if (k === 'tv') tvOn();
    else if (k === 'meow') { SFX.meow(pan, true); say('Мяу… где-то в другой комнате'); }
    else if (k === 'scratch') SFX.scratch(pan);
    else if (k === 'vacuum') SFX.vacuum(pan);
    else SFX.knock(pan);
  }
  function tvOn() {
    if (g.n.tv == null) return;
    g.tvOn = true; g.tvT = 3.5;
    const [tx, ty] = center(g.n.tv);
    SFX.tv(panOf(tx, ty));
    if (!calm && !soft) g.flash = 0.25;
    noise(tx, ty, 99); // и Не-Васян идёт посмотреть
  }
  // надпись на 3,5 с; потом — снова подсказка про укрытие (g.tip), если она есть. say.t — 0, когда надпись уже ушла:
  // по нему hud() знает, что пустую подсказку можно показать (раньше say.t не обнулялся, и «E — спрятаться…» висела, когда отошёл)
  function say(t) {
    clearTimeout(say.t); say.t = 0;
    if (!t) { lastTip = null; return; }
    tipEl.textContent = t;
    say.t = setTimeout(() => { say.t = 0; lastTip = null; if (g.state !== 'play') tipEl.textContent = ''; }, 3500);
  }

  // ---------- рисунок ----------
  function render() {
    const n = g.n;
    if (!n) { px.fill(pack(0, 0, 0)); oc.putImageData(img, 0, 0); return; }
    const dx = Math.cos(pl.a), dy = Math.sin(pl.a), plx = -dy * PLANE, ply = dx * PLANE;
    const eyes = g.eyesOn, hor = H * 0.5 + (g.shake > 0 && !calm ? (Math.random() - 0.5) * 3 : 0) + (g.hidden ? 8 : 0);
    let tvx = 0, tvy = 0;
    if (g.tvOn && n.tv != null) [tvx, tvy] = center(n.tv);
    const tvFlick = g.tvOn ? 0.55 + (calm || soft ? 0.2 : Math.random() * 0.45) : 0; // «без вспышек» — телевизор светит ровно, не мерцает
    const lit = (d, wx, wy) => {
      let b = eyes ? 1.05 / (1 + d * d * 0.07) : 0.85 / (1 + d * d * 1.25);
      if (tvFlick) { const dt = Math.hypot(wx - tvx, wy - tvy); b += tvFlick / (1 + dt * dt * 0.6); }
      return Math.min(1.25, b + g.flash * 2);
    };
    const shade = (c, b, wx, wy) => {
      if (eyes) { const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * b; return pack(l * 0.35, l * 1.05, l * 0.45); }
      return pack(c[0] * b, c[1] * b + 2, c[2] * b + 6);
    };
    for (let x = 0; x < W; x++) {
      const cam = 2 * x / W - 1, rx = dx + plx * cam, ry = dy + ply * cam;
      let mx = Math.floor(pl.x), my = Math.floor(pl.y);
      const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry), sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1;
      let sdx = (rx < 0 ? pl.x - mx : mx + 1 - pl.x) * ddx, sdy = (ry < 0 ? pl.y - my : my + 1 - pl.y) * ddy, side = 0, wt = '#';
      for (let k = 0; k < 64; k++) {
        if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; }
        const w = n.wall[my * n.w + mx];
        if (w || mx < 0 || my < 0 || mx >= n.w || my >= n.h) { wt = w || '#'; break; }
      }
      const pd = Math.max(0.05, side ? sdy - ddy : sdx - ddx);
      zbuf[x] = pd;
      const lh = KP / pd, top = hor - lh * (1 - EYE), bot = hor + lh * EYE;
      let wx = side ? pl.x + pd * rx : pl.y + pd * ry;
      wx -= Math.floor(wx);
      const tx = Math.floor(wx * TEX) & 15, tex = T[wt];
      const hitX = pl.x + rx * pd, hitY = pl.y + ry * pd;
      const b = lit(pd, hitX, hitY) * (side ? 0.8 : 1), y0 = Math.max(0, Math.floor(top)), y1 = Math.min(H, Math.ceil(bot));
      for (let y = y0; y < y1; y++) {
        const ty = Math.floor((y - top) / (bot - top) * TEX) & 15, c = tex[ty * TEX + tx];
        px[y * W + x] = wt === 'w' ? shade(c, Math.max(0.55, b), hitX, hitY) : shade(c, b, hitX, hitY);
      }
      // пол и потолок
      for (let y = y1; y < H; y++) {
        const rd = EYE * KP / (y - hor + 0.5), fx = pl.x + rx * rd, fy = pl.y + ry * rd;
        const c = FLOOR[((Math.floor(fy * TEX) & 15) * TEX) + (Math.floor(fx * TEX) & 15)];
        px[y * W + x] = shade(c, lit(rd, fx, fy) * 0.85, fx, fy);
      }
      for (let y = 0; y < y0; y++) {
        const rd = (1 - EYE) * KP / (hor - y + 0.5);
        const b2 = lit(rd, pl.x + rx * rd, pl.y + ry * rd) * 0.5;
        px[y * W + x] = eyes ? pack(8 * b2, 40 * b2, 14 * b2) : pack(30 * b2, 30 * b2, 42 * b2);
      }
    }
    // спрайты: дальние — первыми
    const list = [];
    for (const i of g.food) { const [x, y] = center(i); list.push({ x, y, s: SPR.food, hgt: 0.1, w: 0.18 }); }
    for (const h of n.hides) { const [x, y] = center(h.i); list.push({ x, y, s: h.k === 'S' ? SPR.sofa : SPR.box, hgt: h.k === 'S' ? 0.42 : 0.4, w: h.k === 'S' ? 0.95 : 0.6 }); }
    if (n.tv != null) { const [x, y] = center(n.tv); list.push({ x, y, s: g.tvOn ? SPR.tvOn : SPR.tv, hgt: 0.55, w: 0.6, glow: g.tvOn }); }
    { const [x, y] = center(n.bed); list.push({ x, y, s: SPR.bed, hgt: 0.2, w: 0.8, bed: true }); }
    list.push({ x: mon.x, y: mon.y, s: Math.floor(mon.anim * 3) % 2 ? SPR.nvB : SPR.nv, hgt: 1.55, w: 0.62, mon: true });
    for (const o of list) o.d = (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2;
    list.sort((a, c) => c.d - a.d);
    const inv = 1 / (plx * dy - dx * ply);
    for (const o of list) {
      const sx = o.x - pl.x, sy = o.y - pl.y;
      const tX = inv * (dy * sx - dx * sy), tY = inv * (-ply * sx + plx * sy);
      if (tY <= 0.1) continue;
      const scrX = (W / 2) * (1 + tX / tY), hgtPx = o.hgt * KP / tY, wPx = o.w * KP / tY;
      const bot = hor + EYE * KP / tY, top = bot - hgtPx, left = scrX - wPx / 2;
      const b = lit(tY, o.x, o.y), dark = o.mon ? b * 0.25 : b;
      const x0 = Math.max(0, Math.floor(left)), x1 = Math.min(W, Math.ceil(left + wPx));
      for (let x = x0; x < x1; x++) {
        if (tY >= zbuf[x]) continue;
        const u = Math.floor((x - left) / wPx * o.s.w);
        if (u < 0 || u >= o.s.w) continue;
        const ya = Math.max(0, Math.floor(top)), yb = Math.min(H, Math.ceil(bot));
        for (let y = ya; y < yb; y++) {
          const v = Math.floor((y - top) / (bot - top) * o.s.h);
          if (v < 0 || v >= o.s.h) continue;
          const k = v * o.s.w + u, c = o.s.p[k];
          if (!c) continue;
          px[y * W + x] = o.s.e[k] ? (o.mon ? pack(244, 244, 250) : pack(c[0], c[1], c[2])) : o.bed && !g.food.size ? pack(c[0] * Math.max(b, 0.6), c[1] * Math.max(b, 0.6), c[2] * Math.max(b, 0.6)) : shade(c, dark, o.x, o.y);
        }
      }
    }
    // зерно и виньетка
    if (!calm) for (let k = 0; k < 220; k++) { const i = (Math.random() * W * H) | 0; px[i] = (px[i] & 0xff000000) | ((px[i] & 0xfefefe) >> 1); }
    oc.putImageData(img, 0, 0);
    // виньетка — тёмные края
    const vg = oc.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.75)');
    oc.fillStyle = vg; oc.fillRect(0, 0, W, H);
    if (g.hidden) { oc.fillStyle = 'rgba(0,0,0,.85)'; oc.fillRect(0, 0, W, 34); oc.fillRect(0, H - 22, W, 22); }
    if (g.scare > 0 && !calm && !soft) { oc.fillStyle = `rgba(120,0,0,${(g.scare * 0.25).toFixed(2)})`; oc.fillRect(0, 0, W, H); }
  }
  // скример: лицо Не-Васяна во весь экран
  function drawCaught() {
    const k = clamp(g.caughtT / 0.25, 0, 1);
    oc.fillStyle = '#000'; oc.fillRect(0, 0, W, H);
    if (soft || calm) { oc.fillStyle = 'rgba(244,244,248,.9)'; oc.fillRect(62, 44, 6, 4); oc.fillRect(92, 44, 6, 4); return; }
    const s = 0.6 + k * 0.9, cx = W / 2 + (Math.random() - 0.5) * 6, cy = H / 2 + (Math.random() - 0.5) * 6;
    const r = (x, y, w, h, c) => { oc.fillStyle = c; oc.fillRect(Math.round(cx + x * s), Math.round(cy + y * s), Math.ceil(w * s), Math.ceil(h * s)); };
    r(-60, -50, 120, 110, '#060608'); r(-60, -72, 22, 26, '#060608'); r(38, -72, 22, 26, '#060608');
    r(-40, -22, 26, 22, '#F4F4F8'); r(14, -22, 26, 22, '#F4F4F8'); r(-30, -16, 6, 12, '#000'); r(24, -16, 6, 12, '#000');
    r(-24, 16, 48, 18, '#3A0F18'); for (let i = 0; i < 6; i++) r(-22 + i * 8, 16, 4, 6, '#E8E8EE'); for (let i = 0; i < 5; i++) r(-18 + i * 8, 28, 4, 6, '#E8E8EE');
  }

  // ---------- цикл ----------
  const loop = X.looper((dt) => {
    if (g.state === 'play') { let rest = Math.min(dt, 0.1); while (rest > 1e-6 && g.state === 'play') { const s = Math.min(rest, 1 / 60); step(s); rest -= s; } render(); }
    else if (g.state === 'caught') { g.caughtT += dt; drawCaught(); if (g.caughtT > (soft || calm ? 1.2 : 1.1)) showOver(); }
    else if (g.n) render();
    paint();
    audioSync();
  });
  function paint() { ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(off, 0, 0, cv.width, cv.height); }
  const fit = X.fitter(box, frame, cv, W, H, 0.72, () => paint());

  // ---------- над полем ----------
  const foodEl = $('nvFood'), timeEl = $('nvTime'), eyesEl = $('nvEyes'), runEl = $('nvRun'), pauseBtn = $('nvPause'), touchEl = $('nvTouch');
  const PAUSE_ICON = pauseBtn.innerHTML, PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  const hudFood = () => { foodEl.textContent = g.got + '/' + NM.FOOD; };
  let hudT = 0, lastTip = '', lastBar = 'Бег';
  function hud() {
    hudT -= 1 / 60;
    if (hudT > 0) return;
    hudT = 0.1;
    timeEl.textContent = X.mmss(g.t);
    eyesEl.style.width = Math.round(g.eyes * 100) + '%';
    $('nvEyesBar').classList.toggle('low', g.eyes < 0.25);
    runEl.style.width = Math.round((g.hidden ? g.breath : g.run) * 100) + '%';
    $('nvRunBar').classList.toggle('low', (g.hidden ? g.breath : g.run) < 0.25);
    const bar = g.hidden ? 'Дыхание' : 'Бег';
    if (bar !== lastBar) { lastBar = bar; $('nvRunBar').firstElementChild.textContent = bar; } // не каждые 0,1 с: иначе перевод переписывал подпись заново
    if (g.tip !== lastTip && (g.tip || !say.t)) { lastTip = g.tip; tipEl.textContent = g.tip; }
  }
  let touchRun = false;
  function touchSync() { touchEl.querySelectorAll('[data-t]').forEach((b) => { if (b.dataset.t === 'eyes') b.setAttribute('aria-pressed', String(g.eyesOn)); if (b.dataset.t === 'run') b.setAttribute('aria-pressed', String(touchRun)); }); }

  // ---------- поверх поля ----------
  const GUEST = '<span>Войди, чтобы сохранять время и получать опыт</span> · <a href="/opinion/#login">Войти</a>';
  // фокус и клавиши игры — только пока они не в другом окне или меню: друзья, «Что нового» и ☰ открываются поверх и ставят
  // фокус себе. Иначе «Продолжить» забирала его через 60 мс, и пробел в окне друзей продолжал ночь под ним
  const stage = frame.closest('.cg-stage') || frame;
  const here = (el) => !el || el === document.body || el === document.documentElement || stage.contains(el);
  function overlay(html, focus) {
    over.innerHTML = `<div class="cg-card">${html}</div>`;
    over.hidden = false;
    if (focus) setTimeout(() => { const btn = over.querySelector('.btn.primary'); if (btn && g.state !== 'play' && !over.hidden && here(document.activeElement)) btn.focus({ preventScroll: true }); }, focus);
  }
  // сложность: кнопки — CasualDiff (games/diff.js), в каждой — что она меняет; у «Казуального» — что это тренировка.
  // Меню перед ночью — рядом с полем (на телефоне и во весь экран — вместо него). Выбор меняет его на месте (не
  // перерисовывает: фокус остаётся на нажатой кнопке)
  const setup = $('nvSetup');
  const dname = (i) => (CD ? CD.name(i) : '');
  const diffHTML = () => (CD ? `<span class="label" aria-hidden="true">Сложность</span>${CD.html(g.diff, NM.DIFF.map((d) => d.desc), { noScore: true })}<div class="nv-dcas"${g.diff ? ' hidden' : ''}>${CD.note(0)}</div>` : '');
  function syncDiff() {
    setup.querySelectorAll('[data-diff]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.diff === g.diff)));
    const c = setup.querySelector('.nv-dcas');
    if (c) c.hidden = g.diff !== 0;
  }
  function showReady() {
    g.state = 'ready';
    newNight(); // на поле рядом — снова лежанка, а не место, где кончилась прошлая ночь
    hudFood();
    timeEl.textContent = X.mmss(0);
    over.hidden = true;
    setup.innerHTML = `<p class="cg-goal">Собери весь корм и вернись на лежанку. Кто-то ходит по квартире</p>
      <p class="nv-warn">Страшно: темнота, скримеры и резкие звуки. Сделай звук потише</p>
      ${diffHTML()}
      <label class="nv-soft"><input type="checkbox" id="nvSoft"${soft ? ' checked' : ''}> <span>Без скримеров и вспышек</span></label>
      <button type="button" class="btn primary cg-go" data-act="start">Начать ночь</button>${X.token() ? '' : `<p class="cg-o-note">${GUEST}</p>`}`;
    setup.hidden = false;
    $('view').classList.add('cg-ready');
    fit();
    const c = $('nvSoft');
    if (c) c.addEventListener('change', () => { soft = c.checked; try { localStorage.setItem(KEY, JSON.stringify({ soft })); } catch (e) {} });
  }
  // итог сохранения ночи: окно итога рисует его, когда откроется (ответ сервера может прийти и раньше, ещё во время скримера)
  let status = null;
  function setStatus(night, html, bad) {
    if (night !== g.nightN) return; // ответ про прошлую ночь в окно новой не пишем
    status = [html, !!bad];
    const el = g.state === 'over' && $('nvStatus');
    if (el) { el.innerHTML = html; el.classList.toggle('bad', !!bad); }
  }
  function showOver() {
    g.state = 'over';
    g.guard = performance.now() + 700;
    clearTimeout(say.t); say.t = 0; lastTip = null; tipEl.textContent = ''; // «Он рядом. Не дыши» под итогом ночи не остаётся
    loop.run(20);
    audioIdle();
    const won = g.why === 'win';
    overlay(`<p class="cg-o-title${won ? ' rec' : ''}">${won ? 'Утро!' : 'Не-Васян тебя нашёл'}</p>
      ${won ? `<p class="cg-o-score">${X.mmss(g.t)}</p>` : `<p class="cg-o-text"><span>Собрано корма:</span> <b>${g.got}/${NM.FOOD}</b></p>`}
      ${CD ? `<p class="cg-o-meta">${won && rated() && best ? `<span><span>${g.t * 1000 < best ? 'Прошлый рекорд' : 'Лучшее время'}</span> <b>${X.mmss(best / 1000)}</b></span>` : ''}<span><span>Сложность</span> <b>${esc(dname(g.runDiff))}</b></span>${rated() ? '' : '<span>тренировка, не в рекордах</span>'}</p>` : ''}
      <p class="cg-o-status${status && status[1] ? ' bad' : ''}" id="nvStatus" role="status">${status ? status[0] : X.token() ? '' : GUEST}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё ночь</button>${CD ? '<button type="button" class="btn ghost" data-act="ready">Сменить сложность</button>' : ''}</div>`, 600);
  }
  const onPick = (e) => {
    const d =e.target.closest('[data-diff]');
    if (d) { if (!d.disabled && g.state === 'ready') { g.diff = +d.dataset.diff; if (CD) CD.set('night', g.diff); syncDiff(); } return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    // «Ещё раз» появляется сразу и под пальцем: первые 0,7 с клик по ней не начинает новую ночь мимо итога (как пробел и Enter)
    if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); }
    else if (a.dataset.act === 'resume') resume();
    else if (a.dataset.act === 'ready' && g.state === 'over') showReady();
  };
  over.addEventListener('click', onPick);
  setup.addEventListener('click', onPick);

  // ---------- игра ----------
  function pauseIcon(paused) { pauseBtn.innerHTML = paused ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', paused ? 'Продолжить' : 'Пауза'); pauseBtn.title = paused ? 'Продолжить' : 'Пауза'; }
  function start() {
    if (g.state === 'load') return;
    audioStart();
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume().catch(() => {}); // после прошлой ночи звук усыплён (audioIdle)
    newNight();
    g.state = 'play';
    g.nightN++; status = null;
    over.hidden = setup.hidden = true;
    $('view').classList.remove('cg-ready');
    frame.classList.add('playing');
    pauseBtn.disabled = false;
    touchEl.hidden = false;
    touchRun = false; touchSync(); // «Бег» и «Глаза» с прошлой ночи не остаются нажатыми
    pauseIcon(false);
    hudFood();
    g.runTok = X.token();
    g.runP = g.runTok ? X.api('POST', '/games/night/start', { diff: g.runDiff }).catch((e) => ({ error: e.message })) : null;
    lastBar = ''; hudT = 0;
    fit();
    const r = frame.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) frame.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    say('Тихо. Темно. Где-то лежит корм');
    bgm(true);
    loop.run(60);
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    for (const k in keys) keys[k] = false;
    touch = null; g.holding = false;
    frame.classList.remove('playing');
    touchEl.hidden = true; // кнопки для пальца лежат поверх окна паузы и закрывали бы «Продолжить»
    if (A.ctx) A.ctx.suspend().catch(() => {});
    bgm(false);
    pauseIcon(true);
    loop.run(20); // под окном паузы картинка стоит — 60 раз в секунду её перерисовывать незачем
    overlay(`<p class="cg-o-title">Пауза</p><div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button></div>`, 60);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    over.hidden = true;
    frame.classList.add('playing');
    touchEl.hidden = false;
    if (A.ctx) A.ctx.resume().catch(() => {});
    bgm(true);
    pauseIcon(false);
    loop.run(60);
  }
  function caught() {
    g.state = 'caught'; g.caughtT = 0; g.why = 'caught';
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    touchEl.hidden = true;
    bgm(false);
    SFX.scream(soft || calm);
    finish(false);
  }
  function win() {
    g.why = 'win';
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    touchEl.hidden = true;
    bgm(false);
    SFX.dawn();
    finish(true);
    showOver();
    loop.run(20);
  }
  async function finish(won) {
    const ms = Math.round(g.t * 1000), food = g.got, runP = g.runP, tok = g.runTok, night = g.nightN;
    g.runP = null;
    if (!runP) { if (X.token()) setStatus(night, '<span>Эта ночь началась без входа — время не сохранилось</span>', true); return; }
    // ночь начинал другой вход (вышел или сменил аккаунт посреди ночи): чужим токеном итог не шлём
    const moved = () => { if (X.token() === tok) return false; setStatus(night, '<span>Вход сменился посреди ночи — она не сохранилась</span>', true); return true; };
    if (moved()) return;
    const run = await runP;
    if (moved()) return;
    if (!run || !run.run) { setStatus(night, `<span>${esc((run && run.error) || 'Нет связи с сервером. Время не сохранилось')}</span>`, true); return; }
    try {
      const d = await X.api('POST', '/games/night/finish', { run: run.run, won, ms, food });
      if (X.token() === tok) applyTop(d);
      setStatus(night, `<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
    } catch (e) { setStatus(night, `<span>${esc(e.message)}</span>`, true); }
  }

  // ---------- справа ----------
  function applyTop(d) {
    if (!d || !d.all || !d.today) return;
    best = d.all.best || 0;
    $('nvToday').textContent = d.today.best ? X.mmss(d.today.best / 1000) : '—';
    $('nvAll').textContent = d.all.best ? X.mmss(d.all.best / 1000) : '—';
    $('nvTodayN').textContent = d.today.games ? 'Ночей сегодня: ' + d.today.games : '';
    $('nvWins').textContent = d.all.wins ? 'Пережито ночей: ' + d.all.wins : '';
    const list = d.board || [];
    // у лучшего времени — сложность, на которой его поставили
    const sub = (x) => [CD ? `<span>${esc(dname(x.diff))}</span>` : '', x.handle ? `<span translate="no">@${esc(x.handle)}</span>` : ''].filter(Boolean).join(' · ');
    $('nvBoard').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}${sub(x) ? `<small>${sub(x)}</small>` : ''}</span><b class="pts">${X.mmss(x.ms / 1000)}</b></li>`).join('');
    $('nvBoard').hidden = !list.length;
    $('nvNoFriends').hidden = !!d.friends;
    $('nvNoGames').hidden = !d.friends || list.some((x) => !x.me);
    $('nvFriends').hidden = false;
  }
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    if (seenToken !== null) { // рекорды прошлого аккаунта не остаются, пока идёт ответ про новый
      best = 0; status = null;
      $('nvToday').textContent = '—'; $('nvAll').textContent = '—';
      $('nvTodayN').textContent = ''; $('nvWins').textContent = '';
      $('nvBoard').innerHTML = ''; $('nvFriends').hidden = true;
    }
    seenToken = t;
    $('nvGuest').hidden = !!t;
    $('nvRecs').hidden = !t;
    if (!t) $('nvFriends').hidden = true;
    else X.api('GET', '/games/night/top').then((d) => { if (X.token() === t) applyTop(d); }).catch(() => {});
    if (g.state === 'ready') showReady();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // ---------- управление ----------
  function toggleHide() {
    if (g.state !== 'play') return;
    if (g.hidden) {
      // вылезти — на ту клетку рядом, откуда залез
      Object.assign(pl, g.hidden.from); g.hidden = null; g.seenHide = false; g.holding = false; say('');
      return;
    }
    const h = g.near;
    if (!h) return;
    g.seenHide = mon.st === 'chase' && sees(mon.x, mon.y, pl.x, pl.y);
    const [hx, hy] = center(h.i);
    g.hidden = { i: h.i, from: { x: pl.x, y: pl.y, a: pl.a } };
    pl.a = Math.atan2(pl.y - hy, pl.x - hx);
    pl.x = hx; pl.y = hy;
    g.found = 0; g.breath = Math.max(g.breath, 0.4);
  }
  // ползунок громкости — не ввод текста: посреди игры стрелки и пробел на нём — игре (игра их и гасит)
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select'));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') {
      if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(c)) { keys[c] = true; e.preventDefault(); }
      // переключатели — по нажатию, не по автоповтору: зажатая F мигала бы глазами, а зажатая E то прятала, то
      // вытаскивала из укрытия, и где окажешься, когда отпустишь, — случай
      else if (c === 'KeyF') { if (!e.repeat && g.eyes > 0.05) { g.eyesOn = !g.eyesOn; touchSync(); } e.preventDefault(); }
      else if (c === 'KeyE') { if (!e.repeat) toggleHide(); e.preventDefault(); }
      else if (c === 'Space') { if (!e.repeat) g.holding = !!g.hidden && g.breath > 0; e.preventDefault(); }
      else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      return;
    }
    if (!here(e.target)) return; // клавиши в окне друзей, «Что нового» или меню — им, а не игре под ними
    // зажатый пробел («не дыши», когда поймали) или Enter: пока идёт скример, страница не листается, а «Ещё ночь», как
    // только на ней окажется фокус, не нажимается сама — и новая ночь не начинается мимо итога
    if (e.repeat || g.state === 'caught') { if (c === 'Space' || c === 'Enter') e.preventDefault(); return; }
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary, label'));
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); }
  });
  addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Space') { g.holding = false; if (g.state !== 'play' && performance.now() < g.guard) e.preventDefault(); }
  });
  // палец: левая половина — «джойстик» (вверх — идти, вбок — поворот)
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play' || e.pointerType === 'mouse') return;
    const r = cv.getBoundingClientRect();
    if (e.clientX - r.left > r.width * 0.6) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY };
  });
  cv.addEventListener('pointermove', (e) => { if (touch && e.pointerId === touch.id) { touch.cx = e.clientX; touch.cy = e.clientY; } });
  const tEnd = (e) => { if (touch && e.pointerId === touch.id) touch = null; };
  cv.addEventListener('pointerup', tEnd);
  cv.addEventListener('pointercancel', tEnd);
  // мышью — поворот, пока зажата кнопка
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { if (g.state === 'play' && e.pointerType === 'mouse' && e.button === 0) { drag = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (x) {} } });
  cv.addEventListener('pointermove', (e) => {
    if (drag == null || e.pointerType !== 'mouse') return;
    if (!(e.buttons & 1)) { drag = null; return; } // кнопку отпустили там, где pointerup до холста не дошёл
    if (g.state === 'play' && !g.hidden) pl.a += (e.clientX - drag) * 0.008;
    drag = e.clientX;
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('pointercancel', () => { drag = null; });
  touchEl.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b || g.state !== 'play') return;
    e.preventDefault();
    const t = b.dataset.t;
    if (t === 'eyes' && g.eyes > 0.05) g.eyesOn = !g.eyesOn;
    else if (t === 'run') touchRun = !touchRun;
    else if (t === 'hide') toggleHide();
    else if (t === 'breath') { g.holding = !!g.hidden && g.breath > 0; holdId = e.pointerId; }
    touchSync();
  });
  // «Не дышать» отпускается, где бы палец ни подняли: раньше — только над самой кнопкой, и съехавший палец держал до конца дыхания
  let holdId = null;
  const holdEnd = (e) => { if (holdId !== null && e.pointerId === holdId) { holdId = null; g.holding = false; } };
  addEventListener('pointerup', holdEnd);
  addEventListener('pointercancel', holdEnd);
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; pause(); });
  // нажали мышью мимо поля (шапка, меню, друзья) или фокус ушёл из игры (Tab к шапке; окно, открытое с клавиатуры, поставило
  // фокус себе) — тоже пауза: иначе ночь шла под окном, и WASD в нём водили Васяна
  // «Во весь экран» (/games/full.js): кнопка — перед паузой; выход из полноэкранного режима — пауза, как уход со страницы
  if (window.CasualFull) window.CasualFull.mount({ stage, before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  // «Во весь экран» и «Звук» с ползунками громкости (.snd из /games/sound.js): нажатие и фокус на них посреди игры паузы не ставят
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  document.addEventListener('pointerdown', (e) => { if (g.state === 'play' && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !here(e.target) && !keepPlay(e.target)) pause(); });

  // ---------- запуск ----------
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
    if (!ready()) { overlay('<p class="cg-o-text">Не загрузилось. Обнови страницу</p>'); return; }
    makeSprites();
    newNight();
    render();
    fit();
    auth();
    showReady();
    loop.run(20);
  });
  addEventListener('pagehide', audioStop);
})();
