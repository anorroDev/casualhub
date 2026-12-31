// «Биржа мнений»: рынок, портфель и сделки. Цены и все ограничения считает сервер (functions/_lib/exchange.js).
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const own = (tag, cls, text) => { const n = el(tag, cls, text); n.setAttribute('translate', 'no'); return n; }; // названия не переводятся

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

  const SVG = 'http://www.w3.org/2000/svg';
  function spark(hist) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 80 28');
    s.setAttribute('class', 'ex-spark' + (hist.length > 1 && hist[hist.length - 1] < hist[0] ? ' down' : ''));
    s.setAttribute('aria-hidden', 'true');
    if (hist.length < 2) s.style.display = 'none'; // по одной цене графика нет
    const h = hist.length > 1 ? hist : [hist[0] || 0, hist[0] || 0];
    const min = Math.min(...h), span = Math.max(...h) - min;
    const p = document.createElementNS(SVG, 'polyline');
    p.setAttribute('pathLength', '1'); // чтобы линию можно было «нарисовать»
    p.setAttribute('points', h.map((v, i) => `${(2 + (i * 76) / (h.length - 1)).toFixed(1)},${(span ? 25 - ((v - min) / span) * 22 : 14).toFixed(1)}`).join(' '));
    s.append(p);
    return s;
  }

  // id сделки держится, пока сервер не ответил: повтор после обрыва связи не купит дважды
  const RIDS = 'casualhub.exchange.rid.v1'; // в sessionStorage: переживает и перезагрузку страницы
  const pending = new Map((() => { try { return JSON.parse(sessionStorage.getItem(RIDS)) || []; } catch (e) { return []; } })());
  const keep = () => { try { sessionStorage.setItem(RIDS, JSON.stringify([...pending])); } catch (e) {} };
  const newRid = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

  async function trade(k, side, price) {
    const qty = +$('exQty').value, key = JSON.stringify([k, side, qty, price]);
    if (!pending.has(key)) { pending.set(key, newRid()); keep(); }
    const locked = [...document.querySelectorAll('.ex-list button:not([disabled])')];
    for (const b of locked) b.disabled = true;
    try {
      const d = await api('/exchange/trade', { k, side, qty, price, rid: pending.get(key) });
      pending.delete(key); keep();
      render(d);
      $('exMsg').textContent = side === 'buy' ? 'Куплено.' : 'Продано.';
    } catch (e) {
      if (e.status >= 400 && e.status < 500) { pending.delete(key); keep(); } // после 5xx или обрыва повтор идёт с тем же rid: сделка не пройдёт дважды
      await load();
      $('exMsg').textContent = e.status ? e.message : 'Не получилось. Попробуй ещё раз.';
    } finally {
      for (const b of locked) b.disabled = false; // список не перерисовался (нет связи) — кнопки снова нажимаются
    }
  }

  const cell = (label, value) => { const c = el('span', 'ex-cell'); c.append(el('small', '', label), own('b', '', value)); return c; };
  const button = (label, cls, on, off) => {
    const b = el('button', 'btn ' + cls, label);
    b.type = 'button';
    b.disabled = !!off;
    b.addEventListener('click', on);
    return b;
  };

  // число «докручивается» до нового и подпрыгивает
  function count(node, to) {
    const from = parseInt(node.textContent, 10);
    if (!Number.isFinite(from) || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = to; return; }
    const t0 = performance.now();
    node.classList.remove('bump'); void node.offsetWidth; node.classList.add('bump');
    const step = (t) => { const k = Math.min(1, (t - t0) / 500); node.textContent = Math.round(from + (to - from) * k); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // выпуск своей акции и снятие: после любого ответа страница перерисовывается целиком
  async function issue(path, body, done) {
    $('exIssueGo').disabled = true;
    try { render(await api(path, body)); $('exMsg').textContent = done; }
    catch (e) { await load(); $('exMsg').textContent = e.status ? e.message : 'Не получилось. Попробуй ещё раз.'; }
  }
  let chosen = ''; // выбранная плитка своей оценки
  $('exIssueGo').addEventListener('click', () => issue('/exchange/issue', { id: chosen }, 'Акция выпущена.'));
  const pick = (id) => {
    chosen = id;
    for (const b of $('exIssue').children) { const on = b.dataset.id === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  };
  $('exIssue').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const list = [...$('exIssue').children], i = list.indexOf(document.activeElement);
    if (!step || i < 0) return;
    e.preventDefault();
    const next = list[(i + step + list.length) % list.length];
    pick(next.dataset.id);
    next.focus();
  });

  function renderIssue(d) {
    const list = d.canIssue || [], n = d.issues || { mine: 0, max: 3 };
    $('exIssue').replaceChildren(...list.map((r) => {
      const b = window.CasualRateTile(r, { tag: 'button', uid: d.me, api });
      b.setAttribute('role', 'radio');
      b.dataset.id = r.id;
      b.addEventListener('click', () => pick(r.id));
      return b;
    }));
    pick(list.some((r) => r.id === chosen) ? chosen : list.length ? list[0].id : '');
    $('exIssue').hidden = !list.length;
    $('exIssueGo').disabled = !list.length || n.mine >= n.max;
    $('exIssueN').textContent = !list.length ? 'Нет оценок, из которых можно выпустить акцию. Открой оценку для всех в Мнении.' : `Выпущено: ${n.mine} из ${n.max}`;
  }

  function render(d) {
    renderIssue(d);
    count($('exBalance'), d.balance);
    count($('exLeft'), d.tradesLeft);
    const none = d.tradesLeft <= 0;
    $('exMine').replaceChildren(...(d.portfolio.length ? d.portfolio.map((p) => {
      const row = el('article', 'ex-row'), name = el('div', 'ex-name');
      // сколько реально придёт: прибыль не больше половины вложенного и 10 рофланов на акцию (как на сервере)
      const diff = p.price == null ? 0 : Math.min(p.price * p.qty - p.cost, Math.floor(p.cost / 2), 10 * p.qty, d.surplus);
      name.append(own('b', '', p.name), el('small', '', p.today ? 'Продать можно с завтрашнего дня' : ''));
      const gain = cell('Итог', (diff > 0 ? '+' : '') + diff);
      gain.classList.add(diff < 0 ? 'bad' : diff > 0 ? 'good' : 'flat');
      name.append(spark(p.hist));
      const price = cell('Цена', p.price == null ? '—' : p.price);
      price.classList.add('ex-price');
      row.append(name, cell('Штук', p.qty), price, gain,
        button('Продать', 'ghost', () => trade(p.k, 'sell', p.price), none || p.today || p.price == null));
      return row;
    }) : [el('p', 'ex-empty', 'Портфель пуст. Купи что-нибудь на рынке ниже.')]));
    $('exMarket').replaceChildren(...(d.market.length ? d.market.map((m) => {
      const row = el('article', 'ex-row'), name = el('div', 'ex-name');
      name.append(own('b', '', m.name), own('small', '', m.cat));
      if (m.by != null) { const who = el('small', 'ex-by'); who.append(el('span', '', 'Выпустил'), own('span', '', ' @' + m.by)); name.append(who); }
      const prev = m.hist.length > 1 ? m.hist[m.hist.length - 2] : m.price;
      const move = m.price - prev;
      const diff = cell('За день', (move > 0 ? '+' : '') + move);
      diff.classList.add(move < 0 ? 'bad' : move > 0 ? 'good' : 'flat');
      name.append(spark(m.hist));
      const price = cell('Цена', m.price);
      price.classList.add('ex-price');
      if (!m.rated && d.balance < m.price) name.append(el('small', '', 'Не хватает рофланов'));
      const buy = () => button('Купить', 'primary', () => trade(m.k, 'buy', m.price), none || d.balance < m.price);
      let acts = m.rated && !m.issuer ? el('span', 'ex-tag', 'Твоя оценка') : buy();
      if (m.issuer) { // в свою акцию можно вложиться, а можно снять её с биржи
        const two = el('span', 'ex-acts');
        two.append(acts, button('Снять', 'ghost', () => issue('/exchange/delist', { k: m.k }, 'Акция снята.')));
        acts = two;
      }
      row.append(name, cell('Оценок', m.n), price, diff, acts);
      return row;
    }) : [el('p', 'ex-empty', 'Рынок пока пуст: нужен тайтл, который открыто оценили хотя бы трое.')]));
  }

  async function load() {
    const guest = !token();
    $('exGuest').hidden = !guest;
    $('exBody').hidden = guest;
    if (guest) return;
    try { render(await api('/exchange')); $('exMsg').textContent = ''; }
    catch (e) { $('exMsg').textContent = e.message; }
  }

  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  load();
})();
