// «Новый дизайн» (data-ui="v3"): боковое меню, на узком экране — нижняя панель, на главной — баннер и крупные разделы.
// Грузит его header-menu.js, стили — /ui/v3.css. Выбрали другой вид в Настройках — всё добавленное убирается.
(function () {
  if (window.CasualV3) return;
  const U = window.CasualUtil, root = document.documentElement;
  const line = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  // «Старая графика»: прежние значки разделов и без нового кота на баннере; у игр и магазина прежних значков нет — линейные
  const oldArt = !!(U.art && U.art.old);
  const OLD = { opinion: '/art/logo/opinion.svg', wheel: '/art/logo/wheel.svg', tierlist: '/art/logo/tierlist.svg', king: '/art/logo/king.svg',
    exchange: '/art/logo/exchange.svg', verdict: '/art/logo/verdict.svg', domik: '/domik/logo.svg', casino: '/art/logo/casino.svg' };
  const src = (n) => (oldArt ? OLD[n] : n === 'casino' ? '/art/v2/logo/casino.svg' : `/art/v3/ui/${n}.webp`); // у казино своего рисунка макета нет
  const PLAIN = { games: '<rect x="3" y="7" width="18" height="11" rx="5"/><path d="M8 10.500v4M6 12.500h4M15.500 11.500h.01M17.500 13.500h.01"/>',
    shop: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>' };
  const art = (n) => (src(n) ? `<img src="${src(n)}" width="24" height="24" alt="" decoding="async">` : line(PLAIN[n]));
  const HOME = line('<path d="M4 11.5 12 4l8 7.5M6 10v9h4v-5h4v5h4v-9"/>');
  const ME = line('<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.200-4 4-6 7.500-6s6.300 2 7.500 6"/>');
  // адрес, подпись, значок
  const MAIN = [['/', 'Главная', HOME], ['/opinion/', 'Мнение', art('opinion')], ['/wheel/', 'Колесо', art('wheel')], ['/tierlist/', 'Тир-листы', art('tierlist')],
    ['/king/', 'Царь Горы', art('king')], ['/games/', 'Игры', art('games')], ['/exchange/', 'Биржа', art('exchange')], ['/verdict/', 'Приговор', art('verdict')], ['/casino/', 'Казино', art('casino')], ['/domik/', 'Домик', art('domik')]];
  const ICONS = { '/opinion/': 'opinion', '/wheel/': 'wheel', '/tierlist/': 'tierlist', '/verdict/': 'verdict', '/exchange/': 'exchange', '/casino/': 'casino', '/king/': 'king', '/games/': 'games', '/domik/': 'domik' };
  const path = location.pathname.replace(/index\.html$/, '');
  const here = (h) => (h === '/' ? path === '/' : path.startsWith(h));
  const link = ([h, name, icon]) => `<a href="${h}"${here(h) ? ' aria-current="page"' : ''}>${icon}<span>${name}</span></a>`;
  const shopBtn = (bar) => `<button type="button" data-v3-shop>${art('shop')}<span>Магазин</span>${bar ? '<i class="v3-badge" data-v3-money hidden><b translate="no"></b></i>' : ''}</button>`;
  let added = [], swapped = [];

  // ---------- сколько рофланов ----------
  // Число берём из памяти магазина (casualhub.shop.v1), свежее — событиями: casualhub:shop (магазин) и
  // casualhub:roflans (страницы, где баланс меняется: «Казино», «Биржа» — то, что они сами сейчас показывают).
  let money = null;
  const uid = () => { const u = U.read('ocenshik.user.v1'); return u && (U.read('casualhub.tokens.v1') || {})[u.id] ? String(u.id) : ''; };
  const stored = () => { const s = U.read('casualhub.shop.v1'); return s && s.uid === uid() && Number.isFinite(s.balance) ? s.balance : null; };
  function paintMoney() {
    const show = !!uid() && money != null;
    document.querySelectorAll('[data-v3-money]').forEach((n) => {
      n.hidden = !show;
      if (show) n.querySelector('b').textContent = Math.floor(money).toLocaleString('ru-RU');
    });
  }
  function setMoney(n) {
    if (!Number.isFinite(n)) return;
    money = n;
    paintMoney();
  }
  function wallet() {
    money = uid() ? stored() : null;
    paintMoney();
    // магазин сам спросит сервер, как загрузится, и пришлёт casualhub:shop, если число другое
    if (uid()) U.script('/shop.js', () => !!window.CasualShop).then(() => { if (money == null) return window.CasualShop.refresh().then(() => setMoney(window.CasualShop.balance())); }).catch(() => {});
  }
  document.addEventListener('casualhub:shop', (e) => { if (uid()) setMoney(e.detail && e.detail.balance); });
  document.addEventListener('casualhub:roflans', (e) => { if (uid()) setMoney(e.detail); });
  const COIN = '<img src="/art/v3/casino/coin-default.webp" width="22" height="22" alt="" decoding="async">';

  function add(html, where, before) {
    const t = document.createElement('template');
    t.innerHTML = html;
    const el = t.content.firstElementChild;
    where.insertBefore(el, before || null);
    added.push(el);
    return el;
  }
  function hub() {
    const apps = document.querySelector('section.apps');
    if (!apps) return;
    const user = U.read('ocenshik.user.v1');
    const name = (user && (user.name || user.username)) || '';
    const hero = add(`<section class="v3-hero"><div class="v3-hero-text"><h2>${name ? `<span>Привет,</span> <span translate="no">${U.esc(name)}</span>` : 'Привет!'}</h2>`
      + '<p>Что сегодня оценим?</p><a class="v3-rate" href="/opinion/">Оценить</a></div>' + (oldArt ? '' : '<img src="/art/v3/ui/hero.webp" width="1100" height="550" alt="" decoding="async">') + '</section>', apps.parentElement, apps);
    add('<h2 class="v3-h">Разделы</h2>', apps.parentElement, apps);
    apps.querySelectorAll('a.app').forEach((a) => {
      const n = ICONS[a.getAttribute('href')], img = a.querySelector('.app-icon img');
      if (!n || !img || !src(n)) return;
      swapped.push([img, img.getAttribute('src')]);
      img.setAttribute('src', src(n));
    });
    return hero;
  }
  // значки игр с Васяном на странице «Игры Казуала» — нарисованы той же моделью, что и кот
  const CAT_ICONS = { tygydyk: ['jump', '#F2A33A'], snake: ['sit', '#3FA34D'] };
  function catIcons() {
    if (oldArt || location.pathname !== '/games/') return;
    U.script('/ui/vasyan-rig.js', () => !!window.HubVasyan).then(() => {
      if (root.dataset.ui !== 'v3') return;
      for (const [game, [pose, color]] of Object.entries(CAT_ICONS)) {
        const img = document.querySelector(`a[href="/games/${game}/"] img`);
        if (!img) continue;
        const cat = document.createElement('canvas');
        cat.width = 216; cat.height = 180;
        window.HubVasyan.draw(cat.getContext('2d'), 0.5 * (window.HubVasyan.cycles[pose] || 1), pose);
        const icon = document.createElement('canvas');
        icon.width = icon.height = 192;
        const c = icon.getContext('2d');
        c.fillStyle = '#1E2334';
        c.beginPath(); c.roundRect(0, 0, 192, 192, 40); c.fill();
        c.fillStyle = color;
        c.beginPath(); c.roundRect(30, 158, 132, 12, 6); c.fill();
        c.drawImage(cat, -12, 4);
        swapped.push([img, img.getAttribute('src')]);
        img.src = icon.toDataURL();
      }
    }).catch(() => {});
  }
  function build() {
    if (added.length || !document.body) return;
    add(`<nav class="v3-rail" aria-label="Разделы сайта"><a class="v3-brand" href="/"><img src="/art/v2/logo/hub.svg" width="32" height="32" alt=""><span translate="no">Казуал Хаб</span></a>`
      + `<button type="button" class="v3-money" data-v3-shop data-v3-money title="Рофланы" hidden>${COIN}<b translate="no"></b><span>Рофланы</span></button>`
      + `${MAIN.map(link).join('')}<hr>${link(['/profile/', 'Профиль', ME])}${shopBtn()}</nav>`, document.body);
    add(`<nav class="v3-bar" data-fab-avoid aria-label="Быстрые разделы">${link(MAIN[0])}${link(MAIN[1])}${link(MAIN[5])}${shopBtn(true)}${link(['/profile/', 'Профиль', ME])}</nav>`, document.body);
    hub();
    catIcons();
    wallet();
    // Васян меряет пол по закреплённым плашкам: пусть перемеряет с учётом нижней панели
    dispatchEvent(new Event('resize'));
  }
  function remove() {
    added.forEach((el) => el.remove());
    swapped.forEach(([img, src]) => img.setAttribute('src', src));
    added = []; swapped = [];
  }
  const sync = () => { if (root.dataset.ui === 'v3') build(); else remove(); };
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('[data-v3-shop]')) return;
    U.script('/shop.js', () => !!window.CasualShop).then(() => window.CasualShop.open()).catch(() => {});
  });
  document.addEventListener('casualhub:ui', sync);
  // вошли или вышли — приветствие того, кто сейчас вошёл
  document.addEventListener('casualhub:auth', () => { remove(); sync(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
  window.CasualV3 = { sync };
})();
