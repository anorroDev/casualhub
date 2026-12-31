/* Плитка своей оценки: обложка (или буква), название и балл. Её рисуют «Биржа мнений» (выбор акции) и «Приговор Васяна». */
(() => {
  const css = document.createElement('style');
  css.textContent = `
.rtile { position: relative; display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 6px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel-2, transparent); color: var(--ink); font: inherit; text-align: left; }
button.rtile { cursor: pointer; }
button.rtile:hover { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
button.rtile:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.rtile[aria-checked="true"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.rtile-pic { display: grid; place-items: center; aspect-ratio: 2 / 3; overflow: hidden; border-radius: 9px; background: color-mix(in srgb, var(--accent) 18%, var(--panel-2, #222)); font-weight: 800; font-size: 34px; color: var(--ink-2, var(--ink)); }
.rtile-pic img { width: 100%; height: 100%; object-fit: cover; }
.rtile-score { position: absolute; top: 10px; right: 10px; padding: 2px 8px; border-radius: 8px; background: var(--ink); color: var(--bg, #000); font-weight: 800; font-size: 14px; }
.rtile-name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-weight: 600; font-size: 13px; line-height: 1.25; overflow-wrap: anywhere; }
.rtile-cat { font-size: 12px; color: var(--ink-3, var(--ink-2)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 10px; max-height: calc(58 * var(--dvh, 1vh)); overflow: auto; padding: 4px; }
.rtiles[hidden] { display: none; }`;
  document.head.append(css);

  const cache = new Map(); // своё загруженное фото: берётся из аккаунта один раз
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fmt = (v) => Number(v).toLocaleString('ru-RU', { maximumFractionDigits: 1 });

  function put(box, src, adult) {
    const img = make('img', '');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    const nsfw = window.CasualUtil && window.CasualUtil.nsfw;
    if (adult && nsfw) img.setAttribute('data-nsfw', '');
    img.onerror = () => { img.remove(); };
    img.src = src;
    box.textContent = '';
    box.append(img);
  }

  // it: { id, name, total, cat, photo, mine, adult }; uid и api — чтобы достать своё загруженное фото
  window.CasualRateTile = function (it, { tag = 'div', uid, api } = {}) {
    const node = make(tag, 'rtile');
    if (tag === 'button') node.type = 'button';
    const pic = make('span', 'rtile-pic', Array.from(String(it.name || '?'))[0].toUpperCase());
    pic.translate = false;
    if (it.photo) put(pic, it.photo, it.adult);
    else if (it.mine && uid && api) {
      if (!cache.has(it.id)) cache.set(it.id, api(`/photo/${encodeURIComponent(uid)}/${encodeURIComponent(it.id)}?thumb=1`).then((d) => (d && /^data:image\//.test(d.data) ? d.data : ''), () => ''));
      cache.get(it.id).then((src) => { if (src) put(pic, src, it.adult); });
    }
    const name = make('span', 'rtile-name', it.name);
    name.translate = false;
    node.append(pic, name);
    if (it.cat) { const c = make('span', 'rtile-cat', it.cat); c.translate = false; node.append(c); }
    if (it.total != null) node.append(make('span', 'rtile-score', fmt(it.total)));
    return node;
  };
})();
