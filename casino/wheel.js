// «Колесо Васяна» (вкладка казино): 54 сектора, «верхний множитель» и четыре бонусные игры. Что выпало и сколько
// выиграно, решает сервер (functions/_lib/wheel.js) и присылает сразу весь раунд; здесь — ставки и показ.
(() => {
  const C = window.CasualCasino, $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((done) => setTimeout(done, still() ? 0 : ms));
  const snd = (name, pitch) => window.CasualSound?.play(name, pitch);
  const t = (s) => window.CasualLang?.t?.(s) || s;

  // те же числа, что в functions/_lib/wheel.js (сверяет tests/wheel.test.mjs)
  const SPOTS = { 1: 21, 2: 13, 5: 7, 10: 4, coin: 4, yarn: 2, hunt: 2, wild: 1 };
  const WILD = [25, 25, 'x2', 30, 20, 40, 20, 50, 'x3', 20, 20, 70, 25, 30, 25, 40];
  const KEYS = ['1', '2', '5', '10', 'coin', 'yarn', 'hunt', 'wild'];
  const SEGMENTS = KEYS.flatMap((k) => Array.from({ length: SPOTS[k] }, (_, i) => ({ k, at: (i + 0.5) / SPOTS[k] })))
    .sort((a, b) => a.at - b.at || KEYS.indexOf(a.k) - KEYS.indexOf(b.k)).map((x) => x.k);
  const NAMES = { coin: 'Миска или огурец', yarn: 'Клубок', hunt: 'Рыбный улов', wild: 'Васян-Тайм' };
  const COLORS = { 1: '#3b5bbd', 2: '#c98a12', 5: '#7d46b8', 10: '#1f8a5b', coin: '#c0392b', yarn: '#d1457f', hunt: '#0f7f96', wild: '#1b1b22' };
  const ART = '/art/v3/casino/';
  const img = (cls, name) => { const n = el('img', cls); n.src = ART + name + '.webp'; n.alt = ''; n.decoding = 'async'; return n; };
  const label = (k) => (NAMES[k] ? NAMES[k] : k);

  let chip = 1, pick = 0, at = 0;
  const bets = new Map(); // ставка на что → сколько
  let last = new Map();
  const staked = () => [...bets.values()].reduce((s, x) => s + x, 0);

  const polar = (deg, r) => `${(Math.sin(deg * Math.PI / 180) * r).toFixed(2)} ${(-Math.cos(deg * Math.PI / 180) * r).toFixed(2)}`;
  const sector = (a, b, r0, r1) => `M${polar(a, r1)}A${r1} ${r1} 0 0 1 ${polar(b, r1)}L${polar(b, r0)}A${r0} ${r0} 0 0 0 ${polar(a, r0)}Z`;
  function ring(node, list, paint, mark) {
    const step = 360 / list.length;
    list.forEach((k, i) => {
      node.append(svg('path', { d: sector(i * step - step / 2, i * step + step / 2, 32, 94), fill: paint(k, i), stroke: '#e8c46a', 'stroke-width': .6 }));
      const g = svg('g', { transform: `rotate(${i * step})` });
      mark(k, g);
      node.append(g);
    });
  }
  const text = (g, value, y, size) => { const n = svg('text', { x: 0, y, 'font-size': size }); n.textContent = value; g.append(n); };

  const rot = svg('g', { class: 'kzw-rot' });
  (function build() {
    const s = $('kzwWheel');
    s.append(svg('circle', { r: 99, fill: '#5e3b1b' }));
    ring(rot, SEGMENTS, (k) => COLORS[k], (k, g) => {
      if (!NAMES[k]) text(g, k, -81, k === '10' ? 7 : 8);
      else g.append(svg('image', { href: ART + 'icon-' + k + '.webp', x: -7, y: -91, width: 14, height: 14 }));
    });
    s.append(rot, svg('circle', { r: 32, fill: '#2b1a0c', stroke: '#e8c46a', 'stroke-width': 2 }));
    // обод: дыра в картинке — ровно по краю секторов (r 94)
    s.append(svg('image', { href: ART + 'wheel-rim.webp', x: -141.5, y: -141.5, width: 283, height: 283 }));
    s.append(svg('image', { href: ART + 'wheel-hub.webp', x: -39, y: -39, width: 78, height: 78 }));
    s.append(svg('image', { href: ART + 'wheel-pointer.webp', x: -18, y: -124, width: 36, height: 45 }));
  })();

  // крутит колесо node так, чтобы под стрелкой оказался сектор i из count
  function spinTo(node, from, i, count, ms, turns) {
    const want = (360 - i * (360 / count)) % 360;
    const jitter = (Math.random() - .5) * (360 / count) * .7;
    const to = from + turns * 360 + ((want - from % 360) + 360) % 360 + jitter;
    node.style.transform = `rotate(${to}deg)`;
    if (!still()) node.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration: ms, easing: 'cubic-bezier(.12,.7,.16,1)' });
    return to;
  }

  // ---------- раунды ----------
  let table = null; // общий цикл раундов (casino/app.js)
  const closed = () => C.busy() || !!table?.closed();
  function pastChip(k) {
    const c = el('span', 'kzw-past');
    c.style.setProperty('--k', COLORS[k]);
    if (NAMES[k]) { c.append(img('', 'icon-' + k)); c.title = t(NAMES[k]); }
    else { c.textContent = k; c.translate = false; }
    return c;
  }

  // ---------- ставки ----------
  const spots = new Map();
  (function bowls() {
    for (const k of KEYS) {
      const b = el('button', 'kzw-spot');
      b.type = 'button';
      b.style.setProperty('--k', COLORS[k]);
      b.append(el('b', '', label(k)), el('small', '', `${SPOTS[k]} из 54`), el('span', 'kz-chip'));
      if (NAMES[k]) b.prepend(img('kzw-ico', 'icon-' + k));
      else b.firstChild.translate = false;
      b.addEventListener('click', () => place(k));
      spots.set(k, b);
      $('kzwSpots').append(b);
    }
    for (let i = 0; i < 12; i++) {
      const b = el('button', 'kzw-bowl', String(i + 1));
      b.type = 'button';
      b.translate = false;
      b.addEventListener('click', () => { pick = i; paint(); table?.peek(); });
      $('kzwPick').append(b);
    }
  })();
  function paint() {
    const busy = closed();
    for (const [k, b] of spots) {
      const chipNode = b.querySelector('.kz-chip'), n = bets.get(k);
      chipNode.hidden = !n;
      chipNode.textContent = n || '';
    }
    [...$('kzwPick').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === pick)));
    $('kzwPickBox').hidden = !bets.has('hunt');
    $('kzwStake').textContent = staked();
    $('kzwAll').disabled = busy;
    table?.paint();
    $('kzwClear').disabled = busy || !bets.size;
    $('kzwAgain').disabled = busy || bets.size > 0 || !last.size;
  }
  // фишка на каждое поле разом
  function placeAll() {
    const data = C.data(), keys = [...spots.keys()];
    if (closed() || !data) return;
    if (keys.some((k) => (bets.get(k) || 0) + chip > data.max)) return C.say('Это больше лимита стола.', 'bad');
    if (staked() + chip * keys.length > data.balance) return C.say('Не хватает рофланов', 'bad');
    keys.forEach((k) => bets.set(k, (bets.get(k) || 0) + chip));
    C.say('');
    snd('tap');
    paint();
  }
  function showWon(round) {
    const box = $('kzwWon');
    box.hidden = !round;
    if (!round) return;
    box.className = 'kzw-won' + (round.win > round.stake ? ' good' : '');
    const num = (v) => Object.assign(el('b', '', v), { translate: false });
    box.replaceChildren(...(round.win ? [el('span', '', 'Ты выиграл'), ' ', num('+' + round.win)] : [el('span', '', 'Ставка не сыграла'), ' ', num('−' + round.stake)]),
      el('small', '', ''));
    box.lastChild.append(el('span', '', 'Ставка'), ' ', num(round.stake));
  }
  function place(k) {
    const data = C.data();
    if (closed() || !data) return;
    if ((bets.get(k) || 0) + chip > data.max) return C.say('Это больше лимита стола.', 'bad');
    if (staked() + chip > data.balance) return C.say('Не хватает рофланов', 'bad');
    bets.set(k, (bets.get(k) || 0) + chip);
    C.say('');
    snd('tap');
    paint();
  }

  // ---------- бонусные игры ----------
  const stage = $('kzwBonus');
  function open(kind) {
    stage.hidden = false;
    stage.className = 'kzw-bonus kzw-' + kind;
    const title = el('h3', '', NAMES[kind]), body = el('div', 'kzw-body'), out = el('p', 'kzw-out');
    out.setAttribute('role', 'status');
    stage.replaceChildren(title, img('kzw-cover', 'card-' + kind), body, out);
    stage.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
    snd('win');
    return { body, out };
  }
  const times = (n) => Object.assign(el('b', '', '×' + n), { translate: false });

  const GAMES = {
    async coin(b) {
      const { body, out } = open('coin');
      const sides = ['Миска', 'Огурец'].map((name, i) => { const card = el('div', 'kzw-side'); card.append(el('span', '', name), times(b.sides[i])); body.append(card); return card; });
      const coin = el('div', 'kzw-flip');
      coin.append(el('span', 'kzw-face', ''), el('span', 'kzw-face back', ''));
      body.insertBefore(coin, sides[1]);
      await wait(900);
      const turns = 6 * 360 + b.side * 180;
      coin.style.transform = `rotateY(${turns}deg)`;
      if (!still()) coin.animate([{ transform: 'rotateY(0deg) translateY(0)' }, { transform: `rotateY(${turns / 2}deg) translateY(-48px)`, offset: .45 }, { transform: `rotateY(${turns}deg) translateY(0)` }], { duration: 1800, easing: 'cubic-bezier(.3,.6,.3,1)' });
      for (let i = 0; i < 8; i++) { await wait(200); snd('tick', 1 + i / 10); }
      await wait(300);
      sides[b.side].classList.add('hit');
      return out;
    },
    async yarn(b) {
      const { body, out } = open('yarn');
      const board = el('div', 'kzw-board'), ball = el('span', 'kzw-ball'), slots = el('div', 'kzw-slots');
      for (let r = 0; r < 5; r++) {
        const row = el('div', 'kzw-pegs');
        for (let i = 0; i < 9 - (r % 2); i++) row.append(el('i'));
        board.append(row);
      }
      const cells = b.slots.map((m) => { const c = el('span', 'kzw-slot'); c.append(times(m)); slots.append(c); return c; });
      board.append(ball);
      body.append(board, slots);
      // клубок скачет по гвоздикам и в конце падает в свою ячейку (позиции — в процентах ширины поля)
      const goal = (b.slot + .5) / 9 * 100;
      const path = [50];
      for (let i = 1; i < 5; i++) path.push(Math.max(5, Math.min(95, 50 + (goal - 50) * (i / 5) + (Math.random() - .5) * 22)));
      path.push(goal);
      ball.style.left = goal + '%';
      ball.style.top = '100%';
      if (!still()) ball.animate(path.map((x, i) => ({ left: x + '%', top: (i / (path.length - 1)) * 100 + '%' })), { duration: 3000, easing: 'ease-in' });
      for (let i = 0; i < 5; i++) { await wait(580); snd('tap', 1 + i / 8); }
      await wait(200);
      cells[b.slot].classList.add('hit');
      return out;
    },
    async hunt(b) {
      const { body, out } = open('hunt');
      const bowls = b.tiles.map((m, i) => { const c = el('span', 'kzw-tile'); c.append(el('small', '', String(i + 1))); c.firstChild.translate = false; if (i === b.pick) c.classList.add('mine'); body.append(c); return c; });
      await wait(1200);
      const order = b.tiles.map((_, i) => i).filter((i) => i !== b.pick).concat(b.pick);
      for (const i of order) {
        if (i === b.pick) await wait(600);
        bowls[i].append(times(b.tiles[i]));
        bowls[i].classList.add('open');
        snd(i === b.pick ? 'coin' : 'tick');
        await wait(130);
      }
      return out;
    },
    async wild(b) {
      const { body, out } = open('wild');
      const s = svg('svg', { viewBox: '-100 -100 200 200', class: 'kzw-wild-wheel', translate: 'no', 'aria-hidden': 'true' }), spinner = svg('g', { class: 'kzw-rot' });
      ring(spinner, WILD, (v, i) => (v === 'x2' ? '#c0392b' : v === 'x3' ? '#d98a00' : i % 2 ? '#2b2b38' : '#4a3a8c'), (v, g) => text(g, '×' + String(v).replace('x', ''), -76, 10));
      s.append(svg('circle', { r: 99, fill: '#5e3b1b' }), spinner, svg('circle', { r: 32, fill: '#2b1a0c', stroke: '#e8c46a', 'stroke-width': 2 }), svg('path', { d: 'M-6-99H6L0-84Z', fill: '#f5f5f5' }));
      body.append(img('kzw-host', 'vasyan-host'), s);
      let angle = 0, boost = 1;
      for (const i of b.spins) {
        await wait(500);
        angle = spinTo(spinner, angle, i, WILD.length, 3600, 4);
        for (let k = 0; k < 6; k++) { await wait(550); snd('tick'); }
        await wait(300);
        if (typeof WILD[i] === 'string') {
          const by = +WILD[i].slice(1);
          boost *= by;
          snd('coin');
          out.replaceChildren(el('span', '', by === 3 ? 'Все числа утроены:' : 'Все числа удвоены:'), ' ', times(boost));
          boom(by, true, by === 3 ? 'Трипл!' : 'Дабл!');
          await wait(1600);
        }
      }
      return out;
    },
  };

  // ---------- салют ----------
  // крупный множитель поверх всего: лучи, ударные волны, искры; с ×25 экран ещё и трясёт. Клики проходят насквозь
  function boom(m, hit, title) {
    if (still()) return;
    const huge = m >= 25, o = el('div', 'kzw-boom' + (huge ? ' huge' : '') + (hit ? '' : ' miss'));
    o.setAttribute('aria-hidden', 'true');
    const big = el('b', '', '×' + m);
    big.translate = false;
    o.append(el('i', 'kzw-rays'), el('i', 'kzw-ring'), el('i', 'kzw-ring late'), big);
    if (title) o.append(el('em', 'kzw-word', title));
    const count = hit ? (huge ? 60 : 32) : 14;
    for (let i = 0; i < count; i++) {
      const s = el('span', 'kzw-spark'), a = Math.random() * Math.PI * 2, far = 25 + Math.random() * 40;
      s.style.cssText = `--x:${(Math.cos(a) * far).toFixed(1)}vmax;--y:${(Math.sin(a) * far).toFixed(1)}vmax;--h:${Math.floor(Math.random() * 60) + (i % 4 ? 30 : 200)};--d:${(Math.random() * .25).toFixed(2)}s`;
      o.append(s);
    }
    document.body.append(o);
    setTimeout(() => o.remove(), 2200);
    if (!hit) return;
    for (let i = 0; i < (huge ? 10 : 5); i++) setTimeout(() => snd('coin', 1 + i / 10), i * 110);
    if (huge) $('kzWheelTab').animate([0, -12, 12, -9, 9, -5, 5, 0].map((x) => ({ transform: `translate(${x}px, ${-x / 2}px)` })), { duration: 700 });
    C.coins($('kzwBonus').hidden ? $('kzwWheel') : $('kzwBonus'), huge ? 80 : 30);
  }

  // ---------- прокрутка ----------
  const tag = $('kzwTop');
  function showTop(top) {
    tag.replaceChildren(el('span', '', 'Верхний множитель'), ' ', Object.assign(el('b', '', label(top.t)), NAMES[top.t] ? {} : { translate: false }), ' ', times(top.m));
  }
  async function show(script, win, hit) {
    tag.classList.remove('hit');
    showTop(script.top);
    $('kzwWheel').classList.add('spinning');
    at = spinTo(rot, at, script.n, SEGMENTS.length, 6000, 4);
    for (let k = 0; k < 14; k++) { await wait(k < 8 ? 300 : 500); snd('tick', 1 - k / 40); }
    await wait(500);
    $('kzwWheel').classList.remove('spinning');
    const k = SEGMENTS[script.n];
    spots.get(k).classList.add('hit');
    const boosted = script.top.t === k;
    if (boosted) { tag.classList.add('hit'); snd('coin'); await wait(700); }
    if (script.bonus) {
      const music = (id) => { if (!$('kzWheelTab').hidden) window.CasualSound?.theme(id); };
      music(script.bonus.kind === 'wild' ? 'wild' : 'wheelbonus');
      const out = await GAMES[script.bonus.kind](script.bonus);
      const line = [el('span', '', 'Множитель'), ' ', times(script.mult)];
      if (boosted) line.push(' ', el('span', '', 'вместе с верхним'));
      out.replaceChildren(...line);
      snd(hit ? 'win' : 'skip');
      boom(script.mult, hit);
      await wait(2200);
      music('wheel');
    } else if (hit && +k >= 5) {
      boom(script.mult, true);
    }
  }

  let pending = null, placedPick = null; // поставленное на текущий раунд
  async function send(no) {
    const data = C.data(), list = [...bets].map(([k, amount]) => ({ t: k, amount })), rid = crypto.randomUUID();
    if (!data) return '';
    last = new Map(bets);
    if (staked() > data.balance) { bets.clear(); paint(); C.say('Не хватает рофланов', 'bad'); return ''; }
    C.say('');
    placedPick = pick;
    pending = { no, list, rid, pick };
    if (C.demo()) return '';
    try {
      const d = await C.api('/casino/play', { game: 'wheel', bets: list, pick, rid, round: no });
      C.apply(d);
      return rid;
    } catch (e) {
      // ставки не остаются на столе: ответ мог потеряться после списания, а следующий раунд поставил бы их ещё раз
      pending = null;
      bets.clear();
      await C.load();
      C.say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
      paint();
      return '';
    }
  }

  // показ общего раунда: колесо и бонус видят все, выигрыш — только поставившие
  async function reveal(st, same) {
    const script = st.result;
    let round = st.mine, after = st;
    const staking = !!round || pending?.no === st.no;
    if (staking) C.lock(true);
    stage.hidden = true;
    spots.forEach((b) => b.classList.remove('hit'));
    paint();
    try {
      if (C.demo() && pending?.no === st.no) {
        after = await C.api('/casino/play', { game: 'wheel', bets: pending.list, pick: pending.pick, rid: pending.rid, round: pending.no });
        round = after.round;
      }
      pending = null;
      await show(script, round?.win || 0, round?.win > 0).catch((e) => console.error(e));
      if (!same()) return;
      if (staking) C.apply(C.demo() ? await C.api('/casino') : after);
      // ушёл смотреть на другой стол — чужую строку итога туда не пишем
      if (round) bets.clear();
      if ($('kzWheelTab').hidden) return;
      C.say('', round?.win > round?.stake ? 'good' : round?.win < round?.stake ? 'bad' : '');
      showWon(round);
      const m = $('kzMsg'), k = SEGMENTS[script.n];
      m.append(el('span', '', 'Выпало'), ' ', Object.assign(el('b', '', label(k)), NAMES[k] ? {} : { translate: false }));
      if (round?.win) m.append(' · ', el('span', '', 'Выигрыш'), ' ', Object.assign(el('b', '', '+' + round.win), { translate: false }));
      else if (round) m.append(' · ', el('span', '', 'Мимо'));
      if (round?.win > round?.stake) C.coins($('kzwWheel'), Math.min(60, 10 + Math.round(round.win / round.stake) * 4));
    } catch (e) {
      bets.clear();
      C.say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
    } finally {
      placedPick = null;
      if (staking) C.lock(false);
      paint();
    }
  }

  $('kzwAll').addEventListener('click', placeAll);
  $('kzwClear').addEventListener('click', () => { bets.clear(); C.say(''); paint(); });
  $('kzwAgain').addEventListener('click', () => {
    const sum = [...last.values()].reduce((s, x) => s + x, 0);
    if (!C.data() || sum > C.data().balance) return C.say('Не хватает рофланов', 'bad');
    for (const [k, n] of last) bets.set(k, n);
    paint();
  });
  document.querySelectorAll('.kzw-pickchip').forEach((b) => b.addEventListener('click', () => {
    chip = +b.dataset.v;
    document.querySelectorAll('.kzw-pickchip').forEach((x) => x.setAttribute('aria-pressed', x === b));
  }));
  // сменили вкладку, счёт или вход: ставки прошлого не переносим
  const reset = () => { if (table.busy()) return; bets.clear(); last = new Map(); pending = null; placedPick = null; stage.hidden = true; showWon(null); paint(); };
  document.addEventListener('casino:demo', reset);
  document.addEventListener('casualhub:auth', reset);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') reset(); });
  table = C.rounds({
    tab: 'wheel', panel: 'kzWheelTab',
    chip: (h) => pastChip(SEGMENTS[h.n]),
    queued: () => bets.size > 0,
    args: () => ({ pick: placedPick ?? pick }),
    show: (next) => {
      const k = SEGMENTS[next.n];
      return t(label(k)) + (NAMES[k] || next.top.t === k ? ' · ×' + next.mult : '');
    },
    repaint: () => paint(),
    leave: () => { bets.clear(); pending = null; },
    place: send,
    reveal,
  });
  paint();
})();
