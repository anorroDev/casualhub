/* Казуал Хаб: «Посоветовать другу» — окно с выбором друзей для своей оценки. Подгружается по нажатию:
   CasualUtil.script('/advise.js', () => !!window.CasualAdvise).then(() => window.CasualAdvise.open(id, название)) */
(() => {
  'use strict';
  const { esc, read } = window.CasualUtil;
  const token = () => { const u = read('ocenshik.user.v1'); const t = read('casualhub.tokens.v1') || {}; return (u && t[u.id]) || null; };
  async function api(path, body) {
    const t = token();
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось. Попробуй ещё раз.'), { status: r.status });
    return d;
  }
  const css = `
  .ad-ov { position: fixed; inset: 0; z-index: 300; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; padding: 16px; background: color-mix(in srgb, #000 55%, transparent); }
  .ad-card { box-sizing: border-box; width: min(380px, 100%); max-height: calc(100 * var(--dvh, 1vh) - 32px); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto auto; gap: 10px; padding: 18px; border: 1px solid var(--line, #333); border-radius: 16px; background: var(--panel, #1b1e27); color: var(--ink, #f2f3f5); }
  .ad-card h2 { margin: 0; font-size: 18px; line-height: 1.25; }
  .ad-what { margin: 0; color: var(--ink-2, #b6bac4); font-size: 14px; overflow-wrap: anywhere; }
  .ad-list { overflow: auto; display: grid; gap: 4px; align-content: start; min-height: 0; }
  .ad-list label { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; cursor: pointer; }
  .ad-list label:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
  .ad-list input { flex: none; width: 18px; height: 18px; margin: 0; }
  .ad-list b { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 14px; }
  .ad-list small { color: var(--ink-3, #8b909c); font-size: 12px; }
  .ad-msg { margin: 0; min-height: 18px; font-size: 13px; color: var(--ink-2, #b6bac4); }
  .ad-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
  .ad-acts button { font: inherit; font-weight: 600; font-size: 14px; padding: 9px 16px; border-radius: 10px; border: 1px solid var(--line, #333); background: transparent; color: inherit; cursor: pointer; }
  .ad-acts .ad-send { background: var(--ink, #f2f3f5); color: var(--panel, #1b1e27); border-color: transparent; }
  .ad-acts button:disabled { opacity: .5; cursor: default; }`;
  let ov = null, back = null;
  function close() {
    if (!ov) return;
    ov.remove();
    ov = null;
    removeEventListener('keydown', onKey, true);
    if (back && back.isConnected) back.focus();
  }
  // Esc закрывает только это окно, а не то, что под ним
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }
  async function open(rid, name) {
    close();
    back = document.activeElement;
    if (!document.getElementById('ad-css')) {
      const st = document.createElement('style');
      st.id = 'ad-css';
      st.textContent = css;
      document.head.appendChild(st);
    }
    ov = document.createElement('div');
    ov.className = 'ad-ov';
    ov.innerHTML = `<div class="ad-card" role="dialog" aria-modal="true" aria-labelledby="ad-t">
      <h2 id="ad-t">Кому посоветовать?</h2>
      <p class="ad-what" translate="no">«${esc(name)}»</p>
      <div class="ad-list"></div>
      <p class="ad-msg" role="status">Загружаю друзей…</p>
      <div class="ad-acts"><button type="button" data-ad="close">Отмена</button><button type="button" class="ad-send" data-ad="send" disabled>Посоветовать</button></div></div>`;
    document.body.appendChild(ov);
    addEventListener('keydown', onKey, true);
    const mine = ov, list = ov.querySelector('.ad-list'), msg = ov.querySelector('.ad-msg'), send = ov.querySelector('.ad-send');
    const picked = () => [...list.querySelectorAll('input:checked:not(:disabled)')].map((x) => x.value);
    ov.querySelector('[data-ad="close"]').focus();
    // клики из окна наружу не идут: под ним может быть карточка, которая закрывается по клику мимо
    ov.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (e.target === mine || e.target.closest('[data-ad="close"]')) return close();
      if (!e.target.closest('[data-ad="send"]')) return;
      send.disabled = true;
      msg.textContent = '';
      try {
        await api('/advice', { rid, to: picked() });
        if (ov !== mine) return;
        msg.textContent = 'Совет отправлен';
        setTimeout(() => { if (ov === mine) close(); }, 900);
      } catch (err) { msg.textContent = err.message; send.disabled = false; }
    });
    ov.addEventListener('change', () => { send.disabled = !picked().length; });
    try {
      const d = await api('/advice?rid=' + encodeURIComponent(rid));
      if (ov !== mine) return;
      msg.textContent = d.friends.length ? '' : 'Друзей пока нет. Добавить можно кнопкой «Друзья» в меню.';
      list.innerHTML = d.friends.map((f) => `<label><input type="checkbox" value="${esc(f.id)}"${f.sent ? ' checked disabled' : ''}><b translate="no">${esc(f.username)}</b>${f.sent ? '<small>уже отправлено</small>' : ''}</label>`).join('');
    } catch (err) { if (ov === mine) msg.textContent = err.message; }
  }
  window.CasualAdvise = Object.freeze({ open, close });
})();
