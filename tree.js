/* Казуал Хаб: «Ёлка» — новогодняя ёлка на баннере профиля, с 1 декабря по 10 января (сервер — functions/_lib/tree.js,
   адрес /api/tree). В своём профиле — своя ёлка: кто из друзей повесил игрушку и у кого под ней подарок, а что внутри —
   в новогоднюю ночь: пожелания и подарки приходят письмами в «Почту», и до 10 января пожелания видны и в окне ёлки.
   В профиле друга — его ёлка: повесить свою игрушку (одну, вид — TOY), написать пожелание и положить подарок рофланами;
   до 23:59 31 декабря всё можно поменять или снять. Игрушки висят по местам SLOTS в том порядке, в каком их повесили
   (не поместились — «+N» у ёлки, в окне видны все), коробки подарков стоят под ёлкой (не больше BOX_AT).
   Если на баннере сидит Васян друга (vasyan-visit.js), он иногда сбивает игрушку лапой: она падает на баннер, нажми —
   повиснет обратно (только на экране, сервер об этом не знает). Ёлка и игрушки — пиксельные svg из сеток строк ниже;
   окно — своё (.tr-sheet, карточка .tr-card — в правилах карточек файлов видов /ui/*.css). Только со входом, только
   хозяину и друзьям; при «меньше движения» гирлянда не мигает и игрушки не падают. Подключает profile/index.html. */
(() => {
  if (!/^\/profile(\/|$)/.test(location.pathname)) return;
  const U = window.CasualUtil || {};
  const esc = U.esc;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'), t = read('casualhub.tokens.v1'); return (u && t && t[u.id]) || ''; };
  const api = (path, body) => fetch('/api' + path, body
    ? { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { authorization: 'Bearer ' + token() }, cache: 'no-store' })
    .then((r) => r.json().catch(() => ({})).then((d) => (r.ok ? d : Promise.reject(Object.assign({ status: r.status }, d)))));

  // ---------- пиксели ----------
  const INK = '#1B1B1F';
  const PAL = { K: INK, W: '#FFFFFF', R: '#E8483B', r: '#B32F27', B: '#3D7BE0', b: '#2A55A6', Y: '#FFD23F', O: '#E39B14', o: '#FF9A2E', n: '#D9731A',
    G: '#3FA34D', S: '#8CC8F0', s: '#5E9CC9', F: '#BFE3FF', C: '#4F9D3A', L: '#9BD66F', P: '#B35CD9',
    g: '#2E8B4E', d: '#1D6236', l: '#55BF78', T: '#8A5A33', t: '#62391F' };
  // игрушки — сетки 5×5; id и порядок — TOYS в functions/_lib/tree.js
  const TOY = {
    ball: { name: 'Красный шар', rows: ['.RRR.', 'RWRRR', 'RRRRR', 'RRRRr', '.rrr.'] },
    blue: { name: 'Синий шар', rows: ['.BBB.', 'BWBBB', 'BBBBB', 'BBBBb', '.bbb.'] },
    bell: { name: 'Колокольчик', rows: ['..Y..', '.YYY.', '.WYY.', 'YYYYO', '..O..'] },
    star: { name: 'Звезда', rows: ['..Y..', '..Y..', 'YYYYY', '.YYO.', '.Y.O.'] },
    flake: { name: 'Снежинка', rows: ['W.W.W', '.WFW.', 'WFFFW', '.WFW.', 'W.W.W'] },
    mandarin: { name: 'Мандарин', rows: ['...G.', '.ooG.', 'ooooo', 'oooon', '.onn.'] },
    fish: { name: 'Рыбка', rows: ['.....', '.SS.S', 'SKSSS', '.ss.s', '.....'] },
    cuke: { name: 'Огурец', rows: ['...CC', '..CLC', '.CLC.', 'CLC..', 'CC...'] },
  };
  const TOYS = Object.keys(TOY);
  // обводка в пиксель вокруг всего непустого (как у Васяна): на любом баннере видно
  function outlined(rows) {
    const H = rows.length + 2, W = rows[0].length + 2;
    const g = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => { const r = rows[y - 1], c = r && r[x - 1]; return c && c !== '.' ? c : '.'; }));
    const add = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (g[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const v = g[y + dy] && g[y + dy][x + dx]; return v && v !== '.' && v !== 'K'; })) add.push([x, y]);
    }
    for (const [x, y] of add) g[y][x] = 'K';
    return g;
  }
  // сетка → svg: пиксели одного цвета — одним path, подряд по строке — одним прямоугольником
  function svg(g, k, extra = '') {
    const H = g.length, W = g[0].length, by = new Map();
    for (let y = 0; y < H; y++) for (let x = 0; x < W;) {
      const c = g[y][x];
      if (c === '.' || !PAL[c]) { x++; continue; }
      let e = x + 1;
      while (e < W && g[y][e] === c) e++;
      by.set(c, (by.get(c) || '') + `M${x} ${y}h${e - x}v1h-${e - x}z`);
      x = e;
    }
    let r = '';
    for (const [c, d] of by) r += `<path fill="${PAL[c]}" d="${d}"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="${W * k}" height="${H * k}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${r}${extra}</svg>`;
  }
  const memo = new Map();
  const once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };
  const toySvg = (id, k) => once(`toy|${id}|${k}`, () => svg(outlined((TOY[id] || TOY.ball).rows), k));
  // коробка подарка: цвет коробки и ленты
  const BOX = ['.Y.Y.', 'CCYCC', 'YYYYY', 'CCYCC'];
  const BOX_COL = [['R', 'Y'], ['B', 'W'], ['P', 'Y'], ['o', 'W']];
  const boxRows = (i) => { const [c, y] = BOX_COL[i % BOX_COL.length]; return BOX.map((row) => row.replace(/C/g, c).replace(/Y/g, y)); };
  const boxSvg = (i, k) => once(`box|${i}|${k}`, () => svg(outlined(boxRows(i)), k));

  // ёлка 27×31 (до обводки): звезда, три яруса, ствол; коробки — на полу у ствола
  const TW = 27, TH = 31, CX = 13;
  const STAR = ['..Y..', '..Y..', 'YYYYY', '.YYO.', '.Y.O.'];
  const TIERS = [[19, 26, 6], [12, 18, 4], [5, 11, 1]]; // [первая строка, последняя, полуширина вверху]: нижний рисуется первым
  const BOX_AT = [[5, 27], [17, 27], [0, 27], [22, 27]]; // левый верх коробки
  // места игрушек (центр сетки 5×5) — в том порядке, в каком их занимают
  const SLOTS = [[13, 16], [8, 21], [18, 21], [13, 10], [8, 14], [18, 14], [4, 24], [22, 24], [13, 23], [11, 7], [15, 19]];
  function treeGrid(boxes) {
    const g = Array.from({ length: TH }, () => Array(TW).fill('.'));
    const put = (x, y, c) => { if (x >= 0 && x < TW && y >= 0 && y < TH) g[y][x] = c; };
    for (let y = 27; y < TH; y++) for (let x = CX - 2; x <= CX + 2; x++) put(x, y, x === CX - 2 || y === TH - 1 ? 't' : 'T');
    for (const [y0, y1, hw0] of TIERS) {
      for (let y = y0; y <= y1; y++) {
        const hw = hw0 + y - y0;
        for (let x = CX - hw; x <= CX + hw; x++) put(x, y, y === y1 || x === CX - hw ? 'd' : x === CX + hw || (x * 3 + y * 5) % 11 === 0 ? 'l' : 'g');
      }
    }
    STAR.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') put(CX - 2 + x, y, c); }));
    for (let i = 0; i < Math.min(boxes, BOX_AT.length); i++) {
      const [bx, by] = BOX_AT[i];
      boxRows(i).forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') put(bx + x, by + y, c); }));
    }
    return g;
  }
  // гирлянда: огоньки по диагонали каждого яруса, через один мигают в другую фазу
  const LIGHTS = (() => {
    const out = [], col = ['#FF4D4D', '#FFE14D', '#6FB6FF'];
    TIERS.forEach(([y0, y1, hw0], ti) => {
      const left = ti % 2 === 0; // ярусы — в разные стороны
      for (let i = 0, y = y0 + 1; y < y1; i++, y++) {
        const hw = hw0 + y - y0, x = left ? CX - hw + 1 + i * 2 : CX + hw - 1 - i * 2;
        if (Math.abs(x - CX) < hw) out.push([x, y, col[out.length % col.length], out.length % 2 ? 'b' : 'a']);
      }
    });
    return out;
  })();
  const treeSvg = (k, boxes) => once(`tree|${k}|${boxes}`, () => {
    const lights = LIGHTS.map(([x, y, c, ph]) => `<rect class="tr-l ${ph}" x="${x + 1}" y="${y + 1}" width="1" height="1" fill="${c}"/>`).join('');
    return svg(outlined(treeGrid(boxes)), k, lights);
  });

  const css = document.createElement('style');
  css.id = 'tr-style';
  css.textContent = `
/* свой класс, а не .tr: .tr в профиле — полоски прогресса ачивок, общее правило делало их невидимыми. Слой ниже Васяна друга (.vv, 3): его карточка, сердечки и клубок — поверх ёлки */
.tr-ban { position: absolute; right: 22px; bottom: 10px; z-index: 2; line-height: 0; }
.banner:has(.vv) .tr-ban { right: calc(22px + var(--tr-vv, 72px) + 10px); }
.banner.posing .tr-ban { display: none; }
.tr-tree { display: block; padding: 0; margin: 0; border: 0; background: none; cursor: pointer; line-height: 0; -webkit-tap-highlight-color: transparent; filter: drop-shadow(0 3px 0 rgb(0 0 0 / .2)); }
.tr-tree:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 8px; }
.tr-tree svg, .tr-toy svg { display: block; }
.tr-l { animation: tr-blink 1.6s steps(1) infinite; }
.tr-l.b { animation-delay: -.8s; }
@keyframes tr-blink { 50% { opacity: .2; } }
.tr-ban.wob .tr-tree svg { animation: tr-wob .45s steps(3); }
@keyframes tr-wob { 33% { translate: -2px 0; } 66% { translate: 2px 0; } }
.tr-toys { position: absolute; inset: 0; pointer-events: none; }
.tr-toy { position: absolute; line-height: 0; }
.tr-toy.fall { animation: tr-fall .6s steps(6) forwards; pointer-events: auto; cursor: pointer; }
.tr-toy.back { animation: tr-back .35s steps(4); }
@keyframes tr-fall { to { translate: var(--fx, 0) var(--fy, 40px); } }
@keyframes tr-back { from { translate: var(--fx, 0) var(--fy, 40px); } }
.tr-more { position: absolute; right: -6px; top: 18%; padding: 2px 6px; border-radius: 999px; background: rgb(10 12 18 / .65); color: #fff; font: 700 12px/1.3 var(--font-body, system-ui), sans-serif; pointer-events: none; }
@media (max-width: 720px) { .tr-ban { right: 16px; bottom: 8px; } .banner:has(.vv) .tr-ban { right: calc(16px + var(--tr-vv, 60px) + 8px); } }
@media (prefers-reduced-motion: reduce) { .tr-l, .tr-ban.wob .tr-tree svg, .tr-toy.fall, .tr-toy.back { animation: none; } }
@media print { .tr-ban, .tr-sheet { display: none; } }
.tr-sheet { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; overscroll-behavior: contain;
  padding: max(16px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px));
  background: rgb(5 6 10 / .55); }
.tr-sheet[hidden] { display: none; }
.tr-card { width: min(470px, 100%); max-height: 100%; min-height: 0; overflow: auto; overscroll-behavior: contain; box-sizing: border-box; display: grid; align-content: start; gap: 14px;
  padding: 18px 20px 20px; background: var(--panel); color: var(--ink); border: 1px solid var(--line); border-radius: 20px; box-shadow: 0 30px 70px -30px rgb(0 0 0 / .6);
  font: 500 14px/1.4 var(--font-body, system-ui), sans-serif; text-align: left; }
.tr-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.tr-head h2 { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: 28px; line-height: 1; }
.tr-head small { display: block; margin-top: 6px; color: var(--ink-2); font-size: 13px; line-height: 1.4; }
.tr-x { flex: none; width: 40px; height: 40px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); color: var(--ink); font-size: 18px; cursor: pointer; }
.tr-x:hover { border-color: var(--accent); }
.tr-x:focus-visible, .tr-card button:focus-visible, .tr-wish:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tr-sec { display: grid; gap: 8px; margin: 0; }
.tr-lbl { font-size: 13px; font-weight: 700; color: var(--ink-2); }
.tr-pick { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; }
.tr-pick button { display: grid; place-items: center; height: 44px; padding: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); cursor: pointer; }
.tr-pick button[aria-pressed="true"], .tr-gifts button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); background: var(--accent-soft); }
.tr-wish { display: block; width: 100%; min-height: 76px; box-sizing: border-box; resize: vertical; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); color: var(--ink); font: inherit; }
.tr-cnt { justify-self: end; margin-top: -4px; font-size: 12px; color: var(--ink-3); }
.tr-cnt.over { color: var(--bad-ink); font-weight: 700; }
.tr-gifts { display: flex; flex-wrap: wrap; gap: 6px; }
.tr-gifts button { display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel-2); color: var(--ink); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.tr-gifts button:disabled { opacity: .45; cursor: not-allowed; }
.tr-coin { width: 14px; height: 14px; flex: none; }
.tr-note { margin: 0; font-size: 12.5px; color: var(--ink-2); }
.tr-acts { display: flex; flex-wrap: wrap; gap: 8px; }
.tr-acts .btn { height: 40px; padding: 0 16px; border-radius: 12px; }
.tr-msg { margin: 0; font-size: 13px; color: var(--ink-2); }
.tr-msg:empty { display: none; }
.tr-msg.err { color: var(--bad-ink); font-weight: 600; }
.tr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.tr-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); }
.tr-list li > span:first-child { line-height: 0; }
.tr-who { display: grid; gap: 1px; min-width: 0; }
.tr-who b { overflow-wrap: anywhere; }
.tr-who small { color: var(--ink-3); font-size: 12px; overflow-wrap: anywhere; }
.tr-who q { margin-top: 3px; color: var(--ink); font-size: 13.5px; overflow-wrap: anywhere; }
.tr-me { font-style: normal; font-size: 11.5px; font-weight: 700; color: var(--accent); }
.tr-gift { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 700; white-space: nowrap; line-height: 1; }
.tr-drop { height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 999px; background: transparent; color: var(--ink-2); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.tr-drop:hover, .tr-drop.armed { border-color: var(--bad-ink); color: var(--bad-ink); }
.tr-empty { margin: 0; color: var(--ink-2); font-size: 13.5px; }
@media (max-width: 560px) {
  .tr-sheet { place-items: end stretch; padding: 0; }
  .tr-card { width: 100%; max-height: calc(90 * var(--dvh, 1vh)); border-bottom: 0; border-radius: 20px 20px 0 0;
    padding: 16px max(16px, env(safe-area-inset-right, 0px)) calc(18px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)); }
  .tr-pick { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}`;

  // ---------- чья ёлка на странице ----------
  const cache = new Map(); // id друга ('' — своя) → обещание { состояние } (null — ёлки нет)
  let cur = null; // { id, s, wrap, banner, swatT, nyT }
  const K = () => (innerWidth < 480 ? 2.5 : 3);
  // профиль на странице: друг — id в шапке (data-seen, как у vasyan-visit.js), свой — есть кнопка баннера (только у себя)
  function who() {
    const hero = document.querySelector('#app .card.hero');
    const banner = hero && hero.querySelector('#banner');
    if (!banner || !token()) return null;
    const seen = hero.querySelector('.who [data-seen]');
    const id = seen ? seen.getAttribute('data-seen') || '' : '';
    if (id) return /^[0-9a-f]{24}$/.test(id) ? { id, banner } : null;
    return banner.querySelector('#banBtn') ? { id: '', banner } : null;
  }
  const load = (id) => {
    let p = cache.get(id);
    if (!p) {
      p = api('/tree' + (id ? '?id=' + id : '')).then((d) => (d && d.phase && d.phase !== 'off' ? d : null), (e) => { if (!e || !e.status) cache.delete(id); return null; });
      cache.set(id, p);
    }
    return p;
  };
  function drop() {
    if (!cur) return;
    clearTimeout(cur.swatT); clearTimeout(cur.nyT);
    if (cur.wrap.isConnected) cur.wrap.remove();
    cur = null;
    close();
  }
  function check() {
    const w = who();
    if (!w) { drop(); return; }
    if (cur && cur.id === w.id && cur.wrap.isConnected && cur.banner === w.banner) { place(); return; }
    drop();
    load(w.id).then((s) => {
      if (!s || (cur && cur.id === w.id && cur.wrap.isConnected)) return;
      const w2 = who(); // пока ждали ответа, профиль мог смениться или перерисоваться
      if (!w2 || w2.id !== w.id || w2.banner.querySelector('.tr-ban')) return;
      mount(w.id, s, w2.banner);
    });
  }

  // ---------- ёлка на баннере ----------
  function mount(id, s, banner) {
    if (!css.isConnected) document.head.appendChild(css);
    const wrap = document.createElement('div');
    wrap.className = 'tr-ban';
    banner.appendChild(wrap);
    cur = { id, s, wrap, banner, swatT: 0, nyT: 0 };
    paint();
    swatLater();
    nyLater();
  }
  // Васян друга сидит справа: ёлка встаёт левее него (ширина котика — по его картинке)
  function place() {
    if (!cur) return;
    // рядом с ним сел и мой Васян (vasyan-visit.js, кошачья дружба) — ёлка ещё левее
    const v = cur.banner.querySelector('.vv-body svg'), p = cur.banner.querySelector('.vv-pal svg');
    if (v) cur.wrap.style.setProperty('--tr-vv', ((+v.getAttribute('width') || 72) + (p ? (+p.getAttribute('width') || 72) + 4 : 0)) + 'px');
  }
  document.addEventListener('casualhub:vasyan-away', () => setTimeout(place, 0));
  function paint() {
    if (!cur) return;
    const s = cur.s, k = K(), toys = s.toys || [];
    const shown = toys.slice(0, SLOTS.length);
    const boxes = toys.filter((t) => t.gift).length;
    cur.wrap.innerHTML = `<button type="button" class="tr-tree" aria-haspopup="dialog" aria-label="${s.mine ? 'Твоя ёлка' : 'Ёлка друга'}">${treeSvg(k, boxes)}</button>`
      + `<span class="tr-toys" aria-hidden="true">${shown.map((t, i) => `<span class="tr-toy" data-i="${i}" style="left:${(SLOTS[i][0] - 2) * k}px;top:${(SLOTS[i][1] - 2) * k}px">${toySvg(t.toy, k)}</span>`).join('')}</span>`
      + (toys.length > SLOTS.length ? `<span class="tr-more" aria-hidden="true">+${toys.length - SLOTS.length}</span>` : '');
    cur.wrap.querySelector('.tr-tree').addEventListener('click', () => open());
    cur.wrap.querySelectorAll('.tr-toy').forEach((el) => el.addEventListener('click', () => hangBack(el)));
    place();
  }
  // Новый год наступит, пока страница открыта, — перечитать ёлку (откроются пожелания); то же — в 23:59
  // Через сколько сработать таймеру: сразу после срока, с разбросом в пару секунд (вкладки не приходят разом). До срока
  // далеко — заглянуть через NY_FAR и посчитать снова: setTimeout дольше ~24 дней срабатывает сразу, а вкладка может
  // простоять и сутки. Срок по часам страницы прошёл, а сервер отвечает по-старому (часы устройства спешат) — спрашивать
  // раз в NY_LATE, а не каждые три секунды. 0 — ждать нечего
  const NY_FAR = 12 * 36e5, NY_LATE = 60e3;
  const nyAt = (s) => (s.phase === 'open' ? +s.lock : s.phase === 'lock' ? +s.ny : 0) || 0;
  const nyDelay = (s, now, rnd = Math.random()) => {
    const at = nyAt(s), wait = at - now;
    return !at ? 0 : wait > NY_FAR ? NY_FAR : wait < 0 ? NY_LATE : wait + 1500 + rnd * 3000;
  };
  window.CasualTree = { nyDelay }; // для tests/tree.test.mjs
  function nyLater() {
    if (!cur) return;
    clearTimeout(cur.nyT);
    const ms = nyDelay(cur.s, Date.now());
    if (!ms) return;
    const c = cur;
    c.nyT = setTimeout(() => {
      if (cur !== c) return;
      if (nyAt(c.s) > Date.now()) { nyLater(); return; } // срок ещё впереди: это была проверка «не пора ли»
      cache.delete(c.id); refresh();
    }, ms);
  }
  async function refresh() {
    if (!cur) return;
    const c = cur;
    const s = await load(c.id);
    if (cur !== c || !s) return;
    set(s);
  }
  // новое состояние: ёлка на баннере, окно (если открыто) и кэш
  function set(s) {
    if (!cur) return;
    cur.s = s;
    cache.set(cur.id, Promise.resolve(s));
    paint();
    nyLater();
    if (!sheet.hidden) render();
  }

  // ---------- Васян сбивает игрушку ----------
  function swatLater() {
    if (!cur || calm) return;
    clearTimeout(cur.swatT);
    const c = cur;
    c.swatT = setTimeout(() => { if (cur === c) { swat(); swatLater(); } }, 25e3 + Math.random() * 35e3);
  }
  function swat() {
    if (!cur || document.hidden || !sheet.hidden) return;
    const cat = cur.banner.querySelector('.vv-cat');
    if (!cat || cat.getAttribute('aria-expanded') === 'true') return; // котика нет или с ним сейчас играют
    const hung = [...cur.wrap.querySelectorAll('.tr-toy:not(.fall)')];
    if (!hung.length || cur.wrap.querySelectorAll('.tr-toy.fall').length >= 2) return;
    const el = hung[Math.floor(Math.random() * hung.length)], k = K();
    const top = parseFloat(el.style.top) || 0, floor = (TH + 2 - 7) * k;
    el.style.setProperty('--fy', Math.round(floor - top) + 'px');
    el.style.setProperty('--fx', Math.round((Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 10) * k) + 'px');
    cat.classList.remove('hop'); void cat.offsetWidth; cat.classList.add('hop');
    cur.wrap.classList.remove('wob'); void cur.wrap.offsetWidth; cur.wrap.classList.add('wob');
    el.classList.remove('back');
    el.classList.add('fall');
  }
  function hangBack(el) {
    if (!el.classList.contains('fall')) return;
    el.classList.remove('fall');
    if (!calm) { void el.offsetWidth; el.classList.add('back'); setTimeout(() => el.classList.remove('back'), 400); }
  }

  // ---------- окно ----------
  const sheet = document.createElement('div');
  sheet.className = 'tr-sheet';
  sheet.hidden = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'trTitle');
  sheet.innerHTML = '<div class="tr-card"></div>';
  const card = sheet.firstChild;
  let form = null; // { toy, wish, gift, busy } — то, что выбрано в окне у друга
  let lastFocus = null;
  sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('.tr-x')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) close(); });

  const COIN = '<img class="tr-coin" src="/art/v2/shop/roflan-coin.svg" width="14" height="14" alt="" decoding="async">';
  const len = (s) => [...s].length;

  async function open() {
    if (!cur) return;
    if (!sheet.isConnected) document.body.appendChild(sheet);
    lastFocus = document.activeElement;
    const s = cur.s, mineToy = (s.toys || []).find((t) => t.me);
    form = mineToy ? { toy: mineToy.toy, wish: mineToy.wish || '', gift: mineToy.amount || 0 } : { toy: TOYS[0], wish: '', gift: 0 };
    sheet.hidden = false;
    document.documentElement.style.overflow = 'hidden'; // страница под окном не прокручивается
    render();
    card.scrollTop = 0;
    const x = card.querySelector('.tr-x');
    if (x) x.focus({ preventScroll: true });
    // у друга, пока вешают, — свежая ёлка с балансом (на сколько хватит подарка)
    if (!s.mine && s.phase === 'open') {
      const c = cur;
      try {
        const d = await api('/tree?id=' + c.id + '&wallet=1');
        if (cur === c && d && d.phase && d.phase !== 'off') { c.s = d; cache.set(c.id, Promise.resolve(d)); paint(); if (!sheet.hidden) paintGifts(); }
      } catch (e) { /* без баланса — сервер всё равно проверит */ }
    }
  }
  function close() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.isConnected && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function rowHTML(t, s) {
    const wish = t.wish ? `<q translate="no">${esc(t.wish)}</q>` : '';
    const gift = t.amount ? `<span class="tr-gift" title="Подарок">${s.mine ? '+' : ''}${t.amount}${COIN}</span>`
      : t.gift ? `<span class="tr-gift" title="Подарок — что внутри, узнаешь в новогоднюю ночь">${boxSvg(0, 2)}</span>` : '';
    const dropBtn = s.mine && s.phase === 'open' ? `<button type="button" class="tr-drop" data-drop="${esc(t.id)}">Снять</button>` : '';
    return `<li><span>${toySvg(t.toy, 3)}</span><span class="tr-who"><b translate="no">${esc(t.name || (t.handle ? '@' + t.handle : ''))}</b>`
      + `${t.handle && t.name ? `<small translate="no">@${esc(t.handle)}</small>` : ''}${t.me ? '<i class="tr-me">твоя игрушка</i>' : ''}${wish}</span>${gift || dropBtn ? `<span>${gift}${dropBtn}</span>` : ''}</li>`;
  }
  function render() {
    if (!cur) { close(); return; }
    const s = cur.s, toys = s.toys || [], open = s.phase === 'open', ny = s.phase === 'ny';
    const sub = s.mine
      ? (ny ? 'С Новым годом! Пожелания друзей — ниже. Подарки лежат в «Почте»: забери их там.' : open ? 'Друзья вешают игрушки и кладут подарки. Пожелания и подарки придут тебе в «Почту» в новогоднюю ночь — 1 января в 00:00 по Киеву.' : 'До Нового года меньше минуты!')
      : (ny ? 'С Новым годом! Ёлка уже открыта.' : open ? 'Повесь игрушку, напиши пожелание и положи подарок. Всё откроется в новогоднюю ночь — 1 января в 00:00 по Киеву.' : 'До Нового года меньше минуты — ёлку уже не трогаем.');
    const list = toys.length ? `<ul class="tr-list">${toys.map((t) => rowHTML(t, s)).join('')}</ul>`
      : `<p class="tr-empty">${s.mine ? 'Пока пусто. Друзья увидят ёлку в твоём профиле и смогут повесить игрушку.' : 'Пока пусто — повесь первую игрушку.'}</p>`;
    const mineToy = toys.find((t) => t.me);
    const editor = !s.mine && open ? `<div class="tr-sec"><span class="tr-lbl" id="trPickL">Твоя игрушка</span><div class="tr-pick" role="group" aria-labelledby="trPickL">${TOYS.map((id) => `<button type="button" data-toy="${id}" aria-pressed="${form.toy === id}" aria-label="${TOY[id].name}" title="${TOY[id].name}">${toySvg(id, 3)}</button>`).join('')}</div></div>
      <label class="tr-sec"><span class="tr-lbl">Пожелание</span><textarea class="tr-wish" id="trWish" rows="3" maxlength="${s.wishMax * 2}" placeholder="С Новым годом!"></textarea></label>
      <small class="tr-cnt" id="trCnt" aria-live="polite"></small>
      <div class="tr-sec"><span class="tr-lbl" id="trGiftL">Подарок под ёлку</span><div class="tr-gifts" role="group" aria-labelledby="trGiftL" id="trGifts"></div>
        <p class="tr-note" id="trNote"></p></div>
      <div class="tr-acts"><button type="button" class="btn primary" id="trSave">${mineToy ? 'Сохранить' : 'Повесить'}</button>${mineToy ? '<button type="button" class="btn ghost" id="trTake">Снять игрушку</button>' : ''}</div>` : '';
    const mail = s.mine && ny && window.CasualLevels && window.CasualLevels.open ? '<div class="tr-acts"><button type="button" class="btn primary" id="trMail">Открыть почту</button></div>' : '';
    card.innerHTML = `<div class="tr-head"><div><h2 id="trTitle">${s.mine ? 'Твоя ёлка' : 'Ёлка друга'}</h2><small>${sub}</small></div><button type="button" class="tr-x" aria-label="Закрыть">✕</button></div>
      ${editor}${mail}<p class="tr-msg" id="trMsg" role="status"></p>
      <div class="tr-sec"><span class="tr-lbl">${toys.length ? 'На ёлке' : 'Игрушки'}</span>${list}</div>`;
    if (editor) {
      const w = card.querySelector('#trWish');
      w.value = form.wish;
      w.addEventListener('input', () => { form.wish = w.value; count(); });
      card.querySelectorAll('[data-toy]').forEach((b) => b.addEventListener('click', () => {
        form.toy = b.dataset.toy;
        card.querySelectorAll('[data-toy]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      }));
      card.querySelector('#trSave').addEventListener('click', save);
      const tk = card.querySelector('#trTake');
      if (tk) tk.addEventListener('click', takeMine);
      count();
      paintGifts();
    }
    const m = card.querySelector('#trMail');
    if (m) m.addEventListener('click', () => { close(); window.CasualLevels.open('mail'); });
    card.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => dropToy(b)));
  }
  // сколько знаков в пожелании (как считает сервер — по буквам, эмодзи — один знак)
  function count() {
    const el = card.querySelector('#trCnt');
    if (!el || !cur) return;
    const n = len(form.wish.trim()), max = cur.s.wishMax || 200;
    el.textContent = `${n} / ${max}`;
    el.classList.toggle('over', n > max);
    const save = card.querySelector('#trSave');
    if (save) save.disabled = n > max || !!form.busy;
  }
  // подарки: что по карману (то, что уже лежит под ёлкой, можно переложить), и подпись с балансом
  function paintGifts() {
    const box = card.querySelector('#trGifts');
    if (!box || !cur) return;
    const s = cur.s, mineToy = (s.toys || []).find((t) => t.me), has = s.balance != null ? s.balance + ((mineToy && mineToy.amount) || 0) : null;
    box.innerHTML = (s.gifts || [0]).map((v) => `<button type="button" data-gift="${v}" aria-pressed="${form.gift === v}"${has != null && v > has ? ' disabled' : ''}>${v ? `${v}${COIN}` : 'Без подарка'}</button>`).join('');
    box.querySelectorAll('[data-gift]').forEach((b) => b.addEventListener('click', () => {
      form.gift = +b.dataset.gift;
      box.querySelectorAll('[data-gift]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
    const note = card.querySelector('#trNote');
    if (note) note.innerHTML = `${s.balance != null ? `<span>На руках: ${s.balance}</span> ${COIN} ` : ''}<span>Рофланы спишутся сейчас, а придут в новогоднюю ночь. До 23:59 31 декабря подарок можно поменять или забрать.</span>`;
  }
  const say = (text, err) => { const m = card.querySelector('#trMsg'); if (m) { m.textContent = text || ''; m.classList.toggle('err', !!err); } };
  // после ответа сервера окно рисуется заново, и кнопка, на которой стоял фокус, исчезает — вернуть его в окно,
  // иначе с клавиатуры и с экранным диктором человек оказывается на странице под окном
  function refocus(sel) {
    if (sheet.hidden || card.contains(document.activeElement)) return;
    const el = card.querySelector(sel + ':not(:disabled)') || card.querySelector('.tr-x');
    if (el) el.focus({ preventScroll: true });
  }
  // ответ сервера: ёлка как есть (и с ошибкой — тоже)
  function took(d) { const s = d && (d.phase ? d : d.state); if (s && s.phase && s.phase !== 'off') set(s); }
  async function save() {
    if (!cur || form.busy) return;
    const c = cur;
    form.busy = true; count();
    try {
      const d = await api('/tree', { act: 'hang', id: c.id, toy: form.toy, wish: form.wish, gift: form.gift });
      if (cur !== c) return;
      took(d);
      say(form.gift ? 'Готово: игрушка висит, подарок под ёлкой. Откроется в новогоднюю ночь' : 'Готово: игрушка висит. Пожелание откроется в новогоднюю ночь');
    } catch (e) {
      if (cur !== c) return;
      took(e);
      say(e.error || 'Не получилось. Попробуй ещё раз', true);
    } finally { form.busy = false; count(); refocus('#trSave'); }
  }
  async function takeMine() {
    if (!cur || form.busy) return;
    const c = cur;
    form.busy = true; count();
    try {
      const d = await api('/tree', { act: 'take', id: c.id });
      if (cur !== c) return;
      form = { toy: form.toy, wish: '', gift: 0 };
      took(d);
      say('Игрушка снята. Если был подарок — рофланы вернулись');
    } catch (e) { if (cur === c) say(e.error || 'Не получилось. Попробуй ещё раз', true); } finally { form.busy = false; count(); refocus('#trSave'); }
  }
  // хозяин снимает чужую игрушку: первое нажатие — «Точно?», второе — снять (подарок вернётся дарителю)
  async function dropToy(b) {
    if (!cur) return;
    if (!b.classList.contains('armed')) {
      b.classList.add('armed');
      b.textContent = 'Точно снять?';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Снять'; } }, 3000);
      return;
    }
    const c = cur;
    b.disabled = true;
    try {
      const d = await api('/tree', { act: 'drop', from: b.dataset.drop });
      if (cur !== c) return;
      took(d);
      say('Игрушка снята. Подарок, если он был, вернулся дарителю');
      refocus('.tr-x');
    } catch (e) { if (cur === c) { b.disabled = false; say(e.error || 'Не получилось. Попробуй ещё раз', true); } }
  }

  // профиль рисуется скриптом и перерисовывается целиком: следим за #app (свои игрушки и котик — не повод)
  let moT = 0;
  const watch = () => {
    const app = document.getElementById('app');
    if (!app) return;
    new MutationObserver((list) => {
      if (cur && list.every((m) => cur.wrap.contains(m.target) || (m.target.closest && m.target.closest('.vv')))) return;
      clearTimeout(moT); moT = setTimeout(check, 120);
    }).observe(app, { childList: true, subtree: true });
    check();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  // ширина окна поменялась — пиксель ёлки другой (K)
  let rsT = 0, lastK = K();
  addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (K() !== lastK) { lastK = K(); paint(); } }, 150); });
  // вошли, вышли или сменили аккаунт — здесь (casualhub:auth) или в другой вкладке (storage): ёлки знали для прошлого входа
  let seenTk = token();
  const authMaybe = () => { const t = token(); if (t === seenTk) return; seenTk = t; cache.clear(); drop(); check(); };
  document.addEventListener('casualhub:auth', authMaybe);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') authMaybe(); });
})();
