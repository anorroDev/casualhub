/* Казуал Хаб: «Змейка с Васяном». Поле 16×16, Васян-змейка ест корм; стена и свой хвост — конец. Счёт — съеденный корм.
   Шаг не быстрее STEP_MIN мс (сервер считает потолок по STEP_MS в functions/_lib/game-snake.js: STEP_MIN не меньше него).
   Оболочка (старт, сохранение, рекорды, друзья) — /games/simple.js. */
(() => {
  const X = window.CasualPix, S = window.CasualSimple;
  const cv = document.getElementById('snCanvas');
  if (!X || !S || !cv) return;
  const A = S.create({ id: 'snake', p: 'sn', onBest: () => hud() });
  const $ = A.$, over = $('Over'), frame = $('Frame'), pauseBtn = $('Pause'), scoreEl = $('Score'), bestEl = $('Best'), newEl = $('New');
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const N = 16, C = 10, STEP0 = 150, STEP_MIN = 90, STEP_DEC = 3;
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const PAUSE_ICON = pauseBtn.innerHTML, PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  let K = {};
  function colors() {
    K = { bg: X.theme('--panel-2', 'rgb(244,245,248)'), line: X.theme('--line', 'rgb(220,223,230)'), ink: X.theme('--ink', 'rgb(20,22,28)'),
      accent: X.theme('--accent', 'rgb(53,80,232)'), good: X.theme('--good', 'rgb(46,173,96)'), bad: X.theme('--bad', 'rgb(228,85,63)') };
  }
  const fur = [214, 138, 70], furDark = [160, 92, 42], kib = [168, 105, 58];
  const g = { state: 'ready', snake: [], dir: 'right', queue: [], food: null, score: 0, acc: 0, ms: 0, step: STEP0, runP: null, tok: '', guard: 0, flash: 0 };
  const pauseIcon = (p) => { pauseBtn.innerHTML = p ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', p ? 'Продолжить' : 'Пауза'); pauseBtn.title = p ? 'Продолжить' : 'Пауза'; };

  function hud() {
    scoreEl.textContent = g.score;
    const b = Math.max(A.best, g.score);
    bestEl.textContent = b;
    $('BestBox').classList.toggle('up',g.state === 'play' && g.score > 0 && g.score >= A.best);
  }
  function reset() {
    const y = N >> 1;
    g.snake = [{ x: 4, y }, { x: 3, y }, { x: 2, y }];
    g.dir = 'right'; g.queue = []; g.score = 0; g.acc = 0; g.ms = 0; g.step = STEP0; g.flash = 0;
    g.food = null; place();
    newEl.hidden = true;
    hud();
  }
  function place() {
    const free = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!g.snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
    g.food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }
  function turn(d) {
    const last = g.queue.length ? g.queue[g.queue.length - 1] : g.dir;
    const a = DIRS[last], b = DIRS[d];
    if (a[0] + b[0] === 0 && a[1] + b[1] === 0) return; // назад нельзя
    if (d === last || g.queue.length >= 2) return;
    g.queue.push(d);
  }
  function tick() {
    if (g.queue.length) g.dir = g.queue.shift();
    const d = DIRS[g.dir], h = g.snake[0], n = { x: h.x + d[0], y: h.y + d[1] };
    const eat = g.food && n.x === g.food.x && n.y === g.food.y;
    const body = eat ? g.snake : g.snake.slice(0, -1);
    if (n.x < 0 || n.y < 0 || n.x >= N || n.y >= N || body.some((s) => s.x === n.x && s.y === n.y)) { end(); return; }
    g.snake.unshift(n);
    if (eat) {
      g.score++; g.step = Math.max(STEP_MIN, STEP0 - STEP_DEC * g.score); g.flash = 0.25;
      snd('good', Math.min(8, g.score));
      place();
      hud();
      if (!g.food) end();
    } else g.snake.pop();
  }
  const loop = X.looper((dt) => {
    if (g.state === 'play') {
      dt = Math.min(dt, 0.1);
      g.ms += dt * 1000; g.acc += dt * 1000;
      while (g.acc >= g.step && g.state === 'play') { g.acc -= g.step; tick(); }
      if (g.flash > 0) g.flash -= dt;
    }
    draw();
  });

  function px(x, y, w, h, c) { ctx.fillStyle = X.rgb(c); ctx.fillRect(x, y, w, h); }
  // новая графика: клетка объёмная — свет сверху-слева, тень снизу-справа, углы скруглены
  const solid = !(window.CasualUtil.art && window.CasualUtil.art.old);
  function bevel(x, y, w, h, c) {
    if (!solid) return;
    px(x + 1, y, w - 2, 2, X.mix(c, [255, 255, 255], 0.35));
    px(x, y + 1, 2, h - 2, X.mix(c, [255, 255, 255], 0.2));
    px(x + 1, y + h - 2, w - 2, 2, X.mix(c, [0, 0, 0], 0.28));
    px(x + w - 2, y + 1, 2, h - 2, X.mix(c, [0, 0, 0], 0.16));
  }
  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    px(0, 0, 160, 160, K.bg);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + y) & 1) px(x * C, y * C, C, C, X.mix(K.bg, K.line, 0.35));
    if (g.food) { const f = g.food, ox = f.x * C, oy = f.y * C; px(ox + 2, oy + 3, 6, 5, kib); px(ox + 3, oy + 2, 4, 1, kib); px(ox + 3, oy + 8, 4, 1, furDark); px(ox + 4, oy + 4, 1, 1, [240, 200, 150]); px(ox + 6, oy + 5, 1, 1, [240, 200, 150]); }
    g.snake.forEach((s, i) => {
      if (i === 0) return;
      const o = X.mix(fur, furDark, (i % 2) * 0.35), ox = s.x * C, oy = s.y * C;
      px(ox + 1, oy + 1, 8, 8, o);
      bevel(ox + 1, oy + 1, 8, 8, o);
      if (i === g.snake.length - 1) px(ox + 3, oy + 3, 4, 4, furDark);
    });
    const h = g.snake[0];
    if (h) {
      const ox = h.x * C, oy = h.y * C, d = DIRS[g.dir];
      px(ox, oy, 10, 10, fur);
      bevel(ox, oy, 10, 10, fur);
      // ушки
      const ears = d[0] ? [[ox + (d[0] > 0 ? 2 : 6), oy - 1], [ox + (d[0] > 0 ? 2 : 6), oy + 8]] : [[ox - 1, oy + (d[1] > 0 ? 2 : 6)], [ox + 8, oy + (d[1] > 0 ? 2 : 6)]];
      ears.forEach(([x, y]) => px(x, y, 3, 3, furDark));
      // глаза и носик — в сторону хода
      const e = d[0] ? [[ox + (d[0] > 0 ? 6 : 2), oy + 2], [ox + (d[0] > 0 ? 6 : 2), oy + 6]] : [[ox + 2, oy + (d[1] > 0 ? 6 : 2)], [ox + 6, oy + (d[1] > 0 ? 6 : 2)]];
      e.forEach(([x, y]) => px(x, y, 2, 2, K.ink));
      px(ox + 4 + d[0] * 3, oy + 4 + d[1] * 3, 2, 2, [235, 120, 130]);
      if (g.flash > 0) px(ox + 4 + d[0] * 3, oy + 7 - (d[1] ? 0 : 1) , 2, 1, [235, 120, 130]);
    }
  }

  // до игры «Играть» на широком экране — в меню рядом с полем (#snGo), на узком и во весь экран — поверх поля (CSS)
  const go = $('Go');
  function overlay(html) { A.overlay(html); over.classList.toggle('ready', g.state === 'ready'); const b = over.querySelector('[data-act]'); if (b) b.focus({ preventScroll: true }); }
  function showReady() {
    overlay(`<p class="cg-o-title">Змейка с Васяном</p><p class="cg-o-text">Съешь как можно больше корма и не врежься</p>
      <p class="cg-o-status" role="status">${A.guestNote()}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Играть</button></div>`);
  }
  function showOver() {
    const was = A.best, rec = A.noteBest(g.score) && g.score > 0;
    if (rec) newEl.hidden = false;
    overlay(`<p class="cg-o-title${rec ? ' rec' : ''}">${rec ? 'Новый рекорд!' : 'Васян налетел'}</p>
      <p class="cg-o-score">${g.score}</p>
      ${was > 0 ? `<p class="cg-o-meta"><span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${was}</b></span></p>` : ''}
      <p class="cg-o-status" id="snStatus" role="status">${A.guestNote()}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё раз</button><a class="btn ghost" href="/games/">Все игры</a></div>`);
  }
  over.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (!a) return; if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); } else if (a.dataset.act === 'resume') resume(); });

  go.addEventListener('click', start);

  function start() {
    reset();
    g.state = 'play';
    go.hidden = true;
    g.tok = A.who();
    g.runP = A.begin();
    snd('tap');
    over.hidden = true;
    frame.classList.add('playing');
    pauseBtn.disabled = false;
    pauseIcon(false);
    bgm(true);
    hud();
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    bgm(false);
    pauseIcon(true);
    overlay(`<p class="cg-o-title">Пауза</p><div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button></div>`);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    over.hidden = true;
    pauseIcon(false);
    bgm(true);
  }
  function end() {
    if (g.state !== 'play') return;
    g.state = 'over';
    g.guard = performance.now() + 700;
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    pauseIcon(false);
    bgm(false);
    snd('lose');
    const ms = Math.round(g.ms), score = g.score;
    showOver();
    A.finish(score, ms, g.runP, g.tok);
  }

  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') {
      if (KEYS[c]) { turn(KEYS[c]); e.preventDefault(); } else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      return;
    }
    if (e.repeat) return;
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if ((g.state === 'ready' || g.state === 'over') && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); start(); }
  });
  // свайп по полю
  let sw = null;
  cv.addEventListener('pointerdown', (e) => { if (g.state !== 'play') return; sw = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
  cv.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  const sEnd = (e) => { if (sw && e.pointerId === sw.id) sw = null; };
  cv.addEventListener('pointerup', sEnd); cv.addEventListener('pointercancel', sEnd);
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  if (window.CasualFull) window.CasualFull.mount({ stage: document.querySelector('.cg-stage'), before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  let tapAt = -1e3; // второй щелчок двойного по «Старт» (кнопка бывает сбоку от поля) паузу не ставит
  document.addEventListener('pointerdown', (e) => { if (g.state !== 'play') { tapAt = e.timeStamp; return; } if (e.timeStamp - tapAt > 500 && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', pause);
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !document.querySelector('.cg-stage').contains(e.target) && !keepPlay(e.target)) pause(); });
  new MutationObserver(() => { colors(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui', 'class'] });
  document.addEventListener('casualhub:ui', () => setTimeout(() => { colors(); draw(); }, 80));

  colors(); reset(); A.auth(); showReady(); loop.run(60);
})();
