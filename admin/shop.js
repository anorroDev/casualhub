/* Казуал Хаб: вкладка «Магазин» в админке — рофланы человека, подарить или снять, что покупают.
   Отдельный файл, чтобы не трогать admin/app.js: когда админка открыта, вкладка сама встаёт в ряд вкладок и рисует
   свой раздел в #admSec. Остальные вкладки переключает admin/app.js, эта — сама. Адреса — /api/admin/shop…
   (functions/_lib/shop-api.js), правила рофланов — functions/_lib/shop.js. */
(() => {
  const U = window.CasualUtil;
  const esc = U.esc, read = U.read, plural = U.plural;
  const app = document.getElementById('app');
  if (!app) return;
  const who = read('ocenshik.user.v1');
  const token = who && (read('casualhub.tokens.v1') || {})[who.id];
  const call = (method, path, body) => fetch('/api' + path, {
    method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось, попробуй ещё раз'), { status: r.status });
    return d;
  }, () => { throw Object.assign(new Error('Нет связи с сервером, проверь интернет и попробуй ещё раз'), { status: 0 }); });
  const nf = (n) => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const coins = (n) => `${nf(n)} ${plural(Math.abs(Math.round(+n || 0)), 'рофлан', 'рофлана', 'рофланов')}`;
  const when = (t) => (t ? new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  const ICON = '<span class="u-old">🪙</span><svg class="u-new" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M15 10h.01M8.5 14c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2"/></svg>';

  function css() {
    if (document.getElementById('admShopCss')) return;
    const s = document.createElement('style');
    s.id = 'admShopCss';
    s.textContent = `
.ash-sale { display: grid; gap: 10px; }
.ash-sale h3 { margin: 0; }
.ash-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ash-row .adm-in { flex: 0 1 auto; width: auto; min-width: 80px; text-align: left; }
.ash-sale > .adm-in { text-align: left; }
.ash-lab { flex: 0 0 110px; color: var(--ink-3); font-size: 13px; }
.ash-pcts { display: inline-flex; gap: 4px; }
.ash-pcts button { min-height: 0; height: auto; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--ink-2); font: inherit; font-weight: 700; cursor: pointer; }
.ash-pcts button[aria-pressed="true"] { border-color: var(--good, #2EAD60); background: color-mix(in srgb, var(--good, #2EAD60) 18%, transparent); color: var(--ink); }
.ash-check { display: flex; align-items: center; gap: 8px; font-size: 13.5px; }
.ash-sale.on { grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; border-color: color-mix(in srgb, var(--good, #2EAD60) 55%, var(--line)); }
.ash-sale.on > div { display: grid; gap: 2px; }
.ash-sale.on small { color: var(--ink-2); }
.ash-pct { padding: 6px 10px; border-radius: 999px; background: var(--good, #2EAD60); color: #06130b; font-weight: 900; }

.ash-find { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.ash-find .adm-in { flex: 1 1 200px; min-width: 0; }
.ash-box { border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; margin: 12px 0; display: grid; gap: 10px; }
.ash-box h3 { margin: 0; font-size: 15px; }
.ash-nums { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 14px; }
.ash-nums b { font-variant-numeric: tabular-nums; }
.ash-grant { display: grid; grid-template-columns: minmax(90px, 140px) minmax(0, 1fr); gap: 8px; }
.ash-grant .ash-act { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
.ash-log { display: grid; }
.ash-log > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 8px 0; border-top: 1px solid var(--line); font-size: 13.5px; }
.ash-log > div:first-child { border-top: 0; }
.ash-log small { grid-column: 1 / -1; color: var(--ink-3); font-size: 12px; }
.ash-log .plus { color: var(--good, #2EAD60); font-weight: 700; font-variant-numeric: tabular-nums; }
.ash-log .minus { color: var(--ink-2); font-weight: 700; font-variant-numeric: tabular-nums; }
.ash-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ash-chips span { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--line); font-size: 12.5px; }
.ash-err { color: var(--bad, #E5484D); font-size: 13px; margin: 0; }
@media (max-width: 480px) { .ash-grant { grid-template-columns: 1fr; } }
.ash-bar { height: 8px; border-radius: 4px; background: var(--panel-2, #20232b); overflow: hidden; margin: 6px 0 12px; } .ash-bar i { display: block; height: 100%; background: var(--accent, #3550E8); }
.ash-vy { display: grid; gap: 8px; } .ash-vy .ash-act { display: flex; flex-wrap: wrap; gap: 8px; }`;
    document.head.appendChild(s);
  }

  // ---------- вкладка ----------
  function inject() {
    const tabs = app.querySelector('.adm-tabs');
    if (!tabs || tabs.querySelector('[data-shop-tab]')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', 'false');
    b.dataset.shopTab = '';
    b.innerHTML = `<span aria-hidden="true">${ICON}</span>Магазин`;
    // перед «Журналом» действий, если он есть, иначе в конец
    const last = [...tabs.querySelectorAll('[data-tab]')].find((x) => x.dataset.tab === 'log');
    tabs.insertBefore(b, last || null);
    b.addEventListener('click', () => {
      tabs.querySelectorAll('[role="tab"]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      show();
    });
    // выбрали другую вкладку (её рисует admin/app.js) — эта больше не выбрана
    tabs.addEventListener('click', (e) => { if (e.target.closest('[data-tab]')) b.setAttribute('aria-selected', 'false'); });
  }
  new MutationObserver(inject).observe(app, { childList: true, subtree: true });
  inject();

  // ---------- раздел ----------
  let view = 0; // ответ пришёл, когда уже открыта другая вкладка или другой человек — не рисуем
  const sec = () => document.getElementById('admSec');
  const mineTab = () => !!app.querySelector('[data-shop-tab][aria-selected="true"]');
  function lost(x) {
    const s = sec();
    if (!s) return;
    if (x && x.status === 404 && x.message === 'Нет такого адреса.') { s.innerHTML = '<p class="adm-err">Вход в админку закончился. Обнови страницу и введи пин-код.</p>'; return; }
    s.innerHTML = `<p class="adm-err">${esc(x.message)}</p>`;
  }
  const logHTML = (items, withWho) => (items.length
    ? `<div class="ash-log">${items.map((x) => `<div><span>${withWho && x.handle ? `@${esc(x.handle)} · ` : ''}${x.reason === 'buy' ? `Купил «${esc(x.title)}»` : x.reason === 'advent' ? 'Новогодний календарь' : x.reason === 'top' ? 'Награда из «Почты»' : x.reason === 'tree' ? (x.delta > 0 ? 'Подарок с ёлки' : 'Подарок под ёлку') : x.delta > 0 ? 'Подарок от администрации' : 'Снято администрацией'}</span><span class="${x.delta > 0 ? 'plus' : 'minus'}">${x.delta > 0 ? '+' : '−'}${nf(Math.abs(x.delta))}</span><small>${esc(when(x.at))}${x.by ? ` · @${esc(x.by)}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</small></div>`).join('')}</div>`
    : '<p class="muted">Пока ничего.</p>');
  async function show(q) {
    const s = sec();
    if (!s) return;
    css();
    const my = ++view;
    s.innerHTML = `<div class="head"><h2 class="h2">Магазин</h2></div>
      <p class="muted">Рофланы копятся сами: 1 за каждые 10 опыта, ещё — за достижения и звания в конце сезона. Здесь можно подарить или снять их человеку и посмотреть, что покупают.</p>
      <form class="ash-find" id="ashFind"><input class="adm-in" id="ashWho" placeholder="@юзернейм" autocomplete="off" spellcheck="false" value="${esc(q || '')}"><button type="submit" class="btn primary small">Открыть</button></form>
      <div id="ashBody"><p class="muted">Загружаю…</p></div>`;
    s.querySelector('#ashFind').addEventListener('submit', (e) => { e.preventDefault(); show(s.querySelector('#ashWho').value.trim()); });
    try {
      const d = await call('GET', '/admin/shop' + (q ? '?user=' + encodeURIComponent(q.replace(/^@+/, '')) : ''));
      if (my !== view || !mineTab()) return;
      const body = s.querySelector('#ashBody');
      if (!d.on) { body.innerHTML = '<p class="muted">Магазин выключен вместе с уровнями (LEVELS = "0").</p>'; return; }
      if (d.user) { body.innerHTML = userHTML(d); wireGrant(body, d); return; }
      const t = d.totals || {};
      body.innerHTML = saleBoxHTML(d) + treasuryHTML(d.treasury) + `<div class="ash-box"><h3>Всего</h3><div class="ash-nums"><span>Покупок: <b>${nf(t.buys)}</b></span><span>Потрачено: <b>${coins(t.spent)}</b></span><span>Покупателей: <b>${nf(t.people)}</b></span></div>
        ${(t.top || []).length ? `<div class="ash-chips">${t.top.map((x) => `<span>${esc(x.title)} · ${nf(x.n)}</span>`).join('')}</div>` : ''}</div>
        <div class="ash-box"><h3>Последние операции</h3>${logHTML(d.log || [], true)}</div>`;
      wireSale(body, q);
    } catch (x) {
      if (my === view && mineTab()) lost(x);
    }
  }
  // ---------- скидка: процент, раздел, срок; идёт — что и до когда, «Закончить» ----------
  const UNITS = [['min', 'минут'], ['hour', 'часов'], ['day', 'дней'], ['week', 'недель']];
  // казна: всё потраченное на сайте минус выигранное; людям о ней не говорим
  function treasuryHTML(x) {
    if (!x) return '';
    const date = new Date(x.at + 36e5).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    return `<div class="ash-box"><h3>Казна</h3><div class="ash-nums"><span>Накоплено: <b>${coins(x.sum)}</b></span><span>Активных: <b>${nf(x.active)}</b></span><span>Каждому сейчас: <b>${coins(x.share)}</b></span></div>
      <p class="muted">Всё, что потратили в казино, на Бирже, в Маркете и магазине, минус выигранное. Разделится поровну между теми, кто заходил за последние 30 дней, в полночь на ${date}. Видят только админы.</p></div>`;
  }
  function saleBoxHTML(d) {
    const s = d.sale, secs = d.saleSecs || {};
    if (s && s.until > Date.now()) {
      const till = new Date(s.until).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      return `<div class="ash-box ash-sale on"><span class="ash-pct">−${s.pct}%</span><div><b>${esc(s.title || 'Скидка')}</b><small>${s.sec ? 'раздел «' + esc(secs[s.sec] || s.sec) + '»' : 'весь магазин'} · до ${esc(till)}</small></div><button type="button" class="btn ghost small" id="ashSaleOff">Закончить</button></div>`;
    }
    return `<form class="ash-box ash-sale" id="ashSale"><h3>Скидка</h3>
      <div class="ash-row"><span class="ash-lab">Сколько</span><span class="ash-pcts">${[10, 20, 30, 50].map((p) => `<button type="button" data-pct="${p}" aria-pressed="${p === 20}">−${p}%</button>`).join('')}</span><input class="adm-in" id="ashPct" type="number" min="5" max="90" value="20" aria-label="Процент скидки"><span class="muted">%</span></div>
      <div class="ash-row"><span class="ash-lab">На что</span><select class="adm-in" id="ashSec"><option value="">весь магазин</option>${Object.entries(secs).map(([k, n]) => `<option value="${esc(k)}">раздел «${esc(n)}»</option>`).join('')}</select></div>
      <div class="ash-row"><span class="ash-lab">Сколько идёт</span><input class="adm-in" id="ashSN" type="number" min="1" max="999" value="3" aria-label="Сколько"><select class="adm-in" id="ashSU" aria-label="Чего">${UNITS.map(([k, n]) => `<option value="${k}"${k === 'day' ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <input class="adm-in" id="ashST" maxlength="80" placeholder="Название, например: Чёрная пятница (можно пусто)">
      <label class="ash-check"><input type="checkbox" id="ashSA" checked> окно-объявление о скидке при заходе у всех</label>
      <div class="ash-act"><button type="submit" class="btn primary small">Запустить скидку</button></div>
      <p class="ash-err" id="ashSaleErr" role="alert" hidden></p></form>`;
  }
  function wireSale(body, q) {
    const off = body.querySelector('#ashSaleOff');
    if (off) off.addEventListener('click', async () => { off.disabled = true; try { await call('DELETE', '/admin/shop/sale'); show(q); } catch (x) { off.disabled = false; lost(x); } });
    const f = body.querySelector('#ashSale');
    if (!f) return;
    const pct = f.querySelector('#ashPct');
    const mark = () => f.querySelectorAll('[data-pct]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.pct === +pct.value)));
    f.querySelectorAll('[data-pct]').forEach((b) => b.addEventListener('click', () => { pct.value = b.dataset.pct; mark(); }));
    pct.addEventListener('input', mark);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = f.querySelector('#ashSaleErr'), p = Math.round(+pct.value || 0);
      err.hidden = true;
      if (!(p >= 5 && p <= 90)) { err.textContent = 'Скидка — от 5 до 90 процентов'; err.hidden = false; return; }
      const btn = f.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        await call('PUT', '/admin/shop/sale', { pct: p, sec: f.querySelector('#ashSec').value, n: +f.querySelector('#ashSN').value, unit: f.querySelector('#ashSU').value, title: f.querySelector('#ashST').value, announce: f.querySelector('#ashSA').checked });
        show(q);
      } catch (x) {
        btn.disabled = false;
        if (x.status === 404 && x.message === 'Нет такого адреса.') { lost(x); return; }
        err.textContent = x.message; err.hidden = false;
      }
    });
  }
  function userHTML(d) {
    const e = d.earned || {};
    const have = d.stuff || [];
    return `<div class="ash-box"><h3>${esc(d.user.username || '')} · @${esc(d.user.handle || '')}</h3>
      <div class="ash-nums"><span>Сейчас: <b>${coins(d.balance)}</b>${d.debt ? ` (долг ${nf(d.debt)})` : ''}</span><span>За опыт: <b>${nf(e.xp)}</b></span><span>За достижения: <b>${nf(e.ach)}</b></span><span>За сезоны: <b>${nf(e.season)}</b></span><span>Подарки: <b>${nf(d.gifts)}</b></span><span>Потрачено: <b>${nf(d.spent)}</b></span></div>
      ${have.length ? `<div class="ash-chips">${have.map((x) => `<span>${esc(x.title)} · ${nf(x.price)} <button type="button" class="btn ghost small" data-take="${esc(x.key)}">Забрать</button></span>`).join('')}</div>
        <div class="ash-act"><button type="button" class="btn ghost small" data-take-all>Забрать всё</button></div>
        <p class="muted">Забранное не возвращает рофланы. Лишние рофланы снимаются ниже.</p>` : '<p class="muted">Ничего не купил.</p>'}</div>
      <form class="ash-box ash-grant" id="ashGrant"><h3 style="grid-column: 1 / -1">Подарить или снять</h3>
        <input class="adm-in" id="ashN" type="number" inputmode="numeric" min="1" max="100000" step="1" placeholder="Сколько" required>
        <input class="adm-in" id="ashNote" maxlength="120" placeholder="За что (видно в журнале)">
        <div class="ash-act"><button type="submit" class="btn primary small" data-sign="1">Подарить</button><button type="submit" class="btn ghost small" data-sign="-1">Снять</button></div>
        <p class="ash-err" id="ashErr" role="alert" hidden></p></form>
      <div class="ash-box"><h3>Журнал</h3>${logHTML(d.log || [], false)}</div>`;
  }
  function wireGrant(body, d) {
    const f = body.querySelector('#ashGrant');
    let sign = 1;
    // забрать купленное и выигранное: одну вещь или всё сразу
    const take = async (keys, what) => {
      if (!confirm(`Забрать ${what} у @${d.user.handle}? Рофланы за это не вернутся.`)) return;
      body.querySelectorAll('[data-take], [data-take-all]').forEach((b) => { b.disabled = true; });
      try {
        const r = await call('POST', '/admin/shop/take', { to: d.user.id, keys });
        if (!mineTab()) return;
        body.innerHTML = userHTML(r);
        wireGrant(body, r);
      } catch (x) {
        if (x.status === 404 && x.message === 'Нет такого адреса.') { lost(x); return; }
        alert(x.message);
        body.querySelectorAll('[data-take], [data-take-all]').forEach((b) => { b.disabled = false; });
      }
    };
    const stuff = d.stuff || [];
    body.querySelectorAll('[data-take]').forEach((b) => b.addEventListener('click', () => take([b.dataset.take], '«' + (stuff.find((x) => x.key === b.dataset.take)?.title || '') + '»')));
    body.querySelector('[data-take-all]')?.addEventListener('click', () => take(stuff.map((x) => x.key), 'всё (' + stuff.length + ')'));
    f.querySelectorAll('[data-sign]').forEach((b) => b.addEventListener('click', () => { sign = +b.dataset.sign; }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = Math.trunc(+f.querySelector('#ashN').value || 0), err = f.querySelector('#ashErr');
      err.hidden = true;
      if (n <= 0) { err.textContent = 'Нужно число больше нуля'; err.hidden = false; return; }
      if (sign < 0 && !confirm(`Снять ${coins(n)} у @${d.user.handle}?`)) return;
      f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const r = await call('POST', '/admin/shop/grant', { to: d.user.id, delta: sign * n, note: f.querySelector('#ashNote').value });
        if (!mineTab()) return;
        body.innerHTML = userHTML(r);
        wireGrant(body, r);
      } catch (x) {
        if (x.status === 404 && x.message === 'Нет такого адреса.') { lost(x); return; }
        err.textContent = x.message; err.hidden = false;
        f.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      }
    });
  }

  // ---------- Васян человека (кнопка-котик в «Пользователях») ----------
  // окно: где Васян и какие у него отношения (число присылает браузер хозяина, поэтому у тех, кто давно не заходил, его нет),
  // и передача другому. Сервер — functions/_lib/shop-api.js (GET и POST /admin/vasyan)
  function vyStatus(v) {
    if (v.has) return 'Васян у него дома';
    if (v.mail) return 'Васян ждёт в «Почте» — человек его не забрал';
    if (v.given) return 'Васян отдан другому — вернуть нельзя';
    if (v.gone) return 'Васян ушёл сам (отношения упали до нуля)';
    return 'Васяна у него нет';
  }
  function vasyanDialog(u) {
    const m = document.createElement('div');
    m.className = 'adm-modal';
    m.innerHTML = `<div class="adm-dlg" role="dialog" aria-modal="true" aria-labelledby="ashVyT">
      <button type="button" class="adm-dlg-x" data-x aria-label="Закрыть">✕</button>
      <span class="adm-dlg-ic" aria-hidden="true">🐈</span>
      <h2 id="ashVyT">Васян</h2><p class="adm-dlg-who">${esc(u.name || '')} · @${esc(String(u.handle || '').replace(/^@/, ''))}</p>
      <div id="ashVyBody"><p class="adm-dlg-text">Загружаю…</p></div></div>`;
    document.body.appendChild(m);
    document.body.classList.add('adm-lock-scroll');
    const close = () => { document.removeEventListener('keydown', onKey, true); m.remove(); document.body.classList.remove('adm-lock-scroll'); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) close(); });
    const body = m.querySelector('#ashVyBody');
    const draw = (v) => {
      const bond = v.bond == null
        ? '<p class="adm-dlg-text">Отношения: нет данных — человек давно не заходил, а число присылает его браузер.</p>'
        : `<p class="adm-dlg-text">Отношения: <b>${nf(v.bond)}/100</b>, «${esc(v.bondName)}» <small>· на ${new Date(v.bondAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></p>
          <div class="ash-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, v.bond))}%"></i></div>`;
      const can = v.has || v.mail || v.given;
      body.innerHTML = `<p class="adm-dlg-text"><b>${esc(vyStatus(v))}</b></p>${bond}
        <form class="ash-vy" id="ashVy"><input class="adm-in" id="ashVyTo" maxlength="40" placeholder="Кому передать: @юзернейм" autocomplete="off" autocapitalize="none" spellcheck="false"${can ? '' : ' disabled'}>
          <div class="ash-act"><button type="submit" class="btn primary small" data-vy="give"${can ? '' : ' disabled'}>Передать</button><button type="submit" class="btn ghost small" data-vy="take"${v.has || v.mail ? '' : ' disabled'}>Просто забрать</button>${v.mail ? '<button type="submit" class="btn small" data-vy="claim">Выдать ему</button>' : ''}</div>
          <p class="adm-dlg-hint">Забирая, ты отправишь ему письмо, что Васян ушёл из-за плохого присмотра; тому, кому передаёшь, — что прошлый хозяин плохо с ним обращался.</p>
          <p class="ash-err" id="ashVyErr" role="alert" hidden></p></form>`;
      const f = body.querySelector('#ashVy');
      let act = 'give';
      f.querySelectorAll('[data-vy]').forEach((b) => b.addEventListener('click', () => { act = b.dataset.vy; }));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const to = f.querySelector('#ashVyTo').value.trim(), err = f.querySelector('#ashVyErr');
        err.hidden = true;
        if (act === 'give' && !to) { err.textContent = 'Напиши, кому передать'; err.hidden = false; return; }
        if (act !== 'claim' && !confirm(act === 'give' ? `Забрать Васяна у @${u.handle} и передать @${to.replace(/^@+/, '')}?` : `Забрать Васяна у @${u.handle} насовсем?`)) return;
        f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        try {
          const r = await call('POST', '/admin/vasyan', { from: u.id, to: act === 'give' ? to : '', claim: act === 'claim' });
          if (m.isConnected) draw(r.vasyan);
        } catch (x) {
          err.textContent = x.message; err.hidden = false;
          f.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      });
    };
    call('GET', '/admin/vasyan?user=' + encodeURIComponent(u.id)).then((r) => { if (m.isConnected) draw(r.vasyan); })
      .catch((x) => { if (m.isConnected) body.innerHTML = `<p class="adm-err">${esc(x.message)}</p>`; });
  }
  window.CasualAdminVasyan = { open: vasyanDialog };
})();
