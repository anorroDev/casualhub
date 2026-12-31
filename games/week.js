// «Неделя игр» на странице /games/: очки недели по всем Играм Казуала — я и друзья, места и сколько до конца недели.
// Данные — GET /api/games/week (только со входом; без входа — подсказка войти), считает их functions/_lib/games-week.js.
// Награды — топ-3 всего сайта, письмом в «Почту». Текст — по-русски: перевод на страницу кладёт общий движок (lang-core.js).
(function () {
  const U = window.CasualUtil || {};
  const box = document.getElementById('gw');
  const body = document.getElementById('gwBody');
  const leftEl = document.getElementById('gwLeft');
  if (!box || !body || !U.esc) return;
  const esc = U.esc, read = U.read;
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const ICON = (id) => (id === 'catch' ? '/games/catch/logo.svg' : `/art/v2/games/${encodeURIComponent(id)}.svg`);
  let data = null, tick = 0, seq = 0, endTimer = 0, failed = false;
  let skew = 0, endSeen = 0; // насколько часы сервера впереди часов устройства; конец недели, после которого таблицу уже перечитали

  // сколько до конца недели: дни и часы, в последний день — часы и минуты
  function left() {
    if (!data || !leftEl) return;
    const ms = Math.max(0, data.ends - (Date.now() + skew));
    // неделя кончилась, пока страница открыта: таблица и срок — уже новой недели (один раз на конец недели)
    if (!ms && endSeen !== data.ends) { endSeen = data.ends; load(); return; }
    clearTimeout(endTimer);
    // последняя минута: «0 мин» не бывает, а новую неделю берём ровно в срок, не дожидаясь минутного шага
    if (ms && ms < 6e4) { leftEl.textContent = 'до конца меньше минуты'; endTimer = setTimeout(left, ms + 200); return; }
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
    leftEl.textContent = d ? `до конца: ${d} д ${h} ч` : h ? `до конца: ${h} ч ${m} мин` : `до конца: ${m} мин`;
  }
  // сеть или сервер не ответили: если таблицы ещё нет, показать это и дать повторить
  function fail() {
    failed = true;
    if (data) return;
    box.hidden = false;
    body.innerHTML = '<p class="gw-empty">Таблица недели не загрузилась</p><button type="button" class="btn" data-retry>Повторить</button>';
  }
  function guest() {
    data = null;
    if (leftEl) leftEl.textContent = '';
    body.innerHTML = '<p class="gw-empty">Войди, чтобы попасть в таблицу недели</p><a class="btn primary" href="/opinion/#login">Войти</a>';
  }
  function paint() {
    left();
    const games = data.games || [];
    if (!(data.board || []).length) {
      body.innerHTML = '<p class="gw-empty">На этой неделе ты и друзья ещё не играли — начни с любой игры выше</p>';
      return;
    }
    body.innerHTML = `<ol class="gw-list">${data.board.map((r) => `<li class="gw-row${r.me ? ' me' : ''}" data-top="${r.place}">`
      + `<span class="gw-pl">${r.place}</span>`
      + `<span class="gw-who"><b translate="no">${esc(r.username || r.handle || '—')}</b>`
      + `<span class="gw-by">${games.filter((g) => r.by && r.by[g.id]).map((g) => `<span class="gw-g" title="${esc(g.title)}"><img src="${ICON(g.id)}" width="16" height="16" alt="${esc(g.title)}">${r.by[g.id]}</span>`).join('')}</span></span>`
      + `<span class="gw-sum">${r.total}</span></li>`).join('')}</ol>`;
  }
  async function load() {
    const t = token(), my = ++seq;
    if (!t) { guest(); return; }
    let r;
    try { r = await fetch('/api/games/week', { cache: 'no-store', headers: { authorization: 'Bearer ' + t } }); } catch (e) { if (my === seq) fail(); return; }
    if (my !== seq) return; // пока ждали, вход поменялся — ответ уже не для этой таблицы
    if (r.status === 401) { guest(); return; }
    if (!r.ok) { fail(); return; }
    let d;
    try { d = await r.json(); } catch (e) { if (my === seq) fail(); return; }
    if (my !== seq) return;
    failed = false;
    data = d;
    // срок считается по часам сервера: у кого часы устройства спешат или отстают, «до конца» не врёт
    skew = +data.now ? +data.now - Date.now() : 0;
    box.hidden = false;
    paint();
  }
  load();
  clearInterval(tick);
  tick = setInterval(left, 60e3);
  // вошли или вышли в другой вкладке — таблица того, кто сейчас вошёл
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  // вернулись на вкладку (сыграли в соседней) — очки свежие
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (data || failed)) load(); });
  addEventListener('online', () => { if (data || failed) load(); });
  body.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) load(); });
})();
