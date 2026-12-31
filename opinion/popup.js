/* Карточка оценки: форма #rater открывается окном поверх сетки (или одна в iframe на главной: ?pop=<id|new>) */
(() => {
  const card = document.getElementById('rater');
  const q = new URLSearchParams(location.search);
  const embed = q.has('pop') && window.parent !== window ? q.get('pop') : null;
  let opener = null, saved = false;
  const isOpen = () => document.body.classList.contains('pop-open');
  const editing = () => (typeof form === 'object' && form && form.editingId) || '*';

  const el_ = (tag, cls, html) => { const n = document.createElement(tag); n.className = cls; if (html) n.innerHTML = html; return n; };
  const shade = el_('div', 'pop-shade');
  card.before(shade);
  const x = el_('button', 'mini-btn pop-x', '<span aria-hidden="true">×</span>');
  x.type = 'button'; x.setAttribute('aria-label', 'Закрыть');
  card.querySelector('.rater-head').append(x); // шапка окна липкая, крестик не наезжает на поля

  // оформление: своё для каждой оценки, хранится на устройстве
  const KEY = 'casualhub.look.v1';
  const OPTS = {
    accent: ['Акцент', [['', 'Как в теме'], ['#3550e8', 'Синий'], ['#d93a5b', 'Малиновый'], ['#1f9d63', 'Зелёный'], ['#d98a12', 'Янтарный'], ['#8b46d9', 'Фиолетовый']]],
    layout: ['Макет', [['poster', 'Постер'], ['wide', 'Широкая'], ['ticket', 'Билет']]],
    bg: ['Фон обложки', [['', 'Без фона'], ['cover', 'Обложка'], ['grad', 'Градиент']]],
  };
  const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
  const look = el_('details', 'pop-look', '<summary>Оформление карточки</summary>' + Object.entries(OPTS).map(([k, [name, list]]) =>
    `<div class="pop-row" role="group" aria-label="${name}"><span class="label">${name}</span>${list.map(([v, t]) =>
      k === 'accent' ? `<button type="button" class="pop-dot" data-k="${k}" data-v="${v}" title="${t}" aria-label="${t}"></button>`
        : `<button type="button" class="status-chip" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`).join(''));
  // app.js вешает на #exportForm выгрузку формы в PNG; этот скрипт идёт раньше него
  const png = el_('button', 'btn ghost small pop-png', 'Скачать картинку');
  png.type = 'button'; png.id = 'exportForm';
  document.getElementById('saveBtn').parentElement.before(png);
  // над липкой полосой с баллом, чтобы оформление не пряталось под ней
  document.getElementById('saveBtn').parentElement.before(look);
  look.querySelectorAll('.pop-dot').forEach(b => { if (b.dataset.v) b.style.background = b.dataset.v; });

  const pub = el_('details', 'pub-line');
  pub.hidden = true;
  document.getElementById('itemName').closest('.rater > *').after(pub);
  const publicRating = () => {
    const cat = state.cats.find(c => c.id === form.cat);
    window.CasualSeals.publicLine(pub, { catName: (cat && cat.name) || form.extraCatName, title: form.name, meta: form.meta });
  };

  function paint() {
    const l = Object.assign({ accent: '', layout: 'poster', bg: '' }, all()[editing()]);
    card.dataset.look = l.layout; card.dataset.bg = l.bg;
    if (l.accent) card.style.setProperty('--accent', l.accent); else card.style.removeProperty('--accent');
    const img = card.querySelector('img[src]:not([hidden])');
    if (l.bg === 'cover' && img) card.style.setProperty('--pop-cover', `url("${img.src.replace(/"/g, '%22')}")`);
    else card.style.removeProperty('--pop-cover');
    look.querySelectorAll('button[data-k]').forEach(b => b.setAttribute('aria-pressed', String(l[b.dataset.k] === b.dataset.v)));
  }
  look.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    const map = all(), id = editing();
    map[id] = Object.assign({}, map[id], { [b.dataset.k]: b.dataset.v });
    try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (_) {}
    paint();
  });

  // несохранённые правки: сравниваем с тем, что загрузили; черновик из прошлого визита в новой форме — тоже правка
  let base = null;
  const snap = () => JSON.stringify([form.editingId || '', form.name, form.artist, form.note, !!form.fav, form.status, form.vis, form.meta, form.link, form.pros, form.cons, form.scores, form.notes, form.weights, form.extra, form.photo ? [form.photo.kind, form.photo.id] : 0]);
  const filled = () => !!(form.name.trim() || form.note.trim() || (form.pros || '').trim() || (form.cons || '').trim() || Object.keys(form.scores).length || form.photo);
  // черновик правки из прошлого визита: исходного снимка нет — сравниваем с самой сохранённой оценкой
  function differs() {
    const r = state.ratings.find(it => it.id === form.editingId);
    if (!r) return filled();
    const one = v => String(v || '').trim().replace(/\s+/g, ' ');
    const rows = r.scores.filter(s => s.id !== ALB_AVG);
    const set = o => JSON.stringify(Object.entries(o).filter(([, v]) => v).sort());
    const was = get => set(Object.fromEntries(rows.map(s => [s.id, get(s)])));
    const pic = p => (p ? p.data || p.ref || p.id : '');
    return composeName(one(form.artist), one(form.name)) !== one(r.name) || form.cat !== r.cat
      || ['note', 'pros', 'cons', 'meta'].some(k => one(form[k]) !== one(r[k]))
      || !!form.fav !== !!r.fav || form.vis !== visOf(r) || form.status !== fitStatus(r.status || '') || form.link !== musicLinkOk(r.link)
      || set(form.scores) !== was(s => (s.v > 0 ? Math.round(s.v) : 0))
      || set(form.notes) !== was(s => s.note)
      || set(form.weights) !== was(s => (s.w !== 1 ? s.w : 0))
      || form.extra.some(x => !rows.some(s => s.id === x.id))
      || pic(form.photo) !== pic(r.photo);
  }
  function dirty() {
    if (form.editingId) return base === null ? differs() : snap() !== base;
    return filled() && snap() !== base;
  }
  const mayDrop = () => !dirty() || confirm('Несохранённые изменения пропадут. Продолжить?');
  function edit(r) {
    if (form.editingId === r.id && dirty()) return open();
    if (!mayDrop()) return open();
    loadIntoForm(r);
  }

  function hide() {
    if (!isOpen()) return;
    document.body.classList.remove('pop-open');
    card.removeAttribute('role'); card.removeAttribute('aria-modal');
    if (embed) {
      // сначала отправка на сервер: главная уберёт iframe сразу, и отложенная на 1,5 с не успела бы
      const done = () => parent.postMessage({ casPop: 'close', saved }, location.origin);
      const push = saved && window.CasualFriends ? window.CasualFriends.pushNow() : null;
      Promise.race([push, new Promise(r => setTimeout(r, 8000))]).catch(() => {}).then(done);
      return;
    }
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  function close(afterSave) {
    if (afterSave) saved = true;
    if (!isOpen()) return;
    if (!embed && history.state && history.state.casPop) history.back(); else hide();
  }
  function open() {
    if (!isOpen()) {
      opener = document.activeElement;
      document.body.classList.add('pop-open');
      card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
      if (!embed) history.pushState({ casPop: 1 }, '');
      card.scrollTop = 0;
      x.focus({ preventScroll: true });
    }
    publicRating();
    paint();
  }
  x.addEventListener('click', () => close());
  shade.addEventListener('click', () => close());
  window.addEventListener('popstate', hide);
  // разбор по трекам: на главной карточка живёт в iframe, поэтому закрываем его только вместе с разбором
  function toAlbum(id) {
    if (!embed) { close(true); window.CasualAlbum.open(id); return; }
    saved = true;
    window.CasualAlbum.open(id);
    if (!document.querySelector('.alb-ov')) { close(); return; }
    new MutationObserver((_, o) => {
      if (document.querySelector('.alb-ov')) return;
      o.disconnect();
      if (!form.editingId) close(); // из разбора открыли правку — карточка остаётся
    }).observe(document.body, { childList: true });
  }
  // другие окна (экспорт, вход, сравнение, разбор альбома) лежат выше и закрываются своими обработчиками
  const above = () => document.querySelector('.sheet:not([hidden]), .alb-ov');
  document.addEventListener('keydown', e => {
    if (!isOpen() || e.defaultPrevented || above()) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...card.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter(n => !n.disabled && n.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!card.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // клик по своей карточке в сетке открывает её целиком; уголок-стрелка раскрывает разбор, как раньше
  document.getElementById('board').addEventListener('click', e => {
    const s = e.target.closest('summary');
    if (!s || !s.querySelector('.badge') || e.target.closest('svg:last-child, a, button') || !state.canWrite) return;
    const host = s.closest('[data-id]');
    const r = host && state.ratings.find(it => it.id === host.dataset.id);
    if (!r || r.example) return;
    e.preventDefault(); e.stopPropagation();
    edit(r);
  }, true);
  document.getElementById('rateOpen').addEventListener('click', () => { if (form.editingId && mayDrop()) resetForm(form.cat); open(); });

  // выбранное оформление идёт и в PNG: цветная полоса сверху, у «билета» — пунктирная рамка
  function frame(cv, id) {
    const l = all()[id || editing()];
    if (!l || (!l.accent && l.layout !== 'ticket')) return;
    const c = cv.getContext('2d');
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.strokeStyle = c.fillStyle = l.accent || getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    if (l.layout === 'ticket') { c.lineWidth = 6; c.setLineDash([24, 14]); c.strokeRect(14, 14, cv.width - 28, cv.height - 28); }
    else c.fillRect(0, 0, cv.width, 14);
    c.restore();
  }

  // на телефоне кнопка плавает; внутри .card position:fixed считался бы от карточки, поэтому переносим в body
  const rate = document.getElementById('rateOpen'), home = document.createComment('rateOpen'), phone = matchMedia('(max-width: 559px)');
  rate.before(home);
  const place = () => { if (phone.matches) document.body.append(rate); else home.after(rate); };
  phone.addEventListener('change', place); place();

  window.CasualPop = { open, close, toAlbum, frame,edit, dirty, mayDrop, mark: () => { base = snap(); } };

  if (embed) {
    document.documentElement.classList.add('pop-embed');
    let tries = 0;
    const start = () => {
      const r = embed !== 'new' && typeof state === 'object' && state.ratings.find(it => it.id === embed);
      if (r) edit(r);
      else if (embed === 'new' && tries > 2) { if (form.editingId && mayDrop()) resetForm(form.cat); open(); }
      else if (++tries < 80) setTimeout(start, 100);
      else top.location.href = '/opinion/#r=' + encodeURIComponent(embed);
    };
    addEventListener('DOMContentLoaded', start);
  }
})();
