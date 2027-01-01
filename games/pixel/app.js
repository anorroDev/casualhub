// Казуал Хаб: «Угадай по пикселям» (/games/pixel/, сервер — functions/_lib/game-pixel.js). Обложка дня — крупными
// пикселями на холсте: картинка приходит с нашего адреса (/api/games/pixel/img?d=день), клетка — средний цвет её куска,
// клеток в ширину столько, сколько говорит steps с сервера (с каждой попыткой больше), на последней — картинка целиком.
// Название страница узнаёт только в конце игры. Игра только со входом: картинка приходит только с «Начать попытку», время
// на попытку (25/15/10/8/6 с по сложностям) ведёт сервер; опоздал — пустая попытка, ушёл со страницы или снял экран — проигрыш.
// Сложность (/games/diff.js, CasualDiff) выбирается над полем ответа до первой попытки: сколько попыток и пикселей у каждой —
// levels с сервера (LEVELS в game-pixel.js); с первой попыткой сервер её запоминает (у гостя — этот браузер), выбор закрыт.
// Тексты пишутся по-русски целыми фразами: перевод (lang-core.js) меняет их в разметке и в скопированном итоге.
(() => {
  const U = window.CasualUtil || {};
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const read = U.read || ((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } });
  const lang = () => (window.CasualLang && window.CasualLang.lang) || 'ru';
  const T = (s) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(s) : s);
  const secs = (ms) => `${Math.ceil(Math.max(0, ms) / 1000)} с`;
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const GUEST = 'casualhub.pixel.v1'; // { day, tries, solved, over, answer, diff } — игра без входа
  const TYPE = { game: 'Игра', movie: 'Фильм', series: 'Сериал', anime: 'Аниме' };
  // сложность: подписи кнопок (числа — как LEVELS в functions/_lib/game-pixel.js, сверяет tests/game-pixel.test.mjs)
  const CD = window.CasualDiff || null, DEF = 1;
  const DESC = ['8 попыток, картинка целиком с 5-й, 25 с', '6 попыток, как задумано, 15 с', '5 попыток, пиксели крупнее, 10 с', '4 попытки, пиксели ещё крупнее, 8 с', '3 попытки, самые крупные пиксели, 6 с'];
  const TIME = [25e3, 15e3, 10e3, 8e3, 6e3]; // время на попытку, копия TRY_MS из game-pixel.js (сверяет tests/game-pixel.test.mjs)
  const CASUAL_NOTE = '«Казуальный» — для тренировки: без опыта и рекордов, в список друзей и «Неделю игр» не идёт';
  const diffName = (i) => (CD ? CD.name(i) : '');
  // как norm в functions/_lib/riddle.js: без регистра, «ё» = «е», без знаков
  const nrm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/&/g, 'and').replace(/[^a-zа-я0-9]+/g, '');
  const HANDLE_RE = /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/;
  const ICON = {
    bad: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    skip: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 8h8"/></svg>',
    good: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>',
    // знак вопроса в 6 клеток шириной — как первая картинка
    ask: '<svg class="px-mark" viewBox="0 0 6 9" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 0h4v1H1zM0 1h2v2H0zM4 1h2v3H4zM3 4h2v1H3zM2 5h2v2H2zM2 8h2v1H2z"/></svg>',
  };

  const cv = $('pxCv'), wait = $('pxWait'), cells = $('pxCells'), no = $('pxNo'), res = $('pxRes');
  const game = $('pxGame'), form = $('pxForm'), inp = $('pxIn'), sug = $('pxSug'), go = $('pxGo'), skipBtn = $('pxSkip');
  const beginEl = $('pxBegin'), beginText = $('pxBeginText'), startBtn = $('pxStart');
  const msgEl = $('pxMsg'), triesEl = $('pxTries'), endEl = $('pxEnd'), guestEl = $('pxGuest'), statsEl = $('pxStats'), frEl = $('pxFriends'), diffEl = $('pxDiff');
  let S = null; // состояние с сервера
  let names = []; // все названия: { a, en, al }
  let pic = null; // { day, bmp, w, h, ww, wh, data, cache } — картинка дня и её уменьшенная копия для средних цветов
  let picDay = '', shownN = null, anim = 0, busy = false, leaving = false, veiled = false, loadN = 0, retryT = 0, clockT = 0, dayT = 0, sugIdx = -1, sugList = [];
  let skew = 0; // часы сервера минус часы браузера
  let cur = CD ? CD.get('pixel') : DEF; // сложность, выбранная до первой попытки (помнится для игры в этом браузере)

  // ответ сервера приходит тому входу, с которым ушёл запрос: вход сменился, пока он шёл, — e.auth, ответ не применяется
  async function api(method, path, body) {
    const t = token();
    const r = await fetch('/api' + path, { method, cache: 'no-store', headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (token() !== t) { const e = new Error(''); e.auth = true; throw e; }
    if (!r.ok) { const e = new Error(d.error || 'Не получилось, попробуй ещё раз'); e.status = r.status; throw e; }
    return d;
  }
  const guestDrop = () => { try { localStorage.removeItem(GUEST); } catch (e) {} }; // остаток старой игры без входа в браузере стираем
  const done = () => !!(S && (S.solved || S.over));
  // сложность игры: с первой попытки — та, что запомнил сервер (у гостя — этот браузер), до неё — выбранная
  const lv = () => (S && S.lock && Number.isInteger(S.diff) ? S.diff : cur);
  const level = (k = lv()) => (S && S.levels && S.levels[k]) || { max: S ? S.max : 6, steps: S ? S.steps : [] };
  // название тайтла на языке сайта: по-английски и по-украински — английское, если есть (второй строкой — другое)
  const titleOf = (a) => (lang() !== 'ru' && a.en ? a.en : a.title);
  const otherOf = (a) => (lang() !== 'ru' ? (a.en ? a.title : '') : a.en);

  // ---------- состояние ----------
  // why: 'day' — наступил новый день (страница сама перешла на новую картинку и скажет об этом)
  async function load(why) {
    const my = ++loadN;
    clearTimeout(retryT);
    let d;
    try { d = await api('GET', '/games/pixel?d=' + cur); }
    catch (e) { if (my === loadN && !e.auth) { showWait(e.message, true); } return; }
    if (my !== loadN) return;
    skew = (+d.now || Date.now()) - Date.now();
    if (!d.ready) {
      S = null;
      // первый заход дня ищет обложку: если не успел — спросим ещё раз
      const n = (load.tries = (load.tries || 0) + 1);
      if (n <= 8) { showWait('Ищу картинку дня…'); retryT = setTimeout(load, 2500 + n * 500); }
      else showWait('Не получилось найти картинку дня. Обнови страницу через минуту.', true);
      return;
    }
    load.tries = 0;
    guestDrop(); // игра только со входом: остаток старой игры без входа в браузере стираем
    const was = S && S.day, newDay = !S || S.day !== d.day;
    S = d;
    // наступил новый день, пока страница была открыта, — новая картинка; строку под полем — о ней
    if (newDay) { setMsg(why === 'day' && was ? 'Наступил новый день — вот новая картинка.' : ''); inp.value = ''; }
    // игра дня уже кончена (вошёл в аккаунт, где сегодня доиграли) — музыке конец, как после последнего ответа
    if (done()) bgm(false);
    arm();
    paint();
    loadPic();
  }

  // ---------- картинка ----------
  async function decode(blob) {
    if (window.createImageBitmap) { try { return await createImageBitmap(blob); } catch (e) {} }
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('img'));
      im.src = URL.createObjectURL(blob);
    });
  }
  // до конца игры сервер даёт копию под пиксели попытки — на каждую резкость своя
  const picKey = () => S.day + ':' + target();
  async function loadPic() {
    if (!S || !S.ready || !S.img || picDay === picKey()) { draw(); return; }
    const day = S.day, key = picKey();
    picDay = key;
    showWait('Загружаю картинку…');
    try {
      const tk = token(); // картинку сервер отдаёт только вошедшему и только пока идёт попытка
      const r = await fetch(S.img, { cache: 'no-store', headers: tk ? { authorization: 'Bearer ' + tk } : {} });
      if (!r.ok) throw new Error(String(r.status));
      const bmp = await decode(await r.blob());
      if (!S || picDay !== key) return;
      if (!pic || pic.day !== day) shownN = null;
      pic = prepare(day, bmp);
      wait.hidden = true;
      cv.classList.add('on');
      fit();
      draw();
    } catch (e) {
      if (picDay !== key) return; // уже грузится картинка следующей попытки
      picDay = '';
      showWait('Картинка не загрузилась.', true);
    }
  }
  // уменьшенная копия (240 точек в ширину) — из неё средний цвет каждой клетки
  function prepare(day, bmp) {
    const w = bmp.width || bmp.naturalWidth || 1, h = bmp.height || bmp.naturalHeight || 1;
    const ww = 240, wh = Math.max(1, Math.min(720, Math.round((ww * h) / w)));
    const c = document.createElement('canvas');
    c.width = ww; c.height = wh;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = getComputedStyle(document.body).backgroundColor || '#808080';
    g.fillRect(0, 0, ww, wh);
    g.imageSmoothingEnabled = w >= ww; // маленькую копию растягиваем квадратами, без размытия
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, ww, wh);
    let data = null;
    try { data = g.getImageData(0, 0, ww, wh).data; } catch (e) {}
    cv.style.setProperty('--ar', String(Math.max(0.4, Math.min(2.5, w / h)).toFixed(4)));
    return { day, bmp, w, h, ww, wh, data, small: c, cache: new Map() };
  }
  // n клеток в ширину (в высоту — сколько выйдет по пропорциям картинки): средние цвета, по 3 числа на клетку
  function blocks(n) {
    if (pic.cache.has(n)) return pic.cache.get(n);
    const cols = n, rows = Math.max(1, Math.round((n * pic.h) / pic.w)), { ww, wh, data } = pic;
    const rgb = new Uint8ClampedArray(cols * rows * 3);
    for (let by = 0; by < rows; by++) {
      const y0 = Math.floor((by * wh) / rows), y1 = Math.max(y0 + 1, Math.floor(((by + 1) * wh) / rows));
      for (let bx = 0; bx < cols; bx++) {
        const x0 = Math.floor((bx * ww) / cols), x1 = Math.max(x0 + 1, Math.floor(((bx + 1) * ww) / cols));
        let r = 0, g = 0, b = 0, k = 0;
        for (let y = y0; y < y1; y++) for (let x = x0, i = (y * ww + x0) * 4; x < x1; x++, i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; k++; }
        const o = (by * cols + bx) * 3;
        rgb[o] = r / k; rgb[o + 1] = g / k; rgb[o + 2] = b / k;
      }
    }
    const out = { cols, rows, rgb };
    pic.cache.set(n, out);
    return out;
  }
  // нарисовать n клеток в ширину; 0 — картинку целиком
  function paintCanvas(n) {
    const W = cv.width, H = cv.height, g = cv.getContext('2d');
    if (!pic || !W || !H || n == null) return;
    if (!n) {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.clearRect(0, 0, W, H);
      g.drawImage(pic.bmp, 0, 0, W, H);
      return;
    }
    if (!pic.data) { // без доступа к точкам: уменьшить и растянуть без сглаживания
      const rows = Math.max(1, Math.round((n * pic.h) / pic.w)), t = document.createElement('canvas');
      t.width = n; t.height = rows;
      t.getContext('2d').drawImage(pic.small, 0, 0, n, rows);
      g.imageSmoothingEnabled = false;
      g.drawImage(t, 0, 0, W, H);
      return;
    }
    const { cols, rows, rgb } = blocks(n);
    for (let by = 0; by < rows; by++) {
      const y0 = Math.round((by * H) / rows), y1 = Math.round(((by + 1) * H) / rows);
      for (let bx = 0; bx < cols; bx++) {
        const x0 = Math.round((bx * W) / cols), x1 = Math.round(((bx + 1) * W) / cols), o = (by * cols + bx) * 3;
        g.fillStyle = `rgb(${rgb[o]},${rgb[o + 1]},${rgb[o + 2]})`;
        g.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
  }
  // размер холста — по месту на странице (CSS), точек — с учётом плотности экрана
  function fit() {
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; paintCanvas(shownN); }
  }
  // сколько клеток сейчас: попытка k — steps[k] сложности игры, игра кончилась — картинка целиком
  const target = () => {
    if (!S || !S.ready) return null;
    if (done()) return 0;
    const st = level().steps || [];
    return st.length ? st[Math.min(S.tries.length, st.length - 1)] : 0;
  };
  // к новой резкости — в три коротких шага (клетки делятся), без «меньше движения» — сразу
  function draw() {
    const to = target();
    if (to == null || !pic || pic.day !== (S && S.day)) return;
    const from = shownN;
    cancelAnimationFrame(anim);
    clearTimeout(draw.t);
    if (from == null || !from || from === to || (to && to < from) || calm() || document.hidden) { shownN = to; paintCanvas(to); return; }
    const end = to || Math.max(72, from * 2), seq = [];
    for (let k = 1; k <= 3; k++) { const v = Math.round(from * Math.pow(end / from, k / 3)); if (v > (seq.length ? seq[seq.length - 1] : from)) seq.push(v); }
    if (to) seq[seq.length - 1] = to; else seq.push(0);
    let i = 0, t0 = 0;
    const step = (t) => {
      if (!t0) t0 = t;
      if (t - t0 >= i * 70) { shownN = seq[i]; paintCanvas(seq[i]); i++; }
      if (i < seq.length) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
    // кадры не идут (вкладку свернули посреди анимации) — последний всё равно будет нарисован
    draw.t = setTimeout(() => { if (shownN !== to) { cancelAnimationFrame(anim); shownN = to; paintCanvas(to); } }, seq.length * 70 + 150);
  }
  if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(cv);
  else addEventListener('resize', fit);
  function showWait(text, again, art = '') {
    wait.hidden = false;
    wait.innerHTML = `${art}<span>${esc(text)}</span>${again ? '<button type="button" class="btn ghost small" data-px-again>Попробовать ещё раз</button>' : ''}`;
  }
  wait.addEventListener('click', (e) => {
    if (!e.target.closest('[data-px-again]')) return;
    load.tries = 0;
    if (S && S.ready && picDay !== picKey()) { loadPic(); return; }
    showWait('Загружаю…');
    load();
  });

  // ---------- конфетти цветами обложки ----------
  function palette() {
    if (!pic || !pic.data) return undefined;
    const { rgb } = blocks(9), out = [];
    const all = [];
    for (let o = 0; o < rgb.length; o += 3) {
      const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      all.push({ c: `rgb(${r},${g},${b})`, s: mx ? (mx - mn) / mx : 0, v: mx, r, g, b });
    }
    all.sort((x, y) => y.s * y.v - x.s * x.v);
    for (const x of all) {
      if (out.length >= 5) break;
      if (x.v < 60 || out.some((o) => Math.abs(o.r - x.r) + Math.abs(o.g - x.g) + Math.abs(o.b - x.b) < 90)) continue;
      out.push(x);
    }
    return out.length >= 3 ? out.map((x) => x.c) : undefined;
  }
  function celebrate() {
    if (calm() || !U.confetti) return;
    const fx = document.createElement('canvas');
    fx.className = 'px-fx';
    fx.setAttribute('aria-hidden', 'true');
    // во весь экран (/games/full.js) виден только блок игры (и всё, что в нём): холст — в него
    const st = window.CasualFull && window.CasualFull.on() ? cv.closest('.cf-on') : null;
    (st || document.body).appendChild(fx);
    const r = cv.getBoundingClientRect();
    const stop = U.confetti(fx, { x: r.left + r.width / 2, y: r.top + r.height / 3, colors: palette(), count: 150, part: (g, w) => { g.fillRect(-w / 2, -w / 2, w, w); return true; } });
    setTimeout(() => { stop(); fx.remove(); }, 4200);
  }

  // ---------- разметка ----------
  function setMsg(text, cls) { msgEl.textContent = text || ''; msgEl.className = 'px-msg' + (cls ? ' ' + cls : ''); }
  const profUrl = (f) => (HANDLE_RE.test(f.handle || '') ? '/profile/' + f.handle : '');
  function clock() {
    const el = $('pxNext');
    if (!el || !S) return;
    const left = Math.max(0, S.next - (Date.now() + skew));
    const p = (v) => String(v).padStart(2, '0');
    const s = Math.floor(left / 1000);
    el.textContent = `Новая картинка через ${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  }
  // выбор сложности — перед стартом, до первой попытки; дальше сменить её нельзя, и на какой играешь — видно в строке над
  // картинкой. Перерисовывается, только когда что-то поменялось: фокус с клавиатуры остаётся на кнопке
  let diffKey = '';
  function paintDiff() {
    if (!diffEl) return;
    const k = lv(), show = !!(S && S.ready && CD && !done() && !S.lock && !S.live);
    const key = show ? String(k) : '';
    if (key === diffKey) return;
    diffKey = key;
    if (!show) { diffEl.hidden = true; diffEl.innerHTML = ''; return; }
    const had = diffEl.contains(document.activeElement);
    diffEl.innerHTML = `<p class="label">Сложность</p>${CD.html(k, DESC, { noScore: true })}${k === 0 ? `<p class="cd-note">${esc(CASUAL_NOTE)}</p>` : ''}`;
    diffEl.hidden = false;
    if (had) { const b = diffEl.querySelector(`[data-diff="${k}"]`); if (b) b.focus(); }
  }
  function paint() {
    if (!S) return;
    const over = done(), n = S.tries.length, L = level(), k = lv();
    no.textContent = `Картинка дня №${S.n}`;
    res.textContent = !over ? `Попытка ${n + 1} из ${L.max}` : S.solved ? 'Угадано' : 'Не угадано';
    $('pxLv').textContent = diffName(k);
    cv.setAttribute('aria-label', over && S.answer ? `Обложка: ${titleOf(S.answer)}` : 'Обложка крупными пикселями');
    paintDiff();
    // клетки попыток: были — мимо, пропуск или верно; текущая — рамкой. Сколько клеток — у сложности
    cells.style.setProperty('--n', String(L.max));
    cells.innerHTML = Array.from({ length: L.max }, (_, i) => {
      const t = S.tries[i];
      if (i < n) { const c = S.solved && i === n - 1 ? 'good' : t ? 'bad' : 'skip'; return `<li class="${c}">${ICON[c]}</li>`; }
      return `<li class="${i === n && !over ? 'now' : ''}">${i + 1}</li>`;
    }).join('');
    // до «Начать попытку» поля ответа нет и картинки нет: время на попытку идёт с кнопки
    const live = !!(S.live && !over), waiting = !over && !live;
    beginEl.hidden = !waiting;
    $('view').classList.toggle('px-idle', waiting && !pic);
    $('view').classList.toggle('px-live', live);
    // пока часы не идут, картинки не видно: после промаха она уже резче, а рассматривать её до старта нельзя
    cv.style.visibility = waiting ? 'hidden' : '';
    if (waiting) { showWait('Картинка появится после старта', false, ICON.ask); veiled = true; }
    else if (veiled) { veiled = false; if (pic && pic.day === S.day) wait.hidden = true; }
    beginText.textContent = T('На попытку — {} с. Картинка появится, когда нажмёшь «Начать попытку». Ушёл со страницы или сделал снимок экрана — проигрыш.').replace('{}', Math.round((S.limit || TIME[k] || 15e3) / 1000));
    startBtn.disabled = busy || leaving;
    game.hidden = over || waiting;
    go.disabled = busy;
    skipBtn.disabled = busy;
    paintTime(S.ms > 0 && S.end ? Math.max(0, S.end - Date.now()) : S.ms);
    // попытки: свежие первыми; верный ответ — в итогах
    const shown = S.tries.map((t, i) => ({ t, i })).filter((x) => !(S.solved && x.i === n - 1)).reverse();
    // свои ответы — текст человека: перевод их не трогает («Игра» в ответе — не подпись сайта)
    triesEl.innerHTML = shown.map((x) => (x.t ? `<li translate="no">${esc(x.t)}</li>` : '<li class="skip">Пропуск</li>')).join('');
    triesEl.hidden = !shown.length;
    // итог: название — на языке сайта, второй строкой — другое; сложность дня
    if (over && S.answer) {
      const a = S.answer, other = otherOf(a);
      endEl.innerHTML = `<div class="px-score"><b class="px-big${S.solved ? '' : ' bad'}" aria-hidden="true">${S.solved ? n : 'X'}<small>/${L.max}</small></b><div><p class="px-verdict ${S.solved ? 'ok' : 'bad'}">${S.solved ? `Угадал с ${n}-й попытки!` : 'Попытки кончились'}</p>
        ${diffName(k) ? `<p class="px-lvl"><span>Сложность</span> <b>${esc(diffName(k))}</b>${k === 0 ? ' · <span>тренировка, не в рекордах</span>' : ''}</p>` : ''}</div></div>
        <div class="px-ans"><span class="label">Ответ</span><p class="px-title" translate="no">${esc(titleOf(a))}</p>${other ? `<p class="px-en" translate="no">${esc(other)}</p>` : ''}<p class="px-meta">${esc(a.year)} · ${esc(TYPE[a.type] || '')}</p></div>
        <div class="px-acts"><a class="btn primary" href="/games/">Все игры Казуала</a><p class="px-next" id="pxNext"></p></div>`;
      endEl.hidden = false;
      clock();
    } else { endEl.hidden = true; endEl.innerHTML = ''; }
    guestEl.hidden = true;
    // рекорды — у вошедшего, без «Казуального»: сегодняшняя полоска отмечена, только если день в них попал
    const st = S.stats;
    if (st && st.played) {
      const max = Math.max(1, ...st.dist), mine = S.solved && k !== 0 ? n : 0;
      statsEl.innerHTML = `<h3 class="label">Твои рекорды</h3>
        <div class="px-stats">${[[st.played, 'Сыграно'], [st.won, 'Угадано'], [st.streak, 'Серия'], [st.best, 'Лучшая серия']].map(([v, l]) => `<div class="px-stat"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
        <div class="px-dist" role="img" aria-label="С какой попытки угадано">${st.dist.map((v, i) => `<div><span>${i + 1}</span><i class="${mine === i + 1 ? 'me' : ''}" style="width:${Math.max(8, Math.round((v / max) * 100))}%">${v}</i></div>`).join('')}</div>`;
      statsEl.hidden = false;
    } else { statsEl.hidden = true; statsEl.innerHTML = ''; }
    // друзья, которые сегодня доиграли: сложность и попытки из попыток своей сложности
    const fr = S.friends || [];
    if (fr.length) {
      frEl.innerHTML = `<h3 class="label">Друзья сегодня</h3><ul>${fr.map((f) => {
        const u = profUrl(f), name = u ? `<a href="${esc(u)}" translate="no">${esc(f.name)}</a>` : `<span translate="no">${esc(f.name)}</span>`;
        const fl = Number.isInteger(f.diff) ? f.diff : DEF, fm = level(fl).max;
        return `<li>${name}<span class="px-fl">${esc(diffName(fl))}</span><b>${f.solved ? `${f.tries}/${fm}` : 'X'}</b></li>`;
      }).join('')}</ul>`;
      frEl.hidden = false;
    } else { frEl.hidden = true; frEl.innerHTML = ''; }
    clearInterval(clockT);
    if (over) clockT = setInterval(clock, 1000);
    // полночь по Киеву: новая картинка — и посреди игры (вчерашнюю уже не засчитают), и после неё
    clearTimeout(dayT);
    if (S.next) dayT = setTimeout(() => load('day'), Math.max(1000, Math.min(2 ** 31 - 1, S.next - (Date.now() + skew) + 1500)));
  }

  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); }; // звуки — /games/sound.js
  // музыка (sound.js) — с первого действия в игре (ответ, пропуск, набор ответа) и до итога дня
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const music = () => { if (S && S.ready && !done()) bgm(true); };
  // ---------- время на попытку: отсчёт ведёт сервер, здесь только показ ----------
  let tickT = null;
  const running = () => !!(S && S.live && !S.solved && !S.over && !S.lost && S.ms > 0);
  function paintTime(left) {
    const el = $('pxTime'), m = $('pxMeter'), low = left <= 3000;
    el.textContent = secs(left);
    el.classList.toggle('low', low);
    m.style.setProperty('--p', Math.min(1, left / (S.limit || TIME[lv()] || 15e3)).toFixed(3));
    m.parentNode.classList.toggle('low', low);
  }
  function arm() {
    clearInterval(tickT); tickT = null;
    if (S && S.ms > 0) S.end = Date.now() + S.ms;
    if (!running()) return;
    tickT = setInterval(() => {
      if (!running()) { clearInterval(tickT); tickT = null; return; }
      const left = Math.max(0, S.end - Date.now());
      paintTime(left);
      if (left <= 0) { clearInterval(tickT); tickT = null; S.ms = 0; setMsg(T('Время вышло…'), 'err'); setTimeout(() => load('time'), 2800); } // сервер запишет пустую попытку после небольшого запаса на сеть
    }, 250);
  }
  async function begin() {
    if (busy || leaving || !S || !S.ready || done() || S.live) return;
    busy = true; setMsg('');
    paint();
    const my = loadN;
    try {
      const d = await api('POST', '/games/pixel/start', { day: S.day, diff: cur });
      if (my !== loadN) { busy = false; paint(); return; }
      S = d;
      skew = (+d.now || Date.now()) - Date.now();
      bgm(true);
      arm();
      picDay = '';
    } catch (e) {
      busy = false;
      if (e.auth) { paint(); return; }
      if (e.status === 409) { load('day'); return; }
      setMsg(e.message, 'err'); paint();
      return;
    }
    busy = false;
    paint();
    loadPic();
    // картинка видна не целиком — её верх к верху экрана
    const st = cv.closest('.px-stage'), r = st.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) st.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    if (!matchMedia('(pointer: coarse)').matches) inp.focus({ preventScroll: true });
  }
  // ушёл со страницы, свернул вкладку, потерял фокус (на компьютере), снял экран — игра проиграна
  function leave() {
    if (!running()) return;
    const t = token();
    if (!t) return;
    let sent = null;
    try { sent = fetch('/api/games/pixel/leave', { method: 'POST', keepalive: true, headers: { authorization: 'Bearer ' + t } }); } catch (e) {}
    clearInterval(tickT); tickT = null;
    S.ms = 0; S.live = false; S.lost = true;
    bgm(false);
    // перечитываем только после ответа: раньше сервер ещё показал бы проигранную игру живой
    leaving = true;
    paint();
    Promise.resolve(sent).catch(() => {}).then(() => { leaving = false; load('left'); });
  }
  const comeBack = () => { if (S && S.ready && !S.live && S.lost && !busy && !leaving) load('left'); };
  const shot = (e) => { if (!running()) return; const k = String(e.key || ''); if (k === 'PrintScreen' || (k.toLowerCase() === 's' && e.shiftKey && e.metaKey)) { try { navigator.clipboard.writeText(''); } catch (x) {} leave(); } };
  addEventListener('keydown', shot);
  addEventListener('keyup', shot);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else comeBack(); });
  addEventListener('pagehide', leave);
  const touch = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  addEventListener('blur', () => { if (!touch()) leave(); }); // потеря фокуса ловит «ножницы», но только на компьютере
  const noCopy = (e) => { const el = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement); if (running() && el && el.closest && el.closest('.px-frame') ) e.preventDefault(); };
  for (const ev of ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(ev, noCopy);
  startBtn.addEventListener('click', begin);

  // ---------- ответ ----------
  async function submit(skip) {
    if (busy || !S || !S.ready || done()) return;
    const g = skip ? '' : inp.value.replace(/\s+/g, ' ').trim();
    if (!skip && !g) { setMsg('Напиши ответ или нажми «Пропустить».', 'err'); inp.focus(); return; }
    if (!skip && S.tries.some((t) => t && nrm(t) === nrm(g))) { setMsg('Этот ответ уже был.', 'err'); return; }
    closeSug();
    busy = true;
    paint();
    const body = { day: S.day, at: S.tries.length, ...(skip ? { skip: true } : { guess: g }) };
    const my = loadN;
    try {
      const d = await api('POST', '/games/pixel/guess', body);
      if (my !== loadN) { busy = false; paint(); return; } // пока ждали, игру перечитали (новый день, вход) — этот ответ уже не про неё
      S = d;
      arm();
      if (d.right != null) snd(S.solved && d.right ? 'win' : done() ? 'lose' : skip ? 'skip' : 'bad');
      if (done()) bgm(false);
      // верный ответ и конец игры объявляет сам итог; мимо — строка под полем
      if (d.right === false && !done()) setMsg(skip ? 'Пропущено — картинка стала чётче' : 'Мимо — картинка стала чётче', 'err');
      else setMsg('');
      if (d.right != null) inp.value = '';
    } catch (e) {
      busy = false;
      if (e.auth) { paint(); return; } // вошёл или вышел, пока ждали: игру перечитает authChanged
      // наступил новый день (вкладка со вчерашней картинкой): сразу новая картинка и строка об этом
      if (e.status === 409) { load('day'); return; }
      setMsg(e.message, 'err');
    }
    busy = false;
    paint();
    loadPic(); // игра кончилась — вместо копии под пиксели берём целую; иначе только перерисовать
    if (S.solved && S.right) celebrate();
    // на телефоне клавиатура закрыла бы картинку, которая только что стала чётче: фокус возвращаем только с мышью
    if (!done() && !matchMedia('(pointer: coarse)').matches) inp.focus({ preventScroll: true });
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); if (sugIdx >= 0 && !sug.hidden) { pick(sugIdx); return; } submit(false); });
  skipBtn.addEventListener('click', () => submit(true));
  inp.addEventListener('input', music);
  form.addEventListener('submit', music);
  skipBtn.addEventListener('click', music);
  // «Во весь экран» (/games/full.js): кнопка — в строке над картинкой, разворачивается весь блок игры (#view: картинка и ответ)
  if (window.CasualFull) window.CasualFull.mount({ stage: $('view'), into: document.querySelector('.px-head'), cls: 'btn ghost small px-fs' });
  // ---------- подсказки при вводе: все названия, по любому написанию ----------
  // по-английски и по-украински — английское название (как в «Хронологии»), по-русски — русское и под ним английское
  const labelOf = (it) => (lang() !== 'ru' ? [it.en || it.a, ''] : [it.a, it.en]);
  function suggest(q) {
    const k = nrm(q);
    if (k.length < 2) return [];
    const tried = new Set((S ? S.tries : []).map(nrm));
    const out = [];
    for (const it of names) {
      let s = 0;
      for (const x of [it.a, it.en, ...(it.al || [])].filter(Boolean).map(nrm)) s = Math.max(s, x === k ? 3 : x.startsWith(k) ? 2 : x.includes(k) ? 1 : 0);
      if (s && !tried.has(nrm(labelOf(it)[0]))) out.push([s, it]);
    }
    return out.sort((x, y) => y[0] - x[0] || x[1].a.localeCompare(y[1].a, 'ru')).slice(0, 6).map((x) => x[1]);
  }
  function closeSug() { sug.hidden = true; sug.innerHTML = ''; sugIdx = -1; sugList = []; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
  function openSug() {
    sugList = document.activeElement === inp ? suggest(inp.value) : [];
    sugIdx = -1;
    inp.removeAttribute('aria-activedescendant');
    if (!sugList.length) { closeSug(); return; }
    sug.innerHTML = sugList.map((it, i) => { const [main, sub] = labelOf(it); return `<li role="option" id="pxOpt${i}" aria-selected="false" translate="no"><b>${esc(main)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</li>`; }).join('');
    sug.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
  }
  function mark(i) {
    sugIdx = i;
    [...sug.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    if (i >= 0) { inp.setAttribute('aria-activedescendant', 'pxOpt' + i); sug.children[i].scrollIntoView({ block: 'nearest' }); }
    else inp.removeAttribute('aria-activedescendant');
  }
  function pick(i) {
    const it = sugList[i];
    if (!it) return;
    inp.value = labelOf(it)[0];
    closeSug();
    inp.focus();
  }
  inp.addEventListener('input', () => { setMsg(''); openSug(); });
  inp.addEventListener('focus', openSug);
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) closeSug(); }, 120));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (sug.hidden) openSug();
      if (!sugList.length) return;
      e.preventDefault();
      const n = sugList.length;
      mark(e.key === 'ArrowDown' ? (sugIdx + 1) % n : (sugIdx - 1 + n) % n);
    } else if (e.key === 'Escape' && !sug.hidden) { e.preventDefault(); closeSug(); }
  });
  // нажатие на подсказку не уводит фокус из поля
  sug.addEventListener('pointerdown', (e) => e.preventDefault());
  sug.addEventListener('click', (e) => { const li = e.target.closest('li[role="option"]'); if (li) pick([...sug.children].indexOf(li)); });

  // ---------- заголовок по буквам (как на страницах режимов) ----------
  (() => {
    const title = $('pxTitle');
    if (!title || calm()) return;
    const text = title.textContent.trim();
    let i = 0;
    title.setAttribute('aria-label', text);
    title.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="ch" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
    document.documentElement.classList.add('intro');
    setTimeout(() => document.documentElement.classList.remove('intro'), 1400);
  })();

  // сложность: до первой попытки — любая (первая картинка у всех одна, перерисовывать нечего, меняются клетки попыток);
  // запоминается для этой игры в браузере
  if (diffEl) diffEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-diff]');
    if (!b || b.disabled || busy || !S || S.lock || done()) return;
    const k = +b.dataset.diff;
    if (!Number.isInteger(k) || k === cur) return;
    cur = k;
    if (CD) CD.set('pixel', k);
    snd('tap');
    paint();
    draw();
  });

  // вход и выход — в этой вкладке (friends.js) или в соседней: перечитать игру под новый аккаунт
  let who = token();
  const authChanged = () => { const t = token(); if (t === who) return; who = t; load(); };
  addEventListener('storage', (e) => {
    if (e.key === 'casualhub.tokens.v1' || e.key === 'ocenshik.user.v1') authChanged();
  });
  document.addEventListener('casualhub:auth', authChanged);
  // вкладка пролежала до следующего дня — новая картинка
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S && S.next && Date.now() + skew > S.next) load('day'); });
  api('GET', '/games/pixel/names').then((d) => { names = Array.isArray(d.items) ? d.items : []; }, () => {});
  load();
})();
