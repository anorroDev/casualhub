// Казуал Хаб: «Хронология» — игра дня (страница games/chrono/, сервер — functions/_lib/game-chrono.js, /api/games/chrono…).
// Карточки (от 4 до 8 по сложности) — расставить по году выхода: перетаскиванием (мышью — за любое место карточки, пальцем — за ручку слева)
// или стрелками ↑/↓ (кнопки на карточке; на ручке — клавиши со стрелками). «Проверить» — одна попытка в день: у карточек
// появляются годы и отметки «на своём месте», справа — счёт из 9 и верный порядок. Поделиться результатом нельзя: правильные ответы видны только после своей игры.
// Игра только со входом: «Начать» — с него идёт время на весь набор (30/30/25/20/15 с по сложности, отсчёт ведёт сервер), карточки
// приходят только после него. Ушёл со страницы, свернул вкладку, потерял фокус (на компьютере) или снял экран — набор проигран.
// Итог и опыт записывает сервер.
// Годы приходят только с итогом; обложки (IMDb) — отдельным запросом, без них карточка показывает букву.
// Сложность (/games/diff.js, CasualDiff) — над карточками, до ответа: у каждой свой набор дня (сколько карточек и как близко
// годы — LEVELS в game-chrono.js), сменил — пришёл набор этой сложности. Ответ запоминает и сложность: до конца дня — она.
(() => {
  const U = window.CasualUtil || {};
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const read = U.read || ((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } });
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const T = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t);
  const lang = () => (window.CasualLang && window.CasualLang.lang) || 'ru';
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const view = document.getElementById('view');
  // во весь экран (/games/full.js) развёрнут сам #view: он и прокручивается, и только он виден
  const fullOn = () => !!(window.CasualFull && window.CasualFull.on() && view.classList.contains('cf-on'));
  let fxCv = null; // холст конфетти, пока оно летит
  const TYPE = { game: 'Игра', movie: 'Фильм', series: 'Сериал', anime: 'Аниме' };
  // сложность: подписи кнопок (числа — как LEVELS в functions/_lib/game-chrono.js, сверяет tests/game-chrono.test.mjs)
  const CD = window.CasualDiff || null, DEF = 1;
  const DESC = ['4 карточки, годы далеко друг от друга, 30 с', '5 карточек, как задумано, 30 с', '6 карточек, годы ближе друг к другу, 25 с', '7 карточек, годы ещё ближе, 20 с', '8 карточек, почти год за годом, 15 с'];
  const MS = [30e3, 30e3, 25e3, 20e3, 15e3]; // время на набор, копия LEVELS[].ms из game-chrono.js (сверяет tests/game-chrono.test.mjs)
  const CASUAL_NOTE = '«Казуальный» — для тренировки: без опыта и серии, в «Неделю игр» не идёт';
  const diffName = (i) => (CD ? CD.name(i) : '');
  const ICON = {
    grip: '<svg viewBox="0 0 12 18" width="12" height="18" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg>',
    up: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10l4-4 4 4"/></svg>',
    down: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>',
    ok: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>',
    no: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
  };

  // ответ сервера — тому входу, с которым ушёл запрос: вход сменился, пока он шёл, — e.auth, ответ не применяется
  async function api(method, path, body) {
    const t = token();
    const r = await fetch('/api' + path, { method, cache: 'no-store', headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (token() !== t) { const e = new Error(''); e.auth = true; throw e; }
    if (!r.ok) { const e = new Error(d.error || 'Не получилось, попробуй ещё раз'); e.status = r.status; throw e; }
    return d;
  }

  // ---------- состояние ----------
  let S = null, order = [], covers = {}, coversKey = '', loadErr = '';
  let busy = false, loading = false, msg = '', msgCls = '', fresh = false, skew = 0, tok = token(), timer = 0, first = true, loadN = 0;
  let cur = CD ? CD.get('chrono') : DEF; // сложность, выбранная до ответа (помнится для игры в этом браузере)
  const orders = new Map(); // «день:сложность» → порядок карточек, который игрок уже расставил (вернулся на сложность — он на месте)
  const byId = (id) => S.items.find((x) => x.id === id);
  // название — на языке сайта, если есть английское; второй строкой — оригинал (по-русски — английское название)
  const name = (x) => (lang() !== 'ru' && x.en ? x.en : x.title);
  const alt = (x) => (lang() === 'ru' && x.en ? x.en : '');

  async function load(keep) {
    const my = ++loadN;
    tok = token();
    try {
      const st = await api('GET', '/games/chrono?d=' + cur);
      if (my !== loadN) return;
      if (S && S.day !== st.day) { if (!keep) msg = ''; }
      S = st;
      skew = (+S.now || Date.now()) - Date.now();
      loadErr = '';
      // порядок карточек: тот, что уже расставлен на этой сложности сегодня, иначе — как пришёл
      const ids = S.items.map((x) => x.id), key = S.day + ':' + S.diff, was = orders.get(key);
      order = was && was.length === ids.length && ids.every((id) => was.includes(id)) ? was : ids;
      orders.set(key, order);
      arm();
    } catch (e) {
      if (e.auth || my !== loadN) return; // вошёл или вышел, пока ждали: игру перечитает обработчик входа
      loadErr = e.message;
      if (S) {
        // не ответил в полночь — следующая попытка через полминуты, а не каждую секунду
        if (Date.now() + skew >= S.next) S.next = Date.now() + skew + 30e3;
        // сменить сложность не вышло — на кнопках та, чей набор на экране, и строка почему
        if (loading && !S.result) { cur = S.diff; msg = e.message; msgCls = 'err'; }
      }
    }
    loading = false;
    // итог пришёл не из «Проверить» (вошёл в аккаунт, где сегодня уже отвечали) — музыке конец, как после ответа
    if (S && (S.result || !S.live)) bgm(false);
    dropDrag();
    paint();
    loadCovers();
  }
  // набор перечитан посреди перетаскивания (вошёл или вышел в соседней вкладке): карточка остаётся на
  // своём месте. Иначе отпускание переставило бы новый список по старым номерам — и с чужим набором в порядке оказалась бы
  // карточка, которой в нём нет
  function dropDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    document.documentElement.classList.remove('cr-dragging');
  }

  // ---------- разметка ----------
  const dayText = (day) => { try { return new Date(day + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { return day; } };
  const label = () => (S.n >= 1 ? `Хронология №${S.n}` : 'Хронология дня');
  function art(x) {
    const u = covers[x.id];
    const ch = (String(name(x)).match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase();
    return `<span class="cr-art" data-t="${esc(x.type)}" data-art="${esc(x.id)}" aria-hidden="true">${esc(ch)}${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
  }
  // названия тайтлов — не подписи сайта: перевод их не трогает (translate="no")
  function textOf(x, extra = '') {
    const a = alt(x);
    return `<span class="cr-txt"><b class="cr-name" translate="no">${esc(name(x))}</b>${a ? `<span class="cr-alt" translate="no">${esc(a)}</span>` : ''}<span class="cr-type">${esc(T(TYPE[x.type] || 'Тайтл'))}</span>${extra}</span>`;
  }
  function playItem(id, k) {
    const x = byId(id), nm = name(x);
    return `<li class="cr-item" data-id="${esc(id)}">`
      + `<button type="button" class="cr-grip" aria-label="${esc(`${T('Перетащить')}: ${nm}`)}" title="${esc(T('Перетащить'))}">${ICON.grip}</button>`
      + art(x) + textOf(x)
      + `<span class="cr-move"><button type="button" class="cr-up" aria-label="${esc(T('Выше'))}"${k === 0 ? ' disabled' : ''}>${ICON.up}</button>`
      + `<button type="button" class="cr-dn" aria-label="${esc(T('Ниже'))}"${k === order.length - 1 ? ' disabled' : ''}>${ICON.down}</button></span></li>`;
  }
  function doneItem(id, k) {
    const x = byId(id), r = S.result, ok = !!r.ok[k];
    const should = ok ? '' : `<span class="cr-should">${esc(`Верное место: ${r.right.indexOf(id) + 1}`)}</span>`;
    return `<li class="cr-item done ${ok ? 'ok' : 'no'}" data-id="${esc(id)}" style="--k:${k}">`
      + `<span class="cr-mark" role="img" aria-label="${esc(T(ok ? 'На своём месте' : 'Не на своём месте'))}">${ok ? ICON.ok : ICON.no}</span>`
      + art(x) + textOf(x, should) + `<b class="cr-year">${esc(r.years[id])}</b></li>`;
  }
  const listHTML = () => (S.result ? S.result.order.map(doneItem) : order.map(playItem)).join('');
  // сложность — над карточками, пока не ответил; пока проверяем ответ или грузим набор другой сложности — закрыта
  // нажата сложность набора на экране (пока грузится другая — она)
  const shownDiff = () => (loading ? cur : S.diff);
  function diffBlock() {
    if (!CD || S.result) return '';
    const k = shownDiff();
    return `<div class="cr-diff"><p class="label">Сложность</p>${CD.html(k, DESC, { noScore: true, lock: busy || loading || S.live })}${k === 0 ? `<p class="cd-note">${esc(CASUAL_NOTE)}</p>` : ''}</div>`;
  }
  // «Во весь экран» (/games/full.js): кнопка — в строке над карточками, разворачивается весь блок игры (#view)
  const fsBtn = () => (window.CasualFull ? window.CasualFull.html('btn ghost small cr-fs') : '');
  function board() {
    const done = !!S.result, waiting = !done && !S.live;
    const head = (a, b) => `<div class="cr-hd"><span class="eyebrow"><span class="dot" aria-hidden="true"></span><span>${esc(a)}</span></span><span class="cr-date">${esc(b)}</span></div>`;
    const rule = '<p class="cr-rule" id="crRule">Расставь по году выхода: сверху — самое старое, внизу — самое новое.</p>';
    // до старта — пустые места под карточки: столько, сколько их у выбранной сложности
    if (waiting) return `<div class="cr-top">${head(label(), dayText(S.day))}${fsBtn()}</div>
      <div class="cr-empties">${rule}<div class="cr-edge" aria-hidden="true"><span>Раньше</span></div><ol class="cr-slots" aria-hidden="true">${Array.from({ length: S.size || (S.max + 1) / 2 }, (_, i) => `<li>${i + 1}</li>`).join('')}</ol><div class="cr-edge end" aria-hidden="true"><span>Позже</span></div></div>`;
    // пока идёт время — оно вверху и не уезжает при прокрутке
    const top = done
      ? `<div class="cr-top">${head('Твой порядок', `${label()} · ${dayText(S.day)}`)}${fsBtn()}</div>`
      : `<div class="cr-top cr-hud">${head(label(), diffName(S.diff))}<b class="cr-time" id="crTime" role="timer">${esc(secs(msLeft()))}</b>${fsBtn()}<div class="cr-meter" aria-hidden="true"><i id="crMeter" style="--p:${part(msLeft())}"></i></div></div>${rule}`;
    const acts = done ? (msg ? `<div class="cr-acts"><span class="cr-msg ${msgCls}" role="status">${esc(msg)}</span></div>` : '')
      : `<div class="cr-acts"><button type="button" class="btn primary cr-play" id="crGo"${busy || loading ? ' disabled' : ''}>${busy ? 'Проверяю…' : 'Проверить'}</button><span class="cr-msg ${msgCls}" role="status">${esc(msg)}</span></div>`;
    return `${top}<div class="cr-edge" aria-hidden="true"><span>Раньше</span></div>`
      + `<ol class="cr-list ${done ? 'over' : 'play'}${done && fresh && !calm() ? ' reveal' : ''}${loading ? ' wait' : ''}" id="crList"${done ? '' : ' aria-describedby="crRule"'}>${listHTML()}</ol>`
      + `<div class="cr-edge end" aria-hidden="true"><span>Позже</span></div>${acts}<p class="vh" aria-live="polite" id="crLive"></p>`;
  }
  const guestNote = () => (S.lost ? `<p class="cr-note">${esc(T('Ты ушёл со страницы, время вышло или снял экран: набор проигран, опыта нет.'))}</p>` : '');
  const secs = (ms) => `${Math.ceil(Math.max(0, ms) / 1000)} с`;
  const limit = () => S.limit || MS[S.diff] || 30e3;
  const msLeft = () => (S.ms > 0 && S.end ? Math.max(0, S.end - Date.now()) : +S.ms || 0);
  const part = (ms) => Math.min(1, ms / limit()).toFixed(3);
  // перед стартом — справа (на телефоне сразу под заголовком): сложность, «Начать» и что будет дальше
  const setup = () => `${diffBlock()}<div class="cr-start"><button type="button" class="btn primary cr-play" id="crStart"${busy || loading ? ' disabled' : ''}>${esc(T('Начать'))}</button><span class="cr-msg ${msgCls}" role="status">${esc(msg)}</span><p class="cr-fine">${esc(`На набор — ${Math.round(limit() / 1000)} с. Карточки появятся, когда нажмешь «Начать». Ушёл со страницы, свернул вкладку или сделал снимок экрана — проигрыш.`)}</p></div>`;
  // прошлые дни: счёт из очков своей сложности, сложность — в подсказке; «Казуальные» — бледнее (не в серии)
  function history() {
    const h = S.history || [];
    const streak = S.streak ? `<span class="cr-streak"><span>Дней подряд</span>: <b>${S.streak}</b></span>` : '';
    if (!h.length) return streak ? `<div class="cr-hist">${streak}</div>` : '';
    const days = h.map((x) => {
      const k = Number.isInteger(x.diff) ? x.diff : DEF, cls = [x.perfect && k !== 0 ? 'best' : '', k === 0 ? 'cas' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}" title="${esc(dayText(x.day) + (diffName(k) ? ' · ' + diffName(k) : ''))}"><span>${esc(x.n >= 1 ? '№' + x.n : dayText(x.day))}</span><b>${x.score}/${x.max || S.max}</b></li>`;
    }).join('');
    return `<div class="cr-hist"><div class="cr-hist-top"><h3 class="label">Прошлые дни</h3>${streak}</div><ul class="cr-days">${days}</ul></div>`;
  }
  function rules() {
    return `${S.live ? '' : setup()}<h2 class="cr-h">Как играть</h2>
      <ol class="cr-how">
        <li>Перетащи карточки или двигай их стрелками: сверху — самое старое, внизу — самое новое.</li>
        <li>Нажми «Начать» — карточки появятся и пойдёт время, затем «Проверить». Попытка одна, завтра — новый набор.</li>
        <li>${esc(`Очко за каждую карточку на своём месте и за каждую пару соседей в верном порядке — всего ${S.max}.`)}</li>
      </ol>${guestNote()}${history()}`;
  }
  function result() {
    const r = S.result, k = S.diff;
    const right = r.right.map((id, j) => { const x = byId(id); return `<li><b>${esc(r.years[id])}</b><span translate="no">${esc(name(x))}</span><i class="${r.ok[j] ? 'ok' : 'no'}" role="img" aria-label="${esc(T(r.ok[j] ? 'На своём месте' : 'Не на своём месте'))}">${r.ok[j] ? ICON.ok : ''}</i></li>`; }).join('');
    return `<div class="cr-score${r.perfect ? ' best' : ''}"><b class="cr-big" aria-hidden="true">${r.score}<small>/${r.max}</small></b>
        <div class="cr-score-t"><h2 id="crScore" tabindex="-1">${esc(`Счёт: ${r.score} из ${r.max}`)}</h2><p>${esc(`На своём месте: ${r.pos} из ${r.order.length}`)}</p><p>${esc(`Соседи по порядку: ${r.pairs} из ${r.order.length - 1}`)}</p></div></div>
      ${r.perfect ? '<p class="cr-win">Без единой ошибки!</p>' : ''}
      ${diffName(k) ? `<p class="cr-lvl"><span>Сложность</span> <b>${esc(diffName(k))}</b>${k === 0 ? ' · <span>тренировка, не в рекордах</span>' : ''}</p>` : ''}
      ${guestNote()}
      <div class="cr-after"><a class="btn primary" href="/games/">Все игры Казуала</a><p class="cr-next"><span>Следующая — через</span> <b id="crNext">${esc(left())}</b></p></div>
      <div><h3 class="label">Как на самом деле</h3><ol class="cr-right">${right}</ol></div>
      ${history()}`;
  }
  function paint() {
    if (!S) {
      view.innerHTML = `<div class="cr-grid"><section class="card cr-board">${loadErr
        ? `<div class="cr-empty"><p>${esc(loadErr)}</p><button type="button" class="btn ghost small" data-retry>Попробовать ещё раз</button></div>`
        : '<p class="cr-empty">Загружаю…</p>'}</section></div>`;
      return;
    }
    if (first && !calm()) {
      document.documentElement.classList.add('intro');
      setTimeout(() => document.documentElement.classList.remove('intro'), 1400);
    }
    first = false;
    // кнопка сложности была в фокусе (выбирали с клавиатуры) — после перерисовки фокус на нажатой
    const a = document.activeElement, dk = a && view.contains(a) && a.dataset && a.dataset.diff != null;
    view.innerHTML = `<div class="cr-grid${S.result ? ' done' : ''}"><section class="card cr-board">${board()}</section><aside class="card cr-side">${S.result ? result() : rules()}</aside></div>`;
    if (dk) { const b = view.querySelector(`[data-diff="${shownDiff()}"]`); if (b) b.focus({ preventScroll: true }); }
    if (fxCv && fxCv.parentNode !== document.body) view.appendChild(fxCv);
    tick();
  }
  function paintActs() {
    const st = document.getElementById('crStart');
    if (st) st.disabled = busy || loading;
    const go = document.getElementById('crGo');
    if (go) { go.disabled = busy || loading; go.textContent = T(busy ? 'Проверяю…' : 'Проверить'); }
    const m = view.querySelector('.cr-msg');
    if (m) { m.className = 'cr-msg ' + msgCls; m.textContent = msg; }
    // пока проверяем, сложность не сменить
    view.querySelectorAll('.cr-diff [data-diff]').forEach((b) => { b.disabled = S.live || ((busy || loading) && +b.dataset.diff !== shownDiff()); });
  }

  // ---------- до новой «Хронологии» ----------
  function left() {
    if (!S) return '';
    const ms = Math.max(0, S.next - (Date.now() + skew)), s = Math.floor(ms / 1000);
    const p = (v) => String(v).padStart(2, '0');
    return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
  }
  // полночь: новый набор. Тянут карточку — ещё через 5 секунд (таймер при этом идёт дальше: раньше он останавливался, и
  // новый день приходил только с «Проверить» или возвратом на вкладку)
  function tick() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!S) return;
      if (Date.now() + skew >= S.next) {
        if (drag || busy) { S.next = Date.now() + skew + 5e3; return; }
        clearInterval(timer);
        load();
        return;
      }
      const el = document.getElementById('crNext');
      if (el) el.textContent = left();
    }, 1000);
  }

  // ---------- обложки: один запрос на набор дня (день и сложность); не ответил — до следующей загрузки без них ----------
  async function loadCovers() {
    const key = S ? S.day + ':' + S.diff : '';
    if (!S || coversKey === key) { applyCovers(); return; }
    coversKey = key;
    covers = {};
    let d;
    try { d = await api('GET', '/games/chrono/covers?d=' + S.diff); } catch (e) { if (coversKey === key) coversKey = ''; return; }
    // день сменился, пока ждали (запрос ушёл до полуночи), — обложки не того набора: спросим ещё раз при следующей загрузке
    if (!S || coversKey !== key) return;
    if (d.day !== S.day) { coversKey = ''; return; }
    covers = d.covers || {};
    applyCovers();
  }
  function applyCovers() {
    view.querySelectorAll('.cr-art[data-art]').forEach((el) => {
      const u = covers[el.dataset.art];
      if (!u || el.querySelector('img')) return;
      const img = document.createElement('img');
      img.alt = ''; img.decoding = 'async'; img.loading = 'lazy'; img.src = u;
      el.appendChild(img);
    });
  }
  // картинка не загрузилась — остаётся буква
  view.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('.cr-art')) e.target.remove(); }, true);

  // ---------- перестановка ----------
  const live = (t) => { const el = document.getElementById('crLive'); if (el) el.textContent = t; };
  const say = (id) => { const x = byId(id); if (x) live(`${name(x)} — место ${order.indexOf(id) + 1} из ${order.length}`); };
  const tops = () => { const m = new Map(); view.querySelectorAll('#crList .cr-item').forEach((el) => m.set(el.dataset.id, el.getBoundingClientRect().top)); return m; };
  // карточки переезжают на новые места плавно: с того места, где были видны (FLIP)
  function renderList(was) {
    const list = document.getElementById('crList');
    if (!list) return;
    list.innerHTML = listHTML();
    if (!was || calm()) return;
    list.querySelectorAll('.cr-item').forEach((el) => {
      const a = was.get(el.dataset.id);
      if (a == null || !el.animate) return;
      const dy = a - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
  }
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); }; // звуки — /games/sound.js
  // музыка (sound.js) — с первого хода и до ответа; вкладку в фоне sound.js глушит сам
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  function move(id, dir, focus) {
    const k = order.indexOf(id), j = k + dir;
    if (k < 0 || j < 0 || j >= order.length || S.result || busy || loading) return;
    snd('tap');
    bgm(true);
    const was = tops();
    [order[k], order[j]] = [order[j], order[k]];
    renderList(was);
    const li = view.querySelector(`#crList .cr-item[data-id="${id}"]`);
    let f = li && li.querySelector(focus);
    if (f && f.disabled) f = li.querySelector(focus === '.cr-up' ? '.cr-dn' : '.cr-up');
    if (f) f.focus();
    say(id);
  }

  // перетаскивание: мышью — за любое место карточки (после сдвига на 5 px, чтобы клики по кнопкам оставались кликами),
  // пальцем — за ручку слева (на ней touch-action: none), иначе палец прокручивает страницу. Координаты — пиксели страницы:
  // при размере интерфейса не 100 % их подменяет util.js (sizeShim), делить ничего не нужно
  // Прокрутка: на странице едет окно, а во весь экран (/games/full.js) — сам блок игры (#view, overflow: auto): окно под ним
  // стоит. Откуда считать, решается в начале перетаскивания (drag.full)
  const scY = () => (drag && drag.full ? view.scrollTop : scrollY);
  const scBy = (v) => { if (drag && drag.full) view.scrollTop += v; else scrollBy(0, v); };
  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    if (!S || S.result || busy || loading || drag || (e.button !== undefined && e.button !== 0)) return;
    const li = e.target.closest('#crList .cr-item');
    if (!li) return;
    const grip = e.target.closest('.cr-grip');
    if (!grip && (e.pointerType === 'touch' || e.target.closest('button, a'))) return;
    drag = { li, id: li.dataset.id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, sy0: 0, y: e.clientY, on: false, raf: 0, full: fullOn() };
    drag.sy0 = scY();
    bgm(true);
    try { li.setPointerCapture(e.pointerId); } catch (x) {}
    if (!grip) e.preventDefault();
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.y = e.clientY;
    if (!drag.on) {
      if (Math.abs(e.clientY - drag.y0) < 5 && Math.abs(e.clientX - drag.x0) < 5) return;
      lift();
    }
    e.preventDefault();
    place();
  }, { passive: false });
  const drop = (e) => { if (drag && (!e || e.pointerId === drag.pid)) settle(); };
  view.addEventListener('pointerup', drop);
  view.addEventListener('pointercancel', drop);
  view.addEventListener('lostpointercapture', drop);
  function lift() {
    const list = drag.li.parentElement, items = [...list.children];
    drag.list = list; drag.items = items;
    drag.from = items.indexOf(drag.li); drag.to = drag.from;
    drag.boxes = items.map((el) => { const r = el.getBoundingClientRect(); return { top: r.top + scY(), h: r.height }; });
    drag.gap = items.length > 1 ? Math.max(0, drag.boxes[1].top - drag.boxes[0].top - drag.boxes[0].h) : 8;
    drag.on = true;
    drag.li.classList.add('lift');
    list.classList.add('sorting');
    document.documentElement.classList.add('cr-dragging');
    const edge = () => {
      if (!drag || !drag.on) return;
      // у края окна страница (во весь экран — блок игры) сама едет дальше
      const z = 56, v = drag.y < z ? -Math.ceil((z - drag.y) / 5) : drag.y > innerHeight - z ? Math.ceil((drag.y - innerHeight + z) / 5) : 0;
      if (v) { const was = scY(); scBy(v); if (scY() !== was) place(); }
      drag.raf = requestAnimationFrame(edge);
    };
    drag.raf = requestAnimationFrame(edge);
  }
  function place() {
    const b = drag.boxes, from = drag.from, me = b[from], last = b[b.length - 1];
    let dy = drag.y + scY() - (drag.y0 + drag.sy0);
    dy = Math.max(b[0].top - me.top - 16, Math.min(last.top + last.h - me.top - me.h + 16, dy));
    drag.li.style.transform = `translateY(${dy}px)`;
    const mid = me.top + me.h / 2 + dy;
    let to = 0;
    b.forEach((x, k) => { if (k !== from && x.top + x.h / 2 < mid) to++; });
    if (to !== drag.to) { drag.to = to; live(`${name(byId(drag.id))} — место ${to + 1} из ${order.length}`); }
    const shift = me.h + drag.gap;
    drag.items.forEach((el, k) => {
      if (k === from) return;
      const s = from < to && k > from && k <= to ? -shift : to < from && k >= to && k < from ? shift : 0;
      el.style.transform = s ? `translateY(${s}px)` : '';
    });
  }
  function settle() {
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.raf);
    document.documentElement.classList.remove('cr-dragging');
    if (!d.on) return;
    const was = tops();
    d.li.classList.remove('lift');
    d.list.classList.remove('sorting');
    if (d.to !== d.from) { order.splice(d.from, 1); order.splice(d.to, 0, d.id); }
    renderList(was);
    const g = view.querySelector(`#crList .cr-item[data-id="${d.id}"] .cr-grip`);
    if (g && document.activeElement && document.activeElement.closest && document.activeElement.closest('.cr-grip')) g.focus();
  }

  // ---------- время на набор: отсчёт ведёт сервер, здесь только показ ----------
  let tickT = null;
  const running = () => !!(S && S.live && !S.result && S.ms > 0);
  function arm() {
    clearInterval(tickT); tickT = null;
    if (S && S.ms > 0) S.end = Date.now() + S.ms;
    if (!running()) return;
    tickT = setInterval(() => {
      if (!running()) { clearInterval(tickT); tickT = null; return; }
      const left = Math.max(0, S.end - Date.now());
      const el = document.getElementById('crTime'), m = document.getElementById('crMeter');
      if (el) { el.textContent = secs(left); el.parentNode.classList.toggle('low', left <= 5000); }
      if (m) m.style.setProperty('--p', part(left));
      if (left <= 0) { clearInterval(tickT); tickT = null; S.ms = 0; msg = T('Время вышло…'); msgCls = 'err'; paintActs(); setTimeout(() => load(true), 2800); } // сервер запишет проигрыш после небольшого запаса на сеть
    }, 250);
  }
  async function start() {
    if (busy || leaving || loading || !S || S.result || S.live) return;
    busy = true; msg = ''; msgCls = '';
    paintActs();
    const my = loadN;
    try {
      const r = await api('POST', '/games/chrono/start', { diff: S.diff, day: S.day });
      if (my !== loadN) { busy = false; paint(); return; }
      S = r;
      skew = (+S.now || Date.now()) - Date.now();
      const ids = S.items.map((x) => x.id), key = S.day + ':' + S.diff, was = orders.get(key);
      order = was && was.length === ids.length && ids.every((id) => was.includes(id)) ? was : ids;
      orders.set(key, order);
      bgm(true);
      arm();
      coversKey = ''; // до «Начать» сервер обложки не отдавал — спрашиваем заново
      loadCovers();
    } catch (e) {
      busy = false;
      if (e.auth) { paint(); return; }
      if (e.status === 409) { msg = 'Наступил новый день — вот новая «Хронология».'; msgCls = ''; await load(true); return; }
      msg = e.message; msgCls = 'err'; paint();
      return;
    }
    busy = false;
    paint();
    // доска видна не целиком — её верх (время и первая карточка) к верху экрана
    const b = view.querySelector('.cr-board'), r = b.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) b.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }
  // ушёл со страницы, свернул вкладку, потерял фокус (на компьютере), снял экран — набор проигран
  let leaving = false;
  function leave() {
    if (!running()) return;
    const t = token();
    if (!t) return;
    let sent = null;
    try { sent = fetch('/api/games/chrono/leave', { method: 'POST', keepalive: true, headers: { authorization: 'Bearer ' + t } }); } catch (e) {}
    clearInterval(tickT); tickT = null;
    S.ms = 0; S.live = false; S.lost = true;
    msg = ''; msgCls = '';
    bgm(false);
    // перечитываем только после ответа: раньше сервер ещё показал бы проигранную игру живой
    leaving = true;
    paint();
    Promise.resolve(sent).catch(() => {}).then(() => { leaving = false; load(true); });
  }
  const comeBack = () => { if (S && !S.live && !S.result && !loading && !busy && !leaving) load(true); };
  const shot = (e) => { if (!running()) return; const k = String(e.key || ''); if (k === 'PrintScreen' || (k.toLowerCase() === 's' && e.shiftKey && e.metaKey)) { try { navigator.clipboard.writeText(''); } catch (x) {} leave(); } };
  addEventListener('keydown', shot);
  addEventListener('keyup', shot);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else comeBack(); });
  addEventListener('pagehide', leave);
  const touch = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  addEventListener('blur', () => { if (!touch()) leave(); }); // потеря фокуса ловит «ножницы», но только на компьютере: на телефоне фокус прыгает сам
  // текст карточек нельзя выделить и скопировать
  const guard = (e) => { const el = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement); if (running() && el && el.closest && el.closest('#crList')) e.preventDefault(); };
  for (const ev of ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(ev, guard);

  // ---------- ответ ----------
  async function check() {
    if (busy || loading || !S || S.result) return;
    busy = true; msg = ''; msgCls = '';
    paintActs();
    const my = loadN;
    try {
      // diff — сложность набора на экране: с ответом она становится сложностью дня
      const r = await api('POST', '/games/chrono', { order, day: S.day });
      if (my !== loadN) { busy = false; paint(); return; } // пока ждали, игру перечитали (вход сменился) — ответ не про неё
      S = r;
      fresh = !r.again;
      if (r.again) { msg = 'Сегодня ты уже отвечал — вот твой итог.'; msgCls = ''; }
    } catch (e) {
      busy = false;
      if (e.auth) { paint(); return; } // вошёл или вышел, пока ждали: игру перечитает обработчик входа
      // наступил новый день (часы на устройстве отстают): сразу показываем новый набор
      if (e.status === 409) { msg = 'Наступил новый день — вот новая «Хронология».'; msgCls = ''; await load(true); return; }
      msg = e.message; msgCls = 'err';
      paintActs();
      return;
    }
    busy = false;
    paint();
    bgm(false);
    if (fresh) snd(S.result.perfect ? 'win' : S.result.score * 2 >= S.result.max ? 'good' : 'bad');
    // кнопки «Проверить» больше нет: фокус — на счёт (экранный диктор прочтёт итог), страница не прыгает
    const sc = document.getElementById('crScore');
    if (sc) {
      sc.focus({ preventScroll: true });
      // на телефоне итог — над карточками, а «Проверить» была под ними: счёт за краем экрана — к нему
      const r = sc.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) sc.closest('.cr-side').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    }
    if (fresh && S.result.perfect) celebrate();
    fresh = false;
  }
  function celebrate() {
    if (calm() || !U.confetti) return;
    const box = view.querySelector('.cr-board') || view, r = box.getBoundingClientRect();
    const cv = document.createElement('canvas');
    cv.className = 'cr-fx';
    cv.setAttribute('aria-hidden', 'true');
    // во весь экран виден только блок игры (и всё, что в нём): холст — в него; paint() перерисовывает блок — вернёт холст
    fxCv = cv;
    (fullOn() ? view : document.body).appendChild(cv);
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    let stop = null;
    try { stop = U.confetti(cv, { x: r.left + r.width / 2, y: Math.min(innerHeight - 40, Math.max(40, r.top + 120)), colors: [v('--accent'), v('--good'), v('--mid'), v('--bad'), '#F2C230'].filter(Boolean), count: 160 }); } catch (e) {}
    setTimeout(() => { try { if (stop) stop(); } catch (e) {} cv.remove(); if (fxCv === cv) fxCv = null; }, 6000);
  }

  view.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const li = b.closest('#crList .cr-item'), id = li ? li.dataset.id : null;
    if (b.matches('.cr-up')) move(id, -1, '.cr-up');
    else if (b.matches('.cr-dn')) move(id, 1, '.cr-dn');
    else if (b.id === 'crGo') check();
    else if (b.id === 'crStart') start();
    else if (b.matches('[data-retry]')) { loadErr = ''; paint(); load(); }
    else if (b.dataset.diff != null) pickDiff(+b.dataset.diff);
  });
  // другая сложность до ответа: её набор дня (у каждой свой); расставленный порядок прежней сложности запомнен
  function pickDiff(k) {
    if (!S || S.result || S.live || busy || loading || drag || !Number.isInteger(k) || k === S.diff) return;
    cur = k;
    if (CD) CD.set('chrono', k);
    snd('tap');
    loading = true;
    msg = ''; msgCls = '';
    paint();
    load();
  }
  view.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('.cr-grip');
    if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    move(g.closest('.cr-item').dataset.id, e.key === 'ArrowUp' ? -1 : 1, '.cr-grip');
  });

  if (window.CasualFull) window.CasualFull.mount({ stage: view });
  // вошёл или вышел (в этой вкладке или в соседней) — набор и итог под новый вход
  document.addEventListener('casualhub:auth', () => { if (token() !== tok) load(); });
  addEventListener('storage', (e) => {
    if ((e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') && token() !== tok) load();
  });
  // вернулся на вкладку на следующий день — новый набор
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S && Date.now() + skew >= S.next && !drag) load(); });

  // заголовок по буквам — как на других страницах режимов (стили .title .ch — в index.html)
  (() => {
    const title = document.getElementById('crTitle');
    if (!title || calm()) return;
    const text = title.textContent.trim();
    let i = 0;
    title.setAttribute('aria-label', text);
    title.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="ch" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
  })();
  load();
})();
