/* Казуал Хаб: «Васян в гостях». В профиле друга, у которого есть котик Васян, он сидит на баннере справа — в окрасе
   и наряде хозяина (надетое сервер знает от vasyan.js хозяина). Клик по котику — погладить: мурчит, летят сердечки
   (пауза между поглаживаниями — с сервера), и рядом открывается карточка: пять сердечек — как Васян относится к тебе
   (отношения на сервере, ступени — как у хозяина: «Сторонится» … «Обожает»), кнопки «Погладить» и «Угостить»
   (угощение дня, раз в день: Васян ест его прямо на баннере, а хозяину кусочек ляжет у миски). На нижней ступени от
   ласки иногда пугается. Адреса — /api/vasyan/visit (functions/_lib/vasyan-visit.js). Кадры рисует vasyan.js
   (CasualVasyan.svg): у кого своего Васяна нет, он подгружается здесь (CasualUtil.script). Только со входом и только
   у друзей: остальным сервер отвечает ошибкой, и котика нет. При «меньше движения» — без прыжков и летящих сердечек.
   Кошачья дружба: у кого есть свой Васян, может позвать его (кнопка «Позвать своего Васяна»): он садится на баннер слева
   от Васяна друга, а внизу экрана его нет, пока он здесь (событие casualhub:vasyan-away { on } для vasyan.js — и для
   ёлки, tree.js, чтобы подвинулась). Карточка тогда — про котов: их дружба (сервер — pal: bond, level, name, done) и
   «Поиграть» (клубок), «Поесть вместе», «Умыть друг друга» — каждое раз в день на пару; «Увести своего Васяна» — домой.
   Подключает profile/index.html. */
(() => {
  if (!/^\/profile(\/|$)/.test(location.pathname)) return;
  const U = window.CasualUtil || {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'), t = read('casualhub.tokens.v1'); return (u && t && t[u.id]) || ''; };
  const api = (path, body) => fetch('/api' + path, body
    ? { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { authorization: 'Bearer ' + token() } })
    .then((r) => r.json().catch(() => ({})).then((d) => (r.ok ? d : Promise.reject(Object.assign({ status: r.status }, d)))));
  // ступени отношений — как у хозяина (BOND в vasyan.js)
  const BOND = [[0, 'Васян тебя сторонится'], [20, 'Васян к тебе привыкает'], [40, 'Васян тебе доверяет'], [60, 'Васян тебя любит'], [80, 'Васян тебя обожает']];
  const lvOf = (v) => BOND.reduce((k, [min], i) => (v >= min ? i : k), 0);
  const V = () => window.CasualVasyan;
  const ready = () => !!(V() && typeof V().svg === 'function');

  const css = document.createElement('style');
  css.textContent = `
.vv { position: absolute; right: 22px; bottom: 10px; z-index: 3; line-height: 0; }
.vv-cat { display: block; padding: 0; margin: 0; border: 0; background: none; cursor: pointer; line-height: 0; -webkit-tap-highlight-color: transparent; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .2)); }
.vv-cat:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 8px; }
.vv-body { display: block; transform: scaleX(-1); }
.vv-cat svg, .vv-food svg, .vv-dish svg { display: block; }
.vv-cat.hop .vv-body { animation: vv-hop .35s steps(3, jump-none); }
@keyframes vv-hop { 50% { translate: 0 -8px; } }
.vv-dish { position: absolute; right: 100%; bottom: 0; margin-right: -14px; pointer-events: none; }
.vv-bub { position: absolute; left: 50%; bottom: calc(100% + 4px); transform: translateX(-50%); font: 700 15px/1 var(--font-display, system-ui), sans-serif; color: var(--accent); text-shadow: 1px 1px 0 #1B1B1F; white-space: nowrap; pointer-events: none; animation: vv-up 1.4s steps(7) forwards; }
.vv-hf { position: absolute; bottom: 72%; margin-left: -7px; pointer-events: none; line-height: 0; animation: vv-up 1.3s steps(7) forwards; }
@keyframes vv-up { to { translate: 0 -22px; opacity: 0; } }
.vv-pop { position: absolute; right: -8px; bottom: calc(100% + 12px); display: grid; gap: 8px; width: min(264px, calc(100 * var(--vw, 1vw) - 40px)); box-sizing: border-box; padding: 10px 12px 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--ink); box-shadow: 0 14px 32px -16px rgb(0 0 0 / .5); font: 500 13.5px/1.35 var(--font-body, system-ui), sans-serif; text-align: left; white-space: normal; }
.vv-pop[hidden] { display: none; }
.vv-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.vv-hearts { display: inline-flex; gap: 4px; }
.vv-h { position: relative; line-height: 0; }
.vv-h svg:first-child { filter: grayscale(1); opacity: .3; }
.vv-h svg + svg { position: absolute; left: 0; top: 0; }
.vv-h.none svg + svg { display: none; }
.vv-h.half svg + svg { clip-path: inset(0 50% 0 0); }
.vv-x { width: 28px; height: 28px; margin: -4px -6px -4px 0; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--ink-2); cursor: pointer; }
.vv-x:hover { background: color-mix(in srgb, var(--ink) 9%, transparent); color: var(--ink); }
.vv-x:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.vv-lv { margin: 0; font-weight: 700; }
.vv-acts { display: flex; flex-wrap: wrap; gap: 8px; }
.vv-pop .btn { height: 36px; padding: 0 12px; border-radius: 10px; font-size: 13.5px; }
.vv-pop .btn[disabled] { opacity: .55; cursor: default; transform: none; }
.vv-food { display: inline-block; line-height: 0; }
.vv-msg { margin: 0; color: var(--ink-2); font-size: 12.5px; }
.vv-msg:empty { display: none; }
.vv-pal { position: absolute; right: calc(100% + 4px); bottom: 0; display: block; padding: 0; margin: 0; border: 0; background: none; cursor: pointer; line-height: 0; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .2)); -webkit-tap-highlight-color: transparent; }
.vv-pal:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 8px; }
.vv-pal svg, .vv-thing svg { display: block; }
.vv-pal.hop .vv-pbody { display: block; animation: vv-hop .35s steps(3, jump-none); }
.vv-thing { position: absolute; right: 100%; bottom: 0; margin-right: -8px; pointer-events: none; line-height: 0; z-index: 1; }
.vv-thing.up { bottom: 14px; }
.vv-pop .vv-pacts .btn { height: 32px; padding: 0 10px; font-size: 12.5px; }
.vv-pop .vv-call { justify-self: start; height: 30px; padding: 0 10px; font-size: 12.5px; }
.vv-pop [hidden] { display: none !important; }
@media (max-width: 720px) { .vv { right: 16px; bottom: 8px; } }
/* низкий баннер (до ~710 px ширины он 220 px, а обрезает всё, что выше): с надписью в три строки карточка над котиком
   в него не помещалась — сердечки и крестик уходили за край. Пока есть надпись, строка ступени уступает ей место:
   ступень видна по сердечкам (и в их aria-label) */
@media (max-width: 720px) { .vv-pop:has(.vv-msg:not(:empty)) .vv-lv { display: none; } }
/* то же с кнопкой «Позвать своего Васяна» и карточкой котов (три кнопки в два ряда и «Увести…»): отдельной строкой они
   снова выше низкого баннера. Пока баннер невысокий (31vw, до ~1000 px ширины), кнопка стоит в верхней строке, между
   сердечками и крестиком, коротким словом (полное — в подсказке и aria-label), а кнопки котов — пониже ростом */
.vv-call .vv-cs { display: none; }
@media (max-width: 1000px) {
  .vv-pop .vv-call { position: absolute; top: 7px; right: 40px; height: 26px; padding: 0 9px; font-size: 12px; white-space: nowrap; }
  .vv-call .vv-cl { display: none; }
  .vv-call .vv-cs { display: inline; }
  .vv-pop .vv-pacts { gap: 6px; }
  .vv-pop .vv-pacts .btn { height: 28px; padding: 0 8px; font-size: 12px; }
  .vv-pop.pal:has(.vv-msg:not(:empty)) .vv-lv { display: none; }
}
@media (prefers-reduced-motion: reduce) { .vv-cat.hop .vv-body, .vv-pal.hop .vv-pbody, .vv-bub, .vv-hf { animation: none; } }
@media print { .vv { display: none; } }`;

  // ---------- кто в гостях ----------
  const cache = new Map(); // id друга → обещание { состояние } (null — котика нет)
  let cur = null; // { id, d, wrap, cat, body, pop, look, timers }
  const K = () => (innerWidth < 480 ? 2.5 : 3);

  function drop() {
    if (!cur) return;
    sendHome(false);
    clearTimeout(cur.blinkT); clearTimeout(cur.animT); clearTimeout(cur.lockT); clearInterval(cur.tick);
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc);
    if (cur.wrap.isConnected) cur.wrap.remove();
    cur = null;
  }
  // профиль друга на странице: его id (в шапке data-seen), баннер на месте, есть вход
  function check() {
    const hero = document.querySelector('#app .card.hero');
    const seen = hero && hero.querySelector('.who [data-seen]');
    const id = seen ? seen.getAttribute('data-seen') || '' : '';
    const banner = hero && hero.querySelector('#banner');
    if (!banner || !/^[0-9a-f]{24}$/.test(id) || !token()) { drop(); return; }
    if (cur && cur.id === id && cur.wrap.isConnected) return;
    drop();
    let p = cache.get(id);
    if (!p) {
      p = api('/vasyan/visit?id=' + id).then((d) => (d && d.has ? d : null), (e) => { if (!e || !e.status) cache.delete(id); return null; }) // сеть подвела — спросим снова при следующей перерисовке
        .then((d) => (d && !ready() && U.script ? U.script('/vasyan.js', ready).then(() => d, () => null) : d));
      cache.set(id, p);
    }
    p.then((d) => {
      if (!d || !ready() || (cur && cur.id === id)) return;
      // пока ждали ответа, профиль мог смениться или перерисоваться
      const h2 = document.querySelector('#app .card.hero'), s2 = h2 && h2.querySelector('.who [data-seen]'), b2 = h2 && h2.querySelector('#banner');
      if (!b2 || !s2 || s2.getAttribute('data-seen') !== id || b2.querySelector('.vv')) return;
      mount(id, d, b2);
    });
  }

  // ---------- котик и карточка ----------
  function mount(id, d, banner) {
    if (!css.isConnected) document.head.appendChild(css);
    const wrap = document.createElement('div');
    wrap.className = 'vv';
    wrap.innerHTML = '<div class="vv-pop" role="group" aria-label="Васян в гостях" hidden>'
      + '<div class="vv-top"><span class="vv-hearts" role="img"></span>'
      + '<button type="button" class="vv-x" aria-label="Закрыть"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>'
      + '<p class="vv-lv"></p>'
      + '<div class="vv-acts vv-gacts"><button type="button" class="btn primary vv-pet">Погладить</button>'
      + '<button type="button" class="btn ghost vv-treat"><span class="vv-food" aria-hidden="true"></span><span>Угостить</span></button></div>'
      + '<div class="vv-acts vv-pacts" hidden><button type="button" class="btn ghost" data-pal="play">Поиграть</button><button type="button" class="btn ghost" data-pal="share">Поесть вместе</button>'
      + '<button type="button" class="btn ghost" data-pal="groom">Умыть друг друга</button></div>'
      + '<button type="button" class="btn ghost vv-call" hidden><span class="vv-cl">Позвать своего Васяна</span><span class="vv-cs">Позвать</span></button>'
      + '<p class="vv-msg" role="status" aria-live="polite"></p></div>'
      + '<button type="button" class="vv-cat" aria-label="Погладить Васяна" aria-expanded="false"><span class="vv-body"></span></button>';
    banner.appendChild(wrap);
    cur = { id, d, wrap, cat: wrap.querySelector('.vv-cat'), body: wrap.querySelector('.vv-body'), pop: wrap.querySelector('.vv-pop'),
      look: { coat: d.skin, outfit: d.outfit }, busy: false, readyAt: Date.now() + (+d.petIn || 0), blinkT: 0, animT: 0, tick: 0, anim: '' };
    draw('sit');
    paint();
    blink();
    cur.cat.addEventListener('click', () => { open(true); doPet(); });
    wrap.querySelector('.vv-pet').addEventListener('click', () => doPet());
    wrap.querySelector('.vv-treat').addEventListener('click', () => doTreat());
    wrap.querySelectorAll('[data-pal]').forEach((b) => b.addEventListener('click', () => doPal(b.dataset.pal)));
    wrap.querySelector('.vv-call').addEventListener('click', () => { if (cur && cur.pal) sendHome(true); else callMine(); });
    wrap.querySelector('.vv-x').addEventListener('click', () => { open(false); cur && cur.cat.focus(); });
  }
  const draw = (name) => { if (cur) cur.body.innerHTML = V().svg(name, cur.look, K()); };
  // моргает время от времени, пока ничего не делает
  function blink() {
    if (!cur) return;
    clearTimeout(cur.blinkT);
    cur.blinkT = setTimeout(() => {
      if (!cur || !cur.wrap.isConnected) { drop(); return; }
      if (!cur.anim) { draw('blink'); setTimeout(() => { if (cur && !cur.anim) draw('sit'); }, 160); }
      blink();
    }, 2500 + Math.random() * 3500);
  }
  function heartsHTML(v) {
    const H = V().svg('heart', null, 2);
    let s = '';
    for (let i = 0; i < 5; i++) s += `<span class="vv-h ${v >= (i + 1) * 20 ? 'full' : v >= i * 20 + 10 ? 'half' : 'none'}">${H}${H}</span>`;
    return s;
  }
  // карточка по состоянию: сердечки, ступень, угощение дня (сделано — кнопка выключена), таймер паузы
  function paint() {
    if (!cur) return;
    if (cur.pal) { paintPal(); return; }
    paintCall();
    cur.pop.querySelector('.vv-gacts').hidden = false; cur.pop.querySelector('.vv-pacts').hidden = true;
    const d = cur.d, lv = BOND[lvOf(+d.bond || 0)][1];
    const hs = cur.pop.querySelector('.vv-hearts');
    hs.innerHTML = heartsHTML(+d.bond || 0);
    hs.setAttribute('aria-label', lv);
    cur.pop.querySelector('.vv-lv').textContent = lv;
    const tb = cur.pop.querySelector('.vv-treat'), food = d.treat && d.treat.food, done = !!(d.treat && d.treat.done);
    tb.querySelector('.vv-food').innerHTML = food ? V().svg('food.' + food, null, 2) : '';
    tb.disabled = done;
    tb.title = done ? 'Сегодня ты уже угощал Васяна' : 'Угощение дня';
  }
  // надпись под кнопками; любая другая надпись останавливает отсчёт паузы
  const msgEl = () => cur.pop.querySelector('.vv-msg');
  function msg(text) { if (!cur) return; clearInterval(cur.tick); cur.waiting = false; msgEl().textContent = text || ''; }
  // пауза: «Погладить» выключена до readyAt
  function lockPet() {
    const c = cur;
    if (!c) return;
    const btn = c.pop.querySelector('.vv-pet'), left = c.readyAt - Date.now();
    clearTimeout(c.lockT);
    btn.disabled = left > 0;
    if (left > 0) c.lockT = setTimeout(() => { if (cur === c) btn.disabled = false; }, left + 50);
  }
  // сколько ждать до следующего раза — пока карточка открыта и ничего другого не написано
  function countdown() {
    const c = cur;
    if (!c) return;
    clearInterval(c.tick);
    const show = () => {
      if (cur !== c) { clearInterval(c.tick); return; }
      const left = Math.ceil((c.readyAt - Date.now()) / 1000);
      if (left <= 0 || c.pop.hidden) { clearInterval(c.tick); if (c.waiting) { c.waiting = false; msgEl().textContent = ''; } return; }
      c.waiting = true;
      msgEl().textContent = `Погладить снова можно через ${left} с`;
    };
    show();
    c.tick = setInterval(show, 1000);
  }
  function open(on) {
    if (!cur) return;
    cur.pop.hidden = !on;
    cur.cat.setAttribute('aria-expanded', String(on));
    if (on) { paint(); lockPet(); if (Date.now() < cur.readyAt) countdown(); document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', esc); }
    else { clearInterval(cur.tick); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc); }
  }
  const outside = (e) => { if (cur && !cur.wrap.contains(e.target)) open(false); };
  const esc = (e) => { if (e.key === 'Escape' && cur && !cur.pop.hidden) { open(false); cur.cat.focus(); } };

  // ---------- повадки ----------
  function hop() { if (!cur || calm) return; cur.cat.classList.remove('hop'); void cur.cat.offsetWidth; cur.cat.classList.add('hop'); }
  function bubble(text) {
    if (!cur) return;
    cur.wrap.querySelectorAll(':scope > .vv-bub').forEach((b) => b.remove());
    const b = document.createElement('span');
    b.className = 'vv-bub';
    b.textContent = text;
    cur.wrap.appendChild(b);
    setTimeout(() => b.remove(), 1400);
  }
  function flyHearts(n) {
    if (!cur || calm) return;
    const H = V().svg('heart', null, 2);
    for (let i = 0; i < n; i++) {
      const h = document.createElement('span');
      h.className = 'vv-hf';
      h.innerHTML = H;
      h.style.left = 25 + Math.random() * 50 + '%';
      h.style.animationDelay = i * 0.2 + 's';
      cur.wrap.appendChild(h);
      setTimeout(() => h.remove(), 1400 + i * 200);
    }
  }
  // кадры по очереди (frames) каждые ms, всего dur мс, потом — сидит
  function play(kind, frames, ms, dur, done) {
    if (!cur) return;
    // коты заняты встречей (both): кадры Васяна друга рисует она — два таймера рисовали бы его наперебой
    if (cur.anim === 'pal') { if (done) done(); return; }
    clearTimeout(cur.animT);
    cur.anim = kind;
    const t0 = Date.now();
    const step = (i) => {
      if (!cur) return;
      if (Date.now() - t0 >= dur) { cur.anim = ''; draw('sit'); if (done) done(); return; }
      draw(frames[calm ? 0 : i % frames.length]);
      cur.animT = setTimeout(() => step(i + 1), ms);
    };
    step(0);
  }
  // погладить: мурчит сразу, сервер решает, засчитано ли. На нижней ступени иногда пугается
  async function doPet() {
    if (!cur || cur.busy) return;
    const c = cur;
    if (Date.now() < c.readyAt) { hop(); bubble('мяу?'); countdown(); return; }
    c.busy = true;
    const was = lvOf(+c.d.bond || 0);
    if (was === 0 && Math.random() < 0.4) { play('scared', ['scared'], 700, 700); bubble('!'); }
    else { play('purr', ['purr', 'purrB'], 320, 2400); bubble('мрр…'); }
    try {
      const r = await api('/vasyan/visit', { id: c.id, act: 'pet' });
      if (cur !== c) return;
      c.d = { ...c.d, ...r };
      c.readyAt = Date.now() + (+r.petIn || 0);
      cacheNow(c);
      paint();
      flyHearts(r.counted ? 3 : 1);
      lockPet();
      // новая ступень и «за сегодня уже выросли» — остаются надписью; иначе после мурчания — сколько ждать до следующего
      // раза (если за это время не написали другого — угостили)
      if (lvOf(+r.bond || 0) > was) { hop(); msg(BOND[lvOf(+r.bond)][1]); }
      else if (!r.counted) msg('Сегодня отношения от поглаживаний уже выросли. Угости Васяна или приходи завтра');
      else { msg(''); setTimeout(() => { if (cur === c && !c.pop.hidden && !msgEl().textContent) countdown(); }, 2600); }
    } catch (e) {
      if (cur !== c) return;
      if (e.status === 429 && e.petIn) { c.readyAt = Date.now() + e.petIn; lockPet(); countdown(); }
      else msg(e.error || 'Не получилось. Попробуй ещё раз');
    } finally { c.busy = false; }
  }
  // угостить: угощение дня появляется перед мордочкой, Васян ест, потом — сердечки
  async function doTreat() {
    if (!cur || cur.busy || (cur.d.treat && cur.d.treat.done)) return;
    const c = cur;
    c.busy = true;
    const was = lvOf(+c.d.bond || 0);
    try {
      const r = await api('/vasyan/visit', { id: c.id, act: 'treat' });
      if (cur !== c) return;
      c.d = { ...c.d, ...r };
      cacheNow(c);
      paint();
      const dish = document.createElement('span');
      dish.className = 'vv-dish';
      dish.innerHTML = V().svg('food.' + r.food, null, K());
      c.wrap.appendChild(dish);
      play('eat', ['eatA', 'eatB'], 230, 2600, () => { dish.remove(); bubble('ням!'); flyHearts(3); hop(); });
      msg(lvOf(+r.bond || 0) > was ? BOND[lvOf(+r.bond)][1] : 'Ням! Хозяин найдёт кусочек у миски');
    } catch (e) {
      if (cur !== c) return;
      if (e.status === 409) { c.d = { ...c.d, treat: { ...(c.d.treat || {}), done: true } }; cacheNow(c); paint(); }
      msg(e.error || 'Не получилось. Попробуй ещё раз');
    } finally { c.busy = false; }
  }
  // ---------- кошачья дружба: мой Васян в гостях у Васяна друга ----------
  const mineLook = () => ({ coat: V().skin ? V().skin() : 'classic', outfit: V().outfit ? V().outfit() : 'none' });
  // vasyan.js прячет моего Васяна внизу экрана, пока он здесь; ёлка (tree.js) двигается левее
  const away = (on) => document.dispatchEvent(new CustomEvent('casualhub:vasyan-away', { detail: { on } }));
  // кнопка «Позвать своего Васяна» / «Увести своего Васяна» — у кого он есть
  function paintCall() {
    const b = cur.pop.querySelector('.vv-call'), pal = cur.d.pal;
    b.hidden = !(pal && pal.mine && V().skin);
    // полная подпись и короткая — для низкого баннера (какая видна, решает CSS)
    const long = cur.pal ? 'Увести своего Васяна' : 'Позвать своего Васяна';
    b.querySelector('.vv-cl').textContent = long;
    b.querySelector('.vv-cs').textContent = cur.pal ? 'Домой' : 'Позвать';
    b.title = long; b.setAttribute('aria-label', long);
    cur.pop.classList.toggle('pal', !!cur.pal);
  }
  // карточка про котов: сердечки — их дружба, ступень, что сегодня уже делали
  function paintPal() {
    const c = cur, p = c.d.pal || {}, hs = c.pop.querySelector('.vv-hearts');
    hs.innerHTML = heartsHTML(+p.bond || 0);
    hs.setAttribute('aria-label', p.name || '');
    c.pop.querySelector('.vv-lv').innerHTML = '<span>Коты:</span> ' + U.esc(p.name || '');
    c.pop.querySelector('.vv-gacts').hidden = true;
    c.pop.querySelector('.vv-pacts').hidden = false;
    c.pop.querySelectorAll('[data-pal]').forEach((b) => { const done = !!(p.done && p.done[b.dataset.pal]); b.disabled = done; b.title = done ? 'Сегодня уже' : ''; });
    paintCall();
  }
  function callMine() {
    const c = cur;
    if (!c || c.pal || !(c.d.pal && c.d.pal.mine) || !V().skin) return;
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'vv-pal'; el.setAttribute('aria-label', 'Твой Васян');
    el.innerHTML = '<span class="vv-pbody"></span>';
    el.addEventListener('click', () => open(true));
    c.wrap.appendChild(el);
    c.pal = { el, body: el.querySelector('.vv-pbody'), animT: 0, blinkT: 0, anim: '' };
    drawMine('sit');
    blinkMine();
    away(true);
    hopMine();
    paint();
    msg('Твой Васян пришёл в гости');
  }
  function sendHome(talk) {
    const c = cur;
    if (!c || !c.pal) return;
    clearTimeout(c.pal.animT); clearTimeout(c.pal.blinkT);
    palClean(c);
    c.pal.el.remove();
    c.pal = null; c.anim = '';
    away(false);
    if (talk) { draw('sit'); paint(); msg('Твой Васян пошёл домой'); }
  }
  const drawMine = (name) => { if (cur && cur.pal) cur.pal.body.innerHTML = V().svg(name, mineLook(), K()); };
  function blinkMine() {
    const c = cur;
    if (!c || !c.pal) return;
    clearTimeout(c.pal.blinkT);
    c.pal.blinkT = setTimeout(() => {
      if (cur !== c || !c.pal) return;
      if (!c.pal.anim) { drawMine('blink'); setTimeout(() => { if (cur === c && c.pal && !c.pal.anim) drawMine('sit'); }, 160); }
      blinkMine();
    }, 2200 + Math.random() * 3800);
  }
  function hopMine() { if (!cur || !cur.pal || calm) return; const el = cur.pal.el; el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }
  // оба кота: кадры по очереди (мой — mine, друга — theirs) каждые ms, всего dur мс; потом — сидят
  function both(mine, theirs, ms, dur, done) {
    const c = cur;
    if (!c || !c.pal) return;
    clearTimeout(c.pal.animT); clearTimeout(c.animT);
    c.pal.anim = c.anim = 'pal';
    const t0 = Date.now();
    const step = (i) => {
      if (cur !== c || !c.pal) return;
      if (Date.now() - t0 >= dur) { c.pal.anim = c.anim = ''; drawMine('sit'); draw('sit'); if (done) done(); return; }
      drawMine(mine[calm ? 0 : i % mine.length]); draw(theirs[calm ? 0 : i % theirs.length]);
      c.pal.animT = setTimeout(() => step(i + 1), ms);
    };
    step(0);
  }
  // вещь между котами: клубок, миска с едой
  function thing(svg) { const n = document.createElement('span'); n.className = 'vv-thing'; n.innerHTML = svg; cur.wrap.appendChild(n); return n; }
  // клубок, миска и таймеры прошлой встречи — прочь
  function palClean(c) {
    clearInterval(c.pal.roll); clearInterval(c.pal.hops);
    c.wrap.querySelectorAll('.vv-thing').forEach((n) => n.remove());
  }
  function animatePal(act, done) {
    const c = cur;
    if (!c || !c.pal) return;
    // прошлая встреча ещё шла (нажали «Поесть вместе», пока играли): both() её обрывает, и её конец не наступит —
    // клубок остался бы лежать, а коты прыгали бы до ухода
    palClean(c);
    if (act === 'play') {
      // клубок катается между ними, коты по очереди на него прыгают
      const y = thing(V().svg('yarnA', null, K()));
      let k = 0;
      c.pal.roll = setInterval(() => { if (!y.isConnected) return; y.innerHTML = V().svg(k++ % 2 ? 'yarnB' : 'yarnA', null, K()); }, 200);
      c.pal.hops = setInterval(() => { if (cur === c && c.pal) { hop(); hopMine(); } }, 700);
      both(['jump', 'walkA', 'walkB'], ['walkB', 'jump', 'walkA'], 220, 2400, () => { clearInterval(c.pal && c.pal.roll); clearInterval(c.pal && c.pal.hops); y.remove(); done(); });
    } else if (act === 'share') {
      // едят из одной миски — угощение дня
      const dish = thing(V().svg('food.' + ((c.d.treat && c.d.treat.food) || 'kibble'), null, K()));
      both(['eatA', 'eatB'], ['eatB', 'eatA'], 230, 2600, () => { dish.remove(); done(); });
    } else {
      // умывают друг друга: сначала мой лижет, а тот мурчит, потом наоборот
      both(['lickA', 'lickB'], ['purr', 'purrB'], 260, 1500, () => both(['purr', 'purrB'], ['lickA', 'lickB'], 260, 1500, done));
    }
  }
  const PAL_DONE = { play: 'Поиграли с клубком', share: 'Поели вместе', groom: 'Умыли друг друга' };
  async function doPal(act) {
    if (!cur || cur.busy) return;
    const c = cur;
    if (!c.pal) callMine();
    if (!c.pal) return;
    c.busy = true;
    const was = +(c.d.pal && c.d.pal.level) || 0;
    try {
      const r = await api('/vasyan/visit', { id: c.id, act });
      if (cur !== c) return;
      c.d = { ...c.d, ...r };
      cacheNow(c);
      paint();
      animatePal(act, () => { if (cur !== c) return; flyHearts(3); hop(); hopMine(); bubble('мрр…'); });
      msg(r.pal && +r.pal.level > was ? 'Коты теперь: ' + r.pal.name : PAL_DONE[act]);
    } catch (e) {
      if (cur !== c) return;
      if (e.pal) { c.d = { ...c.d, pal: e.pal }; cacheNow(c); paint(); }
      msg(e.error || 'Не получилось. Попробуй ещё раз');
    } finally { c.busy = false; }
  }
  // профиль перерисуется — котик вернётся с тем, что уже знаем
  const cacheNow = (c) => cache.set(c.id, Promise.resolve(c.d));

  // профиль рисуется скриптом и перерисовывается целиком: следим за #app
  // (кадры самого котика — не повод: они меняются внутри .vv)
  let moT = 0;
  const watch = () => {
    const app = document.getElementById('app');
    if (!app) return;
    new MutationObserver((list) => {
      if (cur && list.every((m) => cur.wrap.contains(m.target))) return;
      clearTimeout(moT); moT = setTimeout(check, 120);
    }).observe(app, { childList: true, subtree: true });
    check();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  // вошли, вышли или сменили аккаунт — здесь (casualhub:auth) или в другой вкладке (storage): что знали про отношения,
  // было для прошлого входа. Сигнал приходит и при первой синхронизации — тогда вход тот же, и котика не трогаем
  let seenTk = token();
  const authMaybe = () => { const t = token(); if (t === seenTk) return; seenTk = t; cache.clear(); drop(); check(); };
  document.addEventListener('casualhub:auth', authMaybe);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') authMaybe(); });
})();
