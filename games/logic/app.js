/* Казуал Хаб: «Логика Васяна» — головоломка на холсте (/games/logic/; правила — engine.js, уровни и задачи дня —
   levels.js, сервер — functions/_lib/game-logic.js, пиксельный набор — /games/pix.js). Игрок выбирает вещь из запаса
   (огурец, коробка, клубок, рыбка) и ставит её на пустой пол, поставленную — убирает нажатием; «Пустить Васяна» —
   прогон в движке, а на поле — по ходу: шаги, развороты, толчки, мостики, скольжение. Не вышло — видно, где он ходил
   (следы), после трёх неудач открывается подсказка (вещи решения по одной; к задаче дня её присылает сервер и только
   вошедшему — решений задач дня в коде страницы нет). Вышло — звёзды (вещей не больше par — три).
   Вкладки: «Задача дня» (одна на всех, номер — с LAUNCH; каждая попытка уходит на сервер, он прогоняет её сам; время —
   с первого открытия задачи сегодня) и «Уровни» (кампания по порядку: следующий открывается, когда пройден предыдущий;
   звёзды — с сервера и из этого браузера, casualhub.logic.v1). Управление и с клавиатуры: стрелки — по клеткам, Enter
   или пробел — поставить или убрать, 1–4 — выбрать вещь, R — пустить. Слов на холсте нет. */
(() => {
  const U = window.CasualUtil || {}, E = window.CasualLogicEngine, LV = window.CasualLogicLevels, X = window.CasualPix;
  const $ = (id) => document.getElementById(id);
  const cv = $('lgCanvas'), frame = $('lgFrame'), box = $('lgBox'), over = $('lgOver');
  if (!cv || !E || !LV || !X) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const KEY = 'casualhub.logic.v1'; // { stars: { id: 0–3 }, day: { [день]: { at, tries } } }
  const store = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } })();
  store.stars = store.stars || {}; store.day = store.day || {};
  const keep = () => { try { const days = Object.keys(store.day).sort().slice(-7); store.day = Object.fromEntries(days.map((d) => [d, store.day[d]])); localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  const T = 16; // клетка — 16 пикселей
  const buf = document.createElement('canvas');
  const b = buf.getContext('2d');
  const KINDS = { c: 'Огурец', X: 'Коробка', y: 'Клубок', r: 'Рыбка' };
  const SET = { c: 'cukes', X: 'boxes', y: 'yarns', r: 'fish' };

  // ---------- цвета и рисунки ----------
  let C = null;
  function colors() {
    C = { bg: X.theme('--panel-2', 'rgb(244,245,248)'), ink: X.theme('--ink', 'rgb(20,22,28)'), accent: X.theme('--accent', 'rgb(53,80,232)'),
      good: X.theme('--good', 'rgb(46,173,96)'), bad: X.theme('--bad', 'rgb(228,85,63)'), mid: X.theme('--mid', 'rgb(234,169,44)') };
    X.clearText();
  }
  const PAL = { G: '#2E7D32', g: '#43A047', l: '#8BCF7A', k: '#1B1B1F', n: '#A8693A', N: '#6E472C', c: '#D39A5E', P: '#8B6CFF', q: '#C3B0FF', Q: '#5B46B8', w: '#FFFFFF', b: '#4FA3F7', s: '#D4EDFC' };
  const ART = {
    cuke: ['..GGG..', '.GgglG.', '.GkgkG.', '.GgggG.', '.GglgG.', '.GgggG.', '..GGG..', '.G...G.'],
    box: ['NnnnnnnnnN', 'nNcccccNnn', 'nnnnnnnnnn', 'nnnnnnnnnn', 'nnnnnnnnnn', 'nnnnnnnnnn', 'NnnnnnnnnN'],
    yarn: ['..PPP..', '.PqPPP.', 'PPPqPPP', 'PqPPPqP', 'PPPqPPP', '.PPPqP.', '..PPP.q'],
    bed: ['.QQQQQQQQQQ.', 'QPPPPPPPPPPQ', 'QPqqqqqqqqPQ', 'QPqqqqqqqqPQ', 'QPqqqqqqqqPQ', 'QPPPPPPPPPPQ', '.QQQQQQQQQQ.'],
    wall: ['kkkkk', 'k...k', 'kkkkk'],
    wet: ['ssss', 'bbbb', '.b..'],
  };
  let S = null, look = '';
  function sprites() {
    const V = window.CasualVasyan, mine = !!(V.own && V.own());
    const o = { coat: mine && V.skin ? V.skin() : 'classic', outfit: mine && V.outfit ? V.outfit() : 'none' };
    const key = o.coat + '|' + o.outfit;
    if (S && key === look) return;
    look = key;
    const cat = {};
    for (const n of ['sit', 'blink', 'walkA', 'walkB', 'scared', 'jump', 'eatA']) { const p = X.outlined(V.pixels(n, o)); cat[n] = [X.toCanvas(p), X.toCanvas(X.mirror(p))]; }
    if (S) { S.cat = cat; return; }
    const one = (p) => X.toCanvas(X.outlined(p));
    S = { cat, f: one(V.pixels('kibble')), r: one(V.pixels('fish')), c: one(X.fromRows(ART.cuke, PAL)), X: one(X.fromRows(ART.box, PAL)), y: one(X.fromRows(ART.yarn, PAL)), B: one(X.fromRows(ART.bed, PAL)), heart: one(V.pixels('heart')) };
  }
  const iconOf = (k, s = 2) => {
    const V = window.CasualVasyan;
    const p = k === 'f' || k === 'kibble' ? V.pixels('kibble') : k === 'r' || k === 'fish' ? V.pixels('fish') : X.fromRows(ART[{ c: 'cuke', X: 'box', y: 'yarn', B: 'bed' }[k] || k], PAL);
    return X.toSvg(X.outlined(p), s);
  };

  // ---------- состояние ----------
  const g = { tab: 'day', level: null, p: null, place: [], sel: '', run: null, cursor: -1, trail: [], hint: -1, fails: {}, speed: 1, day: null, dayN: 0, levels: {}, guestTries: 0 };
  const today = () => X.kyivDay();
  const dayNumber = (day) => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(LV.LAUNCH + 'T00:00:00Z')) / 864e5) + 1;
  const dayPuzzle = () => { const n = dayNumber(today()), L = LV.DAILY; return { n, level: L[(((n - 1) % L.length) + L.length) % L.length] }; };
  const starsOf = (n, par) => (n <= par ? 3 : n === par + 1 ? 2 : 1);
  const starsHTML = (k, max = 3) => Array.from({ length: max }, (_, i) => `<i class="${i < k ? 'on' : ''}"></i>`).join('');
  const bestStars = (id) => Math.max(+store.stars[id] || 0, +g.levels[id] || 0);
  const unlocked = (idx) => idx === 0 || bestStars(LV.LEVELS[idx - 1].id) > 0;

  function setLevel(L) {
    g.level = L; g.p = E.parse(L); g.place = []; g.run = null; g.after = null; g.trail = []; g.hint = -1; g.cursor = -1;
    g.sel = Object.keys(L.items || {}).find((k) => L.items[k] > 0) || '';
    buf.width = g.p.w * T; buf.height = g.p.h * T;
    over.hidden = true;
    msg('');
    fit();
    paintTop(); paintInv(); paintSide();
    draw();
  }
  function openDay() {
    g.tab = 'day';
    const { n, level } = dayPuzzle();
    g.dayN = n; g.dayKey = today();
    const st = store.day[g.dayKey] || (store.day[g.dayKey] = { at: Date.now(), tries: 0 });
    keep();
    g.guestTries = st.tries || 0;
    setLevel(level);
  }
  function openLevel(idx) {
    if (!unlocked(idx)) return;
    g.tab = 'lv'; g.lvIdx = idx;
    setLevel(LV.LEVELS[idx]);
  }

  // ---------- над и под полем ----------
  const nameEl = $('lgName'), starsEl = $('lgStars'), inv = $('lgInv'), runBtn = $('lgRun'), hintBtn = $('lgHint'), speedBtn = $('lgSpeed'), clearBtn = $('lgClear'), msgEl = $('lgMsg');
  function paintTop() {
    $('lgTabDay').setAttribute('aria-selected', String(g.tab === 'day'));
    $('lgTabLv').setAttribute('aria-selected', String(g.tab === 'lv'));
    if (g.tab === 'day') {
      nameEl.innerHTML = `<span>Задача №${g.dayN}</span>`;
      const solved = g.day && g.day.mine && g.day.mine.solved;
      starsEl.innerHTML = solved ? starsHTML(starsOf(g.day.mine.items, g.level.par)) : '';
      starsEl.setAttribute('aria-label', solved ? 'Решено' : '');
    } else {
      const L = g.level, s = bestStars(L.id);
      nameEl.innerHTML = `<span>${g.lvIdx + 1}.</span> <span>${esc(L.name)}</span>`;
      starsEl.innerHTML = starsHTML(s);
      starsEl.setAttribute('aria-label', 'Звёзд: ' + s);
    }
  }
  const left = (k) => ((g.level.items || {})[k] || 0) - g.place.filter((q) => q.k === k).length;
  // решение для подсказки: у уровня кампании — своё (levels.js); у задачи дня решения на странице нет — его присылает сервер
  // (g.day.hint) после трёх неудачных попыток вошедшего, и только для той задачи, что открыта на странице
  const hintSol = () => (g.tab === 'day' ? (g.day && g.day.day === g.dayKey && g.day.hint) || [] : g.level.sol || []);
  function paintInv() {
    const ks = Object.keys(g.level.items || {}).filter((k) => g.level.items[k] > 0);
    inv.innerHTML = ks.length ? ks.map((k, i) => `<button type="button" data-k="${k}" aria-pressed="${g.sel === k}" title="${esc(KINDS[k])}: клавиша ${i + 1}" aria-label="${esc(KINDS[k])}: осталось ${left(k)}"><span class="ic">${iconOf(k, 2)}</span><span>${esc(KINDS[k])}</span><b>${left(k)}</b></button>`).join('')
      : '<span class="lg-msg">Здесь ничего ставить не нужно — просто пусти Васяна</span>';
    const busy = !!g.run;
    inv.querySelectorAll('button').forEach((x) => { x.disabled = busy; });
    clearBtn.disabled = busy || !g.place.length;
    runBtn.textContent = busy ? 'Стоп' : 'Пустить Васяна';
    // у уровня кампании — после трёх неудач здесь; у задачи дня подсказку присылает сервер, когда неудач уже три
    const fails = g.fails[g.level.id] || 0;
    hintBtn.hidden = !(hintSol().length && (g.tab === 'day' || fails >= 3));
    hintBtn.disabled = busy;
    speedBtn.textContent = g.speed + '×';
  }
  function msg(text, kind) { msgEl.textContent = text || ''; msgEl.className = 'lg-msg' + (kind ? ' ' + kind : ''); }
  function paintSide() {
    // задача дня
    const d = g.day, t = X.token(), dayEl = $('lgDay');
    const mine = d && d.mine;
    const tries = mine ? mine.tries : g.guestTries;
    dayEl.innerHTML = `<span><span>Задача №${g.dayN || dayPuzzle().n}</span> · <span>${mine && mine.solved ? 'решена' : 'не решена'}</span></span><span><span>Попыток:</span> <b>${tries}</b>${mine && mine.solved ? ` · <span>вещей:</span> <b>${mine.items}</b> · <span>время:</span> <b>${X.mmss(mine.ms / 1000)}</b>` : ''}</span>`;
    $('lgGuest').hidden = !!t;
    const list = (d && d.board) || [];
    const boardEl = $('lgBoard');
    boardEl.innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}<small>${x.solved ? `<span>решил с ${x.tries}-й попытки</span> · ${X.mmss(x.ms / 1000)}` : `<span>пока не решил, попыток: ${x.tries}</span>`}</small></span><b class="pts">${x.solved ? '✓' : '·'}</b></li>`).join('');
    boardEl.hidden = !list.length;
    $('lgNoFriends').hidden = !t || !d || !!d.friends;
    // уровни
    $('lgLevels').innerHTML = LV.LEVELS.map((L, i) => `<button type="button" class="lg-lv" data-lv="${i}"${unlocked(i) ? '' : ' disabled'}${g.tab === 'lv' && g.lvIdx === i ? ' aria-current="true"' : ''} title="${esc(L.name)}"><b>${i + 1}</b><span class="lg-stars">${starsHTML(bestStars(L.id))}</span></button>`).join('');
  }

  // ---------- поле ----------
  const cellAt = (e) => { const r = cv.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / (r.width || 1) * g.p.w), y = Math.floor((e.clientY - r.top) / (r.height || 1) * g.p.h); return x >= 0 && y >= 0 && x < g.p.w && y < g.p.h ? y * g.p.w + x : -1; };
  function toggle(i) {
    if (g.run || i < 0) return;
    const at = g.place.findIndex((q) => q.i === i);
    g.trail = []; g.after = null;
    if (at >= 0) { g.place.splice(at, 1); snd('skip'); msg(''); }
    else if (!E.free(g.p, i)) { msg('Сюда ничего не поставить: только на пустой пол', 'bad'); snd('bad', 1.4); }
    else if (!g.sel) msg('Выбери вещь внизу');
    else if (left(g.sel) <= 0) { msg(`${KINDS[g.sel]} — больше нет`, 'bad'); }
    else { g.place.push({ i, k: g.sel }); snd('tap'); msg(''); if (g.hint === i) g.hint = -1; }
    paintInv();
    draw();
  }
  // мышью — сразу по нажатию; пальцем и пером — по click: касание, с которого началась прокрутка страницы, вещь не ставит
  let byMouse = false;
  const tapCell = (e) => { const i = cellAt(e); if (i >= 0) { g.cursor = -1; toggle(i); } };
  cv.addEventListener('pointerdown', (e) => { byMouse = e.pointerType === 'mouse'; if (byMouse && e.button === 0) tapCell(e); });
  cv.addEventListener('click', (e) => { if (!byMouse) tapCell(e); });
  cv.tabIndex = 0;
  cv.addEventListener('keydown', (e) => {
    if (!g.p) return;
    const w = g.p.w, h = g.p.h;
    const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -w, ArrowDown: w }[e.key];
    if (mv) { e.preventDefault(); if (g.cursor < 0) g.cursor = g.p.start.i; const n = g.cursor + mv; if (n >= 0 && n < w * h && !(Math.abs(mv) === 1 && Math.floor(n / w) !== Math.floor(g.cursor / w))) g.cursor = n; draw(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && g.cursor >= 0) { e.preventDefault(); toggle(g.cursor); }
  });
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, select'))) return;
    const ks = Object.keys((g.level && g.level.items) || {}).filter((k) => g.level.items[k] > 0);
    if (/^[1-4]$/.test(e.key) && ks[+e.key - 1] && !g.run) { g.sel = ks[+e.key - 1]; paintInv(); }
    else if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); run(); }
  });
  inv.addEventListener('click', (e) => { const x = e.target.closest('[data-k]'); if (!x || g.run) return; g.sel = x.dataset.k; snd('tap'); paintInv(); });
  clearBtn.addEventListener('click', () => { if (g.run) return; g.place = []; g.trail = []; g.after = null; msg(''); paintInv(); draw(); });
  speedBtn.addEventListener('click', () => { g.speed = g.speed === 1 ? 2 : g.speed === 2 ? 4 : 1; paintInv(); });
  hintBtn.addEventListener('click', () => {
    const s = hintSol();
    const next = s.find((q) => !g.place.some((p) => p.i === q.i && p.k === q.k));
    if (!next) { msg('Подсказка уже на поле'); return; }
    g.hint = next.i; g.sel = next.k;
    msg(`Подсказка: ${KINDS[next.k]} — на мигающую клетку`);
    paintInv(); draw();
  });
  $('lgTabDay').addEventListener('click', () => { if (!g.run) { openDay(); } });
  $('lgTabLv').addEventListener('click', () => { if (!g.run) { let i = LV.LEVELS.findIndex((L) => !bestStars(L.id)); if (i < 0) i = 0; openLevel(Math.max(0, i)); } });
  $('lgLevels').addEventListener('click', (e) => { const x = e.target.closest('[data-lv]'); if (x && !x.disabled && !g.run) { openLevel(+x.dataset.lv); frame.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); } });

  // ---------- прогон ----------
  runBtn.addEventListener('click', () => (g.run ? stop() : run()));
  function run() {
    if (g.run || !g.level) return;
    const res = E.simulate(g.level, g.place);
    if (res.why === 'bad') { msg(res.error, 'bad'); return; }
    // живой мир для показа: что съедено, где коробки, какие клетки стали мостиком
    const p = g.p;
    g.run = { res, k: 0, t: 0, from: p.start.i, d: p.start.d, food: new Set(p.food), fish: new Set([...p.fish, ...g.place.filter((q) => q.k === 'r').map((q) => q.i)]),
      boxes: new Set([...p.boxes, ...g.place.filter((q) => q.k === 'X').map((q) => q.i)]), sunk: new Set(), ev: '', trail: [p.start.i], hearts: 0 };
    g.trail = []; g.hint = -1; g.cursor = -1; g.after = null;
    over.hidden = true;
    msg('');
    snd('tap');
    paintInv();
    loop.run(60);
  }
  function stop() { if (!g.run) return; g.run = null; msg('Остановил. Переставь вещи и пусти снова'); paintInv(); draw(); }
  const STEP = 0.24;
  function tick(dt) {
    const r = g.run;
    if (r) {
      r.t += dt * g.speed / STEP;
      while (g.run && r.t >= 1) { r.t -= 1; apply(r); }
    }
    draw();
  }
  function apply(r) {
    const f = r.res.frames[r.k];
    if (!f) { finish(r); return; }
    if (f.push) { r.boxes.delete(f.push.from); if (f.push.sink) { r.sunk.add(f.push.to); snd('skip', 0.8); } else r.boxes.add(f.push.to); }
    if (f.eat === 'food') { r.food.delete(f.i); snd('coin'); }
    if (f.eat === 'fish') { r.fish.delete(f.i); snd('coin', 1.2); }
    if (f.ev === 'scare') snd('bad', 1.3);
    r.from = r.k ? r.res.frames[r.k - 1].i : g.p.start.i;
    r.ev = f.ev;
    r.trail.push(f.i);
    r.k++;
    if (f.ev === 'win' || f.ev === 'loop' || f.ev === 'long' || r.k >= r.res.frames.length) finish(r);
  }
  async function finish(r) {
    if (g.run !== r) return;
    const ok = r.res.ok, L = g.level, n = g.place.length;
    g.run = null; g.after = r;
    if (!ok) {
      g.trail = r.trail;
      g.fails[L.id] = (g.fails[L.id] || 0) + 1;
      msg(r.res.why === 'loop' ? 'Васян ходит по кругу — до лежанки так не дойти. Следы показывают, где он был' : 'Васян устал бродить — переставь вещи', 'bad');
      snd('lose');
    } else {
      snd('win');
      g.hearts = 1.2;
    }
    paintInv();
    const cur = () => g.after === r; // всё ещё этот прогон на экране: не переставляли вещи, не пускали снова, не ушли на другой уровень
    if (g.tab === 'day') await saveDay(ok, n, cur);
    else if (ok) await saveLevel(n, cur);
    paintTop(); paintSide(); paintInv(); // paintInv — после ответа: с ним может прийти подсказка к задаче дня
    if (g.run) return;
    draw();
    loop.run(20);
  }
  async function saveDay(ok, n, cur) {
    const day = g.dayKey || today();
    const st = store.day[day] || (store.day[day] = { at: Date.now(), tries: 0 });
    if (!(g.day && g.day.mine && g.day.mine.solved)) { st.tries = (st.tries || 0) + 1; g.guestTries = st.tries; }
    keep();
    const stars = starsOf(n, g.level.par);
    if (ok) showWin(stars, 'day');
    const t = X.token();
    if (!t) { if (ok) msg('Решено! Войди, чтобы решение сохранилось и пошло в список друзей', 'good'); return; }
    try {
      const d = await X.api('POST', '/games/logic/try', { day, place: g.place.slice(), ms: Math.max(0, Date.now() - (st.at || Date.now())) });
      if (X.token() !== t) return; // пока шёл запрос, вошли под другим аккаунтом — ответ не его
      g.day = d; g.levels = d.levels || g.levels;
      if (ok && cur()) msg(d.already ? 'Решено (засчитана первая победа сегодня)' : `Решено с ${d.mine.tries}-й попытки${d.xp ? ` · +${d.xp} опыта` : ''}`, 'good');
    } catch (e) { if (cur()) msg(e.message, 'bad'); }
  }
  async function saveLevel(n, cur) {
    const L = g.level, stars = starsOf(n, L.par);
    store.stars[L.id] = Math.max(+store.stars[L.id] || 0, stars);
    keep();
    showWin(stars, 'lv');
    const t = X.token();
    if (!t) return;
    try {
      const d = await X.api('POST', '/games/logic/level', { id: L.id, place: g.place.slice() });
      if (X.token() !== t) return;
      g.levels = d.levels || g.levels; g.day = d;
      if (d.xp && cur()) msg(`Уровень пройден · +${d.xp} опыта`, 'good');
    } catch (e) { if (cur()) msg(e.message, 'bad'); }
  }
  function showWin(stars, kind) {
    const last = kind === 'lv' && g.lvIdx >= LV.LEVELS.length - 1;
    over.innerHTML = `<div class="cg-card"><p class="cg-o-title rec">Ура!</p><p class="lg-stars" role="img" aria-label="Звёзд: ${stars}">${starsHTML(stars)}</p>
      <p class="cg-o-text">${stars < 3 ? `<span>Можно обойтись меньшим числом вещей: ${g.level.par}</span>` : '<span>Меньшим числом вещей не решить</span>'}</p>
      <div class="cg-o-acts">${kind === 'lv' && !last ? '<button type="button" class="btn primary" data-act="next">Дальше</button>' : ''}<button type="button" class="btn ${kind === 'lv' && !last ? 'ghost' : 'primary'}" data-act="close">Ещё раз</button></div></div>`;
    over.hidden = false;
    setTimeout(() => { const bt = over.querySelector('.btn.primary'); if (bt && !over.hidden) bt.focus({ preventScroll: true }); }, 400);
  }
  over.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'next') openLevel(g.lvIdx + 1);
    else { over.hidden = true; draw(); }
  });

  // ---------- рисунок ----------
  const fitBoard = () => {
    if (!g.p) return;
    const W = g.p.w * T, H = g.p.h * T, dpr = devicePixelRatio || 1, cw = box.clientWidth || 320;
    const maxH = Math.max(160, Math.min(innerHeight * 0.62, innerHeight - 180));
    const k = Math.max(1, Math.min(Math.floor(cw * dpr / W + 1e-6), Math.floor(maxH * dpr / H + 1e-6)));
    cv.width = W * k; cv.height = H * k;
    frame.style.aspectRatio = 'auto';
    frame.style.width = W * k / dpr + 'px';
    frame.style.height = H * k / dpr + 'px';
    draw();
  };
  let fitT = 0;
  const fit = () => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 30); fitBoard(); };
  if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 40); }).observe(box);
  addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 40); });
  let clock = 0;
  const put = (s, cx, cy) => b.drawImage(s.cv, Math.round(cx - s.cx), Math.round(cy - s.cy));
  function drawTile(t, x, y, i, sunk) {
    const px = x * T, py = y * T;
    if (t === '#') {
      b.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.26)); b.fillRect(px, py, T, T);
      b.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.38));
      b.fillRect(px, py + 7, T, 1); b.fillRect(px + 7, py, 1, 7); b.fillRect(px + 3, py + 8, 1, 8); b.fillRect(px + 12, py + 8, 1, 8);
      return;
    }
    b.fillStyle = X.rgb(C.bg); b.fillRect(px, py, T, T);
    b.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.07)); b.fillRect(px, py, T, 1); b.fillRect(px, py, 1, T);
    if (sunk) { b.fillStyle = '#A8693A'; b.fillRect(px + 2, py + 2, T - 4, T - 4); b.fillStyle = '#6E472C'; b.fillRect(px + 2, py + 5, T - 4, 1); b.fillRect(px + 2, py + 10, T - 4, 1); return; }
    if (t === '~') {
      b.fillStyle = '#2F6FBF'; b.fillRect(px, py, T, T);
      b.fillStyle = '#4FA3F7'; b.fillRect(px + 1, py + 1, T - 2, T - 2);
      b.fillStyle = '#D4EDFC';
      const o = calm ? 0 : Math.floor(clock * 4 + i) % 4;
      for (const yy of [4, 10]) b.fillRect(px + 2 + o * 2, py + yy, 4, 1);
    } else if (t === '=') {
      b.fillStyle = 'rgba(79,163,247,.35)'; b.fillRect(px + 1, py + 1, T - 2, T - 2);
      b.fillStyle = 'rgba(255,255,255,.8)'; b.fillRect(px + 3, py + 4, 3, 1); b.fillRect(px + 9, py + 10, 3, 1);
    } else if (t === 'B') put(S.B, px + T / 2, py + T / 2 + 1);
  }
  function draw() {
    if (!C) colors();
    if (!g.p || !S) { ctx.clearRect(0, 0, cv.width, cv.height); return; }
    const p = g.p, r = g.run || g.after;
    const food = r ? r.food : p.food, boxes = r ? r.boxes : new Set([...p.boxes, ...g.place.filter((q) => q.k === 'X').map((q) => q.i)]);
    const fish = r ? r.fish : new Set([...p.fish, ...g.place.filter((q) => q.k === 'r').map((q) => q.i)]);
    const cukes = new Set([...p.cukes, ...g.place.filter((q) => q.k === 'c').map((q) => q.i)]), yarns = new Set([...p.yarns, ...g.place.filter((q) => q.k === 'y').map((q) => q.i)]);
    const sunk = r ? r.sunk : new Set();
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x; drawTile(p.tiles[i], x, y, i, sunk.has(i)); }
    // следы последнего прогона
    if (g.trail.length) { b.fillStyle = X.rgb(C.accent, 0.35); for (const i of g.trail) b.fillRect((i % p.w) * T + 7, Math.floor(i / p.w) * T + 7, 2, 2); }
    const placed = new Set(g.place.map((q) => q.i));
    const item = (set, s) => { for (const i of set) { const cx = (i % p.w) * T + T / 2, cy = Math.floor(i / p.w) * T + T / 2; put(s, cx, cy); if (placed.has(i) && !g.run && !g.after) { b.strokeStyle = X.rgb(C.accent, 0.7); b.lineWidth = 1; b.strokeRect((i % p.w) * T + 0.5, Math.floor(i / p.w) * T + 0.5, T - 1, T - 1); } } };
    item(yarns, S.y); item(food, S.f); item(fish, S.r); item(cukes, S.c); item(boxes, S.X);
    // подсказка: мигающая рамка
    if (g.hint >= 0 && (calm || Math.floor(clock * 3) % 2)) { b.strokeStyle = X.rgb(C.mid); b.lineWidth = 1; b.strokeRect((g.hint % p.w) * T + 0.5, Math.floor(g.hint / p.w) * T + 0.5, T - 1, T - 1); }
    if (g.cursor >= 0) { b.strokeStyle = X.rgb(C.accent); b.setLineDash([2, 2]); b.strokeRect((g.cursor % p.w) * T + 0.5, Math.floor(g.cursor / p.w) * T + 0.5, T - 1, T - 1); b.setLineDash([]); }
    // Васян: между клетками — плавно (на мокром быстрее не надо — ход тот же); куда смотрит — стрелка
    let ci = p.start.i, cd = p.start.d, t = 1, ev = '';
    if (r) { const f = r.res.frames[r.k - 1]; ci = f ? f.i : p.start.i; cd = f ? f.d : p.start.d; t = g.run ? Math.min(1, r.t) : 1; ev = r.ev; }
    const fx = r ? r.from : ci;
    const x0 = (fx % p.w) * T + T / 2, y0 = Math.floor(fx / p.w) * T + T / 2, x1 = (ci % p.w) * T + T / 2, y1 = Math.floor(ci / p.w) * T + T / 2;
    const k = calm || !g.run ? 1 : Math.min(1, t * 1.6);
    const cx = x0 + (x1 - x0) * k, cy = y0 + (y1 - y0) * k;
    const face = cd === 3 ? 1 : cd === 1 ? 0 : (g.face || 0);
    if (cd === 1 || cd === 3) g.face = face;
    const frameName = ev === 'scare' ? 'scared' : ev === 'win' ? 'jump' : g.run && (ev === 'move' || ev === 'slide') ? (Math.floor(clock * 8) % 2 ? 'walkA' : 'walkB') : clock % 3 < 0.15 ? 'blink' : 'sit';
    const s = S.cat[frameName][face];
    b.drawImage(s.cv, Math.round(cx - s.cx), Math.round(cy + T / 2 - 1 - s.y1 - 1));
    // стрелка взгляда
    b.fillStyle = X.rgb(C.accent);
    const ax = Math.round(cx + [0, 9, 0, -9][cd]), ay = Math.round(cy - 2 + [-10, 0, 8, 0][cd]);
    const tri = [[[0, -2], [-2, 0], [-1, 0], [0, -1], [1, 0], [2, 0]], [[2, 0], [0, -2], [0, -1], [1, 0], [0, 1], [0, 2]], [[0, 2], [-2, 0], [-1, 0], [0, 1], [1, 0], [2, 0]], [[-2, 0], [0, -2], [0, -1], [-1, 0], [0, 1], [0, 2]]][cd];
    for (const [dx, dy] of tri) b.fillRect(ax + dx, ay + dy, 1, 1);
    b.fillRect(ax, ay, 1, 1);
    if (ev === 'scare' && r) { b.fillStyle = X.rgb(C.bad); b.fillRect(Math.round(cx), Math.round(cy - 14), 1, 3); b.fillRect(Math.round(cx), Math.round(cy - 10), 1, 1); }
    if (g.hearts > 0) for (let h = 0; h < 3; h++) put(S.heart, cx - 6 + h * 6, cy - 12 - (calm ? 0 : Math.round((1.2 - g.hearts) * 8)) - h);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
  }
  const loop = X.looper((dt) => {
    clock += dt;
    if (g.hearts > 0) g.hearts = Math.max(0, g.hearts - dt);
    if (g.run) tick(dt); else draw();
  });

  // ---------- сервер ----------
  let seenToken = null;
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    seenToken = t;
    g.day = null; g.levels = {};
    if (t) X.api('GET', '/games/logic/day').then((d) => { if (X.token() !== t) return; g.day = d; g.levels = d.levels || {}; paintTop(); paintSide(); if (g.level && !g.run) paintInv(); }).catch(() => {});
    paintSide();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });
  const recolor = () => { colors(); draw(); };
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui', 'class'] });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  if (dark.addEventListener) dark.addEventListener('change', recolor);
  document.addEventListener('casualhub:ui', () => setTimeout(recolor, 80));

  // ---------- запуск ----------
  colors();
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => {
    if (!ready()) { msg('Не загрузился котик. Обнови страницу', 'bad'); return; }
    sprites();
    document.querySelectorAll('[data-spr]').forEach((el) => {
      const n = el.dataset.spr;
      el.innerHTML = n === 'wall' || n === 'wet' ? X.toSvg(X.fromRows(ART[n], { ...PAL, k: '#5E6573', b: '#4FA3F7', s: '#D4EDFC' }), 4) : iconOf({ kibble: 'f', cuke: 'c', box: 'X', yarn: 'y', fish: 'r' }[n] || n, 2);
    });
    openDay();
    auth();
    loop.run(20);
  });
})();
