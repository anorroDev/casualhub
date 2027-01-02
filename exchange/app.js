// «Биржа»: фьючерсы на рофланы. Цену, свечи, ликвидацию и выплату считает сервер (functions/_lib/futures.js).
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const own = (tag, cls, text) => { const n = el(tag, cls, text); n.setAttribute('translate', 'no'); return n; };
  const KEY = 'casualhub.futures.v1', IDLE = 10 * 60e3;
  let cfg = { sym: '', tf: 15, lev: 2, margin: 10, ...(read(KEY) || {}) };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} };

  let lost = null; // открытие позиции, на которое не пришёл ответ: { key, rid }
  async function api(path, body) {
    const r = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось. Попробуй ещё раз.'), { status: r.status });
    return d;
  }

  const canvas = $('fxChart');
  canvas.translate = false;
  let data = null, busy = false, touched = Date.now(), seq = 0;
  const money = (n) => n.toFixed(2);
  const say = (text) => { $('exMsg').textContent = text; };

  // свечи, сетка, подписи цены и времени, линии входа и ликвидации открытых позиций
  function draw() {
    if (!data || !data.candles.length) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
    const color = (n) => css.getPropertyValue(n).trim();
    const good = color('--good'), bad = color('--bad'), line = color('--line'), ink = color('--ink-3'), accent = color('--accent');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const list = data.candles, right = 62, bottom = 20, W = w - right, H = h - bottom;
    let hi = Math.max(...list.map((c) => c[2])), lo = Math.min(...list.map((c) => c[3]));
    const pad = (hi - lo) * .08 || hi * .001; hi += pad; lo -= pad;
    const y = (v) => ((hi - v) / (hi - lo)) * H;
    g.font = '11px sans-serif'; g.textBaseline = 'middle'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = hi - ((hi - lo) * i) / 4, at = Math.round(y(v)) + .5;
      g.strokeStyle = line; g.beginPath(); g.moveTo(0, at); g.lineTo(W, at); g.stroke();
      g.fillStyle = ink; g.fillText(money(v), W + 6, Math.min(H - 6, Math.max(7, at)));
    }
    const step = W / Math.max(30, list.length), body = Math.max(1, step * .68);
    const time = (s) => { const d = new Date(Date.parse(data.day + 'T00:00:00Z') + s * 1000); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(data.tf < 60 ? { second: '2-digit' } : {}) }); };
    list.forEach(([t, o, top, low, c], i) => {
      const x = i * step + step / 2, col = c >= o ? good : bad;
      g.strokeStyle = col; g.fillStyle = col;
      g.beginPath(); g.moveTo(x, y(top)); g.lineTo(x, y(low)); g.stroke();
      g.fillRect(x - body / 2, Math.min(y(o), y(c)), body, Math.max(1, Math.abs(y(o) - y(c))));
      if (i % Math.ceil(90 / step) === 0 && x < W - 30) { g.fillStyle = ink; g.textAlign = i ? 'center' : 'left'; g.fillText(time(t), i ? x : 0, H + 11); g.textAlign = 'left'; }
    });
    const mark = (v, col, label) => {
      if (v < lo || v > hi) return;
      g.strokeStyle = col; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, y(v)); g.lineTo(W, y(v)); g.stroke(); g.setLineDash([]);
      g.fillStyle = col; g.fillRect(W + 2, y(v) - 8, right - 2, 16);
      g.fillStyle = '#fff'; g.fillText(label, W + 6, y(v));
    };
    for (const p of data.positions.filter((x) => x.sym === data.sym)) { mark(p.entry, accent, money(p.entry)); mark(p.liq, bad, money(p.liq)); }
    const last = list[list.length - 1];
    mark(last[4], last[4] >= last[1] ? good : bad, money(last[4]));
  }

  const cell = (label, value, cls) => { const c = el('span', 'ex-cell'); c.append(el('small', '', label), own('b', cls || '', value)); return c; };

  function render(d) {
    data = d;
    $('exBalance').textContent = d.balance;
    document.dispatchEvent(new CustomEvent('casualhub:roflans', { detail: Number(d.balance) }));
    $('fxNew').hidden = !!d.mine;
    $('fxOwn').hidden = !d.mine;
    $('fxForm').hidden = !!d.wait;
    $('fxWait').hidden = !d.wait;
    $('fxWait').textContent = d.wait ? `Новую валюту можно выпустить через ${d.wait} дн.` : '';
    $('fxNone').hidden = !!d.pairs.length;
    $('fxBoard').hidden = $('fxOrder').hidden = !d.pairs.length;
    const pair = d.pairs.find((p) => p.sym === d.sym);
    if (pair) {
      $('fxPrice').textContent = money(pair.price);
      $('fxChange').textContent = (pair.change > 0 ? '+' : '') + pair.change + ' %';
      $('fxChange').className = pair.change < 0 ? 'dn' : 'up';
    }
    if (!$('fxLevs').children.length) {
      $('fxLevs').replaceChildren(...d.leverage.map((l) => { const b = own('button', '', '×' + l); b.type = 'button'; b.dataset.lev = l; return b; }));
      $('fxMargin').max = d.max;
      $('fxLev').max = d.maxLev;
    }
    const names = d.pairs.map((p) => p.sym + p.name).join();
    if ($('fxPairs').dataset.names !== names) {
      $('fxPairs').dataset.names = names;
      $('fxPairs').replaceChildren(...d.pairs.map((p) => { const b = own('button', '', p.name); b.type = 'button'; b.dataset.sym = p.sym; b.title = p.by ? '@' + p.by : ''; return b; }));
    }
    for (const b of $('fxPairs').children) b.setAttribute('aria-pressed', String(b.dataset.sym === d.sym));
    for (const b of $('fxTfs').children) b.setAttribute('aria-pressed', String(+b.dataset.tf === d.tf));
    for (const b of $('fxLevs').children) b.setAttribute('aria-pressed', String(+b.dataset.lev === cfg.lev));
    // позиции обновляем на месте: кнопка «Закрыть» не должна перерисовываться под пальцем каждую секунду
    const box = $('exMine'), ids = d.positions.map((p) => p.id).join();
    if (box.dataset.ids !== ids || !box.children.length) {
      box.dataset.ids = ids;
      box.replaceChildren(...(d.positions.length ? d.positions.map((p) => {
        const row = el('article', 'fx-pos'), name = el('span', 'ex-cell');
        const title = el('b', p.side > 0 ? 'up' : 'dn');
        title.append(own('span', '', p.name), ' · ', el('span', '', p.side > 0 ? 'Лонг' : 'Шорт'), own('span', '', ' ×' + p.lev));
        name.append(title, cell('Залог', p.margin));
        const btn = el('button', 'btn ghost', 'Закрыть');
        btn.type = 'button'; btn.dataset.close = p.id;
        row.append(name, cell('Вход', money(p.entry)), cell('Ликвидация', money(p.liq)), cell('Итог', ''), btn);
        return row;
      }) : [el('p', 'ex-empty', 'Открытых позиций нет.')]));
    }
    d.positions.forEach((p, i) => {
      const out = box.children[i].children[3].lastChild, diff = p.pay - p.margin;
      out.textContent = (diff > 0 ? '+' : '') + diff;
      out.className = diff < 0 ? 'dn' : diff > 0 ? 'up' : '';
    });
    for (const c of d.closed || []) say(c.liquidated ? 'Позицию ликвидировало: залог сгорел.' : `Позиция закрыта, вернулось рофланов: ${c.pay}`);
    if (d.refund) say(`Акций на Бирже больше нет. Тебе вернули рофланов: ${d.refund}`);
    draw();
  }

  async function load(poll) {
    const guest = !token();
    $('exGuest').hidden = !guest;
    $('exBody').hidden = guest;
    if (guest) return;
    const mine = ++seq;
    try { const d = await api(`/futures?sym=${encodeURIComponent(cfg.sym)}&tf=${cfg.tf}${poll === true && data ? '&poll=1' : ''}`); if (mine === seq && !busy) { lost = null; render(d); } }
    catch (e) { if (mine === seq) say(e.message); }
  }

  async function act(path, body, done) {
    if (busy) return;
    busy = true;
    seq++;
    say('');
    try {
      render(await api(path, { ...body, sym: body.sym || data?.sym || cfg.sym, tf: cfg.tf }));
      lost = null;
      if (done) say(done);
    } catch (e) { if (e.status && e.status < 500) lost = null; say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.'); }
    busy = false;
  }
  const open = (side) => {
    const margin = +$('fxMargin').value;
    if (!Number.isInteger(margin) || margin < 1 || margin > (data?.max || 200)) return say('Залог — целое число от 1 до 200');
    const lev = +$('fxLev').value;
    if (!Number.isInteger(lev) || lev < 1 || lev > (data?.maxLev || 100)) return say('Плечо — целое число от 1 до 100');
    cfg.margin = margin; cfg.lev = lev; save();
    // ответ потерялся — повтор той же ставки идёт с тем же rid, сервер вторую позицию не откроет
    const key = [data.sym, side, margin, cfg.lev].join('|');
    if (lost?.key !== key) lost = { key, rid: crypto.randomUUID() };
    act('/futures/open', { sym: data.sym, side, margin, lev: cfg.lev, rid: lost.rid }, 'Позиция открыта.');
  };
  $('fxForm').addEventListener('submit', (e) => {
    e.preventDefault();
    act('/futures/coin', { name: $('fxName').value }, 'Валюта выпущена.').then(() => { if (data?.mine) { cfg.sym = data.mine; save(); } });
  });
  const mineName = () => data?.pairs.find((p) => p.sym === data.mine)?.name || '';
  $('fxRename').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('fxNewName').value.trim();
    if (name.length < 2 || !confirm(window.CasualLang?.t?.('Переименовать валюту?') || 'Переименовать валюту?')) return;
    act('/futures/coin/rename', { name }, 'Название изменено.').then(() => { if (mineName() === name) $('fxNewName').value = ''; });
  });
  $('fxDelete').addEventListener('click', () => {
    const text = 'Удалить валюту? Все открытые позиции на неё закроются по нынешней цене. Вернуть нельзя, а новую можно выпустить не раньше чем через неделю после выпуска этой.';
    if (confirm(window.CasualLang?.t?.(text) || text)) act('/futures/coin/delete', {}, 'Валюта удалена.');
  });
  $('fxLong').addEventListener('click', () => open(1));
  $('fxShort').addEventListener('click', () => open(-1));
  $('fxMargin').value = cfg.margin;
  $('fxLev').value = cfg.lev;
  $('fxLev').addEventListener('input', () => {
    const v = +$('fxLev').value;
    if (Number.isInteger(v) && v >= 1 && v <= 100) { cfg.lev = v; save(); for (const b of $('fxLevs').children) b.setAttribute('aria-pressed', String(+b.dataset.lev === v)); }
  });
  $('exBody').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.close) return act('/futures/close', { id: b.dataset.close });
    if (b.dataset.sym) cfg.sym = b.dataset.sym;
    else if (b.dataset.tf) cfg.tf = +b.dataset.tf;
    else if (b.dataset.lev) { cfg.lev = +b.dataset.lev; $('fxLev').value = cfg.lev; }
    else return;
    save();
    load();
  });

  // раз в секунду, пока вкладка видна и человек рядом (10 минут без касаний — пауза, чтобы не слать запросы впустую)
  for (const ev of ['pointerdown', 'pointermove', 'keydown']) addEventListener(ev, () => { touched = Date.now(); }, { passive: true });
  let pending = false;
  setInterval(async () => {
    if (pending || busy || document.hidden || !token() || Date.now() - touched > IDLE) return;
    pending = true;
    await load(true);
    pending = false;
  }, 1000);
  addEventListener('resize', draw);
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  document.addEventListener('casualhub:auth', load);
  load();
})();
