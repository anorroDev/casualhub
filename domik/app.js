/* Домик Васяна: состояние и действия — CasualVasyan.home (vasyan.js), вещи и надевание — CasualShop (shop.js). */
(() => {
  const U = window.CasualUtil, $ = (id) => document.getElementById(id), esc = U.esc;
  const GROUPS = [['skin', 'Окрас'], ['outfit', 'Наряд'], ['bowl', 'Миска'], ['box', 'Лоток'], ['food', 'Еда']];
  const SAID = { feed: 'Миска наполнена', water: 'Вода налита', clean: 'Лоток чистый',
    purr: 'Мур-р-р', hmph: 'Васян дуется', hiss: 'Шшш! Васян злится', scared: 'Васян испугался',
    flipped: 'Миска поставлена на место', falling: 'Миска ещё падает', full: 'Миска уже полная', ate: 'Васян поел' };
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const user = () => read('ocenshik.user.v1');
  const token = () => { const u = user(); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  let V = null, items = [], tryOn = {}, warded = '', palsFor = false;
  // сравниваем с тем, что клали сами: переводчик меняет DOM, и по innerHTML блок пересобирался бы каждую секунду
  const src = new WeakMap();
  const put = (el, html) => { if (src.get(el) !== html) { src.set(el, html); el.innerHTML = html; } };
  const short = (id) => String(id).split('.').pop();

  function message(text, shop) {
    put($('dkMsg'), text ? `<p>${text}</p>${shop ? '<button type="button" data-shop>Открыть магазин</button>' : ''}` : '');
    $('dkMsg').hidden = !text;
  }
  let sayOff = 0;
  // реплика в облачке над головой: голова у спрайта правее середины, а рост зависит от наряда
  function say(text) {
    const el = $('dkSay'), cat = $('dkCat'), room = $('dkRoom');
    clearTimeout(sayOff);
    el.classList.remove('on');
    el.textContent = text || '';
    if (!text) return;
    if (!cat.offsetWidth) { el.style.left = '50%'; el.style.bottom = '35%'; el.classList.add('on'); sayOff = setTimeout(() => { el.classList.remove('on'); el.textContent = ''; }, 2500); return; } // кот гуляет
    const half = el.offsetWidth / 2 + 8; // заодно перезапускает анимацию
    el.style.left = Math.max(half, Math.min(room.clientWidth - half, cat.offsetLeft + cat.offsetWidth * 0.25)) + 'px';
    el.style.bottom = Math.min(room.clientHeight - el.offsetHeight - 8, room.clientHeight - cat.offsetTop + 6) + 'px';
    el.classList.add('on');
    sayOff = setTimeout(() => { el.classList.remove('on'); el.textContent = ''; }, 2500);
  }
  // каждая вещь перерисовывается отдельно; сменилась — новая появляется с анимацией (не при первом показе)
  function swap(el, key, html) {
    if (el.dataset.key === key) return;
    const changed = el.dataset.key !== undefined;
    el.dataset.key = key;
    el.innerHTML = html();
    if (!changed) return;
    el.classList.remove('dk-swap'); void el.offsetWidth; el.classList.add('dk-swap');
  }
  function art() {
    const look = { coat: tryOn.skin || V.skin(), outfit: tryOn.outfit || V.outfit() };
    const bowl = tryOn.bowl || V.bowl(), food = tryOn.food || V.food(), box = tryOn.box || V.box();
    swap($('dkCat'), `${look.coat},${look.outfit},${!!window.HubVasyan && document.documentElement.dataset.ui === 'v3'}`, () => V.svg('sit', look, 8));
    const h = V.home.state(), demo = !!(tryOn.bowl || tryOn.food);
    swap($('dkBowl'), `${bowl},${food},${h.bowl},${demo}`, () => V.bowlPic(bowl, food, 3, demo));
    swap($('dkBox'), `${box},${h.box}`, () => V.boxPic(box));
  }
  function lockText(it) {
    const Sh = window.CasualShop;
    if (it.secret) return '<span class="dk-ach">За тайное достижение</span>';
    if (it.achieve) { const a = Sh.achOf(it.id); return `<span class="dk-ach"><span>За достижение</span>${a ? ` <span>${esc(a)}</span>` : ''}</span>`; }
    const lv = Sh.unlockAt(it.id);
    return (lv ? `<span class="dk-lv"><span>С уровня</span> ${lv}</span>` : '') + (it.price > 0 ? `<span class="dk-price">${+it.price} <span>рофланов</span></span>` : '');
  }
  function wardrobe() {
    const now = { skin: V.skin(), outfit: V.outfit(), bowl: V.bowl(), box: V.box(), food: V.food() };
    const key = JSON.stringify([now, tryOn, items.map((i) => [i.id, i.owned, i.price])]);
    if (key === warded) return;
    warded = key;
    const focus = document.activeElement && document.activeElement.dataset.item;
    $('dkWard').innerHTML = GROUPS.map(([kind, name]) => {
      const list = items.filter((i) => i.kind === kind);
      if (!list.length) return '';
      return `<h3>${name}</h3><div class="dk-row">` + list.map((i) => {
        const on = now[kind] === short(i.id);
        return `<button type="button" class="dk-item" data-item="${esc(i.id)}" aria-pressed="${on}">${V.preview(i.id) || ''}<b>${esc(i.title)}</b><small>${
          on ? '<span class="dk-on">Надето</span>' : i.owned ? '<span class="dk-wear">Надеть</span>' : `${lockText(i)}<span class="dk-go">В магазин</span>`}</small></button>`;
      }).join('') + '</div>';
    }).join('');
    if (focus) { const el = $('dkWard').querySelector(`[data-item="${CSS.escape(focus)}"]`); if (el) el.focus({ preventScroll: true }); }
  }
  function paint() {
    if (!V) return;
    const h = V.home.state(), mine = V.own() && !h.gone;
    const why = !token() ? 'Войди в аккаунт, чтобы открыть домик Васяна.'
      : h.gone ? 'Васян ушёл. Вернуть его можно письмом в магазине.'
      : !mine ? 'Здесь пока пусто: Васян ещё не живёт у тебя. Как его получить — в магазине, в разделе Васяна.'
      : !V.on() ? 'Васян выключен в настройках.' : '';
    const ok = !why;
    message(why || (h.out ? 'Васян сейчас гуляет' : ''), !ok && !!token());
    $('dkHome').hidden = $('dkWardBox').hidden = !ok;
    $('dkRoom').classList.toggle('dk-empty', !ok || h.out);
    if (!ok) return;
    art();
    $('dkStage').textContent = h.bond.name;
    $('dkMood').textContent = h.mood;
    $('dkV').value = h.bond.v;
    $('dkFood').value = 100 - h.hunger;
    $('dkDrink').value = 100 - h.thirst; // насколько кот напился
    $('dkN').textContent = `${h.bowl}/3`;
    $('dkW').textContent = `${h.water}/3`;
    $('dkD').textContent = h.dirt || '';
    document.querySelector('.dk-acts [data-act="pet"]').disabled = h.out;
    wardrobe();
    if (!palsFor) { palsFor = true; pals(); }
  }
  let palsWait = 5000; // не вышло — повторить позже, каждый раз вдвое реже
  async function pals() {
    try {
      const t = token();
      const r = await fetch('/api/vasyan/pals', { headers: { Authorization: 'Bearer ' + t } });
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (t !== token()) return; // пока ждали, сменили аккаунт
      put($('dkPals'), (d.pals || []).map((p) => `<li><b translate="no">${esc(p.handle ? '@' + p.handle : p.name)}</b> · <span>${esc(typeof p.level === 'string' ? p.level : ((d.levels || [])[p.level] || {}).name || '')}</span> · ${+p.bond || 0}</li>`).join('') || '<li>Пока ни с кем не дружит.</li>');
    } catch (e) { setTimeout(() => { palsFor = false; }, palsWait); palsWait = Math.min(palsWait * 2, 300000); }
  }
  const shop = () => window.CasualShop && window.CasualShop.open('vasyan');
  let asking = false;
  async function loadItems() {
    if (asking || !token()) return;
    asking = true;
    const t = token();
    try {
      await U.script('/shop.js', () => !!window.CasualShop);
      const d = await window.CasualShop.refresh();
      if (t !== token()) return;
      items = ((d && d.items) || []).filter((i) => i.sec === 'vasyan' && GROUPS.some(([k]) => k === i.kind));
      warded = '';
      paint();
    } catch (e) {
      // каталог не пришёл: сказать об этом и дать повторить (уже показанные вещи не убираем)
      if (!items.length) $('dkWard').innerHTML = '<p>Гардероб не загрузился</p><button type="button" data-reload>Повторить</button>';
    } finally { asking = false; }
  }

  document.querySelector('.dk').addEventListener('click', async (e) => {
    if (e.target.closest('[data-shop]')) { shop(); return; }
    if (e.target.closest('[data-reload]')) { loadItems(); return; }
    if (e.target.closest('[data-again]')) { location.reload(); return; }
    const a = e.target.closest('[data-act]'), t = e.target.closest('[data-item]');
    if (!V || (!a && !t)) return;
    if (a) {
      const r = V.home[a.dataset.act]();
      if (!r) return;
      say(SAID[r === true ? a.dataset.act : r]);
      const c = $('dkCat'); c.classList.remove('dk-pop'); void c.offsetWidth; c.classList.add('dk-pop');
    } else {
      const it = items.find((i) => i.id === t.dataset.item);
      if (!it) return;
      // чужую вещь — примерить в комнате; второе нажатие — в магазин
      if (!it.owned) {
        if (tryOn[it.kind] === short(it.id)) shop(); else tryOn[it.kind] = short(it.id);
      } else { delete tryOn[it.kind]; await window.CasualShop.wear(it); }
    }
    paint();
  });
  // вход сменился (здесь или в соседней вкладке): гардероб и друзья прошлого аккаунта не остаются
  let owner = token();
  const authChanged = () => {
    if (token() === owner) return;
    owner = token();
    items = []; tryOn = {}; warded = ''; palsFor = false; palsWait = 5000; asking = false;
    $('dkWard').innerHTML = '';
    put($('dkPals'), '');
    paint();
    loadItems();
  };
  document.addEventListener('casualhub:auth', authChanged);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') authChanged(); });
  Promise.all([
    U.script('/vasyan.js', () => !!window.CasualVasyan),
    U.script('/shop.js', () => !!window.CasualShop).catch(() => {}),
  ]).then(() => {
    V = window.CasualVasyan;
    document.dispatchEvent(new CustomEvent('casualhub:vasyan-away', { detail: { on: true } }));
    paint();
    loadItems();
    setInterval(() => { if (!document.hidden) paint(); }, 1000);
    ['casualhub:shop', 'casualhub:vasyan', 'casualhub:vasyan-bond'].forEach((n) => document.addEventListener(n, () => paint()));
    document.addEventListener('casualhub:shop', () => loadItems()); // купленное могло измениться
  }).catch(() => { // выключенного кота разбирает paint(); сюда попадают только ошибки загрузки
    put($('dkMsg'), '<p>Домик не загрузился. Проверь сеть</p><button type="button" data-again>Повторить</button>');
    $('dkMsg').hidden = false;
  });
})();
