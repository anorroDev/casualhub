/* Запечатанные конверты (значок с отсчётом, блок в Мнении) и общая оценка из открытых источников в карточке */
(() => {
  const L = { uk: { h: 'год', m: 'хв' }, en: { h: 'h', m: 'min' } };
  const unit = () => L[document.documentElement.lang] || { h: 'ч', m: 'мин' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (typeof v === 'number' ? (Math.round(v * 10) / 10).toFixed(1).replace('.', document.documentElement.lang === 'en' ? '.' : ',') : '—');
  const left = (until) => { const m = Math.max(1, Math.ceil((until - Date.now()) / 6e4)); return m >= 60 ? Math.ceil(m / 60) + ' ' + unit().h : m + ' ' + unit().m; };
  const ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1.5" y="3.5" width="13" height="9" rx="1.5"/><path d="M2 4.5 8 9l6-4.5"/></svg>';
  const chip = (until) => `<span class="seal-chip" title="Конверт запечатан">${ICON}<b data-until="${+until || 0}">${left(+until)}</b></span>`;
  setInterval(() => document.querySelectorAll('b[data-until]').forEach((b) => { b.textContent = left(+b.dataset.until); }), 30e3);

  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'), t = read('casualhub.tokens.v1') || {}; return (u && t[u.id]) || ''; };
  const get = (path) => fetch('/api' + path, { headers: token() ? { authorization: 'Bearer ' + token() } : {}, cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));

  /* ---------- общая оценка ---------- */
  const KINDS = [[/аним|anime/i, 'anime'], [/манг|manga/i, 'manga'], [/сериал|series|tv show/i, 'series'], [/фильм|кино|film|movie/i, 'film'], [/игр|game/i, 'game'], [/книг|book/i, 'book']];
  const cache = new Map();
  async function publicLine(box, { catName, title, meta }) {
    const kind = (KINDS.find(([re]) => re.test(catName || '')) || [])[1];
    const name = String(title || '').trim();
    const year = (String(meta || '').match(/\b(19|20)\d\d\b/) || [''])[0];
    const key = kind && name ? [kind, name.toLowerCase(), year].join('|') : '';
    if (box.dataset.key === key) return;
    box.dataset.key = key; box.hidden = true; box.open = false;
    if (!key) return;
    if (!cache.has(key)) cache.set(key, get('/ratings/public?' + new URLSearchParams({ kind, title: name, year, id: '' })).catch(() => { cache.delete(key); return null; }));
    const d = await cache.get(key);
    if (box.dataset.key !== key || !d || typeof d.score !== 'number' || !d.sources.length) return;
    const n = d.sources.length, one = n % 10 === 1 && n % 100 !== 11, few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
    box.innerHTML = `<summary><span>Общая</span> <b>${num(d.score)}</b> · <span>${n} ${one ? 'источник' : few ? 'источника' : 'источников'}</span></summary><ul>${d.sources.map((s) =>
      `<li>${/^https:\/\//.test(s.url || '') ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" translate="no">${esc(s.name)}</a>` : `<span translate="no">${esc(s.name)}</span>`}<b>${num(s.score10)}</b><small translate="no">${esc(s.raw)}</small></li>`).join('')}</ul>`;
    box.hidden = false;
  }

  /* ---------- блок «Конверты» в Мнении ---------- */
  async function coverSrc(el, it) {
    const c = it.cover;
    if (!c) return;
    let src = c.url;
    if (!src && c.remote) {
      try {
        const r = await fetch(`/api/photo/${encodeURIComponent(it.owner.id)}/${encodeURIComponent(it.rid)}`, { headers: { authorization: 'Bearer ' + token() } });
        if (!r.ok) return;
        src = /json/.test(r.headers.get('content-type') || '') ? (await r.json()).data : URL.createObjectURL(await r.blob());
      } catch (e) { return; }
    }
    if (src) { el.src = src; el.hidden = false; }
  }
  const who = (o) => `<span translate="no">@${esc((o && (o.handle || o.username)) || '')}</span>`;
  async function sealBlock() {
    const main = document.getElementById('layout');
    if (!main || !token() || new URLSearchParams(location.search).has('pop')) return;
    let d;
    try { d = await get('/seals'); } catch (e) { return; }
    const sealed = d.sealed || [], opened = d.opened || [];
    document.getElementById('sealBox')?.remove();
    if (!sealed.length && !opened.length) return;
    const box = document.createElement('details');
    box.id = 'sealBox'; box.className = 'card seal-box'; box.open = !!sealed.length && innerWidth >= 560; // на телефоне свёрнут, чтобы сетка была на первом экране
    const row = (it, body) => `<li><img alt="" hidden><div><strong translate="no">${esc(it.title)}</strong><small><span translate="no">${esc(it.cat)}</span> · ${who(it.owner)}</small>${body}</div></li>`;
    box.innerHTML = `<summary>${ICON}<span>Конверты</span><b class="seal-count">${sealed.length || opened.length}</b></summary><ul>${sealed.map((it, i) =>
      row(it, `<div class="seal-act">${chip(it.until)}<button type="button" class="btn ghost small" data-seal="${i}">Открыть своей оценкой</button></div>`)).join('')}${opened.map((it) =>
      row(it, `${it.scandal ? '<p class="seal-scandal">СКАНДАЛ</p>' : ''}<p class="seal-res"><span>Ты</span> <b>${num(it.mine)}</b> · <span>Друг</span> <b>${num(it.theirs)}</b>${it.reward ? ` · +${+it.reward} <span>рофланов</span>` : ''}</p>`)).join('')}</ul>`;
    main.before(box);
    const imgs = box.querySelectorAll('img');
    [...sealed, ...opened].forEach((it, i) => coverSrc(imgs[i], it));
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-seal]');
      if (!b || typeof applyTake !== 'function') return;
      const i = +b.dataset.seal, it = sealed[i], src = imgs[i].getAttribute('src') || '';
      if (window.CasualPop && !window.CasualPop.mayDrop()) return window.CasualPop.open();
      applyTake({ name: it.title, catName: it.cat, ...(/^https:/.test(src) ? { photoUrl: src } : src.startsWith('data:') ? { photoFrom: src } : it.cover && it.cover.remote ? { photoFrom: { uid: it.owner.id, rid: it.rid } } : {}) }, true);
    });
  }

  const css = document.createElement('style');
  css.textContent = `.seal-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:8px;border:1px dashed var(--accent);background:var(--card,var(--bg));color:var(--ink);font-size:13px;white-space:nowrap}
.board-list details:not([open]) .seal-chip{position:absolute;top:6px;right:5px;font-size:12px}
.seal-box{margin:0 0 10px;padding:10px 14px}
.seal-box>summary{display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;min-height:32px}
.seal-count{min-width:22px;padding:0 6px;border-radius:11px;background:var(--accent);color:var(--bg);text-align:center;font-size:13px}
.seal-box ul{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:8px}
.seal-box li{display:flex;gap:12px;min-width:0;padding:10px;border-radius:14px;background:color-mix(in srgb,var(--ink) 5%,transparent)}.seal-box li>div{display:grid;gap:4px;align-content:center;min-width:0;overflow-wrap:anywhere}
.seal-box img{width:56px;height:84px;object-fit:cover;border-radius:8px}.seal-box img[hidden]{display:none}
.seal-act{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.seal-res{margin:0}
.seal-scandal{justify-self:start;margin:0;padding:2px 10px;background:var(--bad);color:var(--on-tier,#fff);font-weight:800;letter-spacing:.08em;transform:rotate(-2deg);animation:seal-in .5s ease-out}
@keyframes seal-in{from{transform:scale(1.8) rotate(-8deg);opacity:0}}
@media (prefers-reduced-motion:reduce){.seal-scandal{animation:none}}
@keyframes seal-wiggle{25%{rotate:-7deg}60%{rotate:5deg}}
@media (prefers-reduced-motion:no-preference){.seal-box[open] li{animation:m-rise .36s cubic-bezier(.2,.8,.2,1) backwards}.seal-box li:nth-child(2){animation-delay:.07s}.seal-box li:nth-child(n+3){animation-delay:.14s}
.seal-box li:hover .seal-chip,.board-list li:hover .seal-chip{animation:seal-wiggle .5s ease-in-out}.seal-count{animation:m-pop .4s cubic-bezier(.2,1.6,.4,1) .3s backwards}}
.pub-line{margin:8px 0}.pub-line>summary{cursor:pointer;min-height:28px}.pub-line ul{list-style:none;margin:6px 0 0;padding:0}
.pub-line li{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;padding:3px 0}.pub-line small{color:var(--ink-3)}`;
  document.head.append(css);
  window.CasualSeals = { chip, left, publicLine, sealBlock };
  addEventListener('load', sealBlock);
})();
