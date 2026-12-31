/* Казуал Хаб: «Тыгыдык» — прыгун на холсте (/games/tygydyk/; прыжок, полки и что где лежит — rules.js, сервер —
   functions/_lib/game-tygydyk.js, пиксельный набор — /games/pix.js). Васян сам отскакивает от полок, игрок ведёт его
   влево и вправо (край экрана — проход на другую сторону). Полки — как карточки сайта: обычные, плашки ездят,
   «уведомления» исчезают, как только на них встанешь, мокрые несут в сторону, кнопки подбрасывают выше. Корм копит
   шкалу; полная — «Тыгыдык!» (пробел, кнопка под полем или клик по полю): Васян пару секунд носится вверх, и ему ничего
   не страшно. Рыбка — прыжок втрое выше, коробка — защита от одного удара. Огурец пугает, пылесос засасывает — забег
   кончается; капли из тучки делают мокрым (бег медленнее). Упал за низ экрана — тоже конец. Чем выше, тем шире
   промежутки и больше ездящих полок, а небо темнеет: тыгыдык — ночное дело.
   Счёт — высота в метрах (10 пикселей мира — метр). «Забег дня» — башня дня по Киеву, одна на всех (полки строит
   CasualPix.rng с зерном дня, по порядку, от действий игрока не зависит), свободная игра — случайная. Линии каждые 100 м
   и линия своего рекорда. Управление: ← → или A D, мышью — вести над полем; пальцем — держать слева или справа.
   P или Esc — пауза; вкладку спрятали или окно потеряло фокус — тоже. Слов на холсте нет — только цифры.
   Вошёл в аккаунт — start в начале, score в конце (высота и время без пауз); гость прыгает без сохранения.
   Сложность (R.DIFF, кнопки — /games/diff.js) выбирается перед забегом и уходит в start: огурцы, пылесосы, ловушки,
   плашки, мокрые полки, ширина полок, коробки; прыжок, промежутки и корм — одни на всех. Башня дня — одна на сложность.
   «Казуальный» — тренировка: забег засчитан как сыгранный, но в рекорды, список друзей и «Неделю игр» не идёт. */
(() => {
  const U = window.CasualUtil || {}, R = window.CasualTygydykRules, X = window.CasualPix, CD = window.CasualDiff;
  const $ = (id) => document.getElementById(id);
  const cv = $('tyCanvas'), frame = $('tyFrame'), box = $('tyBox'), over = $('tyOver');
  if (!cv || !R || !X) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  // музыка — пока идёт забег: пауза, итог и уход со страницы её глушат (sound.js)
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const KEY = 'casualhub.tygydyk.v1';
  const pref = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } })();
  const W = R.W, H = R.H, J = R.JUMP, PX = R.CLIMB.px;
  const buf = document.createElement('canvas');
  buf.width = W; buf.height = H;
  const b = buf.getContext('2d');
  const clamp = (v, a, c) => Math.max(a, Math.min(c, v));

  // ---------- цвета ----------
  const NIGHT = [16, 18, 34];
  let C = null;
  function colors() {
    C = { bg: X.theme('--panel-2', 'rgb(244,245,248)'), ink: X.theme('--ink', 'rgb(20,22,28)'), accent: X.theme('--accent', 'rgb(53,80,232)'),
      good: X.theme('--good', 'rgb(46,173,96)'), bad: X.theme('--bad', 'rgb(228,85,63)'), mid: X.theme('--mid', 'rgb(234,169,44)') };
    X.clearText();
  }

  // ---------- рисунки ----------
  const PAL = { G: '#2E7D32', g: '#43A047', l: '#8BCF7A', k: '#1B1B1F', E: '#5E6573', e: '#9AA1AE', m: '#3EC9A7', n: '#A8693A', N: '#6E472C', c: '#D39A5E', b: '#4FA3F7', s: '#D4EDFC', w: '#EEF2F7', W: '#C9D3E3', y: '#F2C230', r: '#E8483B' };
  const ART = {
    cuke: ['..GGG..', '.GgglG.', '.GkgkG.', '.GgggG.', '.GglgG.', '.GgggG.', '..GGG..', '.G...G.'],
    drone: ['....kk....', '.eeeeeeee.', 'eEeemmeeEe', 'eEeeeeeeEe', 'eEekeekeEe', '.eeeeeeee.'],
    box: ['NnnnnnN', 'nNcccNn', 'nnnnnnn', 'nnnnnnn', 'NnnnnnN'],
    cloud: ['......wwww......', '..www.wwwwww.ww.', '.wwwwwwwwwwwwwww', 'wwwwwwwwwwwwwwww', 'wwwwkwwwwwwkwwww', 'WWWWWWWWWWWWWWWW', '.WWWWWWWWWWWWWW.'],
    drop: ['.b.', 'bsb', 'bbb', '.b.'],
    // для легенды: полки
    pill: ['.bbbbbbbbbb.', 'bssssssssssb', 'bbbbbbbbbbbb'],
    toast: ['yyyyyyyyyyy', 'yyyykyyyyyy', 'yyyykyyyyyy', 'yyyyyyyyyyy', 'yyyykyyyyyy'],
    wet: ['ssssssssssss', 'bbbbbbbbbbbb', '.b...b....b.', '.....b......'],
    button: ['..rrrrrrr..', '.rrrrrrrrr.', 'eeeeeeeeeee', 'EEEEEEEEEEE'],
  };
  const grid = (n) => X.fromRows(ART[n], PAL);
  let S = null, look = '';
  function sprites() {
    const V = window.CasualVasyan, mine = !!(V.own && V.own());
    const o = { coat: mine && V.skin ? V.skin() : 'classic', outfit: mine && V.outfit ? V.outfit() : 'none' };
    const key = o.coat + '|' + o.outfit;
    if (S && key === look) return;
    look = key;
    const cat = {}, ring = {};
    for (const n of ['jump', 'walkA', 'sit', 'scared', 'hang', 'hangB']) {
      const p = X.outlined(V.pixels(n, o));
      cat[n] = [X.toCanvas(p), X.toCanvas(X.mirror(p))];
      // щит-коробка: обводка по силуэту в два цвета (мерцает между ними), на пиксель шире котика с каждой стороны
      ring[n] = SHIELD.map((c) => { const r = halo(p, c); return [X.toCanvas(r), X.toCanvas(X.mirror(r))]; });
    }
    if (S) { S.cat = cat; S.ring = ring; return; }
    const one = (p) => X.toCanvas(X.outlined(p));
    S = { cat, ring, kibble: one(V.pixels('kibble')), fish: one(V.pixels('fish')), cuke: one(grid('cuke')), drone: one(grid('drone')), box: one(grid('box')), cloud: one(grid('cloud')), drop: one(grid('drop')) };
  }
  // щит: яркий голубой и светлый голубой — заметно и на светлой теме (рядом тёмный контур котика), и ночью
  const SHIELD = ['#1FD1F9', '#B6F3FF'];
  // контур в пиксель вокруг спрайта: пустые клетки, у которых сосед (и по диагонали — без дыр на углах) — котик
  function halo(p, c) {
    const w = p.w + 2, h = p.h + 2, at = (x, y) => !!(p.px[y] && p.px[y][x]);
    const px = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
      if (at(x - 1, y - 1)) return null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x - 1 + dx, y - 1 + dy)) return c;
      return null;
    }));
    return { w, h, px };
  }
  // иконка для разметки (легенда, коробка над полем)
  const svgOf = (n, k = 2) => X.toSvg(X.outlined(n === 'kibble' || n === 'fish' ? window.CasualVasyan.pixels(n) : grid(n)), k);

  // ---------- состояние ----------
  // state: load → ready → play ⇄ pause → over → play …
  // diff — сложность, выбранная для следующего забега (запоминается для игры в CasualDiff); runDiff — сложность идущего
  // забега; runTok — кто его начал (who(): вышел или сменил аккаунт посреди забега — счёт чужим входом не шлём; тот же
  // аккаунт с новым токеном — вошёл заново в соседней вкладке — свой)
  const g = { state: 'load', mode: pref.mode === 'free' ? 'free' : 'day', seed: '', rng: null, t: 0, camY: 0, nextY: 0, plats: [], loot: [], foes: [], clouds: [], drops: [], fx: [], pops: [],
    maxH: 0, zoom: 0, rocket: 0, shield: false, wet: 0, slip: 0, cloudAt: 0, runP: null, runTok: '', overT: 0, guard: 0, idle: 0, why: '', beat: false, pauses: 0,
    diff: CD ? CD.get('tygydyk') : 1, runDiff: 1 };
  if (!R.DIFF[g.diff]) g.diff = 1;
  const dif = () => R.DIFF[g.runDiff] || R.DIFF[1];
  const rated = () => !!(CD ? CD.LIST[g.runDiff] || CD.LIST[1] : { rated: true }).rated; // «Казуальный» — не в рекорды
  const cat = { x: W / 2, y: 0, vx: 0, vy: 0, face: 1, landT: 0 };
  const keys = { l: false, r: false };
  let ptr = null, mouseX = null, best = 0, guestBest = 0, seenToken = null;
  const who = () => { if (!X.token()) return ''; try { return String((JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null') || {}).id || ''); } catch (e) { return ''; } };

  function newRun() {
    g.seed = g.mode === 'day' ? 'tygydyk:' + X.kyivDay() : 'tygydyk:free:' + Math.random().toString(36).slice(2);
    g.rng = X.rng(g.seed);
    g.runDiff = g.diff;
    Object.assign(g, { t: 0, camY: -H + 22, nextY: 0, plats: [{ type: 'floor', w: W, x: 0, y: 0, vx: 0, t: 0, press: 0 }], loot: [], foes: [], clouds: [], drops: [], fx: [], pops: [],
      maxH: 0, zoom: 0, rocket: 0, shield: false, wet: 0, slip: 0, cloudAt: 0, overT: 0, why: '', beat: false, pauses: 0 });
    Object.assign(cat, { x: W / 2, y: 0, vx: 0, vy: -J.v, face: 1, landT: 0 });
    gen();
    hudAll();
  }
  // башня строится вверх по зерну: ряд за рядом, по одному и тому же порядку случайных чисел. Сложность (D) меняет только
  // пороги и множители — промежутки между полками и корм на них от неё не зависят
  const widthOf = (type, D) => Math.round(R.WIDTH[type] * D.width);
  function gen() {
    const rnd = g.rng, D = dif();
    if (g.nextY <= g.camY - 30) return; // строить нечего — и убирать рано: ушедшее вниз чистится вместе с новым рядом
    while (g.nextY > g.camY - 30) {
      const h = -g.nextY, d = Math.min(1, h / R.GAP.grow);
      const gap = R.GAP.min + (R.GAP.max - R.GAP.min) * d * (0.55 + 0.45 * rnd());
      g.nextY -= gap;
      const o = R.odds(d), r = rnd(), wet = o.wet * D.wet;
      const type = r < o.pill ? 'pill' : r < o.pill + wet ? 'wet' : r < o.pill + wet + o.button ? 'button' : 'card';
      const w = widthOf(type, D);
      const p = { type, w, x: 2 + rnd() * (W - w - 4), y: g.nextY, vx: type === 'pill' ? (rnd() < 0.5 ? -1 : 1) * (14 + 26 * d) * D.pill : 0, t: 0, press: 0 };
      g.plats.push(p);
      const lr = rnd(), L = R.LOOT, box = L.box * D.box;
      const k = lr < L.fish ? 'fish' : lr < L.fish + box ? 'box' : lr < L.fish + box + L.food ? 'kibble' : '';
      const ox = 3 + rnd() * (w - 6);
      if (k) g.loot.push({ k, plat: p, ox, taken: false });
      // ловушка рядом: «уведомление» или карточка с огурцом — с другой стороны экрана
      const dr = rnd(), side = rnd(), dy = (rnd() - 0.5) * gap * 0.5, cr = rnd(), cox = rnd();
      if (dr < (R.DECOY.p0 + R.DECOY.pK * d) * D.decoy) {
        const cuke = h >= R.DECOY.cukeFrom * D.from && cr < R.DECOY.cuke * D.cuke, dt = cuke ? 'card' : 'toast', dw = widthOf(dt, D);
        const left = p.x + p.w / 2 >= W / 2;
        const dx = left ? 2 + side * (W / 2 - dw - 4) : W / 2 + side * (W / 2 - dw - 2);
        const q = { type: dt, w: dw, x: dx, y: g.nextY + dy, vx: 0, t: 0, press: 0, decoy: true };
        g.plats.push(q);
        if (cuke) g.foes.push({ k: 'cuke', plat: q, ox: 4 + cox * (dw - 8), x: 0, yy: 0 });
      }
      const zr = rnd(), zx = rnd(), zv = rnd(), zs = rnd();
      if (h >= R.HAZ.droneFrom * D.from && zr < (R.HAZ.drone0 + R.HAZ.droneK * d) * D.drone) {
        const s = R.HAZ.droneSpd;
        g.foes.push({ k: 'drone', x: zx * W, y: g.nextY - gap * 0.5, vx: (zs < 0.5 ? -1 : 1) * (s[0] + (s[1] - s[0]) * zv) * D.droneSpd, t: zx * 6 });
      }
    }
    const cut = g.camY + H + 40;
    g.plats = g.plats.filter((p) => p.y < cut);
    g.loot = g.loot.filter((l) => !l.taken && l.plat.y < cut);
    g.foes = g.foes.filter((f) => !f.gone && (f.plat ? f.plat.y : f.y) < cut);
  }

  // ---------- шаг ----------
  function step(dt) {
    g.t += dt; g.idle += dt;
    let dir = keys.l === keys.r ? 0 : keys.l ? -1 : 1;
    if (!dir && ptr) dir = ptr.half;
    const run = J.run * (g.wet > 0 ? J.wet : 1);
    let target = dir * run;
    if (!dir && mouseX != null) { const dx = mouseX - cat.x; target = Math.abs(dx) < 1.5 ? 0 : Math.sign(dx) * Math.min(run, Math.abs(dx) * 7); }
    if (g.slip > 0) target = cat.vx; // мокрая полка несёт
    cat.vx += clamp(target - cat.vx, -J.acc * dt, J.acc * dt);
    if (Math.abs(cat.vx) > 2) cat.face = cat.vx > 0 ? 1 : -1;
    const feet0 = cat.y;
    if (g.rocket > 0) { g.rocket -= dt; cat.vy = -J.rocket; if (g.rocket <= 0) { cat.vy = -J.v * 0.5; hudZoom(); } }
    else cat.vy += J.g * dt;
    cat.x += cat.vx * dt; cat.y += cat.vy * dt;
    if (cat.x < -5) cat.x += W + 10; else if (cat.x > W + 5) cat.x -= W + 10;
    for (const p of g.plats) {
      p.t += dt; p.press = Math.max(0, p.press - dt);
      if (p.vx) { p.x += p.vx * dt; if (p.x < 1) { p.x = 1; p.vx = -p.vx; } else if (p.x + p.w > W - 1) { p.x = W - 1 - p.w; p.vx = -p.vx; } }
      if (p.broken) p.fy = (p.fy || 0) + 90 * dt;
    }
    if (cat.vy > 0 && g.rocket <= 0) {
      for (const p of g.plats) {
        if (p.broken || feet0 > p.y + 0.5 || cat.y < p.y) continue;
        if (cat.x + 4 > p.x && cat.x - 4 < p.x + p.w) { land(p); break; }
      }
    }
    for (const l of g.loot) {
      if (l.taken) continue;
      const lx = l.plat.x + l.ox, ly = l.plat.y - 3;
      if (Math.abs(lx - cat.x) < 7 && Math.abs(ly - (cat.y - 5)) < 8) take(l);
    }
    for (const f of g.foes) {
      if (f.k === 'drone') { f.t += dt; f.x += f.vx * dt; if (f.x < -12) f.x += W + 24; else if (f.x > W + 12) f.x -= W + 24; f.yy = f.y + (calm ? 0 : Math.sin(f.t * 2.2) * 3); }
      else { f.x = f.plat.x + f.ox; f.yy = f.plat.y - 5; }
      if (f.gone) continue;
      const near = f.k === 'drone' ? [9, 6] : [5, 7];
      if (Math.abs(f.x - cat.x) < near[0] && Math.abs(f.yy - (cat.y - 5)) < near[1]) { touch(f); if (g.state !== 'play') return; }
    }
    clouds(dt);
    if (g.state !== 'play') return;
    const camT = cat.y - H * 0.48;
    if (camT < g.camY) g.camY = camT;
    if (-cat.y > g.maxH) {
      g.maxH = -cat.y;
      const m = Math.floor(g.maxH / PX);
      if (m !== shownM) hudScore();
      // «Казуальный» в рекорды не идёт — и «Новый рекорд!» на нём не показываем
      if (!g.beat && best > 0 && m > best && rated()) { g.beat = true; snd('win'); newEl.hidden = false; clearTimeout(newT); newT = setTimeout(() => { newEl.hidden = true; }, 2500); }
    }
    gen();
    g.wet = Math.max(0, g.wet - dt); g.slip = Math.max(0, g.slip - dt); cat.landT -= dt;
    updFx(dt);
    if (cat.y > g.camY + H + 10) lose('fall');
  }
  function land(p) {
    if (p.type === 'toast') { p.broken = true; snd('skip'); bits(p.x + p.w / 2, p.y, ['#F2C230', '#1B1B1F'], 5); return; } // «уведомление» исчезает — сквозь него
    cat.y = p.y;
    let v = J.v;
    if (p.type === 'button') { v *= J.button; p.press = 0.22; snd('good', 1.15); }
    cat.vy = -v; cat.landT = 0.1;
    if (p.type === 'wet') { g.slip = J.slip; cat.vx = cat.face * J.run * 0.95; g.wet = Math.max(g.wet, 0.6); bits(cat.x, p.y, ['#4FA3F7', '#D4EDFC'], 3); }
  }
  function take(l) {
    l.taken = true;
    if (l.k === 'kibble') { const was = g.zoom; g.zoom = Math.min(R.ZOOM, g.zoom + 1); snd('coin', 1 + g.zoom * 0.05); if (g.zoom === R.ZOOM && was < R.ZOOM) snd('good', 1.4); hudZoom(); }
    else if (l.k === 'fish') { cat.vy = -J.spring; snd('good', 1.3); bits(cat.x, cat.y, ['#F28E4C', '#FFFFFF'], 6); }
    else { g.shield = true; snd('good'); hudShield(); }
  }
  function touch(f) {
    if (g.rocket > 0) { f.gone = true; bits(f.x, f.yy, f.k === 'drone' ? ['#9AA1AE', '#5E6573'] : ['#43A047', '#2E7D32'], 6); snd('skip'); return; }
    if (g.shield) { g.shield = false; f.gone = true; snd('bad', 1.3); bits(f.x, f.yy, ['#A8693A', '#D39A5E'], 8); hudShield(); return; }
    lose(f.k === 'drone' ? 'vacuum' : 'cuke');
  }
  function zoomUp() {
    if (g.state !== 'play' || g.zoom < R.ZOOM || g.rocket > 0) return;
    g.zoom = 0; g.rocket = J.rocketSec; g.slip = 0;
    snd('win');
    hudZoom();
  }
  // тучки: с высоты HAZ.cloudFrom — над Васяном, мигает и роняет три капли; капля делает мокрым
  function clouds(dt) {
    const H0 = R.HAZ;
    if (g.maxH >= H0.cloudFrom * dif().from) {
      if (!g.cloudAt) g.cloudAt = g.t + 2;
      if (g.t >= g.cloudAt && !g.clouds.length) { g.clouds.push({ x: clamp(cat.x, 12, W - 12), st: 'warn', t: 0, n: 0 }); const e = H0.cloudEvery; g.cloudAt = g.t + e[0] + (e[1] - e[0]) * Math.random(); }
    }
    for (const c of g.clouds) {
      c.t += dt;
      if (c.st === 'warn' && c.t > 0.9) { c.st = 'rain'; c.t = 0; }
      else if (c.st === 'rain') { while (c.n < 3 && c.t >= c.n * 0.15) { c.n++; g.drops.push({ x: c.x + (Math.random() - 0.5) * 10, y: g.camY + 16, vy: 120 }); } if (c.n >= 3 && c.t > 0.6) { c.st = 'out'; c.t = 0; } }
      else if (c.st === 'out' && c.t > 0.5) c.gone = true;
    }
    g.clouds = g.clouds.filter((c) => !c.gone);
    for (const d of g.drops) {
      d.y += d.vy * dt;
      if (!d.hit && Math.abs(d.x - cat.x) < 5 && Math.abs(d.y - (cat.y - 5)) < 6) { d.hit = true; g.wet = H0.wetSec; snd('bad', 1.4); bits(d.x, d.y, ['#4FA3F7', '#D4EDFC'], 3); }
    }
    g.drops = g.drops.filter((d) => !d.hit && d.y < g.camY + H + 8);
  }
  function lose(why) {
    if (g.state !== 'play') return;
    g.why = why;
    if (why !== 'fall' && why !== 'left') bits(cat.x, cat.y - 5, ['#FFFFFF', '#E8483B'], 8);
    end();
  }

  // ---------- эффекты ----------
  function bits(x, y, cols, n) {
    if (calm) return;
    for (let i = 0; i < n; i++) g.fx.push({ x, y, vx: (Math.random() - 0.5) * 70, vy: -20 - Math.random() * 50, c: cols[Math.floor(Math.random() * cols.length)], t: 0 });
    if (g.fx.length > 80) g.fx.splice(0, g.fx.length - 80);
  }
  function updFx(dt) {
    for (const p of g.fx) { p.t += dt; p.vy += 200 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    g.fx = g.fx.filter((p) => p.t < 0.5);
  }

  // ---------- рисунок ----------
  const sy = (y) => Math.round(y - g.camY);
  const put = (s, x, y) => b.drawImage(s.cv, Math.round(x - s.cx), Math.round(y - s.cy));
  function drawPlat(p) {
    const x = Math.round(p.x), y = sy(p.y) + Math.round(p.fy || 0), w = p.w;
    if (y < -8 || y > H + 8) return;
    const ink = C.ink;
    if (p.type === 'floor') { b.fillStyle = X.rgb(X.mix(C.bg, ink, 0.18)); b.fillRect(0, y, W, H); b.fillStyle = X.rgb(X.mix(C.bg, ink, 0.32)); b.fillRect(0, y, W, 1); return; }
    if (p.type === 'card') {
      b.fillStyle = X.rgb(X.mix(C.bg, ink, 0.55)); b.fillRect(x, y, w, 5);
      b.fillStyle = X.rgb(X.mix(C.bg, [255, 255, 255], 0.55)); b.fillRect(x + 1, y + 1, w - 2, 3);
      b.fillStyle = X.rgb(X.mix(C.bg, ink, 0.3)); b.fillRect(x + 3, y + 2, Math.round(w * 0.45), 1);
    } else if (p.type === 'pill') {
      b.fillStyle = X.rgb(X.mix(C.accent, [0, 0, 0], 0.25)); b.fillRect(x + 1, y, w - 2, 4); b.fillRect(x, y + 1, w, 2);
      b.fillStyle = X.rgb(X.mix(C.accent, [255, 255, 255], 0.3)); b.fillRect(x + 2, y + 1, w - 4, 1);
    } else if (p.type === 'wet') {
      b.fillStyle = '#2F6FBF'; b.fillRect(x, y, w, 4);
      b.fillStyle = '#D4EDFC'; b.fillRect(x + 1, y + 1, w - 2, 1);
      b.fillStyle = '#4FA3F7';
      for (let i = 0; i < 3; i++) { const dx = x + 4 + i * Math.floor((w - 8) / 2), k = calm ? 1 : Math.floor((p.t * 3 + i) % 3); b.fillRect(dx, y + 4 + k, 1, 1); }
    } else if (p.type === 'button') {
      b.fillStyle = '#5E6573'; b.fillRect(x, y + 3, w, 2);
      b.fillStyle = '#9AA1AE'; b.fillRect(x + 1, y + 3, w - 2, 1);
      const up = p.press > 0 ? 1 : 0;
      b.fillStyle = '#B23A27'; b.fillRect(x + 2, y + up, w - 4, 3 - up);
      b.fillStyle = '#E8483B'; b.fillRect(x + 3, y + up, w - 6, 1);
    } else if (p.type === 'toast') {
      const a = p.broken ? Math.max(0, 1 - (p.fy || 0) / 30) : 1;
      b.globalAlpha = a;
      b.fillStyle = '#C9971A'; b.fillRect(x, y, w, 5);
      b.fillStyle = '#F2C230'; b.fillRect(x + 1, y + 1, w - 2, 3);
      b.fillStyle = '#1B1B1F'; b.fillRect(x + 3, y + 1, 1, 2); b.fillRect(x + 6, y + 2, Math.round(w * 0.5), 1);
      if (p.broken) { b.fillStyle = X.rgb(C.bg); b.fillRect(x + Math.round(w / 2), y, 1, 5); }
      b.globalAlpha = 1;
    }
  }
  function background() {
    const h = Math.max(0, -g.camY), k = clamp((h - 1200) / 5000, 0, 0.9);
    const bg = X.mix(C.bg, NIGHT, k);
    b.fillStyle = X.rgb(bg); b.fillRect(0, 0, W, H);
    // точки, как на фоне сайта, — едут медленнее полок
    b.fillStyle = X.rgb(X.mix(bg, C.ink, 0.1 * (1 - k)));
    const off = Math.floor(g.camY * 0.5);
    for (let y = ((-off % 10) + 10) % 10; y < H; y += 10) { const row = Math.floor((y + off) / 10); for (let x = 5 + (Math.abs(row) % 2) * 5; x < W; x += 10) b.fillRect(x, y, 1, 1); }
    // ночью — звёзды и луна
    if (k > 0.25) {
      b.fillStyle = `rgba(255,255,255,${((k - 0.25) / 0.65 * 0.8).toFixed(2)})`;
      const so = Math.floor(g.camY * 0.25);
      for (let i = 0; i < 26; i++) { const sx = (i * 47 + 13) % W, syy = ((i * 83 - so) % H + H) % H; if (calm || (i + Math.floor(g.t * 2)) % 7) b.fillRect(sx, syy, 1, 1); }
      if (k > 0.5) { b.fillStyle = `rgba(244,241,222,${((k - 0.5) / 0.4).toFixed(2)})`; b.beginPath(); b.arc(W - 20, 22, 8, 0, Math.PI * 2); b.fill(); b.fillStyle = X.rgb(bg); b.beginPath(); b.arc(W - 16, 19, 7, 0, Math.PI * 2); b.fill(); }
    }
    // линии каждые 100 м и линия своего рекорда
    const ink = X.mix(bg, k > 0.5 ? [255, 255, 255] : C.ink, 0.35);
    for (let m = Math.ceil(Math.max(0, -(g.camY + H)) / (100 * PX)) * 100; m * PX <= -g.camY; m += 100) {
      if (!m) continue;
      const y = sy(-m * PX);
      b.fillStyle = X.rgb(ink);
      for (let x = 0; x < W; x += 4) b.fillRect(x, y, 2, 1);
      const t = X.text(String(m), X.rgb(ink), X.rgb(bg));
      b.drawImage(t.cv, 1, y - t.h);
    }
    if (best > 0) {
      const y = sy(-best * PX);
      if (y > -2 && y < H + 2) { b.fillStyle = X.rgb(C.accent); for (let x = 0; x < W; x += 3) b.fillRect(x, y, 2, 1); const t = X.text(String(best), X.rgb(C.accent), X.rgb(bg)); b.drawImage(t.cv, W - t.w - 1, y - t.h); }
    }
  }
  function catFrame() {
    if (g.state === 'over') return g.why === 'fall' ? 'scared' : g.overT < 0.5 ? 'scared' : calm || Math.floor(g.overT / 0.4) % 2 ? 'hang' : 'hangB';
    if (cat.landT > 0) return 'sit';
    return cat.vy < 0 ? 'jump' : 'walkA';
  }
  function draw() {
    if (!C) colors();
    background();
    if (S && g.state !== 'load' && g.state !== 'pause') { // на паузе поле пустое: башню не разглядеть
      for (const p of g.plats) drawPlat(p);
      for (const l of g.loot) { if (l.taken) continue; const s = S[l.k], x = l.plat.x + l.ox, y = sy(l.plat.y) - 1 - s.hh; put(s, x, y + (calm ? 0 : Math.round(Math.sin((g.t + l.ox) * 4)))); }
      for (const f of g.foes) { if (f.gone) continue; const s = S[f.k === 'drone' ? 'drone' : 'cuke']; put(s, f.x, sy(f.yy) + (f.k === 'cuke' ? 0 : 0)); }
      for (const c of g.clouds) { const shake = c.st === 'warn' && !calm ? (Math.floor(c.t / 0.06) % 2 ? 1 : -1) : 0; put(S.cloud, c.x + shake, 12); }
      for (const d of g.drops) put(S.drop, d.x, sy(d.y));
      // Васян; тыгыдык — полосы скорости, коробка — голубой контур по силуэту (мерцает; при «меньше движения» — ровный)
      const fr = catFrame(), side = cat.face < 0 ? 1 : 0;
      const s = S.cat[fr][side];
      const cx = Math.round(cat.x - s.cx), cy = sy(cat.y) - s.y1 - 1;
      if (g.rocket > 0 && !calm) { b.fillStyle = X.rgb(C.accent, 0.6); for (let i = 0; i < 5; i++) { const lx = Math.round(cat.x - 6 + i * 3), ly = sy(cat.y) + 2 + ((i * 5 + Math.floor(g.t * 30)) % 8); b.fillRect(lx, ly, 1, 4); } }
      if (g.wet > 0 && !calm && Math.floor(g.t * 6) % 2) { b.fillStyle = '#4FA3F7'; b.fillRect(Math.round(cat.x) + 3, sy(cat.y) - 2, 1, 1); }
      if (g.shield && S.ring) b.drawImage(S.ring[fr][calm ? 0 : Math.floor(g.t * 7) % 2][side].cv, cx - 1, cy - 1);
      b.drawImage(s.cv, cx, cy);
      for (const p of g.fx) { b.fillStyle = p.c; b.fillRect(Math.round(p.x), sy(p.y), 1, 1); }
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
  }

  // ---------- цикл ----------
  const loop = X.looper((dt) => {
    if (g.state === 'play') { let rest = dt; while (rest > 1e-6 && g.state === 'play') { const s = Math.min(rest, 1 / 60); step(s); rest -= s; } }
    else { g.idle += dt; g.overT += dt; updFx(dt); }
    draw();
  });
  const fit = X.fitter(box, frame, cv, W, H, 0.74, () => draw());

  // ---------- над полем ----------
  const scoreEl = $('tyScore'), bestEl = $('tyBest'), bestBox = $('tyBestBox'), newEl = $('tyNew'), pips = $('tyPips'), shieldEl = $('tyShield'), pauseBtn = $('tyPause'), zoomBtn = $('tyZoomBtn');
  const PAUSE_ICON = pauseBtn.innerHTML;
  const PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  let newT = 0, shownM = -1, saveN = 0;
  const meters = () => Math.floor(g.maxH / PX);
  function hudScore() {
    const m = meters(), r = rated(); // на «Казуальном» рекорд за высотой не растёт
    shownM = m;
    scoreEl.textContent = m;
    bestEl.textContent = Math.max(best, r ? m : 0);
    bestBox.classList.toggle('up', r && best > 0 && m > best);
  }
  function hudZoom() {
    pips.innerHTML = Array.from({ length: R.ZOOM }, (_, i) => `<i class="${i < g.zoom ? 'on' : ''}"></i>`).join('');
    pips.classList.toggle('full', g.zoom >= R.ZOOM);
    zoomBtn.disabled = !(g.state === 'play' && g.zoom >= R.ZOOM && g.rocket <= 0);
  }
  const hudShield = () => { shieldEl.hidden = !g.shield; };
  const hudAll = () => { hudScore(); hudZoom(); hudShield(); };
  function pauseIcon(paused) { pauseBtn.innerHTML = paused ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', paused ? 'Продолжить' : 'Пауза'); pauseBtn.title = paused ? 'Продолжить' : 'Пауза'; }

  // ---------- поверх поля ----------
  const GUEST = '<span>Войди, чтобы сохранять рекорды и получать опыт</span> · <a href="/opinion/#login">Войти</a>';
  // фокус и клавиши игры — только пока они не в другом окне или меню: друзья, «Что нового» и ☰ открываются поверх и ставят
  // фокус себе. Иначе «Продолжить» забирала его через 60 мс, и пробел в окне друзей продолжал забег под ним
  const stage = frame.closest('.cg-stage') || frame;
  const here = (el) => !el || el === document.body || el === document.documentElement || stage.contains(el);
  function overlay(html, focus) {
    over.innerHTML = `<div class="cg-card">${html}</div>`;
    over.hidden = false;
    if (focus) setTimeout(() => { const btn = over.querySelector('.btn.primary'); if (btn && g.state !== 'play' && !over.hidden && here(document.activeElement)) btn.focus({ preventScroll: true }); }, focus);
  }
  const modesHTML = () => `<div class="ty-modes" role="group" aria-label="Режим">${[['day', 'Забег дня'], ['free', 'Свободная игра']].map(([k, t]) => `<button type="button" data-mode="${k}" aria-pressed="${g.mode === k}">${t}</button>`).join('')}</div>`;
  const MODE_NOTE = { day: 'Забег дня: у всех одна башня, лучший — в списке друзей', free: 'Свободная игра: башня каждый раз новая' };
  // сложность: кнопки — CasualDiff (games/diff.js), в каждой — что она меняет; у «Казуального» — что это тренировка
  const diffHTML = () => (!CD ? '' : `<span class="label" aria-hidden="true">Сложность</span>${CD.html(g.diff, R.DIFF.map((d) => d.desc), { noScore: true })}<div class="ty-dcas"${g.diff ? ' hidden' : ''}>${CD.note(0)}</div>`);
  // меню перед забегом — рядом с полем (на телефоне и во весь экран — вместо него). Выбор режима и сложности меняет его на
  // месте, а не перерисовывает: фокус остаётся на нажатой кнопке. Поле рядом показывает начало выбранной башни
  const setup = $('tySetup');
  function syncPick() {
    setup.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mode === g.mode)));
    setup.querySelectorAll('[data-diff]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.diff === g.diff)));
    const mn = setup.querySelector('.ty-mnote'), dc = setup.querySelector('.ty-dcas');
    if (mn) mn.textContent = MODE_NOTE[g.mode];
    if (dc) dc.hidden = g.diff !== 0;
    newRun();
  }
  function showReady() {
    g.state = 'ready';
    newRun(); // после забега — снова начало башни, а не место, где он кончился
    over.hidden = true;
    setup.innerHTML = `<p class="cg-goal">Прыгай вверх по карточкам сайта. Собери восемь кусочков корма — и жми «Тыгыдык!»</p>
      <span class="label" aria-hidden="true">Режим</span>${modesHTML()}<p class="cg-o-note ty-mnote">${MODE_NOTE[g.mode]}</p>
      ${diffHTML()}
      <button type="button" class="btn primary cg-go" data-act="start">Прыгать</button>${X.token() ? '' : `<p class="cg-o-note">${GUEST}</p>`}`;
    setup.hidden = false;
    $('view').classList.add('cg-ready');
    fit();
  }
  const PAUSES = [3, 3, 3, 3, 0]; // пауз за забег по сложности: на «Хардкорщике» пауз нет (числа сверяет tests/game-tygydyk.test.mjs)
  const pausesOf = () => (PAUSES[g.runDiff] == null ? 3 : PAUSES[g.runDiff]);
  const WHY = { fall: 'Васян упал', cuke: 'Огурец!', vacuum: 'Засосал пылесос', left: 'Ушёл с игры' };
  function showOver(score, ms, rec, was) {
    overlay(`<p class="cg-o-title${rec ? ' rec' : ''}" id="tyOverT">${rec ? 'Новый рекорд!' : WHY[g.why] || 'Игра окончена'}</p>
      <p class="cg-o-score">${score}</p>
      <p class="cg-o-text">метров</p>
      <p class="cg-o-meta">${was > 0 ? `<span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${was}</b></span>` : ''}<span><span>Время</span> <b>${X.mmss(ms / 1000)}</b></span>${CD ? `<span><span>Сложность</span> <b>${esc(CD.name(g.runDiff))}</b></span>${rated() ? '' : '<span>тренировка, не в рекордах</span>'}` : ''}</p>
      <p class="cg-o-status" id="tyStatus" role="status">${X.token() ? '' : GUEST}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё раз</button><button type="button" class="btn ghost" data-act="ready">Сменить сложность</button></div>`, 700);
  }
  const onPick = (e) => {
    const m = e.target.closest('[data-mode]');
    if (m) { g.mode = m.dataset.mode; try { localStorage.setItem(KEY, JSON.stringify({ mode: g.mode })); } catch (x) {} snd('tap'); syncPick(); return; }
    const d = e.target.closest('[data-diff]');
    if (d) { if (!d.disabled) { g.diff = +d.dataset.diff; if (CD) CD.set('tygydyk', g.diff); snd('tap'); syncPick(); } return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    // «Ещё раз» появляется сразу и под пальцем: первые 0,7 с клик по ней не начинает новую игру мимо итога (как пробел и Enter)
    if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); }
    else if (a.dataset.act === 'resume') resume();
    else if (a.dataset.act === 'ready' && g.state === 'over') showReady();
  };
  over.addEventListener('click', onPick);
  setup.addEventListener('click', onPick);

  // ---------- игра ----------
  function start() {
    if (!S || g.state === 'load') return;
    sprites();
    setup.hidden = true;
    $('view').classList.remove('cg-ready');
    fit();
    newRun();
    g.state = 'play';
    snd('tap');
    over.hidden = true;
    frame.classList.add('playing');
    pauseBtn.disabled = pausesOf() === 0; // на «Хардкорщике» пауз нет
    pauseIcon(false);
    hudZoom();
    g.runTok = who();
    g.runP = g.runTok ? X.api('POST', '/games/tygydyk/start', { mode: g.mode, diff: g.runDiff }).catch((e) => ({ error: e.message })) : null;
    bgm(true);
    const r = frame.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) frame.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    loop.run(60);
  }
  // пауза — не время подумать: за забег их PAUSES, на паузе поле скрыто (башню не разглядеть и по кадру не вести).
  // Кончились: P и кнопка не работают, а уход со страницы (вкладка, окно, выход из полного экрана; by = 'away') — проигрыш
  function pause(by) {
    if (g.state !== 'play') return;
    if (g.pauses >= pausesOf()) { if (by === 'away') lose('left'); return; }
    g.pauses++;
    g.state = 'pause';
    keys.l = keys.r = false; ptr = null;
    frame.classList.remove('playing');
    loop.halt(); draw();
    bgm(false);
    pauseIcon(true); hudZoom();
    overlay(`<p class="cg-o-title">Пауза</p><p class="cg-o-meta"><span>Осталось пауз: ${pausesOf() - g.pauses}</span></p><div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button></div>`, 60);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    over.hidden = true;
    frame.classList.add('playing');
    pauseIcon(false); hudZoom();
    bgm(true);
    loop.run(60);
  }
  function end() {
    g.state = 'over'; g.overT = 0;
    g.guard = performance.now() + 700;
    keys.l = keys.r = false; ptr = null;
    clearTimeout(newT); newEl.hidden = true;
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    pauseIcon(false); hudZoom();
    // «Казуальный» — тренировка: ни «Нового рекорда», ни рекорда гостя
    const score = meters(), ms = Math.round(g.t * 1000), was = rated() ? best : 0, rec = was > 0 && score > was;
    bgm(false);
    snd(rec ? 'win' : 'lose');
    if (!X.token() && rated()) { guestBest = Math.max(guestBest, score); best = guestBest; }
    showOver(score, ms, rec, was);
    save(score, ms, g.runP, g.runTok);
    loop.run(20);
  }
  async function save(score, ms, runP, tok) {
    // my — номер сохранения: ответ про прошлый забег не пишет в окно итога следующего
    const my = ++saveN;
    const say = (html, bad) => { const el = $('tyStatus'); if (el && my === saveN) { el.innerHTML = html; el.classList.toggle('bad', !!bad); } };
    if (!runP) { if (X.token()) say('<span>Этот забег начался без входа — счёт не сохранился</span>', true); return; }
    // забег начинал другой вход (вышел или сменил аккаунт посреди забега): чужим токеном счёт не шлём — раньше уходил
    // запрос с новым входом и чужим номером забега, и вместо понятного ответа было «уже сохранён или не начинался»
    const moved = () => { if (who() === tok) return false; say('<span>Вход сменился посреди забега — счёт не сохранился</span>', true); return true; };
    if (moved()) return;
    say('<span>Сохраняю…</span>');
    const run = await runP;
    if (moved()) return;
    if (!run || !run.run) { say(`<span>${esc((run && run.error) || 'Нет связи с сервером. Счёт не сохранился')}</span>`, true); return; }
    try {
      const d = await X.api('POST', '/games/tygydyk/score', { run: run.run, score, ms });
      if (who() === tok) applyTop(d); // пока шёл ответ, вход сменился: чужие рекорды в панель не пишем
      say(`<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
    } catch (e) { say(`<span>${esc(e.message)}</span>`, true); }
  }

  // ---------- справа ----------
  function applyTop(d) {
    if (!d || !d.all || !d.today) return;
    best = d.all.best || 0;
    if (g.state !== 'play') hudScore();
    $('tyToday').textContent = d.today.best;
    $('tyAll').textContent = d.all.best;
    $('tyTodayN').textContent = d.today.games ? 'Забегов сегодня: ' + d.today.games : '';
    const list = d.board || [];
    // у лучшего «Забега дня» — его сложность
    const sub = (x) => [CD ? `<span>${esc(CD.name(x.diff))}</span>` : '', x.handle ? `<span translate="no">@${esc(x.handle)}</span>` : ''].filter(Boolean).join(' · ');
    $('tyBoard').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}${sub(x) ? `<small>${sub(x)}</small>` : ''}</span><b class="pts">${+x.score || 0}</b></li>`).join('');
    $('tyBoard').hidden = !list.length;
    $('tyNoFriends').hidden = !!d.friends;
    $('tyNoGames').hidden = !d.friends || list.some((x) => !x.me);
    $('tyFriends').hidden = false;
  }
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    seenToken = t;
    $('tyGuest').hidden = !!t;
    $('tyRecs').hidden = !t;
    if (!t) { best = guestBest; $('tyFriends').hidden = true; if (g.state !== 'play') hudScore(); }
    else { best = 0; X.api('GET', '/games/tygydyk/top').then((d) => { if (X.token() === t) applyTop(d); }).catch(() => {}); }
    if (g.state === 'ready') showReady();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // ---------- управление ----------
  // ползунок громкости — не ввод текста: посреди игры стрелки и пробел на нём — игре (игра их и гасит)
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') {
      if (c === 'ArrowLeft' || c === 'KeyA') { keys.l = true; mouseX = null; e.preventDefault(); }
      else if (c === 'ArrowRight' || c === 'KeyD') { keys.r = true; mouseX = null; e.preventDefault(); }
      else if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') { e.preventDefault(); zoomUp(); }
      else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      else if (c === 'ArrowDown') e.preventDefault();
      return;
    }
    if (!here(e.target)) return; // клавиши в окне друзей, «Что нового» или меню — им, а не игре под ними
    // зажатая клавиша (автоповтор): P не мигает паузой, а пробел, зажатый в момент падения, не начинает новый забег
    // и не прокручивает страницу
    if (e.repeat) { if (c === 'Space') e.preventDefault(); return; }
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if ((g.state === 'ready' || g.state === 'over') && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); start(); }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.l = false;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.r = false;
    // пробел в игре — «тыгыдык»: кнопку, на которой остался фокус (пауза после клика мышью), он заодно не нажимает
    else if (e.code === 'Space' && g.state === 'play') e.preventDefault();
  });
  const toWorldX = (e) => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) / (r.width || 1) * W; };
  cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mouseX = toWorldX(e); });
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') mouseX = null; });
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play') return;
    if (e.pointerType === 'mouse') { if (e.button === 0) zoomUp(); return; }
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    ptr = { id: e.pointerId, half: toWorldX(e) < W / 2 ? -1 : 1 };
  });
  cv.addEventListener('pointermove', (e) => { if (ptr && e.pointerId === ptr.id) ptr.half = toWorldX(e) < W / 2 ? -1 : 1; });
  const ptrEnd = (e) => { if (ptr && e.pointerId === ptr.id) ptr = null; };
  cv.addEventListener('pointerup', ptrEnd);
  cv.addEventListener('pointercancel', ptrEnd);
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });
  zoomBtn.addEventListener('click', () => zoomUp());
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  // «Во весь экран» (/games/full.js): кнопка — перед паузой; выход из полноэкранного режима — пауза, как уход со страницы
  if (window.CasualFull) window.CasualFull.mount({ stage, before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause('away') });
  // «Во весь экран» и «Звук» с ползунками громкости (.snd из /games/sound.js): нажатие и фокус на них посреди игры паузы не ставят
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  let tapAt = -1e3; // второй щелчок двойного по «Старт» (кнопка бывает сбоку от поля) паузу не ставит
  document.addEventListener('pointerdown', (e) => { if (g.state !== 'play') { tapAt = e.timeStamp; return; } if (e.timeStamp - tapAt > 500 && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !zoomBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause('away'); });
  addEventListener('blur', () => { keys.l = keys.r = false; pause('away'); });
  // фокус ушёл из игры (Tab к шапке; окно друзей или «Что нового», открытое с клавиатуры, поставило фокус себе) — тоже пауза
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !here(e.target) && !keepPlay(e.target)) pause('away'); });

  const recolor = () => { colors(); draw(); };
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui', 'class'] });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  if (dark.addEventListener) dark.addEventListener('change', recolor);
  document.addEventListener('casualhub:ui', () => setTimeout(recolor, 80));

  // ---------- запуск ----------
  colors();
  fit();
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
    if (!ready()) { overlay('<p class="cg-o-text">Не загрузился котик. Обнови страницу</p>'); return; }
    sprites();
    document.querySelectorAll('[data-spr]').forEach((el) => { el.innerHTML = svgOf(el.dataset.spr, 2); });
    shieldEl.innerHTML = svgOf('box', 2);
    newRun();
    auth();
    showReady();
    loop.run(20);
  });
})();
