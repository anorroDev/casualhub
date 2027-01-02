/* Казуал Хаб: дополнительные фото оценки (арт, личные снимки). В оценке лежат только номера — pics: ['k3f9…'],
   сами картинки в аккаунте под ключом «<оценка>.x<номер>» (/api/photo). Обложка — по-прежнему photo оценки. */
(() => {
  'use strict';
  if (window.CasualPics) return;
  const { esc, read } = window.CasualUtil;
  const MAX = 6, SIDE = 1600, LIMIT = 900000;
  const ID = /^[a-z0-9]{6,16}$/;
  const list = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, MAX);
  const uid = () => { const u = read('ocenshik.user.v1'); return u ? u.id : ''; };
  const token = () => (read('casualhub.tokens.v1') || {})[uid()] || null;
  const path = (owner, rid, pid) => `/api/photo/${encodeURIComponent(owner)}/${encodeURIComponent(rid + '.x' + pid)}`;
  async function call(url, method = 'GET', body) {
    const t = token();
    const r = await fetch(url, { method, headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Не получилось. Попробуй ещё раз.');
    return d;
  }
  // свой номер аккаунта на сервере (в браузере лежит только номер здешнего профиля)
  const ids = new Map();
  function me() {
    const t = token();
    if (!ids.has(t)) ids.set(t, call('/api/me').then((d) => d.user.id).catch(() => { ids.delete(t); return ''; }));
    return ids.get(t);
  }
  const cache = new Map();
  async function load(owner, rid, pid) {
    const who = owner || await me();
    if (!who) return null;
    const k = path(who, rid, pid);
    if (!cache.has(k)) cache.set(k, call(k).then((d) => d.data || null).catch(() => { cache.delete(k); return null; }));
    return cache.get(k);
  }

  const css = `
  .pics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
  .pics:empty { display: none; }
  .pics-i { position: relative; width: 76px; height: 76px; }
  .pics .pics-open, .pics .pics-add { box-sizing: border-box; width: 76px; height: 76px; min-height: 0; margin: 0; padding: 0; display: grid; place-items: center; overflow: hidden; border-radius: 10px; border: 1px solid var(--line, #333); background: var(--panel-2, transparent); color: var(--ink-2, #b6bac4); font: inherit; font-size: 12px; line-height: 1.25; text-align: center; cursor: pointer; }
  .pics .pics-add { border-style: dashed; padding: 4px; }
  .pics-open img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .pics .pics-del { position: absolute; top: -6px; right: -6px; width: 24px; height: 24px; min-height: 0; margin: 0; padding: 0; border-radius: 50%; border: 1px solid var(--line, #333); background: var(--panel, #1b1e27); color: var(--ink, #f2f3f5); font-size: 12px; line-height: 1; cursor: pointer; }
  .pics-ov { position: fixed; inset: 0; z-index: 3100; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; padding: 12px; background: color-mix(in srgb, #000 88%, transparent); cursor: zoom-out; }
  .pics-ov img { max-width: 100%; max-height: 100%; border-radius: 8px; }`;
  function style() {
    if (document.getElementById('pics-css')) return;
    const st = document.createElement('style');
    st.id = 'pics-css';
    st.textContent = css;
    document.head.appendChild(st);
  }

  let big = null;
  function shut() { if (big) { big.remove(); big = null; } }
  function zoom(src) {
    shut();
    big = document.createElement('div');
    big.className = 'pics-ov';
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    big.appendChild(img);
    big.addEventListener('click', (e) => { e.stopPropagation(); shut(); });
    document.body.appendChild(big);
  }
  addEventListener('keydown', (e) => { if (big && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); } }, true);
  document.addEventListener('casualhub:auth', () => { shut(); cache.clear(); });

  const thumb = (i, del) => `<div class="pics-i" data-i="${i}"><button type="button" class="pics-open" aria-label="Открыть фото"></button>${del ? '<button type="button" class="pics-del" aria-label="Убрать фото">✕</button>' : ''}</div>`;
  function fill(box, i, src) {
    const b = box.querySelector(`.pics-i[data-i="${i}"] .pics-open`);
    if (!b) return;
    if (!src) { b.textContent = '?'; return; }
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    b.replaceChildren(img);
  }

  // картинка грузится, когда до неё долистали: в свёрнутых оценках запросов нет
  const seen = new IntersectionObserver((list_) => {
    for (const e of list_) if (e.isIntersecting) { seen.unobserve(e.target); const go = e.target.go; delete e.target.go; if (go) go(); }
  });
  // просмотр чужой или своей оценки: только картинки
  function view(box, { owner, rid, pics }) {
    const ids_ = list(pics);
    style();
    box.classList.add('pics');
    box.innerHTML = token() ? ids_.map((_, i) => thumb(i, false)).join('') : '';
    box.onclick = (e) => {
      const img = e.target.closest('.pics-open img');
      if (img) { e.stopPropagation(); zoom(img.src); }
    };
    if (!token() || !ids_.length) return;
    box.go = () => ids_.forEach((pid, i) => load(owner, rid, pid).then((d) => fill(box, i, d)));
    seen.observe(box);
  }
  // страницы пишут разметку строками: <div data-pics="номера" data-rid="оценка" data-owner="чья, пусто — моя">
  const mount = (root) => {
    if (!(root instanceof Element)) return;
    for (const el of [...(root.matches('[data-pics]') ? [root] : []), ...root.querySelectorAll('[data-pics]')]) {
      if (el.dataset.on) continue;
      el.dataset.on = '1';
      view(el, { owner: el.dataset.owner, rid: el.dataset.rid, pics: el.dataset.pics.split(',') });
    }
  };
  new MutationObserver((list_) => list_.forEach((m) => m.addedNodes.forEach(mount))).observe(document.documentElement, { childList: true, subtree: true });
  mount(document.documentElement);
  // разметка для такого блока; без входа картинок не показать
  const html = (r, owner) => {
    const p = list(r && r.pics);
    return p.length && token() ? `<div data-pics="${p.join(',')}" data-rid="${esc(r.id)}" data-owner="${esc(owner || '')}"></div>` : '';
  };

  // уменьшить до разумного размера: фото с телефона весит мегабайты
  async function shrink(file) {
    if (!/^image\//.test(file.type)) throw new Error('Нужна картинка.');
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Эту картинку не удалось открыть.'); });
    for (let side = SIDE, q = 0.85; side >= 640; side = Math.round(side * 0.8), q -= 0.06) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', q);
      if (data.length <= LIMIT) { bmp.close(); return data; }
    }
    bmp.close();
    throw new Error('Фото слишком большое.');
  }

  /* Поле формы оценки. pick — то, что выбрано в этой форме и ещё не сохранено:
     editor.value() — есть ли что сохранять, editor.save(rid) — отправить и вернуть номера для оценки. */
  function editor(box, { owner, rid, pics, say }) {
    style();
    const items = list(pics).map((pid) => ({ pid, data: '', saved: true, added: false }));
    const gone = [];
    const who = uid();
    const start = items.length;
    let adding = Promise.resolve(); // картинки ещё уменьшаются — сохранение их дождётся
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.hidden = true;
    const draw = () => {
      box.classList.add('pics');
      box.innerHTML = items.map((_, i) => thumb(i, true)).join('')
        + (items.length < MAX ? '<button type="button" class="pics-add">＋ Ещё фото</button>' : '');
      box.appendChild(input);
      items.forEach((it, i) => {
        if (it.data) fill(box, i, it.data);
        else load(owner, rid, it.pid).then((d) => { it.data = d || ''; if (items[i] === it) fill(box, i, d); });
      });
    };
    async function add(files) {
      for (const f of files) {
        if (items.length >= MAX) { say(`Дополнительных фото — не больше ${MAX}.`); break; }
        try {
          const data = await shrink(f);
          if (items.length < MAX) items.push({ pid: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), data, saved: false, added: true });
        } catch (e) { say(e.message); }
        draw();
      }
    }
    input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; adding = adding.then(() => add(f)); });
    box.onclick = (e) => {
      e.stopPropagation();
      if (e.target.closest('.pics-add')) return input.click();
      const cell = e.target.closest('.pics-i');
      if (!cell) return;
      const i = +cell.dataset.i;
      if (e.target.closest('.pics-del')) {
        const [it] = items.splice(i, 1);
        if (it.saved) gone.push(it.pid);
        return draw();
      }
      if (items[i].data) zoom(items[i].data);
    };
    draw();
    current = {
      state: () => (gone.length || items.some((x) => !x.saved) ? items.map((x) => x.pid).join() : 0),
      fresh: () => items.length - start,
      /* had — номера, что в оценке сейчас (пока форма была открыта, их могли добавить с другого устройства).
         Сперва загрузка; не дошла — ошибка, форма остаётся, выбранное не пропадает. Убранные стираются в конце */
      async save(id, had) {
        await adding;
        const keep = list(had).filter((p) => !gone.includes(p));
        const fresh = items.filter((x) => x.added && !keep.includes(x.pid));
        if (who !== uid() || !token()) return keep;
        if (keep.length + fresh.length > MAX) throw Object.assign(new Error(`Дополнительных фото — не больше ${MAX}.`), { code: 'pics' });
        for (const it of fresh) {
          if (it.saved) continue;
          try { await call('/api/photo/' + encodeURIComponent(id + '.x' + it.pid), 'PUT', { data: it.data }); }
          catch (e) { throw Object.assign(e, { code: 'pics' }); }
          it.saved = true;
          const own = await me();
          if (own) cache.set(path(own, id, it.pid), Promise.resolve(it.data));
        }
        for (const pid of gone) call('/api/photo/' + encodeURIComponent(id + '.x' + pid), 'DELETE').catch(() => {});
        return keep.concat(fresh.map((x) => x.pid));
      },
    };
    return current;
  }
  let current = null;
  window.CasualPics = Object.freeze({ MAX, list, html, view, editor, signedIn: () => !!token(), pending: () => (current ? current.state() : 0) });
})();
