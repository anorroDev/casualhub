// «Казино»: рулетка и «Ракетка» на рофланы (слоты — casino/thunder.js). Что выпало и сколько выиграно, решает сервер (functions/_lib/casino.js),
// здесь — только ставки и показ. Баланс меняется, когда колесо или барабаны остановились.
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function send(path, body) {
    const r = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось. Попробуй ещё раз.'), { status: r.status });
    return d;
  }

  // ---------- демо-счёт ----------
  // Ненастоящие фишки: живут только в этом браузере, в рофланы не превращаются. Игры считает тот же сервер (demo: true),
  // «Ракетка» летит прямо на странице (точка взрыва — из общего раунда). Маркет и апгрейдер демо не касается — они всегда на настоящие рофланы.
  const DEMO_KEY = 'casualhub.casino.demo.v1', DEMO_START = 1000, GAME_TABS = ['roulette', 'thunder', 'rocket', 'wheel'];
  const demo = Object.assign({ on: false, balance: DEMO_START, history: [] }, read(DEMO_KEY));
  let real = null; // что сервер говорил в последний раз: лимит стола
  let pretend = null; // летящая демо-ракета
  const saveDemo = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(demo)); } catch (e) {} };
  const refuse = (text) => { throw Object.assign(new Error(text), { status: 409 }); };
  const demoState = (more) => ({ balance: demo.balance, max: real?.max || 500, history: demo.history, ...more });
  function demoRound(round, more) {
    demo.balance += round.win;
    demo.history = [round, ...demo.history].slice(0, 12);
    saveDemo();
    return demoState({ round, ...more });
  }
  async function demoRocket(path, body) {
    if (path === '/casino/rocket') {
      if (body.amount > demo.balance) refuse('Не хватает фишек на демо-счёте');
      demo.balance -= body.amount;
      saveDemo();
      pretend = { rid: body.rid, round: body.round, stake: body.amount, auto: body.auto || 0, at: body.at };
      return demoState({ rid: body.rid });
    }
    if (!pretend || pretend.rid !== body.rid) refuse('Неверная ставка.');
    const f = pretend, cur = Math.floor(Math.exp(K * (Date.now() - f.at)) * 100) / 100;
    // где взорвётся, демо узнаёт как все: из общего раунда, когда ракета уже взорвалась
    const st = await send('/casino/round', { game: 'rocket' });
    if (pretend !== f) refuse('Неверная ставка.');
    const x = (st.no === f.round ? st.result : st.hist.find((h) => h.no === f.round))?.x ?? Infinity;
    const over = (win, extra) => { pretend = null; return demoRound({ game: 'rocket', stake: f.stake, win, x: Number.isFinite(x) ? x : extra?.out, ...extra }); };
    if (f.auto && f.auto <= x && cur >= f.auto) return over(Math.floor(f.stake * Math.round(f.auto * 100) / 100), { out: f.auto });
    if (cur >= x) return over(0);
    if (path === '/casino/rocket/check') return { flying: true };
    const m = Math.min(cur, Math.floor((+body.at || 0) * 100) / 100);
    if (!(m >= 1.01)) refuse('Ещё рано забирать.');
    return over(Math.floor(f.stake * Math.round(m * 100) / 100), { out: m });
  }
  async function api(path, body) {
    if (path === '/casino') {
      real = await send(path);
      return demo.on ? demoState() : real;
    }
    if (path.startsWith('/casino/rocket') && (path === '/casino/rocket' ? demo.on : body.rid === pretend?.rid)) return demoRocket(path, body);
    if (path !== '/casino/play' || !demo.on) return send(path, body);
    const d = await send(path, { ...body, demo: true });
    if (d.round.stake > demo.balance) refuse('Не хватает фишек на демо-счёте');
    demo.balance -= d.round.stake;
    return demoRound(d.round, { script: d.script });
  }

  const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const color = (n) => (!n ? 'kz-green' : RED.includes(n) ? 'kz-red' : 'kz-black');
  const STEP = 360 / ORDER.length;

  let data = null, busy = false, chip = 1, table = null;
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
    const off = busy || !!table?.closed();
    $('kzClear').disabled = off || !bets.size;
    $('kzAgain').disabled = off || bets.size > 0 || !last.length;
    table?.paint();
  }

  function place(key, t, v) {
    if (busy || !data || table?.closed()) return;
    if (staked() + chip > data.max) return say('Это больше лимита стола.', 'bad');
    if (staked() + chip > data.balance) return say('Не хватает рофланов', 'bad');
    const bet = bets.get(key) || { t, v, amount: 0 };
    bet.amount += chip;
    bets.set(key, bet);
    say('');
    paintBets();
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

  // ---------- общие раунды ----------
  // Рулетка, «Васян Тайм» и «Ракетка»: раунд, его результат и лента — общие для всех, их ведёт сервер (POST /casino/round).
  // Ставки уходят перед самым закрытием приёма; после закрытия сервер отдаёт, что выпало, и страница это показывает.
  const LOCK = 1600; // за столько до закрытия стол замирает и ставка уходит на сервер
  let canPeek = false;
  const tr = (s) => window.CasualLang?.t?.(s) || s;
  // o: tab, panel, chip(h), queued(), place(no, takeoff), reveal(state), late (можно прийти посреди показа), show(next), args(), repaint(), leave()
  function rounds(o) {
    const panel = $(o.panel), visible = () => !panel.hidden && !document.hidden && !!data;
    let st = null, offset = 0, played = 0, sent = 0, rid = '', working = false, fetching = false, fetched = 0, gen = 0, was = null;
    const timer = el('p', 'kzw-timer'), phase = el('span'), count = el('b'), peekLine = el('p', 'kzw-peek'), box = el('div', 'kzw-histbox'), list = el('div', 'kzw-hist');
    count.translate = false;
    timer.append(phase, count);
    peekLine.hidden = true;
    box.append(el('span', '', 'Последние выпавшие'), list);
    panel.insertBefore(timer, panel.firstChild);
    timer.after(peekLine, box);
    const left = () => (st ? st.closeAt - (Date.now() + offset) : 0);
    const closed = () => working || !st || left() < LOCK;
    function paint() {
      const open = !!st && left() > 0;
      phase.textContent = tr(open ? 'Ставки принимаются' : 'Ставки закрыты');
      count.textContent = open ? Math.ceil(left() / 1000) : '';
      if (was !== closed()) { was = closed(); o.repaint(); }
    }
    // выпавшее в текущем раунде встаёт в ленту только после показа
    function paintHist() {
      const shown = (st?.hist || []).filter((h) => h.no < st.no || played === h.no);
      list.replaceChildren(...(shown.length ? shown.map(o.chip) : [el('span', 'kzw-empty', 'Пока пусто')]));
    }
    function tell(next) {
      peekLine.replaceChildren(el('span', '', 'Админ: выпадет'), ' ', Object.assign(el('b', '', o.show(next)), { translate: false }));
      peekLine.hidden = false;
    }
    async function refresh() {
      if (fetching) return;
      fetching = true;
      const mine = gen, asked = Date.now();
      try {
        const d = await api('/casino/round', { game: o.tab, ...o.args?.(), ...(rid ? { rid } : {}) });
        if (mine !== gen) return;
        offset = d.now - (asked + Date.now()) / 2;
        canPeek = !!d.peek;
        if (!st || d.no !== st.no) {
          // пришёл, когда результат уже открыт: прошлое не проигрываем
          if (!st && d.result && !o.late) played = d.no;
          // ставка ушла, а показ пропущен (вкладку прятали) — эти фишки уже сыграли, на стол не возвращаются
          if (st && sent === st.no && played !== st.no) o.leave();
          peekLine.hidden = true;
        }
        st = d;
        if (d.next) tell(d.next);
        paintHist();
        paint();
      } catch (e) {} finally { fetching = false; fetched = Date.now(); }
    }
    async function tick() {
      if (working || !visible()) return;
      if (!st) { if (Date.now() - fetched > 1000) refresh(); return; }
      const l = left();
      paint();
      if (l >= LOCK) return;
      // опоздали поставить — не ставим, но за раундом следим дальше
      if (l > 250 && sent !== st.no && o.queued()) {
        sent = st.no;
        const id = await o.place(st.no, st.closeAt - offset);
        if (id) rid = id;
        return;
      }
      if (l > -250) return;
      if (played !== st.no && (o.late || st.result)) {
        played = st.no;
        working = true;
        paint();
        const mine = gen;
        try { await o.reveal(st, () => mine === gen); } catch (e) { console.error(e); } finally {
          working = false;
          paintHist();
          paint();
        }
        return;
      }
      if (Date.now() - fetched > 900) refresh();
    }
    function reset() {
      gen++;
      st = null; played = 0; sent = 0; rid = ''; fetched = 0;
      peekLine.hidden = true;
      paintHist();
      paint();
    }
    setInterval(tick, 200);
    document.addEventListener('casino:tab', (e) => {
      if (working) return;
      if (e.detail !== o.tab) o.leave(); // ушёл со стола — неотправленные ставки без тебя не играют
      reset();
    });
    // другой счёт или вход: отложенные ставки прошлого не играют
    const forget = () => { o.leave(); gen++; if (!working) reset(); };
    document.addEventListener('casino:demo', forget);
    document.addEventListener('casualhub:auth', forget);
    addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') forget(); });
    paintHist();
    paint();
    return { closed, paint, busy: () => working, peek: () => { if (canPeek) refresh(); }, reset };
  }
  const histChip = (text, cls) => Object.assign(el('span', 'kzw-past ' + cls, text), { translate: false });

  // ---------- ракетка ----------
  const K = 0.00012; // тот же, что в functions/_lib/casino.js
  let flight = null; // { rid, stake, start, x, timer, frame }
  const trail = $('kzTrail'), ship = $('kzShip'), sky = $('kzSky'), big = $('kzX');
  const orbitSelect = $('kzRocketBet');
  const orbitLabels = {
    ru: ['На старте', 'В полёте', 'Выигрыш', 'Взрыв', 'Запуск'],
    uk: ['На старті', 'У польоті', 'Виграш', 'Вибух', 'Запуск'],
    en: ['Ready', 'In flight', 'Won', 'Crashed', 'Launching']
  };
  function orbitMode(i) {
    const language = window.CasualLang?.lang || document.documentElement.lang;
    $('orbMode').textContent = (orbitLabels[language] || orbitLabels.ru)[i];
  }
  function orbitLock(locked) {
    $('kzGo').disabled = locked;
    orbitSelect.disabled = locked;
    $('kzRocketOwn').disabled = locked;
    for (const b of $('orbBets').children) b.disabled = locked;
  }
  // своя сумма вместо кнопок: ложится в скрытый список отдельным пунктом — дальше ставка читается как обычно
  const ownOpt = el('option');
  $('kzRocketOwn').addEventListener('input', () => {
    // недописанная или неверная сумма — ставка 0: «Запуск» её не примет, прежняя кнопка не подставится
    const raw = +$('kzRocketOwn').value, v = Number.isInteger(raw) && raw >= 1 ? Math.min(500, raw) : 0;
    if (raw > 500) $('kzRocketOwn').value = v;
    // очередь ставилась на прежнюю сумму — снимаем, чтобы на взлёте не ушла недописанная
    if (queued) { queued = false; paintGo(); }
    ownOpt.value = ownOpt.textContent = String(v);
    orbitSelect.append(ownOpt);
    orbitSelect.value = ownOpt.value;
    for (const item of $('orbBets').children) item.setAttribute('aria-pressed', false);
  });
  for (const opt of orbitSelect.options) {
    const b = el('button','',opt.value);
    b.type = 'button';
    b.setAttribute('aria-pressed', opt.selected);
    b.addEventListener('click', () => {
      if (busy) return;
      orbitSelect.value = opt.value;
      $('kzRocketOwn').value = '';
      for (const item of $('orbBets').children) item.setAttribute('aria-pressed',item === b);
    });
    $('orbBets').append(b);
  }
  orbitMode(0);
  // отдаление камеры: ракета мельчает, звёзды отступают, отметки множителей уезжают вниз
  const marks = el('div', 'orb-marks');
  marks.setAttribute('aria-hidden', 'true');
  marks.translate = false;
  sky.prepend(marks);
  function camera(m, span) {
    sky.style.setProperty('--zoom', Math.max(.45, Math.sqrt(8000 / span)).toFixed(3));
    const out = [];
    let last = 100;
    for (const v of [500, 200, 100, 50, 20, 10, 5, 3, 2, 1.5]) {
      const part = Math.log(v) / K / span;
      if (v > m * 1.6 || part > 1) continue;
      const top = (139 - Math.pow(part, 2.4) * 135) / 1.8;
      if (top < 14 || top > 74 || Math.abs(last - top) < 7) continue;
      last = top;
      const line = el('span', '', '×' + v);
      line.style.top = top.toFixed(2) + '%';
      out.push(line);
    }
    marks.replaceChildren(...out);
  }
  function place2(m) {
    const t = Math.log(Math.max(1, m)) / K, span = Math.max(8000, t * 1.3); // камера отъезжает: ракета не дальше 3/4 неба и не под потолком
    let d = 'M34 139', x = 34, y = 139;
    const progress = Math.min(1, t / 8000);
    if (!still()) {
      for (let i = 1; i <= 32; i++) {
        const ti = t * i / 32;
        x = 34 + ti / span * 266;
        y = 139 - Math.pow(ti / span, 2.4) * 135;
        d += ' L'+x.toFixed(2)+' '+y.toFixed(2);
      }
      ship.style.left = x / 3.2 + '%';
      ship.style.top = y / 1.8 + '%';
      ship.style.rotate = (49 - 24 * progress) + 'deg';
      trail.setAttribute('d', d);
      $('orbArea').setAttribute('d',d+' L'+x+' 159 L34 159Z');
      camera(m, span);
    }
    const seconds = Math.floor(t / 1000);
    $('orbTime').textContent = String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
    $('orbScale').style.width = Math.min(100, Math.log(m)/Math.log(100)*100) + '%';
    big.textContent = '×' + m.toFixed(2);
  }


  const shownM = () => Math.max(1, Math.floor(Math.exp(K * (Date.now() - flight.at)) * 100) / 100);
  function fly() {
    if (!flight) return;
    const now = shownM(), m = flight.auto ? Math.min(now, flight.auto) : now;
    place2(m);
    $('kzCashSum').textContent = Math.floor(flight.stake * Math.round(m * 100) / 100);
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
    sky.dispatchEvent(new CustomEvent('kz:landed', { detail: d.round }));
    const r = d.round, won = r.win > 0;
    place2(won ? r.out : r.x);
    orbitLock(false); orbitMode(won ? 2 : 3); $('orbResult').textContent = won ? '+' + r.win : '';
    sky.className = 'kz-sky ' + (won ? 'won' : 'boom');
    say('', won ? 'good' : 'bad');
    const m = $('kzMsg');
    if (won) m.append(el('span', '', 'Выигрыш'), ' ', Object.assign(el('b', '', '+' + r.win), { translate: false }));
    else m.append(el('span', '', 'Взрыв'), ' ', Object.assign(el('b', '', '×' + r.x.toFixed(2)), { translate: false }));
    if (won) coins(sky, Math.min(60, 10 + Math.round(r.win / r.stake) * 4));
    else burst(ship);
    $('kzGo').hidden = false;
    $('kzCash').hidden = true;
    $('kzAuto').disabled = false;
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
  // ставка на общий запуск no, взлёт в at (время этой страницы) → rid ставки или ''
  async function launch(no, at) {
    queued = false;
    paintGo();
    if (busy || !data) return '';
    const amount = +$('kzRocketBet').value;
    if (amount > data.balance) { say('Не хватает рофланов', 'bad'); return ''; }
    const raw = $('kzAuto').value.trim().replace(',', '.'), auto = raw ? Math.round(+raw * 100) / 100 : 0;
    if (raw && !(auto >= 1.01 && auto <= 100)) { say('Автозабор — от ×1.01 до ×100', 'bad'); return ''; }
    try { localStorage.setItem('casualhub.casino.auto', auto ? String(auto) : ''); } catch (e) {}
    busy = true;
    paintBets();
    say('');
    try {
      const rid = crypto.randomUUID();
      orbitLock(true); orbitMode(4); $('orbResult').textContent = '';
      const d = await api('/casino/rocket', { amount, rid, round: no, at, ...(auto ? { auto } : {}) });
      data = d;
      $('kzBalance').textContent = d.balance;
      orbitMode(1);
      sky.className = 'kz-sky fly';
      $('kzGo').hidden = true;
      $('kzCash').hidden = false;
      $('kzCash').disabled = false;
      $('kzAuto').disabled = true;
      flight = { rid, stake: amount, auto, at };
      let asking = false;
      const who = token();
      flight.timer = setInterval(async () => {
        if (asking || Date.now() < at) return;
        asking = true;
        try {
          const r = await api('/casino/rocket/check', { rid });
          if (r.round && flight && flight.rid === rid) land(r);
        } catch (e) {
          // сменился вход — этот полёт не наш, стол отпускаем
          if (flight && flight.rid === rid && (token() !== who || e.status === 404)) ground();
        } finally { asking = false; }
      }, 500);
      fly();
      return rid;
    } catch (e) {
      orbitLock(false); orbitMode(0); sky.className='kz-sky'; place2(1);
      busy = false;
      await load();
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
      return '';
    }
  }
  // бросить показ полёта: расчёт всё равно на сервере
  function ground() {
    const f = flight;
    if (!f) return;
    flight = null;
    busy = false;
    cancelAnimationFrame(f.frame);
    clearInterval(f.timer);
    orbitLock(false); orbitMode(0); sky.className = 'kz-sky'; place2(1);
    $('kzGo').hidden = false; $('kzCash').hidden = true; $('kzAuto').disabled = false;
    sky.dispatchEvent(new CustomEvent('kz:landed', { detail: null }));
    load();
  }
  // ставка ставится на следующий запуск: ракета стартует сама по таймеру
  let queued = false;
  function paintGo() {
    $('kzGo').querySelector('span').textContent = tr(queued ? 'Отменить ставку' : 'Поставить на запуск');
    $('kzGo').setAttribute('aria-pressed', String(queued));
  }
  $('kzGo').addEventListener('click', () => {
    if (busy || !data || rocket.closed()) return;
    if (!queued && !(+$('kzRocketBet').value >= 1)) return say('Неверная ставка.', 'bad');
    if (!queued && +$('kzRocketBet').value > data.balance) return say('Не хватает рофланов', 'bad');
    queued = !queued;
    say('');
    paintGo();
  });
  const flyChip = (x) => histChip('×' + x.toFixed(2), x >= 2 ? 'kz-green' : 'kz-red');
  let rocket = null;
  rocket = rounds({
    tab: 'rocket', panel: 'kzRocket', late: true,
    chip: (h) => flyChip(h.x),
    queued: () => queued,
    show: (next) => '×' + next.x.toFixed(2),
    repaint: () => { paintGo(); if (!busy) orbitLock(!!rocket?.closed()); },
    leave: () => { queued = false; },
    place: launch,
    // взлёт: свой полёт ведёт launch, остальным показываем ту же ракету, пока сервер не скажет, где она взорвалась
    async reveal(st, same) {
      if (flight) {
        const d = await new Promise((done) => sky.addEventListener('kz:landed', (e) => done(e.detail), { once: true }));
        if (d) await new Promise((done) => setTimeout(done, 1200));
        return;
      }
      const round = async () => api('/casino/round', { game: 'rocket' });
      let now = await round(), x = now.no === st.no ? now.result?.x : now.hist.find((h) => h.no === st.no)?.x;
      const start = st.closeAt - (now.now - Date.now());
      // пришёл, когда ракета давно взорвалась
      if (x !== undefined && Date.now() - start > Math.log(x) / K + 2000) return;
      $('orbResult').textContent = '';
      orbitMode(1);
      sky.className = 'kz-sky fly';
      let asked = Date.now(), asking = false, gone = false;
      await new Promise((done) => {
        const step = () => {
          if (!same() || flight || gone) return done();
          const m = Math.exp(K * Math.max(0, Date.now() - start));
          if (x !== undefined && m >= x) return done();
          if (x === undefined && !asking && Date.now() - asked > 900) {
            asking = true;
            // раунд давно ушёл из ленты (вкладку надолго прятали) — досматривать нечего
            round().then((d) => { x = d.no === st.no ? d.result?.x : d.hist.find((h) => h.no === st.no)?.x; gone = x === undefined && d.no !== st.no; }).catch(() => {}).finally(() => { asking = false; asked = Date.now(); });
          }
          place2(Math.floor(m * 100) / 100);
          if (document.hidden) setTimeout(step, 250); else requestAnimationFrame(step);
        };
        step();
      });
      if (!same() || flight || x === undefined) { if (!flight) { sky.className = 'kz-sky'; orbitMode(0); place2(1); } return; }
      place2(x);
      orbitMode(3);
      sky.className = 'kz-sky boom';
      if (!still()) burst(ship);
      await new Promise((done) => setTimeout(done, 1500));
    },
  });
  paintGo();
  try { $('kzAuto').value = localStorage.getItem('casualhub.casino.auto') || ''; } catch (e) {}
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
      if (h.game === 'wheel') return el('span', 'kz-past ' + (h.win ? 'kz-green' : ''), '×' + h.mult);
      const net = h.win - h.stake;
      return el('span', 'kz-past ' + (net > 0 ? 'kz-green' : ''), (net > 0 ? '+' : '') + net);
    }) : [el('span', 'muted', 'Пока пусто')]));
  }
  function render() {
    $('kzBalance').textContent = data.balance;
    $('kzMax').textContent = data.max;
    paintDemo();
    history();
    paintBets();
  }

  function paintDemo() {
    const tab = document.querySelector('.kz-tabs [aria-selected="true"]')?.dataset.tab;
    const game = GAME_TABS.includes(tab), on = demo.on && game;
    $('kzDemo').hidden = !game;
    $('kzDemo').setAttribute('aria-pressed', demo.on);
    $('kzDemoFill').hidden = !on;
    for (const id of ['kzCoinName', 'thCoinName']) {
      const n = $(id), text = on ? 'Демо-счёт' : 'Рофланы';
      if (n.dataset.text !== text) { n.textContent = text; n.dataset.text = text; }
    }
    document.body.classList.toggle('kz-demo', on);
  }
  // сменить счёт можно только между раундами; слот по событию останавливает автоспин, чтобы тот не пошёл на настоящие
  $('kzDemo').addEventListener('click', async () => {
    if (busy) return;
    demo.on = !demo.on;
    saveDemo();
    data = null;
    bets.clear();
    last = [];
    say(demo.on ? 'Демо-счёт: фишки ненастоящие, выигрыш в рофланы не идёт.' : '');
    document.dispatchEvent(new CustomEvent('casino:demo'));
    await load();
    document.dispatchEvent(new CustomEvent('casino:demo'));
  });
  $('kzDemoFill').addEventListener('click', () => {
    if (busy || !data) return;
    demo.balance = DEMO_START;
    saveDemo();
    data = demoState();
    render();
    document.dispatchEvent(new CustomEvent('casino:demo'));
  });

  function result(round) {
    const m = $('kzMsg'), net = round.win - round.stake;
    say('', net > 0 ? 'good' : net < 0 ? 'bad' : '');
    const part = (label, value) => { const s = el('span'); s.append(el('span', '', label), ' ', Object.assign(el('b', '', value), { translate: false })); return s; };
    if (round.game === 'roulette') m.append(part('Выпало', String(round.n)), ' · ');
    m.append(round.win ? part('Выигрыш', '+' + round.win) : el('span', '', 'Мимо'));
  }

  const WIN = { n: (n, v) => n === v, red: (n) => RED.includes(n), black: (n) => n > 0 && !RED.includes(n), even: (n) => n > 0 && n % 2 === 0, odd: (n) => n % 2 === 1,
    low: (n) => n >= 1 && n <= 18, high: (n) => n >= 19, d: (n, v) => n > 0 && Math.ceil(n / 12) === v, c: (n, v) => n > 0 && (n - 1) % 3 === v - 1 };
  const light = (n) => spots.forEach((s) => s.b.classList.toggle('hit', WIN[s.t](n, s.v)));
  let pending = null; // демо: ставка на общий раунд, посчитается после закрытия
  table = rounds({
    tab: 'roulette', panel: 'kzRoulette',
    chip: (h) => histChip(String(h.n), color(h.n)),
    queued: () => bets.size > 0,
    show: (next) => String(next.n),
    repaint: () => paintBets(),
    leave: () => { bets.clear(); pending = null; },
    async place(no) {
      const list = [...bets.values()].map((b) => ({ ...b })), rid = crypto.randomUUID();
      last = list;
      say('');
      if (demo.on) {
        if (staked() > demo.balance) { bets.clear(); say('Не хватает фишек на демо-счёте', 'bad'); } else pending = { no, list, rid };
        return '';
      }
      try {
        const d = await api('/casino/play', { game: 'roulette', bets: list, rid, round: no });
        data = d;
        $('kzBalance').textContent = d.balance;
        return rid;
      } catch (e) {
        // ставки не остаются на столе: ответ мог потеряться после списания, а следующий раунд поставил бы их ещё раз
        bets.clear();
        await load();
        say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
        return '';
      }
    },
    async reveal(st, same) {
      const n = st.result.n;
      let round = st.mine, after = st;
      const staking = !!round || pending?.no === st.no;
      if (staking) busy = true;
      try {
        paintBets();
        spots.forEach((s) => s.b.classList.remove('hit'));
        if (demo.on && pending?.no === st.no) {
          after = await api('/casino/play', { game: 'roulette', bets: pending.list, rid: pending.rid, round: pending.no });
          round = after.round;
        }
        pending = null;
        // без кадров (вкладку прикрыли) анимация не кончается — раунд не должен из-за неё зависнуть
        await Promise.race([spinWheel(n).catch(() => {}), new Promise((done) => setTimeout(done, 6000))]);
        if (!same()) return;
        if (staking) data = demo.on ? demoState() : after;
        bets.clear();
        if (round) {
          result(round);
          if (round.win > round.stake) coins($('kzWheel'), Math.min(60, 10 + Math.round(round.win / round.stake) * 4));
        } else if (!$('kzRoulette').hidden) say('');
        light(n);
      } catch (e) {
        bets.clear();
        say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
      } finally {
        if (staking) busy = false;
        if (data && !$('kzRoulette').hidden) render();
      }
    },
  });
  $('kzClear').addEventListener('click', () => { bets.clear(); say(''); paintBets(); });
  $('kzAgain').addEventListener('click', () => {
    const sum = last.reduce((s, b) => s + b.amount, 0);
    if (!data || sum > data.balance) return say('Не хватает рофланов', 'bad');
    for (const b of last) bets.set(b.t + (b.v === undefined ? '' : b.v), { ...b });
    paintBets();
  });
  document.querySelectorAll('.kz-pick').forEach((b) => b.addEventListener('click', () => {
    chip = +b.dataset.v;
    document.querySelectorAll('.kz-pick').forEach((x) => x.setAttribute('aria-pressed', x === b));
  }));
  document.querySelectorAll('.kz-tabs button').forEach((b) => b.addEventListener('click', () => {
    if (busy) return;
    document.querySelectorAll('.kz-tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
    $('kzRoulette').hidden = b.dataset.tab !== 'roulette';
    $('kzRocket').hidden = b.dataset.tab !== 'rocket';
    $('kzThunder').hidden = b.dataset.tab !== 'thunder';
    for (const [tab, id] of [['upgrade', 'kzUpgrade'], ['market', 'kzMarket'], ['rich', 'kzRich'], ['bank', 'kzBank'], ['wheel', 'kzWheelTab']]) $(id).hidden = b.dataset.tab !== tab;
    $('kzLimit').hidden = !['roulette', 'rocket', 'wheel'].includes(b.dataset.tab);
    const tune = { thunder: 'thunder', wheel: 'wheel', rocket: 'rocket', upgrade: 'upgrade', market: 'market', rich: 'market', bank: 'market' };
    window.CasualSound?.theme(tune[b.dataset.tab] || 'casino');
    say('');
    document.dispatchEvent(new CustomEvent('casino:tab', { detail: b.dataset.tab }));
    paintDemo();
    // из маркета баланс в шапке остаётся настоящим: возвращаясь к играм, перечитываем свой счёт
    if (GAME_TABS.includes(b.dataset.tab)) load();
  }));
  window.CasualSound?.bgm(true);
  // боковое меню «Нового дизайна» показывает рофланы: отдаём ему то, что сейчас на странице (демо-фишки — не рофланы)
  new MutationObserver(() => {
    const n = $('kzBalance').textContent;
    const tab = document.querySelector('.kz-tabs [aria-selected="true"]')?.dataset.tab;
    if (!(demo.on && GAME_TABS.includes(tab)) && n !== '') document.dispatchEvent(new CustomEvent('casualhub:roflans', { detail: Number(n) }));
  }).observe($('kzBalance'), { childList: true });

  // общее для «Грома» (casino/thunder.js): запросы, баланс и замок, чтобы два режима не играли разом
  window.CasualCasino = Object.freeze({
    api, say, coins, load, rounds, histChip,
    demo: () => demo.on,
    canPeek: () => canPeek && !demo.on,
    data: () => data,
    busy: () => busy,
    lock: (v) => { busy = v; paintBets(); },
    balance: (n) => { $('kzBalance').textContent = n; },
    apply: (d) => { data = d; render(); },
  });

  async function load() {
    const guest = !token();
    $('kzGuest').hidden = !guest;
    $('kzBody').hidden = guest;
    if (guest) { data = null; canPeek = false; bets.clear(); return; }
    try { data = await api('/casino'); canPeek = !!real?.peek; render(); document.dispatchEvent(new CustomEvent('casino:ready')); }
    catch (e) { say(e.message, 'bad'); }
  }
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  document.addEventListener('casualhub:auth', () => { if (!busy) load(); });
  load();
})();
