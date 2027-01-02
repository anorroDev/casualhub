/* Казуал Хаб: общие мелочи для скриптов страниц. Подключается первым на каждой странице, раньше остальных скриптов.
   Раньше каждый файл объявлял их у себя; теперь берёт отсюда: const esc = window.CasualUtil.esc.
   userText(v)               — то же в <span translate="no">: написанное людьми не переводится
  nameHTML(v), noTr(v)      — имя категории или критерия: шаблонное переводится, своё — нет (разметка / атрибут)
  esc(v)                    — текст для вставки в разметку (& < > " ' экранируются; null и undefined — пустая строка)
   read(key)                 — JSON из localStorage или null, если ключа нет или он испорчен
   plural(n, one, few, many) — нужная форма слова: 1 оценка, 2 оценки, 5 оценок
   script(src, ready)        — подгрузить скрипт один раз: Promise, который выполнится, когда ready() вернёт правду.
                               Второй, кто попросит тот же скрипт, дождётся того же тега, а не останется ни с чем
   emptyArt(name)            — котик Васян в пустом состоянии (/art/empty-*.webp: rate, friends, tier, lots), в половину исходника — пиксели ровные
   loop(fn, fps)             — цикл анимации под любую частоту экрана: движение по времени, не чаще fps раз в секунду; ответ — stop()
   confetti(canvas, o)       — конфетти на холсте победы (колесо, лоты); ответ — stop()
   size                      — размер интерфейса (Настройки → «Внешний вид»): list, get(), stored(), fits(pct), ok(), apply(pct, save)
   status                    — вид категории по названию (kind) и слова статусов этого вида: label(s, имя категории), words(вид), group(s)
   release                   — с какого времени показывать кнопки OBS и Twitch: open() — уже можно, at — когда
   plaque                    — плашки внизу экрана (таймер тематической недели и будущие): drag(el, id) — тянуть и ронять */
(() => {
  // фон сайта (base.css, html[data-bg]): у всех пиксельные звёзды. Пейзаж в запасе — ?bg=horizon запоминается в этом браузере, ?bg= — вернуть звёзды
  try {
    const q = new URLSearchParams(location.search).get('bg');
    if (q !== null) { if (q === 'horizon') localStorage.setItem('casualhub.bg.v1', q); else localStorage.removeItem('casualhub.bg.v1'); }
  } catch (e) {}
  let bg = 'stars';
  try { if (localStorage.getItem('casualhub.bg.v1') === 'horizon') bg = 'horizon'; } catch (e) {}
  document.documentElement.dataset.bg = bg;
  if (window.CasualUtil) return;
  const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => MAP[c]);
  // текст человека перевод не трогает (lang-core.js, translate="no"). Названия категорий и критериев из шаблонов «Мнения»
  // (opinion/app.js) — слова интерфейса, они переводятся: новое имя в шаблоне — допиши и сюда
  const userText = (v) => `<span translate="no">${esc(v)}</span>`;
  const UI_NAMES = new Set(['Без названия', 'Без категории', 'Фильмы', 'Сериалы', 'Музыка', 'Игры', 'Геймплей', 'Сюжет', 'Графика', 'Звук и музыка', 'Атмосфера', 'Реиграбельность',
    'Концовка', 'Техническое состояние', 'Фильмы и сериалы', 'Актёрская игра', 'Режиссура', 'Визуал', 'Музыка и звук', 'Пересматриваемость', 'Общее впечатление', 'Качество',
    'Цена и ценность', 'Музыка и альбомы', 'Звучание и продакшн', 'Мелодии и хуки', 'Тексты и смысл', 'Атмосфера и стиль', 'Репит-потенциал', 'Книги', 'Сюжет и интрига', 'Персонажи',
    'Язык и стиль', 'Идеи и глубина', 'Еда и заведения', 'Вкус блюд', 'Качество продуктов', 'Сервис', 'Интерьер и уют', 'Цена / качество', 'Аниме и манга', 'Сюжет и лор',
    'Рисовка и анимация', 'ОСТ и сейю', 'Эмоции', 'Хентай', 'Визуальное качество', 'Сюжет и структура', 'Сексуальный контент', 'Техническое исполнение', 'Атмосфера и тон',
    'Личное впечатление', 'Мультики', 'Юмор', 'Сюжет и серии', 'Озвучка и музыка', 'Для всей семьи', 'Мультфильмы', 'Музыка и озвучка', 'Гаджеты и техника', 'Дизайн и сборка',
    'Экран / Звук', 'Производительность', 'Автономность']);
  const nameHTML = (v) => (UI_NAMES.has(v) ? esc(v) : userText(v));
  const noTr = (v) => (UI_NAMES.has(v) ? '' : ' translate="no"');
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many; };
  const loading = new Map();
  const script = (src, ready) => {
    if (ready && ready()) return Promise.resolve();
    if (!loading.has(src)) {
      loading.set(src, new Promise((resolve, reject) => {
        let sc = [...document.scripts].find((s) => s.getAttribute('src') === src);
        if (!sc) { sc = document.createElement('script'); sc.src = src; document.head.appendChild(sc); }
        sc.addEventListener('load', () => resolve(), { once: true });
        sc.addEventListener('error', () => { loading.delete(src); sc.remove(); reject(new Error('не загрузился ' + src)); }, { once: true });
        // тег уже был и успел загрузиться раньше, чем мы подписались: тогда его событие load мы пропустили
        if (ready) { const t0 = Date.now(), check = () => { if (ready()) resolve(); else if (Date.now() - t0 < 15e3) setTimeout(check, 100); }; setTimeout(check, 100); }
      }));
    }
    return loading.get(src);
  };
  const EMPTY_SIZE = { rate: [140, 70], friends: [110, 70], tier: [100, 55], lots: [80, 60] }; // половина исходника 10 px на пиксель
  const emptyArt = (name) => { const s = EMPTY_SIZE[name]; return s ? `<img class="empty-art" src="${art.url(`/art/v2/empty-${name}.svg`)}" width="${s[0]}" height="${s[1]}" alt="" loading="lazy" decoding="async">` : ''; };
  // цикл анимации под любую частоту экрана: fn(k, now) — k = сколько «кадров 60 Гц» прошло (движение по времени, на 60, 144
  // и 240 Гц одинаковой скорости), не чаще fps раз в секунду (тяжёлой перерисовке больше 60 не нужно), на скрытой вкладке стоит.
  // fn вернула false — цикл закончился. Ответ — stop()
  const loop = (fn, fps = 60) => {
    // шаг с запасом: на 144 Гц — каждый второй кадр (~72 в секунду), на 240 — каждый третий (~80), на 60 и 120 — ровно 60
    const gap = 750 / fps;
    let raf = 0, last = 0, on = true;
    const tick = (now) => {
      if (!on) return;
      raf = requestAnimationFrame(tick);
      if (!last) { last = now - 1000 / 60; }
      if (now - last < gap) return;
      if (document.hidden) { last = now; return; }
      const k = Math.min(4, (now - last) / (1000 / 60)); // после паузы — не скачком
      last = now;
      if (fn(k, now) === false) { on = false; cancelAnimationFrame(raf); }
    };
    raf = requestAnimationFrame(tick);
    return () => { on = false; cancelAnimationFrame(raf); };
  };
  // конфетти на холсте (победа на колесе и в лотах): из точки o.x, o.y, цвета o.colors, своя форма частицы — o.part(g, w, h).
  // Холст — не больше ~3 млн точек (на 4K-экране плотность ниже, на глаз не видно), перерисовка — 60 раз в секунду. Ответ — stop()
  const confetti = (cv, o) => {
    const W = innerWidth, H = innerHeight;
    const r = Math.max(.5, Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (W * H))));
    cv.width = Math.round(W * r); cv.height = Math.round(H * r);
    const g = cv.getContext('2d');
    const cols = o.colors && o.colors.length ? o.colors : ['#F26A55', '#F2BA44', '#43C97A', '#5B74FF', '#E85FA5'];
    const parts = Array.from({ length: o.count || 160 }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6, v = 6 + Math.random() * 11;
      return { x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 6, h: 4 + Math.random() * 6, r: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.4, c: cols[i % cols.length], gone: false };
    });
    const stop = loop((k) => {
      g.setTransform(r, 0, 0, r, 0, 0);
      g.clearRect(0, 0, W, H);
      const damp = Math.pow(0.985, k);
      let alive = 0;
      for (const p of parts) {
        if (p.gone) continue;
        p.vx *= damp; p.vy = p.vy * damp + 0.32 * k; p.x += p.vx * k; p.y += p.vy * k; p.r += p.vr * k;
        if (p.y > H + 20) { p.gone = true; continue; }
        alive++;
        const c = Math.cos(p.r), s = Math.sin(p.r);
        g.setTransform(r * c, r * s, -r * s, r * c, r * p.x, r * p.y);
        g.fillStyle = p.c;
        if (!(o.part && o.part(g, p.w, p.h))) { const f = Math.abs(Math.cos(p.r * 2)); g.fillRect(-p.w / 2, -p.h / 2 * f, p.w, p.h * f + 1); }
      }
      if (!alive) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); }
      return alive > 0;
    }, 60);
    return () => { stop(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); };
  };
  // ---------- графика (Настройки → «Внешний вид» → «Графика») ----------
  // новая (объёмная) по умолчанию, прежнюю можно вернуть: casualhub.art.v1 = 'old'. Новые картинки лежат в /art/v2/,
  // прежние — там, где были. В прежней графике у <html> класс art-old, а ссылки на /art/v2/ в <img> и <link>
  // подменяются на прежние по мере разбора страницы, до отрисовки (фоны в CSS — правилами html.art-old)
  const ART_KEY = 'casualhub.art.v1';
  let artOld = false;
  try { artOld = localStorage.getItem(ART_KEY) === 'old'; } catch (e) {}
  // у /art/v2/duel/ прежней графики нет — эти ссылки не трогаем
  const oldUrl = (u) => String(u).includes('/art/v2/duel/') ? String(u) : String(u).replace(/\/art\/v2\/games\/([a-z]+)\.svg/, '/games/$1/logo.svg')
    .replace('/art/v2/logo/domik.svg', '/domik/logo.svg').replace('/art/v2/pet-vasyan.svg', '/art/pet-vasyan.webp').replace(/\/art\/v2\/(rank|frame)\/(\w+)\.webp/, '/art/$1/$2.svg')
    .replace(/\/art\/v2\/empty-(\w+)\.svg/, '/art/empty-$1.webp').replace('/art/v2/', '/art/');
  const artFix = (el) => {
    const name = el.tagName === 'IMG' ? 'src' : el.tagName === 'LINK' ? 'href' : null;
    const v = name && el.getAttribute(name);
    if (!v || !v.includes('/art/v2/')) return;
    const to = oldUrl(v);
    if (to !== v) el.setAttribute(name, to); // тот же адрес заново — наблюдатель ниже зациклил бы вкладку
  };
  if (artOld) {
    try {
      document.documentElement.classList.add('art-old');
      document.querySelectorAll('img, link').forEach(artFix); // то, что разобрано до этого скрипта (значок вкладки)
      new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === 'attributes') artFix(m.target);
          else for (const n of m.addedNodes) if (n.nodeType === 1) { artFix(n); n.querySelectorAll('img, link').forEach(artFix); }
        }
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href'] });
    } catch (e) {}
  }
  const art = Object.freeze({
    old: artOld,
    url: (u) => (artOld ? oldUrl(u) : u),
    set(old) {
      try { if (old) localStorage.setItem(ART_KEY, 'old'); else localStorage.removeItem(ART_KEY); } catch (e) {}
      location.reload();
    },
  });

  // ---------- размер интерфейса (Настройки → «Внешний вид») ----------
  // 80–150 %, выбор запоминается в этом браузере (casualhub.size.v1; у 100 % ключа нет). Размер — CSS zoom на <html>:
  // ставится здесь, в <head>, до первой отрисовки, вместе с --uiz для стилей (/base.css: --vh, --dvh, --vw).
  // Внутри zoom браузер отдаёт координаты окна (getBoundingClientRect, clientX/Y мыши, innerWidth/Height, прокрутку окна)
  // в пикселях экрана, а размеры в стилях считает в пикселях страницы: меню, подсказки и перетаскивание встали бы мимо.
  // Поэтому при размере не 100 % эти свойства отдают пиксели страницы — как при масштабе самого браузера (sizeShim);
  // devicePixelRatio тоже растёт, и холсты колеса остаются чёткими. При 100 % ничего не подменяется.
  // Браузер, который не знает zoom или считает его по-старому (координаты не масштабирует), размер не меняет: size.ok() — false.
  const SIZE_KEY = 'casualhub.size.v1', SIZES = [80, 90, 100, 110, 125, 150];
  const root = document.documentElement;
  const findDesc = (o, p) => { for (; o; o = Object.getPrototypeOf(o)) { const d = Object.getOwnPropertyDescriptor(o, p); if (d) return d; } return null; };
  // настоящие (до подмены) координаты окна — в пикселях экрана
  const natRect = Element.prototype.getBoundingClientRect, natScrollTo = window.scrollTo;
  const natGet = { w: findDesc(window, 'innerWidth'), x: findDesc(window, 'scrollX'), y: findDesc(window, 'scrollY') };
  const natOf = (k) => { try { return natGet[k] && natGet[k].get ? natGet[k].get.call(window) : 0; } catch (e) { return 0; } };
  let sizeNow = 100, zk = 1, shimOn = false, sizeCan = null; // zk — сколько пикселей экрана в пикселе страницы
  // умеет ли браузер: знает zoom и считает его по стандарту — блок шириной 100 px внутри zoom: 2 отдаёт ширину 200
  // (по-старому — 100: координаты не масштабируются, и меню с перетаскиванием встали бы мимо). Проверяется один раз, когда понадобилось
  const sizeOk = () => {
    if (sizeCan !== null) return sizeCan;
    sizeCan = false;
    try {
      if (!(window.CSS && CSS.supports && CSS.supports('zoom', '2'))) return false;
      const p = document.createElement('div');
      p.style.cssText = 'position:fixed;left:0;top:0;zoom:2;visibility:hidden;pointer-events:none';
      p.appendChild(document.createElement('div')).style.cssText = 'width:100px;height:1px';
      (document.body || root).appendChild(p);
      sizeCan = Math.abs(natRect.call(p.firstChild).width / zk - 200) < 4;
      p.remove();
    } catch (e) {}
    return sizeCan;
  };
  const sizeStored = () => { try { const v = +localStorage.getItem(SIZE_KEY); return SIZES.includes(v) ? v : 100; } catch (e) { return 100; } };
  // крупный размер ставится, только если странице остаётся достаточно ширины: запросы @media на zoom не смотрят и раскладку
  // выбирают по настоящей ширине окна. Раскладке для компьютера (окно от 980 px) нужно не меньше 720 px, для планшета
  // (от 560) — 560, телефонной — 320: иначе колонки для широкого экрана оказались бы в ширине телефона.
  // Не помещается — ставится самый крупный из помещающихся
  const sizeFit = (pct) => {
    const a = natOf('w'), b = (window.screen && screen.width) || 0, w = a && b ? Math.min(a, b) : a || b;
    if (!w) return pct;
    const min = w >= 980 ? 720 : w >= 560 ? 560 : 320;
    let best = Math.min(pct, 100);
    for (const s of SIZES) if (s > best && s <= pct && w / (s / 100) >= min) best = s;
    return best;
  };
  function sizeShim() {
    if (shimOn) return;
    shimOn = true;
    const down = (v) => (zk === 1 ? v : v / zk), up = (v) => (zk === 1 ? v : v * zk);
    // свойство-геттер на obj (само свойство может жить выше по цепочке прототипов) → то же, но через conv
    const acc = (obj, names, conv, back) => names.forEach((p) => {
      const d = findDesc(obj, p);
      if (!d || !d.get) return;
      try {
        Object.defineProperty(obj, p, {
          configurable: true, enumerable: !!d.enumerable,
          get() { return conv(d.get.call(this)); },
          ...(d.set ? { set(v) { d.set.call(this, back ? back(v) : v); } } : {}),
        });
      } catch (e) {}
    });
    acc(window, ['innerWidth', 'innerHeight', 'scrollX', 'scrollY', 'pageXOffset', 'pageYOffset'], down);
    acc(window, ['devicePixelRatio'], up);
    acc(MouseEvent.prototype, ['clientX', 'clientY', 'pageX', 'pageY', 'x', 'y'], down);
    if (window.Touch) acc(Touch.prototype, ['clientX', 'clientY', 'pageX', 'pageY'], down);
    // у <html> ширина, высота и прокрутка — это окно: тоже в пикселях экрана (у остальных элементов — уже в пикселях страницы)
    acc(root, ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight'], down);
    acc(root, ['scrollTop', 'scrollLeft'], down, up);
    const rect = (nat) => function () { const r = nat.apply(this, arguments); return zk === 1 ? r : new DOMRect(r.x / zk, r.y / zk, r.width / zk, r.height / zk); };
    Element.prototype.getBoundingClientRect = rect(natRect);
    if (window.Range && Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = rect(Range.prototype.getBoundingClientRect);
    ['elementFromPoint', 'elementsFromPoint'].forEach((n) => {
      const f = Document.prototype[n];
      if (f) Document.prototype[n] = function (x, y) { return f.call(this, up(x), up(y)); };
    });
    ['scrollTo', 'scroll', 'scrollBy'].forEach((n) => {
      const f = window[n];
      if (typeof f !== 'function') return;
      window[n] = function (a, b) {
        if (zk === 1 || !arguments.length) return f.apply(window, arguments);
        if (a && typeof a === 'object') { const o = Object.assign({}, a); if (typeof o.top === 'number') o.top *= zk; if (typeof o.left === 'number') o.left *= zk; return f.call(window, o); }
        return arguments.length < 2 ? f.apply(window, arguments) : f.call(window, a * zk, b * zk);
      };
    });
  }
  function sizeSet(pct) {
    pct = SIZES.includes(+pct) && (+pct === 100 || sizeOk()) ? +pct : 100;
    const z = pct / 100, was = zk, sx = natOf('x'), sy = natOf('y');
    if (z === 1) { root.style.zoom = ''; root.style.removeProperty('--uiz'); }
    else { root.style.zoom = String(z); root.style.setProperty('--uiz', String(z)); sizeShim(); }
    zk = z;
    sizeNow = pct;
    // страница растянулась или сжалась, а прокрутка окна считается в пикселях экрана: остаёмся на том же месте
    if (zk !== was && (sx || sy)) { try { natScrollTo.call(window, sx * zk / was, sy * zk / was); } catch (e) {} }
    return pct;
  }
  // размер сменился: кто считает раскладку и холсты по событию resize — пересчитает (колесо, котик, меню ☰)
  const sizeTell = () => {
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
    document.dispatchEvent(new CustomEvent('casualhub:size', { detail: sizeNow }));
  };
  // что должно стоять сейчас: выбранный размер или, на узком экране, самый крупный из помещающихся
  let sizeWant = sizeStored(); // что просили последним (apply без save — тоже): по нему размер возвращается, когда окно снова стало шире
  const sizeSync = () => { const was = sizeNow; if (sizeFit(sizeWant) !== was && sizeSet(sizeFit(sizeWant)) !== was) sizeTell(); };
  // list — какие размеры есть (%), get() — какой стоит на странице, stored() — какой выбран в этом браузере (на узком экране
  // стоит меньший), fits(pct) — помещается ли на этом экране, ok() — умеет ли браузер, apply(pct, save) — поставить (и запомнить)
  const size = Object.freeze({
    list: SIZES, get: () => sizeNow, stored: sizeStored, fits: (pct) => sizeFit(pct) === pct, ok: sizeOk,
    apply(pct, save) {
      pct = SIZES.includes(+pct) ? +pct : 100;
      sizeWant = pct;
      const was = sizeNow;
      sizeSet(sizeFit(pct));
      if (save) { try { if (pct === 100 || !sizeOk()) localStorage.removeItem(SIZE_KEY); else localStorage.setItem(SIZE_KEY, String(pct)); } catch (e) {} }
      if (sizeNow !== was) sizeTell();
      return sizeNow;
    },
  });
  if (sizeStored() !== 100) sizeSet(sizeFit(sizeStored()));
  // окно сузили или расширили — крупный размер мог перестать помещаться (или снова поместиться); выбрали в другой вкладке — эта тоже меняется
  let sizeT = 0;
  addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(sizeSync, 150); });
  addEventListener('storage', (e) => { if (e.key === SIZE_KEY) { sizeWant = sizeStored(); sizeSync(); } });

  // ---------- курсор из магазина ----------
  // Надетый курсор помнится в этом браузере: casualhub.cursor.v1 = { uid, a, b, t, x, y, tx, ty } — картинки (data:-адреса SVG)
  // обычного курсора (a), «можно нажать» (b) и текстового (t), точки нажатия. Ставит его shop.js (applyCursor →
  // CasualUtil.cursor.set), а здесь он включается до первой отрисовки на любой странице, даже где магазин не загрузится;
  // только своему аккаунту (uid — тот, кто вошёл).
  // Чтобы нигде не выскакивал курсор системы, у каждого правила cursor в стилях сайта появляется двойник со своей картинкой:
  // «рука», перетаскивание, лупа, «изменить размер» — b; стрелка, «нельзя», «ждите» — a; текстовый — t; inherit, none,
  // url() и var() — как были. Двойник — тот же селектор в :is() под html.sh-cur, с той же !important: он на (0,1,1)
  // специфичнее оригинала, поэтому правила сайта между собой решают то же, что и без курсора. Стили, которые скрипты
  // добавят позже (окна, виды интерфейса), подхватываются сами (MutationObserver). Курсор в атрибуте style="" обходит
  // двойников — пиши cursor в CSS.
  const CUR_KEY = 'casualhub.cursor.v1';
  const CUR_URL = /^data:image\/svg\+xml,[\w%!'()*.~-]+$/; // encodeURIComponent: ни кавычек, ни пробелов — безопасно в url("…")
  const curUid = () => { const u = read('ocenshik.user.v1'); return u && u.id && (read('casualhub.tokens.v1') || {})[u.id] ? String(u.id) : ''; };
  const curPt = (v) => Math.max(0, Math.min(64, Math.round(+v) || 0));
  function curOf(c) {
    if (!c || typeof c !== 'object' || !CUR_URL.test(c.a || '') || !CUR_URL.test(c.b || '')) return null;
    return { uid: String(c.uid || ''), a: c.a, b: c.b, t: CUR_URL.test(c.t || '') ? c.t : '', x: curPt(c.x), y: curPt(c.y), tx: curPt(c.tx), ty: curPt(c.ty) };
  }
  const curStored = () => { const c = curOf(read(CUR_KEY)); return c && c.uid && c.uid === curUid() ? c : null; };
  // без правил сайта курсор этим элементам ставит сам браузер: ссылкам — «руку», элементам форм — стрелку, полям ввода —
  // текстовый. Заменяем на свои картинки тех же видов (у всех :where — правила сайта и их двойники главнее)
  const CUR_NOT_TEXT = '[type="button" i], [type="submit" i], [type="reset" i], [type="checkbox" i], [type="radio" i], [type="range" i], [type="file" i], [type="color" i], [type="image" i]';
  const CUR_TEXT = `textarea, input:not(${CUR_NOT_TEXT}, [type="hidden" i]), [contenteditable]:not([contenteditable="false" i])`;
  const curBaseCss = (c) => `html.sh-cur { --sh-a: url("${c.a}") ${c.x} ${c.y}, default; --sh-b: url("${c.b}") ${c.x} ${c.y}, pointer; --sh-t: ${c.t ? `url("${c.t}") ${c.tx} ${c.ty}, text` : 'text'}; cursor: var(--sh-a); }
html.sh-cur :where(a[href], area[href]) { cursor: var(--sh-b); }
html.sh-cur :where(label, button, select, input, meter, progress) { cursor: var(--sh-a); }
html.sh-cur :where(${CUR_TEXT}) { cursor: var(--sh-t); }
html.sh-cur :where(textarea:disabled, input:disabled) { cursor: var(--sh-a); }
html.sh-cur ::file-selector-button { cursor: var(--sh-a); }`;
  // значение cursor → что ставить двойнику: 'a' | 'b' | 't' — свои картинки, иначе — само значение (inherit, none, url, var)
  function curKind(v) {
    v = String(v || '').trim();
    if (!v) return '';
    const low = v.toLowerCase();
    // свои картинки и var() — как были; относительный адрес в другом файле стилей указал бы не туда — такое правило пропускаем
    if (/url\(|var\(/.test(low)) return [...v.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)].every((m) => /^(data:|https?:|\/)/i.test(m[2])) ? v : '';
    if (low === 'inherit' || low === 'unset') return 'inherit';
    if (low === 'none') return 'none';
    const k = low.split(',').pop().trim().replace(/^-(webkit|moz)-/, '');
    if (k === 'text' || k === 'vertical-text') return 't';
    if (/^(pointer|grab|grabbing|zoom-in|zoom-out|move|all-scroll|copy|alias|[a-z-]*-resize)$/.test(k)) return 'b';
    return 'a'; // default, auto, not-allowed, help, wait, progress, crosshair, cell, context-menu, no-drop, initial, revert
  }
  // список селекторов → по одному (запятые внутри скобок и строк — не разделители)
  function curSplit(sel) {
    const out = [];
    let depth = 0, q = '', cur = '';
    for (let i = 0; i < sel.length; i++) {
      const ch = sel[i];
      if (ch === '\\') { cur += ch + (sel[++i] || ''); continue; }
      if (q) { cur += ch; if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  // псевдоэлемент (::after, :before…) не может стоять внутри :is(): [селектор, псевдоэлемент с тем, что после него]
  function curPseudo(s) {
    let depth = 0, q = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\') { i++; continue; }
      if (q) { if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (ch === ':' && depth === 0 && (s[i + 1] === ':' || /^:(before|after|first-line|first-letter)(?![\w-])/i.test(s.slice(i)))) return [s.slice(0, i), s.slice(i)];
    }
    return [s, ''];
  }
  // двойники правил cursor из списка правил (CSSRuleList или похожего), с теми же @media, @supports, @container и @layer
  function curRules(list, out) {
    for (const r of list || []) {
      if (!r) continue;
      if (r.selectorText != null && r.style && r.style.getPropertyValue) {
        const k = curKind(r.style.getPropertyValue('cursor'));
        if (!k) continue;
        const sels = [];
        for (const s of curSplit(String(r.selectorText))) {
          if (s.includes('&')) continue; // вложенный CSS: на сайте его нет
          const [base, pe] = curPseudo(s);
          if (!base.trim()) continue;
          sels.push(`html.sh-cur :is(${base})${pe}`);
          // правило может попасть и на сам <html> (html.dragging, .is-busy): только если в селекторе нет «потомков»
          if (!/[\s>+~]/.test(base.trim().replace(/\([^()]*\)|\[[^\]]*\]/g, ''))) sels.push(`html.sh-cur:is(${base})${pe}`);
        }
        if (!sels.length) continue;
        const imp = r.style.getPropertyPriority('cursor') ? ' !important' : '';
        out.push(`${sels.join(', ')} { cursor: ${k.length === 1 ? `var(--sh-${k})` : k}${imp}; }`);
        continue;
      }
      let kids = null;
      try { kids = r.cssRules; } catch (e) { continue; }
      let head = '';
      if (r.media && r.media.mediaText != null && kids) head = '@media ' + r.media.mediaText;
      else if ('containerName' in r && kids) head = '@container ' + (r.containerName ? r.containerName + ' ' : '') + (r.containerQuery || r.conditionText || '');
      else if (r.conditionText != null && kids) head = '@supports ' + r.conditionText;
      else if (typeof r.name === 'string' && r.name && kids && !r.selectorText && !('cssRules' in r && r.type === 7)) head = '@layer ' + r.name;
      else if (r.styleSheet) { // @import
        let rs = null;
        try { rs = r.styleSheet.cssRules; } catch (e) {} // чужой домен (шрифты Google)
        const inner = [];
        curRules(rs, inner);
        if (inner.length) out.push(r.media && r.media.mediaText ? `@media ${r.media.mediaText} {\n${inner.join('\n')}\n}` : inner.join('\n'));
        continue;
      }
      if (!head) continue;
      const inner = [];
      curRules(kids, inner);
      if (inner.length) out.push(`${head} {\n${inner.join('\n')}\n}`);
    }
    return out;
  }
  let curNow = null, curBase = null, curSite = null, curObs = null, curT = 0, curSig = '', curTick = 0, curHooked = false;
  // все стили страницы (кроме своих и чужого домена) → двойники; пишутся, только если стили поменялись
  function curPaint() {
    curT = 0;
    if (!curNow) return;
    const out = [];
    for (const sh of document.styleSheets || []) {
      const n = sh.ownerNode;
      if (sh.disabled || (n && (n === curBase || n === curSite))) continue;
      let rs = null;
      try { rs = sh.cssRules; } catch (e) { continue; }
      curRules(rs, out);
    }
    const css = out.join('\n');
    if (css === curSig && curSite && curSite.isConnected) return;
    curSig = css;
    if (!curSite) { curSite = document.createElement('style'); curSite.id = 'shCurSite'; }
    curSite.textContent = css;
    if (!curSite.isConnected) (document.head || document.documentElement).appendChild(curSite);
  }
  const curLater = () => { if (!curT) curT = setTimeout(curPaint, 60); };
  // новые или изменённые стили (окна, виды интерфейса, стили скриптов) — переписать двойников; свои стили не в счёт
  function curWatch(on) {
    if (on && !curObs && typeof MutationObserver !== 'undefined') {
      curObs = new MutationObserver((list) => {
        for (const m of list) {
          const t = m.target;
          if (t === curSite || t === curBase) continue;
          if (t && t.nodeName === 'STYLE') { curLater(); return; }
          for (const n of m.addedNodes) {
            if (n === curSite || n === curBase) continue;
            if (n.nodeName === 'STYLE') { curLater(); return; }
            if (n.nodeName === 'LINK' && /stylesheet/i.test(n.rel || '')) { n.addEventListener('load', curLater, { once: true }); curLater(); return; }
          }
          for (const n of m.removedNodes) if (n !== curSite && n !== curBase && (n.nodeName === 'STYLE' || n.nodeName === 'LINK')) { curLater(); return; }
        }
      });
      curObs.observe(document.documentElement, { childList: true, subtree: true });
      // вышли из аккаунта или сменили его в этой вкладке — курсор снимается (в других вкладках — по событию storage)
      curTick = setInterval(() => { if (!curStored()) curApply(null); }, 5000);
    } else if (!on && curObs) { curObs.disconnect(); curObs = null; clearInterval(curTick); }
  }
  function curApply(c) {
    if (JSON.stringify(c) === JSON.stringify(curNow)) return;
    curNow = c;
    const root = document.documentElement;
    if (!c) {
      root.classList.remove('sh-cur');
      if (curBase) curBase.textContent = '';
      if (curSite) curSite.textContent = '';
      curSig = '';
      curWatch(false);
      return;
    }
    if (!curBase) { curBase = document.createElement('style'); curBase.id = 'shCurBase'; (document.head || root).appendChild(curBase); }
    curBase.textContent = curBaseCss(c);
    root.classList.add('sh-cur');
    curWatch(true);
    if (!curHooked) {
      curHooked = true;
      // страница дочиталась и догрузила файлы стилей — двойники по всем правилам
      if (document.readyState === 'loading' && document.addEventListener) document.addEventListener('DOMContentLoaded', curLater);
      addEventListener('load', curLater);
    }
    curLater();
  }
  const cursor = Object.freeze({
    // c — { a, b, t, x, y, tx, ty } или null — снять. Запоминается в этом браузере за тем, кто вошёл (без входа — не ставится)
    set(c) {
      const v = c ? curOf({ ...c, uid: curUid() }) : null;
      try { if (v && v.uid) localStorage.setItem(CUR_KEY, JSON.stringify(v)); else localStorage.removeItem(CUR_KEY); } catch (e) {}
      curApply(v && v.uid ? v : null);
    },
    get: () => curNow,
    // двойники для списка правил — для проверки (tests/cursor.test.mjs)
    rewrite: (rules) => curRules(rules, []).join('\n'),
  });
  curApply(curStored());
  addEventListener('storage', (e) => { if (e.key === null || e.key === CUR_KEY || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') curApply(curStored()); });

  // ---------- 18+ ----------
  // Обложки оценок из категории «Хентай» (и любой с «hentai», «18+», «nsfw» в названии) размыты, пока человек сам не включит
  // показ в Настройках → «Общее» → «Контент 18+». Выбор — в этом браузере (casualhub.nsfw.v1), класс nsfw-on на <html> ставится
  // до первой отрисовки. Размывает правило в base.css по атрибуту data-nsfw — на самой картинке или на её рамке
  // (картинку туда вставят позже); подсказка при наведении — title. Разметка обложки: nsfw.attr(nsfw.is(r)) или nsfw.attr(nsfw.cat(имя))
  const NSFW_KEY = 'casualhub.nsfw.v1';
  const NSFW_RE = /хентай|hentai|18\s*\+|nsfw/i;
  const NSFW_TIP = 'Обложка 18+ размыта. Показать без размытия: Настройки → Общее → «Контент 18+»';
  const nsfwOn = () => { try { return localStorage.getItem(NSFW_KEY) === '1'; } catch (e) { return false; } };
  const nsfwClass = (on) => { const cl = document.documentElement && document.documentElement.classList; if (cl && cl.toggle) cl.toggle('nsfw-on', on); };
  const nsfwPaint = () => {
    const on = nsfwOn();
    nsfwClass(on);
    if (!document.querySelectorAll) return;
    // подсказка «размыта» нужна, только пока размыто
    document.querySelectorAll('[data-nsfw]').forEach((el) => { if (on) { if (el.title === tr(NSFW_TIP)) el.removeAttribute('title'); } else if (!el.title) el.title = tr(NSFW_TIP); });
  };
  const tr = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t);
  const nsfw = Object.freeze({
    on: nsfwOn,
    set(v) {
      try { if (v) localStorage.setItem(NSFW_KEY, '1'); else localStorage.removeItem(NSFW_KEY); } catch (e) {}
      nsfwPaint();
      dispatchEvent(new CustomEvent('casualhub:nsfw', { detail: !!v }));
    },
    cat: (name) => NSFW_RE.test(String(name || '')),
    // оценка своя или друга: у своих — имя категории передаёт страница, у друзей оно в catLabel / catName
    is: (r, catName) => !!r && (r.adult === true || NSFW_RE.test(String(catName || r.catLabel || r.catName || ''))),
    attr: (adult) => (adult ? ` data-nsfw${nsfwOn() ? '' : ` title="${esc(NSFW_TIP)}"`}` : ''),
    tip: NSFW_TIP,
  });
  nsfwClass(nsfwOn());
  addEventListener('storage', (e) => { if (e.key === null || e.key === NSFW_KEY) nsfwPaint(); });

  // снег на страницах в новогодние дни (1 декабря — 10 января, по часам человека): рисует /snow.js на холсте поверх
  // страницы. Выключается в Настройках («Внешний вид» → «Снег», casualhub.snow.v1 = '0'), при «уменьшить движение»
  // не идёт; в админке, на /r/ и в виде для OBS (?obs) его нет
  const SNOW_KEY = 'casualhub.snow.v1';
  const snowSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10);
  const snowOn = () => { try { return localStorage.getItem(SNOW_KEY) !== '0'; } catch (e) { return true; } };
  const snowCalm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const snowHere = () => !/^\/(admin|r)\//.test(location.pathname) && !/[?&]obs(=|&|$)/.test(location.search);
  const snowRun = () => {
    if (snowSeason() && snowOn() && !snowCalm() && snowHere()) script('/snow.js', () => !!window.CasualSnow).then(() => window.CasualSnow.start()).catch(() => {});
    else if (window.CasualSnow) window.CasualSnow.stop();
  };
  const snow = Object.freeze({
    season: snowSeason, on: snowOn, calm: snowCalm,
    set(v) { try { if (v) localStorage.removeItem(SNOW_KEY); else localStorage.setItem(SNOW_KEY, '0'); } catch (e) {} snowRun(); },
  });
  addEventListener('storage', (e) => { if (e.key === null || e.key === SNOW_KEY) snowRun(); });

  // Вид категории по названию (ru, uk, en): music, hentai, game, movie, book, anime, food, tech или ''.
  // Им пользуются catKind в opinion/app.js (там ещё id шаблона музыки) и слова статусов ниже; та же проверка — в functions/r/[id].js
  const KIND_RE = [
    ['game', /игр|ігр|game/], ['movie', /фильм|фільм|сериал|серіал|кино|кіно|мульт|film|movie|series|cartoon|animat/],
    ['book', /книг|литератур|літератур|book/], ['anime', /аниме|аніме|манг|anime|manga/],
    ['food', /еда|заведен|ресторан|кафе|кухн|їжа|заклад|food|restaurant|cafe|dining/],
    ['tech', /гаджет|ґаджет|техник|техні|электрон|електрон|смартфон|gadget|tech|electronic|device/],
  ];
  const kindOf = (name) => {
    const k = String(name || '').trim().toLowerCase().replace(/ё/g, 'е');
    if (/^муз[ыи]к|^music/.test(k)) return 'music';
    if (NSFW_RE.test(k)) return 'hentai';
    const f = KIND_RE.find(([, re]) => re.test(k));
    return f ? f[0] : '';
  };
  // Статусы оценки. В оценке лежат общие слова — «Завершено» (у фильмов и 18+ — «Просмотрено»), «В процессе», «В планах»,
  // «Брошено»: по ним работают планы, опыт, фильтры и колесо. Показываются слова вида категории: у книг «Прочитано, Читаю,
  // Хочу прочитать», у игр «Пройдено, Играю, Хочу поиграть», у техники «Опробовано, Пользуюсь, Хочу купить, Не пользуюсь».
  // status.label(s, имя категории) — подпись (другие слова, «Сингл» или «Альбом» у музыки, — как есть);
  // status.words(вид) — { done, doing, plan, drop }; status.group(s) — done, doing, plan, drop или ''
  const ST_WATCH = ['Просмотрено', 'Смотрю', 'Хочу посмотреть', 'Брошено'];
  const ST_WORDS = {
    book: ['Прочитано', 'Читаю', 'Хочу прочитать', 'Брошено'], game: ['Пройдено', 'Играю', 'Хочу поиграть', 'Брошено'],
    movie: ST_WATCH, anime: ST_WATCH, hentai: ST_WATCH,
    food: ['Попробовано', 'Хожу сюда', 'Хочу попробовать', 'Не вернусь'], tech: ['Опробовано', 'Пользуюсь', 'Хочу купить', 'Не пользуюсь'],
    '': ['Завершено', 'В процессе', 'В планах', 'Брошено'],
  };
  const stGroup = (s) => { const v = String(s || ''); return /Завершено|Просмотрено/.test(v) ? 'done' : /В процессе/.test(v) ? 'doing' : /В планах/.test(v) ? 'plan' : /Брошено/.test(v) ? 'drop' : ''; };
  const stWords = (kind) => { const w = ST_WORDS[kind] || ST_WORDS['']; return { done: w[0], doing: w[1], plan: w[2], drop: w[3] }; };
  const status = Object.freeze({
    kind: kindOf,
    group: stGroup,
    words: stWords,
    label: (s, catName) => { const g = stGroup(s); return g ? stWords(kindOf(catName))[g] : String(s || ''); },
  });

  // кнопки «Для OBS» и чата Twitch у лотов и «Царя Горы» показываются с RELEASE_AT (ссылки ?obs=1 работают всегда);
  // release.open() — пора ли показывать
  const RELEASE_AT = Date.UTC(2026, 10, 30, 22, 0);
  const release = Object.freeze({ at: RELEASE_AT, open: (now = Date.now()) => now >= RELEASE_AT });

  // ---------- плашки внизу экрана: таймер тематической недели и такие же в будущем ----------
  // plaque.drag(el, id): плашку (элемент с position: fixed) можно утащить мышкой или пальцем; отпустил — падает вниз
  // с отскоком и остаётся там, где упала. Место (x) помнится в этом браузере — casualhub.plaques.v1 { id: { x } } — и
  // одно на всех страницах. Нажатие без перетаскивания работает как раньше. Пока плашка лежит там, куда её уронили,
  // у неё data-plq ('down'; 'move' — в руке или в полёте): свою раскладку (как placeChip в online.js) ей тогда не делать.
  // Место ставится inline-стилями с !important: они сильнее классов раскладки и анимации появления.
  // При «уменьшить движение» — без полёта: сразу вниз
  const PLQ_KEY = 'casualhub.plaques.v1', PLQ_GAP = 16;
  const plqAll = () => { const v = read(PLQ_KEY); return v && typeof v === 'object' ? v : {}; };
  const plqSet = (el, o) => { for (const k of Object.keys(o)) { if (o[k] == null) el.style.removeProperty(k); else el.style.setProperty(k, o[k], 'important'); } };
  const plqCalm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const plqDragEnd = new WeakMap();
  let plqReady = false;
  const plqInit = () => {
    if (plqReady) return;
    plqReady = true;
    const s = document.createElement('style');
    s.textContent = '[data-plq-on] { touch-action: none; cursor: grab; } [data-plq="move"] { cursor: grabbing; }';
    document.head.appendChild(s);
    // клик сразу после перетаскивания — не нажатие (не открывать окно недели)
    addEventListener('click', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-plq-on]') : null;
      if (el && performance.now() - (plqDragEnd.get(el) || -1e9) < 400) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    // окно сузили — лежащие плашки остаются на экране
    addEventListener('resize', () => document.querySelectorAll('[data-plq="down"]').forEach((el) => plqRest(el, parseFloat(el.style.left) || 0)));
  };
  // сколько снизу занимает вырез экрана (safe-area): столько же отступает и плашка в покое
  const plqInset = () => {
    const d = document.createElement('i');
    d.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(d);
    const h = d.offsetHeight;
    d.remove();
    return h;
  };
  // в покое: внизу экрана, x — левый край (не дальше краёв окна); ответ — где встала
  const plqRest = (el, x) => {
    const lx = Math.round(Math.max(8, Math.min(innerWidth - (el.offsetWidth || 0) - 8, x)));
    plqSet(el, { position: 'fixed', left: lx + 'px', right: 'auto', top: 'auto', bottom: `calc(env(safe-area-inset-bottom, 0px) + ${PLQ_GAP}px)`, transform: null, transition: null });
    el.dataset.plq = 'down';
    return lx;
  };
  const plqDrag = (el, id) => {
    if (!el || !id || el.dataset.plqOn) return;
    plqInit();
    el.dataset.plqOn = id;
    el.dataset.noPress = ''; // без «проседания» из fx.js: его scale мешает наклону
    const keep = (x) => { try { const v = plqAll(); v[id] = { x }; localStorage.setItem(PLQ_KEY, JSON.stringify(v)); } catch (e) {} };
    const saved = plqAll()[id];
    if (saved && Number.isFinite(+saved.x)) { el.classList.remove('top', 'mini'); plqRest(el, +saved.x); }
    // плашка стала шире (дописался таймер, другой язык) — не вылезает за край экрана
    if (window.ResizeObserver) new ResizeObserver(() => { if (el.dataset.plq === 'down') plqRest(el, parseFloat(el.style.left) || 0); }).observe(el);
    let p = null, raf = 0;
    // приземлилась: чуть сплющилась (Web Animations — не трогает её собственную анимацию появления)
    const squash = () => { if (el.animate && !plqCalm()) try { el.animate([{ scale: '1.06 0.86' }, { scale: '0.98 1.04', offset: 0.6 }, { scale: '1 1' }], { duration: 300, easing: 'ease-out' }); } catch (e) {} };
    const off = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    function move(e) {
      if (!p || e.pointerId !== p.id) return;
      // кнопку отпустили там, откуда pointerup не дошёл (за окном), — отпустить и здесь
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { up(e); return; }
      if (!p.on) {
        if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6) return;
        p.on = true;
        cancelAnimationFrame(raf);
        el.classList.remove('top', 'mini');
        el.dataset.plq = 'move';
      }
      const t = performance.now(), pts = p.pts;
      pts.push([t, e.clientX, e.clientY]);
      while (pts.length > 2 && t - pts[0][0] > 100) pts.shift();
      // в руке качается по ходу, как вывеска
      const vx = t > pts[0][0] ? (e.clientX - pts[0][1]) / ((t - pts[0][0]) / 1000) : 0;
      p.rot = plqCalm() ? 0 : Math.max(-12, Math.min(12, vx / 80));
      plqSet(el, { position: 'fixed', left: e.clientX - p.dx + 'px', top: e.clientY - p.dy + 'px', right: 'auto', bottom: 'auto', transform: `rotate(${p.rot.toFixed(1)}deg)`, transition: 'none' });
    }
    function up(e) {
      if (!p || (e && e.pointerId !== p.id)) return;
      off();
      const q = p;
      p = null;
      if (!q.on) return;
      plqDragEnd.set(el, performance.now());
      // скорость броска — за последние ~0,1 с движения; подержал на месте и отпустил — просто падает
      // откуда падать — из её left/top, а не из прямоугольника: повёрнутая плашка в нём шире и выше, и она прыгала
      const a = q.pts[0], b = q.pts[q.pts.length - 1], dt = b[0] > a[0] && performance.now() - b[0] < 80 ? (b[0] - a[0]) / 1000 : 0;
      let lx = parseFloat(el.style.left) || 0, ty = parseFloat(el.style.top) || 0, rot = q.rot, last = performance.now(), hops = 0;
      let vx = dt ? Math.max(-1400, Math.min(1400, (b[1] - a[1]) / dt)) * 0.5 : 0, vy = dt ? Math.max(-1100, Math.min(1500, (b[2] - a[2]) / dt)) : 0;
      const done = () => { keep(plqRest(el, lx)); plqDragEnd.set(el, performance.now()); };
      if (plqCalm()) { done(); return; }
      const floorY = innerHeight - PLQ_GAP - plqInset();
      const step = (t) => {
        const d = Math.min(0.05, (t - last) / 1000), w = el.offsetWidth, floor = floorY - el.offsetHeight;
        last = t;
        vy += 2600 * d; ty += vy * d; lx += vx * d; vx *= Math.max(0, 1 - 1.6 * d);
        if (lx < 8) { lx = 8; vx = Math.abs(vx) * 0.4; } else if (lx > innerWidth - w - 8) { lx = innerWidth - w - 8; vx = -Math.abs(vx) * 0.4; }
        rot *= Math.max(0, 1 - 7 * d);
        if (ty >= floor) {
          ty = floor;
          squash();
          // ударилась — отскок, два раза всё ниже; потом лежит
          if (vy > 380 && hops < 2) { vy = -vy * 0.3; hops += 1; } else { done(); return; }
        }
        plqSet(el, { left: lx + 'px', top: ty + 'px', transform: `rotate(${rot.toFixed(1)}deg)` });
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || p) return;
      const r = el.getBoundingClientRect();
      p = { id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, rot: 0, pts: [[performance.now(), e.clientX, e.clientY]] };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  };
  const plaque = Object.freeze({ drag: plqDrag });

  /* Сообщение чата в разметку: ссылка на картинку (https, .jpg/.png/.gif/.webp) показывается картинкой.
     Остальное — просто текст. Картинка не открылась — остаётся ссылка. */
  const PIC_URL = /(https:\/\/[^\s<>"'`\\]+?\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>"'`\\]*)?)(?=$|\s)/gi;
  const chatHTML = (text) => String(text == null ? '' : text).split(PIC_URL).map((part, i) => (i % 2
    ? `<a class="chat-pic" href="${esc(part)}" target="_blank" rel="noopener noreferrer"><img src="${esc(part)}" alt="Картинка" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>`
    : esc(part))).join('');
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('error', (e) => {
    const a = e.target && e.target.tagName === 'IMG' && e.target.parentElement;
    if (a && a.classList.contains('chat-pic')) { a.textContent = a.href; a.classList.remove('chat-pic'); }
  }, true);

  // Васян, его вещи и снег меняют DOM по нескольку раз в секунду. Наблюдателям «на всю страницу» это неинтересно:
  // без этой отсечки каждый кадр котика заново запускал обходы всей страницы (уровни, появление блоков, пыль)
  const DECOR = '[class^="vy-"], .cs-snow';
  const isDecor = (n) => n.nodeType === 1 && !!n.closest(DECOR);
  const quiet = (records) => records.every((r) => !!(r.target.closest && r.target.closest(DECOR))
    || ([...r.addedNodes].every(isDecor) && [...r.removedNodes].every(isDecor)));

  window.CasualUtil = Object.freeze({ quiet, esc, chatHTML, userText, nameHTML, noTr, read, plural, script, emptyArt, art, loop, confetti, size, cursor, nsfw, snow, status, release, plaque });
  snowRun();
  // котик Васян внизу экрана (vasyan.js сам проверяет, не выключен ли он в Настройках; в админке и на /r/ его нет)
  // vasyan.js (~150 КБ) грузится только у хозяев кота: флаг casualhub.vasyan.own ставит levels-ui.js по ответу
  // /levels/me. Флага ещё нет — ждём, пока он появится (в этой вкладке: событие casualhub:vasyan, в другой — storage).
  // Картинки Васяна магазину и играм подгружаются по требованию: CasualUtil.script('/vasyan.js', …)
  if (!/^\/(admin|r)\//.test(location.pathname)) {
    const vyOwn = () => { try { return localStorage.getItem('casualhub.vasyan.own') === '1'; } catch (e) { return false; } };
    const vyLoad = () => script('/vasyan.js', () => !!window.CasualVasyan).catch(() => {});
    if (vyOwn()) vyLoad();
    else {
      document.addEventListener('casualhub:vasyan', () => { if (vyOwn()) vyLoad(); });
      addEventListener('storage', (e) => { if (e.key === 'casualhub.vasyan.own' && e.newValue === '1') vyLoad(); });
    }
  }
})();
