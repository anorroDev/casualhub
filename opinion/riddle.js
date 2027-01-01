// Казуал Хаб: «Загадка дня» в Мнении — кнопка в шапке и окно игры (сервер — functions/_lib/riddle.js).
// Подсказки приходят с сервера по одной; ответ страница узнаёт, только когда отгадал или кончились попытки.
(() => {
  const U = window.CasualUtil || {};
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const T = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t);
  const api = async (path, body) => {
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Не получилось, попробуй ещё раз');
    if (r.headers.get('x-levels')) document.dispatchEvent(new CustomEvent('casualhub:levels'));
    return d;
  };

  const css = document.createElement('style');
  css.textContent = `
.rd-open { display: inline-flex; align-items: center; gap: 8px; margin-top: 14px; height: 38px; padding: 0 14px; border: 1px solid var(--line, #2b2e38); border-radius: 999px; background: var(--panel, #17181c); color: var(--ink, #f2f2f2); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: border-color .16s, transform .16s cubic-bezier(.2, .8, .2, 1); }
.rd-open:hover { border-color: color-mix(in srgb, var(--accent, #5B74FF) 55%, var(--line, #2b2e38)); }
.rd-open:active { transform: scale(.97); }
.rd-open i { width: 8px; height: 8px; border-radius: 50%; background: var(--accent, #5B74FF); }
.rd-open.done i { background: #2EAD60; }
.rd-ov { position: fixed; inset: 0; z-index: 126; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) 16px 16px; background: rgb(0 0 0 / .55); animation: rd-fade .16s ease-out; }
@keyframes rd-fade { from { opacity: 0; } }
.rd-card { width: min(560px, 100%); max-height: min(760px, 100%); overflow-y: auto; padding: 22px; border: 1px solid var(--line, #2b2e38); border-radius: 22px; background: var(--panel, #17181c); color: var(--ink, #f2f2f2); animation: rd-in .22s cubic-bezier(.2, .8, .2, 1); }
@keyframes rd-in { from { opacity: 0; transform: translateY(8px) scale(.985); } }
.rd-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
.rd-head h2 { margin: 0; font-size: 22px; }
.rd-x { width: 36px; height: 36px; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--ink, #fff) 8%, transparent); color: inherit; font-size: 18px; cursor: pointer; }
.rd-sub { margin: 0 0 14px; font-size: 13px; color: var(--ink-2, #b8bcc8); }
.rd-hints { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 6px; }
.rd-hints li { padding: 9px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink, #fff) 5%, transparent); font-size: 14px; line-height: 1.4; animation: rd-in .22s cubic-bezier(.2, .8, .2, 1); }
.rd-hints li.lock { color: var(--ink-3, #8a8f9c); font-size: 13px; animation: none; }
.rd-hints b { margin-right: 6px; color: var(--accent, #5B74FF); font-variant-numeric: tabular-nums; }
.rd-form { display: flex; gap: 8px; }
.rd-form input { flex: 1; min-width: 0; height: 42px; padding: 0 12px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: var(--bg, #0f1014); color: inherit; font: inherit; font-size: 15px; }
.rd-form button { height: 42px; padding: 0 16px; border: 0; border-radius: 12px; background: var(--accent, #5B74FF); color: var(--on-accent, #fff); font: inherit; font-weight: 700; cursor: pointer; }
.rd-form button:disabled { opacity: .5; cursor: default; }
.rd-tries { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 0; padding: 0; list-style: none; }
.rd-tries li { padding: 4px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: color-mix(in srgb, #E5534B 16%, transparent); color: #E5534B; }
.rd-tries li.ok { background: color-mix(in srgb, #2EAD60 18%, transparent); color: #2EAD60; }
.rd-msg { margin: 12px 0 0; font-size: 14px; font-weight: 600; }
.rd-msg.ok { color: #2EAD60; }
.rd-msg.err { color: #E5534B; }
.rd-res { margin-top: 14px; padding: 14px; border-radius: 14px; background: color-mix(in srgb, var(--accent, #5B74FF) 9%, transparent); }
.rd-res p { margin: 0 0 8px; }
.rd-share { height: 36px; padding: 0 14px; border: 1px solid var(--line, #2b2e38); border-radius: 10px; background: var(--panel, #17181c); color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
.rd-fr { margin-top: 14px; }
.rd-fr h3 { margin: 0 0 6px; font-size: 13px; color: var(--ink-2, #b8bcc8); }
.rd-fr ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 13.5px; }
.rd-fr li { display: flex; justify-content: space-between; gap: 8px; }
.rd-fr li b { font-variant-numeric: tabular-nums; }
.rd-card, .rd-card * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.rd-card input { -webkit-user-select: text; user-select: text; }
@media (prefers-reduced-motion: reduce) { .rd-ov, .rd-card, .rd-hints li { animation: none; } .rd-open { transition: none; } }
html.unslop:not([data-ui]) :is(.rd-ov, .rd-card, .rd-hints li) { animation: none; }
`;
  document.head.appendChild(css);

  let S = null, names = null, ov = null, busy = false, msg = '', msgCls = '', lastFocus = null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'rd-open';
  btn.innerHTML = '<i aria-hidden="true"></i><span>Загадка дня</span>';
  btn.addEventListener('click', () => open());

  function mountBtn() {
    const at = document.querySelector('.masthead > div:first-child');
    if (at && !btn.isConnected) at.appendChild(btn);
    const done = S && (S.solved || S.over || S.lost);
    btn.classList.toggle('done', !!done);
    btn.querySelector('span').textContent = S ? `${T('Загадка дня')} №${S.n}${done ? '' : ` · ${T('отгадай')}`}` : T('Загадка дня');
  }
  function shareText() {
    const marks = S.tries.map((t, i) => (S.solved && i === S.tries.length - 1 ? '🟩' : '🟥')).join('');
    return `${T('Загадка дня')} №${S.n} — ${S.solved ? S.tries.length : 'X'}/${S.max}\n${marks}\n${location.origin}/opinion/`;
  }
  // перерисовка (догрузились загадка или названия, поделился) не стирает начатый ответ и не уводит фокус из окна
  function paint() {
    if (!ov) return;
    const card = ov.querySelector('.rd-card');
    const was = card.querySelector('[data-rd-form] input'), typed = was ? was.value : '';
    const inField = !!was && document.activeElement === was, inside = ov.contains(document.activeElement);
    const sel = inField ? [was.selectionStart, was.selectionEnd] : null;
    card.innerHTML = cardHTML();
    const now = card.querySelector('[data-rd-form] input');
    if (now && typed) now.value = typed;
    if (now && inField) { now.focus(); try { now.setSelectionRange(sel[0], sel[1]); } catch (e) {} } else if (inside) keepFocus();
  }
  function cardHTML() {
    if (!token()) {
      return `<div class="rd-head"><h2>${T('Загадка дня')}</h2><button type="button" class="rd-x" data-rd-x aria-label="Закрыть">✕</button></div>
        <p class="rd-sub">Каждый день одна загадка на всех: угадай игру, фильм, сериал или аниме по подсказкам.</p>
        <p class="rd-msg">Войди в аккаунт, чтобы отгадывать и получать опыт.</p>`;
    }
    if (!S) return `<div class="rd-head"><h2>${T('Загадка дня')}</h2><button type="button" class="rd-x" data-rd-x aria-label="Закрыть">✕</button></div><p class="rd-sub">${esc(msg || 'Загружаю…')}</p>`;
    const done = S.solved || S.over || S.lost, left = S.max - S.tries.length, isLive = live();
    const hints = S.hints.map((h, i) => `<li><b>${i + 1}</b>${esc(h)}</li>`).join('')
      + (done ? '' : Array.from({ length: Math.max(0, S.total - S.hints.length) }, (_, i) => `<li class="lock"><b>${S.hints.length + i + 1}</b>${T('Откроется после неверной попытки')}</li>`).join(''));
    const tries = S.tries.length ? `<ul class="rd-tries">${S.tries.map((t, i) => `<li class="${S.solved && i === S.tries.length - 1 ? 'ok' : ''}">${esc(t)}</li>`).join('')}</ul>` : '';
    const res = done ? `<div class="rd-res"><p>${S.solved ? `<b>${T('Отгадал с попытки')} ${S.tries.length}!</b> ${T('Опыт уже начислен.')}` : `<b>${S.lost ? T('Ты ушёл со страницы или снял экран: загадка проиграна, опыта нет.') : T('Попытки кончились.')}</b>`} ${T('Ответ')}: <b>${esc(S.answer || '')}</b></p>
        <p>${T('Серия')}: <b>${S.streak || 0}</b> ${T('дн. подряд')}. ${T('Завтра — новая загадка.')}</p><button type="button" class="rd-share" data-rd-share>${T('Поделиться результатом')}</button></div>` : '';
    const fr = (S.friends || []).length ? `<div class="rd-fr"><h3>${T('Друзья сегодня')}</h3><ul>${S.friends.map((f) => `<li><span>${esc(f.name)}</span><b>${f.solved ? `${f.tries}/${S.max}` : 'X'}</b></li>`).join('')}</ul></div>` : '';
    return `<div class="rd-head"><h2>${T('Загадка дня')} №${S.n}</h2><button type="button" class="rd-x" data-rd-x aria-label="Закрыть">✕</button></div>
      <p class="rd-sub">${T('Угадай игру, фильм, сериал или аниме.')} ${done ? '' : `${T('Попыток осталось')}: <b>${left}</b>.`}</p>
      <ol class="rd-hints">${hints}</ol>
      ${done ? '' : S.wait ? `<p class="rd-msg err">${T('Время вышло…')}</p>` : !isLive ? `<button type="button" class="rd-share" data-rd-start>${T('Начать попытку')} (15 ${T('с')})</button>` : `<p class="rd-msg" data-rd-timer>15 ${T('с')}</p><form class="rd-form" data-rd-form><input name="g" list="rdNames" autocomplete="off" maxlength="80" placeholder="${esc(T('Твой ответ'))}" aria-label="${esc(T('Твой ответ'))}" required><button type="submit"${busy ? ' disabled' : ''}>${T('Ответить')}</button></form><datalist id="rdNames">${(names || []).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`}
      ${tries}${msg ? `<p class="rd-msg ${msgCls}">${esc(msg)}</p>` : ''}${res}${fr}`;
  }
  async function load() {
    if (!token()) { S = null; mountBtn(); return; }
    try { S = await api('/riddle'); msg = ''; } catch (e) { msg = e.message; if (S) S.wait = false; } // без этого после тайм-аута не остаётся ни одной кнопки
    arm(); mountBtn(); paint();
  }
  // Esc — на всём документе: поля ответа нет (отгадано, без входа) или перерисовка увела фокус — окно всё равно закрывается
  const onKey = (e) => { if (e.key === 'Escape' && ov) close(); };
  // фокус остался снаружи (на кнопке под окном или ушёл с перерисованным полем) — на крестик: клавиатура остаётся в окне
  const keepFocus = () => { if (ov && !ov.contains(document.activeElement)) { const x = ov.querySelector('[data-rd-x]'); if (x) x.focus({ preventScroll: true }); } };
  function close() {
    if (!ov) return;
    leave();
    ov.remove(); ov = null;
    document.removeEventListener('keydown', onKey);
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  function open() {
    if (ov) return; // повторный Enter на кнопке под окном — второго окна нет
    lastFocus = document.activeElement;
    ov = document.createElement('div');
    ov.className = 'rd-ov';
    ov.innerHTML = '<div class="rd-card" role="dialog" aria-modal="true" aria-label="Загадка дня"></div>';
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-rd-x]')) close(); else if (e.target.closest('[data-rd-share]')) share(); else if (e.target.closest('[data-rd-start]')) start(); });
    document.addEventListener('keydown', onKey);
    ov.addEventListener('submit', onGuess);
    document.body.appendChild(ov);
    document.documentElement.style.overflow = 'hidden';
    msg = '';
    paint();
    keepFocus();
    if (token() && !names) api('/riddle/names').then((d) => { names = d.names || []; paint(); }, () => {});
    load().then(() => { const i = ov && ov.querySelector('[data-rd-form] input'); if (i) i.focus(); });
  }
  async function onGuess(e) {
    if (!e.target.matches('[data-rd-form]')) return;
    e.preventDefault();
    const g = e.target.g.value.trim();
    if (!g || busy) return;
    busy = true; msg = '';
    try {
      S = await api('/riddle/guess', { g }); arm();
      // ответ принят — поле пустое для следующей попытки; не дошёл — текст остаётся, чтобы отправить снова
      const cur = ov && ov.querySelector('[data-rd-form] input');
      if (cur && cur.value.trim() === g) cur.value = '';
      if (S.ok) { msg = T('Верно!'); msgCls = 'ok'; } else if (!S.over) { msg = T('Мимо. Открылась ещё одна подсказка.'); msgCls = 'err'; } else { msg = ''; }
    } catch (err) { msg = err.message; msgCls = 'err'; }
    busy = false;
    mountBtn(); paint();
    const i = ov && ov.querySelector('[data-rd-form] input');
    if (i) i.focus();
  }
  async function share() {
    try { await navigator.clipboard.writeText(shareText()); msg = T('Результат скопирован.'); msgCls = 'ok'; } catch (e) { msg = shareText(); msgCls = ''; }
    paint();
  }
  // вошёл или вышел в соседней вкладке или в окне входа — кнопка и загадка под другой аккаунт (как в opinion/guess.js).
  // Сигнал приходит и при первой синхронизации: перечитываем, только если вход правда поменялся
  // ---------- 15 секунд на попытку: отсчёт ведёт сервер, здесь только показ ----------
  let tick = null;
  const live = () => !!(S && S.ms > 0 && !S.solved && !S.over && !S.lost);
  function arm() {
    clearInterval(tick); tick = null;
    if (S && S.ms > 0) S.end = Date.now() + S.ms;
    if (!live()) return;
    tick = setInterval(() => {
      if (!S || !live()) { clearInterval(tick); tick = null; return; }
      const left = Math.max(0, Math.ceil((S.end - Date.now()) / 1000));
      const t = ov && ov.querySelector('[data-rd-timer]');
      if (t) t.textContent = left + ' ' + T('с');
      if (left <= 0) { clearInterval(tick); tick = null; S.ms = 0; S.wait = true; paint(); setTimeout(load, 2800); } // сервер засчитает пустую попытку после небольшого запаса на сеть
    }, 250);
  }
  async function start() {
    if (busy) return;
    busy = true; msg = '';
    try { S = await api('/riddle/start', {}); } catch (err) { msg = err.message; msgCls = 'err'; }
    busy = false;
    arm(); mountBtn(); paint();
    const i = ov && ov.querySelector('[data-rd-form] input');
    if (i) i.focus();
  }
  // ушёл со страницы, свернул, переключил окно, снял экран — загадка проиграна (сервер так же: открыл страницу посреди попытки — проиграл)
  function leave() {
    if (!live()) return;
    const t = token();
    if (!t) return;
    try { fetch('/api/riddle/leave', { method: 'POST', keepalive: true, headers: { authorization: 'Bearer ' + t } }); } catch (e) {}
    S.ms = 0; S.lost = true; clearInterval(tick); tick = null;
    if (ov) paint();
  }
  const comeBack = () => { if (S && S.lost && !S.answer) load(); };
  const shot = (e) => { if (!live()) return; const k = String(e.key || ''); if (k === 'PrintScreen' || (k.toLowerCase() === 's' && e.shiftKey && e.metaKey)) { try { navigator.clipboard.writeText(''); } catch (x) {} leave(); } };
  addEventListener('keydown', shot);
  addEventListener('keyup', shot);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else comeBack(); });
  addEventListener('pagehide', leave);
  // потеря фокуса окна ловит снимок экрана программами-«ножницами» — но только на компьютере; на телефоне фокус прыгает сам по себе
  const touch = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  addEventListener('blur', () => { if (!touch()) leave(); });
  addEventListener('focus', comeBack);
  // подсказки нельзя выделить и скопировать (в поле ответа — можно)
  const guard = (e) => { const el = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement); if (ov && el && ov.contains(el) && !el.closest('input')) e.preventDefault(); };
  for (const ev of ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(ev, guard);
  let who = token();
  const reauth = () => {
    if (token() === who) return;
    who = token(); S = null; msg = '';
    mountBtn(); paint(); load();
  };
  document.addEventListener('casualhub:auth', reauth);
  addEventListener('storage', (e) => { if (e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') reauth(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { mountBtn(); load(); }); else { mountBtn(); load(); }
})();
