// «Новый дизайн» (data-ui="v3"): боковое меню, на узком экране — нижняя панель, на главной — баннер и крупные разделы.
// Грузит его header-menu.js, стили — /ui/v3.css. Выбрали другой вид в Настройках — всё добавленное убирается.
(function () {
  if (window.CasualV3) return;
  const U = window.CasualUtil, root = document.documentElement;
  const line = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const art = (n) => `<img src="/art/v3/ui/${n}.webp" width="24" height="24" alt="" decoding="async">`;
  const HOME = line('<path d="M4 11.5 12 4l8 7.5M6 10v9h4v-5h4v5h4v-9"/>');
  const ME = line('<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.200-4 4-6 7.500-6s6.300 2 7.500 6"/>');
  // адрес, подпись, значок
  const MAIN = [['/', 'Главная', HOME], ['/opinion/', 'Мнение', art('opinion')], ['/wheel/', 'Колесо', art('wheel')], ['/tierlist/', 'Тир-листы', art('tierlist')],
    ['/king/', 'Царь Горы', art('king')], ['/games/', 'Игры', art('games')], ['/exchange/', 'Биржа', art('exchange')], ['/verdict/', 'Приговор', art('verdict')], ['/domik/', 'Домик', art('domik')]];
  const ICONS = { '/opinion/': 'opinion', '/wheel/': 'wheel', '/tierlist/': 'tierlist', '/verdict/': 'verdict', '/exchange/': 'exchange', '/king/': 'king', '/games/': 'games', '/domik/': 'domik' };
  const path = location.pathname.replace(/index\.html$/, '');
  const here = (h) => (h === '/' ? path === '/' : path.startsWith(h));
  const link = ([h, name, icon]) => `<a href="${h}"${here(h) ? ' aria-current="page"' : ''}>${icon}<span>${name}</span></a>`;
  const shopBtn = () => `<button type="button" data-v3-shop>${art('shop')}<span>Магазин</span></button>`;
  let added = [], swapped = [];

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
      + '<p>Что сегодня оценим?</p><a class="v3-rate" href="/opinion/">Оценить</a></div><img src="/art/v3/ui/hero.webp" width="1100" height="559" alt="" decoding="async"></section>', apps.parentElement, apps);
    add('<h2 class="v3-h">Разделы</h2>', apps.parentElement, apps);
    apps.querySelectorAll('a.app').forEach((a) => {
      const n = ICONS[a.getAttribute('href')], img = a.querySelector('.app-icon img');
      if (!n || !img) return;
      swapped.push([img, img.getAttribute('src')]);
      img.setAttribute('src', `/art/v3/ui/${n}.webp`);
    });
    return hero;
  }
  function build() {
    if (added.length || !document.body) return;
    add(`<nav class="v3-rail" aria-label="Разделы сайта"><a class="v3-brand" href="/"><img src="/art/v2/logo/hub.svg" width="32" height="32" alt=""><span translate="no">Казуал Хаб</span></a>`
      + `${MAIN.map(link).join('')}<hr>${link(['/profile/', 'Профиль', ME])}${shopBtn()}</nav>`, document.body);
    add(`<nav class="v3-bar" data-fab-avoid aria-label="Быстрые разделы">${link(MAIN[0])}${link(MAIN[1])}${link(MAIN[5])}${shopBtn()}${link(['/profile/', 'Профиль', ME])}</nav>`, document.body);
    hub();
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
