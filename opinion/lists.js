// Казуал Хаб: «Подборки» в Мнении — свои оценки списком с открытой ссылкой /r/<код> (сервер — functions/_lib/collections.js).
// Кнопка #listsBtn над списком оценок. Окно — те же классы, что у «Загадки дня» (opinion/riddle.js: .rd-ov, .rd-card…),
// поэтому виды интерфейса и темы оформляют его без своих правил. /opinion/?fork=<код> — забрать чужую подборку.
(() => {
  const U = window.CasualUtil || {};
  const esc = U.esc;
  const read = U.read;
  // балл пишем так же, как весь сайт: «9,5»
  const fmt = (n) => Number(n).toLocaleString({ uk: 'uk-UA', en: 'en-US' }[window.CasualLang && window.CasualLang.lang] || 'ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const MAX = 50;
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const T = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t);
  const api = async (path, body, method) => {
    const r = await fetch('/api' + path, { method: method || (body ? 'POST' : 'GET'), cache: 'no-store', headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Не получилось, попробуй ещё раз');
    return d;
  };

  const css = document.createElement('style');
  css.textContent = `
.ls-list { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 8px; }
.ls-list li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 14px; background: color-mix(in srgb, var(--ink, #fff) 5%, transparent); }
.ls-t { flex: 1 1 140px; min-width: 0; overflow-wrap: anywhere; }
.ls-t small { display: block; opacity: .7; }
.ls-cards .ls-t { flex-basis: 100%; }
.ls-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; }
.ls-in { flex: 1 1 200px; min-width: 0; height: 40px; padding: 0 12px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: transparent; color: inherit; font: inherit; }
.ls-b { min-height: 36px; padding: 6px 14px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.ls-b.pri { border-color: transparent; background: var(--accent, #5B74FF); color: var(--on-accent, #fff); font-weight: 700; }
.ls-b:disabled { opacity: .5; cursor: default; }
.ls-link { flex: 1 1 100%; }
.ls-pick { max-height: 240px; overflow-y: auto; }
`;
  document.head.appendChild(css);

  let lists = null, ov = null, openId = null, sure = null, busy = false, msg = '', ok = '', query = '', lastFocus = null;
  let fork = new URLSearchParams(location.search).get('fork') || '';
  const linkOf = (code) => location.origin + '/r/' + code;
  const count = (n) => `${n} ${U.plural(n, 'оценка', 'оценки', 'оценок')}`;
  const current = () => (lists || []).find((l) => l.id === openId);
  const btnHTML = (attrs, text, pri) => `<button type="button" class="ls-b${pri ? ' pri' : ''}" ${attrs}${busy ? ' disabled' : ''}>${text}</button>`;
  // свои оценки, которых в подборке ещё нет: «только я» и примеры не предлагаем (сервер их и не примет)
  const pickable = (l) => {
    const have = new Set(l.items.map((x) => x.rid));
    const all = typeof state === 'undefined' ? [] : state.ratings;
    return all.filter((r) => ownRating(r) && r.vis !== 'private' && !have.has(r.id));
  };
  const pickHTML = (l) => {
    const all = pickable(l), q = query.trim().toLowerCase();
    const found = all.filter((r) => !q || String(r.name).toLowerCase().includes(q)).slice(0, 30);
    if (!found.length) return `<p class="rd-sub">${all.length ? 'Ничего не нашлось' : 'Добавлять пока нечего: нужны свои оценки, которые видны не только тебе.'}</p>`;
    return `<ul class="ls-list ls-pick">${found.map((r) => `<li><span class="ls-t" translate="no">${esc(r.name)}</span>${btnHTML(`data-ls-add="${esc(r.id)}"`, 'Добавить')}</li>`).join('')}</ul>`;
  };
  const linkHTML = (l) => (l.code ? `<input class="ls-in ls-link" readonly value="${esc(linkOf(l.code))}" aria-label="${esc(T('Ссылка на подборку'))}">` : '');

  function bodyHTML() {
    if (!token()) return `<p class="rd-sub">${fork ? 'Войди в аккаунт, чтобы забрать подборку себе.' : 'Войди в аккаунт, чтобы собирать подборки и делиться ими по ссылке.'}</p>${btnHTML('data-ls-login', 'Войти', true)}`;
    if (fork) {
      return `<p class="rd-sub">Забрать эту подборку себе? Скопируются название, имена и категории. Оценки, заметки и фото не переносятся.</p>
        <p><a href="/r/${encodeURIComponent(fork)}" target="_blank" rel="noopener">Посмотреть подборку</a></p>
        <div class="ls-row">${btnHTML('data-ls-fork', 'Забрать себе', true)}${btnHTML('data-ls-nofork', 'Отмена')}</div>`;
    }
    if (!lists) return msg ? btnHTML('data-ls-retry', 'Повторить') : '<p class="rd-sub">Загружаю…</p>';
    const note = '<p class="rd-sub">Подборку увидит любой, у кого есть ссылка: название, твой ник, названия, категории, баллы, статусы и обложки. Оценки «только для себя» в неё не попадают.</p>';
    const l = current();
    if (!l) {
      const cards = lists.map((x) => `<li><span class="ls-t"><b translate="no">${esc(x.title)}</b><small>${count(x.items.length)}</small></span>
        ${btnHTML(`data-ls-open="${x.id}"`, 'Изменить')}${btnHTML(`data-ls-copy="${x.id}"`, 'Скопировать ссылку')}${x.code ? btnHTML(`data-ls-close="${x.id}"`, 'Закрыть ссылку') : ''}${btnHTML(`data-ls-del="${x.id}"`, sure === x.id ? 'Точно удалить?' : 'Удалить')}${linkHTML(x)}</li>`).join('');
      return `${note}<form class="ls-row" data-ls-new><input class="ls-in" name="title" maxlength="80" required placeholder="${esc(T('Название, например «Лучшие хорроры 2026»'))}" aria-label="${esc(T('Название подборки'))}">${btnHTML('data-ls-create', 'Создать', true)}</form>
        ${cards ? `<ul class="ls-list ls-cards">${cards}</ul>` : '<p class="rd-sub">Подборок пока нет. Придумай название и добавь в него свои оценки.</p>'}`;
    }
    const items = l.items.map((x, i) => `<li><span class="ls-t"><b translate="no">${esc(x.name)}</b><small translate="no">${esc(x.cat)}${x.total != null ? ` · ${fmt(x.total)}` : ''}</small></span>${btnHTML(`data-ls-rm="${i}"`, 'Убрать')}</li>`).join('');
    return `<div class="ls-row">${btnHTML('data-ls-back', '← Все подборки')}${btnHTML(`data-ls-copy="${l.id}"`, 'Скопировать ссылку', true)}${l.code ? btnHTML(`data-ls-close="${l.id}"`, 'Закрыть ссылку') : ''}${linkHTML(l)}</div>
      ${note}<form class="ls-row" data-ls-rename><input class="ls-in" name="title" maxlength="80" required value="${esc(l.title)}" aria-label="${esc(T('Название подборки'))}">${btnHTML('data-ls-save', 'Переименовать')}</form>
      <h3>В подборке: ${l.items.length} из ${MAX}</h3>
      ${items ? `<ol class="ls-list">${items}</ol>` : '<p class="rd-sub">Пока пусто. Добавь свои оценки ниже.</p>'}
      ${l.items.length >= MAX ? '' : `<h3>Добавить оценки</h3><div class="ls-row"><input class="ls-in" type="search" data-ls-q value="${esc(query)}" placeholder="${esc(T('Поиск по названию'))}" aria-label="${esc(T('Поиск по названию'))}"></div><div data-ls-found>${pickHTML(l)}</div>`}`;
  }
  function paint() {
    if (!ov) return;
    const card = ov.querySelector('.rd-card'), top = card.scrollTop;
    // набранное название (новой подборки или переименования) переживает перерисовку, в том числе после ошибки
    const field = openId ? '[data-ls-rename] input' : '[data-ls-new] input';
    const typed = card.querySelector(field);
    const draft = typed ? typed.value : '';
    const pick = card.querySelector('.ls-pick'), pickTop = pick ? pick.scrollTop : 0;
    card.innerHTML = `<div class="rd-head"><h2>Подборки</h2><button type="button" class="rd-x" data-rd-x aria-label="${esc(T('Закрыть'))}">✕</button></div>${bodyHTML()}
      ${msg ? `<p class="rd-msg err" role="alert">${esc(msg)}</p>` : ''}${ok ? `<p class="rd-msg ok" role="status">${ok}</p>` : ''}`;
    const input = draft && card.querySelector(field);
    if (input) input.value = draft;
    const picked = card.querySelector('.ls-pick');
    if (picked) picked.scrollTop = pickTop;
    card.scrollTop = top;
    if (!ov.contains(document.activeElement)) card.querySelector('[data-rd-x]').focus({ preventScroll: true });
  }
  // одно действие за раз; ошибку показываем в окне. Ответ, пришедший уже после смены аккаунта, отбрасываем
  async function run(fn) {
    if (busy) return;
    const tk = token();
    busy = true; msg = ''; ok = ''; paint();
    try { await fn(() => tk === token()); } catch (e) { if (tk === token()) msg = e.message; }
    busy = false; paint();
    if (tk !== token() && ov && token() && !fork && !lists) load(); // аккаунт сменили посреди запроса
  }
  const load = () => run(async (same) => { const d = await api('/collections'); if (same()) lists = d.lists; });
  const save = (patch) => async (same) => {
    const { list } = await api('/collections', { id: openId || undefined, ...patch }, 'PUT');
    if (!same()) return;
    const at = lists.findIndex((l) => l.id === list.id);
    if (at < 0) { lists.unshift(list); openId = list.id; query = ''; } else lists[at] = list;
  };
  const keep = (x) => (x.rid === undefined ? { name: x.name, cat: x.cat } : { rid: x.rid });
  const copy = (id) => run(async (same) => {
    const l = lists.find((x) => x.id === id);
    if (!l.code) l.code = (await api('/collections/share', { id })).code;
    if (!same()) return;
    try { await navigator.clipboard.writeText(linkOf(l.code)); ok = 'Ссылка скопирована'; } catch (_) { ok = 'Скопируй ссылку из поля'; }
  });
  const unshare = (id) => run(async (same) => {
    const l = lists.find((x) => x.id === id);
    await api('/share/' + encodeURIComponent(l.code), undefined, 'DELETE');
    if (!same()) return;
    l.code = null; ok = 'Ссылка закрыта';
  });
  function dropFork() {
    fork = '';
    const url = new URL(location.href);
    url.searchParams.delete('fork');
    history.replaceState(history.state, '', url);
  }

  function onClick(e) {
    if (e.target === ov || e.target.closest('[data-rd-x]')) return close();
    const b = e.target.closest('button');
    if (!b || busy) return;
    const d = b.dataset, l = current();
    if (d.lsDel === undefined) sure = null;
    if (d.lsLogin !== undefined) { const code = fork; close(); fork = code; openAuthModal('login'); }
    else if (d.lsRetry !== undefined) load();
    else if (d.lsNofork !== undefined) { dropFork(); load(); }
    else if (d.lsFork !== undefined) {
      run(async (same) => {
        const { list } = await api('/collections/fork', { code: fork });
        dropFork();
        const all = await api('/collections');
        if (!same()) return;
        lists = all.lists; openId = list.id; ok = 'Подборка теперь у тебя';
      });
    } else if (d.lsOpen) { openId = d.lsOpen; query = ''; msg = ok = ''; paint(); }
    else if (d.lsBack !== undefined) { openId = null; msg = ok = ''; paint(); }
    else if (d.lsCopy) copy(d.lsCopy);
    else if (d.lsClose) unshare(d.lsClose);
    else if (d.lsDel) {
      if (sure !== d.lsDel) { sure = d.lsDel; paint(); return; }
      sure = null;
      run(async (same) => { await api('/collections/drop', { id: d.lsDel }); if (same()) lists = lists.filter((x) => x.id !== d.lsDel); });
    } else if (d.lsAdd && l) {
      // нажатая кнопка пропадает при перерисовке: фокус — на ту, что встала на её место
      const at = [...ov.querySelectorAll('[data-ls-add]')].indexOf(b);
      run(save({ items: [...l.items.map(keep), { rid: d.lsAdd }] })).then(() => {
        if (!ov) return;
        const left = ov.querySelectorAll('[data-ls-add]'), next = left[Math.min(at, left.length - 1)] || ov.querySelector('[data-ls-q]');
        if (next) next.focus({ preventScroll: true });
      });
    }
    else if (d.lsRm && l) run(save({ items: l.items.filter((_, i) => i !== +d.lsRm).map(keep) }));
  }
  function onSubmit(e) {
    e.preventDefault();
    const title = e.target.elements.title.value.trim();
    if (title) run(save({ title }));
  }
  const onKey = (e) => { if (e.key === 'Escape' && ov) close(); };
  function close() {
    if (!ov) return;
    ov.remove(); ov = null;
    if (fork) dropFork(); // закрыл окно — значит, передумал забирать
    document.removeEventListener('keydown', onKey);
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  function open() {
    if (ov) return;
    lastFocus = document.activeElement;
    openId = null; sure = null; msg = ok = '';
    ov = document.createElement('div');
    ov.className = 'rd-ov ls-ov';
    ov.innerHTML = `<div class="rd-card" role="dialog" aria-modal="true" aria-label="${esc(T('Подборки'))}"></div>`;
    ov.addEventListener('click', onClick);
    ov.addEventListener('submit', onSubmit);
    ov.addEventListener('input', (e) => {
      if (!e.target.matches('[data-ls-q]') || !current()) return;
      query = e.target.value;
      ov.querySelector('[data-ls-found]').innerHTML = pickHTML(current());
    });
    document.body.appendChild(ov);
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    paint();
    if (token() && !fork) load();
  }

  // вошёл или вышел: чужие подборки из памяти убираем. Первая синхронизация тоже шлёт сигнал — смотрим, поменялся ли вход
  let me = token();
  const reauth = () => {
    if (token() === me) return;
    me = token(); lists = null; openId = null; sure = null; msg = ok = '';
    if (fork && me) open();
    paint();
    if (ov && me && !fork) load();
  };
  document.addEventListener('casualhub:auth', reauth);
  addEventListener('storage', (e) => { if (e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') reauth(); });
  const start = () => {
    const btn = document.getElementById('listsBtn');
    if (btn) btn.addEventListener('click', open);
    if (fork) open();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
