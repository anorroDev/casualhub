/* Казуал Хаб: «Сайт тебя забывает» — пыль и паутина на профиле (GET /api/dust, стадии 1–5) и «Потыкать» друга.
   Подключается из friends-panel.js. Слой пыли не перехватывает нажатия (pointer-events: none). */
(() => {
  'use strict';
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const user = read('ocenshik.user.v1');
  const token = user && (read('casualhub.tokens.v1') || {})[user.id];
  if (!token) return;

  const api = async (path, body) => {
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Сервер не ответил, попробуй ещё раз.');
    return d;
  };
  let data = null;
  const friends = new Map();
  const poked = new Map(); // id -> что сказать на кнопке после нажатия

  // паутина из угла: лучи и провисающие нити
  const WEB = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M0 0L100 14M0 0L86 52M0 0L52 86M0 0L14 100M30 4Q24 12 26 16Q17 18 16 26Q12 24 4 30M58 8Q46 22 50 30Q34 32 30 50Q22 46 8 58M90 13Q70 34 76 46Q52 50 46 76Q34 70 13 90"/></svg>';

  function veil(el, stage) {
    if (!el || !stage || el.querySelector(':scope > .dust-veil')) return;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.dataset.dust = stage;
    const v = document.createElement('span');
    v.className = 'dust-veil';
    v.setAttribute('aria-hidden', 'true');
    v.innerHTML = WEB + (stage >= 3 ? WEB : '');
    el.appendChild(v);
  }

  function pokeBtn(id, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls + ' dust-poke';
    b.dataset.dustPoke = id;
    b.textContent = poked.get(id) || 'Потыкать';
    b.disabled = poked.has(id);
    return b;
  }

  function banner() {
    const top = document.querySelector('header.top');
    const home = /^\/(index\.html)?$/.test(location.pathname);
    const own = document.querySelector('#avaWrap[data-me="1"]');
    if (!top || !data.stage || !(home || own) || document.querySelector('.dust-ban')) return;
    const box = document.createElement('aside');
    box.className = 'dust-ban';
    box.innerHTML = `<p><b>Проснись: осталось дел — ${+data.stage}</b></p>
      <details><summary>Что считается</summary><ul>
        <li>Новая оценка</li><li>Тир-лист, свой или общий</li><li>Сбор лотов: создать ссылку для других или провести</li>
        <li>Провести «Царя горы»</li><li>Отгаданная загадка или победа в бинго</li><li>Доигранная партия в любой мини-игре</li><li>Заполненный альбом кадров</li>
      </ul></details>`;
    top.after(box);
  }

  function paint() {
    if (!data) return;
    banner();
    const ava = document.getElementById('avaWrap');
    if (ava && ava.dataset.uid !== undefined) {
      const f = friends.get(ava.dataset.uid);
      const stage = ava.dataset.me === '1' ? data.stage : f ? f.stage : 0;
      veil(ava, stage);
      veil(ava.closest('.hero'), stage);
      const acts = f && f.canPoke && document.querySelector('.hero-acts');
      if (acts && !acts.querySelector('.dust-poke')) acts.appendChild(pokeBtn(f.id, 'btn ghost'));
    }
    // строки друзей в окне «Друзья»
    document.querySelectorAll('.fr-row .fp-ava[data-ava]').forEach((a) => {
      const f = friends.get(a.dataset.ava);
      if (!f) return;
      veil(a, f.stage);
      const acts = f.canPoke && a.closest('.fr-row').querySelector('.fr-acts');
      if (acts && !acts.querySelector('.dust-poke')) acts.prepend(pokeBtn(f.id, 'fp-btn'));
    });
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('[data-dust-poke]');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.dustPoke;
    b.disabled = true;
    try { await api('/dust/poke', { friend: id }); poked.set(id, 'Потыкано'); }
    catch (err) { poked.set(id, err.message); }
    b.textContent = poked.get(id);
  }, true);

  api('/dust').then((d) => {
    if (!d.on) return;
    data = d;
    (d.friends || []).forEach((f) => friends.set(f.id, f));
    if (!data.stage && !(d.friends || []).some((f) => f.stage || f.canPoke)) return;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/dust.css';
    document.head.appendChild(css);
    let queued = false;
    new MutationObserver((recs) => {
      if (queued || window.CasualUtil.quiet(recs)) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; paint(); });
    }).observe(document.body, { childList: true, subtree: true });
    paint();
  }).catch(() => {});
})();
