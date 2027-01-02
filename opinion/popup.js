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
  const snap = () => JSON.stringify([form.editingId || '', form.name, form.artist, form.note, !!form.fav, form.status, form.vis, form.meta, form.link, form.pros, form.cons, form.scores, form.notes, form.weights, form.extra, form.photo ? [form.photo.kind, form.photo.id] : 0, window.CasualPics ? window.CasualPics.pending() : 0]);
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
  // спрашиваем, только если человек сам что-то трогал: форма меняется и без него (подгрузки, приведение старых
  // оценок к нынешнему виду), и тогда окно «изменения пропадут» выскакивало на ровном месте. Отметка живёт
  // в localStorage вместе с черновиком — после перезагрузки страницы правки не теряются молча
  const TOUCH = 'casualhub.opinion.touched.v1';
  const who = () => form.editingId || 'new';
  const touched = () => { try { return localStorage.getItem(TOUCH) === who(); } catch (_) { return true; } };
  const touch = e => {
    if (!e.isTrusted || (e.type === 'click' && !e.target.closest('button, label, [role="radio"], [role="button"]'))) return;
    if (e.target.closest && e.target.closest('.pop-x, .pop-png, .pop-look, #rateOpen, summary')) return;
    try { localStorage.setItem(TOUCH, who()); } catch (_) {}
  };
  ['input', 'change', 'click', 'drop'].forEach(t => card.addEventListener(t, touch, true));
  document.addEventListener('paste', e => { if (e.isTrusted && document.body.classList.contains('pop-open')) { try { localStorage.setItem(TOUCH, who()); } catch (_) {} } }, true);
  function dirty() {
    if (!touched()) return false;
    if (form.editingId) return base === null ? differs() : snap() !== base;
    return filled() && snap() !== base;
  }
  const mayDrop = () => !dirty() || confirm('Несохранённые изменения пропадут. Продолжить?');
  function edit(r) {
    if (form.editingId === r.id && dirty()) return open();
    if (!mayDrop()) return open();
    loadIntoForm(r);
  }

  // ---------- карточка разворачивается из плитки, а при закрытии сворачивается в неё ----------
  // from() — откуда открыли (плитка, кнопка «Оценить», строка на главной). Окно открывается «шторкой» clip-path от
  // прямоугольника плитки, обложка летит следом и тает: текст при этом не растягивается
  let from = null, flight = [], closing = false;
  const stopFlight = () => { flight.forEach(a => a.cancel()); flight = []; document.querySelectorAll('.pop-ghost').forEach(n => n.remove()); };
  function fly(back) {
    const el = from && from();
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches || !card.animate) return null;
    const t = el.getBoundingClientRect();
    if (!t.width || !t.height) return null;
    stopFlight();
    card.classList.add('pop-flip'); // обычное появление окна выключено: двигает полёт
    // закрытие — окно и затемнение просто гаснут: обратный полёт тащил через пол-экрана пустой прямоугольник
    if (back) {
      const out = { duration: 160, easing: 'ease-in', fill: 'both' };
      flight = [
        card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(.97)' }], out),
        shade.animate([{ opacity: 1 }, { opacity: 0 }], out),
      ];
      return flight[0].finished;
    }
    const c = card.getBoundingClientRect();
    const small = `inset(${t.top - c.top}px ${c.right - t.right}px ${c.bottom - t.bottom}px ${t.left - c.left}px round 10px)`;
    const full = 'inset(0px 0px 0px 0px round 18px)';
    const opts = { duration: 420, easing: 'cubic-bezier(.3, .9, .25, 1)', fill: 'both' };
    const ghost = document.createElement('div');
    ghost.className = 'pop-ghost';
    const img = el.querySelector && el.querySelector('img');
    if (img && img.src) ghost.style.backgroundImage = `url("${img.src.replace(/"/g, '%22')}")`;
    else { const main = el.querySelector && el.querySelector('.e-main'); ghost.textContent = (main && main.dataset.letter) || ''; ghost.translate = false; }
    document.body.append(ghost);
    const box = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    flight = [
      card.animate([{ clipPath: small }, { clipPath: full }], opts),
      ghost.animate([Object.assign({ opacity: 1, offset: 0 }, box(t)), { opacity: .7, offset: .35 }, Object.assign({ opacity: 0, offset: 1 }, box(c))], opts),
    ];
    return flight[0].finished;
  }

  function hide() {
    if (!isOpen() || closing) return;
    const gone = fly(true);
    if (!gone) return finish();
    const run = closing = {};
    // таймер — на случай, если анимация не доиграет (вкладка в фоне): окно не должно застрять открытым
    const end = () => { if (closing !== run) return; closing = false; finish(); stopFlight(); };
    gone.then(end, () => {});
    setTimeout(end, 300);
  }
  function finish() {
    card.classList.remove('pop-flip');
    document.body.classList.remove('pop-open');
    document.documentElement.classList.remove('pop-gutter');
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
    if (closing) { // открыли снова, пока сворачивалась
      closing = false; stopFlight();
      if (!embed) history.pushState({ casPop: 1 }, '');
    }
    const fresh = !isOpen();
    if (!isOpen()) {
      opener = document.activeElement;
      const root = document.documentElement;
      root.classList.toggle('pop-gutter', !embed && innerWidth > root.clientWidth);
      document.body.classList.add('pop-open');
      card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
      if (!embed) history.pushState({ casPop: 1 }, '');
      card.scrollTop = 0;
      x.focus({ preventScroll: true });
    }
    publicRating();
    paint();
    const done = fresh && fly(false);
    if (!done) return;
    const mine = flight; // .pop-flip остаётся до закрытия: иначе окно «появится» ещё раз
    const end = () => { if (flight === mine && !closing) stopFlight(); };
    done.then(end, () => {});
    setTimeout(end, 600);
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
    if (!s || e.target.closest('.chev, a, button') || !state.canWrite) return;
    const host = s.closest('[data-id]');
    const r = host && state.ratings.find(it => it.id === host.dataset.id);
    if (!r || r.example) return;
    e.preventDefault(); e.stopPropagation();
    // после сохранения сетка перерисовывается, поэтому плитку ищем заново по id
    from = () => document.querySelector(`#board [data-id="${CSS.escape(r.id)}"] summary`);
    edit(r);
  }, true);
  document.getElementById('rateOpen').addEventListener('click', () => { from = () => document.getElementById('rateOpen'); if (form.editingId && mayDrop()) resetForm(form.cat); open(); });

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

  window.CasualPop = { open, close, toAlbum, frame,edit, dirty, mayDrop, mark: () => { base = snap(); try { localStorage.removeItem(TOUCH); } catch (_) {} } };

  if (embed) {
    document.documentElement.classList.add('pop-embed');
    let tries = 0;
    const at = (q.get('from') || '').split(',').map(Number); // где на главной нажали: окно развернётся оттуда
    if (at.length === 4 && at.every(Number.isFinite)) from = () => ({ getBoundingClientRect: () => ({ left: at[0], top: at[1], width: at[2], height: at[3], right: at[0] + at[2], bottom: at[1] + at[3] }) });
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
