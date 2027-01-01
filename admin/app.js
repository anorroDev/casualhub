(() => {
  const profUrl = (id, h) => (typeof h === 'string' && /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/.test(h) ? '/profile/' + h : '/profile/?id=' + encodeURIComponent(id));
  const $ = (s) => document.querySelector(s);
  const app = $('#app');
  const read = window.CasualUtil.read; // общий, /util.js
  const esc = window.CasualUtil.esc; // общий, /util.js
  const user = read('ocenshik.user.v1');
  const token = user && (read('casualhub.tokens.v1') || {})[user.id];
  const call = (method, path, body) => fetch('/api' + path, {
    method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось, попробуй ещё раз'), { status: r.status });
    return d;
  }, () => { throw Object.assign(new Error('Нет связи с сервером, проверь интернет и попробуй ещё раз'), { status: 0 }); });
  const lostAdmin = (x) => x && x.status === 404 && x.message === 'Нет такого адреса.';
  const lostSession = (x) => x && x.status === 401;
  const SHIELD = (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l8 3v6.2c0 4.9-3.4 8.6-8 10-4.6-1.4-8-5.1-8-10V5.5z"/><path d="M8.5 12l2.5 2.5 4.6-5"/></svg>`;
  const LOCK = (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.3" fill="currentColor"/></svg>`;
  const remember = () => { try { localStorage.setItem('casualhub.admin.v1', user.id); } catch (e) {} };
  let me = { handle: '' };

  function message(title, text, actions) {
    app.innerHTML = `<section class="card rise adm-lock"><span class="adm-ic">${SHIELD(30)}</span><h1 class="h2">${esc(title)}</h1><p class="muted">${text}</p>${actions || ''}</section>`;
  }
  function gate({ icon, title, text, fields, button, links, onSubmit }) {
    app.innerHTML = `<section class="card rise adm-lock" id="admLock">
      <span class="adm-ic">${icon}</span>
      <h1 class="h2">${esc(title)}</h1>
      <p class="muted">${text}</p>
      <form id="admForm" autocomplete="off" novalidate>${fields}
        <p class="adm-err" id="admErr" role="alert"></p>
        <button type="submit" class="btn primary">${esc(button)}</button>
      </form>${links || ''}
    </section>`;
    const form = $('#admForm'), err = $('#admErr'), box = $('#admLock');
    const first = form.querySelector('input');
    if (first) first.focus();
    let pinHint = false;
    form.querySelectorAll('input[data-pin]').forEach((i) => i.addEventListener('input', () => {
      const clean = i.value.replace(/\D/g, '').slice(0, 8);
      if (clean !== i.value && /\D/.test(i.value)) {
        err.textContent = 'В пин-коде только цифры 0–9. Это не пароль от аккаунта, а свой короткий код из цифр.';
        pinHint = true;
        box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      } else if (pinHint) { err.textContent = ''; pinHint = false; }
      i.value = clean;
    }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      if (btn.disabled) return;
      btn.disabled = true; err.textContent = '';
      try { await onSubmit(form); } catch (x) {
        if (!form.isConnected) return;
        err.textContent = x.message;
        const bad = form.querySelector('input');
        if (bad) bad.select();
        box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
        btn.disabled = false;
      }
    });
    return box;
  }
  const pinField = (id, label, auto) => `<label class="vh" for="${id}">${esc(label)}</label><input class="adm-in adm-pin" id="${id}" data-pin type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="${auto}" maxlength="8" placeholder="${esc(label)}">`;
  const need = (v, text) => { if (!v) throw new Error(text); };

  function codeForm(reset, note) {
    if (!me.ready) {
      message(reset ? 'Сброс пин-кода' : 'Админ-панель', `${reset ? 'Сбросить пин-код можно одноразовым паролем, но он' : 'Одноразовый пароль'} сейчас не задан на сервере. Его добавляет владелец сайта в настройках хостинга, а потом нужно обновить эту страницу.`,
        reset ? '<button type="button" class="btn ghost" id="admBack">Назад</button>' : '');
      const back = $('#admBack');
      if (back) back.addEventListener('click', pinForm);
      return;
    }
    gate({
      icon: SHIELD(30),
      title: reset ? 'Сброс пин-кода' : 'Вход в админку',
      text: note ? esc(note) : reset ? 'Введи одноразовый пароль, и потом задашь новый пин-код.' : `Привет, @${esc(me.handle)}! Первый раз нужно ввести одноразовый пароль. Сразу после него придумаешь свой пин-код: дальше админка будет открываться им.`,
      fields: '<label class="vh" for="admCode">Одноразовый пароль</label><input class="adm-in" id="admCode" type="password" autocomplete="one-time-code" maxlength="200" placeholder="Одноразовый пароль">',
      button: 'Дальше',
      links: reset ? '<button type="button" class="adm-link" id="admBack">Вспомнил пин-код</button>' : '',
      async onSubmit(form) {
        const code = form.querySelector('#admCode').value;
        need(code.trim(), 'Введи одноразовый пароль');
        await call('POST', '/admin/unlock', { code });
        remember();
        pinSetup();
      },
    });
    const back = $('#admBack');
    if (back) back.addEventListener('click', pinForm);
  }
  function pinSetup() {
    gate({
      icon: LOCK(30),
      title: 'Придумай пин-код',
      text: 'От 4 до 8 цифр. Им ты будешь входить в админку дальше, одноразовый пароль больше не понадобится.',
      fields: pinField('admPin', 'Пин-код', 'new-password') + pinField('admPin2', 'Ещё раз', 'new-password'),
      button: 'Сохранить пин-код',
      async onSubmit(form) {
        const a = form.querySelector('#admPin').value, b = form.querySelector('#admPin2').value;
        need(/^\d{4,8}$/.test(a), 'Пин-код — от 4 до 8 цифр');
        need(a === b, 'Пин-коды не совпадают');
        try { await call('POST', '/admin/pin/set', { pin: a }); } catch (x) {
          if (x.status === 403) { codeForm(false, x.message); return; }
          throw x;
        }
        panel();
      },
    });
  }
  function pinForm() {
    gate({
      icon: LOCK(30),
      title: 'Админ-панель',
      text: `@${esc(me.handle)}, введи свой пин-код. Вход действует 12 часов на этом устройстве.`,
      fields: pinField('admPin', 'Пин-код', 'current-password'),
      button: 'Войти',
      links: '<button type="button" class="adm-link" id="admForgot">Забыл пин-код</button>',
      async onSubmit(form) {
        const pin = form.querySelector('#admPin').value;
        need(/^\d{4,8}$/.test(pin), 'Пин-код — от 4 до 8 цифр');
        await call('POST', '/admin/pin', { pin });
        panel();
      },
    });
    $('#admForgot').addEventListener('click', () => codeForm(true));
  }

  function panel() {
    remember();
    document.title = 'Админ-панель · Казуал Хаб';
    app.innerHTML = `<div class="adm">
      <section class="card rise adm-hero" style="--d:0">
        <span class="adm-ic">${SHIELD(32)}</span>
        <div><span class="adm-tag">Админ</span><h1>Админ-панель</h1><p class="muted">Ты вошёл как @${esc(me.handle)}. Вход действует 12 часов на этом устройстве. Все действия записываются в журнал.</p></div>
        <button type="button" class="btn ghost adm-out" id="admOut" title="Закрыть админку: в следующий раз снова спросит пин-код">${LOCK(16)}Выйти из админки</button>
      </section>
      <nav class="adm-tabs rise" style="--d:1" role="tablist" aria-label="Разделы админки">${TABS.map(([id, ico, name]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}"><span aria-hidden="true">${ico}</span>${name}</button>`).join('')}</nav>
      <section class="card rise adm-sec" id="admSec" style="--d:2" role="tabpanel"></section>
    </div>`;
    $('#admOut').addEventListener('click', async () => {
      try { await call('POST', '/admin/lock'); } catch (e) {}
      pinForm();
    });
    document.querySelector('.adm-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      tab = b.dataset.tab;
      document.querySelectorAll('.adm-tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      showTab();
    });
    showTab();
  }

  function dialog(o) {
    return new Promise((resolve) => {
      const f = o.field;
      const m = document.createElement('div');
      m.className = 'adm-modal';
      m.innerHTML = `<form class="adm-dlg${o.danger ? ' danger' : ''}" role="dialog" aria-modal="true" aria-labelledby="admDlgT" novalidate>
        <button type="button" class="adm-dlg-x" data-x aria-label="Закрыть">✕</button>
        <span class="adm-dlg-ic" aria-hidden="true"></span>
        <h2 id="admDlgT"></h2>
        ${o.who ? '<p class="adm-dlg-who"></p>' : ''}
        ${o.text ? '<p class="adm-dlg-text"></p>' : ''}
        ${f ? `<label class="adm-dlg-f">${f.label ? '<span class="adm-dlg-l"></span>' : ''}<span class="adm-dlg-box${f.prefix ? ' pre' : ''}">${f.prefix ? `<i aria-hidden="true">${esc(f.prefix)}</i>` : ''}${f.type === 'textarea' ? '<textarea rows="3"></textarea>' : `<input type="${f.type === 'email' ? 'email' : 'text'}" autocomplete="off" spellcheck="false">`}</span></label>` : ''}
        ${o.hint ? '<p class="adm-dlg-hint"></p>' : ''}
        <p class="adm-dlg-err" role="alert"></p>
        <div class="adm-dlg-acts"><button type="button" class="btn ghost" data-x>Отмена</button><button type="submit" class="btn ${o.danger ? 'danger' : 'primary'}" data-ok></button></div>
      </form>`;
      m.querySelector('.adm-dlg-ic').textContent = o.icon || '✎';
      m.querySelector('#admDlgT').textContent = o.title;
      if (o.who) m.querySelector('.adm-dlg-who').textContent = o.who;
      if (o.text) m.querySelector('.adm-dlg-text').textContent = o.text;
      if (o.hint) m.querySelector('.adm-dlg-hint').textContent = o.hint;
      const okBtn = m.querySelector('[data-ok]');
      okBtn.textContent = o.button || 'Готово';
      const inp = f ? m.querySelector('input, textarea') : null;
      const err = m.querySelector('.adm-dlg-err'), form = m.querySelector('form');
      if (f) {
        if (f.label) m.querySelector('.adm-dlg-l').textContent = f.label;
        inp.value = f.value || '';
        inp.placeholder = f.placeholder || '';
        if (f.max) inp.maxLength = f.max;
      }
      document.body.appendChild(m);
      document.body.classList.add('adm-lock-scroll');
      const back = document.activeElement;
      const val = () => (inp ? inp.value : '');
      const validate = () => {
        if (!f || !f.check) { okBtn.disabled = false; return true; }
        const v = val();
        const msg = !v.trim() && !f.optional ? '' : f.check(v);
        okBtn.disabled = !!msg || (!v.trim() && !f.optional);
        err.textContent = msg && msg.trim() && v ? msg : '';
        return !okBtn.disabled;
      };
      if (inp) {
        inp.addEventListener('input', () => {
          let dropped = false;
          if (f.filter) { const p = inp.selectionStart, before = inp.value; inp.value = f.filter(inp.value); if (inp.value !== before) { const k = Math.max(0, p - (before.length - inp.value.length)); inp.setSelectionRange(k, k); dropped = before.toLowerCase().replace(/^@+/, '') !== inp.value; } }
          validate();
          if (dropped && f.filterHint) { err.textContent = f.filterHint; form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); }
        });
        inp.focus();
        if (inp.select) inp.select();
      } else okBtn.focus();
      validate();
      let closed = false, busy = false;
      const close = (v) => {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey, true);
        m.classList.add('out'); document.body.classList.remove('adm-lock-scroll');
        setTimeout(() => m.remove(), calm ? 0 : 220);
        if (back && back.isConnected) back.focus({ preventScroll: true });
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busy) close(null); return; }
        if (e.key !== 'Tab') return;
        const items = [...m.querySelectorAll('button, input, textarea')].filter((n) => !n.disabled);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1], cur = document.activeElement;
        if (e.shiftKey && (cur === first || !m.contains(cur))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (cur === last || !m.contains(cur))) { e.preventDefault(); first.focus(); }
      };
      document.addEventListener('keydown', onKey, true);
      let downOut = false;
      m.addEventListener('pointerdown', (e) => { downOut = e.target === m; });
      m.addEventListener('click', (e) => { if (busy) return; if ((e.target === m && downOut) || e.target.closest('[data-x]')) close(null); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy || okBtn.disabled || !validate()) return;
        busy = true;
        okBtn.disabled = true; err.textContent = '';
        const label = okBtn.textContent; okBtn.textContent = 'Секунду…';
        try {
          const r = o.submit ? o.submit(val()) : true;
          if (r === null) { busy = false; close(null); return; }
          await r;
          busy = false;
          close(true);
        } catch (x) {
          busy = false;
          if (lostAdmin(x) || lostSession(x)) { close(null); fail(x); return; }
          err.textContent = x.message;
          okBtn.textContent = label; okBtn.disabled = false;
          form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
          if (inp) inp.focus();
        }
      });
    });
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const TABS = [['stats', '📊', 'Статистика'], ['users', '👥', 'Пользователи'], ['comments', '💬', 'Комментарии'], ['announce', '📢', 'Объявление'], ['mail', '✉️', 'Почта'], ['backup', '💾', 'Копии'], ['levels', '⭐', 'Уровни'], ['changes', '🛠', 'Изменения'], ['log', '📜', 'Журнал']];
  let tab = 'stats';
  const sec = () => $('#admSec');
  const when = (t) => (t ? new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  const plural = window.CasualUtil.plural; // общий, /util.js
  const fail = (x) => {
    if (lostSession(x)) { message('Вход закончился', 'Войди в аккаунт ещё раз, и админка снова откроется.', '<a class="btn primary" href="/opinion/#login">Войти</a>'); return; }
    if (lostAdmin(x)) { me.active = false; pinForm(); return; }
    const s = sec();
    if (s) s.innerHTML = `<p class="adm-err">${esc(x.message)}</p><button type="button" class="btn ghost small" id="admRetryTab">Попробовать ещё раз</button>`;
    const again = $('#admRetryTab');
    if (again) again.addEventListener('click', showTab);
  };
  let view = 0;
  const fresh = () => ++view;
  const stale = (my) => my !== view || !sec();
  function showTab() {
    const s = sec();
    if (!s) return;
    s.innerHTML = '<p class="muted">Загружаю…</p>';
    ({ stats, users, comments, announce, mail, backup, levels, changes, log })[tab]();
  }
  let emos = null;
  const emoOf = (x) => { if (!emos || !emos.length) return ''; let h = 0; for (const c of x.title) h = (h * 31 + c.charCodeAt(0)) >>> 0; return emos[h % emos.length]; };
  const groupHTML = (g) => `<section class="log-day">${g.day || g.ver ? `<h3 class="log-date">${esc(g.day || '')}${g.ver ? `<span>версия ${esc(g.ver)}</span>` : ''}</h3>` : ''}
      <article class="rel"><span class="rel-v">${esc(g.ver || '')}</span><div>${g.items.map((x) => `<p><b>${emoOf(x) ? `<img class="wn-emo" src="/wheel/${esc(emoOf(x))}" alt="" loading="lazy" decoding="async">` : ''}${esc(x.title)}</b> ${esc(x.body)}</p>`).join('')}</div></article></section>`;
  // журнал изменений для админов: вид как у «Что нового»
  async function changes() {
    const my = fresh();
    try {
      if (!emos) {
        try { const ix = await (await fetch('/wheel/hub/index.json')).json(); emos = (ix.groups || []).flatMap((g) => g.items || []).map((x) => x.src).filter((s) => /^hub\/roflan\/.+\.(png|webp)$/.test(s)).slice(0, 160); } catch (e) { emos = []; }
      }
      const d = await call('GET', '/admin/changes');
      if (stale(my)) return;
      if (d.needKey) {
        sec().innerHTML = `<div class="head"><h2 class="h2">Изменения</h2></div>
          <form class="adm-key" id="chgKey">
            <p class="muted">Журнал закрыт ключом. Его нужно ввести один раз, дальше журнал увидят все админы.</p>
            <input class="adm-in" id="chgKeyIn" autocomplete="off" spellcheck="false" placeholder="Ключ журнала" required>
            <p class="adm-key-err" id="chgKeyErr" role="alert" hidden></p>
            <button type="submit" class="btn primary small">Открыть журнал</button>
          </form>`;
        $('#chgKey').addEventListener('submit', async (e) => {
          e.preventDefault();
          // неверный ключ: форма остаётся, ошибка под полем
          const err = $('#chgKeyErr');
          err.hidden = true;
          try { await call('POST', '/admin/changes-key', { key: $('#chgKeyIn').value }); showTab(); }
          catch (x) { err.textContent = (x && (x.error || x.message)) || 'Ключ не подошёл.'; err.hidden = false; $('#chgKeyIn').focus(); }
        });
        return;
      }
      const groups = [];
      for (const x of d.items) { const g = groups[groups.length - 1]; if (g && g.ver === x.ver && g.day === x.day) g.items.push(x); else groups.push({ ver: x.ver, day: x.day, items: [x] }); }
      sec().innerHTML = `<div class="head"><h2 class="h2">Изменения</h2><span class="muted">Видны только в админке</span></div>
        <div class="adm-wn">${groups.length ? `<div class="log-days">${groups.map(groupHTML).join('')}</div>` : '<p class="muted">Пока пусто.</p>'}</div>`;
    } catch (x) { if (!stale(my)) fail(x); }
  }
  const mb = (n) => (n >= 1e9 ? (n / 1e9).toFixed(2).replace('.', ',') + ' ГБ' : Math.max(1, Math.round(n / 1e6)) + ' МБ');
  async function stats() {
    const my = fresh();
    try {
      const d = await call('GET', '/admin/stats');
      if (stale(my)) return;
      const tiles = [['Аккаунтов', d.users], ['Новых за неделю', d.new7], ['Заходили за сутки', d.active24], ['Сейчас на сайте', `${d.onlineUsers} + ${d.onlineGuests} ${plural(d.onlineGuests, 'гость', 'гостя', 'гостей')}`], ['Оценок', d.ratings], ['Комментариев', d.comments], ['Реакций', d.reactions], ['Ссылок на отзывы', d.shares], ['Забанено', d.banned], ['Фото в базе', d.photos]];
      if (d.dbBytes) tiles.push(['Размер базы', mb(d.dbBytes)]);
      sec().innerHTML = `<div class="head"><h2 class="h2">Статистика</h2><button type="button" class="btn ghost small" id="admRe">Обновить</button></div>
        <div class="adm-stats">${tiles.map(([k, v], i) => `<div class="adm-stat" style="--k:${i}"><b>${esc(v)}</b><small>${esc(k)}</small></div>`).join('')}</div>`;
      $('#admRe').addEventListener('click', showTab);
    } catch (x) { if (!stale(my)) fail(x); }
  }
  const userRow = (u, i) => {
    const edit = `<button type="button" class="btn ghost small" data-act="set-handle" data-h="${esc(u.handle)}" title="Сменить @юзернейм">@ Юзернейм</button><button type="button" class="btn ghost small" data-act="set-nick" title="Сменить ник">✎ Ник</button><button type="button" class="btn ghost small" data-act="vasyan" title="Васян: отношения и передача" aria-label="Васян">🐈</button><button type="button" class="btn ghost small" data-act="set-mail" data-m="${esc(u.email)}" title="Сменить почту">✉ Почта</button>`;
    const hard = `<button type="button" class="btn ghost small" data-act="kick">Выкинуть с устройств</button><button type="button" class="btn small danger" data-act="delete" data-h="${esc(u.handle)}">🗑 Удалить</button><button type="button" class="btn small ${u.banned ? 'ghost' : 'danger'}" data-act="${u.banned ? 'unban' : 'ban'}">${u.banned ? 'Разбанить' : 'Забанить'}</button>`;
    const facts = [u.email, 'с ' + when(u.createdAt), 'был ' + when(u.lastSeen), 'оценок ' + u.ratings, 'входов ' + (u.sessions || 0)].filter(Boolean).map(esc).join(' · ');
    // безопасность аккаунта одним взглядом: почта подтверждена, двухфакторная защита
    const sec = (u.email ? (u.emailOk ? ' <em class="adm-badge ok" title="Почта подтверждена письмом">✓ почта</em>' : ' <em class="adm-badge mute" title="Почта не подтверждена">почта не подтверждена</em>') : ' <em class="adm-badge mute">без почты</em>')
      + (u.twoFactor ? ' <em class="adm-badge ok" title="Вход с кодом из приложения">🔐 2FA</em>' : '');
    return `<li class="adm-row${u.banned ? ' banned' : ''}" style="--k:${Math.min(i, 12)}" data-uid="${esc(u.id)}"${u.admin ? ' data-admin="1"' : ''}>
          <div class="adm-who"><b>${esc(u.username)}</b> <a href="${profUrl(u.id, u.handle)}">@${esc(u.handle)}</a>${u.online ? ` <em class="adm-badge ok" title="${u.hiddenOnline ? 'Скрыл от друзей, что в сети, но админу виден' : 'Заходил за последние 2,5 минуты'}">🟢 в сети</em>` : ''}${u.admin ? ' <em class="adm-badge">админ</em>' : ''}${sec}${u.banned ? ` <em class="adm-badge bad">бан${u.banReason ? ': ' + esc(u.banReason) : ''}</em>` : ''}
            <small>${facts}</small></div>
          <div class="adm-acts">${edit}${u.admin ? '' : hard}</div>
        </li>`;
  };
  async function users(q) {
    q = q || '';
    const my = fresh();
    try {
      const d = await call('GET', '/admin/users?q=' + encodeURIComponent(q));
      if (stale(my)) return;
      let shown = d.users.length;
      sec().innerHTML = `<div class="head"><h2 class="h2">Пользователи</h2><span class="label" id="admUn">${shown}${d.more ? '+' : ''}</span></div>
        <form class="adm-search" id="admUq"><input class="adm-in" type="search" placeholder="@юзернейм, ник или почта" value="${esc(q)}" aria-label="Поиск пользователя"><button class="btn primary" type="submit">Найти</button></form>
        <ul class="adm-list">${d.users.map(userRow).join('') || '<li class="muted">Никого не нашлось.</li>'}</ul>
        ${d.more ? '<button type="button" class="btn ghost adm-more" id="admMore">Показать ещё</button>' : ''}`;
      $('#admUq').addEventListener('submit', (e) => { e.preventDefault(); users(e.target.querySelector('input').value.trim()); });
      const more = $('#admMore');
      if (more) more.addEventListener('click', async () => {
        more.disabled = true;
        const v = view;
        try {
          const n = await call('GET', `/admin/users?q=${encodeURIComponent(q)}&offset=${shown}`);
          if (v !== view) return;
          sec().querySelector('.adm-list').insertAdjacentHTML('beforeend', n.users.map(userRow).join(''));
          shown += n.users.length;
          $('#admUn').textContent = shown + (n.more ? '+' : '');
          if (n.more) more.disabled = false; else more.remove();
        } catch (x) { more.disabled = false; if (v === view) fail(x); }
      });
      sec().querySelector('.adm-list').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const li = b.closest('[data-uid]'), id = li.dataset.uid, name = li.querySelector('.adm-who b').textContent, handle = b.dataset.h || (li.querySelector('.adm-who a') || {}).textContent || '';
        const act = b.dataset.act;
        const rename = (field, val) => call('POST', `/admin/rename/${encodeURIComponent(id)}`, { [field]: val });
        let ok = null;
        if (act === 'set-handle') ok = await dialog({
          icon: '@', title: 'Новый юзернейм', who: name,
          field: { value: b.dataset.h, prefix: '@', placeholder: 'username', max: 20, filterHint: 'В юзернейме только латинские буквы, цифры, «_» и «.» — без пробелов и кириллицы', filter: (v) => v.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_.]/g, ''), check: (v) => (/^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/.test(v) ? '' : 'От 3 до 20 символов: латинские буквы, цифры, «_» и «.» (точка не по краям)') },
          hint: li.dataset.admin ? 'Осторожно: вход в админку привязан к @. После смены этот админ не откроет панель, пока не вернёт прежний @ в настройках профиля.' : 'По нему человека находят друзья и открывают его профиль: casualhub.pages.dev/u/…', button: 'Сохранить',
          submit: (v) => (v === b.dataset.h ? null : rename('handle', v)),
        });
        if (act === 'vasyan') { if (window.CasualAdminVasyan) window.CasualAdminVasyan.open({ id, name, handle }); return; }
        else if (act === 'set-nick') ok = await dialog({
          icon: '✎', title: 'Новый ник', who: '@' + handle.replace(/^@/, ''),
          field: { value: name, placeholder: 'Ник', max: 24, check: (v) => (/^[\p{L}\p{N}_.\- ]{2,24}$/u.test(v.trim()) ? '' : 'От 2 до 24 символов: буквы, цифры, пробел, точка, дефис или «_»') },
          hint: 'Ник может совпадать с чужим, различают людей по @юзернейму.', button: 'Сохранить',
          submit: (v) => (v.trim() === name ? null : rename('username', v.trim())),
        });
        else if (act === 'set-mail') ok = await dialog({
          icon: '✉', title: 'Новая почта', who: name,
          field: { value: b.dataset.m || '', type: 'email', placeholder: 'name@mail.com', max: 120, check: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Нужна почта, например name@mail.com') },
          hint: 'На неё приходит код для входа. После смены все устройства человека подтверждаются заново.', button: 'Сохранить',
          submit: (v) => (v.trim().toLowerCase() === (b.dataset.m || '') ? null : rename('email', v.trim())),
        });
        else if (act === 'delete') ok = await dialog({
          icon: '🗑', danger: true, title: 'Удалить аккаунт насовсем?', who: `${name} · @${b.dataset.h}`,
          text: 'Пропадут все его оценки, фото, друзья, реакции, комментарии и ссылки на отзывы. Вернуть будет нельзя.',
          field: { value: '', prefix: '@', placeholder: b.dataset.h, label: `Чтобы удалить, впиши его юзернейм @${b.dataset.h}`, filter: (v) => v.replace(/^@+/, ''), check: (v) => (v.toLowerCase() === b.dataset.h ? '' : ' ') },
          button: 'Удалить навсегда',
          submit: (v) => call('POST', `/admin/delete/${encodeURIComponent(id)}`, { confirm: v }),
        });
        else if (act === 'ban') ok = await dialog({
          icon: '⛔', danger: true, title: 'Забанить?', who: name,
          text: 'Его выкинет со всех устройств, войти он не сможет. Разбанить можно в любой момент.',
          field: { value: '', type: 'textarea', placeholder: 'Например: спам в комментариях', max: 200, label: 'Причина — её увидит он сам при входе (можно пусто)', optional: true },
          button: 'Забанить', submit: (v) => call('POST', `/admin/ban/${encodeURIComponent(id)}`, { on: true, reason: v.trim() }),
        });
        else if (act === 'unban') ok = await dialog({ icon: '✅', title: 'Разбанить?', who: name, text: 'Он снова сможет входить и пользоваться сайтом.', button: 'Разбанить', submit: () => call('POST', `/admin/ban/${encodeURIComponent(id)}`, { on: false }) });
        else if (act === 'kick') ok = await dialog({ icon: '🚪', title: 'Выкинуть со всех устройств?', who: name, text: 'Все его входы закончатся, ему придётся войти заново. Аккаунт и оценки останутся.', button: 'Выкинуть', submit: () => call('POST', `/admin/kick/${encodeURIComponent(id)}`, {}) });
        if (!ok) return;
        if (act === 'delete') { li.classList.add('gone'); setTimeout(() => users(q), 300); } else users(q);
      });
    } catch (x) { fail(x); }
  }
  async function comments() {
    const my = fresh();
    try {
      const d = await call('GET', '/admin/comments');
      if (stale(my)) return;
      sec().innerHTML = `<div class="head"><h2 class="h2">Комментарии</h2><span class="label">последние ${d.items.length}</span></div>
        <ul class="adm-list">${d.items.map((c, i) => `<li class="adm-row" style="--k:${Math.min(i, 12)}" data-cid="${esc(c.id)}">
          <div class="adm-who"><b>${esc(c.from.username)}</b> <small class="inl">@${esc(c.from.handle)} → ${c.where === 'wall' ? 'стена' : c.where === 'tier' ? 'тир-лист' : 'оценка'} @${esc(c.owner.handle)} · ${when(c.at)}</small><p class="adm-text">${esc(c.text)}</p></div>
          <div class="adm-acts"><button type="button" class="btn small danger" data-del>Удалить</button></div></li>`).join('') || '<li class="muted">Комментариев пока нет.</li>'}</ul>`;
      sec().querySelector('.adm-list').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-del]');
        if (!b) return;
        const li = b.closest('[data-cid]');
        const ok = await dialog({ icon: '💬', danger: true, title: 'Удалить комментарий?', who: li.querySelector('.adm-who b').textContent, text: li.querySelector('.adm-text').textContent, button: 'Удалить', submit: () => call('DELETE', '/admin/comment/' + encodeURIComponent(li.dataset.cid)) });
        if (ok) { li.classList.add('gone'); setTimeout(() => li.remove(), 300); }
      });
    } catch (x) { if (!stale(my)) fail(x); }
  }
  // почта сайта (Resend): подключена ли, последняя отправка и её ответ, тестовое письмо себе
  // уровни: опыт и уровень каждого, журнал начислений, поправки, опыт за прошлое, тематическая неделя
  // ---------- тематическая неделя: панель с заготовками, группами действий и категориями оценок ----------
  // Состояние формы живёт в EVF, чтобы перерисовка вкладки «Уровни» (журнал, подарки) не сбрасывала выбор
  const EV_GROUPS = [
    ['Оценки', ['rate', 'review', 'rate_full', 'plan_done', 'import']],
    ['Музыка: разбор альбома', ['album_track', 'album_full']],
    ['Тир-листы', ['tier', 'tier_share', 'tier_coop', 'tier_coop_host']],
    ['Друзья', ['react', 'comment', 'got_react', 'got_comment', 'friend']],
    ['Лоты и игры', ['lots_host', 'lot_add', 'lot_win', 'predict_win', 'bingo_win', 'king_host', 'king_vote', 'riddle', 'guess']],
  ];
  const EV_RATE = new Set(['rate', 'review', 'rate_full', 'plan_done', 'import']);
  const EV_FREE = new Set(['rate', 'review', 'rate_full', 'plan_done', 'album_track', 'album_full']); // как FREE_KINDS в levels.js
  const EV_PRESETS = [
    { id: 'music', t: 'Неделя музыки', kinds: ['rate', 'review', 'rate_full', 'album_track', 'album_full'], cats: ['music'], note: 'Оценивай альбомы и треки — опыта больше' },
    { id: 'rate', t: 'Неделя оценок', kinds: ['rate', 'review', 'rate_full', 'plan_done'], cats: [] },
    { id: 'tier', t: 'Неделя тир-листов', kinds: ['tier', 'tier_share', 'tier_coop', 'tier_coop_host'], cats: [] },
    { id: 'friends', t: 'Неделя друзей', kinds: ['react', 'comment', 'friend', 'got_react', 'got_comment'], cats: [] },
    { id: 'games', t: 'Неделя игр', kinds: ['lots_host', 'lot_add', 'predict_win', 'bingo_win', 'king_host', 'king_vote', 'riddle'], cats: [] },
    // новогодняя: всё, что делают вместе в праздники, — тир-листы, лоты, «Царь Горы», реакции друзьям
    { id: 'newyear', t: 'Новогодняя неделя', kinds: ['rate', 'review', 'tier', 'tier_coop', 'tier_coop_host', 'react', 'comment', 'lots_host', 'lot_add', 'king_host', 'king_vote'], cats: [], note: 'С наступающим! Опыта больше за оценки, тир-листы, лоты и «Царя Горы»' },
  ];
  const EVF = { title: '', mult: 2, n: 7, unit: 'day', kinds: new Set(), cats: new Set(), note: '', ann: true, preset: '' };
  const UNIT_W = { min: ['минуту', 'минуты', 'минут'], hour: ['час', 'часа', 'часов'], day: ['день', 'дня', 'дней'], week: ['неделю', 'недели', 'недель'] };
  const plw = (n, w) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? w[2] : b > 1 && b < 5 ? w[1] : b === 1 ? w[0] : w[2]; };
  function evLabel(d, k) { const x = d.kinds.find((y) => y.k === k); return x ? x.label : k; }
  function evSummary(d) {
    const ks = [...EVF.kinds];
    if (!ks.length) return '<span class="muted">Выбери заготовку или действия ниже — тут появится, что получится.</span>';
    const cats = [...EVF.cats].map((c) => (d.cats.find((x) => x.k === c) || {}).label || c);
    // оценки выбранной темы в неделю идут без дневного лимита (eventFree в functions/_lib/levels.js)
    const free = cats.length && ks.some((k) => EV_FREE.has(k));
    const rateOnly = cats.length && ks.some((k) => EV_RATE.has(k) || EV_FREE.has(k)) ? ` <span class="ev-only">оценки — только: ${esc(cats.join(', '))}${free ? ', без дневного лимита' : ''}</span>` : '';
    return `<b>${esc(EVF.title || 'Без названия')}</b> · ×${String(EVF.mult).replace('.', ',')} на ${EVF.n} ${plw(EVF.n, UNIT_W[EVF.unit])}<br><span class="muted">за: ${esc(ks.map((k) => evLabel(d, k)).join(', '))}</span>${rateOnly}`;
  }
  function evFormHTML(d) {
    const known = new Set(EV_GROUPS.flatMap((g) => g[1]));
    const groups = EV_GROUPS.map(([g, ks]) => [g, ks.filter((k) => d.kinds.some((x) => x.k === k))]).concat([['Прочее', d.kinds.map((x) => x.k).filter((k) => !known.has(k))]]).filter(([, ks]) => ks.length);
    const chip = (k) => `<button type="button" class="ev-chip-k" data-evk="${esc(k)}" aria-pressed="${EVF.kinds.has(k)}">${esc(evLabel(d, k))}</button>`;
    const hasRate = [...EVF.kinds].some((k) => EV_RATE.has(k));
    return `<div class="ev-form" id="evForm">
      <div class="ev-step"><span class="ev-n">1</span><div><b>Заготовка</b><small>Заполнит название и действия — дальше можно поправить</small>
        <div class="ev-presets">${EV_PRESETS.map((p) => `<button type="button" class="ev-preset" data-evp="${p.id}" aria-pressed="${EVF.preset === p.id}">${esc(p.t)}</button>`).join('')}</div></div></div>
      <div class="ev-step"><span class="ev-n">2</span><div><b>Название, множитель и срок</b>
        <div class="ev-row"><input id="evTitle" class="adm-in" maxlength="80" placeholder="Например: Неделя музыки" value="${esc(EVF.title)}">
          <span class="ev-seg" role="group" aria-label="Множитель">${[1.5, 2, 3].map((m) => `<button type="button" data-evm="${m}" aria-pressed="${EVF.mult === m}">×${String(m).replace('.', ',')}</button>`).join('')}</span>
          <span class="adm-span"><input class="adm-in" type="number" id="evN" min="1" max="999" value="${EVF.n}" aria-label="Сколько"><select class="adm-in" id="evUnit" aria-label="Чего">${['min', 'hour', 'day', 'week'].map((u) => `<option value="${u}"${EVF.unit === u ? ' selected' : ''}>${UNIT_W[u][2]}</option>`).join('')}</select></span></div></div></div>
      <div class="ev-step"><span class="ev-n">3</span><div><b>За что больше опыта</b><small>Нажми на действие, чтобы включить; «все» — вся группа</small>
        <div class="ev-groups">${groups.map(([g, ks]) => { const on = ks.filter((k) => EVF.kinds.has(k)).length; return `<div class="ev-group${on ? ' on' : ''}"><div class="ev-gh"><b>${esc(g)}</b><span class="muted">${on ? on + ' из ' + ks.length : ''}</span><button type="button" class="ev-all" data-evg="${esc(ks.join(','))}">${on === ks.length ? 'снять' : 'все'}</button></div><div class="ev-chips">${ks.map(chip).join('')}</div></div>`; }).join('')}</div></div></div>
      <div class="ev-step${hasRate ? '' : ' off'}"><span class="ev-n">4</span><div><b>Какие оценки</b><small>${hasRate ? 'Пусто — любые. Например, «Музыка» — только альбомы, треки и синглы' : 'Появится, когда выбраны оценки'}</small>
        <div class="ev-chips">${d.cats.map((c) => `<button type="button" class="ev-chip-k" data-evc="${esc(c.k)}" aria-pressed="${EVF.cats.has(c.k)}"${hasRate ? '' : ' disabled'}>${esc(c.label)}</button>`).join('')}</div></div></div>
      <div class="ev-step"><span class="ev-n">5</span><div><b>Объявление</b>
        <textarea id="evNote" class="adm-in" maxlength="300" rows="2" placeholder="Пара слов к объявлению о неделе (можно пусто)">${esc(EVF.note)}</textarea>
        <label class="ev-check"><input type="checkbox" id="evAnn"${EVF.ann ? ' checked' : ''}> окно-объявление при заходе и таймер внизу страницы у всех</label></div></div>
      <div class="ev-sum" id="evSum">${evSummary(d)}</div>
      <button type="button" class="btn primary" id="evStart">Начать неделю</button>
    </div>`;
  }
  function bindEvForm(d, msg) {
    const box = $('#evForm');
    if (!box) return;
    const repaint = () => { const y = box.getBoundingClientRect().top; box.outerHTML = evFormHTML(d); bindEvForm(d, msg); const nb = $('#evForm'); if (nb) window.scrollBy(0, nb.getBoundingClientRect().top - y); };
    const sum = () => { const s = $('#evSum'); if (s) s.innerHTML = evSummary(d); };
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.evp) {
        const p = EV_PRESETS.find((x) => x.id === b.dataset.evp);
        EVF.preset = p.id; EVF.title = p.t; EVF.kinds = new Set(p.kinds.filter((k) => d.kinds.some((x) => x.k === k))); EVF.cats = new Set(p.cats); if (!EVF.note && p.note) EVF.note = p.note;
        repaint();
      } else if (b.dataset.evm) { EVF.mult = +b.dataset.evm; box.querySelectorAll('[data-evm]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.evm === EVF.mult))); sum(); }
      else if (b.dataset.evk) { const k = b.dataset.evk; if (EVF.kinds.has(k)) EVF.kinds.delete(k); else EVF.kinds.add(k); EVF.preset = ''; repaint(); }
      else if (b.dataset.evg) { const ks = b.dataset.evg.split(','); const all = ks.every((k) => EVF.kinds.has(k)); ks.forEach((k) => (all ? EVF.kinds.delete(k) : EVF.kinds.add(k))); EVF.preset = ''; repaint(); }
      else if (b.dataset.evc) { const c = b.dataset.evc; if (EVF.cats.has(c)) EVF.cats.delete(c); else EVF.cats.add(c); repaint(); }
      else if (b.id === 'evStart') {
        if (!EVF.title.trim()) { msg.textContent = 'Нужно название недели.'; $('#evTitle').focus(); return; }
        if (!EVF.kinds.size) { msg.textContent = 'Выбери хотя бы одно действие.'; return; }
        b.disabled = true;
        const hasRate = [...EVF.kinds].some((k) => EV_RATE.has(k));
        try {
          await call('PUT', '/admin/levels/event', { title: EVF.title, mult: EVF.mult, n: EVF.n, unit: EVF.unit, kinds: [...EVF.kinds], cats: hasRate ? [...EVF.cats] : [], note: EVF.note, announce: EVF.ann });
          Object.assign(EVF, { title: '', kinds: new Set(), cats: new Set(), note: '', preset: '' });
          levels();
        } catch (x) { b.disabled = false; if (lostAdmin(x) || lostSession(x)) fail(x); else msg.textContent = x.message; }
      }
    });
    box.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'evTitle') { EVF.title = t.value; EVF.preset = ''; sum(); }
      else if (t.id === 'evN') { EVF.n = Math.max(1, Math.min(999, Math.round(+t.value || 1))); sum(); }
      else if (t.id === 'evNote') EVF.note = t.value;
    });
    box.addEventListener('change', (e) => {
      if (e.target.id === 'evUnit') { EVF.unit = e.target.value; sum(); }
      else if (e.target.id === 'evAnn') EVF.ann = e.target.checked;
    });
  }
  // идущая неделя: что, сколько, до когда; «Закончить»
  function evRunHTML(ev, d) {
    const left = ev.until - Date.now(), dd = Math.floor(left / 864e5), hh = Math.floor(left / 3600e3) % 24, mm = Math.floor(left / 60e3) % 60;
    const cats = (ev.cats || []).map((c) => (d.cats.find((x) => x.k === c) || {}).label || c);
    return `<div class="ev-run"><span class="ev-x">×${String(ev.mult).replace('.', ',')}</span><div><b>${esc(ev.title)}</b>
      <small>идёт до ${esc(when(ev.until))} — осталось ${dd ? dd + ' д ' : ''}${hh} ч ${mm} мин</small>
      <small>за: ${esc(ev.kinds.map((k) => evLabel(d, k)).join(', '))}${cats.length ? ' · оценки — только: ' + esc(cats.join(', ')) + (ev.kinds.some((k) => EV_FREE.has(k)) ? ', без дневного лимита' : '') : ''}</small></div>
      <button type="button" class="btn ghost" id="lvEvOff">Закончить</button></div>`;
  }
  async function levels() {
    const my = fresh();
    try {
      const d = await call('GET', '/admin/levels');
      const [gifts, seasons] = d.mode === 'off' ? [{ items: [] }, null] : await Promise.all([call('GET', '/admin/levels/gifts'), call('GET', '/admin/levels/seasons')]);
      if (stale(my)) return;
      const MODE = { off: 'выключены (LEVELS = "0")', admins: 'видят только админы', all: 'включены для всех' };
      const ev = d.event;
      // время для <input type="datetime-local">: по часам этого компьютера
      const localInput = (t) => (t ? new Date(t - new Date(t).getTimezoneOffset() * 60e3).toISOString().slice(0, 16) : '');
      const cur = seasons && seasons.current;
      const seasonBox = !cur ? '' : `<div class="adm-lv-ev"><h3 class="h3">Сезон ${cur.n}${cur.title && cur.title !== 'Сезон ' + cur.n ? ' · ' + esc(cur.title) : ''}</h3>
          <p class="muted">Звание считается по опыту за сезон. В конце сезона звания сбрасываются: итоги каждого (опыт, звание, место) сохраняются, все снова «Людишка», уровень и награды остаются. Всем приходит письмо в почту.</p>
          <p>Идёт с ${esc(when(cur.start))} · сброс ${cur.end ? esc(when(cur.end)) : 'не назначен'} · с опытом за сезон: ${cur.players}</p>
          ${cur.top.length ? `<div class="adm-lv-log" style="display:grid">${cur.top.map((t) => `<div><span>${t.place}.</span><span>${esc(t.username)} · ${esc(t.rank)}</span><b>${t.xp}</b></div>`).join('')}</div>` : ''}
          <div class="adm-ann-row"><input type="datetime-local" id="lvSeEnd" value="${esc(localInput(cur.end))}" aria-label="Когда сбросить звания"><input id="lvSeTitle" maxlength="60" placeholder="Название сезона, например: Сезон 2 — зима" value="${esc(cur.title || '')}" aria-label="Название сезона"></div>
          <div class="adm-lv-kinds"><label><input type="checkbox" id="lvSeAnn" checked> объявление вверху сайта до самого сброса</label>
            <label><input type="checkbox" id="lvSeRemind"${cur.remind && !cur.remind.canceled && !cur.remind.doneAt ? ' checked' : ''}${seasons.mail ? '' : ' disabled'}> напомнить письмом за 3 дня до сброса</label></div>
          ${cur.remind && !cur.remind.canceled ? `<p class="muted">${cur.remind.doneAt ? `Напоминание ушло: ${cur.remind.sent} из ${cur.remind.total}.` : cur.remind.queuedAt ? `Напоминание уходит: ${cur.remind.sent} из ${cur.remind.total}.` : `Напоминание уйдёт ${esc(when(cur.remind.startAt))} (с ближайшей пачкой рассылки).`}</p>` : ''}
          <div class="adm-ann-row"><button type="button" class="btn primary" id="lvSePlan">Запланировать сброс</button><button type="button" class="btn ghost" id="lvSeNow">Сбросить сейчас</button></div>
          <p class="muted">Время — по часам этого компьютера. По умолчанию сброс 1-го числа в 00:00 по Киеву.</p>
          ${seasons.history.length ? `<details class="adm-lv-hist"><summary>Прошлые сезоны (${seasons.history.length})</summary>${seasons.history.map((s) => `<div class="adm-lv-log" style="display:grid">
            <div><span>${esc(when(s.start))} — ${esc(when(s.closed))}</span><span><b>Сезон ${s.n}</b>${s.title && s.title !== 'Сезон ' + s.n ? ' · ' + esc(s.title) : ''} · участников ${s.players}</span><b></b></div>
            ${s.top.map((t) => `<div><span>${t.place}.</span><span>${esc(t.username)} · ${esc(t.rank)}</span><b>${t.xp}</b></div>`).join('')}</div>`).join('')}</details>` : ''}
        </div>`;
      sec().innerHTML = `<div class="head"><h2 class="h2">Уровни</h2><span class="label">${esc(MODE[d.mode] || d.mode)}</span></div>
        <p class="muted">Опыт за оценки, общение, тир-листы и лоты. Правила — в functions/_lib/levels.js, включение — LEVELS в wrangler.toml.</p>
        ${d.mode === 'off' ? '' : `${seasonBox}<div class="adm-ann-row"><button type="button" class="btn ghost" id="lvBack">Начислить опыт за прошлое всем</button></div>
        <p class="adm-err" id="lvMsg" role="status"></p>
        <div class="adm-lv-ev"><h3 class="h3">Пересчёт опыта</h3>
          <p class="muted">Приводит опыт всех к нынешним правилам: трек альбома — не новая оценка, а импорт из Letterboxd и Steam не идёт в задания «новые оценки». Оценка-трек вместо опыта за оценку получает опыт за трек, а задания дня и недели, которые без треков и импорта не набраны, списываются вместе с «Все три». Уровень опускается на столько, сколько отнял пересчёт; достижения остаются. Сначала «Проверить» — ничего не меняет, только показывает.</p>
          <div class="adm-ann-row"><button type="button" class="btn ghost" id="lvRcCheck">Проверить</button><button type="button" class="btn primary" id="lvRcApply" disabled>Применить</button></div>
          <div id="lvRcOut"></div>
        </div>
        <div class="adm-lv-ev"><h3 class="h3">Почта: подарок</h3>
          <p class="muted">Письмо придёт в «Почту» в меню ☰. Если указать опыт, у письма будет кнопка «Забрать»; каждый заберёт один раз.</p>
          <div class="adm-ann-row"><input id="lvGiftTo" maxlength="40" placeholder="Кому: всем или @юзернейм" value="всем"><input id="lvGiftTitle" maxlength="80" placeholder="Заголовок, например: Спасибо, что вы с нами"></div>
          <textarea id="lvGiftBody" maxlength="600" rows="3" placeholder="Текст письма (можно пусто)"></textarea>
          <div class="adm-ann-row"><input id="lvGiftXp" type="number" min="0" max="1000" step="10" value="50" aria-label="Опыт в подарок"><select id="lvGiftDays"><option value="30">забрать за 30 дней</option><option value="7">за 7 дней</option><option value="90">за 90 дней</option></select><button type="button" class="btn primary" id="lvGiftSend">Отправить</button></div>
          ${gifts.items.length ? `<div class="adm-lv-log" style="display:grid">${gifts.items.map((g) => `<div><span>${esc(when(g.at))}</span><span>${esc(g.to)} · ${esc(g.title)} · +${g.xp} · забрали ${g.claimed}${g.until && g.until < Date.now() ? ' · закрыто' : ''}</span>${g.until && g.until > Date.now() ? `<button type="button" class="btn ghost small" data-giftoff="${esc(g.id)}">Отозвать</button>` : '<b></b>'}</div>`).join('')}</div>` : ''}
        </div>
        <div class="adm-lv-ev"><h3 class="h3">Тематическая неделя</h3>
          ${ev ? evRunHTML(ev, d) : evFormHTML(d)}
        </div>
        <ul class="adm-list">${d.users.map((u, i) => `<li class="adm-row" style="--k:${Math.min(i, 12)}">
          <div class="adm-who"><b>${esc(u.username)} <span class="muted">@${esc(u.handle)}</span>${u.fast ? ' <em class="adm-badge bad" title="Больше 60 начислений за последний час">быстро</em>' : ''}${u.hidden ? ' <em class="adm-badge mute">уровень скрыт</em>' : ''}</b>
            <small>ур. ${u.level} · ${esc(u.rank)} (за сезон ${u.season}) · ${u.xp} опыта всего · за неделю ${u.week} · серия ${u.streak} (лучшая ${u.best}) · ачивок ${u.ach}</small></div>
          <div class="adm-acts"><button type="button" class="btn ghost small" data-lvlog="${esc(u.id)}">Журнал</button><button type="button" class="btn ghost small" data-lvadj="${esc(u.id)}" data-name="${esc(u.username)}">Опыт ±</button></div>
          <div class="adm-lv-log" id="lvLog-${esc(u.id)}" hidden></div>
        </li>`).join('')}</ul>`}`;
      const msg = $('#lvMsg');
      // сезон: назначить сброс или сбросить сразу
      const plan = $('#lvSePlan');
      if (plan) plan.addEventListener('click', async () => {
        const v = $('#lvSeEnd').value, end = v ? new Date(v).getTime() : NaN;
        if (!Number.isFinite(end)) { msg.textContent = 'Выбери дату и время сброса.'; return; }
        plan.disabled = true;
        try { await call('PUT', '/admin/levels/season', { end, title: $('#lvSeTitle').value, announce: $('#lvSeAnn').checked, remind: $('#lvSeRemind').checked }); levels(); }
        catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { msg.textContent = x.message; plan.disabled = false; } }
      });
      const now_ = $('#lvSeNow');
      if (now_) now_.addEventListener('click', async () => {
        const ok = await dialog({ icon: '⏱', danger: true, title: `Сбросить звания сейчас?`, who: `Сезон ${cur.n}`,
          text: 'Сезон закончится прямо сейчас: итоги каждого сохранятся, все начнут следующий сезон с «Людишки», всем придёт письмо. Уровень и награды останутся. Отменить нельзя.',
          button: 'Сбросить', submit: () => call('POST', '/admin/levels/season/reset') });
        if (ok) levels();
      });
      // действия «всем» и то, что не вернуть, — только через окно с подтверждением
      const back = $('#lvBack');
      if (back) back.addEventListener('click', async () => {
        let n = 0;
        const ok = await dialog({ icon: '⭐', title: 'Начислить опыт за прошлое всем?', who: 'Уровни',
          text: 'Каждому досчитается опыт за то, что уже сделано на сайте: оценки, отзывы, тир-листы, друзей, реакции, комментарии и сборы лотов. Повторный запуск ничего не удваивает, но снять начисленное можно только вручную: «Опыт ±» у человека.',
          button: 'Начислить', submit: async () => {
            let after = '';
            n = 0;
            do { const r = await call('POST', '/admin/levels/backfill', { after }); n += r.users.length; after = r.next; } while (after);
          } });
        if (!ok) return;
        msg.textContent = `Готово: ${n} человек.`;
        setTimeout(levels, 1200);
      });
      // пересчёт опыта: по 10 человек за запрос, пока сервер отдаёт next
      const rcCheck = $('#lvRcCheck'), rcApply = $('#lvRcApply'), rcOut = $('#lvRcOut');
      const recalc = async (apply) => {
        const users = [];
        let after = '', scanned = 0;
        do {
          const r = await call('POST', '/admin/levels/recalc', { apply, after });
          users.push(...r.users); scanned += r.scanned; after = r.next;
          rcOut.innerHTML = `<p class="muted">Проверено ${scanned}…</p>`;
        } while (after);
        return { users, scanned };
      };
      const rcShow = (res, applied) => {
        const lost = res.users.reduce((a, u) => a + u.xpBefore - u.xpAfter, 0);
        const head = res.users.length
          ? `${applied ? 'Готово' : 'Изменится'}: ${res.users.length} из ${res.scanned} · опыта ${lost > 0 ? '−' : '+'}${Math.abs(lost)}`
          : `Всё уже по правилам: проверено ${res.scanned}.`;
        rcOut.innerHTML = `<p>${head}</p>${res.users.length ? `<div class="adm-lv-log" style="display:grid">${res.users.map((u) => {
          const what = [u.tracks ? `треков ${u.tracks}` : '', ...u.quests.map((q) => `${q.kind === 'quest_week' ? 'неделя' : q.kind === 'quest_all' ? 'все три' : 'день'} ${q.ref.split(':')[0]} «${q.title}» −${q.xp}`)].filter(Boolean).join(' · ');
          return `<div><span>${esc(u.username)}${u.handle ? ' @' + esc(u.handle) : ''}</span><span>${esc(what)}${u.levelAfter !== u.levelBefore ? ` · ур. ${u.levelBefore} → ${u.levelAfter}` : ''}</span><b>${u.xpBefore} → ${u.xpAfter}</b></div>`;
        }).join('')}</div>` : ''}`;
      };
      if (rcCheck) rcCheck.addEventListener('click', async () => {
        rcCheck.disabled = true; rcApply.disabled = true;
        try { const res = await recalc(false); rcShow(res, false); rcApply.disabled = !res.users.length; }
        catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else rcOut.innerHTML = `<p class="adm-err">${esc(x.message)}</p>`; }
        rcCheck.disabled = false;
      });
      if (rcApply) rcApply.addEventListener('click', async () => {
        const ok = await dialog({ icon: '⚖', danger: true, title: 'Пересчитать опыт всем?', who: 'Уровни',
          text: 'Опыт, задания и уровни приведутся к нынешним правилам — как в списке после «Проверить». Отменить можно только вручную: «Опыт ±» у человека.',
          button: 'Пересчитать', submit: async () => { const res = await recalc(true); rcShow(res, true); } });
        if (ok) rcApply.disabled = true; // итог остаётся на экране; список людей обновится при следующем открытии вкладки
      });
      // подарок: «Кому» — всем или @юзернейм, пустое поле — не «всем»
      const send = $('#lvGiftSend');
      if (send) send.addEventListener('click', async () => {
        const to = $('#lvGiftTo').value.trim(), all = /^(все[мх]?|all)$/i.test(to);
        if (!to) { msg.textContent = 'Впиши, кому подарок: «всем» или @юзернейм.'; $('#lvGiftTo').focus(); return; }
        const gift = { to: all ? 'all' : to, title: $('#lvGiftTitle').value, body: $('#lvGiftBody').value, xp: +$('#lvGiftXp').value || 0, days: +$('#lvGiftDays').value };
        if (all) {
          const title = gift.title.trim();
          if (!title) { msg.textContent = 'Нужен заголовок письма.'; $('#lvGiftTitle').focus(); return; }
          const ok = await dialog({ icon: '🎁', title: 'Отправить подарок всем?', who: title,
            text: gift.xp ? `Письмо придёт в «Почту» каждому, и каждый сможет забрать +${gift.xp} опыта. Отозвать можно, но кто уже забрал, оставит опыт себе.` : 'Письмо придёт в «Почту» каждому.',
            button: 'Отправить всем', submit: () => call('POST', '/admin/levels/gift', gift) });
          if (ok) levels();
          return;
        }
        send.disabled = true;
        try {
          await call('POST', '/admin/levels/gift', gift);
          levels();
        } catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { msg.textContent = x.message; send.disabled = false; } }
      });
      document.querySelectorAll('[data-giftoff]').forEach((b) => b.addEventListener('click', async () => {
        const g = gifts.items.find((x) => x.id === b.dataset.giftoff);
        const ok = await dialog({ icon: '🎁', danger: true, title: 'Отозвать подарок?', who: g ? `${g.to} · ${g.title}` : '',
          text: 'Подарок закроется: кто ещё не забрал, уже не заберёт, а забранное останется.', button: 'Отозвать',
          submit: () => call('DELETE', '/admin/levels/gift?id=' + encodeURIComponent(b.dataset.giftoff)) });
        if (ok) levels();
      }));
      bindEvForm(d, msg);
      const offB = $('#lvEvOff');
      if (offB) offB.addEventListener('click', async () => {
        const ok = await dialog({ icon: '⏱', danger: true, title: 'Закончить неделю сейчас?', who: ev ? ev.title : '',
          text: 'Множитель опыта перестанет действовать сразу у всех, таймер и объявление о неделе пропадут. Уже начисленное останется.',
          button: 'Закончить', submit: () => call('DELETE', '/admin/levels/event') });
        if (ok) levels();
      });
      document.querySelectorAll('[data-lvlog]').forEach((b) => b.addEventListener('click', async () => {
        const box = $('#lvLog-' + b.dataset.lvlog);
        if (!box.hidden) { box.hidden = true; return; }
        try {
          const r = await call('GET', '/admin/levels/log?id=' + encodeURIComponent(b.dataset.lvlog));
          box.innerHTML = r.items.length ? r.items.slice(0, 60).map((x) => `<div class="${x.gone ? 'gone' : ''}"><span>${esc(when(x.at))}</span><span>${esc(x.what)}${x.peer && x.kind === 'admin' ? ' · ' + esc(x.peer) : ''}</span><b>${x.xp > 0 ? '+' : ''}${x.xp}</b></div>`).join('') : '<p class="muted">Пусто.</p>';
          box.hidden = false;
        } catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else msg.textContent = x.message; }
      }));
      document.querySelectorAll('[data-lvadj]').forEach((b) => b.addEventListener('click', () => {
        const row = b.closest('.adm-row');
        if (row.querySelector('.adm-lv-adj')) return;
        const f = document.createElement('form');
        f.className = 'adm-lv-adj adm-ann-row';
        f.innerHTML = `<input type="number" step="1" required placeholder="+50 или -50" aria-label="Сколько опыта"><input maxlength="120" placeholder="За что (видно в журнале)" aria-label="За что"><button class="btn primary">Сохранить</button>`;
        f.addEventListener('submit', async (e) => {
          e.preventDefault();
          const [n, note] = f.querySelectorAll('input');
          try { await call('POST', '/admin/levels/adjust', { id: b.dataset.lvadj, xp: +n.value, note: note.value }); levels(); }
          catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else msg.textContent = x.message; }
        });
        row.appendChild(f);
        f.querySelector('input').focus();
      }));
    } catch (x) { if (!stale(my)) fail(x); }
  }

  // рассылка «Что нового»: черновик письма живёт в этом браузере, пока его не разослали
  const MO_DRAFT = 'casualhub.admin.mailout.v1';
  const moItems = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6)
    .map((l) => { const m = l.match(/^(.+?)\s+[—–-]\s+(.+)$/); return m ? { t: m[1].trim(), d: m[2].trim() } : { t: l, d: '' }; });
  const moLines = (items) => items.map((it) => (it.d ? `${it.t} — ${it.d}` : it.t)).join('\n');
  // последний выпуск «Что нового»: заголовок и первые пункты (у пункта — первое предложение)
  async function moFromLog(name) {
    let r = await fetch('/' + name, { cache: 'no-cache' });
    if (!r.ok) r = await fetch('/' + name + '.html', { cache: 'no-cache' });
    if (!r.ok) throw new Error('Не получилось открыть «Что нового»');
    const box = new DOMParser().parseFromString(await r.text(), 'text/html');
    const rel = box.querySelector('.rel');
    if (!rel) throw new Error('В «Что нового» нет выпусков');
    const items = [...rel.querySelectorAll('p')].slice(0, 5).map((p) => {
      const b = p.querySelector('b'), t = b ? b.textContent.replace(/\s+/g, ' ').trim() : '';
      let d = p.textContent.replace(/\s+/g, ' ').trim();
      if (t && d.startsWith(t)) d = d.slice(t.length).trim();
      const cut = d.indexOf('. ', 40);
      if (d.length > 170) d = cut > 0 && cut < 220 ? d.slice(0, cut + 1) : d.slice(0, 170).replace(/\s+\S*$/, '') + '…';
      return t ? { t, d } : { t: d.slice(0, 80), d: '' };
    });
    const h = rel.querySelector('h4');
    return { subject: h ? h.textContent.replace(/\s+/g, ' ').trim() : '', items };
  }
  async function mail() {
    const my = fresh();
    try {
      const [d, mo, tg] = await Promise.all([call('GET', '/admin/mail'), call('GET', '/admin/mailout'), call('GET', '/admin/tg').catch(() => ({ on: false }))]);
      if (stale(my)) return;
      const last = d.last;
      const kinds = { reset: 'сброс пароля', verify: 'подтверждение почты', test: 'тестовое' };
      let draft = null;
      try { draft = JSON.parse(localStorage.getItem(MO_DRAFT) || 'null'); } catch (e) {}
      const dr = draft || {};
      const cur = mo.current;
      const why = cur && cur.pausedUntil ? (cur.pauseKind === 'limit'
        ? `Лимит писем на сутки исчерпан — остальное уйдёт после ${esc(when(cur.pausedUntil))} (ночью сам cron в rt или кнопка «Продолжить»).`
        : `Resend не принял пачку: ${esc(cur.lastError || '—')}. Исправь причину и нажми «Продолжить».`) : '';
      const curBox = !cur ? '' : `<div class="adm-mo-st"><p><b>«${esc(cur.subject)}»</b>: отправлено ${cur.sent} из ${cur.total}.${cur.total > cur.sent && !cur.pausedUntil ? ' Остальное — следующими пачками.' : ''}</p>
          ${why ? `<p class="muted">${why}</p>` : ''}
          <div class="adm-ann-row"><button type="button" class="btn primary" id="moMore">Продолжить</button><button type="button" class="btn ghost" id="moStop" data-id="${cur.id}">Остановить</button></div></div>`;
      const recent = (mo.recent || []).filter((x) => !cur || x.id !== cur.id);
      sec().innerHTML = `<div class="head"><h2 class="h2">Почта</h2><span class="label">${d.on ? 'подключена' : 'не подключена'}</span></div>
        <p class="muted">Письма для «Забыли пароль?» и подтверждения почты уходят через Resend. Ключ задаётся в Cloudflare (MAIL_KEY), здесь не показывается.</p>
        <ul class="adm-mail">
          <li><b>Ключ</b> ${d.hasKey ? (d.keyLooksRight ? 'есть' : 'есть, но не похож на ключ Resend (должен начинаться с re_)') : 'нет'}</li>
          <li><b>Отправитель</b> ${d.from ? esc(d.from) : 'не задан (MAIL_FROM)'}</li>
          <li><b>Последнее письмо</b> ${last ? `${esc(when(last.at))} · ${esc(kinds[last.kind] || last.kind || '')} · ${esc(last.to || '')} · ${last.ok ? '<span class="adm-ok">ушло</span>' : `<span class="adm-bad">не ушло (${esc(last.status)})</span>`}` : 'пока не отправлялось'}</li>
          ${last && !last.ok ? `<li><b>Ответ Resend</b> ${esc(last.msg || '—')}</li>` : ''}
        </ul>
        <div class="adm-ann-row"><button type="button" class="btn primary" id="admMailTest"${d.on ? '' : ' disabled'}>Отправить тестовое письмо себе${d.to ? ' (' + esc(d.to) + ')' : ''}</button></div>
        <p class="adm-err" id="admMailMsg" role="status"></p>
        <div class="adm-lv-ev"><h3 class="h3">Рассылка «Что нового»</h3>
          <p class="muted">Письмо всем с подтверждённой почтой, кроме заблокированных и отписавшихся: сейчас это ${mo.eligible} ${plural(mo.eligible, 'человек', 'человека', 'человек')}${mo.langs ? ` (письма по-украински — у ${mo.langs.uk}, по-английски — у ${mo.langs.en}; нет их версии — им уйдёт русская)` : ''}. Уходит пачками, не больше ${mo.cap} писем за сутки (у бесплатного Resend 100 в день на все письма, остальное оставляем кодам входа); за последние сутки ушло ${mo.sent24}. В каждом письме — ссылка «Отписаться». То же письмо появится во «внутренней» почте уровней.</p>
          ${curBox}
          ${(mo.planned || []).length ? `<p class="muted">Запланировано: ${mo.planned.map((p) => `«${esc(p.subject)}» — ${esc(when(p.startAt))}`).join(', ')}.</p>` : ''}
          <div class="adm-ann-row"><button type="button" class="btn ghost" id="moFill">Подставить из «Что нового»</button></div>
          <input id="moSubject" maxlength="120" placeholder="Тема письма" aria-label="Тема письма" value="${esc(dr.subject || '')}">
          <textarea id="moTeaser" maxlength="500" rows="2" placeholder="Пара слов, чтобы захотелось зайти" aria-label="Текст под заголовком">${esc(dr.teaser || '')}</textarea>
          <textarea id="moItems" rows="6" placeholder="Что нового — 3–6 пунктов, по одному в строке: Заголовок — короткий текст" aria-label="Пункты">${esc(dr.items || '')}</textarea>
          <details class="adm-lv-hist"><summary>Украинская версия — для тех, у кого письма на украинском</summary>
            <input id="moSubjectUk" maxlength="120" placeholder="Тема листа" aria-label="Тема письма по-украински" value="${esc(dr.subjectUk || '')}">
            <textarea id="moTeaserUk" maxlength="500" rows="2" placeholder="Кілька слів, щоб захотілося зайти" aria-label="Текст под заголовком по-украински">${esc(dr.teaserUk || '')}</textarea>
            <textarea id="moItemsUk" rows="6" placeholder="3–6 пунктів, по одному в рядку: Заголовок — короткий текст" aria-label="Пункты по-украински">${esc(dr.itemsUk || '')}</textarea>
          </details>
          <details class="adm-lv-hist"><summary>Английская версия — для тех, у кого письма на английском</summary>
            <input id="moSubjectEn" maxlength="120" placeholder="Subject" aria-label="Subject" value="${esc(dr.subjectEn || '')}">
            <textarea id="moTeaserEn" maxlength="500" rows="2" placeholder="A couple of words to make people curious" aria-label="Teaser">${esc(dr.teaserEn || '')}</textarea>
            <textarea id="moItemsEn" rows="6" placeholder="3–6 items, one per line: Title — short text" aria-label="Items">${esc(dr.itemsEn || '')}</textarea>
          </details>
          <input id="moLink" maxlength="500" placeholder="Ссылка кнопки" aria-label="Ссылка кнопки" value="${esc(dr.link || location.origin + '/#whatsnew')}">
          <div class="adm-ann-row"><button type="button" class="btn ghost" id="moTest"${mo.on ? '' : ' disabled'}>Отправить себе</button><button type="button" class="btn primary" id="moSend"${mo.on && !cur ? '' : ' disabled'}>Разослать всем</button></div>
          <p class="adm-err" id="moMsg" role="status"></p>
          ${recent.length ? `<div class="adm-lv-log" style="display:grid">${recent.map((x) => `<div><span>${esc(when(x.createdAt))}</span><span>«${esc(x.subject)}» · ${x.sent} из ${x.total}${x.canceled ? ' · остановлена' : x.doneAt ? ' · готово' : ''}</span><b></b></div>`).join('')}</div>` : ''}
        </div>
        <div class="adm-lv-ev"><h3 class="h3">Уведомления в Telegram</h3>
          <p class="muted">Бот присылает заявки в друзья, реакции и комментарии тем, кто подключил его в Настройках («Общее» → «Telegram»). Переменные в Cloudflare: TG_TOKEN (от @BotFather), TG_BOT (имя бота без @), TG_SECRET (любая длинная строка). Потом — кнопка ниже.</p>
          <ul class="adm-mail">
            <li><b>Бот</b> ${tg.on ? '@' + esc(tg.bot) : 'не подключён (нет TG_TOKEN или TG_BOT)'}</li>
            ${tg.on ? `<li><b>Вебхук</b> ${tg.webhook ? esc(tg.webhook) : 'не поставлен'}${tg.pending ? ` · ждут ${tg.pending}` : ''}</li>${tg.error ? `<li><b>Ошибка Telegram</b> <span class="adm-bad">${esc(tg.error)}</span></li>` : ''}<li><b>Подключили</b> ${tg.linked} ${plural(tg.linked, 'человек', 'человека', 'человек')}</li>${tg.secret ? '' : '<li><b>TG_SECRET</b> <span class="adm-bad">не задан — без него вебхук не поставить</span></li>'}` : ''}
          </ul>
          <div class="adm-ann-row"><button type="button" class="btn primary" id="admTgHook"${tg.on && tg.secret ? '' : ' disabled'}>Поставить вебхук на этот сайт</button></div>
          <p class="adm-err" id="admTgMsg" role="status"></p>
        </div>`;
      $('#admTgHook').addEventListener('click', async (e) => {
        const b = e.currentTarget, m = $('#admTgMsg');
        b.disabled = true; m.textContent = 'Ставлю…';
        try { const r = await call('POST', '/admin/tg/webhook'); m.textContent = `Готово: ${r.url}`; setTimeout(mail, 1200); }
        catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { m.textContent = x.message; b.disabled = false; } }
      });
      $('#admMailTest').addEventListener('click', async (e) => {
        const b = e.currentTarget, m = $('#admMailMsg');
        b.disabled = true; m.textContent = 'Отправляю…';
        try {
          const r = await call('POST', '/admin/mail-test');
          m.textContent = r.ok ? `Ушло на ${r.to}. Проверь почту, в том числе «Спам».` : 'Не ушло. Ответ Resend — в строке выше.';
          setTimeout(mail, r.ok ? 1500 : 0);
        } catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { m.textContent = x.message; b.disabled = false; } }
      });
      // рассылка: черновик, «Подставить», «Отправить себе», «Разослать всем», «Продолжить», «Остановить»
      const moMsg = $('#moMsg');
      const val = (id) => $('#' + id).value.trim();
      const saveDraft = () => {
        try {
          localStorage.setItem(MO_DRAFT, JSON.stringify({ subject: val('moSubject'), teaser: val('moTeaser'), items: $('#moItems').value, subjectUk: val('moSubjectUk'), teaserUk: val('moTeaserUk'), itemsUk: $('#moItemsUk').value,
            subjectEn: val('moSubjectEn'), teaserEn: val('moTeaserEn'), itemsEn: $('#moItemsEn').value, link: val('moLink') }));
        } catch (e) {}
      };
      sec().querySelectorAll('#moSubject, #moTeaser, #moItems, #moSubjectUk, #moTeaserUk, #moItemsUk, #moSubjectEn, #moTeaserEn, #moItemsEn, #moLink').forEach((n) => n.addEventListener('input', saveDraft));
      // украинская и английская версии — только если у них есть тема и пункты; иначе этим людям уйдёт русская
      const part = (sfx) => (val('moSubject' + sfx) && moItems($('#moItems' + sfx).value).length ? { subject: val('moSubject' + sfx), teaser: val('moTeaser' + sfx), items: moItems($('#moItems' + sfx).value) } : null);
      const content = () => ({ ru: { subject: val('moSubject'), teaser: val('moTeaser'), items: moItems($('#moItems').value) }, uk: part('Uk'), en: part('En'), link: val('moLink') });
      const ready = (c) => {
        if (!c.ru.subject) return 'Нужна тема письма.';
        if (c.ru.items.length < 3) return 'Нужно хотя бы 3 пункта, что нового (по одному в строке).';
        return '';
      };
      $('#moFill').addEventListener('click', async (e) => {
        const b = e.currentTarget;
        b.disabled = true; moMsg.textContent = 'Беру из «Что нового»…';
        try {
          const [ru, uk, en] = await Promise.all([moFromLog('whatsnew'), moFromLog('whatsnew-uk').catch(() => null), moFromLog('whatsnew-en').catch(() => null)]);
          $('#moSubject').value = ru.subject;
          if (!val('moTeaser')) $('#moTeaser').value = 'Мы обновили Казуал Хаб — вот главное:';
          $('#moItems').value = moLines(ru.items);
          if (uk) {
            $('#moSubjectUk').value = uk.subject;
            if (!val('moTeaserUk')) $('#moTeaserUk').value = 'Ми оновили Казуал Хаб — ось головне:';
            $('#moItemsUk').value = moLines(uk.items);
          }
          if (en) {
            $('#moSubjectEn').value = en.subject;
            if (!val('moTeaserEn')) $('#moTeaserEn').value = 'We’ve updated Casual Hub — here are the highlights:';
            $('#moItemsEn').value = moLines(en.items);
          }
          saveDraft();
          moMsg.textContent = 'Готово: поправь, если нужно, и отправь себе для проверки.';
        } catch (x) { moMsg.textContent = x.message; }
        b.disabled = false;
      });
      $('#moTest').addEventListener('click', async (e) => {
        const b = e.currentTarget, c = content(), bad = ready(c);
        if (bad) { moMsg.textContent = bad; return; }
        b.disabled = true; moMsg.textContent = 'Отправляю себе…';
        try {
          const r = await call('POST', '/admin/mailout/test', { content: c });
          const names = (r.langs || ['ru']).map((l) => ({ ru: 'русское', uk: 'украинское', en: 'английское' })[l]);
          moMsg.textContent = `Ушло на ${r.to}${names.length > 1 ? ` (${names.slice(0, -1).join(', ')} и ${names[names.length - 1]})` : ''}. Проверь, как выглядит, в том числе в тёмной теме почты.`;
        } catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else moMsg.textContent = x.message; }
        b.disabled = false;
      });
      $('#moSend').addEventListener('click', async () => {
        const c = content(), bad = ready(c);
        if (bad) { moMsg.textContent = bad; return; }
        const L = mo.langs || {};
        const miss = [L.uk && !c.uk ? `${L.uk} с письмами по-украински` : '', L.en && !c.en ? `${L.en} с письмами по-английски` : ''].filter(Boolean);
        const ok = await dialog({ icon: '✉', title: 'Разослать письмо всем?', who: c.ru.subject,
          text: `Получат ${mo.eligible} ${plural(mo.eligible, 'человек', 'человека', 'человек')}.${miss.length ? ` Своей версии нет — русское письмо получат ${miss.join(' и ')}.` : ''} За сутки уйдёт не больше ${mo.cap} писем, остальные — в следующие дни. Отменить отправленное нельзя.`,
          button: 'Разослать', submit: () => call('POST', '/admin/mailout', { content: c }) });
        if (ok) { try { localStorage.removeItem(MO_DRAFT); } catch (e) {} mail(); }
      });
      const more = $('#moMore');
      if (more) more.addEventListener('click', async () => {
        more.disabled = true; moMsg.textContent = 'Отправляю пачку…';
        try {
          const r = await call('POST', '/admin/mailout/continue');
          const s = r.step || {};
          moMsg.textContent = s.sentNow ? `Ушло ещё ${s.sentNow}.` : s.limited || s.paused ? `Отправлено ${r.current ? r.current.sent : 0} из ${r.current ? r.current.total : 0}, остальное — завтра.` : s.done ? 'Рассылка закончилась.' : s.failed ? 'Resend не принял пачку, причина — выше.' : '';
          setTimeout(mail, 1200);
        } catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { moMsg.textContent = x.message; more.disabled = false; } }
      });
      const stop = $('#moStop');
      if (stop) stop.addEventListener('click', async () => {
        const ok = await dialog({ icon: '✉', danger: true, title: 'Остановить рассылку?', text: 'Кто ещё не получил письмо, уже не получит. Отправленное останется.', button: 'Остановить', submit: () => call('DELETE', '/admin/mailout?id=' + stop.dataset.id) });
        if (ok) mail();
      });
    } catch (x) { if (!stale(my)) fail(x); }
  }

  // резервные копии базы: каждую ночь их делает casualhub-rt (rt/backup.js), здесь — список, «Сделать копию сейчас» и скачать
  const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' КБ' : mb(n));
  const rowsText = (n) => `${n} ${plural(n, 'строка', 'строки', 'строк')}`;
  let backupT = 0;
  async function backup() {
    const my = fresh();
    clearTimeout(backupT);
    try {
      const d = await call('GET', '/admin/backup');
      if (stale(my)) return;
      if (!d.on) {
        sec().innerHTML = `<div class="head"><h2 class="h2">Копии</h2><span class="label">не включены</span></div>
          <p class="muted">Копию базы каждую ночь делает Worker casualhub-rt и кладёт в хранилище R2. Пока он не выложен вместе с хранилищем, копий нет. Порядок — в README, раздел «Резервные копии».</p>`;
        return;
      }
      const run = d.run, facts = (list) => list.map((x) => `<span>${esc(x)}</span>`).join('');
      sec().innerHTML = `<div class="head"><h2 class="h2">Копии</h2><span class="label">каждую ночь, хранятся последние ${d.keep}</span></div>
        <p class="muted">В копии все оценки, фото, тир-листы, лоты и аккаунты. Пароли, 2FA и пин-коды в ней зашифрованы ключом BACKUP_KEY, которого в хранилище нет. Входы на устройствах в копию не попадают: после восстановления все войдут заново. Файл — JSON Lines, восстановление описано в README.</p>
        ${d.secrets === 'blank' ? '<p class="adm-err">Ключ BACKUP_KEY не задан: пароли, 2FA и пин-коды в копию не попадают, после восстановления их придётся сбрасывать. Как задать ключ — в README, раздел «Резервные копии».</p>' : ''}
        ${run ? `<p class="adm-bk-run" role="status"><b>Делаю копию</b>${facts((run.of ? [run.table ? 'таблица ' + run.table : 'дописываю', `${Math.min(run.step + 1, run.of)} из ${run.of}`, rowsText(run.rows)].concat(run.bytes ? [size(run.bytes)] : []) : ['начинаю']).concat(run.fails ? ['повторяю после ошибки'] : []))}</p>` : ''}
        ${d.error ? `<p class="adm-err">Копия ${esc(when(d.error.at))} не получилась: ${esc(d.error.msg)}</p>` : ''}
        <div class="adm-ann-row"><button type="button" class="btn primary" id="admBkNow"${run ? ' disabled' : ''}>Сделать копию сейчас</button></div>
        <p class="adm-err" id="admBkMsg" role="status"></p>
        ${d.runs.length ? `<ul class="adm-list adm-bk">${d.runs.map((r, i) => `<li class="adm-row" style="--k:${Math.min(i, 12)}">
            <div class="adm-who"><b>${esc(when(r.done))}</b><small>${facts([size(r.bytes), rowsText(r.rows), r.by === 'cron' ? 'ночная' : 'вручную ' + r.by].concat(r.secrets === 'blank' ? ['без паролей'] : []))}</small></div>
            <div class="adm-acts"><button type="button" class="btn ghost small" data-bk="${esc(r.id)}">Скачать</button></div>
          </li>`).join('')}</ul>` : '<p class="muted">Копий пока нет: первая появится ночью или по кнопке выше.</p>'}`;
      const msg = $('#admBkMsg');
      $('#admBkNow').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try { await call('POST', '/admin/backup'); backup(); }
        catch (x) { if (lostAdmin(x) || lostSession(x)) fail(x); else { msg.textContent = x.message; btn.disabled = false; } }
      });
      sec().querySelectorAll('[data-bk]').forEach((b) => b.addEventListener('click', async () => {
        const label = b.textContent;
        b.disabled = true; b.textContent = 'Скачиваю…'; msg.textContent = '';
        try {
          // через fetch, а не ссылкой: админке нужен заголовок с токеном
          const r = await fetch('/api/admin/export?id=' + encodeURIComponent(b.dataset.bk), { headers: { authorization: 'Bearer ' + token } })
            .catch(() => { throw Object.assign(new Error('Нет связи с сервером, проверь интернет и попробуй ещё раз'), { status: 0 }); });
          if (!r.ok) { const x = await r.json().catch(() => ({})); throw Object.assign(new Error(x.error || 'Не получилось скачать копию'), { status: r.status }); }
          const url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
          a.href = url; a.download = `casualhub-${b.dataset.bk}.ndjson`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60e3);
        } catch (x) { if (lostAdmin(x) || lostSession(x)) { fail(x); return; } msg.textContent = x.message; }
        b.disabled = false; b.textContent = label;
      }));
      // пока копия идёт, вкладка обновляется сама
      if (run) backupT = setTimeout(() => { if (!stale(my) && tab === 'backup') backup(); }, 3000);
    } catch (x) { if (!stale(my)) fail(x); }
  }

  async function announce() {
    const my = fresh();
    try {
      const { announce: a } = await call('GET', '/admin/announce');
      if (stale(my)) return;
      const live = a && a.text && (!a.until || a.until > Date.now());
      // это место занимают и объявления тематической недели, скидки и сезона (их ставят «Уровни» и магазин): форма их не
      // подставляет — сохранение выпустило бы их заново, обычным объявлением, — а заменить или убрать их можно только с подтверждением
      const SYS = {
        ev: ['Сейчас висит объявление тематической недели: новое заменит его у всех, а сама неделя продолжится.', 'Объявление пропадёт у всех, а сама неделя продолжится.'],
        sale: ['Сейчас висит объявление о скидке: новое заменит его у всех, а сама скидка продолжится.', 'Объявление пропадёт у всех, а сама скидка продолжится.'],
        season: ['Сейчас висит объявление о конце сезона: новое заменит его у всех, а сброс званий останется назначенным.', 'Объявление пропадёт у всех, а сброс званий останется назначенным.'],
      };
      const sys = live ? SYS[(/^(ev|sale|season)-/.exec(String(a.id || '')) || [])[1] || (a.kind === 'event' ? 'ev' : '')] : null;
      const own = live && !sys;
      const shortOf = (x) => x.title || (x.text.length > 90 ? x.text.slice(0, 90) + '…' : x.text);
      sec().innerHTML = `<div class="head"><h2 class="h2">Объявление</h2><span class="label">${live ? 'висит' + (a.until ? ' до ' + when(a.until) : '') : 'нет'}</span></div>
        <p class="muted">Окно при заходе на сайт — у всех, и у гостей. Каждый видит его один раз: закрыл — на этом устройстве и в аккаунте оно больше не появится. Новое объявление покажется снова.</p>
        ${sys ? `<p class="muted"><b>${esc(sys[0])}</b></p>` : ''}
        <form class="adm-ann" id="admAnn">
          <input class="adm-in" name="title" maxlength="80" placeholder="Заголовок, например: «Вечером обновление»" value="${own ? esc(a.title || '') : ''}">
          <textarea class="adm-in" maxlength="600" rows="4" placeholder="Текст объявления. Можно в несколько строк">${own ? esc(a.text) : ''}</textarea>
          <div class="adm-ann-row">
            <select class="adm-in" name="kind" aria-label="Вид"><option value="info">📢 Обычное</option><option value="warn">⚠️ Важное</option><option value="party">🎉 Праздник</option></select>
            <span class="adm-span"><span class="muted">Висит</span><input class="adm-in" type="number" name="n" min="1" max="999" value="1" aria-label="Сколько"><select class="adm-in" name="unit" aria-label="Чего"><option value="0">без срока — пока не уберу</option><option value="min">минут</option><option value="hour">часов</option><option value="day" selected>дней</option><option value="week">недель</option></select></span>
          </div>
          <div class="adm-ann-row"><button type="submit" class="btn primary">Показать всем</button>${live ? '<button type="button" class="btn ghost" id="admAnnOff">Убрать</button>' : ''}</div>
          <p class="adm-err" id="admAnnMsg" role="status"></p>
        </form>`;
      const f = $('#admAnn');
      if (own) f.kind.value = a.kind || 'info';
      const area = f.querySelector('textarea'), msg = $('#admAnnMsg');
      const put = (text) => call('PUT', '/admin/announce', { text, title: f.title.value, kind: f.kind.value, n: +f.n.value, unit: f.unit.value === '0' ? '' : f.unit.value, hours: 0 });
      // показать, заменить и убрать — у всех сразу, поэтому через окно с подтверждением
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const t = area.value.trim();
        if (!t) { msg.textContent = 'Напиши текст объявления'; area.focus(); return; }
        const ok = await dialog(sys
          ? { icon: '📢', danger: true, title: 'Заменить объявление?', who: shortOf(a), text: sys[0], button: 'Заменить', submit: () => put(t) }
          : { icon: '📢', title: own ? 'Обновить объявление?' : 'Показать объявление всем?', who: f.title.value.trim() || shortOf({ text: t }),
            text: own ? 'Объявление выйдет заново: его снова увидят все, и те, кто уже закрыл.' : 'Окно появится у всех при заходе на сайт, и у гостей. Каждый увидит его один раз.',
            button: own ? 'Обновить' : 'Показать всем', submit: () => put(t) });
        if (ok) announce();
      });
      area.addEventListener('input', () => { msg.textContent = ''; });
      const off = $('#admAnnOff');
      if (off) off.addEventListener('click', async () => {
        const ok = await dialog({ icon: '📢', danger: true, title: 'Убрать объявление?', who: shortOf(a),
          text: sys ? sys[1] : 'Объявление пропадёт у всех, кто его ещё не закрыл.', button: 'Убрать', submit: () => put('') });
        if (ok) announce();
      });
    } catch (x) { if (!stale(my)) fail(x); }
  }
  async function log() {
    const my = fresh();
    try {
      const d = await call('GET', '/admin/log');
      if (stale(my)) return;
      sec().innerHTML = `<div class="head"><h2 class="h2">Журнал</h2><span class="label">последние ${d.items.length}</span></div>
        <ul class="adm-list adm-log">${d.items.map((x) => `<li class="adm-row${x.ok ? '' : ' banned'}"><div class="adm-who"><b>${x.ok ? '✔' : '✖'} ${esc(x.action)}</b><small>@${esc(x.handle || '?')} · ${when(x.at)} · ${esc(x.ip)}</small></div></li>`).join('') || '<li class="muted">Пусто.</li>'}</ul>`;
    } catch (x) { if (!stale(my)) fail(x); }
  }

  async function start() {
    if (!token) {
      message('Админ-панель', 'Сначала войди в онлайн-аккаунт в Мнении.', '<a class="btn primary" href="/opinion/#login">Войти</a>');
      return;
    }
    try { me = await call('GET', '/admin/me'); } catch (x) {
      if (x.status === 401) message('Вход закончился', 'Войди в аккаунт ещё раз: сессия на этом устройстве больше не действует.', '<a class="btn primary" href="/opinion/#login">Войти</a>');
      else if (x.status === 404) message('Нет доступа', 'Эта страница только для админов сайта.', '<a class="btn ghost" href="/">На главную</a>');
      else { message('Админ-панель', esc(x.message), '<button type="button" class="btn ghost" id="admRetry">Попробовать ещё раз</button>'); $('#admRetry').addEventListener('click', start); }
      return;
    }
    if (!me.admin) { codeForm(false); return; }
    remember();
    if (!me.pinSet) { pinSetup(); return; }
    if (me.active) panel(); else pinForm();
  }
  start();
})();
