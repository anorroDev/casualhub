// «Казино»: рулетка и слоты на рофланы. Что выпало и сколько выиграно, решает сервер (functions/_lib/casino.js),
// здесь — только ставки и показ. Баланс меняется, когда колесо или барабаны остановились.
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const color = (n) => (!n ? 'kz-green' : RED.includes(n) ? 'kz-red' : 'kz-black');
  const STEP = 360 / ORDER.length;

  let data = null, busy = false, chip = 1;
  const bets = new Map(); // ключ места → { t, v, amount }
  let last = [];

  const staked = () => [...bets.values()].reduce((s, b) => s + b.amount, 0);
  const say = (text, cls) => { const m = $('kzMsg'); m.className = 'kz-msg' + (cls ? ' ' + cls : ''); m.textContent = text || ''; };

  // ---------- колесо ----------
  let wheelAt = 0, ballAt = 0;
  const rot = svg('g', { class: 'kz-rot' }), ball = svg('g', { class: 'kz-ball' }), dot = svg('circle', { cx: 0, cy: 0, r: 4.2, fill: '#f5f5f5' });
  const R_OUT = 'translate(0px, -92px)', R_IN = 'translate(0px, -70px)';
  (function wheel() {
    const s = $('kzWheel');
    s.append(svg('circle', { r: 99, fill: '#8a5a2b' }), svg('circle', { r: 96, fill: '#5e3b1b' }));
    const at = (deg, r) => `${(Math.sin(deg * Math.PI / 180) * r).toFixed(2)} ${(-Math.cos(deg * Math.PI / 180) * r).toFixed(2)}`;
    ORDER.forEach((n, i) => {
      const a = i * STEP - STEP / 2, b = a + STEP;
      rot.append(svg('path', { d: `M${at(a, 87)}A87 87 0 0 1 ${at(b, 87)}L${at(b, 60)}A60 60 0 0 0 ${at(a, 60)}Z`, class: color(n), stroke: '#d9b45b', 'stroke-width': .5 }));
      const t = svg('text', { x: 0, y: -77, transform: `rotate(${i * STEP})` });
      t.textContent = n;
      rot.append(t);
    });
    rot.append(svg('circle', { r: 60, fill: '#3b2510' }), svg('circle', { r: 20, fill: '#d9b45b' }), svg('path', { d: 'M-42 0H42M0-42V42', stroke: '#d9b45b', 'stroke-width': 4, 'stroke-linecap': 'round' }));
    dot.style.transform = R_OUT;
    ball.append(dot);
    s.append(rot, ball);
  })();

  // колесо крутится в одну сторону, шарик навстречу и скатывается в выпавшую ячейку
  function spinWheel(n) {
    const wheel = wheelAt + 1440 + Math.random() * 360;
    const want = (wheel + ORDER.indexOf(n) * STEP) % 360;
    const ball2 = ballAt - 2160 - (((ballAt - want) % 360) + 360) % 360;
    const from = [wheelAt, ballAt];
    wheelAt = wheel; ballAt = ball2;
    rot.style.transform = `rotate(${wheel}deg)`;
    ball.style.transform = `rotate(${ball2}deg)`;
    dot.style.transform = R_IN;
    if (still()) return Promise.resolve();
    const o = { duration: 5200, easing: 'cubic-bezier(.12,.7,.2,1)' };
    dot.animate([{ transform: R_OUT }, { transform: R_OUT, offset: .55 }, { transform: 'translate(0px, -86px)', offset: .68 }, { transform: R_IN, offset: .76 },
      { transform: 'translate(0px, -76px)', offset: .84 }, { transform: R_IN }], { duration: 5200 });
    rot.animate([{ transform: `rotate(${from[0]}deg)` }, { transform: `rotate(${wheel}deg)` }], o);
    return ball.animate([{ transform: `rotate(${from[1]}deg)` }, { transform: `rotate(${ball2}deg)` }], o).finished;
  }

  // ---------- стол ----------
  const spots = [];
  (function table() {
    const box = $('kzTable');
    const add = (t, v, text, cls, pos) => {
      const b = el('button', 'kz-spot' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.append(el('span', '', text));
      const key = t + (v === undefined ? '' : v);
      ['--c', '--r', '--mc', '--mr'].forEach((p, i) => b.style.setProperty(p, pos[i]));
      b.addEventListener('click', () => place(key, t, v));
      spots.push({ b, key, t, v });
      box.append(b);
    };
    add('n', 0, '0', 'kz-green', ['1', '1 / span 3', '1 / span 3', '1']);
    for (let n = 1; n <= 36; n++) add('n', n, String(n), color(n), [String(Math.ceil(n / 3) + 1), String(3 - (n - 1) % 3), String((n - 1) % 3 + 1), String(Math.ceil(n / 3) + 1)]);
    for (let v = 1; v <= 3; v++) add('c', v, '2:1', '', ['14', String(4 - v), String(v), '14']);
    for (let v = 1; v <= 3; v++) add('d', v, `${v * 12 - 11}–${v * 12}`, '', [`${v * 4 - 2} / span 4`, '4', String(v), '15']);
    const OUT = [['low', '1–18'], ['even', 'Чёт'], ['red', 'Красное'], ['black', 'Чёрное'], ['odd', 'Нечет'], ['high', '19–36']];
    OUT.forEach(([t, text], i) => add(t, undefined, text, t === 'red' ? 'kz-red' : t === 'black' ? 'kz-black' : '', [`${i * 2 + 2} / span 2`, '5', String(i % 3 + 1), String(16 + Math.floor(i / 3))]));
  })();

  function paintBets() {
    for (const s of spots) {
      s.b.querySelector('.kz-chip')?.remove();
      const bet = bets.get(s.key);
      if (bet) s.b.append(el('span', 'kz-chip', String(bet.amount)));
    }
    $('kzStake').textContent = staked();
    $('kzSpin').disabled = busy || !bets.size;
    $('kzClear').disabled = busy || !bets.size;
    $('kzAgain').disabled = busy || bets.size > 0 || !last.length;
    $('kzPull').disabled = busy;
  }

  function place(key, t, v) {
    if (busy || !data) return;
    if (staked() + chip > data.max) return say('Это больше лимита стола.', 'bad');
    if (staked() + chip > data.balance) return say('Не хватает рофланов', 'bad');
    const bet = bets.get(key) || { t, v, amount: 0 };
    bet.amount += chip;
    bets.set(key, bet);
    say('');
    paintBets();
  }

  // ---------- слоты ----------
  const ICON = {
    cuke: '<path d="M14 50C6 42 30 14 46 10c8-2 10 6 6 12C42 38 22 58 14 50z" fill="#3f9b45"/><g fill="#bfe39a"><circle cx="24" cy="42" r="2"/><circle cx="33" cy="31" r="2"/><circle cx="43" cy="20" r="2"/></g>',
    ball: '<circle cx="32" cy="32" r="22" fill="#d8558c"/><g stroke="#8f2a58" stroke-width="2.5" fill="none"><path d="M14 24c14 0 28 10 32 26M24 12c10 8 24 16 30 20M11 36c10 0 18 8 22 18"/></g>',
    fish: '<path d="M8 32c10-18 28-18 40 0-12 18-30 18-40 0z" fill="#f2a62c"/><path d="M44 32l14-13v26z" fill="#d9861a"/><circle cx="19" cy="28" r="3" fill="#231a00"/>',
    bowl: '<path d="M8 32h48c0 14-12 22-24 22S8 46 8 32z" fill="#3451d1"/><g fill="#a8682f"><circle cx="22" cy="28" r="6"/><circle cx="34" cy="24" r="7"/><circle cx="44" cy="29" r="6"/></g>',
    cat: '<path d="M12 10l12 10h16l12-10v28c0 12-9 18-20 18s-20-6-20-18z" fill="#f4f4f0" stroke="#1b1b1f" stroke-width="2.5"/><path d="M12 10l12 10-10 12z" fill="#e2903b"/><g fill="#1b1b1f"><circle cx="23" cy="34" r="3"/><circle cx="41" cy="34" r="3"/><path d="M28 43h8l-4 5z"/></g>',
    crown: '<path d="M8 20l13 11 11-19 11 19 13-11-5 30H13z" fill="#f2ba44" stroke="#a46f00" stroke-width="2.5" stroke-linejoin="round"/>',
  };
  const SYMS = Object.keys(ICON);
  const icon = (s) => { const n = svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }); n.innerHTML = ICON[s]; return n; };
  const reels = [0, 1, 2].map((i) => { const strip = el('div', 'kz-strip'); strip.append(icon(['cat', 'cat', 'cat'][i])); const win = el('div', 'kz-reel'); win.append(strip); $('kzReels').append(win); return strip; });
  let shown = ['cat', 'cat', 'cat'];
  [['crown', 3, 200], ['cat', 3, 50], ['bowl', 3, 25], ['fish', 3, 12], ['ball', 3, 8], ['cat', 2, 5], ['cuke', 3, 4], ['cuke', 2, 2]].forEach(([s, n, x]) => {
    const li = el('li');
    for (let i = 0; i < n; i++) li.append(icon(s));
    li.append(el('b', '', '×' + x));
    $('kzPays').append(li);
  });

  // барабаны встают по очереди слева направо
  function spinReels(res) {
    const runs = reels.map((strip, i) => {
      const list = [shown[i]];
      for (let k = 0; k < 14 + i * 7; k++) list.push(SYMS[Math.floor(Math.random() * SYMS.length)]);
      list.push(res[i]);
      strip.replaceChildren(...list.map(icon));
      const end = `translateY(-${((list.length - 1) / list.length) * 100}%)`;
      strip.style.transform = end;
      if (still()) return Promise.resolve();
      return strip.animate([{ transform: 'translateY(0)' }, { transform: end }], { duration: 1500 + i * 650, easing: 'cubic-bezier(.15,.75,.25,1.04)' }).finished;
    });
    shown = res;
    return Promise.all(runs);
  }

  // ---------- общее ----------
  function coins(from, count) {
    if (still()) return;
    const r = from.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const c = el('span', 'kz-coin');
      c.style.left = r.left + r.width / 2 + 'px';
      c.style.top = r.top + r.height / 2 + 'px';
      document.body.append(c);
      const x = (Math.random() - .5) * 360, up = 80 + Math.random() * 180;
      c.animate([{ transform: 'translate(0, 0)', opacity: 1 }, { transform: `translate(${x * .6}px, ${-up}px) rotateY(360deg)`, opacity: 1, offset: .4 },
        { transform: `translate(${x}px, ${up}px) rotateY(900deg)`, opacity: 0 }], { duration: 900 + Math.random() * 700, easing: 'ease-in' }).onfinish = () => c.remove();
    }
  }

  // ---------- ракетка ----------
  const K = 0.00012; // тот же, что в functions/_lib/casino.js
  let flight = null; // { rid, stake, start, x, timer, frame }
  const trail = $('kzTrail'), ship = $('kzShip'), sky = $('kzSky'), big = $('kzX');
  function place2(m) {
    // кривая растёт вправо и вверх; у края поле «отъезжает», и ракета остаётся на экране
    const t = Math.log(Math.max(1, m)) / K, span = Math.max(8000, t * 1.15), top = Math.max(2, m * 1.25);
    let d = 'M8 172';
    let x = 8, y = 172;
    for (let i = 1; i <= 24; i++) {
      const ti = t * i / 24;
      x = 8 + ti / span * 290;
      y = 172 - (Math.exp(K * ti) - 1) / (top - 1) * 150;
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    trail.setAttribute('d', d);
    ship.style.left = x / 320 * 100 + '%';
    ship.style.top = y / 180 * 100 + '%';
    big.textContent = '×' + m.toFixed(2);
  }
  const shownM = () => Math.floor(Math.exp(K * (performance.now() - flight.start)) * 100) / 100;
  function fly() {
    if (!flight) return;
    const m = shownM();
    place2(m);
    $('kzCashSum').textContent = Math.floor(flight.stake * m);
    flight.frame = requestAnimationFrame(fly);
  }
  function land(d) {
    const f = flight;
    if (!f) return;
    flight = null;
    busy = false;
    cancelAnimationFrame(f.frame);
    clearInterval(f.timer);
    data = d;
    const r = d.round, won = r.win > 0;
    place2(won ? r.out : r.x);
    sky.className = 'kz-sky ' + (won ? 'won' : 'boom');
    say('', won ? 'good' : 'bad');
    const m = $('kzMsg');
    if (won) m.append(el('span', '', 'Выигрыш'), ' ', Object.assign(el('b', '', '+' + r.win), { translate: false }));
    else m.append(el('span', '', 'Взрыв'), ' ', Object.assign(el('b', '', '×' + r.x.toFixed(2)), { translate: false }));
    if (won) coins(sky, Math.min(60, 10 + Math.round(r.win / r.stake) * 4));
    else burst(ship);
    $('kzGo').hidden = false;
    $('kzCash').hidden = true;
    render();
  }
  function burst(from) {
    if (still()) return;
    const r = from.getBoundingClientRect();
    for (let i = 0; i < 26; i++) {
      const c = el('span', 'kz-spark');
      c.style.left = r.left + r.width / 2 + 'px';
      c.style.top = r.top + r.height / 2 + 'px';
      c.style.background = ['#f2a62c', '#e23d3d', '#ffe28a'][i % 3];
      document.body.append(c);
      const a = Math.random() * 7, far = 40 + Math.random() * 110;
      c.animate([{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * far}px, ${Math.sin(a) * far}px) scale(.2)`, opacity: 0 }],
        { duration: 500 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.3,1)' }).onfinish = () => c.remove();
    }
  }
  $('kzGo').addEventListener('click', async () => {
    if (busy || !data) return;
    const amount = +$('kzRocketBet').value;
    if (amount > data.balance) return say('Не хватает рофланов', 'bad');
    busy = true;
    paintBets();
    say('');
    try {
      const rid = crypto.randomUUID();
      const d = await api('/casino/rocket', { amount, rid });
      data = d;
      $('kzBalance').textContent = d.balance;
      sky.className = 'kz-sky fly';
      $('kzGo').hidden = true;
      $('kzCash').hidden = false;
      $('kzCash').disabled = false;
      flight = { rid, stake: amount, start: performance.now() };
      let asking = false;
      flight.timer = setInterval(async () => {
        if (asking) return;
        asking = true;
        try {
          const r = await api('/casino/rocket/check', { rid });
          if (r.round && flight && flight.rid === rid) land(r);
        } catch (e) {} finally { asking = false; }
      }, 500);
      fly();
    } catch (e) {
      busy = false;
      await load();
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
    }
  });
  $('kzCash').addEventListener('click', async () => {
    if (!flight) return;
    const { rid } = flight;
    $('kzCash').disabled = true;
    try {
      const d = await api('/casino/rocket/cash', { rid, at: shownM() });
      if (flight && flight.rid === rid) land(d);
    } catch (e) {
      $('kzCash').disabled = false;
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
    }
  });

  function history() {
    const tail = data.history;
    $('kzHist').replaceChildren(...(tail.length ? tail.map((h) => {
      if (h.game === 'roulette') return el('span', 'kz-past ' + color(h.n), String(h.n));
      if (h.game === 'rocket') return el('span', 'kz-past ' + (h.win ? 'kz-green' : 'kz-red'), '×' + (h.win ? h.out : h.x).toFixed(2));
      const net = h.win - h.stake;
      return el('span', 'kz-past', (net > 0 ? '+' : '') + net);
    }) : [el('span', 'muted', 'Пока пусто')]));
  }
  function render() {
    $('kzBalance').textContent = data.balance;
    $('kzMax').textContent = data.max;
    history();
    paintBets();
  }

  function result(round) {
    const m = $('kzMsg'), net = round.win - round.stake;
    say('', net > 0 ? 'good' : net < 0 ? 'bad' : '');
    const part = (label, value) => { const s = el('span'); s.append(el('span', '', label), ' ', Object.assign(el('b', '', value), { translate: false })); return s; };
    if (round.game === 'roulette') m.append(part('Выпало', String(round.n)), ' · ');
    m.append(round.win ? part('Выигрыш', '+' + round.win) : el('span', '', 'Мимо'));
  }

  async function play(body, show, stage) {
    if (busy || !token()) return;
    busy = true;
    paintBets();
    say('');
    spots.forEach((s) => s.b.classList.remove('hit'));
    try {
      const d = await api('/casino/play', { ...body, rid: crypto.randomUUID() });
      $('kzBalance').textContent = d.balance - d.round.win; // ставка уже списана, выигрыш покажем после остановки
      await show(d.round).catch(() => {});
      data = d;
      result(d.round);
      if (d.round.win > d.round.stake) coins(stage, Math.min(60, 10 + Math.round(d.round.win / d.round.stake) * 4));
      return d.round;
    } catch (e) {
      await load();
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
    } finally {
      busy = false;
      if (data) render();
    }
  }

  $('kzSpin').addEventListener('click', async () => {
    const list = [...bets.values()].map((b) => ({ ...b }));
    const round = await play({ game: 'roulette', bets: list }, (r) => spinWheel(r.n), $('kzWheel'));
    if (!round) return;
    last = list;
    bets.clear();
    render();
    const WIN = { n: (n, v) => n === v, red: (n) => RED.includes(n), black: (n) => n > 0 && !RED.includes(n), even: (n) => n > 0 && n % 2 === 0, odd: (n) => n % 2 === 1,
      low: (n) => n >= 1 && n <= 18, high: (n) => n >= 19, d: (n, v) => n > 0 && Math.ceil(n / 12) === v, c: (n, v) => n > 0 && (n - 1) % 3 === v - 1 };
    spots.forEach((s) => s.b.classList.toggle('hit', WIN[s.t](round.n, s.v)));
  });
  $('kzClear').addEventListener('click', () => { bets.clear(); say(''); paintBets(); });
  $('kzAgain').addEventListener('click', () => {
    const sum = last.reduce((s, b) => s + b.amount, 0);
    if (!data || sum > data.balance) return say('Не хватает рофланов', 'bad');
    for (const b of last) bets.set(b.t + (b.v === undefined ? '' : b.v), { ...b });
    paintBets();
  });
  // кнопка и рычаг делают одно и то же; пока барабаны крутятся, по автомату бегут огни
  async function pull() {
    const amount = +$('kzBet').value;
    if (!data || busy) return;
    if (amount > data.balance) return say('Не хватает рофланов', 'bad');
    const box = $('kzMachine');
    box.classList.remove('won');
    box.classList.add('run', 'pulled');
    setTimeout(() => box.classList.remove('pulled'), 350);
    const round = await play({ game: 'slots', amount }, (r) => spinReels(r.reels), $('kzReels'));
    box.classList.remove('run');
    box.classList.toggle('won', !!round && round.win > round.stake);
  }
  $('kzPull').addEventListener('click', pull);
  $('kzLever').addEventListener('click', pull);
  document.querySelectorAll('.kz-pick').forEach((b) => b.addEventListener('click', () => {
    chip = +b.dataset.v;
    document.querySelectorAll('.kz-pick').forEach((x) => x.setAttribute('aria-pressed', x === b));
  }));
  document.querySelectorAll('.kz-tabs button').forEach((b) => b.addEventListener('click', () => {
    if (busy) return;
    document.querySelectorAll('.kz-tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
    $('kzRoulette').hidden = b.dataset.tab !== 'roulette';
    $('kzSlots').hidden = b.dataset.tab !== 'slots';
    $('kzRocket').hidden = b.dataset.tab !== 'rocket';
    say('');
  }));

  async function load() {
    const guest = !token();
    $('kzGuest').hidden = !guest;
    $('kzBody').hidden = guest;
    if (guest) { data = null; bets.clear(); return; }
    try { data = await api('/casino'); render(); }
    catch (e) { say(e.message, 'bad'); }
  }
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  document.addEventListener('casualhub:auth', () => { if (!busy) load(); });
  load();
})();
