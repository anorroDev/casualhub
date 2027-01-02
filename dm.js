/* Казуал Хаб: личные сообщения другу. Подгружается по нажатию «Написать»:
   CasualUtil.script('/dm.js', () => !!window.CasualDM).then(() => window.CasualDM.open(id друга, имя)) */
(() => {
  'use strict';
  const { esc, read } = window.CasualUtil;
  const uid = () => { const u = read('ocenshik.user.v1'); return u ? u.id : ''; };
  const token = () => (read('casualhub.tokens.v1') || {})[uid()] || null;
  async function api(path, body) {
    const t = token();
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Не получилось. Попробуй ещё раз.');
    return d;
  }
  const css = `
  .dm-ov { position: fixed; inset: 0; z-index: 3000; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; padding: 12px; background: color-mix(in srgb, #000 55%, transparent); }
  .dm-card { box-sizing: border-box; width: min(440px, 100%); height: min(560px, calc(100 * var(--dvh, 1vh) - 24px)); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto auto; gap: 8px; padding: 14px; border: 1px solid var(--line, #333); border-radius: 16px; background: var(--panel, #1b1e27); color: var(--ink, #f2f3f5); }
  .dm-head { display: flex; align-items: center; gap: 10px; }
  .dm-head h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; line-height: 1.25; overflow-wrap: anywhere; }
  .dm-card button { font: inherit; font-weight: 600; font-size: 14px; border-radius: 10px; border: 1px solid var(--line, #333); background: transparent; color: inherit; cursor: pointer; }
  .dm-x { flex: none; width: 34px; height: 34px; padding: 0; }
  .dm-list { overflow: auto; display: flex; flex-direction: column; gap: 6px; padding: 2px; }
  .dm-list p { margin: 0; }
  .dm-card .dm-more { flex: none; align-self: center; padding: 5px 12px; font-size: 12px; }
  .dm-empty { margin: auto !important; color: var(--ink-3, #8b909c); font-size: 14px; text-align: center; }
  .dm-m { align-self: flex-start; max-width: 85%; padding: 8px 11px; border-radius: 13px; background: color-mix(in srgb, currentColor 9%, transparent); font-size: 14px; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
  .dm-m.mine { align-self: flex-end; background: color-mix(in srgb, #4f8cff 30%, transparent); }
  .dm-m small { display: block; margin-top: 2px; color: var(--ink-3, #8b909c); font-size: 11px; text-align: right; }
  .dm-msg { margin: 0; font-size: 13px; color: var(--ink-2, #b6bac4); }
  .dm-msg:empty { display: none; }
  .dm-form { display: flex; gap: 8px; align-items: flex-end; }
  .dm-form textarea { flex: 1; min-width: 0; box-sizing: border-box; resize: none; height: 40px; min-height: 40px; max-height: 120px; margin: 0; width: auto; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--line, #333); background: transparent; color: inherit; font: inherit; font-size: 15px; line-height: 1.35; }
  .dm-card .dm-send { padding: 9px 14px; background: var(--ink, #f2f3f5); color: var(--panel, #1b1e27); border-color: transparent; }
  .dm-card button:disabled { opacity: .5; cursor: default; }`;
  let cur = null;
  function close() {
    if (!cur) return;
    const { ov, timer, back } = cur;
    cur = null;
    clearTimeout(timer);
    ov.remove();
    if (window.CasualOnline && window.CasualOnline.activity) window.CasualOnline.activity();
    if (back && back.isConnected) back.focus();
  }
  // вышли или вошли под другим аккаунтом — чужая переписка на экране не остаётся
  const authCheck = () => { if (cur && (uid() !== cur.owner || !token())) close(); };
  document.addEventListener('casualhub:auth', authCheck);
  addEventListener('storage', authCheck);
  addEventListener('keydown', (e) => { if (cur && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);

  const time = (at) => {
    const d = new Date(at), today = d.toDateString() === new Date().toDateString();
    return d.toLocaleString('ru-RU', today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };
  function bubble(m) {
    const p = document.createElement('p');
    p.className = 'dm-m' + (m.mine ? ' mine' : '');
    p.innerHTML = `<span translate="no">${window.CasualUtil.chatHTML(m.text)}</span><small translate="no">${esc(time(m.at))}</small>`;
    return p;
  }
  // кнопка над перепиской: подгрузить то, что было раньше
  function older(c) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dm-more';
    b.textContent = 'Показать раньше';
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      b.disabled = true;
      try {
        const d = await api(`/dm/${encodeURIComponent(c.id)}?before=${c.first}`);
        if (cur !== c) return;
        const h = c.list.scrollHeight;
        b.after(...d.items.map(bubble));
        if (d.items.length) c.first = d.items[0].n;
        if (!d.more) b.remove();
        c.list.scrollTop += c.list.scrollHeight - h;
      } catch (err) { c.msg.textContent = err.message; }
      b.disabled = false;
    });
    return b;
  }
  function add(c, items) {
    const fresh = items.filter((m) => m.n > c.last);
    if (!fresh.length) return;
    const atBottom = c.list.scrollHeight - c.list.scrollTop - c.list.clientHeight < 60;
    const empty = c.list.querySelector('.dm-empty');
    if (empty) empty.remove();
    for (const m of fresh) {
      c.last = m.n;
      c.list.appendChild(bubble(m));
    }
    if (atBottom || fresh.some((m) => m.mine)) c.list.scrollTop = c.list.scrollHeight;
  }
  // один запрос за раз: иначе опрос и отправка добавили бы одно и то же дважды
  async function pull(c) {
    if (c.busy) { c.again = true; return; }
    clearTimeout(c.timer);
    c.busy = true;
    try {
      if (!document.hidden || !c.loaded) {
        const d = await api(`/dm/${encodeURIComponent(c.id)}?after=${c.last}`);
        if (cur !== c) return;
        add(c, d.items);
        if (!c.loaded && d.more && d.items.length) { c.first = d.items[0].n; c.list.prepend(older(c)); c.list.scrollTop = c.list.scrollHeight; }
        if (!c.loaded && !d.items.length) c.list.innerHTML = '<p class="dm-empty">Сообщений пока нет. Напиши первым.</p>';
        c.loaded = true;
        if (c.failed) { c.failed = false; c.msg.textContent = ''; }
      }
    } catch (e) {
      if (cur !== c) return;
      c.failed = true;
      c.msg.textContent = e.message;
    } finally { c.busy = false; }
    if (cur !== c) return;
    if (c.again) { c.again = false; return pull(c); }
    c.timer = setTimeout(() => pull(c), 3000);
  }
  function open(id, name) {
    close();
    if (!token()) return;
    if (!document.getElementById('dm-css')) {
      const st = document.createElement('style');
      st.id = 'dm-css';
      st.textContent = css;
      document.head.appendChild(st);
    }
    const ov = document.createElement('div');
    ov.className = 'dm-ov';
    ov.innerHTML = `<div class="dm-card" role="dialog" aria-modal="true" aria-labelledby="dm-t">
      <div class="dm-head"><h2 id="dm-t" translate="no">${esc(name)}</h2><button type="button" class="dm-x" data-dm="close" aria-label="Закрыть">✕</button></div>
      <div class="dm-list" aria-live="polite"></div>
      <p class="dm-msg" role="status"></p>
      <form class="dm-form"><textarea rows="1" maxlength="1000" placeholder="Сообщение" aria-label="Сообщение"></textarea><button type="submit" class="dm-send">Отправить</button></form></div>`;
    document.body.appendChild(ov);
    ov.querySelector('.dm-list').addEventListener('load', (e) => { const l = e.currentTarget; if (l.scrollHeight - l.scrollTop - l.clientHeight < e.target.height + 80) l.scrollTop = l.scrollHeight; }, true);
    const c = { ov, id, owner: uid(), back: document.activeElement, last: 0, list: ov.querySelector('.dm-list'), msg: ov.querySelector('.dm-msg'), timer: 0 };
    cur = c;
    const form = ov.querySelector('form'), input = form.querySelector('textarea'), send = form.querySelector('.dm-send');
    const submit = async () => {
      const text = input.value.trim();
      if (!text || send.disabled) return;
      send.disabled = true;
      c.msg.textContent = '';
      try {
        await api('/dm/' + encodeURIComponent(id), { text });
        if (cur !== c) return;
        input.value = '';
        input.style.height = '';
        pull(c);
      } catch (e) { c.msg.textContent = e.message; }
      send.disabled = false;
      input.focus();
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    input.addEventListener('input', () => { input.style.height = ''; input.style.height = Math.min(120, input.scrollHeight + 2) + 'px'; });
    // клики и клавиши из окна наружу не идут: под ним может быть окно, которое закрывается по клику мимо
    ov.addEventListener('keydown', (e) => e.stopPropagation());
    ov.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === ov || e.target.closest('[data-dm="close"]')) close(); });
    input.focus();
    pull(c);
  }
  window.CasualDM = Object.freeze({ open, close });
})();
