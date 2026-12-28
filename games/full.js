/* Казуал Хаб: «Во весь экран» в Играх Казуала (/games/<игра>/; подключён на каждой странице игры до её app.js). CasualFull:
   - mount({ stage, before, into, onExit }) — блок игры (stage: карточка с полем, у «Пикселей», «Хронологии» и «Выше или
     ниже» — весь <main>) разворачивается на весь экран: Fullscreen API на самом блоке, а где его нет (iPhone) — разворот на
     всё окно классом (position: fixed поверх страницы). Кнопка ставится перед before или в конец into; у страниц, которые
     перерисовывают блок целиком, она в их разметке — html(). onExit — выход (Esc, та же кнопка, жест браузера): игра
     ставит паузу, как при уходе со страницы. Нажатие на кнопку посреди игры паузы не ставит: игры пропускают [data-full].
   - html(cls) — разметка кнопки в нынешнем состоянии; клик по любой [data-full] ловится здесь;
   - on() — развёрнуто ли; toggle(), exit();
   - room(frame) — сколько места по высоте остаётся полю, чтобы карточка игры целиком (без подсказок .cg-hint) помещалась
     в окно, а во весь экран — в экран. Подгонка холста (CasualPix.fitter, свои у «Васян ловит еду» и «Логики») берёт её
     вместо доли окна: на высоком экране поле крупнее. Числа — в пикселях страницы (при размере сайта не 100 % util.js
     сам подменяет innerHeight).
   Класс cf-on на блоке — и в настоящем полноэкранном режиме, и в развороте (одни правила раскладки); cf-lock на <html> —
   только в развороте: страница под ним не прокручивается. Смена — событие casualhub:full ({ on }) на document: подгонка
   поля слушает его сама. Стили — вставкой в <head> один раз (встроенные стили CSP разрешает). */
(() => {
  const D = document, html = D.documentElement;
  const cur = () => D.fullscreenElement || D.webkitFullscreenElement || null;
  const canApi = (el) => !!((D.fullscreenEnabled || D.webkitFullscreenEnabled) && el && (el.requestFullscreen || el.webkitRequestFullscreen));
  let stage = null, onExit = null, mode = ''; // '' — обычный вид, 'api' — Fullscreen API, 'css' — разворот на окно, 'ask' — ждём браузер

  const ICON_IN = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>';
  const ICON_OUT = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5"/></svg>';
  const isOn = () => mode === 'api' || mode === 'css';
  const label = () => (isOn() ? 'Выйти из полноэкранного режима' : 'Во весь экран');
  // подсказку кнопки переводит словарь (lang-core.js) — состояние кнопки помнит data-full, а не текст
  const html1 = (cls = '') => `<button type="button" class="${cls ? cls + ' ' : ''}cf-btn" data-full="${isOn() ? 1 : 0}" title="${label()}" aria-label="${label()}">${isOn() ? ICON_OUT : ICON_IN}</button>`;
  function paint() {
    const v = isOn() ? '1' : '0', t = label();
    D.querySelectorAll('[data-full]').forEach((b) => {
      if (b.getAttribute('data-full') === v) return;
      b.setAttribute('data-full', v); b.title = t; b.setAttribute('aria-label', t); b.innerHTML = isOn() ? ICON_OUT : ICON_IN;
    });
  }
  function changed(on) {
    if (stage) stage.classList.toggle('cf-on', on);
    html.classList.toggle('cf-lock', on && mode === 'css');
    paint();
    D.dispatchEvent(new CustomEvent('casualhub:full', { detail: { on } }));
    if (!on && onExit) { try { onExit(); } catch (e) { /* пауза игры не должна ломать выход */ } }
  }
  // разворот на окно: где Fullscreen API нет или браузер отказал
  function css() {
    if (!stage || isOn()) return;
    mode = 'css';
    changed(true);
  }
  function enter() {
    if (!stage || mode) return;
    if (!canApi(stage)) { css(); return; }
    mode = 'ask';
    let p = null;
    try { p = (stage.requestFullscreen || stage.webkitRequestFullscreen).call(stage, { navigationUI: 'hide' }); } catch (e) { mode = ''; css(); return; }
    // отказ браузера — разворот на окно. Старый Safari обещания не возвращает (и не всегда шлёт ошибку): не развернулся
    // за полторы секунды — тоже на окно. Встроенные браузеры приложений (WebView) бывает не отвечают вовсе: обещание не
    // выполняется и не отклоняется, и кнопка была бы мёртвой — им две секунды (переход на macOS бывает дольше полсекунды).
    // Если полноэкранный режим всё же придёт позже, fullscreenchange заберёт его себе
    const promised = !!(p && typeof p.then === 'function');
    if (promised) p.catch(() => { if (mode === 'ask') { mode = ''; css(); } });
    setTimeout(() => { if (mode === 'ask' && cur() !== stage) { mode = ''; css(); } }, promised ? 2000 : 1500);
  }
  function exit() {
    if (mode === 'api' || (mode === 'ask' && cur())) {
      const f = D.exitFullscreen || D.webkitExitFullscreen;
      try { const p = f && f.call(D); if (p && p.catch) p.catch(() => {}); } catch (e) { /* уже вышли */ }
      return; // остальное — в fullscreenchange
    }
    if (mode === 'css') { mode = ''; changed(false); }
  }
  const toggle = () => (isOn() || mode === 'ask' ? exit() : enter());
  function onChange() {
    const el = cur();
    if (el && el === stage) { if (mode !== 'api') { mode = 'api'; changed(true); } }
    else if (mode === 'api' || mode === 'ask') { const was = mode === 'api'; mode = ''; if (was) changed(false); }
  }
  D.addEventListener('fullscreenchange', onChange);
  D.addEventListener('webkitfullscreenchange', onChange);
  D.addEventListener('fullscreenerror', () => { if (mode === 'ask') { mode = ''; css(); } });
  D.addEventListener('webkitfullscreenerror', () => { if (mode === 'ask') { mode = ''; css(); } });
  // клик по кнопке (и по той, что страница нарисует позже): мышью — фокус с кнопки снимаем, иначе пробел в игре нажал бы её
  D.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-full]') : null;
    if (!b || !stage) return;
    e.preventDefault();
    toggle();
    if (e.detail) b.blur();
  });
  // Esc в развороте — выход (в настоящем полноэкранном режиме его ловит браузер). Esc в окне поверх (друзья, «Что нового»)
  // и в открытом списке подсказок — им, а не сюда. Игра Esc не получает: пауза придёт через onExit
  addEventListener('keydown', (e) => {
    if (mode !== 'css' || e.key !== 'Escape' || e.defaultPrevented) return;
    const t = e.target;
    if (t && t !== D.body && t !== html && !(stage && stage.contains(t))) return;
    if (t && t.getAttribute && t.getAttribute('aria-expanded') === 'true') return;
    e.preventDefault();
    e.stopPropagation();
    exit();
  }, true);

  // В настоящем полноэкранном режиме виден только блок игры, а фокус из него уйти может: Tab за последнюю кнопку — к ссылкам
  // страницы под ним, окно входа или друзей ставит фокус себе. Игра от этого встаёт на паузу, а куда делся фокус, не видно
  // (Enter открыл бы невидимую ссылку) — выходим: человек видит, где он. В развороте окна поверх видны и так
  D.addEventListener('focusin', (e) => {
    const t = e.target;
    if (mode !== 'api' || !stage || !t || t.nodeType !== 1 || t === D.body || t === html || stage.contains(t)) return;
    exit();
  });

  function mount(o = {}) {
    if (!o.stage) return;
    stage = o.stage;
    onExit = typeof o.onExit === 'function' ? o.onExit : null;
    if (o.before && o.before.parentNode) o.before.insertAdjacentHTML('beforebegin', html1(o.cls || ''));
    else if (o.into) o.into.insertAdjacentHTML('beforeend', html1(o.cls || ''));
  }

  // ---------- место для поля ----------
  const px = (v) => parseFloat(v) || 0;
  const edges = (cs) => px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
  function room(frame) {
    const vh = innerHeight || 600;
    const st = (frame && frame.closest && frame.closest('.cg-stage')) || stage;
    if (!st || !frame) return Math.max(150, Math.min(vh * 0.7, vh - 150));
    const full = st.classList.contains('cf-on');
    const cs = getComputedStyle(st);
    let used = edges(cs), n = 0;
    for (const el of st.children) {
      if (el.contains(frame)) { n++; continue; }
      // подсказки и выбор сложности под полем на странице могут уйти за край окна (во время игры они не нужны); во весь экран
      // подсказок нет, а выбор сложности помещается вместе с полем; спрятанное и пустое места не занимает
      if (el.hidden || el.matches(full ? 'script, style' : '.cg-hint, .cg-diffbox, script, style') || !el.getClientRects().length || !el.offsetHeight) continue;
      // слои поверх поля (холст эффектов, окна) места в высоте не занимают
      if (/absolute|fixed/.test(getComputedStyle(el).position)) continue;
      // колонка сбоку от поля (широкий экран) тоже
      const side = el.getBoundingClientRect(), box = frame.getBoundingClientRect();
      if (!full && (side.left >= box.right || side.right <= box.left)) continue;
      // открытый выбор сложности («Логика») — на время: поле по нему не мельчает, считается одна строка-заголовок
      const sum = el.matches('details[open]') && el.querySelector('summary');
      used += sum ? sum.offsetHeight + edges(getComputedStyle(el)) : el.offsetHeight;
      n++;
    }
    used += px(cs.rowGap) * Math.max(0, n - 1);
    // во весь экран — до края (2 px — на округление высот рядов: иначе у блока бывала бы прокрутка в один пиксель); на странице — с узкими полями сверху и снизу (поле растёт ступенями — целым числом точек на
    // пиксель, и лишний запас часто стоил бы целой ступени). На странице — не меньше прежней доли окна: на телефоне под
    // полем много всего (вещи «Логики», кнопки в два ряда), и поле по ширине экрана важнее, чем всё сразу без прокрутки
    return Math.max(full ? 120 : Math.max(150, Math.min(vh * 0.6, vh - 150)), vh - used - (full ? 2 : 8));
  }

  if (!D.getElementById('cf-style')) {
    const st = D.createElement('style');
    st.id = 'cf-style';
    st.textContent = `.cf-btn { flex: none; }
.cf-btn svg { display: block; }
/* развёрнутый блок: Fullscreen API ставит размер сам, разворот на окно — так же, поверх страницы (под окнами друзей и «Что нового») */
.cf-on { position: fixed !important; inset: 0 !important; z-index: 80; width: auto !important; max-width: none !important; height: auto !important; max-height: none !important; margin: 0 !important; border-width: 0 !important; border-radius: 0 !important; box-shadow: none !important; overflow: auto; overscroll-behavior: contain; }
html.cf-lock, html.cf-lock body { overflow: hidden !important; }
/* карточка с полем: ряды по центру, а не прилипли к верху; не влезли (магазин Арены) — прокрутка с начала */
.cg-stage.cf-on { align-content: start; align-content: safe center; justify-items: center; padding: max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px)); }
.cg-stage.cf-on > * { width: 100%; }
/* строка счёта, кнопки и подписи — по ширине поля (но не уже 560 px), а не по краям экрана */
.cg-stage.cf-on > :not(.cg-box) { max-width: max(var(--cf-w, 100%), 560px); }
.cg-stage.cf-on > .cg-hint { display: none; }
/* страницы без карточки с полем: весь <main> на фоне страницы */
main.cf-on { background-color: var(--bg); padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)); }
.cf-on::backdrop { background: #000; }`;
    D.head.appendChild(st);
  }
  window.CasualFull = Object.freeze({ mount, html: html1, on: isOn, toggle, exit, room });
})();
