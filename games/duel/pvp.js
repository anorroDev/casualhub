/* Казуал Хаб: «Казуалстоун» 1×1 с другом — вызовы в меню и связь с сервером (functions/_lib/game-duel-pvp.js).
   Стол рисует app.js (window.CasualDuelUI): сюда приходят только ответы сервера и уходят ходы. */
(() => {
  const X = window.CasualPix, UI = window.CasualDuelUI;
  const box = document.getElementById('duFriends');
  if (!box || !UI) return;
  const esc = window.CasualUtil.esc;
  const deckOf = () => (window.CasualDuelDecks ? window.CasualDuelDecks.get(UI.hero()) : undefined);
  const who = (f) => `<b translate="no">${esc(f.username || (f.handle ? '@' + f.handle : '—'))}</b>`;
  const state = { data: null, html: '', friend: '', err: '', sent: '', joining: false };
  const wanted = new URLSearchParams(location.search).get('c');

  // ---------- меню: кого позвать и кто зовёт ----------
  function paint() {
    const d = state.data;
    if (!d) return;
    const rows = d.list.map((x) => {
      const btn = (act, text, gold) => `<button type="button" class="du-btn${gold ? ' gold' : ''}" data-act="${act}" data-id="${x.id}">${text}</button>`;
      const line = x.status === 'play' ? `<span>Бой идёт: ${who(x.foe)}</span>${btn('open', 'Вернуться в бой', true)}`
        : x.mine ? `<span>Ждём ответа: ${who(x.foe)}</span>${btn('leave', 'Отменить')}`
          : `<span>Зовёт на бой: ${who(x.foe)}</span>${btn('join', 'Принять', true)}${btn('leave', 'Отказаться')}`;
      return `<li${x.status === 'play' || !x.mine ? ' class="call"' : ''}>${line}</li>`;
    }).join('');
    const pick = d.friends.length
      ? `<div class="du-call"><select id="duFriend" aria-label="Кого позвать">${d.friends.map((f) => `<option value="${esc(f.id)}" translate="no">${esc(f.username || '@' + f.handle)}</option>`).join('')}</select>
        <button type="button" class="du-btn" data-act="new">Позвать на бой</button></div>`
      : '<p class="du-note">Добавь друзей через кнопку «Друзья» — и зови на бой.</p>';
    const html = `${rows ? `<ul class="du-invites">${rows}</ul>` : ''}${pick}
      <p class="du-note">Играешь выбранным героем. На ход — 5 минут. В «Неделю игр» такие бои не идут.</p>
      ${state.err ? `<p class="du-err" role="alert">${esc(state.err)}</p>` : ''}`;
    if (html === state.html) return;
    state.html = html;
    box.innerHTML = html;
    const sel = document.getElementById('duFriend');
    if (sel && state.friend) sel.value = state.friend;
  }
  async function refresh() {
    try {
      const d = await X.api('GET', '/games/duel/pvp');
      if (!d || !Array.isArray(d.list) || !Array.isArray(d.friends)) return;
      state.data = d;
      // друг принял мой вызов, пока я жду в меню, — сразу за стол
      const taken = d.list.find((x) => x.id === state.sent && x.status === 'play');
      if (taken && UI.inMenu()) { state.sent = ''; return open(taken.id); }
      paint();
    } catch (e) { /* спросим в следующий раз */ }
  }
  async function open(id) {
    if (state.joining) return;
    state.joining = true;
    try {
      const d = await X.api('GET', '/games/duel/pvp/state?id=' + id);
      if (d && d.state && UI.inMenu()) UI.open(d, net);
    } catch (e) { state.err = e.message; paint(); }
    state.joining = false;
  }
  box.addEventListener('change', (e) => { if (e.target.id === 'duFriend') state.friend = e.target.value; });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled) return;
    const { act, id } = b.dataset;
    state.err = '';
    if (act === 'open') return open(id);
    b.disabled = true;
    try {
      if (act === 'new') {
        const friend = document.getElementById('duFriend').value;
        state.sent = (await X.api('POST', '/games/duel/pvp/new', { friend, hero: UI.hero(), cards: deckOf() })).id;
      } else if (act === 'join') {
        const d = await X.api('POST', '/games/duel/pvp/join', { id, hero: UI.hero(), cards: deckOf() });
        if (d && d.state && UI.inMenu()) UI.open(d, net);
      } else await X.api('POST', '/games/duel/pvp/leave', { id });
    } catch (x) { state.err = x.message; state.html = ''; }
    b.disabled = false;
    await refresh();
    paint();
  });

  // ---------- связь во время боя ----------
  const net = {
    async move(id, ver, move) {
      return X.api('POST', '/games/duel/pvp/move', { id, ver, move });
    },
    leave: (id) => X.api('POST', '/games/duel/pvp/leave', { id }),
  };
  // «соперник сходил» по сокету (online.js): спрашиваем сразу; идёт показ ходов — чуть позже
  async function pull() {
    const cur = UI.current();
    if (!cur) return;
    if (cur.busy) { setTimeout(pull, 250); return; }
    try { await UI.feed(await X.api('GET', `/games/duel/pvp/state?id=${cur.id}&ver=${cur.ver}`)); }
    catch (e) { if (e.status === 404) UI.drop(cur.id, e.message); }
  }
  document.addEventListener('casual-duel-move', (e) => { const cur = UI.current(); if (cur && cur.id === e.detail) pull(); });
  let ticks = 0;
  async function tick() {
    const cur = UI.current();
    ticks++;
    if (!document.hidden || state.sent) { // жду ответа на вызов — спрашиваю и из фоновой вкладки
      if (cur && !cur.busy) {
        // на своём ходу спрашиваем реже: ждать нечего, кроме сдачи соперника
        if (!cur.mine || ticks % 3 === 0) {
          try { await UI.feed(await X.api('GET', `/games/duel/pvp/state?id=${cur.id}&ver=${cur.ver}`)); }
          catch (e) { if (e.status === 404) UI.drop(cur.id, e.message); }
        }
      } else if (!cur && UI.inMenu() && ticks % 3 === 0) await refresh();
    }
    setTimeout(tick, 1500);
  }
  refresh().then(() => { if (wanted) box.scrollIntoView({ block: 'center' }); });
  tick();
})();
