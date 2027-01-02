/* Казуал Хаб: «Логика Васяна» — головоломка на холсте (/games/logic/; правила — engine.js, уровни и задачи дня —
   levels.js, сервер — functions/_lib/game-logic.js, пиксельный набор — /games/pix.js). Игрок выбирает вещь из запаса
   (огурец, коробка, клубок, рыбка) и ставит её на пустой пол, поставленную — убирает нажатием; «Пустить Васяна» —
   прогон в движке, а на поле — по ходу: шаги, развороты, толчки, мостики, скольжение. Не вышло — видно, где он ходил
   (следы), после нескольких неудач открывается подсказка (сколько их нужно — по сложности; вещи решения по одной; к
   задаче дня её присылает сервер и только вошедшему — решений задач дня в коде страницы нет). Вышло — звёзды (вещей
   не больше par — три).
   Вкладки: «Задача дня» (одна на всех, номер — с LAUNCH; каждая попытка уходит на сервер, он прогоняет её сам; время —
   с первого открытия задачи сегодня) и «Уровни» (кампания по порядку: следующий открывается, когда пройден предыдущий;
   звёзды — с сервера и из этого браузера, casualhub.logic.v1). Управление и с клавиатуры: стрелки — по клеткам, Enter
   или пробел — поставить или убрать, 1–4 — выбрать вещь, R — пустить. Слов на холсте нет.
   Сложность (/games/diff.js, выбор помнится; правила — LV.DIFF в levels.js): когда открывается подсказка и сколько в ней
   вещей, остаются ли следы, сколько попыток у задачи дня. У задачи дня сложность закрывается с первой попытки (сервер
   помнит её, у гостя — этот браузер), у уровней — меняется когда угодно. Попытка задачи дня тратится, как только Васян
   пошёл: «Стоп» тогда не отменяет её, а сразу показывает итог (иначе путь можно было бы подсмотреть без попытки). */
(() => {
  const U = window.CasualUtil || {}, E = window.CasualLogicEngine, LV = window.CasualLogicLevels, X = window.CasualPix;
  const CD = window.CasualDiff || null; // без /games/diff.js — «Дефолтный», выбора нет
  const $ = (id) => document.getElementById(id);
  const cv = $('lgCanvas'), frame = $('lgFrame'), box = $('lgBox'), over = $('lgOver');
  if (!cv || !E || !LV || !X) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const KEY = 'casualhub.logic.v1'; // { stars: { id: 0–3 }, day: { [день]: { at, tries, solved?, diff? } } } (solved и diff — у гостя)
  const store = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } })();
  store.stars = store.stars || {}; store.day = store.day || {};
  store.hinted = store.hinted || {}; // на каких уровнях брали подсказку: опыт за них вдвое меньше
  // другая вкладка могла решить больше: лучшие звёзды того же аккаунта не затираем
  const mergeStars = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.owner === store.owner) Object.entries(o.stars || {}).forEach(([k, v]) => { store.stars[k] = Math.max(+store.stars[k] || 0, +v || 0); }); } catch (e) {} };
  const keep = () => { try { mergeStars(); const days = Object.keys(store.day).sort().slice(-7); store.day = Object.fromEntries(days.map((d) => [d, store.day[d]])); localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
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
  // diff — выбранная сложность (для уровней и для задачи дня до первой попытки); pend — сложность задачи дня, отправленная
  // с первой попыткой, пока сервер не ответил; srv — день сервера при этом дне устройства (часы устройства могут врать)
  const g = { tab: 'day', level: null, p: null, place: [], sel: '', run: null, cursor: -1, trail: [], hint: -1, fails: {}, speed: 1, day: null, dayN: 0, levels: {}, guestTries: 0,
    diff: CD ? CD.get('logic') : 1, pend: null, srv: null };
  const today = () => X.kyivDay();
  const dayNumber = (day) => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(LV.LAUNCH + 'T00:00:00Z')) / 864e5) + 1;
  const dayPuzzle = (day = today()) => { const n = dayNumber(day), L = LV.DAILY; return { n, level: L[(((n - 1) % L.length) + L.length) % L.length] }; };
  const starsOf = (n, par) => (n <= par ? 3 : n === par + 1 ? 2 : 1);
  const starsHTML = (k, max = 3) => Array.from({ length: max }, (_, i) => `<i class="${i < k ? 'on' : ''}"></i>`).join('');
  const bestStars = (id) => Math.max(+store.stars[id] || 0, +g.levels[id] || 0);
  const unlocked = (idx) => idx === 0 || bestStars(LV.LEVELS[idx - 1].id) > 0;

  // задача дня с сервера — только если она про тот день, что открыт на странице (после полуночи там уже другой)
  const dayState = () => (g.day && g.day.day === g.dayKey ? g.day : null);
  const dayMine = () => { const d = dayState(); return d && d.mine ? d.mine : null; };
  const dayLocal = () => store.day[g.dayKey] || null;
  // сложность задачи дня закрывается с первой попытки: у вошедшего её помнит сервер (пока он не ответил — отправленная),
  // у гостя — этот браузер. null — попыток ещё не было, сложность можно выбрать
  function dayLock() {
    if (X.token()) {
      const m = dayMine();
      if (m && m.tries > 0) return Number.isInteger(m.diff) ? m.diff : 1;
      return g.pend && g.pend.day === g.dayKey ? g.pend.diff : null;
    }
    const st = dayLocal();
    return st && st.tries > 0 ? (Number.isInteger(st.diff) ? st.diff : 1) : null;
  }
  const dayDiff = () => { const k = dayLock(); return k != null ? k : g.diff; };
  const curDiff = () => (g.tab === 'day' ? dayDiff() : g.diff);
  const rules = () => LV.DIFF[curDiff()] || LV.DIFF[1];
  const daySolved = () => { if (X.token()) { const m = dayMine(); return !!(m && m.solved); } const st = dayLocal(); return !!(st && st.solved); };
  // попытки задачи дня кончились («Хардкорщик»): у вошедшего — по ответу сервера, у гостя — по этому браузеру
  function dayOut() {
    const D = LV.DIFF[dayDiff()];
    if (!D || !D.tries) return false;
    if (X.token()) { const m = dayMine(); return !!(m && !m.solved && (m.out || m.tries >= D.tries)); }
    const st = dayLocal();
    return !!(st && !st.solved && (st.tries || 0) >= D.tries);
  }

  function setLevel(L) {
    g.level = L; g.p = E.parse(L); g.place = []; g.run = null; g.after = null; g.trail = []; g.hint = -1; g.cursor = -1;
    g.sel = Object.keys(L.items || {}).find((k) => L.items[k] > 0) || '';
    buf.width = g.p.w * T; buf.height = g.p.h * T;
    over.hidden = true;
    msg('');
    fit();
    paintTop(); paintInv(); paintSide(); // paintSide рисует и выбор сложности
    draw();
  }
  // задача дня: день — по часам устройства, а у вошедшего — по серверу, пока на устройстве тот же день, что был при его
  // ответе (часы устройства спешат или отстают — иначе задача была бы не та, и попытки сервер отклонял бы)
  function openDay(day) {
    g.tab = 'day';
    const local = today();
    const key = day || (g.srv && g.srv.local === local && X.token() ? g.srv.day : local);
    const { n, level } = dayPuzzle(key);
    g.dayN = n; g.dayKey = key;
    const st = store.day[g.dayKey] || (store.day[g.dayKey] = { at: Date.now(), tries: 0 });
    keep();
    g.guestTries = st.tries || 0;
    setLevel(level);
    // ответ сервера — про другой день (страница пережила полночь): спросить заново
    if (X.token() && g.day && g.day.day !== g.dayKey) loadDay();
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
    if ($('lgMap')) $('lgMap').hidden = g.tab !== 'lv';
    if (g.tab === 'day') {
      nameEl.innerHTML = `<span>Задача №${g.dayN}</span>`;
      const m = dayMine(), solved = !!(m && m.solved);
      starsEl.innerHTML = solved ? starsHTML(starsOf(m.items, g.level.par)) : '';
      if (solved) starsEl.setAttribute('aria-label', 'Решено'); else starsEl.removeAttribute('aria-label');
    } else {
      const L = g.level, s = bestStars(L.id);
      nameEl.innerHTML = `<span>${g.lvIdx + 1}.</span> <span>${esc(L.name)}</span>`;
      starsEl.innerHTML = starsHTML(s);
      starsEl.setAttribute('aria-label', 'Звёзд: ' + s);
    }
  }
  const left = (k) => ((g.level.items || {})[k] || 0) - g.place.filter((q) => q.k === k).length;
  // решение для подсказки: у уровня кампании — своё (levels.js; на «Сложном» — только первая вещь); у задачи дня решения
  // на странице нет — его (или его часть) присылает сервер (g.day.hint), когда неудач столько, сколько велит сложность,
  // и только для той задачи, что открыта на странице
  function hintSol() {
    if (g.tab === 'day') { const d = dayState(); return (d && d.hint) || []; }
    const D = rules(), s = g.level.sol || [];
    return D.items ? s.slice(0, D.items) : s;
  }
  function paintInv() {
    const ks = Object.keys(g.level.items || {}).filter((k) => g.level.items[k] > 0);
    inv.innerHTML = ks.length ? ks.map((k, i) => `<button type="button" data-k="${k}" aria-pressed="${g.sel === k}" title="${esc(KINDS[k])}: клавиша ${i + 1}" aria-label="${esc(KINDS[k])}: осталось ${left(k)}"><span class="ic">${iconOf(k, 2)}</span><span>${esc(KINDS[k])}</span><b>${left(k)}</b></button>`).join('')
      : '<span class="lg-msg">Здесь ничего ставить не нужно — просто пусти Васяна</span>';
    const busy = !!g.run;
    inv.querySelectorAll('button').forEach((x) => { x.disabled = busy; });
    clearBtn.disabled = busy || !g.place.length;
    // у задачи дня попытка уже потрачена, пока Васян идёт: кнопка не отменяет её, а сразу показывает итог
    runBtn.textContent = busy ? (g.run.save ? 'Сразу итог' : 'Стоп') : 'Пустить Васяна';
    // у уровня кампании — после стольких неудач здесь, сколько велит сложность (на «Жестоком» и «Хардкорщике» — никогда);
    // у задачи дня подсказку присылает сервер, когда неудач уже достаточно
    const D = rules(), fails = g.fails[g.level.id] || 0;
    hintBtn.hidden = !(g.tab === 'day' ? (dayState() || {}).hintReady || hintSol().length : hintSol().length && D.hint > 0 && fails >= D.hint);
    hintBtn.disabled = busy;
    // цена видна до нажатия; уже взятую второй раз не «берут»
    const taken = g.tab === 'day' ? !!(dayState() || {}).hint : !!store.hinted[g.level.id];
    hintBtn.textContent = taken ? 'Подсказка' : 'Подсказка за половину опыта';
    speedBtn.textContent = g.speed + '×';
    paintDiffLock();
  }
  function msg(text, kind) { msgEl.textContent = text || ''; msgEl.className = 'lg-msg' + (kind ? ' ' + kind : ''); }
  const dname = (i) => (CD ? CD.name(i) : '');
  function paintSide() {
    // задача дня (с сервера — только про открытый день; у гостя — этот браузер)
    const d = dayState(), t = X.token(), dayEl = $('lgDay');
    const mine = d && d.mine;
    const tries = mine ? mine.tries : g.guestTries, solved = daySolved();
    const D = LV.DIFF[dayDiff()], lock = dayLock();
    // на «Хардкорщике» попыток — «1 из 3»; сложность — когда уже выбрана первой попыткой
    const triesTxt = D && D.tries ? `<b>${tries} из ${D.tries}</b>` : `<b>${tries}</b>`;
    dayEl.innerHTML = `<span><span>Задача №${g.dayN || dayPuzzle().n}</span> · <span>${solved ? 'решена' : 'не решена'}</span>${CD && lock != null ? ` · <span>${esc(dname(lock))}</span>` : ''}</span><span><span>Попыток:</span> ${triesTxt}${mine && mine.solved ? ` · <span>вещей:</span> <b>${mine.items}</b> · <span>время:</span> <b>${X.mmss(mine.ms / 1000)}</b>` : ''}</span>${dayOut() ? '<span class="lg-out">Попытки кончились — новая задача завтра</span>' : ''}`;
    $('lgGuest').hidden = !!t;
    const list = (d && d.board) || [];
    const boardEl = $('lgBoard');
    // у каждого — сложность, на которой он решал («Казуальный» в список не попадает)
    boardEl.innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}<small>${x.solved ? `<span>решил с ${x.tries}-й попытки</span> · ${X.mmss(x.ms / 1000)}` : `<span>пока не решил, попыток: ${x.tries}</span>`}${CD ? ` · <span>${esc(dname(Number.isInteger(x.diff) ? x.diff : 1))}</span>` : ''}</small></span><b class="pts">${x.solved ? '✓' : '·'}</b></li>`).join('');
    boardEl.hidden = !list.length;
    $('lgNoFriends').hidden = !t || !g.day || !!g.day.friends;
    // уровни
    $('lgLevels').innerHTML = LV.LEVELS.map((L, i) => `<button type="button" class="lg-lv" data-lv="${i}"${unlocked(i) ? '' : ' disabled'}${g.tab === 'lv' && g.lvIdx === i ? ' aria-current="true"' : ''} title="${esc(L.name)}"><b>${i + 1}</b><span class="lg-stars">${starsHTML(bestStars(L.id))}</span></button>`).join('');
    paintDiff();
  }

  // ---------- сложность ----------
  // описания уровней — по LV.DIFF (сверяет tests/game-logic.test.mjs)
  const DESC = ['Подсказка — после первой неудачи', 'Подсказка — после трёх неудач', 'Подсказка — одна вещь и только после пяти неудач',
    'Ни подсказки, ни следов после неудачи', 'Ни подсказки, ни следов, а у задачи дня — три попытки'];
  const diffEl = $('lgDiff'), diffBox = $('lgDiffBox');
  // выбор: у задачи дня после первой попытки — закрыт (видна только своя), у уровней — открыт
  function paintDiff() {
    if (!CD || !diffEl || !diffBox) { if (diffEl) diffEl.hidden = true; return; }
    const cur = curDiff(), lock = g.tab === 'day' && dayLock() != null;
    $('lgDiffName').textContent = CD.name(cur);
    $('lgDiffDesc').textContent = DESC[cur] || '';
    const a = document.activeElement, back = a && diffBox.contains(a) && a.dataset.diff != null ? a.dataset.diff : null;
    diffBox.innerHTML = CD.html(cur, DESC, { noScore: true, lock }) + CD.note(cur)
      + (lock ? '<p class="cd-note">Сложность задачи дня выбирается до первой попытки — до завтра она не меняется</p>' : '');
    paintDiffLock();
    if (back != null) { const f = diffBox.querySelector(`[data-diff="${back}"]`); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }
  // пока Васян идёт, сложность не меняется
  function paintDiffLock() {
    if (!diffBox) return;
    const lock = g.tab === 'day' && dayLock() != null, cur = curDiff();
    diffBox.querySelectorAll('[data-diff]').forEach((b) => { b.disabled = !!g.run || (lock && +b.dataset.diff !== cur); });
  }
  if (diffBox) diffBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-diff]');
    if (!b || b.disabled || g.run || !CD) return;
    if (g.tab === 'day' && dayLock() != null) return;
    g.diff = +b.dataset.diff; CD.set('logic', g.diff);
    // без следов или подсказки на новой сложности — прежних следов и мигающей клетки тоже нет
    if (!rules().trail) g.trail = [];
    if (!rules().hint) g.hint = -1;
    snd('tap');
    paintInv(); paintSide(); draw(); // paintSide рисует и выбор сложности
  });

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
    // зажатая R (автоповтор) не пускает Васяна снова, как только он остановился: у задачи дня это была бы ещё одна попытка
    else if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); if (!e.repeat) run(); }
  });
  inv.addEventListener('click', (e) => { const x = e.target.closest('[data-k]'); if (!x || g.run) return; g.sel = x.dataset.k; snd('tap'); paintInv(); });
  clearBtn.addEventListener('click', () => { if (g.run) return; g.place = []; g.trail = []; g.after = null; msg(''); paintInv(); draw(); });
  speedBtn.addEventListener('click', () => { g.speed = g.speed === 1 ? 2 : g.speed === 2 ? 4 : 1; paintInv(); });
  hintBtn.addEventListener('click', async () => {
    if (g.tab === 'day' && !(dayState() || {}).hint) {
      // подсказку к задаче дня сервер отдаёт только по этой просьбе
      const t = X.token();
      hintBtn.disabled = true;
      try { const d = await X.api('POST', '/games/logic/hint', { day: g.dayKey }); if (X.token() !== t) return; gotDay(d); }
      catch (e) { msg(e.message || 'Не получилось. Попробуй ещё раз.'); return; }
      finally { hintBtn.disabled = false; }
      paintSide();
    } else if (g.tab !== 'day') { store.hinted[g.level.id] = 1; keep(); paintSide(); }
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
  // зажатый Enter на кнопке «нажимает» её раз за разом: пустить, «Сразу итог», снова пустить — у задачи дня так за секунду
  // уходили бы все попытки
  runBtn.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); });
  function run() {
    if (g.run || !g.level) return;
    const day = g.tab === 'day';
    // «Хардкорщик»: попытки задачи дня кончились — до завтра она закрыта
    if (day && dayOut()) { msg('Попытки задачи дня кончились. Завтра будет новая', 'bad'); snd('bad', 1.4); return; }
    const res = E.simulate(g.level, g.place);
    if (res.why === 'bad') { msg(res.error, 'bad'); return; }
    // живой мир для показа: что съедено, где коробки, какие клетки стали мостиком; diff — сложность этого прогона
    const p = g.p;
    g.run = { res, k: 0, t: 0, from: p.start.i, d: p.start.d, food: new Set(p.food), fish: new Set([...p.fish, ...g.place.filter((q) => q.k === 'r').map((q) => q.i)]),
      boxes: new Set([...p.boxes, ...g.place.filter((q) => q.k === 'X').map((q) => q.i)]), sunk: new Set(), ev: '', trail: [p.start.i], hearts: 0, diff: curDiff(), n: g.place.length };
    // попытка задачи дня тратится сразу, как только Васян пошёл: «Стоп» её уже не отменит (итог известен с первого шага —
    // иначе путь можно было бы подсмотреть и остановить без попытки)
    if (day) g.run.save = sendDay(res.ok, g.place.slice(), g.run.diff);
    g.trail = []; g.hint = -1; g.cursor = -1; g.after = null;
    over.hidden = true;
    msg('');
    snd('tap');
    paintInv();
    if (day) paintSide(); // попытки и закрытая сложность — сразу
    loop.run(60);
  }
  // уровень — остановить; задача дня — попытка уже ушла: сразу итог (дойти до конца без показа)
  function stop() {
    const r = g.run;
    if (!r) return;
    if (r.save) { r.quiet = true; while (g.run === r) apply(r); return; }
    g.run = null; msg('Остановил. Переставь вещи и пусти снова'); paintInv(); draw();
  }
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
    const s = r.quiet ? () => {} : snd;
    if (f.push) { r.boxes.delete(f.push.from); if (f.push.sink) { r.sunk.add(f.push.to); s('skip', 0.8); } else r.boxes.add(f.push.to); }
    if (f.eat === 'food') { r.food.delete(f.i); s('coin'); }
    if (f.eat === 'fish') { r.fish.delete(f.i); s('coin', 1.2); }
    if (f.ev === 'scare') s('bad', 1.3);
    r.from = r.k ? r.res.frames[r.k - 1].i : g.p.start.i;
    r.ev = f.ev;
    r.trail.push(f.i);
    r.k++;
    if (f.ev === 'win' || f.ev === 'loop' || f.ev === 'long' || r.k >= r.res.frames.length) finish(r);
  }
  async function finish(r) {
    if (g.run !== r) return;
    const ok = r.res.ok, L = g.level, n = r.n, D = LV.DIFF[r.diff] || LV.DIFF[1];
    g.run = null; g.after = r;
    if (!ok) {
      // следы — только если сложность их оставляет
      g.trail = D.trail ? r.trail : [];
      g.fails[L.id] = (g.fails[L.id] || 0) + 1;
      msg(r.res.why === 'loop' ? (D.trail ? 'Васян ходит по кругу — до лежанки так не дойти. Следы показывают, где он был' : 'Васян ходит по кругу — до лежанки так не дойти') : 'Васян устал бродить — переставь вещи', 'bad');
      snd('lose');
    } else {
      snd('win');
      g.hearts = 1.2;
    }
    paintInv();
    const cur = () => g.after === r; // всё ещё этот прогон на экране: не переставляли вещи, не пускали снова, не ушли на другой уровень
    if (r.save) await showDay(r, ok, n, cur);
    else if (ok) await saveLevel(n, cur, r.diff);
    paintTop(); paintSide(); paintInv(); // paintInv — после ответа: с ним может прийти подсказка к задаче дня
    if (g.run) return;
    draw();
    loop.run(20);
  }
  // попытка задачи дня: в этом браузере (у гостя — всё, что есть) и, у вошедшего, на сервер. Ответ — { d } (состояние с
  // сервера), { err } или null (гость; или пока шёл запрос, вошли под другим аккаунтом)
  function sendDay(ok, place, diff) {
    const day = g.dayKey || today();
    const st = store.day[day] || (store.day[day] = { at: Date.now(), tries: 0 });
    if (!daySolved()) {
      st.tries = (st.tries || 0) + 1; g.guestTries = st.tries;
      if (st.tries === 1 || !Number.isInteger(st.diff)) st.diff = diff;
      if (ok) st.solved = 1;
    }
    keep();
    const t = X.token();
    if (!t) return Promise.resolve(null);
    if (!(dayMine() && dayMine().tries > 0)) g.pend = { day, diff };
    return X.api('POST', '/games/logic/try', { day, place, ms: Math.max(0, Date.now() - (st.at || Date.now())), diff })
      .then((d) => (X.token() !== t ? null : (gotDay(d), { d })), (e) => {
        // задача дня сменилась (полночь, часы устройства) или попытки кончились — спросить сервер, что сейчас
        if (e.status === 409 && X.token() === t) loadDay();
        // первая попытка до сервера не дошла (нет связи, ошибка): сложность дня он не записал — на странице она тоже не
        // закрыта (иначе до перезагрузки оставалась бы отправленная, хотя попыток на сервере нет)
        else if (g.pend && g.pend.day === day && X.token() === t && !(dayMine() && dayMine().tries > 0)) g.pend = null;
        return { err: e };
      });
  }
  async function showDay(r, ok, n, cur) {
    if (ok) showWin(starsOf(n, g.level.par), 'day', r.diff);
    const res = await r.save;
    if (!X.token()) { if (ok && cur()) msg('Решено! Войди, чтобы решение сохранилось и пошло в список друзей', 'good'); return; }
    if (!res || !cur()) return;
    if (res.err) { msg(res.err.message, 'bad'); return; }
    const d = res.d;
    if (ok) msg(d.already ? 'Решено (засчитана первая победа сегодня)' : `Решено с ${d.mine.tries}-й попытки${d.xp ? ` · +${d.xp} опыта` : ''}`, 'good');
  }
  async function saveLevel(n, cur, diff) {
    const L = g.level, stars = starsOf(n, L.par);
    store.stars[L.id] = Math.max(+store.stars[L.id] || 0, stars);
    keep();
    showWin(stars, 'lv', diff);
    const t = X.token();
    if (!t) return;
    try {
      const d = await X.api('POST', '/games/logic/level', { id: L.id, place: g.place.slice(), diff, hinted: !!store.hinted[L.id] });
      if (X.token() !== t) return;
      gotDay(d);
      if (d.xp && cur()) msg(`Уровень пройден · +${d.xp} опыта`, 'good');
    } catch (e) { if (cur()) msg(e.message, 'bad'); }
  }
  // итог: звёзды, сложность; у «Казуального» — что это тренировка
  function showWin(stars, kind, diff) {
    const last = kind === 'lv' && g.lvIdx >= LV.LEVELS.length - 1;
    over.innerHTML = `<div class="cg-card"><p class="cg-o-title rec">Ура!</p><p class="lg-stars" role="img" aria-label="Звёзд: ${stars}">${starsHTML(stars)}</p>
      <p class="cg-o-text">${stars < 3 ? `<span>Можно обойтись меньшим числом вещей: ${g.level.par}</span>` : '<span>Меньшим числом вещей не решить</span>'}</p>
      ${CD ? `<p class="cg-o-meta"><span><span>Сложность</span> <b>${esc(dname(diff))}</b></span></p>${CD.note(diff)}` : ''}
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
    // размер поля — общий расчёт игр (CasualPix.place): не шире карточки и не выше места, которое остаётся полю в окне
    // под вкладками и над запасом вещей (во весь экран — в экране)
    const W = g.p.w * T, H = g.p.h * T;
    const { k, w, h } = X.place(frame, W, H, box.clientWidth || 320, 0.62);
    cv.width = W * k; cv.height = H * k;
    frame.style.aspectRatio = 'auto';
    frame.style.width = w + 'px';
    frame.style.height = h + 'px';
    draw();
  };
  let fitT = 0;
  const fit = () => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 30); fitBoard(); };
  if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 40); }).observe(box);
  addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fitBoard, 40); });
  // во весь экран и обратно (/games/full.js): кнопка — в строке вкладок; паузы у головоломки нет — выход просто сворачивает
  // список сложностей: на широкой странице раскрыт (место справа от поля есть), во весь экран и на телефоне — строкой
  const wide = matchMedia('(min-width: 1000px)');
  const openDiff = (full) => { if (diffEl) diffEl.open = wide.matches && !full; };
  if (wide.addEventListener) wide.addEventListener('change', () => openDiff(window.CasualFull && window.CasualFull.on()));
  document.addEventListener('casualhub:full', (e) => { openDiff(e.detail && e.detail.on); fit(); });
  openDiff(false);
  const lgStage = frame.closest('.cg-stage') || frame;
  if (window.CasualFull) window.CasualFull.mount({ stage: lgStage, into: lgStage.querySelector('.lg-top'), cls: 'btn ghost small cg-pause' });
  // музыка (sound.js) — с первого действия в игре (вещь, вкладка, «Пустить Васяна»); паузы у головоломки нет, а вкладку
  // в фоне sound.js глушит сам
  const music = (e) => { if (window.CasualSound && window.CasualSound.bgm && lgStage.contains(e.target)) window.CasualSound.bgm(true); };
  document.addEventListener('pointerdown', music);
  document.addEventListener('keydown', music);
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
  // ответ сервера: задача дня и уровни. День сервера — главный: страница пережила полночь или часы устройства спешат
  // (отстают) — задача дня переключается на его день, если Васян сейчас не идёт (иначе — при следующем открытии вкладки)
  function gotDay(d) {
    g.day = d; g.levels = d.levels || g.levels;
    if (!d.day) return;
    g.srv = { local: today(), day: d.day };
    if (d.day !== g.dayKey && g.tab === 'day' && !g.run && g.level) {
      const lost = g.place.length > 0;
      openDay(d.day);
      if (lost) msg('Задача дня сменилась — вот новая');
    }
  }
  function loadDay() {
    const t = X.token();
    if (!t) return;
    X.api('GET', '/games/logic/day').then((d) => {
      if (X.token() !== t) return; // пока шёл запрос, вошли под другим аккаунтом — ответ не его
      gotDay(d);
      paintTop(); paintSide();
      if (g.level && !g.run) paintInv();
    }).catch(() => {});
  }
  let seenToken = null;
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    seenToken = t;
    // звёзды и попытки в браузере — того, кто вошёл: вышел или вошёл другой — стираем (у аккаунта они на сервере)
    let uid = '';
    try { uid = String((JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null') || {}).id || ''); } catch (e) {}
    // у каждого аккаунта своё: прошлое откладываем, а не стираем (в нём может быть то, что ещё не дошло до сервера)
    if (store.owner && store.owner !== uid) {
      store.byUid = store.byUid || {};
      store.byUid[store.owner] = { stars: store.stars, day: store.day };
      const own = store.byUid[uid] || {};
      store.stars = own.stars || {}; store.day = own.day || {};
      delete store.owner; g.guestTries = 0;
    }
    if (uid) store.owner = uid;
    // время решения считается от открытия задачи — у нового аккаунта тоже
    if (g.dayKey && !store.day[g.dayKey]) store.day[g.dayKey] = { at: Date.now(), tries: 0 };
    keep();
    // вход сменился: всё серверное — прошлого аккаунта (и закрытая первой попыткой сложность тоже)
    g.day = null; g.levels = {}; g.pend = null; g.srv = null;
    loadDay();
    paintTop(); paintSide();
    if (g.level && !g.run) paintInv();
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
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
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
