/* Казуал Хаб: почта и вход — окно «код из письма», закрывающий экран «привяжи почту» и совет включить двухфакторную
   защиту. Подключается с каждой страницы из /friends-panel.js. Сервер (functions/_lib/gate.js) проверяет всё сам. */
(() => {
  if (window.CasualGate) return;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); const t = read('casualhub.tokens.v1') || {}; return (u && t[u.id]) || null; };
  async function api(path, body) {
    const headers = {};
    if (token()) headers.authorization = 'Bearer ' + token();
    if (body) headers['content-type'] = 'application/json';
    let r;
    try { r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers, body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw new Error('Нет связи с сервером.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Не получилось, попробуй ещё раз.');
    return d;
  }

  function sheet(html) {
    if (!document.getElementById('gtStyle')) {
      const css = document.createElement('style');
      css.id = 'gtStyle';
      css.textContent = `
.gt-sheet { position: fixed; inset: 0; z-index: 100000; display: grid; place-items: center; padding: 16px; overflow: auto; background: rgba(8, 10, 14, .82); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
.gt-card { width: min(400px, 100%); display: grid; gap: 12px; padding: 20px; border: 1px solid var(--line, #2b2e38); border-radius: 20px; background: var(--panel, #1b1d24); color: var(--ink, #f2f3f7); }
.gt-card h3 { margin: 0; font-size: 19px; }
.gt-card p { margin: 0; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
.gt-card label { display: grid; gap: 5px; font-size: 13px; font-weight: 600; }
.gt-card input { width: 100%; box-sizing: border-box; padding: 11px 12px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: transparent; color: inherit; font: inherit; font-size: 16px; }
.gt-card button, .gt-note button { padding: 11px 14px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: transparent; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
.gt-card button[type="submit"] { background: #3550e8; border-color: #3550e8; color: #fff; }
.gt-err { font-size: 13px; font-weight: 600; color: #f2555a; }
.gt-note { position: fixed; left: 12px; right: 12px; bottom: 12px; z-index: 90; margin: 0 auto; max-width: 520px; display: flex; gap: 10px; align-items: center; padding: 12px 14px; border: 1px solid var(--line, #2b2e38); border-radius: 16px; background: var(--panel, #1b1d24); color: var(--ink, #f2f3f7); font-size: 14px; line-height: 1.4; }
.gt-note span { flex: 1; }
body.pop-open .gt-note { display: none; }`;
      document.head.appendChild(css);
    }
    const el = document.createElement('div');
    el.className = 'gt-sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<form class="gt-card" novalidate>${html}</form>`;
    // клавиши из окна не уходят горячим клавишам страницы
    el.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(el);
    return el;
  }
  // отправка формы: пока идёт — повторно не жмётся, отказ сервера — строкой в окне
  function submit(el, run) {
    const form = el.querySelector('form'), err = el.querySelector('.gt-err');
    let busy = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      err.textContent = '';
      try { await run(); } catch (er) { err.textContent = er.message; }
      busy = false;
    });
  }
  const CODE_FIELD = '<label>Код из письма<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456"></label>';
  const MAIL_HINT = '<p>Письмо может идти пару минут. Загляни и в «Спам».</p>';

  function resendButton(el, again) {
    const b = el.querySelector('[data-again]'), err = el.querySelector('.gt-err');
    b.addEventListener('click', async () => {
      b.disabled = true;
      err.textContent = '';
      try { await again(); err.textContent = 'Отправили новый код.'; el.querySelector('[name="code"]').value = ''; } catch (e) { err.textContent = e.message; }
      setTimeout(() => { b.disabled = false; }, 30000); // письма не чаще раза в полминуты
    });
  }
  // окно ввода кода: send(код) — запрос к серверу. Вернёт его ответ или null, если окно закрыли
  function code(email, send, again) {
    return new Promise((done) => {
      const el = sheet(`<h3>Введи код из письма</h3>${email ? '<p>Мы отправили его на <b data-mail></b></p>' : '<p>Мы отправили его на почту аккаунта.</p>'}${MAIL_HINT}${CODE_FIELD}
        <div class="gt-err" role="alert"></div><button type="submit">Подтвердить</button>${again ? '<button type="button" data-again>Отправить код ещё раз</button>' : ''}<button type="button" data-no>Отмена</button>`);
      if (again) resendButton(el, again);
      if (email) el.querySelector('[data-mail]').textContent = email;
      el.querySelector('[data-no]').addEventListener('click', () => { el.remove(); done(null); });
      submit(el, async () => {
        const r = await send(el.querySelector('[name="code"]').value.trim());
        el.remove();
        done(r);
      });
      el.querySelector('input').focus();
    });
  }

  let blocked = null;
  function linkScreen(user) {
    if (blocked) return;
    blocked = sheet(`<h3>Привяжи почту</h3>
      <p>Без подтверждённой почты в профиле ничего не сохраняется. Всё, что уже есть, на месте.</p>
      <label>Почта<input name="email" type="email" autocomplete="email" placeholder="name@domain.com"></label>
      <label>Текущий пароль<input name="password" type="password" autocomplete="current-password"></label>
      ${user.twoFactor ? '<label>Код из приложения или запасной<input name="tfa" autocomplete="one-time-code" maxlength="12"></label>' : ''}
      <div data-step2 hidden>${CODE_FIELD}${MAIL_HINT}<button type="button" data-again>Отправить код ещё раз</button></div>
      <div class="gt-err" role="alert"></div><button type="submit">Получить код</button><button type="button" data-out>Выйти из аккаунта</button>`);
    const q = (s) => blocked.querySelector(s);
    q('[name="email"]').value = user.email || '';
    let ticket = '';
    const link = () => ({ email: q('[name="email"]').value.trim(), password: q('[name="password"]').value, tfa: q('[name="tfa"]')?.value.trim() || undefined });
    // поменял почту — код нужен новый
    q('[name="email"]').addEventListener('input', () => { ticket = ''; q('[data-step2]').hidden = true; q('[type="submit"]').textContent = 'Получить код'; });
    submit(blocked, async () => {
      if (ticket) {
        await api('/email/link/confirm', { ticket, code: q('[name="code"]').value.trim() });
        location.reload();
        return;
      }
      const r = await api('/email/link', link());
      if (r.already) { location.reload(); return; }
      ticket = r.ticket;
      q('[data-step2]').hidden = false;
      q('[type="submit"]').textContent = 'Подтвердить';
      q('[name="code"]').focus();
    });
    resendButton(blocked, async () => {
      ticket = (await api('/email/link', link())).ticket;
    });
    q('[data-out]').addEventListener('click', async () => {
      try { await api('/logout', {}); } catch (e) {}
      const u = read('ocenshik.user.v1'), t = read('casualhub.tokens.v1') || {};
      if (u) { delete t[u.id]; try { localStorage.setItem('casualhub.tokens.v1', JSON.stringify(t)); } catch (e) {} }
      try { localStorage.removeItem('ocenshik.user.v1'); } catch (e) {}
      location.reload();
    });
  }

  // совет про двухфакторную защиту: закрыл один раз — больше не показываем
  const NOTE_KEY = 'casualhub.tfa.note';
  function advise(user) {
    if (user.twoFactor || document.querySelector('.gt-note')) return;
    try { if (localStorage.getItem(NOTE_KEY)) return; } catch (e) { return; }
    sheet('').remove(); // только стили
    const el = document.createElement('div');
    el.className = 'gt-note';
    el.innerHTML = '<span>Защити аккаунт получше: включи двухфакторную защиту в Настройках → Безопасность.</span><button type="button">Понятно</button>';
    el.querySelector('button').addEventListener('click', () => { try { localStorage.setItem(NOTE_KEY, '1'); } catch (e) {} el.remove(); });
    document.body.appendChild(el);
  }

  async function check() {
    // ссылки из писем обрабатывает /opinion/recover.js: экран их не закрывает
    if (!token() || /^#(reset|verify|notme)=/.test(location.hash)) return;
    let user;
    try { user = (await api('/me')).user; } catch (e) { return; }
    if (user.needEmail) linkScreen(user); else advise(user);
  }

  window.CasualGate = { code, check };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
})();
