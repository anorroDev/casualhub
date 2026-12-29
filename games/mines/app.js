/* Казуал Хаб: «Васян-сапёр». Поле 9×9, 10 огурцов. Победа — открыть все клетки без огурцов: счёт WIN_BASE минус секунды
   (не меньше WIN_MIN), проигрыш — 0. Числа — те же, что в functions/_lib/game-mines.js. Оболочка — /games/simple.js.
   Со входом поле держит сервер (/open, /pause) и сам записывает результат; гость (и если сервер не дал номер игры)
   играет на своём поле, ничего не отправляя. */
(() => {
  const X = window.CasualPix, S = window.CasualSimple;
  const grid = document.getElementById('mnGrid');
  if (!X || !S || !grid) return;
  const A = S.create({ id: 'mines', p: 'mn', onBest: () => hud() });
  const $ = A.$, over = $('Over'), frame = $('Frame'), pauseBtn = $('Pause'), scoreEl = $('Score'), bestEl = $('Best'), newEl = $('New');
  const W = 9, H = 9, MINES = 10, WIN_BASE = 300, WIN_MIN = 10, MIN_WIN_MS = 3000;
  const winScore = (ms) => Math.max(WIN_MIN, WIN_BASE - Math.floor(ms / 1000));
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const PAUSE_ICON = pauseBtn.innerHTML, PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  const pauseIcon = (p) => { pauseBtn.innerHTML = p ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', p ? 'Продолжить' : 'Пауза'); pauseBtn.title = p ? 'Продолжить' : 'Пауза'; };
  // srv — поле у сервера: jobs — очередь запросов (по одному), wait — клетки в пути, gen — номер игры на странице
  const g = { state: 'ready', cells: [], mined: false, open: 0, flags: 0, ms: 0, last: 0, runP: null, tok: '', guard: 0, score: 0, srv: false, jobs: [], wait: new Set(), busy: false, gen: 0, err: '' };
  const btns = [];
  for (let i = 0; i < W * H; i++) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mn-c'; b.dataset.i = i; b.setAttribute('role', 'gridcell');
    grid.appendChild(b); btns.push(b);
  }
  const nb = (i) => { const x = i % W, y = (i / W) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const a = x + dx, c = y + dy; if (a >= 0 && c >= 0 && a < W && c < H) r.push(c * W + a); } return r; };
  // время — только показ: сам отсчёт (g.ms) здесь не меняется
  const timeEl = $('Time');
  function clock() {
    const t = X.mmss(Math.floor((g.ms + (g.state === 'play' && g.last ? performance.now() - g.last : 0)) / 1000));
    if (timeEl.textContent !== t) timeEl.textContent = t;
  }
  setInterval(() => { if (g.state === 'play') clock(); }, 250);
  function hud() {
    clock();
    scoreEl.textContent = MINES - g.flags;
    bestEl.textContent = Math.max(A.best, g.score);
  }
  function reset() {
    g.cells = Array.from({ length: W * H }, () => ({ m: false, o: false, f: false, n: 0 }));
    g.mined = false; g.open = 0; g.flags = 0; g.ms = 0; g.last = 0; g.score = 0;
    newEl.hidden = true;
    g.gen++; g.srv = false; g.jobs = []; g.wait.clear(); g.busy = false; g.err = '';
    paint(); hud();
  }
  function lay(safe) {
    const ban = new Set([safe]);
    let n = 0;
    while (n < MINES) { const i = Math.floor(Math.random() * W * H); if (ban.has(i) || g.cells[i].m) continue; g.cells[i].m = true; n++; }
    g.cells.forEach((c, i) => { c.n = nb(i).filter((j) => g.cells[j].m).length; });
    g.mined = true;
  }
  function paint(show) {
    g.cells.forEach((c, i) => {
      const b = btns[i];
      let cls = 'mn-c', t = '';
      if (c.o) { cls += ' open'; if (c.n) { cls += ' n' + c.n; t = c.n; } }
      else if (c.f) cls += ' flag';
      if (typeof show === 'number') { if (c.m && !c.f) cls += ' mine'; if (c.f && !c.m) cls += ' wrong'; if (show === i) cls += ' boom'; }
      if (b.className !== cls) b.className = cls;
      if (b.textContent !== String(t)) b.textContent = t;
      b.setAttribute('aria-label', c.o ? (c.n ? String(c.n) : 'пусто') : c.f ? 'флажок' : 'закрыто');
    });
  }
  function flood(i) {
    const st = [i];
    while (st.length) {
      const k = st.pop(), c = g.cells[k];
      if (c.o || c.f) continue;
      c.o = true; g.open++;
      if (!c.n) nb(k).forEach((j) => { if (!g.cells[j].o) st.push(j); });
    }
  }
  const tickMs = () => { const t = performance.now(); if (g.state === 'play' && g.last) g.ms += t - g.last; g.last = t; return g.ms; };
  function openAt(i) {
    if (g.state !== 'play') return;
    const c = g.cells[i];
    if (c.o || c.f) return;
    if (g.srv) { ask([i]); return; }
    if (!g.mined) { lay(i); g.last = performance.now(); }
    if (c.m) { lose(i); return; }
    flood(i); snd('tap', 2);
    paint();
    if (g.open === W * H - MINES) win();
  }
  function chord(i) {
    const c = g.cells[i];
    if (!c.o || !c.n) return;
    const ns = nb(i);
    if (ns.filter((j) => g.cells[j].f).length !== c.n) return;
    if (g.srv) { if (g.state === 'play') ask(ns); return; }
    for (const j of ns) { if (g.state !== 'play') return; if (!g.cells[j].f && !g.cells[j].o) openAt(j); }
  }
  function flag(i) {
    if (g.state !== 'play') return;
    const c = g.cells[i];
    if (c.o || g.wait.has(i)) return;
    if (!c.f && g.flags >= MINES) return;
    c.f = !c.f; g.flags += c.f ? 1 : -1; snd('skip'); paint(); hud();
  }
  function overlay(html) { A.overlay(html); const b = over.querySelector('[data-act]'); if (b) b.focus({ preventScroll: true }); }
  function showReady() {
    overlay(`<p class="cg-o-title">Васян-сапёр</p><p class="cg-o-text">Открой всё поле, кроме десяти огурцов</p>
      <p class="cg-o-status" role="status">${A.guestNote()}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Играть</button></div>`);
  }
  // --- поле у сервера ---
  // в очередь идут только закрытые клетки без флажка
  function ask(list) {
    const cells = list.filter((i) => !g.cells[i].o && !g.cells[i].f && !g.wait.has(i));
    if (!cells.length) return;
    if (!g.mined) { g.mined = true; g.last = performance.now(); }
    cells.forEach((i) => g.wait.add(i));
    g.jobs.push({ cells });
    pump();
  }
  async function pump() {
    if (g.busy || !g.jobs.length || g.state === 'net') return;
    const gen = g.gen;
    g.busy = true;
    const r = await g.runP;
    if (gen !== g.gen) return;
    if (A.who() !== g.tok) { moved(); return; }
    if (!r || !r.run) { goLocal(r && r.error); return; }
    const job = g.jobs[0], cells = job.cells && job.cells.filter((i) => !g.cells[i].o);
    let d = null, err = null;
    if (!cells || cells.length) {
      try {
        d = await limited(X.api('POST', `/games/mines/${cells ? 'open' : 'pause'}`, cells ? { run: r.run, cells } : { run: r.run, on: job.on }));
        if (cells && !Array.isArray(d.cells)) throw new Error('Нет связи с сервером');
      } catch (e) { err = e; d = null; }
      if (gen !== g.gen) return;
      if (A.who() !== g.tok) { moved(); return; }
    }
    g.busy = false;
    if (err && job.on !== true) { netFail(err); return; } // пауза не дошла — не страшно: часы просто не остановятся
    g.jobs.shift();
    if (job.cells) job.cells.forEach((i) => g.wait.delete(i));
    if (d && cells) take(d);
    pump();
  }
  // зависший запрос не должен навсегда блокировать поле
  function limited(p) {
    let t;
    return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('Нет связи с сервером')), 10e3); })]).finally(() => clearTimeout(t));
  }
  function take(d) {
    for (const [i, n] of d.cells) {
      const c = g.cells[i];
      if (c.o) continue;
      if (c.f) { c.f = false; g.flags--; }
      c.o = true; c.n = n; g.open++;
    }
    if (!d.mines) { snd('tap', 2); paint(); hud(); return; }
    d.mines.forEach((i) => { g.cells[i].m = true; });
    tickMs(); finish(!!d.won, d.boom, d);
  }
  // сервер не дал номер игры — играем на своём поле, как гость; уже нажатые клетки открываем здесь
  function goLocal(error) {
    const jobs = g.jobs;
    g.srv = false; g.err = error || ''; g.jobs = []; g.wait.clear(); g.busy = false; g.mined = false;
    jobs.forEach((j) => { if (j.cells) j.cells.forEach(openAt); });
  }
  // остановить игру с сообщением: часы, музыка, кнопка паузы
  function halt(state, html) {
    tickMs(); g.state = state; g.last = 0; g.guard = performance.now() + 700; bgm(false); pauseIcon(false); pauseBtn.disabled = true;
    overlay(html);
  }
  function netFail(e) {
    const gone = e.status === 409 && String(e.message).startsWith('Эта игра уже');
    if (gone) X.api('GET', '/games/mines/top').then((d) => { if (A.who() === g.tok) A.top(d); }).catch(() => {});
    halt('net', `<p class="cg-o-status bad" role="status">${A.esc(e.status ? e.message : 'Нет связи с сервером')}</p>
      <div class="cg-o-acts">${gone ? '' : '<button type="button" class="btn primary" data-act="retry">Повторить</button>'}<button type="button" class="btn${gone ? ' primary' : ''}" data-act="start">Ещё раз</button></div>`);
  }
  function retry() {
    if (g.state !== 'net') return;
    g.state = 'play'; g.last = performance.now(); over.hidden = true; pauseBtn.disabled = false; bgm(true);
    // паузу могли не снять: сначала снимаем, потом повторяем ходы
    g.jobs = [{ on: false }, ...g.jobs.filter((j) => j.cells)];
    pump();
  }
  // вход сменился: чужую игру не доиграть, её ответы не нужны
  function moved() {
    g.gen++; g.busy = false; g.jobs = []; g.wait.clear();
    frame.classList.remove('playing');
    halt('over', `<p class="cg-o-status bad" role="status"><span>Вход сменился посреди игры — счёт не сохранился</span></p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё раз</button></div>`);
  }
  // что случилось со счётом игры на своём поле: он никуда не отправляется
  function localNote() {
    if (!X.token()) return A.GUEST;
    if (!g.tok) return '<span>Эта игра началась без входа — счёт не сохранился</span>';
    if (g.tok !== A.who()) return '<span>Вход сменился посреди игры — счёт не сохранился</span>';
    return `<span>${A.esc(g.err || 'Нет связи с сервером. Счёт не сохранился')}</span>`;
  }

  // d — ответ сервера: его счёт, время и рекорды (игра уже записана)
  function finish(won, hit, d) {
    g.state = 'over'; g.guard = performance.now() + 700;
    frame.classList.remove('playing'); pauseBtn.disabled = true; pauseIcon(false); bgm(false);
    const ms = d ? d.ms : Math.round(g.ms);
    if (d) g.ms = ms;
    g.score = d ? d.score : won ? winScore(Math.max(ms, MIN_WIN_MS)) : 0;
    paint(won ? false : hit);
    if (won) { g.cells.forEach((c) => { if (c.m && !c.f) { c.f = true; } }); g.flags = MINES; paint(); }
    snd(won ? 'win' : 'lose');
    const prev = A.best;
    const rec = won && A.noteBest(g.score);
    if (rec) newEl.hidden = false;
    if (d) A.top(d);
    hud();
    const note = d ? `<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${+d.xp} опыта</span>` : ''}` : localNote();
    const sec = Math.round(ms / 100) / 10;
    overlay(`<p class="cg-o-title${rec ? ' rec' : ''}">${won ? (rec ? 'Новый рекорд!' : 'Поле чисто') : 'Огурец!'}</p>
      <p class="cg-o-score">${g.score}</p>
      <p class="cg-o-text">${won ? 'Время' : 'Продержался'}: ${X.mmss ? X.mmss(sec) : sec + ' с'}</p>
      ${prev ? `<p class="cg-o-meta"><span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${prev}</b></span></p>` : ''}
      <p class="cg-o-status${!d && X.token() ? ' bad' : ''}" id="mnStatus" role="status">${note}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё раз</button></div>`);
  }
  const win = () => { tickMs(); finish(true); };
  const lose = (i) => { tickMs(); finish(false, i); };
  over.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (!a) return; if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); } else if (a.dataset.act === 'resume') resume(); else if (a.dataset.act === 'retry') retry(); });

  function start() {
    reset();
    g.state = 'play'; g.tok = A.who(); g.srv = !!X.token(); g.runP = g.srv ? A.begin() : null; g.last = 0;
    snd('tap');
    over.hidden = true; frame.classList.add('playing'); pauseBtn.disabled = false; pauseIcon(false);
    bgm(true);
  }
  function pause() {
    if (g.state !== 'play') return;
    tickMs(); g.state = 'pause'; g.last = 0; bgm(false); pauseIcon(true);
    overlay(`<p class="cg-o-title">Пауза</p><div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button></div>`);
    if (g.srv && g.mined) { g.jobs.push({ on: true }); pump(); }
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play'; g.last = g.mined ? performance.now() : 0; over.hidden = true; pauseIcon(false); bgm(true);
    if (g.srv && g.mined) { g.jobs.push({ on: false }); pump(); }
  }

  // нажатие: быстрое — открыть, долгое (пальцем) или правая кнопка / Shift — флажок
  let hold = null;
  grid.addEventListener('contextmenu', (e) => { e.preventDefault(); });
  grid.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.mn-c'); if (!b || g.state !== 'play') return;
    if (e.pointerType === 'mouse') {
      if (e.button === 2 || (e.button === 0 && e.shiftKey)) { e.preventDefault(); flag(+b.dataset.i); }
      else if (e.button === 0) { const i = +b.dataset.i; if (g.cells[i].o) chord(i); else openAt(i); }
      return;
    }
    if (hold) clearTimeout(hold.t); // второй палец: долгое нажатие первого не должно сработать потом
    const h = hold = { id: e.pointerId, i: +b.dataset.i, long: false };
    h.t = setTimeout(() => { if (hold === h) { h.long = true; flag(h.i); if (navigator.vibrate) navigator.vibrate(15); } }, 380);
  });
  // проиграл или выиграл по нажатию мышью: mousedown идёт следом и увёл бы фокус с «Ещё раз» (Enter не начинал бы заново)
  frame.addEventListener('mousedown', (e) => { if (g.state === 'over' && !e.target.closest('button, a')) e.preventDefault(); });
  const hEnd = (cancel) => (e) => {
    if (!hold || e.pointerType === 'mouse' || e.pointerId !== hold.id) return;
    clearTimeout(hold.t);
    const h = hold; hold = null;
    if (!cancel && !h.long) { const c = g.cells[h.i]; if (c.o) chord(h.i); else openAt(h.i); }
  };
  grid.addEventListener('pointerup', hEnd(false)); grid.addEventListener('pointercancel', hEnd(true)); grid.addEventListener('pointerleave', hEnd(true));
  // с клавиатуры: Enter / пробел — открыть, F — флажок (фокус на клетке)
  grid.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('.mn-c'); if (!b || g.state !== 'play') return;
    const i = +b.dataset.i, x = i % W, y = (i / W) | 0, mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (mv) { e.preventDefault(); const nx = x + mv[0], ny = y + mv[1]; if (nx >= 0 && ny >= 0 && nx < W && ny < H) btns[ny * W + nx].focus(); }
    else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (g.cells[i].o) chord(i); else openAt(i); }
    else if (e.code === 'KeyF') { e.preventDefault(); flag(i); }
  });
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') { if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); } return; }
    if (e.repeat) return;
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if ((g.state === 'ready' || g.state === 'over') && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); start(); }
  });
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  if (window.CasualFull) window.CasualFull.mount({ stage: document.querySelector('.cg-stage'), before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  document.addEventListener('pointerdown', (e) => { if (g.state === 'play' && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', pause);
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !document.querySelector('.cg-stage').contains(e.target) && !keepPlay(e.target)) pause(); });

  A.onAuth(() => { if (g.srv && g.state !== 'ready' && g.state !== 'over' && A.who() !== g.tok) moved(); });
  reset(); A.auth(); showReady();
})();
