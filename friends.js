/* Казуал Хаб: друзья.
   Аккаунт один: регистрация и вход через «Войти / Профиль» заодно создают и открывают онлайн-аккаунт
   на сервере с тем же ником и паролем. По этому нику тебя добавляют друзья.
   Работает поверх основного скрипта: берёт state, el и помощники рендера оттуда, а функции
   аккаунтов, renderBoard и saveLocalRatings оборачивает своими хуками. Сервер: functions/api. */
(() => {
  const profUrl = (id, h) => (typeof h === 'string' && /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/.test(h) ? '/profile/' + h : '/profile/?id=' + encodeURIComponent(id));
  const API = '/api';
  const TOKENS_KEY = 'casualhub.tokens.v1';   // { id локального профиля: токен сессии }
  const OLD_TOKEN_KEY = 'casualhub.token.v1'; // токен из версии с отдельным входом
  const VIEW_KEY = 'casualhub.friendView.v1';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const readTokens = () => { try { return JSON.parse(lsGet(TOKENS_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const writeTokens = (t) => lsSet(TOKENS_KEY, JSON.stringify(t));
  // код приглашения (header-menu.js кладёт его из ?invite=): уходит с регистрацией один раз, иначе следующий аккаунт
  // из этого же браузера тоже отправил бы заявку пригласившему
  const INVITE_KEY = 'casualhub.invite.v1';
  const dropInvite = () => { lsSet(INVITE_KEY, null); lsSet('casualhub.inviteBy.v1', null); }; // и ник пригласившего для формы
  function setTokenFor(localId, token) {
    const t = readTokens();
    if (token) t[localId] = token; else delete t[localId];
    writeTokens(t);
  }

  const F = {
    token: null,
    me: null,
    sessionUser: undefined,
    online: null, // null: ещё не знаем, false: сервера нет, true: работает
    friends: [], incoming: [], outgoing: [],
    view: lsGet(VIEW_KEY) && lsGet(VIEW_KEY) !== 'me' ? lsGet(VIEW_KEY) : 'all',
    shelves: new Map(),
    loading: new Set(),
    msg: '', msgErr: false,
    linkError: '',
    pushedAt: null, pushedCount: 0, pushTimer: 0, pushErr: '', pushToastAt: 0,
    removeArmed: '',
  };

  // ---------- стили ----------
  const css = document.createElement('style');
  css.textContent = `
.friend-bar { margin-top: 8px; }
.rx { margin-top: 14px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.rx-btns { display: flex; flex-wrap: wrap; gap: 6px; }
.rx-btns button { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 42px; min-height: 40px; padding: 0 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--ink-2); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; transition: transform .2s cubic-bezier(.34,1.56,.64,1), border-color .15s, background-color .15s; }
.rx-btns .rx-e { display: inline-block; font-size: 19px; line-height: 1; transition: transform .25s cubic-bezier(.34,1.56,.64,1); }
.rx-btns button:hover .rx-e { transform: scale(1.25) rotate(-8deg); }
.rx-btns button b { font-weight: 800; color: var(--ink); }
.rx-title span { text-transform: none; letter-spacing: 0; font-size: 12.5px; color: var(--ink); }
.rx-btns button[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); color: var(--ink); }
.rx-btns button:active { transform: scale(.94); }
/* оценки друга въезжают по очереди, нажатая реакция подпрыгивает — без растворения */
#friendBoard .entry.fr-in { animation: fr-in .3s cubic-bezier(.34, 1.56, .64, 1) backwards; animation-delay: calc(min(var(--k, 0), 8) * 20ms); }
@keyframes fr-in { from { transform: translateY(16px) scale(.985); } }
.rx-btns button[aria-pressed="true"] { animation: rx-pop .3s cubic-bezier(.34, 1.56, .64, 1); }
@keyframes rx-pop { 40% { transform: scale(1.15) rotate(-3deg); } }
@media (prefers-reduced-motion: reduce) { #friendBoard .entry.fr-in, .rx-btns button[aria-pressed="true"] { animation: none; } }
.rx-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.rx-list li { padding: 8px 11px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); font-size: 13.5px; overflow-wrap: anywhere; }
.rx-list li b { font-weight: 700; }
.rx-list li span { color: var(--ink-2); }
.rx-sum { display: inline-flex; gap: 6px; font-size: 12px; color: var(--ink-2); }
.rx-title { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); }
.friend-bar .sub-chip b { font-weight: 700; color: var(--bad-ink); margin-left: 2px; }
.fr-card .sheet-head p { font-size: 13px; color: var(--ink-2); margin-top: 2px; }
.fr-sec { display: grid; gap: 8px; }
.fr-sec + .fr-sec { padding-top: 14px; border-top: 1px solid var(--line); }
.fr-list { display: grid; gap: 6px; }
.fr-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 6px 6px 12px; background: var(--panel-2); border: 1px solid var(--line); border-radius: 10px; min-width: 0; }
.fr-row span { min-width: 0; overflow-wrap: anywhere; }
.fr-row b { font-weight: 600; }
.fr-row small { display: block; font-size: 12px; color: var(--ink-3); }
/* @ник после имени — не любой <i>: в аватаре строки лежит значок уровня <i class="lv-num"> (levels-ui.js), и прежнее
   «.fr-row i» красило его цифру серым по синему (её было не прочитать) и сдвигало вбок */
.fr-row b + i, .rx-list li i { font-style: normal; font-weight: 600; color: var(--ink-3); margin-left: 6px; }
.fr-nick.copy { border: 0; font: inherit; cursor: pointer; }
.fr-nick.copy svg { width: 13px; height: 13px; }
.fr-row > span:first-child { flex: 1 1 150px; }
/* кнопки не шире строки: что не влезло рядом, переносится под соседнюю, а не вылезает за край (узкое окно, крупный шрифт) */
.fr-acts { display: flex; flex: none; flex-wrap: wrap; gap: 6px; margin-left: auto; max-width: 100%; }
.fr-form { display: flex; flex-wrap: wrap; gap: 8px; }
.fr-form input { flex: 1 1 160px; min-width: 0; height: 40px; padding: 0 12px; background: var(--panel-2); border: 1px solid var(--line); border-radius: 10px; font-size: 15px; color: var(--ink); }
.fr-form input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.fr-nick { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: var(--accent-soft); color: var(--accent); font-weight: 700; }
.fr-msg { font-size: 13px; color: var(--ink-2); }
.fr-toggle { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
.fr-toggle input { width: 18px; height: 18px; accent-color: var(--accent); }
/* друзья в полосе над их оценками: аватарка (или буква), ник и точка «в сети» на аватарке */
.friend-bar:not([hidden]) { display: flex; flex-wrap: wrap; gap: 6px; }
.friend-bar .sub-chip { height: 34px; padding: 0 12px; gap: 7px; border-radius: 999px; font-size: 13px; }
.friend-bar .sub-chip.fb:not(.solo) { padding-left: 4px; }
.friend-bar .sub-chip.fb[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--accent); }
.fb-ava { position: relative; flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--c, var(--accent)); color: #fff; font-size: 12px; font-weight: 800; }
.fb-ava img { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
.fb-ava .on-dot { position: absolute; right: -2px; bottom: -2px; width: 9px; height: 9px; margin: 0; box-shadow: 0 0 0 2px var(--panel-2) !important; }
.sub-chip.fb[aria-pressed="true"] .fb-ava .on-dot { box-shadow: 0 0 0 2px var(--accent-soft) !important; }
/* «Все друзья» — стопка из первых аватарок */
.fb-stack { display: inline-flex; }
.fb-stack .fb-ava { width: 22px; height: 22px; font-size: 10px; box-shadow: 0 0 0 2px var(--panel-2); }
.fb-stack .fb-ava + .fb-ava { margin-left: -8px; }
.sub-chip.fb[aria-pressed="true"] .fb-stack .fb-ava { box-shadow: 0 0 0 2px var(--accent-soft); }
.fb-stack .fb-ava .on-dot { display: none !important; }
.fr-msg.err { color: var(--bad-ink); font-weight: 600; }
.fr-muted { font-size: 13px; color: var(--ink-2); text-wrap: pretty; }
.fol-dot { position: absolute; top: 4px; right: -12px; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); pointer-events: none; }
.fol-dot[hidden] { display: none; }
.mnav button { position: relative; }
.mnav .fol-dot { top: 6px; right: calc(50% - 20px); width: 9px; height: 9px; }
.fol-box { display: grid; gap: 8px; margin: 4px 0 18px; padding: 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel-2); }
.fol-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.fol-head small { color: var(--ink-3); font-size: 12px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fol-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; max-height: 340px; overflow: auto; }
.fol-it { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: border-color .15s, transform .2s cubic-bezier(.34,1.56,.64,1); }
.fol-it:hover { border-color: var(--accent); }
.fol-it:active { transform: scale(.98); }
.fol-it.fresh { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); box-shadow: inset 3px 0 0 var(--accent); }
.fol-t { min-width: 0; display: grid; gap: 2px; font-size: 13.5px; }
.fol-t b { font-weight: 700; }
.fol-name { font-weight: 600; overflow-wrap: anywhere; }
.fol-t small { color: var(--ink-3); font-size: 12px; }
@media (pointer: coarse) { .fr-form input { font-size: 16px; } }
`;
  document.head.appendChild(css);

  // ---------- разметка ----------
  const bar = document.createElement('div');
  bar.className = 'sub-filters friend-bar';
  bar.id = 'friendBar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Чьи оценки показать');
  bar.hidden = true;
  el.subFilters.after(bar);

  const fboard = document.createElement('ol');
  fboard.className = 'board-list';
  fboard.id = 'friendBoard';
  fboard.hidden = true;
  const fnote = document.createElement('p');
  fnote.className = 'no-match';
  fnote.id = 'friendNote';
  fnote.hidden = true;
  el.board.after(fboard, fnote);

  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.id = 'friendSheet';
  sheet.hidden = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'friendSheetTitle');
  sheet.innerHTML = '<div class="sheet-card fr-card" id="friendCard"></div>';
  document.body.appendChild(sheet);
  const card = sheet.querySelector('#friendCard');

  // для Мнения: запросы к серверу от имени вошедшего (фото исполнителей с Genius)
  // post — с сессией, если она есть (вход по QR-коду: qr-login.js)
  window.casualApi = { get: (path) => api(path), post: (path, data) => api(path, 'POST', data || {}), online: () => !!(F.me && F.token) };
  // ссылки на отзыв: код ссылки у каждой своей оценки, у которой она открыта
  F.shares = new Map(); // id оценки -> код ссылки
  async function loadShares() {
    if (!F.me) return;
    const live = sessionMark();
    try { const d = await api('/shares'); if (live()) F.shares = new Map((d.items || []).map((x) => [x.rid, x.id])); } catch (e) {}
    try { renderBoard(); } catch (e) {}
  }
  window.CasualShare = {
    ready: () => !!(F.me && F.token),
    has: (rid) => F.shares.has(rid),
    url: (rid) => (F.shares.has(rid) ? location.origin + '/r/' + F.shares.get(rid) : ''),
    // создаёт ссылку (оценка сначала уходит на сервер) и возвращает адрес
    async link(rid) {
      if (!F.shares.has(rid)) {
        await pushShelf(true);
        const r = await api('/share', 'POST', { rid });
        F.shares.set(rid, r.id);
      }
      return location.origin + '/r/' + F.shares.get(rid);
    },
    async revoke(rid) {
      const id = F.shares.get(rid);
      if (!id) return;
      await api('/share/' + encodeURIComponent(id), 'DELETE');
      F.shares.delete(rid);
    },
  };
  // переходы с главной и из профиля: доска друга на его оценке, окно друзей
  const waitFor = (test, ms = 8000) => new Promise((res) => {
    const t0 = Date.now();
    const tick = () => { const v = test(); if (v || Date.now() - t0 > ms) res(v); else setTimeout(tick, 250); };
    tick();
  });
  window.CasualFriends = {
    // отправить полку сейчас, не дожидаясь отложенной (карточка на главной закрывается сразу после сохранения)
    async pushNow() { if (!(await waitFor(() => F.me, 5000))) return false; clearTimeout(F.pushTimer); return pushShelf(); },
    // ждём, пока станет ясно, вошёл ли человек: иначе окно успело бы показать «аккаунт ещё не подключён»
    openSheet: () => waitFor(() => F.synced || F.me, 6000).then(() => openSheet()),
    async showFriend(uid, rid) {
      // друзья подгружаются после входа: ждём, пока этот друг появится в списке
      const ok = await waitFor(() => F.friends.some((f) => f.id === uid));
      if (!ok) { toast('Оценки этого человека видны только друзьям'); return; }
      if (isNarrow()) setSection('board'); else setView('board');
      state.sfilter = 'mine';
      F.view = uid;
      lsSet(VIEW_KEY, uid);
      loadShelf(uid, true);
      renderBoard();
      if (!rid) return;
      const li = await waitFor(() => fboard.querySelector(`.entry[data-rid="${CSS.escape(rid)}"]`));
      if (!li) { toast('Этой оценки у друга уже нет'); return; }
      const det = li.querySelector('details');
      if (det) det.open = true;
      li.classList.add('flash');
      li.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      for (const ms of [700, 1400]) setTimeout(() => { const r = li.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) li.scrollIntoView({ block: 'center' }); }, ms); // после того как страница доразложится
      setTimeout(() => li.classList.remove('flash'), 2000);
    },
  };

  // ---------- сервер ----------
  async function api(path, method = 'GET', data, token = F.token) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(API + path, { method, headers, body: data ? JSON.stringify(data) : undefined });
    } catch (e) {
      const err = new Error('Нет связи с сервером.');
      err.status = 0;
      throw err;
    }
    let out = {};
    try { out = await res.json(); } catch (e) {}
    if (res.status === 401 && token && token === F.token && !/^\/(login|register)\b/.test(path)) dropSession(token);
    if (!res.ok) {
      const err = new Error(out.error || 'Сервер не отвечает.');
      err.status = res.status;
      err.retryAfter = +res.headers.get('retry-after') || 0;
      err.need2fa = !!out.need2fa; // пароль верный, нужен код из приложения-аутентификатора
      err.needDevice = !!out.needDevice; // новое устройство: нужен код из письма (ticket)
      err.ticket = out.ticket;
      throw err;
    }
    return out;
  }

  // сервер не принял токен: стираем только его. В соседней вкладке могли уже войти заново — её свежий токен
  // лежит под тем же профилем, и эта вкладка возьмёт его сама (обработчик storage внизу)
  // окно «код из письма» (/gate.js): ответ сервера на верный код или null, если окно закрыли
  // gate.js подгружает шапка; если он ещё не приехал (или не загрузился), берём его сами: иначе вход молча не шёл
  const loadGate = () => (window.CasualGate ? Promise.resolve() : new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = '/gate.js';
    s.onload = done;
    s.onerror = () => { s.remove(); fail(new Error('Нет связи с сервером.')); };
    document.head.append(s);
  }));
  // again — тот же запрос ещё раз: новое письмо и новый билет
  const mailCode = (email, path, ticket, again) => loadGate().then(() => {
    let t = ticket;
    return window.CasualGate.code(email, (code) => api(path, 'POST', { ticket: t, code }, null),
      again && (async () => { const r = await again().catch((e) => { if (e.ticket) return e; throw e; }); if (r && r.ticket) t = r.ticket; }));
  }).catch((e) => { toast(e.message); return null; });
  function dropSession(failed) {
    if (state.user && readTokens()[state.user.id] === failed) setTokenFor(state.user.id, null);
    F.token = null;
    F.me = null;
    F.friends = []; F.incoming = []; F.outgoing = [];
    F.shelves.clear();
    F.follow = []; F.followFeed = []; paintFollow(); renderFollowFeed(); // кружок на «Журнале» и подписки — прошлого входа
  }
  // вход, с которым начали запрос: live() — он ещё тот же. Поменялся, пока ждали ответ (вышли, вошли другим, переключили
  // профиль, вошли заново), — ответ уже не для этого входа, и его не применяем: иначе оценки и ник одного аккаунта попали бы
  // в другой. Токен, который сервер только что не принял (401 → dropSession), — не другой вход
  function sessionMark() {
    const uid = state.user ? state.user.id : null, tok = F.token;
    return () => (state.user ? state.user.id : null) === uid && (!F.token || F.token === tok);
  }
  function setView(v) { if (v !== F.view) F.animated = null; F.view = v; lsSet(VIEW_KEY, v); }

  // вход, выход и смена профиля без перезагрузки (окно входа здесь, в Мнении): кто вошёл — для других скриптов страницы
  // (levels-ui.js и header-menu.js: кнопки уровня и магазина, окно «Прогресс»). Сигнал — только когда вход поменялся
  let authKey = null;
  function authSignal(uid) {
    const k = (uid || '') + ':' + (F.token ? 1 : 0);
    if (k === authKey) return;
    authKey = k;
    document.dispatchEvent(new CustomEvent('casualhub:auth', { detail: { on: !!F.token } }));
  }

  // подтянуть онлайн-сессию текущего профиля сайта
  async function syncSession() {
    const uid = state.user ? state.user.id : null;
    if (uid !== F.sessionUser) {
      F.sessionUser = uid;
      F.friends = []; F.incoming = []; F.outgoing = [];
      F.shelves.clear();
      F.linkError = '';
      F.pushedAt = null;
      F.follow = []; F.followFeed = []; // подписки прошлого аккаунта: их кружок и лента гаснут ниже (checkFollow)
      if (F.sessionUser !== undefined && F.view !== 'all') setView('all');
    }
    F.token = uid ? readTokens()[uid] || null : null;
    authSignal(uid);
    F.me = null;
    // пока шли запросы, вход поменялся: дальше синхронизирует уже новый вход (он сам запустил syncSession)
    const live = sessionMark();
    // старый профиль без онлайн-сессии подключается к аккаунту при входе (loginUser ниже): пароля в браузере больше нет
    if (F.online && F.token) {
      try {
        const me = (await api('/me')).user;
        if (!live()) return;
        try { await ready; } catch (e) {} // категории страницы уже прочитаны
        if (!live()) return;
        switchOwner(me.id);
        F.me = me;
        if (state.user && state.user.serverId !== F.me.id) { state.user.serverId = F.me.id; saveUsers(); }
        adoptAccount(F.me);
        forgetPass();
        await syncAvatar();
        if (!live()) return;
        await refreshFriends();
        if (!live()) return;
        await pullOwnShelf(); // сначала забираем свои оценки с сервера, потом отправляем общий список
        if (!live()) return;
        pushShelf();
        loadReacts(F.me.id, true).then(() => decorateOwn());
        loadShares();
      } catch (e) {}
    }
    if (!live()) return;
    if (F.view !== 'all' && !F.friends.some((f) => f.id === F.view)) setView('all');
    redraw();
    if (F.me) loadFollow().then(() => checkFollow(true)); else checkFollow();
  }

  // свои оценки с сервера: на новом устройстве появятся все, на старом добавятся недостающие.
  // Совпадающие по id остаются в более свежей версии; фото на сервер не уходят, поэтому у местных оценок они сохраняются.
  async function pullOwnShelf() {
    if (!F.me || !state.user) return;
    // после каждого ожидания сверяем вход: оценки аккаунта кладём только в его профиль (автор — state.user ниже)
    const same = sessionMark(), meId = F.me.id, live = () => same() && !!F.me && F.me.id === meId;
    try { await ready; } catch (e) {}
    if (!live()) return;
    let r;
    try { r = await api('/shelf/' + encodeURIComponent(meId)); } catch (e) { return; }
    if (!live()) return;
    const remote = r && Array.isArray(r.ratings) ? r.ratings : [];
    const remoteDeleted = r && Array.isArray(r.deleted) ? r.deleted : [];
    const stampOf = (x) => +new Date(x.updatedAt || x.createdAt || 0) || 0;
    // время правки из будущего (часы этого устройства спешат больше чем на 5 минут): сервер такое время обрезает, и
    // здешняя копия иначе вечно перебивала бы правки и удаления с других устройств. Такая копия уже ушла на сервер
    // (её время не позже последней дошедшей отправки, PUSHED_KEY — те же часы устройства) — уступает серверной и
    // удалению; новее — это ещё не отправленная правка, она остаётся. Время таких копий подравнивается по часам
    // сервера (clampFuture ниже; now — у старого сервера его нет)
    const srvNow = r && +r.now > 0 ? +r.now : 0;
    const pushedAt = +(readJSON(PUSHED_KEY, {})[meId]) || 0;
    const ahead = (x) => !!srvNow && !!pushedAt && stampOf(x) > srvNow + 5 * 60e3 && stampOf(x) <= pushedAt;
    // удалённые на других устройствах: убираем и здесь
    let removed = 0;
    if (remoteDeleted.length) {
      const del = new Map(remoteDeleted.map((d) => [d.id, +d.at || 0]));
      const before = state.ratings.length;
      state.ratings = state.ratings.filter((x) => !(del.has(x.id) && (stampOf(x) <= del.get(x.id) || (ownsRating(x) && ahead(x)))));
      removed = before - state.ratings.length;
    }
    // категории — только после удалений: иначе отрисовка соберёт удалённую категорию заново по её старым оценкам
    pullCats(r && r.cats);
    // пока здесь ждут фото, соседняя вкладка может сохранить оценки, и её список целиком заменит здешний (storage в
    // opinion/app.js): ищем всегда в нынешнем списке, иначе оценка из старого снимка легла бы в новый второй раз
    let base = null, byId = null;
    const ids = () => { if (state.ratings !== base) { base = state.ratings; byId = new Map(base.map((x) => [x.id, x])); } return byId; };
    let added = 0, updated = 0, photos = 0;
    const sent = readJSON(PHOTOS_KEY, {});
    for (const rr of remote) {
      if (!rr || !rr.id) continue;
      const byId = ids();
      const copy = { ...rr };
      const remotePhoto = copy.photo && copy.photo.remote ? copy.photo : null;
      const linkPhoto = copy.photo && !copy.photo.remote && photoLink(copy.photo) ? copy.photo : null;
      delete copy.photo;
      if (!state.cats.some((c) => c.id === copy.cat) && copy.catLabel) copy.catName = copy.catName || copy.catLabel;
      delete copy.catLabel;
      copy.author = { ...(rr.author || {}), id: state.user.id, name: state.user.name, avatar: state.user.avatar, color: state.user.color };
      let loc = byId.get(rr.id);
      if (!loc) { delete copy.example; state.ratings.push(copy); byId.set(copy.id, copy); loc = copy; added++; }
      else if (stampOf(rr) > stampOf(loc) || ahead(loc)) { const photo = loc.photo; delete loc.pics; Object.assign(loc, copy); if (photo) loc.photo = photo; updated++; }
      if (linkPhoto && !loc.photo) { loc.photo = { id: linkPhoto.url, url: linkPhoto.url, w: linkPhoto.w || 0, h: linkPhoto.h || 0 }; photos++; }
      // фото: качаем, если здесь его нет или на сервере другое и оценка там свежее
      if (remotePhoto) {
        const localData = photoData(loc.photo);
        const needs = !localData || (fp(localData) !== remotePhoto.remote && stampOf(rr) >= stampOf(loc));
        if (needs) {
          try {
            const ph = await api('/photo/' + encodeURIComponent(meId) + '/' + encodeURIComponent(rr.id));
            if (!live()) return;
            // за время запроса список могли заменить: фото — той записи, что в нём сейчас
            loc = ids().get(rr.id) || loc;
            if (ph && ph.data) { loc.photo = { id: ph.data, data: ph.data, w: remotePhoto.w || 0, h: remotePhoto.h || 0 }; sent[rr.id] = fp(ph.data); photos++; }
          } catch (e) {}
          if (!live()) return;
        }
      }
    }
    // аватарка исполнителя сменилась на другом устройстве: в оценках другой отпечаток, качаем новую
    if (typeof artistGet === 'function') {
      try {
        const seen = new Set();
        for (const x of state.ratings) {
          if (x.example || !x.artist || !x.artistAva) continue;
          // совместный трек: у каждого исполнителя своя картинка art.<хеш имени>; качаем тех, у кого её здесь нет
          const parts = typeof artistParts === 'function' ? artistParts(x.artist) : [x.artist];
          if (parts.length > 1 ? artistFpOf(x.artist) === x.artistAva : (artistGet(x.artist) || {}).fp === x.artistAva) continue;
          for (const part of parts) {
            const rid = artistRid(part);
            if (seen.has(rid)) continue;
            seen.add(rid);
            if (parts.length > 1 && (artistGet(part) || {}).ava) continue;
            try {
              const ph = await api('/photo/' + encodeURIComponent(meId) + '/' + encodeURIComponent(rid));
              if (!live()) return;
              if (ph && ph.data) { artistSetAva(part, ph.data, true); sent[rid] = avaFp(ph.data); photos++; }
            } catch (e) {}
            if (!live()) return;
          }
        }
      } catch (e) { console.error('artist avatars', e); } // не мешаем сохранить полученные оценки
    }
    if (photos) lsSet(PHOTOS_KEY, JSON.stringify(sent));
    // одна оценка — одна запись: если всё же легла дважды (старая страница в соседней вкладке), остаётся свежая
    const dupes = dedupeRatings(stampOf);
    // свои оценки только этого устройства со временем из будущего: такими их и обрежет сервер при отправке
    const fixed = (srvNow ? clampFuture(srvNow) : 0) + dupes;
    if (!added && !updated && !removed && !photos) { if (fixed) saveLocalRatingsQuiet(); return; }
    if (added) state.ratings = state.ratings.filter((x) => !x.example); // примеры уступают место настоящим оценкам
    saveLocalRatingsQuiet();
    renderBoard();
    const parts = [added && '+' + added, updated && 'обновлено ' + updated, removed && 'удалено ' + removed, photos && 'фото ' + photos].filter(Boolean);
    try { toast('Оценки из аккаунта: ' + parts.join(', ')); } catch (e) {}
  }

  // привязать текущий профиль сайта к онлайн-аккаунту с тем же ником
  async function linkCurrent(pass, auto) {
    if (!state.user) return false;
    const nick = state.user.name;
    const localId = state.user.id;
    if (String(pass || '').length < 6) {
      F.linkError = 'Для друзей нужен пароль от 6 символов. Впиши пароль в окне «Друзья».';
      return false;
    }
    const mail = String(state.user.email || '').trim().toLowerCase();
    let r = null;
    try {
      r = await api('/login', 'POST', { login: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : nick, password: pass }, null);
    } catch (e) {
      if (e.needDevice) {
        r = await mailCode('', '/login/device', e.ticket, () => api('/login', 'POST', { login: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : nick, password: pass }, null));
        if (!r) return false;
      } else {
      if (e.need2fa) { F.linkError = 'У аккаунта включена двухфакторная защита: выйди и войди заново кнопкой «Войти», с кодом из приложения.'; return false; }
      if (e.status !== 401) { F.linkError = e.message; return false; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
        F.linkError = 'У аккаунта нет почты. Добавь её в профиле («Войти / Профиль» → изменить) и подключи снова.';
        return false;
      }
      try {
        r = await api('/register', 'POST', { username: nick, handle: state.user.handle || undefined, password: pass, email: mail, invite: lsGet(INVITE_KEY) || undefined }, null);
      } catch (e2) {
        F.linkError = e2.status === 409
          ? `${e2.message} Если аккаунт твой, проверь пароль, иначе поменяй ник или почту в профиле.`
          : e2.message;
        return false;
      }
      }
    }
    if (r.needCode) r = await mailCode(r.email, '/register/confirm', r.ticket, () => api('/register', 'POST', { username: nick, handle: state.user.handle || undefined, password: pass, email: mail, invite: lsGet(INVITE_KEY) || undefined }, null));
    if (!r) return false;
    dropInvite();
    if (!state.user || state.user.id !== localId) return false;
    setTokenFor(localId, r.token);
    state.user.serverId = r.user.id;
    delete state.user.pass;
    delete state.user.passHash;
    saveUsers();
    F.linkError = '';
    await syncSession();
    return true;
  }

  // профиль подключён к аккаунту: пароль и его хеш из браузера стираем (их могли сохранить старые версии сайта)
  function forgetPass() {
    let ch = false;
    const drop = (u) => { if (u && u.serverId && (u.pass !== undefined || u.passHash)) { delete u.pass; delete u.passHash; ch = true; } };
    state.users.forEach((u) => { if (readTokens()[u.id]) drop(u); });
    drop(state.user);
    if (ch) saveUsers();
  }

  async function refreshFriends() {
    if (!F.me) return;
    const live = sessionMark();
    try {
      const r = await api('/friends');
      if (!live()) return; // друзья прошлого входа
      F.friends = r.friends; F.incoming = r.incoming; F.outgoing = r.outgoing;
      if (F.view !== 'all' && !F.friends.some((f) => f.id === F.view)) setView('all');
    } catch (e) { if (!live()) return; say(e.message, true); }
    redraw();
  }

  async function loadShelf(id, force) {
    if (F.loading.has(id) || (F.shelves.has(id) && !force)) return;
    F.loading.add(id);
    try {
      const [sh] = await Promise.all([api('/shelf/' + encodeURIComponent(id)), loadReacts(id, true)]);
      F.shelves.set(id, sh);
    } catch (e) {
      F.shelves.set(id, { error: e.message, ratings: [] });
    }
    F.loading.delete(id);
    if (state.sfilter === 'mine' && (F.view === id || F.view === 'all')) renderBoard();
  }

  // свои оценки: те же, что показывает фильтр «Мои», без примеров и без фото
  // ---------- синхронизация: фото, удаления, старые оценки ----------
  const THUMBS_KEY = 'casualhub.thumbs.v1'; // { id оценки: отпечаток фото, к которому уже отправлено превью }
  const PHOTOS_KEY = 'casualhub.photos.v1';   // { id оценки: отпечаток уже отправленного фото }
  const DELETED_KEY = 'casualhub.deleted.v1'; // [{ id, at }] оценки, удалённые на этом устройстве
  const PUSHED_KEY = 'casualhub.shelfpush.v1'; // { id аккаунта: часы этого устройства, когда собрали последнюю дошедшую отправку }
  const readJSON = (k, d) => { try { return JSON.parse(lsGet(k) || 'null') || d; } catch (e) { return d; } };
  const photoData = (p) => (p && typeof p.data === 'string' && p.data.startsWith('data:image/') ? p.data
    : p && typeof p.id === 'string' && p.id.startsWith('data:image/') ? p.id : '');
  const photoLink = (p) => {
    const u = p && (p.url || p.id);
    return typeof u === 'string' && /^https:\/\//.test(u) && u.length < 2000 ? u : '';
  };
  // быстрый отпечаток строки (FNV-1a), чтобы не отправлять одно и то же фото дважды
  function fp(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 7) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36) + '.' + s.length.toString(36);
  }
  let rawSave = null; // сохранение без отправки на сервер, ставится в хуках внизу

  // ---------- категории: общие для всех устройств аккаунта ----------
  // На сервере лежит весь список категорий с критериями и время его правки (at), остаётся более свежий.
  // Первая синхронизация на устройстве объединяет серверные категории со здешними, чтобы ничего не потерять.
  const CATS_AT_KEY = 'ocenshik.catsAt.v1'; // { id аккаунта: время последней правки категорий на этом устройстве }
  let rawSaveCats = null;
  const catsAt = () => (F.me ? +readJSON(CATS_AT_KEY, {})[F.me.id] || 0 : 0);
  const FRESH_KEY = 'casualhub.catsFresh.v1'; // { id аккаунта: 1 } — здесь стартовые категории вместо списка аккаунта
  // пока так, список не получает времени правки и на сервер не уходит: иначе затёр бы тамошний
  const isFresh = () => !!F.me && !!readJSON(FRESH_KEY, {})[F.me.id];
  const setFresh = (id, on) => { const m = readJSON(FRESH_KEY, {}); if (on) m[id] = 1; else delete m[id]; lsSet(FRESH_KEY, JSON.stringify(m)); };
  const setCatsAt = (t) => { if (!F.me || isFresh()) return; const m = readJSON(CATS_AT_KEY, {}); m[F.me.id] = t; lsSet(CATS_AT_KEY, JSON.stringify(m)); };
  const CATS_DEL_KEY = 'ocenshik.catsDeleted.v1'; // [{ id, name, at }] удалённые категории
  const catTombs = () => readJSON(CATS_DEL_KEY, []);
  const isTombed = (c, tombs) => tombs.some((d) => d.id === c.id || (d.name && keyOf(d.name) === keyOf(c.name)));
  function addCatTombs(list) {
    const m = new Map(catTombs().map((d) => [d.id, d]));
    for (const d of list || []) if (d && d.id && (!m.has(d.id) || +d.at > +m.get(d.id).at)) m.set(d.id, { id: d.id, name: d.name || '', at: +d.at || Date.now() });
    lsSet(CATS_DEL_KEY, JSON.stringify([...m.values()].sort((a, b) => b.at - a.at).slice(0, 100)));
  }
  // ---------- чьи данные лежат в общих ключах ----------
  // Категории и отметки об удалении в браузере одни на всех: при входе в другой аккаунт прежние откладываются под его id,
  // свои достаются обратно — ничего не теряется и в чужой аккаунт не уходит
  const OWNER_KEY = 'casualhub.dataOwner.v1'; // id аккаунта, чьи категории и отметки сейчас в общих ключах
  const STASH_KEY = 'casualhub.dataStash.v1'; // { id аккаунта: { cats, catsDeleted, deleted } }
  function switchOwner(me) {
    let owner = lsGet(OWNER_KEY);
    if (owner === me) return;
    const stash = readJSON(STASH_KEY, {});
    const keep = () => {
      const json = JSON.stringify(stash);
      lsSet(STASH_KEY, json);
      if (lsGet(STASH_KEY) !== json) throw new Error('storage full'); // не отложилось — ничего не трогаем и не синхронизируем
    };
    if (!owner) {
      // первый раз после обновления: владелец — аккаунт, синхронизировавшийся здесь последним
      const at = readJSON(CATS_AT_KEY, {}), pushed = readJSON(PUSHED_KEY, {});
      const ids = [...new Set([...Object.keys(at), ...Object.keys(pushed)])]
        .sort((a, b) => (+pushed[b] || 0) - (+pushed[a] || 0) || (+at[b] || 0) - (+at[a] || 0));
      owner = ids[0] || me;
      // общие отметки нескольких аккаунтов не разобрать: откладываем, никому не отправляем
      if (ids.length > 1) {
        const all = readJSON(DELETED_KEY, []);
        stash.unknown = { catsDeleted: catTombs(), deleted: all.filter((d) => !d.by) };
        keep();
        lsSet(CATS_DEL_KEY, null);
        lsSet(DELETED_KEY, JSON.stringify(all.filter((d) => d.by)));
      }
    }
    if (owner !== me) {
      stash[owner] = { cats: readJSON('ocenshik.cats.v2', null), catsDeleted: catTombs(), deleted: readJSON(DELETED_KEY, []) };
      const mine = stash[me] || {};
      // отметки этого профиля, сделанные до подтверждения входа, лежат в чужом списке — переезжают к нему
      const uid = state.user && state.user.id;
      const deleted = new Map((mine.deleted || []).map((d) => [d.id, d]));
      for (const [k, s] of Object.entries(stash)) {
        if (!uid || k === me || !s.deleted) continue;
        s.deleted.filter((d) => d.by === uid).forEach((d) => deleted.set(d.id, d));
        s.deleted = s.deleted.filter((d) => d.by !== uid);
      }
      keep();
      lsSet(CATS_DEL_KEY, JSON.stringify(mine.catsDeleted || []));
      lsSet(DELETED_KEY, JSON.stringify([...deleted.values()]));
      let cats = mine.cats;
      if (!cats || !cats.length) {
        cats = JSON.parse(JSON.stringify(STARTERS));
        const m = readJSON(CATS_AT_KEY, {}); m[me] = 0; lsSet(CATS_AT_KEY, JSON.stringify(m));
        setFresh(me, true);
      }
      state.editCat = false;
      applyCats(cats);
    }
    lsSet(OWNER_KEY, me);
  }
  function catsPayload() {
    if (typeof serializeCats !== 'function' || !state.cats || !state.cats.length || isFresh()) return undefined;
    return { items: serializeCats(), at: catsAt(), deleted: catTombs() };
  }
  function mergeCats(remote, local) {
    const out = remote.map((c) => ({ ...c, criteria: c.criteria.map((k) => ({ ...k })) }));
    for (const c of local) {
      let t = out.find((x) => x.id === c.id) || out.find((x) => keyOf(x.name) === keyOf(c.name));
      if (!t) { if (out.length < MAX_CATS) out.push({ ...c, criteria: c.criteria.map((k) => ({ ...k })) }); continue; }
      for (const k of c.criteria) {
        if (t.criteria.length >= MAX_CRIT) break;
        if (!t.criteria.some((x) => x.id === k.id || keyOf(x.name) === keyOf(k.name))) t.criteria.push({ ...k });
      }
    }
    return out;
  }
  function applyCats(items) {
    state.cats = items;
    (rawSaveCats || saveLocalCats)();
    if (!form.editingId && !state.cats.some((c) => c.id === form.cat)) form.cat = state.cats[0].id;
    try { renderForm(); } catch (e) {}
    renderBoard();
  }
  function pullCats(rc) {
    if (typeof parseCats !== 'function' || state.editCat) return;
    if (rc && Array.isArray(rc.deleted)) addCatTombs(rc.deleted);
    // действуют только отметки новее здешнего списка: категорию, созданную здесь заново позже удаления, не трогаем
    const tombs = catTombs().filter((d) => +d.at > catsAt());
    // категория удалена на другом устройстве: здесь её тоже нет, даже если здешний список свежее
    if (tombs.length && state.cats.some((c) => isTombed(c, tombs)) && state.cats.some((c) => !isTombed(c, tombs))) {
      applyCats(state.cats.filter((c) => !isTombed(c, tombs)));
    }
    const items = rc && Array.isArray(rc.items) ? parseCats({ items: rc.items }) : null;
    if (isFresh()) { // берём список аккаунта; из здешнего добавляется только то, чего в нём нет и что не из стартовых
      setFresh(F.me.id, false);
      if (!items || !items.length) { setCatsAt(Date.now()); return; } // на сервере пусто: затирать нечего
      const made = state.cats.filter((c) => !STARTERS.some((s) => s.id === c.id) && !isTombed(c, tombs) && !items.some((x) => x.id === c.id || keyOf(x.name) === keyOf(c.name)));
      applyCats([...items, ...made].slice(0, MAX_CATS));
      setCatsAt(made.length ? Date.now() : +rc.at || Date.now());
      return;
    }
    const local = catsAt();
    if (!items || !items.length) { if (!local) setCatsAt(Date.now()); return; } // на сервере пусто: отправим здешние
    if (!local) {
      const merged = mergeCats(items, state.cats.filter((c) => !isTombed(c, tombs)));
      if (JSON.stringify(merged) !== JSON.stringify(state.cats)) applyCats(merged);
      setCatsAt(Date.now());
    } else if (+rc.at > local) {
      if (JSON.stringify(items) !== JSON.stringify(state.cats)) applyCats(items);
      setCatsAt(+rc.at);
    }
  }
  function saveLocalRatingsQuiet() { return (rawSave || saveLocalRatings)(); }
  // повторы одной оценки (тот же id) схлопываются в одну запись — более свежую по stampOf. Сколько убрано
  function dedupeRatings(stampOf) {
    const keep = new Map();
    for (const x of state.ratings) {
      if (!x || typeof x.id !== 'string') continue;
      const p = keep.get(x.id);
      if (!p || stampOf(x) > stampOf(p)) keep.set(x.id, x);
    }
    const before = state.ratings.length;
    state.ratings = state.ratings.filter((x) => !x || typeof x.id !== 'string' || keep.get(x.id) === x);
    return before - state.ratings.length;
  }
  // время своих оценок не позже часов сервера (cap) — так же, как их обрезает PUT /shelf (notAfter в API): спешащие
  // часы устройства не должны делать здешнюю копию «свежее» правок с других устройств. Сколько поправлено
  function clampFuture(cap) {
    let n = 0;
    for (const x of state.ratings) {
      if (!ownsRating(x)) continue;
      let hit = false;
      for (const k of ['createdAt', 'updatedAt']) {
        if (x[k] == null || !(+new Date(x[k]) > cap)) continue;
        x[k] = typeof x[k] === 'number' ? cap : new Date(cap).toISOString();
        hit = true;
      }
      if (hit) n++;
    }
    return n;
  }
  const ownsRating =(r) => !r.example && r.author && state.user && r.author.id === state.user.id;
  // гостевые оценки этого устройства переходят в аккаунт
  function claimGuestRatings() {
    if (!state.user) return 0;
    let n = 0;
    state.ratings.forEach((r) => {
      if (r.example || (r.author && r.author.id)) return;
      r.author = { id: state.user.id, name: state.user.name, avatar: state.user.avatar || state.user.name.charAt(0).toUpperCase(), color: state.user.color || '#3550E8' };
      n++;
    });
    return n;
  }
  function myRatings() {
    return state.ratings.filter(ownsRating).map((r) => {
      const copy = { ...r };
      const d = photoData(r.photo);
      const link = photoLink(r.photo);
      // фото из IndexedDB, которого в этом браузере не нашлось: на сервере оно есть, ссылку на него не теряем
      const ref = r.photo && !d && window.CasualPhotos && window.CasualPhotos.isKey(r.photo.ref) ? window.CasualPhotos.remoteOf(r.photo.ref) : '';
      copy.photo = d ? { remote: fp(d), w: r.photo.w || 0, h: r.photo.h || 0 }
        : link ? { url: link, w: r.photo.w || 0, h: r.photo.h || 0 } : ref ? { remote: ref, w: r.photo.w || 0, h: r.photo.h || 0 } : undefined;
      if (!copy.photo) delete copy.photo;
      delete copy.hist;
      delete copy.history;
      try { copy.catLabel = catNameOf(r); } catch (e) {}
      return copy;
    });
  }
  // маленькое превью фото (до 320px): его показывают лента и карточки друзей, чтобы телефон не качал полные фото
  function thumbOf(src) {
    return new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 320 / Math.max(im.naturalWidth, im.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        try { res(cv.toDataURL('image/jpeg', 0.8)); } catch (e) { res(null); }
      };
      im.onerror = () => res(null);
      im.src = src;
    });
  }
  async function uploadPhotos() {
    const sent = readJSON(PHOTOS_KEY, {});
    const thumbs = readJSON(THUMBS_KEY, {});
    let changed = false, tChanged = false, busy = 0;
    // фото профиля уходят с его токеном, даже если пока шла отправка вошли другим (тогда дальше не шлём): иначе они легли бы
    // в чужой аккаунт, а здесь считались бы отправленными
    const tok = F.token, gone = () => F.token !== tok;
    // сервер попросил подождать (429): остальные фото уйдут со следующей отправкой, через столько, сколько он сказал
    const pause = (e) => { busy = Math.max(65e3, ((e && e.retryAfter) || 0) * 1000); };
    for (const r of state.ratings.filter(ownsRating)) {
      if (busy || gone()) break;
      const d = photoData(r.photo);
      if (!d) continue;
      const f = fp(d);
      if (sent[r.id] !== f) {
        try { await api('/photo/' + encodeURIComponent(r.id), 'PUT', { data: d }, tok); sent[r.id] = f; changed = true; }
        catch (e) { if (e.status === 413) { sent[r.id] = f; changed = true; } if (e.status === 429) { pause(e); break; } }
      }
      // превью уходит и для старых фото, и для слишком больших, которые сервер не принял целиком
      if (thumbs[r.id] !== f) {
        const t = await thumbOf(d);
        if (t) {
          try { await api('/photo/' + encodeURIComponent(r.id + '.t'), 'PUT', { data: t }, tok); thumbs[r.id] = f; tChanged = true; } catch (e) { if (e.status === 429) pause(e); }
        }
      }
    }
    // аватарки исполнителей (музыка): одна картинка на исполнителя по адресу art.<хеш имени>
    if (typeof artistsMap === 'function' && !busy) {
      for (const a of Object.values(artistsMap())) {
        if (gone()) break;
        if (!a || !a.name || !a.fp || typeof a.ava !== 'string' || !a.ava.startsWith('data:image/')) continue;
        const rid = artistRid(a.name);
        if (sent[rid] === a.fp) continue;
        try { await api('/photo/' + encodeURIComponent(rid), 'PUT', { data: a.ava }, tok); sent[rid] = a.fp; changed = true; } catch (e) { if (e.status === 429) break; }
      }
    }
    if (changed) lsSet(PHOTOS_KEY, JSON.stringify(sent));
    if (tChanged) lsSet(THUMBS_KEY, JSON.stringify(thumbs));
    return busy;
  }
  // сервер сам объединяет оценки с разных устройств, поэтому отправка ничего не затирает
  // true — оценки дошли до аккаунта. Если нет, причина остаётся в F.pushErr (и в окне «Друзья»), а не пропадает молча
  async function pushShelf() {
    if (!F.me) return false;
    if (claimGuestRatings()) { saveLocalRatingsQuiet(); renderBoard(); }
    // вошли другим, пока шла отправка: оценки нового входа отправит его же синхронизация, а итог прошлой — не для этого окна.
    // Вход просто кончился (401) — не «другой»: про это человеку скажем, как раньше
    const live = sessionMark();
    let ok = false;
    try {
      // не все фото ушли (сервер попросил подождать): досылаем, когда он разрешит
      let later = 0;
      try { later = await uploadPhotos(); } catch (e) { console.error('photos', e); } // сбой с фото не должен остановить отправку оценок
      if (!live()) return false;
      if (later) { clearTimeout(F.photoRetry); F.photoRetry = setTimeout(() => pushShelf(), later); }
      const sentAt = Date.now(); // что поправили до этой минуты — уходит этой отправкой
      const r = await api('/shelf', 'PUT', { ratings: myRatings(), deleted: readJSON(DELETED_KEY, []).filter((d) => !d.by || d.by === state.user.id).map(({ id, at }) => ({ id, at })), cats: catsPayload() });
      if (!live()) return true;
      // сервер обрезал время из будущего до своего now: здесь так же, иначе эта копия при следующей отправке снова
      // перебьёт то, что за это время поменяли на других устройствах
      if (+r.now > 0) {
        if (clampFuture(+r.now)) saveLocalRatingsQuiet();
        const m = readJSON(PUSHED_KEY, {}); m[F.me.id] = sentAt; lsSet(PUSHED_KEY, JSON.stringify(m));
      }
      F.pushedAt = r.updatedAt;
      F.pushedCount = r.count;
      F.pushErr = '';
      ok = true;
    } catch (e) {
      if (!live()) return false;
      F.pushErr = e.message || 'неизвестная ошибка';
      say(e.message, true);
      // без связи — это нормально (оценки уйдут позже), а вот отказ сервера человеку надо показать, иначе оценки «пропадают» между устройствами
      if (e.status !== 0 && Date.now() - F.pushToastAt > 60e3) { F.pushToastAt = Date.now(); try { toast('Оценки не отправились в аккаунт: ' + F.pushErr); } catch (x) {} }
    }
    if (!sheet.hidden) renderSheet();
    return ok;
  }
  function schedulePush() {
    if (!F.me) return;
    clearTimeout(F.pushTimer);
    F.pushTimer = setTimeout(() => pushShelf(true), 1500);
  }

  const atOf = (u) => (u && u.handle ? '@' + u.handle : '');
  const whoHTML = (u) => `<b>${esc(u.username)}</b>${u.handle ? `<i>@${esc(u.handle)}</i>` : ''}`;
  // профиль сайта повторяет аккаунт: ник, почта и юзернейм, поменянные на другом устройстве, приходят сюда
  function adoptAccount(u) {
    if (!u || !state.user) return;
    let ch = false;
    const set = (k, v) => { if (v && state.user[k] !== v) { state.user[k] = v; ch = true; } };
    // аватар-буква следует за ником
    if (u.username && u.username !== state.user.name && !/^(data:image\/|https?:\/\/)/.test(state.user.avatar || '')) set('avatar', u.username.charAt(0).toUpperCase());
    set('name', u.username);
    set('email', u.email);
    set('handle', u.handle);
    if (u.createdAt) set('serverCreatedAt', new Date(u.createdAt).toISOString());
    if (!ch) return;
    const i = state.users.findIndex((x) => x.id === state.user.id);
    if (i >= 0) state.users[i] = state.user;
    state.ratings.forEach((r) => { if (r.author && r.author.id === state.user.id && r.author.name !== state.user.name) r.author = { ...r.author, name: state.user.name }; });
    saveUsers();
    renderUserBar();
  }

  // ---------- полоса «Я / друзья» и чужой рейтинг ----------
  function renderBar() {
    const ava = (f, dot) => `<span class="fb-ava" style="--c:${randomAvatarColor(f.username || f.id)}" data-fava="${esc(f.id)}">${esc([...String(f.username || '?')][0].toUpperCase())}${dot ? `<i class="on-dot" data-on="${esc(f.id)}" data-last="${+f.lastSeen || ''}"></i>` : ''}</span>`;
    const stack = F.friends.length > 1 ? `<span class="fb-stack" aria-hidden="true">${F.friends.slice(0, 3).map((f) => ava(f, false)).join('')}</span>` : '';
    const chips = [`<button type="button" class="sub-chip fb${stack ? '' : ' solo'}" data-fview="all" aria-pressed="${F.view === 'all'}">${stack}Все друзья</button>`]
      .concat(F.friends.map((f) => `<button type="button" class="sub-chip fb" data-fview="${esc(f.id)}" aria-pressed="${F.view === f.id}" title="${esc(atOf(f))}">${ava(f, true)}${esc(f.username)}</button>`));
    const n = F.incoming.length;
    const needLink = F.online && state.user && !F.me;
    // окно друзей открывает кнопка «Друзья» в шапке (там же видны заявки), вторая кнопка здесь не нужна;
    // остаётся только подсказка, если аккаунт ещё не подключён
    if (needLink) chips.push(`<button type="button" class="sub-chip" data-fopen="1"><span class="u-old">👥 </span>Подключить друзей</button>`);
    else if (n) chips.push(`<button type="button" class="sub-chip" data-fopen="1">Заявки <b>+${n}</b></button>`);
    bar.innerHTML = chips.join('');
    if (window.CasualOnline) window.CasualOnline.paint(bar);
    paintFriendAvas(bar);
  }
  // аватарки друзей: превью с сервера (/photo/<id>/avatar?thumb=1), до конца вкладки — из памяти и sessionStorage, без мигания
  const FAVA_KEY = 'casualhub.fava.v1';
  const favaStore = (() => { try { return JSON.parse(sessionStorage.getItem(FAVA_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  function paintFriendAvas(root) {
    if (!F.token) return;
    root.querySelectorAll('[data-fava]').forEach((el) => {
      const id = el.dataset.fava;
      const put = (d) => { if (!d || !el.isConnected || el.querySelector('img')) return; const im = new Image(); im.alt = ''; im.decoding = 'async'; im.onload = () => el.prepend(im); im.src = d; };
      if (id in favaStore) { put(favaStore[id]); return; }
      loadFriendPhoto(id + '|avatar|t').then((d) => {
        favaStore[id] = /^data:image\//.test(d || '') ? d : '';
        try { sessionStorage.setItem(FAVA_KEY, JSON.stringify(favaStore)); } catch (e) {}
        put(favaStore[id]);
      });
    });
  }

  // фото друга: ссылка показывается сразу, загруженное фото подтягивается с сервера, когда карточка на экране
  function friendPhoto(r, kind, uid) {
    const p = r.photo;
    // без своего фото у трека друга видна аватарка исполнителя
    if (!p) return kind === 'thumb' && r.artist && r.artistAva && uid && typeof artistRid === 'function'
      ? `<img loading="lazy" class="e-thumb ava f-photo" data-fphoto="${esc(uid + '|' + artistRid(typeof artistParts === 'function' ? artistParts(r.artist)[0] || r.artist : r.artist))}" alt="" decoding="async">` : '';
    const cls = kind === 'thumb' ? 'e-thumb' : 'e-photo';
    const size = kind === 'body' && p.w && p.h ? ` width="${+p.w}" height="${+p.h}"` : '';
    const alt = kind === 'body' ? `Фото: ${esc(r.name)}` : '';
    const adult = window.CasualUtil.nsfw.attr(window.CasualUtil.nsfw.is(r)); // категория 18+ у друга — размыта (util.js → nsfw)
    if (photoLink(p)) return `<img class="${cls}"${adult} src="${esc(photoLink(p))}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer"${size}>`;
    if (!p.remote || !uid) return '';
    return `<img loading="lazy" class="${cls} f-photo"${adult} data-fphoto="${esc(uid + '|' + r.id + (kind === 'thumb' ? '|t' : ''))}" alt="${alt}" decoding="async"${size}>`;
  }
  const photoCache = new Map(); // "uid|rid" -> Promise<data URL | ''>
  let photoObs = null;
  function loadFriendPhoto(key) {
    if (!photoCache.has(key)) {
      const [uid, rid, small] = key.split('|');
      photoCache.set(key, api('/photo/' + encodeURIComponent(uid) + '/' + encodeURIComponent(rid) + (small ? '?thumb=1' : '')).then((r) => (r && r.data) || '', () => ''));
    }
    return photoCache.get(key);
  }
  function hydratePhotos(root) {
    const imgs = [...root.querySelectorAll('img[data-fphoto]:not([src])')];
    if (!imgs.length) return;
    const show = (img) => loadFriendPhoto(img.dataset.fphoto).then((d) => { if (d) { img.onerror = () => img.remove(); img.src = d; } else img.remove(); });
    if (!('IntersectionObserver' in window)) { imgs.forEach(show); return; }
    if (!photoObs) photoObs = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { photoObs.unobserve(e.target); show(e.target); } }), { rootMargin: '300px' });
    imgs.forEach((img) => photoObs.observe(img));
  }

  // ---------- реакции: дюжина смайликов и короткий комментарий (список совпадает с REACTIONS на сервере) ----------
  const RX = [['fire', '🔥', 'огонь'], ['lol', '😂', 'ору'], ['love', '😍', 'обожаю'], ['goat', '🐐', 'GOAT'], ['like', '👍', 'согласен'], ['moai', '🗿', 'база'],
    ['think', '🤔', 'спорно'], ['cry', '😭', 'до слёз'], ['skull', '💀', 'жесть'], ['clown', '🤡', 'клоунада'], ['dislike', '👎', 'мимо'], ['nope', '🙅', 'не согласен']];
  const rxIcon = (k) => (RX.find((x) => x[0] === k) || [])[1] || '';
  F.reacts = new Map(); // id владельца -> [{ rid, from, emoji, text, at }]
  async function loadReacts(uid, force) {
    if (!F.token || !uid || (F.reacts.has(uid) && !force)) return F.reacts.get(uid) || [];
    try { F.reacts.set(uid, (await api('/reacts/' + encodeURIComponent(uid))).items || []); } catch (e) { F.reacts.set(uid, []); }
    return F.reacts.get(uid);
  }
  const reactsOf = (uid, rid) => (F.reacts.get(uid) || []).filter((x) => x.rid === rid);
  function rxSummary(list) {
    if (!list.length) return '';
    const parts = RX.map(([k, ico]) => { const n = list.filter((x) => x.emoji === k).length; return n ? `${ico}${n}` : ''; }).filter(Boolean);
    const c = list.filter((x) => x.text).length;
    if (c) parts.push(`<span class="u-old">💬${c}</span><span class="u-new"><span style="display:inline-flex;align-items:center;gap:3px"><svg class="x" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>${c}</span></span>`);
    return `<span class="rx-sum" title="Реакции друзей">${parts.join(' ')}</span>`;
  }
  const rxComments = (list) => {
    const withText = list.filter((x) => x.text || x.emoji);
    return withText.length ? `<ul class="rx-list">${withText.map((x) => `<li>${whoHTML(x.from)} ${rxIcon(x.emoji)} ${x.text ? `<span translate="no">${esc(x.text)}</span>` : ''}</li>`).join('')}</ul>` : '';
  };
  // блок на доске друга: свои кнопки и реакции; подпись, оставленная раньше, тоже видна
  function rxBlock(uid, rid) {
    const list = reactsOf(uid, rid);
    const mine = list.find((x) => F.me && x.from.id === F.me.id) || {};
    const others = list.filter((x) => !(F.me && x.from.id === F.me.id));
    const picked = RX.find((x) => x[0] === mine.emoji);
    return `<div class="rx-title">Твоя реакция${picked ? `: <span>${picked[1]} ${picked[2]}</span>` : ''}</div>
      <div class="rx-btns">${RX.map(([k, ico, label]) => { const n = list.filter((x) => x.emoji === k).length; return `<button type="button" data-rx-emoji="${k}" aria-pressed="${mine.emoji === k}" title="${label}" aria-label="${label}${n ? ', ' + n : ''}"><span class="rx-e">${ico}</span>${n ? `<b>${n}</b>` : ''}</button>`; }).join('')}</div>
      ${rxComments(mine.text ? [mine, ...others] : others)}`;
  }
  // выбранный смайлик разлетается веером над кнопкой и улетает вверх, уменьшаясь до нуля
  function rxBurst(btn, ico) {
    if (!ico || matchMedia('(prefers-reduced-motion: reduce)').matches || !btn.animate) return;
    const r = btn.getBoundingClientRect();
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('span');
      s.textContent = ico;
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText = `position:fixed;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;z-index:90;font-size:22px;line-height:1;pointer-events:none;translate:-50% -50%`;
      document.body.appendChild(s);
      const a = (i / 6) * Math.PI * 0.9 + Math.PI * 0.55, d = 46 + Math.random() * 34;
      const x = Math.cos(a) * d * -1, y = -Math.abs(Math.sin(a)) * d - 30;
      s.animate([
        { transform: 'translate(0, 0) scale(.4) rotate(0deg)' },
        { transform: `translate(${x * 0.7}px, ${y * 0.7}px) scale(1.25) rotate(${(Math.random() - 0.5) * 50}deg)`, offset: 0.45 },
        { transform: `translate(${x}px, ${y - 40}px) scale(0) rotate(${(Math.random() - 0.5) * 90}deg)` },
      ], { duration: 750 + Math.random() * 250, easing: 'cubic-bezier(.2, .8, .2, 1)' }).onfinish = () => s.remove();
    }
  }
  async function sendReact(uid, rid, emoji, text) {
    const list = F.reacts.get(uid) || [];
    const prev = list.find((x) => x.rid === rid && F.me && x.from.id === F.me.id);
    try {
      await api('/react/' + encodeURIComponent(uid) + '/' + encodeURIComponent(rid), 'PUT', { emoji, text });
    } catch (e) { toast(e.message); return; }
    const rest = list.filter((x) => x !== prev);
    if (emoji || text) rest.unshift({ rid, from: { id: F.me.id, username: F.me.username, handle: F.me.handle }, emoji, text, at: Date.now() });
    F.reacts.set(uid, rest);
    const box = fboard.querySelector(`.rx[data-rx="${CSS.escape(rid)}"]`);
    if (box) box.innerHTML = rxBlock(uid, rid);
    const sum = fboard.querySelector(`.entry[data-rid="${CSS.escape(rid)}"] .rx-sum-slot`);
    if (sum) sum.innerHTML = rxSummary(reactsOf(uid, rid));
  }
  // «В планы» и «Оценить» у оценки друга: прямо здесь, без перехода
  fboard.addEventListener('click', async (e) => {
    const b = e.target.closest('.e-take [data-take]');
    const li = b && b.closest('.entry');
    if (!li || !window.CasualRatingCard) return;
    e.preventDefault();
    const shelf = F.shelves.get(li.dataset.uid);
    const r = shelf && (shelf.ratings || []).find((x) => x && x.id === li.dataset.rid);
    if (!r) return;
    b.disabled = true;
    const ok = await applyTake({ ...window.CasualRatingCard.srcOf(r, li.dataset.uid), mode: b.dataset.take }, true);
    b.disabled = false;
    if (ok && b.dataset.take === 'plan') { const box = li.querySelector('.e-take'); if (box) box.innerHTML = window.CasualRatingCard.takeHTML(r); }
  });
  fboard.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rx-emoji]');
    const uid = b && b.closest('.entry') && b.closest('.entry').dataset.uid;
    if (!b || !uid) return;
    const rid = b.closest('.rx').dataset.rx;
    const mine = reactsOf(uid, rid).find((x) => F.me && x.from.id === F.me.id) || {};
    const k = b.dataset.rxEmoji;
    if (mine.emoji !== k) rxBurst(b, rxIcon(k));
    sendReact(uid, rid, mine.emoji === k ? null : k, mine.emoji === k ? '' : mine.text || '');
  });
  // свои оценки в рейтинге: что сказали друзья
  function decorateOwn() {
    if (!F.me || state.sfilter === 'mine') return;
    const list = F.reacts.get(F.me.id);
    if (!list || !list.length) return;
    el.board.querySelectorAll('.entry[data-id]').forEach((li) => {
      const got = list.filter((x) => x.rid === li.dataset.id);
      if (!got.length || li.querySelector('.rx-own')) return;
      const sub = li.querySelector('.e-sub');
      if (sub) sub.insertAdjacentHTML('beforeend', rxSummary(got));
      const body = li.querySelector('.e-body');
      if (body) body.insertAdjacentHTML('beforeend', `<div class="rx rx-own"><div class="rx-title">Друзья о твоей оценке</div>${rxComments(got)}</div>`);
    });
  }

  function friendEntryHTML(r, rank, uid, who) {
    const t = typeof r.total === 'number' && Number.isFinite(r.total) ? r.total : null;
    const scores = (Array.isArray(r.scores) ? r.scores : []).filter((s) => s && typeof s === 'object').map((s) => ({ ...s, v: Math.max(0, Math.min(10, +s.v || 0)) }));
    const n = scores.filter((s) => s.v > 0).length;
    let when = '';
    try { when = fmtDate(stamp(r)); } catch (e) {}
    const meta = [t != null ? verdict(t) : 'Без оценки', `${n} ${critWord(n)}`, when].filter(Boolean).join(' · ');
    const spark = scores.map((s) => `<i data-tier="${tierV(s.v)}" data-v="${s.v}"></i>`).join('');
    const bd = scores.map((s) => `<li data-tier="${tierV(s.v)}"><span class="bd-name">${window.CasualUtil.nameHTML(s.name)}</span><span class="bd-bar" aria-hidden="true">${cellsHTML(s.v, 'bc', false)}</span><b class="bd-v">${s.v || '—'}</b>${s.note ? `<span class="bd-note" translate="no">${esc(s.note)}</span>` : ''}</li>`).join('');
    const pros = splitLines(r.pros), cons = splitLines(r.cons);
    const pc = (pros.length || cons.length) ? `<div class="e-pc-grid">
        ${pros.length ? `<div class="e-pc-box pro"><span class="label pc-label-pro"><span class="u-old">➕ </span>Плюсы</span><ul>${pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        ${cons.length ? `<div class="e-pc-box con"><span class="label pc-label-con"><span class="u-old">➖ </span>Минусы</span><ul>${cons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      </div>` : '';
    return `<li class="entry fr-in" style="--k:${Math.min(rank, 12)}" data-rid="${esc(r.id || '')}" data-uid="${esc(uid)}"><details><summary><span class="sum">
<span class="rank">${rank}</span>
<span class="e-main">${friendPhoto(r, 'thumb', uid)}<span class="e-text"><span class="e-name">${r.fav ? '<span class="fav-star-inline">★</span>' : ''}${window.CasualUtil.userText(r.name)}</span><span class="e-sub">${who ? `<span class="tag author-tag">${esc(who)}</span>` : ''}<span>${esc(meta)}</span><span class="rx-sum-slot">${rxSummary(reactsOf(uid, r.id))}</span>${r.catLabel ? `<span class="tag"${window.CasualUtil.noTr(r.catLabel)}>${esc(r.catLabel)}</span>` : ''}${r.status ? `<span class="tag status-tag">${esc(window.CasualUtil.status.label(r.status, r.catLabel || r.catName))}</span>` : ''}${r.meta ? `<span class="tag meta-tag">${esc(r.meta)}</span>` : ''}</span></span></span>
<span class="spark" aria-hidden="true">${spark}</span>
${r.sealed ? window.CasualSeals.chip(r.sealed.until) : `<span class="badge" data-tier="${tierT(t)}">${t != null ? fmt(t) : '—'}</span>`}
${ICON.chev}
</span></summary>
<div class="e-body">${friendPhoto(r, 'body', uid)}${window.CasualPics ? window.CasualPics.html(r, uid) : ''}${window.CasualRatingCard && typeof applyTake === 'function' && uid !== (F.me && F.me.id) ? `<div class="e-take">${window.CasualRatingCard.takeHTML(r)}</div>` : ''}<ul class="bd">${bd}</ul>${window.CasualListen ? window.CasualListen(r) : ''}${pc}${r.note ? `<div class="e-note"><span class="label">Заметки</span><p translate="no">${esc(r.note)}</p></div>` : ''}<div class="rx" data-rx="${esc(r.id || '')}">${rxBlock(uid, r.id)}</div><div class="cm-slot" data-cm-uid="${esc(uid)}" data-cm-rid="${esc(r.id || '')}"></div></div>
</details></li>`;
  }

  const stampSafe = (r) => { try { return +new Date(stamp(r)) || 0; } catch (e) { return 0; } };

  function showFriendBoard() {
    el.filters.hidden = true; // свои категории к чужим оценкам не относятся
    el.board.hidden = true;
    if (el.tierBoard) el.tierBoard.hidden = true;
    el.noMatch.hidden = true;
    if (el.recentEmpty) el.recentEmpty.hidden = true; // у друзей пустые «Недавние» — в fnote
    el.empty.hidden = true;
    el.exampleBar.hidden = true;
    if (!F.me) {
      fboard.hidden = true; fnote.hidden = false;
      fnote.textContent = 'Оценки друзей видны после входа в аккаунт.';
      el.boardStat.textContent = 'Друзья';
      return;
    }
    if (F.view === 'all') return showAllFriends();
    const friend = F.friends.find((f) => f.id === F.view);
    const shelf = F.shelves.get(F.view);
    if (!shelf) {
      fboard.hidden = true;
      fnote.hidden = false;
      fnote.textContent = 'Загружаю оценки…';
      el.boardStat.textContent = friend ? `${friend.username} ${atOf(friend)}` : '';
      loadShelf(F.view);
      return;
    }
    if (shelf.error) {
      fboard.hidden = true;
      fnote.hidden = false;
      fnote.textContent = shelf.error;
      return;
    }
    const q = keyOf(state.query || '');
    const found = shelf.ratings.filter((r) => !q || keyOf([r.name, r.meta, r.note, r.catLabel].join(' ')).includes(q));
    const list = found.filter(recentOk) // «Недавние» из окна «Фильтры» действуют и на оценки друзей
      .sort((a, b) => state.sort === 'name' ? String(a.name).localeCompare(String(b.name), 'ru')
        : state.sort === 'date' ? (stampSafe(b) - stampSafe(a))
        : ((b.total ?? -1) - (a.total ?? -1)));
    const rated = shelf.ratings.filter((r) => r.total != null);
    const avg = rated.length ? Math.round(rated.reduce((s, r) => s + r.total, 0) / rated.length * 10) / 10 : null;
    el.boardStat.textContent = `${shelf.user.username}${shelf.user.handle ? ' @' + shelf.user.handle : ''}: ${shelf.ratings.length} ${plural(shelf.ratings.length, 'оценка', 'оценки', 'оценок')}` + (avg != null ? ` · средний балл ${fmt(avg)}` : '') + recentStat(shelf.ratings);
    fboard.classList.toggle('grid-mode', state.bmode === 'grid');
    fboard.innerHTML = list.map((r, i) => friendEntryHTML(r, i + 1, F.view)).join('');
    // въезжают только при первом открытии доски этого друга, а не при каждом символе в поиске
    if (F.animated === F.view) fboard.querySelectorAll('.fr-in').forEach((li) => li.classList.remove('fr-in'));
    F.animated = F.view;
    hydratePhotos(fboard);
    fboard.hidden = !list.length;
    fnote.hidden = !!list.length;
    if (!list.length && state.recent && found.length) fnote.innerHTML = recentEmptyHTML(found);
    else fnote.textContent = shelf.ratings.length ? 'Ничего не нашлось.' : `${shelf.user.username} пока ничего не оценил.`;
  }
  // «Недавние» включены: сколько из этих оценок за неделю (за месяц)
  function recentStat(rs) {
    return RECENT[state.recent] ? ` · ${RECENT[state.recent].toLowerCase()}: ${rs.filter(recentOk).length}` : '';
  }

  // все друзья сразу: общая лента, у каждой оценки видно, чья она
  function showAllFriends() {
    if (!F.friends.length) {
      fboard.hidden = true; fnote.hidden = false;
      fnote.innerHTML = window.CasualUtil.emptyArt('friends') + 'Пока нет друзей. Добавь друга кнопкой «Друзья» вверху страницы.';
      el.boardStat.textContent = 'Друзья';
      return;
    }
    F.friends.forEach((f) => { if (!F.shelves.has(f.id)) loadShelf(f.id); });
    const ready = F.friends.filter((f) => { const s = F.shelves.get(f.id); return s && !s.error; });
    if (!ready.length) {
      fboard.hidden = true; fnote.hidden = false;
      fnote.textContent = F.friends.some((f) => F.loading.has(f.id) || !F.shelves.has(f.id)) ? 'Загружаю оценки друзей…' : 'Оценки друзей сейчас не загрузились.';
      el.boardStat.textContent = 'Друзья';
      return;
    }
    const q = keyOf(state.query || '');
    const all = [];
    ready.forEach((f) => (F.shelves.get(f.id).ratings || []).forEach((r) => all.push({ r, uid: f.id, who: f.username })));
    const found = all.filter(({ r }) => !q || keyOf([r.name, r.meta, r.note, r.catLabel].join(' ')).includes(q));
    const list = found.filter(({ r }) => recentOk(r))
      .sort((a, b) => state.sort === 'name' ? String(a.r.name).localeCompare(String(b.r.name), 'ru')
        : state.sort === 'date' ? (stampSafe(b.r) - stampSafe(a.r))
        : ((b.r.total ?? -1) - (a.r.total ?? -1)));
    const rated = all.filter(({ r }) => r.total != null);
    const avg = rated.length ? Math.round(rated.reduce((s, x) => s + x.r.total, 0) / rated.length * 10) / 10 : null;
    el.boardStat.textContent = `Друзья: ${all.length} ${plural(all.length, 'оценка', 'оценки', 'оценок')}` + (avg != null ? ` · средний балл ${fmt(avg)}` : '') + recentStat(all.map((x) => x.r));
    fboard.classList.toggle('grid-mode', state.bmode === 'grid');
    fboard.innerHTML = list.map((x, i) => friendEntryHTML(x.r, i + 1, x.uid, x.who)).join('');
    if (F.animated === 'all') fboard.querySelectorAll('.fr-in').forEach((li) => li.classList.remove('fr-in'));
    F.animated = 'all';
    hydratePhotos(fboard);
    fboard.hidden = !list.length;
    fnote.hidden = !!list.length;
    if (!list.length && state.recent && found.length) fnote.innerHTML = recentEmptyHTML(found.map((x) => x.r));
    else fnote.textContent = all.length ? 'Ничего не нашлось.' : 'Друзья пока ничего не оценили.';
  }

  // ветка комментариев под оценкой (comments.js): место под неё есть у каждой оценки — своей и друга,
  // а грузится она, только когда оценку развернули
  function decorateComments() {
    if (!F.me || !F.token || !window.CasualComments) return;
    el.board.querySelectorAll('.entry[data-id] .e-body').forEach((body) => {
      if (body.querySelector('.cm-slot')) return;
      const li = body.closest('.entry[data-id]');
      body.insertAdjacentHTML('beforeend', `<div class="cm-slot" data-cm-uid="${esc(F.me.id)}" data-cm-rid="${esc(li.dataset.id)}"></div>`);
    });
    mountOpenComments(document);
  }
  function mountOpenComments(root) {
    if (!F.token || !window.CasualComments) return;
    root.querySelectorAll('details[open] .cm-slot:not([data-on])').forEach((slot) => {
      if (!slot.dataset.cmRid || !slot.dataset.cmUid) return;
      slot.dataset.on = '1';
      const mine = F.me && slot.dataset.cmUid === F.me.id;
      window.CasualComments.mount(slot, { uid: slot.dataset.cmUid, target: 'r.' + slot.dataset.cmRid, token: F.token, title: mine ? 'Комментарии к твоей оценке' : 'Комментарии', placeholder: mine ? 'Ответь друзьям…' : 'Что думаешь об этой оценке?' });
    });
  }
  document.addEventListener('toggle', (e) => { if (e.target.open && e.target.closest && e.target.closest('.entry')) mountOpenComments(e.target); }, true);

  function afterBoard() {
    try { decorateOwn(); } catch (e) {}
    try { decorateComments(); } catch (e) {}
    const mine = state.sfilter === 'mine'; // кнопка «Друзья»: оценки друзей, своих здесь нет
    bar.hidden = !mine;
    if (!mine) {
      fboard.hidden = true;
      fnote.hidden = true;
      return;
    }
    renderBar();
    showFriendBoard();
  }

  // ---------- подписки на оценки друзей: новые оценки — кружок на «Журнале» и лента в журнале ----------
  const SEEN_KEY = 'casualhub.followSeen.v1'; // { id друга: когда последний раз смотрели его новые оценки }
  F.follow = []; F.followFeed = [];
  async function loadFollow() {
    const live = sessionMark();
    try { const d = await api('/follow'); if (!live()) return; F.follow = (d || {}).ids || []; } catch (e) { return; }
    // подписка с другого устройства: старые оценки не считаем новыми
    const seen = readJSON(SEEN_KEY, {});
    let ch = false;
    F.follow.forEach((id) => { if (!seen[id]) { seen[id] = Date.now(); ch = true; } });
    if (ch) lsSet(SEEN_KEY, JSON.stringify(seen));
  }
  async function checkFollow(force) {
    const ids = F.me ? F.follow.filter((id) => F.friends.some((f) => f.id === id)) : [];
    if (!ids.length) { F.followFeed = []; paintFollow(); renderFollowFeed(); return; }
    const live = sessionMark();
    await Promise.all(ids.map((id) => loadShelf(id, force)));
    if (!live() || !F.me) return; // лента подписок прошлого входа
    const seen = readJSON(SEEN_KEY, {});
    const items = [];
    for (const id of ids) {
      const sh = F.shelves.get(id), fr = F.friends.find((f) => f.id === id);
      if (!sh || !sh.ratings || !fr) continue;
      for (const r of sh.ratings) {
        const t = +new Date(r.createdAt || r.updatedAt || 0) || 0;
        if (t && Date.now() - t < 30 * 864e5) items.push({ r, uid: id, who: fr.username, t, fresh: t > (+seen[id] || 0) });
      }
    }
    F.followFeed = items.sort((a, b) => b.t - a.t).slice(0, 30);
    paintFollow();
    renderFollowFeed();
    if (logVisible()) markFollowSeen();
  }
  const logVisible = () => { const pl = document.getElementById('panelLog'); return !!pl && !pl.hidden && pl.offsetParent !== null; };
  // кружок в цвете темы на «Журнале» (и в нижнем меню телефона), пока новые оценки не просмотрены
  function paintFollow() {
    const n = F.followFeed.filter((x) => x.fresh && !x.seen).length;
    [document.getElementById('tabLog'), document.querySelector('.mnav [data-section="log"]')].forEach((t) => {
      if (!t) return;
      let d = t.querySelector('.fol-dot');
      if (!d) { d = document.createElement('i'); d.className = 'fol-dot'; d.setAttribute('aria-hidden', 'true'); t.appendChild(d); }
      d.hidden = !n;
      t.title = n ? `Новые оценки друзей: ${n}` : '';
    });
  }
  function markFollowSeen() {
    if (!F.followFeed.some((x) => x.fresh && !x.seen)) return;
    const seen = readJSON(SEEN_KEY, {});
    const now = Date.now();
    F.follow.forEach((id) => { seen[id] = now; });
    lsSet(SEEN_KEY, JSON.stringify(seen));
    F.followFeed.forEach((x) => { x.seen = true; }); // «новое» в ленте остаётся до следующего обновления
    paintFollow();
  }
  const folBox = document.createElement('div');
  folBox.className = 'fol-box';
  folBox.id = 'logFollow';
  folBox.hidden = true;
  (() => { const pl = document.getElementById('panelLog'); const head = pl && pl.querySelector('.board-head'); if (head) head.after(folBox); else if (pl) pl.prepend(folBox); })();
  function renderFollowFeed() {
    if (!F.me || !F.follow.some((id) => F.friends.some((f) => f.id === id))) { folBox.hidden = true; return; }
    const names = F.friends.filter((f) => F.follow.includes(f.id)).map((f) => f.username);
    const when = (t) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    folBox.hidden = false;
    folBox.innerHTML = `<div class="fol-head"><span class="label">Подписки</span><small>${esc(names.slice(0, 3).join(', '))}${names.length > 3 ? ` и ещё ${names.length - 3}` : ''}</small></div>`
      + (F.followFeed.length ? `<ul class="fol-list">${F.followFeed.map((x) => `<li><button type="button" class="fol-it${x.fresh ? ' fresh' : ''}" data-fol-uid="${esc(x.uid)}" data-fol-rid="${esc(x.r.id || '')}">
          <span class="fol-t"><span><b>${esc(x.who)}</b> оценил(а) <span class="fol-name">${esc(x.r.name)}</span></span><small>${esc([x.r.catLabel, when(x.t)].filter(Boolean).join(' · '))}</small></span>
          ${x.r.sealed ? window.CasualSeals.chip(x.r.sealed.until) : `<span class="badge" data-tier="${tierT(x.r.total)}">${x.r.total != null ? fmt(x.r.total) : '—'}</span>`}</button></li>`).join('')}</ul>`
        : '<p class="fr-muted">За последний месяц новых оценок нет.</p>');
  }
  folBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fol-uid]');
    if (b) window.CasualFriends.showFriend(b.dataset.folUid, b.dataset.folRid);
  });
  // журнал открыли — новые оценки просмотрены, кружок гаснет
  ['setView', 'setSection'].forEach((fn) => {
    if (typeof window[fn] !== 'function') return;
    const o = window[fn];
    window[fn] = function () { const r = o.apply(this, arguments); if (logVisible()) { renderFollowFeed(); markFollowSeen(); } return r; };
  });
  setInterval(() => { if (!document.hidden && F.me && F.follow.length) checkFollow(true); }, 5 * 60e3);

  // ---------- окно «Друзья» ----------
  function say(text, err) { F.msg = text || ''; F.msgErr = !!err; if (!sheet.hidden) renderSheet(); }

  function renderSheet() {
    const head = `<div class="sheet-head"><div><h3 id="friendSheetTitle">Друзья</h3>${F.me ? `<p>Тебя добавляют по юзернейму: <button type="button" class="fr-nick copy" data-fr="copy" title="Скопировать">@${esc(F.me.handle || '')} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></button></p>` : ''}</div>
      <button type="button" class="mini-btn" data-fr="close" aria-label="Закрыть">${ICON.x}</button></div>`;
    const msg = F.msg ? `<p class="fr-msg${F.msgErr ? ' err' : ''}" role="status">${esc(F.msg)}</p>` : '';
    let body = '';
    if (F.online === false) {
      body = `<div class="fr-sec"><p class="fr-muted"><strong>Сервер друзей сейчас не отвечает.</strong> Заявки и оценки друзей появятся, когда он заработает. Всё остальное работает как обычно.</p></div>`;
    } else if (!state.user) {
      body = `<div class="fr-sec">
        <p class="fr-muted">Друзья работают через твой аккаунт Казуал Хаба. Войди или зарегистрируйся, и по твоему @юзернейму тебя смогут добавить.</p>
        <div class="sheet-actions"><button type="button" class="btn small primary" data-fr="auth-login">Войти</button><button type="button" class="btn small ghost" data-fr="auth-reg">Зарегистрироваться</button></div>
      </div>`;
    } else if (!F.me) {
      body = `<div class="fr-sec">
        <p class="fr-muted">Аккаунт <span class="fr-nick">${esc(state.user.name)}</span> ещё не подключён к друзьям. Введи его пароль, и друзья смогут добавить тебя по @юзернейму. Друзья увидят твои оценки из вкладки «Мои», фото не отправляются.</p>
        ${F.linkError ? `<p class="fr-msg err">${esc(F.linkError)}</p>` : ''}
        <form class="fr-form" data-fr-form="link">
          <input name="password" type="password" placeholder="Пароль, с которым ты входишь на сайт" autocomplete="current-password" required minlength="6">
          <button type="submit" class="btn small primary">Подключить</button>
        </form></div>`;
    } else {
      // аватарка с рамкой из общего окна друзей (friends-panel.js), без него — как раньше, только ник
      const UI = window.CasualFriendsUI;
      const row = (u, acts, sub, href) => `<div class="fr-row">${UI ? UI.whoHTML(u, sub, href) : `<span>${whoHTML(u)}${sub ? `<small>${sub}</small>` : ''}</span>`}<span class="fr-acts">${acts}</span></div>`;
      const btn = (act, id, label, cls) => `<button type="button" class="btn small ${cls || 'ghost'}" data-fr="${act}" data-id="${esc(id)}">${label}</button>`;
      const when = (t) => (t ? 'оценки обновлены ' + new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'оценок пока нет');
      const seenOf = (u) => `<span data-seen="${esc(u.id)}" data-last="${+u.lastSeen || ''}" data-post=" · "></span>`;
      body = `
        <div class="fr-sec">
          <button type="button" class="btn small ${F.addOpen ? 'ghost' : 'primary'} fr-add" data-fr="add" aria-expanded="${!!F.addOpen}">${F.addOpen ? 'Скрыть' : '＋ Добавить друга'}</button>
          ${F.addOpen ? `<form class="fr-form" data-fr-form="request">
            <input name="handle" placeholder="Ник или @юзернейм друга" maxlength="24" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Ник или юзернейм друга">
            <button type="submit" class="btn small primary">Отправить заявку</button>
          </form>` : ''}
        </div>
        ${F.incoming.length ? `<div class="fr-sec"><span class="label">Заявки тебе</span><div class="fr-list">${F.incoming.map((u) => row(u, btn('accept', u.id, 'Принять', 'primary') + btn('remove', u.id, 'Отклонить'))).join('')}</div></div>` : ''}
        <div class="fr-sec"><span class="label">Друзья</span>
          ${F.friends.length ? `<div class="fr-list">${F.friends.map((u) => row(u, btn('dm', u.id, 'Написать' + (u.dm ? ` <b class="dm-n">${+u.dm}</b>` : '')) + (F.removeArmed === u.id ? btn('remove', u.id, 'Точно удалить?', 'danger-solid') : btn('arm', u.id, 'Удалить', 'ghost danger')), seenOf(u) + when(u.updatedAt), profUrl(u.id, u.handle))).join('')}</div>`
            : '<p class="fr-muted">Пока никого. Нажми «Добавить друга» и введи его @юзернейм, друг увидит заявку у себя.</p>'}
        </div>
        ${F.outgoing.length ? `<div class="fr-sec"><span class="label">Ты отправил</span><div class="fr-list">${F.outgoing.map((u) => row(u, btn('remove', u.id, 'Отменить'), 'ждёт ответа')).join('')}</div></div>` : ''}
        <div class="fr-sec">
          ${F.pushErr ? `<p class="fr-msg err" role="status">Оценки с этого устройства (${state.ratings.filter(ownsRating).length}) пока не дошли до аккаунта: ${esc(F.pushErr)}</p>` : ''}
          <p class="fr-muted">${F.pushedAt ? `Друзья видят ${F.pushedCount} ${plural(F.pushedCount, 'твою оценку', 'твои оценки', 'твоих оценок')}, отправлено ${new Date(F.pushedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}.` : 'Твои оценки отправляются друзьям сами после каждого сохранения.'}</p>
          <div class="sheet-actions"><button type="button" class="btn small ghost" data-fr="push">Отправить оценки сейчас</button></div>
        </div>
        <div class="fr-sec"><label class="fr-toggle"><input type="checkbox" data-fr-online${F.me.hideOnline ? '' : ' checked'}> Показывать друзьям, что я в сети</label></div>`;
    }
    card.innerHTML = head + msg + body;
    if (acts) acts.paint();
    if (window.CasualOnline) window.CasualOnline.paint(card);
    if (window.CasualFriendsUI) window.CasualFriendsUI.hydrate(card);
    // подсказки по части ника: выбрал человека — заявка уходит сразу (или принимается его заявка)
    const rf = card.querySelector('[data-fr-form="request"]');
    if (rf && window.CasualFriendsUI && window.CasualFriendsUI.wireSearch) window.CasualFriendsUI.wireSearch(rf, async (u) => {
      try {
        if (u.rel === 'incoming') { await api('/friends/accept', 'POST', { userId: u.id }); F.msg = 'Заявка принята, теперь вы друзья.'; }
        else {
          const r = await api('/friends/request', 'POST', { handle: u.handle });
          F.msg = r.status === 'accepted' ? `${r.user.username} (@${r.user.handle}) теперь в друзьях.` : `Заявка отправлена: ${r.user.username} (@${r.user.handle}).`;
        }
        F.msgErr = false;
        F.addOpen = false;
        await refreshFriends();
        if (window.CasualOnline) window.CasualOnline.ping();
      } catch (err) { say(err.message, true); }
      redraw();
    });
  }

  function openSheet() {
    F.msg = '';
    sheet.hidden = false;
    renderSheet();
    if (F.me) {
      refreshFriends();
      // окно по #friends открывается раньше, чем выполнится defer-скрипт friends-panel.js
      if (window.CasualFriendsUI) openActs(); else document.addEventListener('DOMContentLoaded', openActs, { once: true });
    }
    const first = card.querySelector('input, button:not([data-fr="close"])');
    if (first) first.focus();
  }
  function closeSheet() { sheet.hidden = true; F.removeArmed = ''; }
  function redraw() { if (!sheet.hidden) renderSheet(); if (state.sfilter === 'mine') renderBoard(); }

  // ---------- реакции и комментарии друзей на моё (GET /activity через online.js) ----------
  let acts = null; // раздел общий с окном друзей на других страницах (friends-panel.js)
  function openActs() {
    if (!window.CasualFriendsUI) return;
    if (!acts) acts = window.CasualFriendsUI.activity('data-fr', () => (!sheet.hidden && F.me ? card : null));
    acts.open();
  }
  // ведёт к тому, что комментировали. false — это не своя оценка на этой странице
  function openActivity(target) {
    if (target === 'wall') location.href = '/profile/#wallSec';
    else if (target.startsWith('a.')) location.href = '/profile/?id=' + encodeURIComponent(target.slice(2));
    else if (target.startsWith('t.')) location.href = '/tierlist/#l=' + encodeURIComponent(target.slice(2));
    else {
      const rid = target.slice(2);
      if (!state.ratings.some((r) => r.id === rid)) return false;
      closeSheet();
      goToRating(rid);
    }
    return true;
  }
  document.addEventListener('casual-open-activity', (e) => { if (openActivity(e.detail.target)) e.preventDefault(); });
  card.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-fr-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.frForm;
    const fd = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      if (kind === 'link') {
        const ok = await linkCurrent(String(fd.get('password') || ''));
        F.msg = ok ? 'Готово, аккаунт подключён к друзьям.' : '';
        F.msgErr = false;
      } else if (kind === 'request') {
        const r = await api('/friends/request', 'POST', { handle: fd.get('handle') });
        F.msg = r.status === 'accepted' ? `${r.user.username} (@${r.user.handle}) теперь в друзьях.` : `Заявка отправлена: ${r.user.username} (@${r.user.handle}).`;
        F.msgErr = false;
        F.addOpen = false;
        await refreshFriends();
      }
    } catch (err) {
      say(err.message, true);
    }
    btn.disabled = false;
    if (!sheet.hidden) renderSheet();
  });

  card.addEventListener('change', async (e) => {
    const t = e.target.closest('[data-fr-online]');
    if (!t || !F.me) return;
    t.disabled = true;
    try { F.me = (await api('/account', 'PUT', { hideOnline: !t.checked })).user; }
    catch (err) { t.checked = !t.checked; say(err.message, true); }
    t.disabled = false;
  });
  // онлайн обновился: перерисовывается только полоса друзей (окно с полем ввода не трогаем, там точки красит online.js)
  document.addEventListener('casual-online', () => { if (state.sfilter === 'mine' && F.friends.length) renderBar(); });

  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fr]');
    if (!b) return;
    const act = b.dataset.fr, id = b.dataset.id;
    if (act === 'act') { const x = acts && acts.item(+id); if (x && !openActivity(x.target)) location.href = '/opinion/#r=' + encodeURIComponent(x.target.slice(2)); return; }
    if (act === 'close') return closeSheet();
    if (act === 'copy' && F.me) {
      const t = '@' + F.me.handle;
      try { await navigator.clipboard.writeText(t); toast('Скопировано: ' + t); } catch (err) { toast(t); }
      return;
    }
    if (act === 'auth-login' || act === 'auth-reg') { closeSheet(); return openAuthModal(act === 'auth-reg' ? 'reg' : 'login'); }
    if (act === 'arm') { F.removeArmed = id; return renderSheet(); }
    if (act === 'dm') {
      const u = F.friends.find((x) => x.id === id);
      if (!u) return;
      u.dm = 0;
      renderSheet();
      const name = u.username || u.handle || '';
      window.CasualUtil.script('/dm.js', () => !!window.CasualDM).then(() => window.CasualDM.open(id, name)).catch(() => {});
      return;
    }
    if (act === 'add') {
      F.addOpen = !F.addOpen;
      renderSheet();
      const inp = card.querySelector('input[name="handle"]');
      if (inp) inp.focus();
      return;
    }
    if (act === 'show') {
      closeSheet();
      if (state.sfilter !== 'mine') state.sfilter = 'mine';
      setView(id);
      loadShelf(id, true);
      return renderBoard();
    }
    b.disabled = true;
    try {
      if (act === 'accept') { await api('/friends/accept', 'POST', { userId: id }); F.msg = 'Заявка принята.'; F.msgErr = false; }
      if (act === 'remove') { await api('/friends/remove', 'POST', { userId: id }); F.removeArmed = ''; F.shelves.delete(id); F.msg = ''; }
      if (act === 'push') { if (await pushShelf(true)) { F.msg = 'Оценки отправлены.'; F.msgErr = false; } } // при отказе остаётся его причина
      await refreshFriends();
      if ((act === 'accept' || act === 'remove') && window.CasualOnline) window.CasualOnline.ping(); // цифры на кнопке «Друзья» сразу
    } catch (err) {
      say(err.message, true);
    }
    redraw();
  });

  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  bar.addEventListener('click', (e) => {
    const open = e.target.closest('[data-fopen]');
    if (open) return openSheet();
    const b = e.target.closest('[data-fview]');
    if (!b) return;
    setView(b.dataset.fview);
    if (F.view === 'all') F.friends.forEach((f) => loadShelf(f.id, true)); else loadShelf(F.view, true);
    renderBoard();
  });

  // ---------- один аккаунт: обёртки над функциями аккаунтов сайта ----------
  const orig = {
    register: window.registerUser,
    login: window.loginUser,
    logout: window.logoutUser,
    switchUser: window.switchUser,
    update: window.updateUserProfile,
  };
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const NICK_RE = /^[\p{L}\p{N}_.\- ]{2,24}$/u;
  const HANDLE_RE = /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/;
  // аватар общий для аккаунта: на новом устройстве подтягивается с сервера (avatar-sync.js)
  async function syncAvatar() {
    if (!window.CasualAvatar || !F.me || !state.user) return;
    const live = sessionMark();
    const ch = await window.CasualAvatar.sync(F.me.id, F.token);
    if (!ch || !state.user || !live()) return; // аватар прошлого входа в другой профиль не кладём
    state.user.avatar = ch.still;
    state.users.forEach((u) => { if (u.id === state.user.id) u.avatar = ch.still; });
    state.ratings.forEach((r) => { if (r.author && r.author.id === state.user.id) r.author = { ...r.author, avatar: ch.still }; });
    saveUsers();
    saveLocalRatingsQuiet();
    renderUserBar();
    renderBoard();
  }
  const cleanNick = (s) => String(s || '').trim().replace(/\s+/g, ' ');

  // без сервера аккаунт не заводится и не входит: локальных профилей с паролем в браузере больше нет
  const OFFLINE_REG = 'Сервер сейчас не отвечает. Попробуй зарегистрироваться через пару минут.';
  const OFFLINE_LOGIN = 'Сервер сейчас не отвечает. Попробуй войти через пару минут.';
  if (typeof orig.register === 'function') {
    window.registerUser = async function (username, email, password, avatar, color, handle) {
      if (F.online === false) { toast(OFFLINE_REG); return false; }
      const nick = cleanNick(username);
      const em = String(email || '').trim().toLowerCase();
      const pass = String(password || '').trim();
      // локальные проверки отдаём исходной функции, она сама покажет подсказку
      const localBad = nick.length < 2 || !EMAIL_RE.test(em) || state.users.some((u) => u.email && u.email.toLowerCase() === em) || pass.length < 8;
      if (localBad) return orig.register.apply(this, arguments);
      if (!NICK_RE.test(nick)) { toast('Ник: буквы, цифры, пробел, точка, дефис или подчёркивание, до 24 символов'); return false; }
      const h = String(handle || '').trim().replace(/^@+/, '').toLowerCase();
      if (!HANDLE_RE.test(h)) { toast(h ? 'Юзернейм: от 3 до 20 символов, латинские буквы, цифры, «_» и «.»' : 'Придумай юзернейм: по нему тебя найдут друзья'); return false; }
      let r;
      try { r = await api('/register', 'POST', { username: nick, handle: h, password: pass, email: em, invite: lsGet(INVITE_KEY) || undefined }, null); }
      catch (e) {
        if (e.status === 0 || e.status === 503) { toast(OFFLINE_REG); return false; }
        toast(e.status === 409 && /почт/.test(e.message) ? `${e.message} Если это твой аккаунт, войди на вкладке «Вход».` : e.message);
        return false;
      }
      // аккаунт появится только после кода из письма
      if (r.needCode) r = await mailCode(r.email, '/register/confirm', r.ticket, () => api('/register', 'POST', { username: nick, handle: h, password: pass, email: em, invite: lsGet(INVITE_KEY) || undefined }, null));
      if (!r) return false;
      dropInvite();
      const ok = orig.register.call(this, nick, email, password, avatar, color, r.user.handle);
      if (ok && state.user) {
        setTokenFor(state.user.id, r.token);
        state.user.serverId = r.user.id;
        state.user.handle = r.user.handle;
        delete state.user.pass;
        saveUsers();
        await syncSession();
      }
      return ok;
    };
  }

  // сервер впустил: r — { token, user }, как от /login. local — профиль этого устройства, в который входили по паролю
  async function signedIn(r, local) {
    // привязать почту или посоветовать двухфакторную защиту (/gate.js) — когда вход уже сохранён
    setTimeout(() => { if (window.CasualGate) window.CasualGate.check(); }, 800);
    let u = state.users.find((x) => x.serverId === r.user.id) || (local && (!local.serverId || local.serverId === r.user.id) ? local : null);
    if (!u) {
      // вход на новом устройстве: заводим профиль сайта из онлайн-аккаунта
      u = {
        id: 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: r.user.username, email: r.user.email || '', handle: r.user.handle || '', pass: '',
        avatar: r.user.username.charAt(0).toUpperCase(),
        color: randomAvatarColor(r.user.username),
        createdAt: new Date().toISOString(),
      };
      state.users.push(u);
    }
    u.serverId = r.user.id;
    delete u.pass; delete u.passHash; // пароль проверяет сервер, в браузере не хранится ни он, ни его хеш
    setTokenFor(u.id, r.token);
    state.user = u;
    adoptAccount(r.user);
    saveUsers();
    renderUserBar();
    renderBoard();
    toast(`Вход выполнен: ${u.name}`);
    closeAuthModal();
    await syncSession();
    return true;
  }
  // вход по QR-коду (qr-login.js): сессию выдал сервер, когда на телефоне нажали «Войти». Профиль — только свой
  // (по коду аккаунта), чужой профиль этого устройства с тем же юзернеймом не подхватывается
  if (typeof orig.login === 'function') window.loginWithSession = (r) => (r && r.token && r.user ? signedIn(r, null) : Promise.resolve(false));

  if (typeof orig.login === 'function') {
    window.loginUser = async function (identifier, password) {
      if (F.online === false) { toast(OFFLINE_LOGIN); return false; }
      const ident = String(identifier || '').trim();
      const pass = String(password || '').trim();
      if (!ident) return orig.login.apply(this, arguments);
      const low = ident.toLowerCase();
      const local = state.users.find((x) => (x.email && x.email.toLowerCase() === low) || (x.handle && x.handle === low.replace(/^@+/, '')) || (x.name && x.name.toLowerCase() === low));
      let r = null, err = null;
      // сервер ищет и по почте, и по нику
      try { r = await api('/login', 'POST', { login: ident, password: pass }, null); }
      catch (e) { err = e; }
      // двухфакторная защита: спрашиваем код, пока он не подойдёт или человек не передумает
      while (!r && err && err.need2fa && window.CasualAskCode) {
        const code = await window.CasualAskCode(/Код не подходит/.test(err.message) ? err.message : '');
        if (!code) return false;
        err = null;
        try { r = await api('/login', 'POST', { login: ident, password: pass, code }, null); }
        catch (e) { err = e; if (!e.need2fa) break; }
      }
      if (!r && err && err.needDevice) {
        r = await mailCode('', '/login/device', err.ticket, () => api('/login', 'POST', { login: ident, password: pass }, null));
        if (!r) return false;
      }
      if (r) return signedIn(r, local);
      // сервер недоступен: без него не входим
      if (err && (err.status === 0 || err.status === 503)) { toast(OFFLINE_LOGIN); return false; }
      // бан, «письмо не ушло», «слишком много попыток»: сервер сам сказал, что не так. «Неверный пароль» — только при 401
      if (err && err.status !== 401) { toast(err.message); return false; }
      // старый профиль, заведённый до онлайн-входа: пароль сверяется с его хешем, затем профиль подключается к аккаунту
      if (local && !local.serverId) {
        const ok = await orig.login.apply(this, arguments);
        if (ok) await linkCurrent(pass);
        return ok;
      }
      toast(local ? 'Неверный пароль, попробуй ещё раз' : 'Неверная почта, юзернейм или пароль');
      return false;
    };
  }

  if (typeof orig.logout === 'function') {
    // «Выйти» закрывает и онлайн-сессию: на чужом компьютере следующий человек не попадёт в аккаунт,
    // просто переключившись на этот профиль. Оценки профиля на устройстве остаются, вход — по паролю.
    window.logoutUser = function () {
      const localId = state.user && state.user.id;
      const tok = localId ? readTokens()[localId] : null;
      if (tok) { api('/logout', 'POST', {}, tok).catch(() => {}); setTokenFor(localId, null); }
      const r = orig.logout.apply(this, arguments);
      syncSession();
      return r;
    };
  }

  if (typeof orig.switchUser === 'function') {
    window.switchUser = function () {
      const r = orig.switchUser.apply(this, arguments);
      syncSession();
      return r;
    };
  }

  if (typeof orig.update === 'function') {
    window.updateUserProfile = async function (username, email, password, avatar, color, handle, current) {
      if (!F.me || !state.user) return orig.update.apply(this, arguments);
      const nick = cleanNick(username);
      const pass = String(password || '').trim();
      const em = String(email || '').trim().toLowerCase();
      const nickChanged = nick !== state.user.name;
      const emailChanged = !!em && em !== (state.user.email || '').toLowerCase() && EMAIL_RE.test(em);
      const h = handle == null ? '' : String(handle).trim().replace(/^@+/, '').toLowerCase();
      const handleChanged = !!h && h !== (F.me.handle || '');
      if (handle != null && !HANDLE_RE.test(h)) { toast('Юзернейм: от 3 до 20 символов, латинские буквы, цифры, «_» и «.»'); return false; }
      if ((nickChanged || pass || emailChanged || handleChanged) && nick.length >= 2) {
        if (nickChanged && !NICK_RE.test(nick)) { toast('Ник: буквы, цифры, пробел, точка, дефис или подчёркивание, до 24 символов'); return false; }
        if (pass && pass.length < 8) { toast('Новый пароль: минимум 8 символов'); return false; }
        if ((pass || emailChanged) && !current) { toast('Чтобы сменить почту или пароль, впиши текущий пароль'); return false; }
        try {
          const body = { username: nickChanged ? nick : undefined, handle: handleChanged ? h : undefined, password: pass || undefined, email: emailChanged ? em : undefined, current: current || undefined };
          let r;
          try { r = await api('/account', 'PUT', body); }
          catch (e) {
            if (!e.need2fa || !window.CasualAskCode) throw e;
            const code = await window.CasualAskCode('');
            if (!code) return false;
            r = await api('/account', 'PUT', { ...body, code });
          }
          F.me = r.user;
        } catch (e) {
          toast(e.message);
          return false;
        }
      }
      const before = state.user.avatar;
      // почта берётся из аккаунта: пустое или неверное поле её не сбрасывает
      const ok = orig.update.call(this, nick, F.me.email || email, password, avatar, color, F.me.handle);
      if (state.user && (state.user.pass !== undefined || state.user.passHash)) { delete state.user.pass; delete state.user.passHash; saveUsers(); }
      if (ok && pass) toast('Пароль сменён. На других устройствах нужно войти заново.');
      // сменили аватар здесь: он уходит в аккаунт, чтобы его видели другие устройства и друзья
      if (ok && state.user && state.user.avatar !== before && window.CasualAvatar) {
        window.CasualAvatar.apply(state.user.id, state.user.avatar, null);
        window.CasualAvatar.push(F.token, state.user.avatar);
      }
      return ok;
    };
  }

  // ---------- хуки рейтинга ----------
  if (typeof window.renderBoard === 'function') {
    const o = window.renderBoard;
    window.renderBoard = function () { const r = o.apply(this, arguments); try { afterBoard(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.saveLocalRatings === 'function') {
    const o = window.saveLocalRatings;
    rawSave = o;
    window.saveLocalRatings = function () { const r = o.apply(this, arguments); schedulePush(); return r; };
  }
  // правка категорий здесь: новое время правки и отправка на сервер
  if (typeof window.saveLocalCats === 'function') {
    const o = window.saveLocalCats;
    rawSaveCats = o;
    window.saveLocalCats = function () {
      // категорию с тем же названием или id создали заново — значит, она снова нужна
      const tombs = catTombs();
      if (tombs.length && state.cats.some((c) => isTombed(c, tombs))) lsSet(CATS_DEL_KEY, JSON.stringify(tombs.filter((d) => !state.cats.some((c) => c.id === d.id || (d.name && keyOf(d.name) === keyOf(c.name))))));
      const r = o.apply(this, arguments); setCatsAt(Date.now()); schedulePush(); return r;
    };
  }
  if (typeof window.deleteCategory === 'function') {
    const o = window.deleteCategory;
    window.deleteCategory = async function (id) {
      const c = state.cats.find((x) => x.id === id);
      const tomb = c ? { id: c.id, name: c.name, at: Date.now() } : null;
      if (tomb) addCatTombs([tomb]); // до удаления: сохранение категорий не должно принять её за «созданную заново»
      const r = await o.apply(this, arguments);
      if (tomb && state.cats.some((x) => x.id === tomb.id)) lsSet(CATS_DEL_KEY, JSON.stringify(catTombs().filter((d) => d.id !== tomb.id))); // не удалилась
      return r;
    };
  }
  // удаление запоминаем, чтобы оценка пропала и на других устройствах
  if (typeof window.removeRating === 'function') {
    const o = window.removeRating;
    window.removeRating = function (id) {
      const r = state.ratings.find((x) => x.id === id);
      if (r && !r.example && !(typeof foreignRating === 'function' && foreignRating(r))) {
        const list = readJSON(DELETED_KEY, []).filter((d) => d.id !== id);
        list.push({ id, at: Date.now(), by: (r.author && r.author.id) || (state.user && state.user.id) || undefined });
        lsSet(DELETED_KEY, JSON.stringify(list.slice(-2000)));
        const sent = readJSON(PHOTOS_KEY, {});
        if (sent[id]) { delete sent[id]; lsSet(PHOTOS_KEY, JSON.stringify(sent)); }
        const thumbs = readJSON(THUMBS_KEY, {});
        if (thumbs[id]) { delete thumbs[id]; lsSet(THUMBS_KEY, JSON.stringify(thumbs)); }
      }
      return o.apply(this, arguments);
    };
  }

  // вход поменяли в соседней вкладке (вошли заново, вышли, переключили профиль): здесь тот же профиль и тот же токен.
  // Иначе эта вкладка ходила бы со старым токеном и показывала прошлый аккаунт
  addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== TOKENS_KEY && e.key !== 'ocenshik.user.v1') return;
    const cur = readJSON('ocenshik.user.v1', null), curId = (cur && cur.id) || null;
    if (curId !== (state.user ? state.user.id : null) && typeof loadUsers === 'function') {
      try {
        loadUsers();
        if (!curId) state.user = null; // там вышли: loadUsers профиль сам не снимает
        renderUserBar(); renderBoard();
      } catch (x) {}
    }
    const uid = state.user ? state.user.id : null;
    if (uid !== F.sessionUser || (uid ? readTokens()[uid] || null : null) !== F.token) syncSession();
  });

  // ---------- старт ----------
  (async () => {
    // токен из версии с отдельным входом переносим на текущий профиль
    const old = lsGet(OLD_TOKEN_KEY);
    if (old && state.user && !readTokens()[state.user.id]) setTokenFor(state.user.id, old);
    if (old) lsSet(OLD_TOKEN_KEY, null);
    try {
      const h = await fetch(API + '/health', { cache: 'no-store' });
      const d = h.ok ? await h.json() : null;
      F.online = !!(d && d.ok);
    } catch (e) { F.online = false; }
    try { await syncSession(); } finally { F.synced = true; }
    renderBoard();
  })();
})();
