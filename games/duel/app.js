/* Казуал Хаб: страница «Казуалстоуна» (/games/duel/) — карточный бой с ботом. Правила — engine.js, сервер —
   functions/_lib/game-duel.js: start выдаёт seed и колоду, finish получает только ходы игрока и пересчитывает партию.
   Стол — на DOM. Ход движка отдаёт state.events; они проигрываются по одному на копии состояния (view), ход бота —
   действие за действием. Картинки art/v2/duel/*.webp могут отсутствовать: тогда видна заглушка из CSS. */
(() => {
  const E = window.CasualDuel, X = window.CasualPix;
  const $ = (id) => document.getElementById(id);
  const stage = $('duStage'), menu = $('duMenu'), table = $('duTable'), over = $('duOver'), tip = $('duTip'), arrow = $('duArrow');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, calm() ? ms * 0.6 : ms));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const heroOf = (id) => E.HEROES.find((h) => h.id === id) || E.HEROES[0];
  const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* без памяти */ } return null; };

  // gen меняется на каждую новую партию и сдачу: отложенные анимации старой партии после этого бросаются
  const g = { gen: 0, hero: keep('casualhub.duel.hero') || E.HEROES[0].id, diff: 1, s: null, view: null, run: null, v: 0, moves: [], busy: false, sel: null, info: null, starting: false };
  const savedDiff = Number(keep('casualhub.duel.diff') ?? 1);
  if (E.DIFF[savedDiff]) g.diff = savedDiff;

  // ---------- картинки ----------
  const missing = new Set();
  const art = (name, mark) => `<span class="du-art du-a-${esc(name.split('_')[0])}"><i aria-hidden="true">${mark}</i>${missing.has(name) ? '' : `<img src="/art/v2/duel/${esc(name)}.webp" data-art="${esc(name)}" alt="" draggable="false">`}</span>`;
  stage.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.dataset.art) { missing.add(t.dataset.art); t.remove(); }
  }, true);
  const HERO_MARK = { dealer: '⚄', ash: '♛', archon: '⛨', blade: '⚔' };
  const mark = (c) => (c.rated ? '★' : c.hero ? HERO_MARK[c.hero] : c.type === 'spell' ? '✦' : '☗');

  // ---------- меню ----------
  function paintMenu() {
    $('duHeroes').innerHTML = E.HEROES.map((h) => `<button type="button" class="du-pick" data-hero="${h.id}" aria-pressed="${h.id === g.hero}">
      ${art('hero_' + h.id, HERO_MARK[h.id])}<span class="du-pick-t"><b>${h.name}</b><em class="du-hpv">♥ ${h.hp}</em>
      <span><strong>${h.passive.name}.</strong> ${h.passive.text}</span><span><strong>${h.power.name} (${h.power.cost}).</strong> ${h.power.text}</span></span></button>`).join('');
    $('duDiffs').innerHTML = E.DIFF.map((d, i) => `<button type="button" class="du-diff" data-diff="${i}" aria-pressed="${i === g.diff}">${d.name}</button>`).join('');
    $('duDiffNote').textContent = E.DIFF[g.diff].rated ? 'Партия идёт в зачёт.' : 'Без зачёта: бот играет вполсилы.';
  }
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hero) { g.hero = b.dataset.hero; keep('casualhub.duel.hero', g.hero); snd('tap'); paintMenu(); }
    else if (b.dataset.diff) { g.diff = +b.dataset.diff; keep('casualhub.duel.diff', g.diff); snd('tap'); paintMenu(); }
    else if (b.id === 'duStart') start();
    else if (b.id === 'duLocal') local();
  });
  const BAD_START = 'Не получилось начать бой. Попробуй ещё раз.';
  async function start() {
    if (g.starting) return;
    g.starting = true;
    const btn = $('duStart'), gen = g.gen;
    btn.disabled = true;
    $('duErr').textContent = '';
    $('duLocal').hidden = true;
    try {
      const d = await X.api('POST', '/games/duel/start', { diff: g.diff, hero: g.hero });
      // чужой или обрезанный ответ (старый сервер, прокси) не должен показать игроку TypeError
      const ok = d && d.seed && Array.isArray(d.deck) && d.deck.length && d.deck.every((c) => c && Number.isFinite(c.cost) && (c.type === 'minion' || (c.type === 'spell' && c.fx)));
      if (!ok) throw new Error(BAD_START);
      if (gen === g.gen) begin(d.seed, d.hero || g.hero, d.deck, d.diff, d.run, d.v);
    } catch (e) {
      $('duErr').textContent = e instanceof TypeError ? BAD_START : e.message;
      $('duLocal').hidden = false;
    }
    g.starting = false;
    btn.disabled = false;
  }
  function local() {
    const seed = 'local-' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    begin(seed, g.hero, E.buildDeck([], g.hero, seed), g.diff, null, 0);
  }
  function begin(seed, hero, deck, diff, run, v) {
    g.gen++;
    g.handN = -1;
    const foe = E.botHero(hero, seed);
    g.s = E.init(seed, [hero, foe], [deck, E.botDeck(foe, seed)], diff);
    Object.assign(g, { view: g.s, run: run || null, v, moves: [], busy: false, sel: null, info: null });
    menu.hidden = true; over.hidden = true; table.hidden = false; $('duQuit').hidden = false;
    $('duLog').textContent = run ? 'Твой ход' : 'Тренировка без зачёта. Твой ход';
    for (const id of ['duFoeBoard', 'duMyBoard', 'duHand']) $(id).textContent = '';
    render();
    fit();
    snd('coin');
    if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(true);
    stage.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }
  function toMenu() {
    g.gen++;
    g.s = g.view = null; g.sel = g.info = null; g.busy = false;
    table.hidden = true; over.hidden = true; menu.hidden = false; $('duQuit').hidden = true;
    hideTip(); arrow.hidden = true;
    paintMenu();
  }

  // ---------- стол ----------
  const legal = () => (g.s && !g.busy ? E.moves(g.s, 0) : []);
  // ходы выбранного: карты из руки, силы героя или бойца
  function movesOf(sel, list = legal()) {
    if (!sel) return [];
    return list.filter((m) => (sel.k === 'card' ? m.t === 'play' && g.s.sides[0].hand[m.i].id === sel.id
      : sel.k === 'power' ? m.t === 'power' : m.t === 'attack' && m.from === sel.id));
  }
  // короткая строка для мелкой карты: полный текст тогда в подсказке под мышью и в полосе по нажатию
  const short = (c) => (c.kw ? E.KW[c.kw].name : c.fx && c.fx.on ? { play: 'Выход', death: 'Напоследок', end: 'Конец хода', combo: 'Комбо' }[c.fx.on] : '');
  const cardInner = (c) => `${art(c.art, mark(c))}<span class="du-cost">${c.cost}</span>
    <span class="du-name"${c.rated ? ' translate="no"' : ''}>${esc(c.name)}</span><span class="du-text">${esc(c.text)}</span><span class="du-short">${short(c)}</span>
    ${c.type === 'minion' ? `<span class="du-atk">${c.atk}</span><span class="du-hp">${c.hp}</span>` : '<span class="du-kind">чары</span>'}`;
  const minionInner = (m) => `${art(m.art, mark(m))}<span class="du-name"${m.rated ? ' translate="no"' : ''}>${esc(m.name)}</span>
    <span class="du-atk">${m.atk}</span><span class="du-hp${m.hp < m.maxHp ? ' hurt' : ''}">${m.hp}</span>`;
  // узлы живут по id: не пересоздаются, пока карта на месте, — анимации и картинки не дёргаются
  function syncList(box, list, cls, inner) {
    const old = new Map([...box.children].map((n) => [n.dataset.id, n]));
    list.forEach((c, i) => {
      let n = old.get(String(c.id));
      if (!n) {
        n = document.createElement('button');
        n.type = 'button';
        n.dataset.id = c.id;
        n.dataset.new = '1';
      } else delete n.dataset.new;
      old.delete(String(c.id));
      const html = inner(c);
      if (n.__html !== html) { n.innerHTML = html; n.__html = html; }
      n.className = cls(c) + (n.dataset.new ? ' in' : '');
      if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
    });
    for (const n of old.values()) n.remove();
  }
  function paintHero(el, p, extra) {
    const h = heroOf(p.hero);
    const html = `${art('hero_' + h.id, HERO_MARK[h.id])}<span class="du-hname">${h.name}</span><span class="du-hhp">${p.hp}</span>${p.armor ? `<span class="du-armor">${p.armor}</span>` : ''}`;
    if (el.__html !== html) { el.innerHTML = html; el.__html = html; }
    el.className = 'du-hero' + extra;
  }
  function render() {
    const s = g.view;
    if (!s) return;
    const [me, foe] = s.sides;
    const list = legal(), chosen = movesOf(g.sel, list);
    if (g.sel && !chosen.length) g.sel = null;
    const tgt = new Set(chosen.map((m) => String(m.to)));
    const t = (id) => (tgt.has(String(id)) ? ' tgt' : '');
    const minionCls = (side) => (m) => {
      const ready = side === 0 && list.some((x) => x.t === 'attack' && x.from === m.id);
      return 'du-min' + (m.kw === 'guard' ? ' guard' : '') + (m.box ? ' box' : '') + (m.stealth ? ' stealth' : '') + (m.frozen ? ' frozen' : '') + (ready ? ' ready' : '') + (g.sel && g.sel.k === 'min' && g.sel.id === m.id ? ' sel' : '') + t(m.id);
    };
    syncList($('duFoeBoard'), foe.board, minionCls(1), minionInner);
    syncList($('duMyBoard'), me.board, minionCls(0), minionInner);
    const canPlay = new Set(list.filter((m) => m.t === 'play').map((m) => g.s.sides[0].hand[m.i].id));
    syncList($('duHand'), me.hand, (c) => 'du-card' + (canPlay.has(c.id) ? ' ready' : '') + (g.sel && g.sel.k === 'card' && g.sel.id === c.id ? ' sel' : ''), cardInner);
    $('duHand').style.setProperty('--n', Math.max(2, me.hand.length));
    paintHero($('duFoeHero'), foe, t('h1'));
    paintHero($('duMyHero'), me, t('h0'));
    $('duFoeHand').innerHTML = '<i></i>'.repeat(foe.hand.length);
    $('duFoeHand').setAttribute('aria-label', 'Карт у противника: ' + foe.hand.length);
    $('duFoeInfo').textContent = `мана ${foe.mana}/${foe.max} · колода ${foe.deck.length}`;
    $('duDeck').textContent = `колода ${me.deck.length}`;
    $('duMana').innerHTML = `<b>${me.mana}/${me.max}</b><span aria-hidden="true">${Array.from({ length: me.max }, (_, i) => `<i class="${i < me.mana ? 'on' : ''}"></i>`).join('')}</span>`;
    const pw = heroOf(me.hero).power, pb = $('duPower');
    pb.innerHTML = `<span class="du-cost">${pw.cost}</span><b>${pw.name}</b>`;
    pb.className = 'du-power' + (list.some((m) => m.t === 'power') ? ' ready' : '') + (me.used ? ' used' : '') + (g.sel && g.sel.k === 'power' ? ' sel' : '');
    $('duFoePower').innerHTML = `<span class="du-cost">${heroOf(foe.hero).power.cost}</span><b>${heroOf(foe.hero).power.name}</b>`;
    $('duFoePower').className = 'du-power foe' + (foe.used ? ' used' : '');
    const end = $('duEnd'), mine = !g.busy && s.side === 0 && s.winner === null;
    end.disabled = !mine;
    end.textContent = mine ? 'Конец хода' : s.winner === null ? 'Ход врага' : 'Бой окончен';
    end.classList.toggle('ready', mine && !list.some((m) => m.t !== 'end'));
    if (g.handN !== me.hand.length) { g.handN = me.hand.length; fit(); }
    paintBar(chosen);
  }
  // весь стол с рукой — в окне (во весь экран — в экране): размеры бойцов и карт от высоты, что оставляет CasualFull.room
  function fit() {
    if (table.hidden) return;
    hideTip();
    const room = window.CasualFull ? window.CasualFull.room(table) : innerHeight - 80, w = table.clientWidth;
    // на телефоне больше четырёх карт — в два ряда: внахлёст названий не прочесть
    const rows = w < 520 && g.view.sides[0].hand.length > 4 ? 2 : 1;
    $('duHand').classList.toggle('two', rows > 1);
    let cw = Math.max(36, Math.min(0.174 * w, 118, (room - 120) / 7.3));
    for (let i = 0; i < 6; i++) {
      const hw = Math.max(52, Math.min(rows > 1 ? (w - 24) / 4 : 0.23 * w, 132, (room - 120 - 5.55 * cw) / (1.45 * rows)));
      table.style.setProperty('--cwf', cw + 'px');
      table.style.setProperty('--hwf', hw + 'px');
      if (table.offsetHeight <= room) break;
      cw *= 0.94;
    }
  }
  addEventListener('resize', fit);
  document.addEventListener('casualhub:full', () => requestAnimationFrame(fit));
  // нижняя полоса: что выбрано или что за карта, и кнопки «Сыграть» / «Отмена»
  function paintBar(chosen) {
    const bar = $('duBar'), what = g.sel || g.info;
    const d = what && describe(what);
    bar.hidden = !d || !!(drag && drag.on); // пока тащат, полоса не мешает бросить на поле
    if (!d) return;
    const free = g.sel && chosen.find((m) => m.to === undefined);
    const aimed = chosen.some((m) => m.to !== undefined);
    bar.innerHTML = `<span class="du-bar-t">${d}${aimed ? '<em>Выбери цель.</em>' : ''}</span>
      ${free ? `<button type="button" class="du-btn gold" data-act="free">${g.sel.k === 'power' ? 'Применить' : aimed ? 'Без цели' : 'Сыграть'}</button>` : ''}
      <button type="button" class="du-btn" data-act="cancel">${g.sel ? 'Отмена' : 'Закрыть'}</button>`;
    bar.style.bottom = $('duHand').offsetHeight + 6 + 'px';
  }
  function describe(what) {
    if (!g.view) return '';
    const [me, foe] = g.view.sides;
    if (what.k === 'power' || what.k === 'foepower') {
      const p = heroOf((what.k === 'power' ? me : foe).hero).power;
      return `<b>${p.name} · ${p.cost}</b>${p.text} Раз в ход.`;
    }
    if (what.k === 'hero') {
      const h = heroOf((what.id === 'h0' ? me : foe).hero);
      return `<b>${h.name}</b><span>${h.passive.name}: ${h.passive.text}</span> <span>${h.power.name}: ${h.power.text}</span>`;
    }
    const c = me.hand.concat(me.board, foe.board).find((x) => x.id === what.id);
    if (!c) return '';
    const state = [c.frozen && 'Заморожен: пропускает ход.', c.box && 'Щит цел.', c.stealth && 'Скрыт.'].filter(Boolean).map((x) => `<span>${x}</span>`).join(' ');
    return `<b${c.rated ? ' translate="no"' : ''}>${esc(c.name)} · ${c.cost}${c.type === 'minion' ? ` · ${c.atk}/${c.hp}` : ''}</b><span>${esc(c.text) || (c.type === 'minion' ? 'Без свойств.' : '')}</span> ${state}`;
  }

  // кто под указателем: { k: card|min|hero|power|foepower, id }
  function thing(el) {
    const n = el && el.closest && el.closest('.du-card, .du-min, .du-hero, .du-power');
    if (!n || !table.contains(n)) return null;
    if (n.classList.contains('du-card')) return { k: 'card', id: +n.dataset.id, el: n };
    if (n.classList.contains('du-min')) return { k: 'min', id: +n.dataset.id, el: n };
    if (n.classList.contains('du-hero')) return { k: 'hero', id: n.id === 'duMyHero' ? 'h0' : 'h1', el: n };
    return { k: n.id === 'duPower' ? 'power' : 'foepower', el: n };
  }
  function cancel() { g.sel = g.info = null; render(); }
  function tap(x) {
    hideTip();
    if (!x) return cancel();
    if (g.sel && (x.k === 'min' || x.k === 'hero')) {
      const m = movesOf(g.sel).find((mv) => mv.to === x.id);
      if (m) return act(m);
    }
    const sel = { k: x.k, id: x.id };
    const same = g.sel && g.sel.k === sel.k && g.sel.id === sel.id;
    const own = movesOf(sel.k === 'card' || sel.k === 'power' || sel.k === 'min' ? sel : null);
    if (same) {
      // второе нажатие по карте или силе без обязательной цели — сыграть
      const free = own.find((m) => m.to === undefined);
      if (free && own.length === 1) return act(free);
      return cancel();
    }
    g.sel = own.length ? sel : null;
    g.info = own.length ? null : sel;
    snd('tap');
    render();
  }
  $('duBar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'free') { const m = movesOf(g.sel).find((mv) => mv.to === undefined); if (m) act(m); }
    else cancel();
  });
  $('duEnd').addEventListener('click', () => { if (legal().length) act({ t: 'end' }); });
  $('duQuit').addEventListener('click', () => { if (!g.s || g.s.winner !== null || confirm('Сдаться и выйти из боя?')) {
    // бой уже решён, а итог ещё не показан (идут анимации) — сначала отправляем результат
    if (g.run && g.s && g.s.winner !== null && over.hidden) X.api('POST', '/games/duel/finish', { run: g.run, v: g.v, moves: g.moves }).catch(() => {});
    toMenu();
  } });

  // ---------- нажатие и перетаскивание ----------
  let drag = null, dragged = false;
  const local2 = (x, y) => {
    const r = stage.getBoundingClientRect(), k = r.width / stage.offsetWidth || 1; // внутри zoom пиксели окна и блока разные
    return [(x - r.left) / k, (y - r.top) / k];
  };
  table.addEventListener('pointerdown', (e) => {
    dragged = false;
    const x = thing(e.target);
    if (!x || e.button > 0 || !['card', 'min', 'power'].includes(x.k)) return;
    const sel = { k: x.k, id: x.id };
    if (!movesOf(sel).length) return;
    drag = { sel, x: e.clientX, y: e.clientY, on: false, el: x.el };
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
      drag.on = true;
      g.sel = drag.sel; g.info = null;
      hideTip();
      render();
    }
    const r = drag.el.getBoundingClientRect();
    const [x1, y1] = local2(r.left + r.width / 2, r.top + r.height / 2), [x2, y2] = local2(e.clientX, e.clientY);
    const line = arrow.querySelector('line'), dot = arrow.querySelector('circle');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    dot.setAttribute('cx', x2); dot.setAttribute('cy', y2);
    arrow.hidden = false;
    arrow.style.display = 'block';
  });
  function drop(e, cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    arrow.hidden = true;
    arrow.style.display = '';
    if (!d.on) return;
    dragged = true; // click после перетаскивания не считается
    if (cancelled) return cancel();
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const x = thing(under), list = movesOf(d.sel);
    let m = x && (x.k === 'min' || x.k === 'hero') ? list.find((mv) => mv.to === x.id) : null;
    // карту без обязательной цели достаточно бросить на поле
    if (!m && d.sel.k !== 'min' && under && under.closest('.du-field')) m = list.find((mv) => mv.to === undefined);
    if (m) return act(m);
    // карта с целью, брошенная на поле, остаётся выбранной — цель нажатием
    if (!(under && under.closest('.du-field'))) cancel();
  }
  addEventListener('pointerup', (e) => drop(e, false));
  addEventListener('pointercancel', (e) => drop(e, true));
  table.addEventListener('click', (e) => {
    if (e.target.closest('#duBar, #duEnd')) return;
    if (dragged && e.detail) { dragged = false; return; }
    tap(thing(e.target));
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && g.sel) cancel(); });

  // ---------- подсказка под мышью ----------
  function hideTip() { tip.hidden = true; }
  table.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || (drag && drag.on)) return;
    const x = thing(e.target);
    const d = x && describe(x);
    if (!d) return hideTip();
    tip.innerHTML = d;
    tip.hidden = false;
    const r = x.el.getBoundingClientRect();
    const [cx, top] = local2(r.left + r.width / 2, r.top), [, bottom] = local2(r.left, r.bottom);
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(stage.offsetWidth - w - 4, cx - w / 2)) + 'px';
    tip.style.top = (top - h - 8 > 0 ? top - h - 8 : bottom + 8) + 'px';
  });
  table.addEventListener('pointerleave', hideTip);

  // ---------- ходы и анимации ----------
  const nodeOf = (id) => (id === 'h0' ? $('duMyHero') : id === 'h1' ? $('duFoeHero') : table.querySelector(`.du-min[data-id="${id}"]`));
  function float(id, text, cls) {
    const n = nodeOf(id);
    if (!n) return;
    const r = n.getBoundingClientRect(), [x, y] = local2(r.left + r.width / 2, r.top + r.height / 2);
    const f = document.createElement('span');
    f.className = 'du-float ' + cls;
    f.textContent = text;
    f.style.left = x + 'px';
    f.style.top = y + 'px';
    $('duFx').appendChild(f);
    setTimeout(() => f.remove(), 900);
  }
  function lunge(from, to) {
    const a = nodeOf(from), b = nodeOf(to);
    if (!a || !b || calm() || !a.animate) return;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const [x1, y1] = local2(ra.left, ra.top), [x2, y2] = local2(rb.left, rb.top);
    a.animate([{ transform: 'none' }, { transform: `translate(${(x2 - x1) * 0.75}px, ${(y2 - y1) * 0.75}px) scale(1.08)`, zIndex: 9, offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-in' });
  }
  function cast(html) {
    const c = $('duCast');
    c.innerHTML = html || '';
    c.hidden = !html;
  }
  const say = (t) => { $('duLog').textContent = t; };
  // одно событие: поправить view, показать и подождать
  async function step(v, ev, gen) {
    const p = v.sides[ev.side];
    const who = typeof ev.to === 'string' ? v.sides[+ev.to[1]] : null;
    const find = (id) => v.sides[0].board.find((m) => m.id === id) || v.sides[1].board.find((m) => m.id === id);
    let wait = 260, after = null;
    switch (ev.e) {
      case 'play': {
        const c = ev.card;
        p.hand.splice(ev.i, 1);
        p.mana -= c.cost;
        if (ev.side) {
          say('Враг разыгрывает карту');
          cast(`<span class="du-card">${cardInner(c)}</span>`);
          snd('tap', 0.7);
          await sleep(1100);
          if (gen !== g.gen) return;
          cast('');
        }
        if (c.type === 'minion') p.board.push(Object.assign(clone(c), { maxHp: c.hp, box: c.kw === 'box', stealth: c.kw === 'stealth', frozen: false }));
        snd('tap');
        break;
      }
      case 'power': p.mana -= heroOf(ev.hero).power.cost; p.used = true; say((ev.side ? 'Враг: ' : 'Ты: ') + heroOf(ev.hero).power.name); snd('coin', 0.7); wait = 450; break;
      case 'attack': { const a = find(ev.from); lunge(ev.from, ev.to); if (a) a.stealth = false; snd('tap', 0.6); await sleep(calm() ? 250 : 260); return; }
      case 'damage': {
        const m = who || find(ev.to);
        if (m) { m.hp = ev.hp; if (who) m.armor = ev.armor; if (ev.box) m.box = false; }
        after = () => { float(ev.to, ev.box ? 'щит' : '−' + ev.n, ev.box ? 'gold' : 'bad'); const n = nodeOf(ev.to); if (n) n.classList.add('shake'); };
        if (ev.fatigue) say('Колода пуста: усталость бьёт на ' + ev.n);
        snd('tap', 0.5);
        break;
      }
      case 'heal': if (who) who.hp = ev.hp; if (ev.n) after = () => float(ev.to, '+' + ev.n, 'good'); else wait = 0; break;
      case 'armor': if (who) who.armor = ev.armor; after = () => float(ev.to, '+' + ev.n + ' брони', 'gold'); break;
      case 'buff': { const m = find(ev.to); if (m) { m.atk = ev.atk; m.hp = ev.hp; m.maxHp = Math.max(m.maxHp, ev.hp); } after = () => float(ev.to, 'усилен', 'good'); break; }
      case 'shield': { const m = find(ev.to); if (m) m.box = true; wait = 100; break; }
      case 'freeze': { const m = find(ev.to); if (m) m.frozen = true; after = () => float(ev.to, 'лёд', 'ice'); break; }
      case 'summon': p.board.push(clone(ev.card)); break;
      case 'morph': for (const q of v.sides) { const i = q.board.findIndex((m) => m.id === ev.to); if (i >= 0) q.board[i] = clone(ev.card); } wait = 420; break;
      case 'bounce': p.board = p.board.filter((m) => m.id !== ev.id); break;
      case 'death': { const n = nodeOf(ev.id); if (n) n.classList.add('dying'); await sleep(320); if (gen !== g.gen) return; p.board = p.board.filter((m) => m.id !== ev.id); wait = 60; break; }
      case 'draw': if (!ev.back) p.deck.shift(); p.hand.push(clone(ev.card)); wait = 130; break;
      case 'burn': if (!ev.back) p.deck.shift(); say((ev.side ? 'У врага' : 'У тебя') + ' полная рука: карта сгорела'); wait = 500; break;
    }
    render();
    if (after) after();
    if (wait) await sleep(wait);
  }
  async function play(before, after, gen) {
    const v = clone(before);
    g.view = v;
    render();
    for (const ev of after.events) {
      await step(v, ev, gen);
      if (gen !== g.gen) return false;
    }
    g.view = after;
    render();
    return true;
  }
  async function act(move) {
    if (g.busy || !g.s) return;
    let next = E.apply(g.s, 0, move);
    if (!next) return;
    const gen = g.gen;
    g.moves.push(move);
    g.busy = true;
    g.sel = g.info = null;
    let prev = g.s;
    g.s = next;
    if (!(await play(prev, next, gen))) return;
    while (g.s.side === 1 && g.s.winner === null) {
      say('Ход врага');
      await sleep(420);
      if (gen !== g.gen) return;
      const m = E.bot(g.s, 1);
      next = m && E.apply(g.s, 1, m);
      if (!next) break;
      prev = g.s;
      g.s = next;
      if (!(await play(prev, next, gen))) return;
    }
    g.busy = false;
    if (move.t === 'end' && g.s.winner === null) { say('Твой ход'); snd('coin'); }
    render();
    if (g.s.winner !== null) finish(gen);
  }

  // ---------- конец боя ----------
  async function finish(gen) {
    await sleep(700);
    if (gen !== g.gen) return;
    const won = g.s.winner === 0;
    hideTip();
    over.hidden = false;
    $('duOverTitle').textContent = won ? 'Победа' : 'Поражение';
    over.classList.toggle('lost', !won);
    $('duOverText').textContent = `${heroOf(g.s.sides[0].hero).name} против: ${heroOf(g.s.sides[1].hero).name}. Ходов: ${g.s.turn}.`;
    $('duQuit').hidden = true;
    snd(won ? 'win' : 'lose');
    $('duAgain').focus();
    send(gen);
  }
  async function send(gen) {
    const note = $('duOverNote'), retry = $('duRetry');
    retry.hidden = true;
    if (!g.run) { note.textContent = 'Тренировка: результат не сохраняется.'; return; }
    note.textContent = 'Сохраняю результат…';
    try {
      const d = await X.api('POST', '/games/duel/finish', { run: g.run, v: g.v, moves: g.moves });
      if (gen !== g.gen) return;
      g.run = null;
      note.textContent = E.DIFF[g.s.diff].rated ? 'Результат сохранён.' + (d && d.xp ? ' Опыт: +' + d.xp : '') : 'Уровень без зачёта.';
    } catch (e) {
      if (gen !== g.gen) return;
      note.textContent = e.message;
      retry.hidden = !!e.status && e.status < 500;
    }
  }
  $('duRetry').addEventListener('click', () => send(g.gen));
  $('duAgain').addEventListener('click', toMenu);

  if (window.CasualFull) window.CasualFull.mount({ stage, into: stage.querySelector('.du-top'), cls: 'du-btn' });
  paintMenu();
})();
