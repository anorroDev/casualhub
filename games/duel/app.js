/* Казуал Хаб: страница «Казуалстоуна» (/games/duel/) — карточный бой с ботом. Правила — engine.js, сервер —
   functions/_lib/game-duel.js: партию с ботом ведёт сервер (start, move, finish), в тренировке без входа — сама страница.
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
  const g = { gen: 0, hero: keep('casualhub.duel.hero') || E.HEROES[0].id, diff: 1, s: null, view: null, run: null, v: 0, ver: 0, busy: false, sel: null, info: null, starting: false };
  const savedDiff = Number(keep('casualhub.duel.diff') ?? 1);
  if (E.DIFF[savedDiff]) g.diff = savedDiff;

  const fx = window.CasualFx(stage, calm);

  // ---------- картинки ----------
  const missing = new Set();
  const art = (name, mark) => `<span class="du-art du-a-${esc(name.split('_')[0])}"><i aria-hidden="true">${mark}</i>${missing.has(name) ? '' : `<img src="/art/v2/duel/${esc(name)}.webp" data-art="${esc(name)}" alt="" draggable="false">`}</span>`;
  stage.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.dataset.art) { missing.add(t.dataset.art); t.remove(); }
  }, true);
  const HERO_MARK = { dealer: '⚄', ash: '♛', archon: '⛨', blade: '⚔' };
  const mark = (c) => (c.hero ? HERO_MARK[c.hero] : c.coin ? '◎' : c.type === 'weapon' ? '⚔' : c.fx && c.fx.on === 'secret' ? '?' : c.type === 'spell' ? '✦' : '☗');

  // ---------- меню ----------
  const skills = (h) => `<div class="du-skills"><div><small>Действует всегда</small><b>${h.passive.name}</b><p>${h.passive.text}</p></div>
    <div><small>Сила героя</small><b><span class="du-gemc" title="Цена в мане">${h.power.cost}</span><span>${h.power.name}</span></b><p>${h.power.text}</p></div></div>`;
  function paintMenu() {
    const own = heroOf(g.hero);
    $('duHeroes').innerHTML = E.HEROES.map((h) => `<button type="button" class="du-pick" data-hero="${h.id}" aria-pressed="${h.id === own.id}">${art('hero_' + h.id, HERO_MARK[h.id])}<b>${h.name}</b></button>`).join('');
    $('duAbout').innerHTML = `<div class="du-about-h"><h3>${own.name}</h3><span class="du-hpv" title="Здоровье">${icon('hp')}<span>${own.hp}</span></span></div>${skills(own)}`;
    // здоровье бота, как в init движка; у всех героев оно одинаковое, поэтому известно до боя
    $('duDiffs').innerHTML = E.DIFF.map((d, i) => `<button type="button" class="du-diff" data-diff="${i}" aria-pressed="${i === g.diff}"><span>${d.name}</span><span class="du-hpv" title="Здоровье бота">${icon('hp')}<span>${Math.round(E.HEROES[0].hp * d.mult)}</span></span></button>`).join('');
    $('duDiffNote').textContent = E.DIFF[g.diff].rated ? 'Партия идёт в зачёт.' : 'Без зачёта: бот играет вполсилы.';
  }
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hero) { g.hero = b.dataset.hero; keep('casualhub.duel.hero', g.hero); snd('tap'); paintMenu(); }
    else if (b.dataset.diff) { g.diff = +b.dataset.diff; keep('casualhub.duel.diff', g.diff); snd('tap'); paintMenu(); }
    else if (b.id === 'duStart') start();
    else if (b.id === 'duLocal') local();
    // кнопки перерисованы — фокус клавиатуры остаётся на выбранной
    const again = b.dataset.hero ? `[data-hero="${g.hero}"]` : b.dataset.diff ? `[data-diff="${g.diff}"]` : '';
    if (again) menu.querySelector(again).focus({ preventScroll: true });
  });
  const decks = (hero) => (window.CasualDuelDecks ? window.CasualDuelDecks.get(hero) : undefined);
  const BAD_START = 'Не получилось начать бой. Попробуй ещё раз.';
  const RULES = 3; // та же версия, что V в functions/_lib/game-duel.js
  async function start() {
    if (g.starting) return;
    g.starting = true;
    const btn = $('duStart'), gen = g.gen;
    btn.disabled = true;
    $('duErr').textContent = '';
    $('duLocal').hidden = true;
    try {
      const d = await X.api('POST', '/games/duel/start', { diff: g.diff, hero: g.hero, cards: decks(g.hero), v: RULES });
      // чужой или обрезанный ответ (старый сервер, прокси) не должен показать игроку TypeError
      const ok = d && d.run && d.state && Array.isArray(d.state.sides) && d.state.sides.length === 2;
      if (!ok) throw new Error(BAD_START);
      if (gen === g.gen) begin(d.state, d.run, d.v);
    } catch (e) {
      $('duErr').textContent = e instanceof TypeError ? BAD_START : e.message;
      $('duLocal').hidden = false;
    }
    g.starting = false;
    btn.disabled = false;
  }
  function local() {
    const seed = 'local-' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    const foe = E.botHero(g.hero, seed);
    begin(E.init(seed, [g.hero, foe], [E.buildDeck(g.hero, seed), E.botDeck(foe, seed)], g.diff), null, 0);
  }
  function begin(s, run, v) {
    g.gen++;
    resetFx();
    g.handN = -1;
    g.pvp = null;
    mask = 0;
    Object.assign(g, { s, view: s, run: run || null, v, ver: 0, busy: false, sel: null, info: null });
    if (window.CasualDuelDecks) window.CasualDuelDecks.close(); menu.hidden = true; over.hidden = true; table.hidden = false; $('duQuit').hidden = false;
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
    resetFx();
    g.s = g.view = null; g.sel = g.info = null; g.busy = false; g.pvp = null;
    say('');
    table.hidden = true; over.hidden = true; menu.hidden = false; $('duQuit').hidden = true;
    hideTip(); arrow.hidden = true;
    paintMenu();
  }

  // ---------- стол ----------
  const legal = () => (g.s && !g.busy ? E.moves(g.s, 0) : []);
  // ходы выбранного: карты из руки, силы героя или бойца
  function movesOf(sel, list = legal()) {
    if (!sel) return [];
    return list.filter((m) => (sel.k === 'card' ? m.t === 'play' && g.s.sides[0].hand[m.i].id === sel.id && (sel.o === undefined || m.o === sel.o)
      : sel.k === 'power' ? m.t === 'power' : m.t === 'attack' && m.from === sel.id));
  }
  // короткая строка для мелкой карты: полный текст тогда в подсказке под мышью и в полосе по нажатию
  const short = (c) => (c.kw ? E.KW[c.kw].name : c.choose ? 'Выбор' : c.fx && c.fx.on ? { play: 'Выход', death: 'Напоследок', end: 'Конец хода', combo: 'Комбо', aura: 'Аура', frenzy: 'Ярость', secret: '' }[c.fx.on] : c.over ? 'Перегрузка' : '');
  // рамка лежит поверх картинки: та видна в арке
  // сила героя: эмблема, цена и название
  const powerInner = (hero) => { const pw = heroOf(hero).power; return `<img class="du-emblem" src="/art/v3/duel/power-${esc(hero)}.webp" alt="" draggable="false"><span class="du-cost">${pw.cost}</span><b>${pw.name}</b>`; };
  const cardInner = (c) => `${art(c.art, mark(c))}<span class="du-frame"></span><span class="du-cost">${c.cost}</span>
    <span class="du-name">${esc(c.name)}</span><span class="du-text">${esc(c.text)}</span><span class="du-short">${short(c)}</span>
    ${c.type === 'spell' ? `<span class="du-atk du-gem" aria-hidden="true">✦</span><span class="du-hp du-gem" aria-hidden="true">✦</span><span class="du-kind">${c.fx.on === 'secret' ? 'секрет' : 'чары'}</span>`
    : `<span class="du-atk">${c.atk}</span><span class="du-hp">${c.hp}</span>${c.type === 'weapon' ? '<span class="du-kind">оружие</span>' : ''}`}`;
  const icon = (n) => `<img class="du-ic du-ic-${n}" src="/art/v2/duel/icons/${n}.webp" alt="" draggable="false">`;
  const statuses = (m) => [m.kw === 'guard' && 'defense', m.kw === 'poison' && 'poison', m.box && 'buff', m.frozen && 'freeze'].filter(Boolean).map(icon).join('');
  const minionInner = (m) => `${art(m.art, mark(m))}<span class="du-st">${statuses(m)}</span><span class="du-name">${esc(m.name)}</span>
    <span class="du-atk">${m.atk}</span><span class="du-hp${m.hp < m.maxHp ? ' hurt' : ''}">${m.hp}</span>`;
  const handCard = (what) => (what && what.k === 'card' && g.view ? g.view.sides[0].hand.find((c) => c.id === what.id) : null);
  const bigCard = (c) => `<span class="du-card du-big">${cardInner(c)}</span>`;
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
    const html = `${art('hero_' + h.id, HERO_MARK[h.id])}<span class="du-hname">${h.name}</span><span class="du-hhp">${p.hp}</span>${p.armor ? `<span class="du-armor">${p.armor}</span>` : ''}${p.weapon ? `<span class="du-wpn">⚔ ${p.weapon.atk}/${p.weapon.hp}</span>` : ''}${p.secrets.length ? `<span class="du-sec">${'<i>?</i>'.repeat(p.secrets.length)}</span>` : ''}`;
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
    const swing = list.some((m) => m.t === 'attack' && m.from === 'h0');
    paintHero($('duMyHero'), me, t('h0') + (swing ? ' ready' : '') + (g.sel && g.sel.id === 'h0' ? ' sel' : ''));
    $('duFoeHand').innerHTML = '<i></i>'.repeat(foe.hand.length);
    $('duFoeHand').setAttribute('aria-label', 'Карт у противника: ' + foe.hand.length);
    $('duFoeInfo').textContent = `мана ${foe.mana}/${foe.max} · колода ${foe.deck.length}`;
    $('duDeck').textContent = `колода ${me.deck.length}`;
    $('duMana').innerHTML = `<b>${me.mana}/${me.max}</b><span aria-hidden="true">${Array.from({ length: me.max }, (_, i) => `<i class="${i < me.mana ? 'on' : ''}"></i>`).join('')}</span>`;
    const pw = heroOf(me.hero).power, pb = $('duPower');
    pb.innerHTML = powerInner(me.hero);
    pb.className = 'du-power' + (list.some((m) => m.t === 'power') ? ' ready' : '') + (me.used ? ' used' : '') + (g.sel && g.sel.k === 'power' ? ' sel' : '');
    $('duFoePower').innerHTML = powerInner(foe.hero);
    $('duFoePower').className = 'du-power foe' + (foe.used ? ' used' : '');
    const end = $('duEnd'), mine = !g.busy && s.side === 0 && s.winner === null;
    end.disabled = !mine || me.mull || !!me.pending;
    end.textContent = mine ? 'Конец хода' : s.winner === null ? 'Ход врага' : 'Бой окончен';
    end.classList.toggle('ready', mine && !end.disabled && !list.some((m) => m.t !== 'end'));
    paintPick();
    if (g.handN !== me.hand.length) { g.handN = me.hand.length; fit(); }
    paintBar(chosen);
  }
  const pickBox = $('duPick');
  let mask = 0; // какие стартовые карты менять
  const chooser = () => { const c = g.sel && g.sel.k === 'card' && g.sel.o === undefined && handCard(g.sel); return c && c.choose ? c : null; };
  function paintPick() {
    const me = g.view && g.view.sides[0];
    const mine = me && !g.busy && g.s && g.s.side === 0 && g.s.winner === null;
    const cardBtn = (c, act, i, off) => `<button type="button" class="du-opt${off ? ' off' : ''}" data-act="${act}" data-i="${i}"><span class="du-card du-big">${cardInner(c)}</span></button>`;
    let html = '';
    if (mine && me.mull) {
      html = `<h3>Замена карт</h3><p>Отметь, что заменить.</p><div class="du-opts">${me.hand.map((c, i) => (c.coin ? '' : cardBtn(c, 'mark', i, mask & (1 << i)))).join('')}</div>
        <button type="button" class="du-btn gold" data-act="mull">${mask ? 'Заменить' : 'Оставить все'}</button>`;
    } else if (mine && me.pending) {
      html = `<h3>Раскопка</h3><p>Возьми одну карту.</p><div class="du-opts">${me.pending.map((c, i) => cardBtn(c, 'take', i)).join('')}</div>`;
    } else if (mine && chooser()) {
      const list = legal();
      html = `<h3 translate="yes">Выбор из двух</h3><div class="du-opts">${chooser().choose.map((fx, o) => `<button type="button" class="du-btn gold" data-act="opt" data-i="${o}"${movesOf({ ...g.sel, o }, list).length ? '' : ' disabled'}>${fx.t === 'damage' ? `${fx.n} урона врагу на выбор` : `+${fx.n}/+${fx.n} этому бойцу`}</button>`).join('')}</div>
        <button type="button" class="du-btn" data-act="back">Отмена</button>`;
    }
    pickBox.hidden = !html;
    if (pickBox.__html !== html) { pickBox.innerHTML = html; pickBox.__html = html; }
  }
  pickBox.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (!b || g.busy) return;
    const i = +b.dataset.i;
    if (b.dataset.act === 'mark') { mask ^= 1 << i; snd('tap'); render(); }
    else if (b.dataset.act === 'mull') { const m = { t: 'mulligan', i: mask }; mask = 0; act(m); }
    else if (b.dataset.act === 'take') act({ t: 'pick', i });
    else if (b.dataset.act === 'back') cancel();
    else {
      g.sel = { ...g.sel, o: i };
      const own = movesOf(g.sel);
      if (own.length === 1 && own[0].to === undefined) return act(own[0]); // цель не нужна
      say('Выбери цель');
      render();
    }
  });
  // весь стол с рукой — в окне (во весь экран — в экране): размеры бойцов и карт от высоты, что оставляет CasualFull.room
  function fit() {
    if (table.hidden) return;
    hideTip();
    const room = window.CasualFull ? window.CasualFull.room(table) : innerHeight - 80, w = table.clientWidth;
    // на телефоне больше четырёх карт — в два ряда: внахлёст названий не прочесть
    const rows = w < 520 && g.view.sides[0].hand.length > 4 ? 2 : 1;
    $('duHand').classList.toggle('two', rows > 1);
    // меньше 56px бойца не разобрать: пусть лучше страница прокручивается
    const low = Math.min(56, (w - 36) / 5.3);
    let cw = Math.max(low, Math.min(0.174 * w, 118, (room - 120) / 7.3));
    for (let i = 0; i < 6; i++) {
      const hw = Math.max(Math.min(96, (w - 40) / 4), Math.min(rows > 1 ? (w - 40) / 4 : 0.23 * w, 132, (room - 120 - 5.55 * cw) / (1.334 * rows)));
      table.style.setProperty('--cwf', cw + 'px');
      table.style.setProperty('--hwf', hw + 'px');
      if (table.offsetHeight <= room) break;
      if (cw <= low) break;
      cw = Math.max(low, cw * 0.94);
    }
  }
  addEventListener('resize', fit);
  document.addEventListener('casualhub:full', () => requestAnimationFrame(fit));
  // нижняя полоса: что выбрано или что за карта, и кнопки «Сыграть» / «Отмена»
  function paintBar(chosen) {
    const bar = $('duBar'), what = g.sel || g.info;
    const d = what && describe(what);
    bar.hidden = !d || !!(drag && drag.on) || !!chooser(); // пока тащат, полоса не мешает бросить на поле
    if (bar.hidden) return;
    const free = g.sel && chosen.find((m) => m.to === undefined);
    const aimed = chosen.some((m) => m.to !== undefined);
    const c = !aimed && handCard(what); // с целью карта не показывается, чтобы не закрыть поле
    table.style.setProperty('--handh', $('duHand').offsetHeight + 'px'); // на телефоне полоса встаёт над рукой
    bar.innerHTML = `${c ? bigCard(c) : ''}<span class="du-bar-t">${d}${aimed ? '<em>Выбери цель.</em>' : ''}</span>
      ${free ? `<button type="button" class="du-btn gold" data-act="free">${g.sel.k === 'power' ? 'Применить' : aimed ? 'Без цели' : 'Сыграть'}</button>` : ''}
      <button type="button" class="du-btn" data-act="cancel">${g.sel ? 'Отмена' : 'Закрыть'}</button>`;  }
  function describe(what) {
    if (!g.view) return '';
    const [me, foe] = g.view.sides;
    if (what.k === 'power' || what.k === 'foepower') {
      const p = heroOf((what.k === 'power' ? me : foe).hero).power;
      return `<b>${p.name} · ${p.cost}</b>${p.text} Раз в ход.`;
    }
    if (what.k === 'hero') {
      const h = heroOf((what.id === 'h0' ? me : foe).hero);
      const p = what.id === 'h0' ? me : foe;
      const extra = [p.weapon && `<span>${p.weapon.name}: ${p.weapon.atk}/${p.weapon.hp}</span>`, ...(what.id === 'h0' ? p.secrets.map((c) => `<span>${c.name}: ${c.text}</span>`) : [])].filter(Boolean).join(' ');
      return `<b>${h.name}</b><span>${h.passive.name}: ${h.passive.text}</span> <span>${h.power.name}: ${h.power.text}</span> ${extra}`;
    }
    const c = me.hand.concat(me.board, foe.board, me.pending || []).find((x) => x.id === what.id);
    if (!c) return '';
    const state = [c.frozen && 'Заморожен: пропускает ход.', c.box && 'Щит цел.', c.stealth && 'Скрыт.'].filter(Boolean).map((x) => `<span>${x}</span>`).join(' ');
    return `<b>${esc(c.name)} · ${c.cost}${c.type === 'minion' ? ` · ${c.atk}/${c.hp}` : ''}</b><span>${esc(c.text) || (c.type === 'minion' ? 'Без свойств.' : '')}</span> ${state}`;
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
      const list = movesOf(g.sel);
      const m = list.find((mv) => mv.to === x.id);
      if (m) return act(m);
      // цель не подходит — выбор остаётся; сам выбранный и другой свой готовый боец выбираются как обычно
      const own = x.k === 'min' && (g.sel.id === x.id || movesOf({ k: 'min', id: x.id }).length);
      if (!own && list.some((mv) => mv.to !== undefined)) return refuse(x.el);
    }
    const sel = x.k === 'hero' && x.id === 'h0' && movesOf({ k: 'min', id: 'h0' }).length ? { k: 'min', id: 'h0' } : { k: x.k, id: x.id };
    const same = g.sel && g.sel.k === sel.k && g.sel.id === sel.id;
    const own = movesOf(sel.k === 'card' || sel.k === 'power' || sel.k === 'min' ? sel : null);
    if (same && !chooser()) {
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
    if (g.pvp && g.s && g.s.winner === null) {
      const { net, id } = g.pvp;
      // соперник мог сходить в тот же миг (409) — повторяем; не вышло — бой идёт дальше, об этом надо сказать
      net.leave(id).catch(() => net.leave(id)).catch((e) => { $('duErr').textContent = e.message; });
    }
    // бой уже решён, а итог ещё не показан (идут анимации) — сначала отправляем результат
    if (g.run && g.s && g.s.winner !== null && over.hidden) post().catch(() => {});
    toMenu();
  } });

  // ---------- нажатие и перетаскивание ----------
  let drag = null, dragged = false;
  const local2 = (x, y) => {
    const r = stage.getBoundingClientRect(), k = r.width / stage.offsetWidth || 1; // внутри zoom пиксели окна и блока разные
    return [(x - r.left) / k + stage.scrollLeft, (y - r.top) / k + stage.scrollTop];
  };
  // место узла в пикселях stage по раскладке: идущие анимации (transform) его не сдвигают
  function box(n) {
    const w = n.offsetWidth, h = n.offsetHeight;
    let x = 0, y = 0;
    for (let e = n; e && e !== stage; e = e.offsetParent) {
      x += e.offsetLeft + (e === n ? 0 : e.clientLeft);
      y += e.offsetTop + (e === n ? 0 : e.clientTop);
    }
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
  }
  function refuse(el) {
    say('Эту цель выбрать нельзя');
    el.classList.remove('shake');
    void el.offsetWidth; // чтобы тряска началась заново
    el.classList.add('shake');
  }
  // копия карты из руки летает за пальцем; точка захвата (ox, oy) остаётся под ним и при уменьшении
  const pose = (x, y, tilt, s) => `translate(${x}px, ${y}px) perspective(700px) rotateY(${tilt}deg) rotate(${tilt * 0.4}deg) scale(${s})`;
  function lift(d) {
    const home = box(d.el), [x, y] = local2(d.x, d.y), node = d.el.cloneNode(true);
    delete node.dataset.id;
    delete node.dataset.drag;
    node.className = 'du-card du-drag';
    node.style.setProperty('--hw', home.w + 'px');
    Object.assign(d, { home, ox: x - home.x, oy: y - home.y, lx: x, ghost: node });
    node.style.transformOrigin = `${d.ox}px ${d.oy}px`;
    node.style.transform = pose(home.x, home.y, 0, 1);
    $('duFx').appendChild(node);
    d.el.dataset.drag = '1';
  }
  function carry(e) {
    const d = drag, [x, y] = local2(e.clientX, e.clientY);
    const tilt = calm() ? 0 : Math.max(-22, Math.min(22, (x - d.lx) * 1.6));
    const t = thing(document.elementFromPoint(e.clientX, e.clientY));
    const aim = !!t && movesOf(d.sel).some((mv) => mv.to === t.id);
    const put = (lean) => { d.ghost.style.transform = pose(x - d.ox, y - d.oy, lean, aim ? 0.55 : 1.08); };
    d.lx = x;
    d.ghost.classList.toggle('aim', aim);
    put(tilt);
    clearTimeout(d.still);
    d.still = setTimeout(() => { if (drag === d) put(0); }, 90);
  }
  // долететь и исчезнуть
  function fly(node, to, ms, opacity) {
    if (calm() || !node.animate) { node.remove(); return Promise.resolve(); }
    const from = node.style.transform;
    node.style.transition = 'none';
    node.animate([{ transform: from, opacity: 1 }, { transform: to, opacity }], { duration: ms, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    return new Promise((r) => setTimeout(() => { node.remove(); r(); }, ms));
  }
  // обратно в руку
  function flyBack(d) {
    if (!d.ghost) return;
    fly(d.ghost, pose(d.home.x, d.home.y, 0, 1), 220, 1).then(() => { if (!drag || drag.el !== d.el) delete d.el.dataset.drag; });
  }
  // в цель, на поле или (чары без цели) вспыхнуть на месте
  function flyIn(d, m, e) {
    const card = handCard(d.sel), t = m.to !== undefined && nodeOf(m.to);
    let [px, py] = local2(e.clientX, e.clientY), s = 1.4;
    if (t) {
      ({ cx: px, cy: py } = box(t));
      s = 0.3;
    } else if (card && card.type === 'minion') {
      const last = $('duMyBoard').lastElementChild, b = box(last || $('duMyBoard'));
      px = last ? b.x + b.w * 1.5 : b.cx;
      py = b.cy;
      s = 0.55;
    }
    const x = px - d.ox - s * (d.home.w / 2 - d.ox), y = py - d.oy - s * (d.home.h / 2 - d.oy);
    return fly(d.ghost, pose(x, y, 0, s), 240, t || s < 1 ? 0.4 : 0);
  }
  function endDrag() {
    if (drag) { delete drag.el.dataset.drag; drag = null; }
    for (const n of $('duFx').querySelectorAll('.du-drag')) n.remove();
    arrow.hidden = true;
    arrow.style.display = '';
  }
  table.addEventListener('pointerdown', (e) => {
    if (e.isPrimary === false) return;
    if (drag) endDrag(); // отпускание прежнего потерялось
    dragged = false;
    const x = thing(e.target);
    if (!x || e.button > 0 || !['card', 'min', 'power', 'hero'].includes(x.k) || (x.k === 'hero' && x.id !== 'h0')) return;
    const sel = { k: x.k === 'hero' ? 'min' : x.k, id: x.id };
    if (!movesOf(sel).length) return;
    drag = { sel, x: e.clientX, y: e.clientY, on: false, el: x.el, pid: e.pointerId };
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
      drag.on = true;
      g.sel = drag.sel; g.info = null;
      hideTip();
      render();
      if (drag.sel.k === 'card') lift(drag);
    }
    if (drag.ghost) return carry(e);
    const r = drag.el.getBoundingClientRect();
    const [x1, y1] = local2(r.left + r.width / 2, r.top + r.height / 2), [x2, y2] = local2(e.clientX, e.clientY);
    const line = arrow.querySelector('line'), dot = arrow.querySelector('circle');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    dot.setAttribute('cx', x2); dot.setAttribute('cy', y2);
    arrow.hidden = false;
    arrow.style.display = 'block';
  });
  function drop(e, cancelled) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    clearTimeout(d.still);
    arrow.hidden = true;
    arrow.style.display = '';
    if (!d.on) return;
    dragged = true; // click после перетаскивания не считается
    if (cancelled) { flyBack(d); return cancel(); }
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const card = d.sel.k === 'card' && handCard(d.sel);
    // «выбор из двух»: сначала спросить, что именно
    if (card && card.choose && under && under.closest('.du-field')) { flyBack(d); g.sel = d.sel; return render(); }
    const x = thing(under), list = movesOf(d.sel);
    let m = x && (x.k === 'min' || x.k === 'hero') ? list.find((mv) => mv.to === x.id) : null;
    // брошена на бойца или героя, которого выбрать нельзя: не разыгрывать «без цели»
    const wrong = !m && x && (x.k === 'min' || x.k === 'hero') && list.some((mv) => mv.to !== undefined) && !(d.sel.k === 'min' && d.sel.id === x.id);
    if (wrong) { flyBack(d); render(); return refuse(x.el); }
    // карту без обязательной цели достаточно бросить на поле
    if (!m && d.sel.k !== 'min' && under && under.closest('.du-field')) m = list.find((mv) => mv.to === undefined);
    if (m) {
      if (d.ghost) g.fly = flyIn(d, m, e); // step() дождётся полёта и уберёт карту из руки
      return act(m);
    }
    flyBack(d);
    // карта с целью, брошенная на поле, остаётся выбранной — цель нажатием
    if (!(under && under.closest('.du-field'))) return cancel();
    render();
  }
  addEventListener('pointerup', (e) => drop(e, false));
  addEventListener('pointercancel', (e) => drop(e, true));
  table.addEventListener('click', (e) => {
    if (e.target.closest('#duBar, #duEnd')) return;
    if (dragged && e.detail) { dragged = false; return; }
    tap(thing(e.target));
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !g.sel) return;
    if (drag) { if (drag.on) dragged = true; endDrag(); } // отпущенная потом кнопка уже ничего не играет
    cancel();
  });

  // ---------- подсказка под мышью ----------
  function hideTip() { tip.hidden = true; }
  table.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || (drag && drag.on) || (g.s && g.s.winner !== null)) return; // в финале подсказка не лезет на портрет
    const x = thing(e.target);
    const d = x && describe(x);
    if (!d) return hideTip();
    const c = handCard(x);
    tip.className = 'du-tip' + (c ? ' card' : '');
    tip.innerHTML = c ? bigCard(c) : d;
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
    const { cx, cy } = box(n);
    const f = document.createElement('span');
    f.className = 'du-float ' + cls;
    f.textContent = text;
    f.style.left = cx + 'px';
    f.style.top = cy + 'px';
    $('duFx').appendChild(f);
    setTimeout(() => f.remove(), 900);
  }
  function burstAt(id, kind, opts) {
    const n = nodeOf(id);
    if (!n) return;
    const b = box(n);
    fx.burst(b.cx, b.cy, kind, opts);
  }
  // откуда летит снаряд: узел по id или готовая точка {cx, cy}
  const pointOf = (src) => (typeof src === 'object' ? src : box(nodeOf(src) || $('duLog')));
  const SHOT = { dealer: '#ffd76a', ash: '#ff6a2a', archon: '#7fb8ff', blade: '#c77dff' };
  const isHit = (e) => !!e && e.e === 'damage';
  function cast(html) {
    const c = $('duCast');
    c.innerHTML = html || '';
    c.hidden = !html;
  }
  const say = (t) => { $('duLog').textContent = t; };
  // одно событие: поправить view, показать и подождать
  // c — что уже известно о ходе: events и i, src (откуда снаряды), att (идущая атака), shots (вылетевшие)
  async function step(v, ev, gen, c) {
    const p = v.sides[ev.side];
    const who = typeof ev.to === 'string' ? v.sides[+ev.to[1]] : null;
    const find = (id) => v.sides[0].board.find((m) => m.id === id) || v.sides[1].board.find((m) => m.id === id);
    let wait = 260, after = null;
    switch (ev.e) {
      case 'play': {
        const card = ev.card;
        if (!ev.side && g.fly) { await g.fly; g.fly = null; if (gen !== g.gen) return; }
        p.hand.splice(ev.i, 1);
        p.mana -= card.cost;
        c.src = 'h' + ev.side;
        if (ev.side) {
          say('Враг разыгрывает карту');
          cast(`<span class="du-card">${cardInner(card)}</span>`);
          snd('tap', 0.7);
          await sleep(1100);
          if (gen !== g.gen) return;
          cast('');
          c.src = { cx: stage.offsetWidth / 2, cy: stage.offsetHeight * 0.45 };
        }
        if (card.type === 'minion') {
          p.board.push(Object.assign(clone(card), { maxHp: card.hp, box: card.kw === 'box', stealth: card.kw === 'stealth', frozen: false }));
          c.src = card.id;
          after = () => { const n = nodeOf(card.id); if (n) { const b = box(n); fx.burst(b.cx, b.y + b.h * 0.9, 'dust'); } };
        } else after = () => { const a = pointOf(c.src); fx.burst(a.cx, a.cy, 'magic'); };
        if (card.type === 'weapon') p.weapon = clone(card);
        snd('tap');
        break;
      }
      case 'power': p.mana -= heroOf(ev.hero).power.cost; p.used = true; c.src = 'h' + ev.side; say((ev.side ? 'Враг: ' : 'Ты: ') + heroOf(ev.hero).power.name); snd('coin', 0.7); wait = 450; break;
      case 'attack': {
        const a = find(ev.from), from = nodeOf(ev.from), to = nodeOf(ev.to);
        if (a) a.stealth = false;
        c.att = ev;
        snd('tap', 0.6);
        const lead = !ev.side && g.lead;
        if (lead && lead.from === ev.from && lead.to === ev.to) { g.lead = null; await lead.hit; return; } // рывок начат ещё при отправке хода
        if (!from || !to) return;
        const b = box(from), t = box(to);
        await fx.dash(from, t.cx - b.cx, t.cy - b.cy); // до мига удара
        return;
      }
      case 'damage': {
        const melee = !!c.att && (ev.to === c.att.to || ev.to === c.att.from);
        // весь залп вылетает сразу, с малым отставанием; урон ложится, когда долетел свой снаряд
        if (!melee && !ev.fatigue && !c.shots.has(ev)) {
          const color = SHOT[v.sides[c.by].hero] || '#c77dff';
          for (let i = c.i, k = 0; isHit(c.events[i]); i++, k++) {
            const n = nodeOf(c.events[i].to);
            if (n) c.shots.set(c.events[i], fx.shot(pointOf(c.src), box(n), color, k * 80));
          }
        }
        await c.shots.get(ev);
        if (gen !== g.gen) return;
        const m = who || find(ev.to);
        if (m) { m.hp = ev.hp; if (who) m.armor = ev.armor; if (ev.box) m.box = false; }
        const from = melee ? (ev.to === c.att.to ? c.att.from : c.att.to) : c.src;
        after = () => {
          float(ev.to, ev.box ? 'щит' : '−' + ev.n, ev.box ? 'gold' : 'bad');
          const n = nodeOf(ev.to);
          if (!n) return;
          if (ev.box) return burstAt(ev.to, 'shield');
          const b = box(n), a = pointOf(from);
          burstAt(ev.to, 'hit', { power: Math.min(1.8, 0.8 + ev.n * 0.12) });
          fx.recoil(n, b.cx - a.cx, b.cy - a.cy, ev.n);
          fx.shake(table.querySelector('.du-field'), ev.n - 1);
        };
        if (ev.fatigue) say('Колода пуста: усталость бьёт на ' + ev.n);
        else if (!melee && isHit(c.events[c.i + 1])) wait = 40;
        snd('tap', 0.5);
        break;
      }
      case 'heal': if (who) who.hp = ev.hp; if (ev.n) after = () => { float(ev.to, '+' + ev.n, 'good'); burstAt(ev.to, 'heal'); }; else wait = 0; break;
      case 'armor': if (who) who.armor = ev.armor; after = () => { float(ev.to, '+' + ev.n + ' брони', 'gold'); burstAt(ev.to, 'armor'); }; break;
      case 'buff': { const m = find(ev.to); if (m) { m.atk = ev.atk; m.hp = ev.hp; m.maxHp = Math.max(m.maxHp, ev.hp); } after = () => { float(ev.to, 'усилен', 'good'); burstAt(ev.to, 'buff'); }; break; }
      case 'shield': { const m = find(ev.to); if (m) m.box = true; after = () => burstAt(ev.to, 'shield'); wait = 100; break; }
      case 'freeze': { const m = find(ev.to); if (m) m.frozen = true; after = () => { float(ev.to, 'лёд', 'ice'); burstAt(ev.to, 'freeze'); }; break; }
      case 'summon': p.board.push(clone(ev.card)); after = () => { const n = nodeOf(ev.card.id); if (n) { const b = box(n); fx.burst(b.cx, b.y + b.h * 0.9, 'dust'); } }; break;
      case 'morph': for (const q of v.sides) { const i = q.board.findIndex((m) => m.id === ev.to); if (i >= 0) q.board[i] = clone(ev.card); } after = () => burstAt(ev.card.id, 'magic'); wait = 420; break;
      case 'bounce': burstAt(ev.id, 'magic'); p.board = p.board.filter((m) => m.id !== ev.id); break;
      case 'death': {
        const n = nodeOf(ev.id);
        c.att = null;
        if (n) { c.src = box(n); n.classList.add('dying'); burstAt(ev.id, 'ash'); }
        await sleep(320);
        if (gen !== g.gen) return;
        p.board = p.board.filter((m) => m.id !== ev.id);
        wait = 60;
        break;
      }
      case 'mulligan': p.hand = clone(ev.hand); say(ev.side ? 'Враг заменил карты' : 'Карты заменены'); wait = 250; break;
      case 'discover': say(ev.side ? 'Враг ищет карту' : 'Раскопка'); wait = 200; break;
      case 'secret': p.mana -= ev.card.cost || 0; p.played++; if (ev.i !== undefined) p.hand.splice(ev.i, 1); p.secrets.push(clone(ev.card));
        say(ev.side ? 'Враг поставил секрет' : 'Секрет поставлен'); burstAt('h' + ev.side, 'magic'); snd('tap'); wait = 500; break;
      case 'reveal': p.secrets.shift(); say('Секрет раскрыт: ' + ev.card.name); cast(`<span class="du-card">${cardInner(ev.card)}</span>`); snd('coin', 0.5);
        await sleep(1100); if (gen !== g.gen) return; cast(''); return;
      case 'silence': for (const q of v.sides) { const i = q.board.findIndex((m) => m.id === ev.to); if (i >= 0) q.board[i] = clone(ev.card); } after = () => { float(ev.to, 'немота', 'ice'); burstAt(ev.to, 'magic'); }; break;
      case 'weapon': p.weapon = clone(ev.weapon); wait = 100; break;
      case 'draw': if (c.turn === ev.side) { c.by = ev.side; c.src = 'h' + ev.side; } // начался ход: дальше бьёт уже этот герой
        if (!ev.back) p.deck.shift(); p.hand.push(clone(ev.card)); wait = 130; break;
      case 'burn': if (!ev.back) p.deck.shift(); say((ev.side ? 'У врага' : 'У тебя') + ' полная рука: карта сгорела'); { const b = box($('duLog')); fx.burst(b.cx, b.cy, 'ash'); } wait = 500; break;
    }
    render();
    if (after) after();
    if (wait) await sleep(wait);
  }
  async function play(before, after, gen) {
    const v = clone(before);
    g.view = v;
    render();
    const c = { events: after.events, i: 0, turn: after.side !== before.side ? after.side : null, by: before.side, src: 'h' + before.side, att: null, shots: new Map() };
    for (; c.i < c.events.length; c.i++) {
      await step(v, c.events[c.i], gen, c);
      if (gen !== g.gen) return false;
    }
    g.view = after;
    render();
    return true;
  }
  async function act(move) {
    if (g.busy || !g.s) return;
    if (g.pvp) return actPvp(move);
    if (g.run) return actRun(move);
    let next = E.apply(g.s, 0, move);
    if (!next) return;
    const gen = g.gen;
    g.busy = true;
    g.sel = g.info = null;
    if (move.t !== 'end') say('Твой ход'); // убрать прежнее «эту цель выбрать нельзя»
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
    settle(move, gen);
  }
  function settle(move, gen) {
    g.busy = false;
    if (move.t === 'end' && g.s.winner === null) { say('Твой ход'); snd('coin'); }
    render();
    if (g.s.winner !== null) finish(gen);
  }
  // пока сервер думает: рывок бойца или полёт карты начинаются сразу; урон, добор и ходы бота — только из ответа
  function lead(move, sel) {
    if (move.t === 'attack') {
      const from = nodeOf(move.from), to = nodeOf(move.to);
      if (!from || !to) return;
      const a = box(from), b = box(to);
      g.lead = { from: move.from, to: move.to, hit: fx.dash(from, b.cx - a.cx, b.cy - a.cy) };
    } else if (move.t === 'play' && !g.fly) { // брошенная перетаскиванием карта уже летит
      const el = $('duHand').children[move.i];
      if (!el) return;
      const r = el.getBoundingClientRect(), at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      const d = { el, x: at.clientX, y: at.clientY, sel: sel || { k: 'card', id: (g.s.sides[0].hand[move.i] || {}).id } };
      lift(d);
      g.fly = flyIn(d, move, at);
    }
  }
  // бой на зачёт: ход уходит на сервер, обратно — состояния после него и после каждого действия бота
  async function actRun(move) {
    const gen = g.gen;
    // брошенную карту прячет перетаскивание; ход не сделан — вернуть её в руку
    const unhide = () => {
      g.fly = null;
      if (g.lead) { if (g.lead.hit.cancel) g.lead.hit.cancel(); g.lead = null; }
      for (const n of $('duFx').querySelectorAll('.du-drag')) n.remove();
      for (const n of $('duHand').children) delete n.dataset.drag;
    };
    const sel = g.sel;
    g.busy = true;
    g.sel = g.info = null;
    render();
    lead(move, sel);
    let d;
    try {
      d = await X.api('POST', '/games/duel/move', { run: g.run, v: g.v, ver: g.ver, move });
      if (!d || !(d.state || (Array.isArray(d.log) && d.log.length))) throw new TypeError('bad answer');
    } catch (e) {
      if (gen !== g.gen) return;
      g.busy = false;
      unhide();
      say(e instanceof TypeError ? 'Не получилось отправить ход. Попробуй ещё раз.' : e.message);
      return render();
    }
    if (gen !== g.gen) return;
    g.ver = d.ver;
    if (move.t !== 'end') say('Твой ход'); // убрать прежнее «эту цель выбрать нельзя»
    if (d.state) { // сервер ушёл вперёд (прошлый ответ не дошёл): показать как есть
      unhide();
      g.s = g.view = d.state;
    } else {
      for (let i = 0; i < d.log.length; i++) {
        if (i) {
          say('Ход врага');
          await sleep(420);
          if (gen !== g.gen) return;
        }
        const prev = g.s;
        g.s = d.log[i];
        if (!(await play(prev, g.s, gen))) return;
      }
    }
    settle(move, gen);
  }

  // ---------- бой с другом: партию ведёт сервер, связь — pvp.js ----------
  function openPvp(d, net) {
    g.gen++;
    resetFx();
    g.handN = -1;
    mask = 0;
    Object.assign(g, { s: d.state, view: d.state, run: null, busy: false, sel: null, info: null, pvp: { id: d.id, ver: d.ver, net, chain: Promise.resolve() } });
    if (window.CasualDuelDecks) window.CasualDuelDecks.close(); menu.hidden = true; over.hidden = true; table.hidden = false; $('duQuit').hidden = false;
    for (const id of ['duFoeBoard', 'duMyBoard', 'duHand']) $(id).textContent = '';
    say(d.state.side === 0 ? 'Твой ход' : 'Ход врага');
    render();
    fit();
    snd('coin');
    if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(true);
    stage.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    if (d.state.winner !== null) finish(g.gen);
  }
  // ответы сервера проигрываются по очереди; старый и повторный ничего не меняет
  function feed(d) {
    const pvp = g.pvp, gen = g.gen;
    if (!pvp || !d || d.id !== pvp.id) return Promise.resolve();
    pvp.chain = pvp.chain.then(async () => {
      if (gen !== g.gen) return;
      if (d.status === 'off') return dropMatch(d.id, 'Этот бой уже закончен или отменён.');
      if (d.same || !d.state || d.ver <= pvp.ver) return;
      const was = g.s.side;
      g.busy = true;
      g.sel = g.info = null;
      for (const step of d.log || []) {
        if (step.ver !== pvp.ver + 1) continue;
        const prev = g.s;
        g.s = step.state;
        pvp.ver = step.ver;
        if (!(await play(prev, g.s, gen))) return;
      }
      if (d.ver > pvp.ver) { g.s = g.view = d.state; pvp.ver = d.ver; } // отстали больше, чем хранит сервер
      g.busy = false;
      if (g.s.winner === null && g.s.side !== was) { say(g.s.side === 0 ? 'Твой ход' : 'Ход врага'); if (g.s.side === 0) snd('coin'); }
      render();
      if (g.s.winner !== null) finish(gen);
    }).catch((e) => { g.busy = false; console.error('duel pvp', e); });
    return pvp.chain;
  }
  async function actPvp(move) {
    const pvp = g.pvp, gen = g.gen;
    g.busy = true;
    g.sel = g.info = null;
    render();
    try {
      const d = await pvp.net.move(pvp.id, pvp.ver, move);
      if (gen !== g.gen) return;
      g.busy = false;
      await feed(d);
      render();
    } catch (e) {
      if (gen !== g.gen) return;
      g.busy = false;
      say(e.message);
      render();
    }
  }
  function dropMatch(id, why) { // не «drop»: так уже зовётся бросок перетащенной карты
    if (!g.pvp || g.pvp.id !== id) return;
    toMenu();
    $('duErr').textContent = why;
  }
  window.CasualDuelUI = {
    hero: () => g.hero,
    card: (c) => bigCard(c),
    inner: (c) => cardInner(c),
    portrait: (h) => art('hero_' + h.id, HERO_MARK[h.id]),
    skills,
    inMenu: () => !menu.hidden || !$('duBook').hidden,
    current: () => (g.pvp && g.s && g.s.winner === null ? { id: g.pvp.id, ver: g.pvp.ver, busy: g.busy, mine: g.s.side === 0 } : null),
    open: openPvp,
    feed,
    drop: dropMatch,
  };

  // ---------- конец боя ----------
  let skip = null; // пока рушится портрет, нажатие сразу показывает итог
  stage.addEventListener('pointerdown', () => { if (skip) skip(); }, true);
  over.addEventListener('pointerdown', () => over.classList.add('skip'));
  const CRACKS = `<svg class="du-crack" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${[
    '52,44 38,30 42,18 28,2', '52,44 66,34 70,20 88,8', '52,44 70,54 86,52 100,66', '52,44 46,62 56,76 46,100', '52,44 32,52 20,68 0,72', '38,30 16,32', '70,54 68,78',
  ].map((pts) => `<polyline points="${pts}"/>`).join('')}</svg>`;
  // портрет проигравшего дрожит, трескается и разлетается
  async function explode(id, gen) {
    const node = nodeOf(id);
    let done = false;
    const skipped = new Promise((r) => { skip = () => { done = true; skip = null; r(); }; });
    const wait = (ms) => Promise.race([new Promise((r) => setTimeout(r, ms)), skipped]);
    if (node.animate) {
      node.animate(Array.from({ length: 17 }, (_, i) => ({ translate: i === 16 ? '0 0' : `${(i % 2 ? 1 : -1) * (1 + i / 2)}px ${(i % 3 - 1) * i / 4}px` })), { duration: 900 });
    }
    node.insertAdjacentHTML('beforeend', CRACKS);
    snd('tap', 0.5);
    await wait(900);
    if (gen !== g.gen) return;
    if (!done) {
      fx.shatter(box(node), node.querySelector('img'));
      node.style.visibility = 'hidden';
      fx.shake(table.querySelector('.du-field'), 8);
      await wait(1000);
    }
    skip = null;
  }
  function resetFx() {
    if (skip) skip();
    g.fly = g.lead = null;
    fx.clear();
    endDrag();
    cast('');
    over.classList.remove('skip');
    for (const node of [$('duMyHero'), $('duFoeHero')]) {
      node.style.visibility = '';
      const crack = node.querySelector('.du-crack');
      if (crack) crack.remove();
    }
  }
  const post = () => X.api('POST', '/games/duel/finish', { run: g.run, v: g.v });
  let shownAt = 0;
  async function finish(gen) {
    const req = g.run ? post() : null; // сразу: пока идёт финал, вкладку могут закрыть
    if (req) req.catch(() => {});
    await sleep(700);
    if (gen !== g.gen) return;
    const won = g.s.winner === 0;
    hideTip();
    if (!calm()) await explode(won ? 'h1' : 'h0', gen);
    if (gen !== g.gen) return;
    const champ = heroOf(g.s.sides[g.s.winner].hero).id;
    $('duWinArt').innerHTML = art('hero_' + champ, HERO_MARK[champ]);
    over.classList.remove('skip');
    over.hidden = false;
    shownAt = Date.now();
    fx.clear(); // осколки не должны сыпаться поверх итога
    fx.rain(won);
    $('duOverTitle').textContent = won ? 'Победа' : 'Поражение';
    over.classList.toggle('lost', !won);
    $('duOverText').textContent = `${heroOf(g.s.sides[0].hero).name} против: ${heroOf(g.s.sides[1].hero).name}. Ходов: ${g.s.turn}.`;
    $('duQuit').hidden = true;
    snd(won ? 'win' : 'lose');
    $('duAgain').focus();
    send(gen, req);
  }
  async function send(gen, req) {
    const note = $('duOverNote'), retry = $('duRetry');
    retry.hidden = true;
    if (g.pvp) { note.textContent = 'Бой с другом: в «Неделю игр» не идёт.'; return; }
    if (!g.run) { note.textContent = 'Тренировка: результат не сохраняется.'; return; }
    note.textContent = 'Сохраняю результат…';
    try {
      const d = await (req || post());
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
  // нажатие, пропустившее финал, не должно тут же нажать «Новый бой»
  $('duAgain').addEventListener('click', () => { if (Date.now() - shownAt > 400) toMenu(); });

  if (window.CasualFull) window.CasualFull.mount({ stage, into: stage.querySelector('.du-top'), cls: 'du-btn' });
  paintMenu();
})();
