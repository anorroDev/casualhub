// «Гром Васяна» — показ слота. Весь спин вместе с бонусом уже посчитан сервером (functions/_lib/thunder.js):
// здесь поле только «проигрывает» присланные шаги.
(() => {
  const C = window.CasualCasino, S = () => window.CasualSound;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ART = '/art/v3/casino/';
  const COLS = 6, ROWS = 5, SCATTER = 8, BUY = 100;
  const SYMS = ['crown', 'bowl', 'ringball', 'fish', 'gem-red', 'gem-green', 'gem-blue', 'gem-orange'];
  // те же числа, что PAYS в functions/_lib/thunder.js (десятые доли ставки)
  const PAYS = [[53, 124, 248], [12, 50, 124], [10, 25, 74], [7, 10, 59], [5, 7, 50], [4, 6, 40], [3, 5, 25], [2, 4, 19]];
  const orbOf = (m) => (m >= 100 ? 'orb-red' : m >= 20 ? 'orb-orange' : m >= 6 ? 'orb-green' : 'orb-blue');
  const src = (v) => ART + (v < 0 ? orbOf(-v) : v === SCATTER ? 'temple' : SYMS[v]) + '.webp';

  const stage = $('thStage'), board = $('thBoard'), cat = $('thCat');
  const winBox = $('thWin'), multBox = $('thMult'), freeBox = $('thFree'), banner = $('thBanner');
  let auto = 0, playing = false, turbo = false, buyArmed = 0, armedAt = 0, series = 0;

  const wait = (ms) => new Promise((done) => setTimeout(done, ms * (turbo ? .4 : 1) * (still() ? .5 : 1)));
  const snd = (name, pitch) => S()?.play(name, pitch);
  const anim = (node, frames, ms, more) => {
    if (still()) return Promise.resolve();
    return node.animate(frames, { duration: ms * (turbo ? .4 : 1), fill: 'backwards', ...more }).finished.catch(() => {});
  };
  const pose = (name) => { const s = ART + 'vasyan-' + name + '.webp'; if (cat.getAttribute('src') !== s) cat.src = s; };

  function cell(v) {
    const c = el('span', 'th-cell' + (v < 0 ? ' th-orb' : v === SCATTER ? ' th-scatter' : ''));
    const i = el('img');
    i.src = src(v); i.alt = ''; i.draggable = false; i.decoding = 'async';
    c.append(i);
    if (v < 0) c.append(Object.assign(el('b', '', '×' + -v), { translate: false }));
    c.dataset.v = v;
    return c;
  }
  const columns = Array.from({ length: COLS }, () => { const c = el('div', 'th-col'); board.append(c); return c; });
  const put = (grid) => columns.forEach((col, x) => col.replaceChildren(...grid.slice(x * ROWS, (x + 1) * ROWS).map(cell)));
  // первое поле до игры — просто красивое
  put(Array.from({ length: COLS * ROWS }, (_, i) => (i === 7 ? SCATTER : i === 22 ? -10 : (i * 5 + (i >> 2)) % SYMS.length)));

  const step = () => columns[0].children[0].getBoundingClientRect().height + 4; // высота клетки с зазором

  // новое поле сыплется сверху, столбцы — по очереди
  async function drop(grid) {
    put(grid);
    const h = step();
    await Promise.all(columns.map((col, x) => Promise.all([...col.children].map((c, y) =>
      anim(c, [{ transform: `translateY(${-(ROWS + 1) * h}px)` }, { transform: 'translateY(0)', offset: .82 }, { transform: 'translateY(-7%)', offset: .91 }, { transform: 'translateY(0)' }],
        430, { delay: (x * 55 + (ROWS - y) * 22) * (turbo ? .4 : 1), easing: 'cubic-bezier(.45,.05,.6,1)' })))));
    snd('fall');
  }

  // выигравшие взрываются, уцелевшие падают на их место, сверху — новые
  async function tumble(prev, grid, wins) {
    const gone = new Set(wins.map((w) => w[0]));
    const cells = columns.flatMap((c) => [...c.children]);
    const hit = cells.filter((c, i) => gone.has(prev[i]));
    hit.forEach((c) => c.classList.add('th-hit'));
    await wait(420);
    snd('pop');
    await Promise.all(hit.map((c) => anim(c, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.28)', opacity: 1, offset: .45 }, { transform: 'scale(.2)', opacity: 0 }], 300, { fill: 'forwards' })));
    put(grid);
    const h = step(), moves = [];
    columns.forEach((col, x) => {
      const old = prev.slice(x * ROWS, (x + 1) * ROWS);
      const kept = old.map((v, y) => (gone.has(v) ? -1 : y)).filter((y) => y >= 0);
      const fresh = ROWS - kept.length;
      [...col.children].forEach((c, y) => {
        const dy = y < fresh ? fresh : y - kept[y - fresh];
        if (dy) moves.push(anim(c, [{ transform: `translateY(${-dy * h}px)` }, { transform: 'translateY(0)', offset: .85 }, { transform: 'translateY(-6%)', offset: .93 }, { transform: 'translateY(0)' }], 300, { delay: x * 30 * (turbo ? .4 : 1), easing: 'ease-in' }));
      });
    });
    await Promise.all(moves);
    snd('fall');
    await wait(120);
  }

  // молния летит от Васяна в каждый шар
  async function lightning() {
    const orbs = [...board.querySelectorAll('.th-orb')];
    if (!orbs.length) return;
    pose('wind');
    await wait(260);
    pose('throw');
    const from = cat.getBoundingClientRect(), box = stage.getBoundingClientRect();
    for (const o of orbs) {
      const to = o.getBoundingClientRect();
      const x1 = from.left + from.width * .2 - box.left, y1 = from.top + from.height * .35 - box.top;
      const x2 = to.left + to.width / 2 - box.left, y2 = to.top + to.height / 2 - box.top;
      const bolt = el('span', 'th-bolt');
      bolt.style.left = x1 + 'px'; bolt.style.top = y1 + 'px';
      bolt.style.width = Math.hypot(x2 - x1, y2 - y1) + 'px';
      bolt.style.rotate = Math.atan2(y2 - y1, x2 - x1) + 'rad';
      stage.append(bolt);
      snd('zap', .9 + Math.random() * .3);
      anim(bolt, [{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: .3, offset: .45 }, { opacity: 1, offset: .6 }, { opacity: 0 }], 320).then(() => bolt.remove());
      if (still()) bolt.remove();
      anim(o, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], 300);
      await wait(150);
    }
    await wait(200);
  }

  const money = (tenths, bet) => Math.floor(tenths * bet / 10);
  function showWin(n) {
    winBox.textContent = n;
    winBox.parentNode.classList.toggle('on', n > 0);
  }
  // счётчик докручивается до суммы
  async function count(node, from, to, ms) {
    if (still() || turbo) { node.textContent = to; return; }
    const t0 = performance.now();
    await new Promise((done) => {
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        node.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
  }

  // заставка: «Крупный выигрыш», начало и конец бонуса. Нажатие — дальше
  async function splash(title, value, ms, cls) {
    banner.className = 'th-banner' + (cls ? ' ' + cls : '');
    $('thBannerT').textContent = title;
    const v = $('thBannerV');
    v.textContent = '';
    banner.hidden = false;
    snd('fanfare');
    anim(banner.firstElementChild, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: .7 }, { transform: 'scale(1)' }], 420);
    let skip;
    const clicked = new Promise((done) => { skip = done; banner.addEventListener('click', done, { once: true }); });
    if (value != null) count(v, 0, value, Math.min(1400, ms * .7));
    await Promise.race([clicked, wait(ms)]);
    banner.removeEventListener('click', skip);
    banner.hidden = true;
  }

  function night(on) {
    stage.classList.toggle('th-night', on);
    freeBox.parentNode.hidden = !on;
    S()?.theme(on ? 'bonus' : 'thunder');
  }

  // один спин (обычный или бесплатный); total — выиграно до него, в десятых ставки
  async function spinShow(s, total, bet) {
    pose('calm');
    multBox.parentNode.hidden = true;
    let pay = 0;
    await drop(s.steps[0].g);
    for (let i = 0; i < s.steps.length; i++) {
      const { g, w } = s.steps[i];
      if (!w.length) break;
      for (const [, , p] of w) pay += p;
      showWin(money(total + pay, bet));
      await tumble(g, s.steps[i + 1].g, w);
    }
    if (s.mult > 1 && pay) {
      await lightning();
      multBox.textContent = '×' + s.mult;
      multBox.parentNode.hidden = false;
      anim(multBox.parentNode, [{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], 300);
      await wait(350);
    }
    if (s.win) {
      await count(winBox, money(total + pay, bet), money(total + s.win, bet), 600);
      winBox.parentNode.classList.add('on');
    }
    if (s.scatters >= 4 || (s.bank !== undefined && s.scatters >= 3 && stage.classList.contains('th-night'))) {
      board.querySelectorAll('.th-scatter').forEach((c) => c.classList.add('th-hit'));
      snd('good');
      await wait(700);
    }
  }

  async function show(script, bet) {
    showWin(0);
    let total = 0;
    const [first, ...free] = script.spins;
    await spinShow(first, 0, bet);
    total += first.win;
    if (script.bonus) {
      pose('win');
      await splash('Бесплатные спины', 15, 2600, 'th-bonus');
      night(true);
      let left = 15;
      freeBox.textContent = left;
      for (const s of free) {
        freeBox.textContent = --left;
        await spinShow(s, total, bet);
        total += s.win;
        left = s.free;
        freeBox.textContent = left;
        await wait(250);
      }
      pose('win');
      await splash('Выиграно в бонусе', money(script.total, bet), 3200, 'th-bonus');
      night(false);
      multBox.parentNode.hidden = true;
    }
    showWin(money(script.total, bet));
    const x = script.total / 10;
    if (x >= 10) {
      pose('win');
      await splash(x >= 100 ? 'Эпичный выигрыш' : x >= 30 ? 'Огромный выигрыш' : 'Крупный выигрыш', money(script.total, bet), 2600);
    } else if (script.total) { snd('win'); if (x >= 2) pose('win'); }
  }

  const betNow = () => +$('thBet').value;
  const ante = () => $('thAnte').getAttribute('aria-pressed') === 'true';
  const stakeNow = (mode) => (mode === 'buy' ? betNow() * BUY : mode === 'ante' ? betNow() * 5 / 4 : betNow());

  function paint() {
    $('thSpin').disabled = playing && !auto;
    $('thSpin').querySelector('span').textContent = auto ? 'Стоп' : 'Крутить';
    for (const id of ['thBet', 'thAnte', 'thAuto']) $(id).disabled = playing || auto > 0;
    $('thBuy').disabled = playing || auto > 0 || ante();
    $('thStake').textContent = stakeNow(ante() ? 'ante' : 'spin');
    $('thLeft').textContent = auto || '';
    if (!buyArmed) { $('thBuy').querySelector('span').textContent = 'Купить бонус'; $('thBuySum').textContent = stakeNow('buy'); }
  }

  async function once(mode) {
    const data = C.data();
    if (playing || C.busy() || !data) return null;
    const bet = betNow(), stake = stakeNow(mode);
    if (stake > data.balance) { C.say('Не хватает рофланов', 'bad'); return null; }
    playing = true;
    C.lock(true);
    C.say('');
    paint();
    let out = null;
    try {
      const d = await C.api('/casino/play', { game: 'thunder', mode, amount: bet, rid: crypto.randomUUID() });
      C.balance(d.balance - d.round.win);
      if (d.script) await show({ ...d.script, total: d.round.win * 10 / bet }, bet).catch((e) => console.error(e));
      C.apply(d);
      C.say(d.round.win ? 'Выигрыш' : 'Мимо', d.round.win > d.round.stake ? 'good' : 'bad');
      if (d.round.win) $('kzMsg').append(' ', Object.assign(el('b', '', '+' + d.round.win), { translate: false }));
      if (d.round.win > d.round.stake) C.coins(stage, Math.min(60, 10 + Math.round(d.round.win / d.round.stake) * 3));
      out = d.round;
    } catch (e) {
      await C.load();
      C.say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
    } finally {
      night(false);
      playing = false;
      C.lock(false);
      paint();
    }
    return out;
  }

  // чей вход сейчас: серия автоспина не должна тратить рофланы другого аккаунта
  const who = () => (localStorage.getItem('ocenshik.user.v1') || '') + (localStorage.getItem('casualhub.tokens.v1') || '');

  // кнопка: один спин или серия автоспина; серия встаёт на бонусе, отказе, смене входа и по «Стоп»
  $('thSpin').addEventListener('click', async () => {
    if (auto) { auto = 0; series++; paint(); return; }
    const mode = ante() ? 'ante' : 'spin';
    auto = +$('thAuto').value;
    if (!auto) { await once(mode); return; }
    const mine = ++series, owner = who();
    while (mine === series && auto > 0 && !$('kzThunder').hidden && who() === owner) {
      auto--;
      const round = await once(mode);
      if (!round || round.bonus) break;
      await wait(350);
    }
    // остановленную серию уже могла сменить новая: её не трогаем
    if (mine !== series) return;
    auto = 0;
    paint();
  });
  // покупка дорогая: первое нажатие спрашивает, второе (не раньше полсекунды — не двойной щелчок) покупает
  $('thBuy').addEventListener('click', () => {
    if (buyArmed) {
      if (Date.now() - armedAt < 500) return;
      clearTimeout(buyArmed); buyArmed = 0; once('buy'); paint(); return;
    }
    $('thBuy').querySelector('span').textContent = 'Точно купить?';
    armedAt = Date.now();
    buyArmed = setTimeout(() => { buyArmed = 0; paint(); }, 3000);
  });
  $('thBet').addEventListener('change', () => { clearTimeout(buyArmed); buyArmed = 0; paytable(); paint(); });
  $('thAnte').addEventListener('click', (e) => { e.currentTarget.setAttribute('aria-pressed', String(!ante())); paint(); });
  $('thTurbo').addEventListener('click', (e) => { turbo = !turbo; e.currentTarget.setAttribute('aria-pressed', String(turbo)); });

  // таблица выплат — в рофланах при выбранной ставке
  function paytable() {
    const bet = betNow();
    $('thPays').replaceChildren(...SYMS.map((s, i) => {
      const li = el('li'), img = el('img');
      img.src = ART + s + '.webp'; img.alt = ''; img.loading = 'lazy';
      li.append(img, Object.assign(el('b', '', PAYS[i].map((p) => money(p, bet)).join(' · ')), { translate: false }));
      return li;
    }));
  }
  paytable();
  paint();
  // картинки поз и молний — заранее, чтобы не мигали в первом спине
  $('kzThunder').addEventListener('pointerover', () => {
    for (const n of ['vasyan-wind', 'vasyan-throw', 'vasyan-win', 'orb-blue', 'orb-green', 'orb-orange', 'orb-red']) new Image().src = ART + n + '.webp';
  }, { once: true });
})();
