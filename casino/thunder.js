// «Гром Васяна» — показ слота и всё управление им: ставка, автоспин, приветствие, гайд, настройки. Весь спин вместе
// с бонусом уже посчитан сервером (functions/_lib/thunder.js): здесь поле только «проигрывает» присланные шаги.
(() => {
  const C = window.CasualCasino, S = () => window.CasualSound;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; return n; };
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ART = '/art/v3/casino/';
  const COLS = 6, ROWS = 5, SCATTER = 8, BUY = 10, SUPER = 50, FREE = 10;
  const SYMS = ['crown', 'bowl', 'ringball', 'fish', 'gem-red', 'gem-green', 'gem-blue', 'gem-orange'];
  // те же числа, что PAYS и BETS в functions/_lib/thunder.js (выплаты — десятые доли ставки)
  const PAYS = [[32, 75, 150], [8, 26, 70], [6, 17, 44], [4, 10, 32], [3, 7, 22], [2, 6, 18], [2, 5, 15], [2, 4, 12]];
  const BETS = [1, 2, 4, 8, 12, 20, 40, 80, 100, 200, 300, 500];
  // узоры — копия PATTERNS из functions/_lib/thunder.js (сверяет тест): [название, выплата за гемы и за предметы, клетки]
  const PATTERNS = [["Квадрат", [2, 4], ["##", "##"]], ["Крест", [8, 16], [".#.", "###", ".#."]], ["Косой крест", [8, 16], ["#.#", ".#.", "#.#"]], ["Углы", [15, 30], ["#....#", "......", "......", "......", "#....#"]], ["Диагональ", [20, 40], ["#....", ".#...", "..#..", "...#.", "....#"]], ["Столбец", [20, 40], ["#", "#", "#", "#", "#"]], ["Ряд", [100, 200], ["######"]]];
  const LINE = ['#ffd84a', '#ff9d42', '#ff7ab8', '#4ee6c4', '#ff5d5d', '#6dff7a', '#5db8ff', '#ffb347'];
  // экраны выигрыша: с какого числа ставок, название, фон, герой и что сыплется
  const TIERS = [
    { x: 10, name: 'Big Win', bg: 'sky-day', hero: 'cat', rain: ['cracker', 'sushi', 'drumstick', 'ball'] },
    { x: 25, name: 'Mega Win', bg: 'sky-day', hero: 'vasyan-win', rain: ['fish', 'bowl-food', 'cracker', 'sushi'] },
    { x: 50, name: 'Ultra Win', bg: 'sky-storm', hero: 'vasyan-wind', rain: ['orb-blue', 'orb-green', 'cuke', 'robot'] },
    { x: 100, name: 'Epic Win', bg: 'sky-storm', hero: 'vasyan-throw', rain: ['gem-red', 'gem-blue', 'gem-green', 'gem-orange'] },
    { x: 500, name: 'Legendary Win', bg: 'god', hero: '', rain: ['orb-orange', 'orb-red', 'crown', 'ringball'] },
    { x: 5000, name: 'God Win', bg: 'space', hero: 'rocket', rain: ['crown', 'temple', 'fish', 'drumstick', 'orb-red', 'gem-red', 'cat'] },
  ];
  const orbOf = (m) => (m >= 100 ? 'orb-red' : m >= 20 ? 'orb-orange' : m >= 6 ? 'orb-green' : 'orb-blue');
  const src = (v) => ART + (v < 0 ? orbOf(-v) : v === SCATTER ? 'temple' : SYMS[v]) + '.webp';

  const game = $('thGame'), stage = $('thStage'), board = $('thBoard'), cat = $('thCat'), lines = $('thLines'), fx = $('thFx');
  const winBox = $('thWin'), multBox = $('thMult'), freeBox = $('thFree'), banner = $('thBanner');
  const KEY = 'casualhub.thunder.v1';
  let cfg = { turbo: false, skip: false, lines: true, greet: true, bet: 20 };
  try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} };
  let auto = 0, playing = false, ante = false, series = 0, balance = null;

  const wait = (ms) => new Promise((done) => setTimeout(done, ms * (cfg.turbo ? .4 : 1) * (still() ? .5 : 1)));
  const snd = (name, pitch) => S()?.play(name, pitch);
  const anim = (node, frames, ms, more) => {
    if (still()) return Promise.resolve();
    return node.animate(frames, { duration: ms * (cfg.turbo ? .4 : 1), fill: 'backwards', ...more }).finished.catch(() => {});
  };
  // позы замаха и броска нарисованы лицом влево: если поле правее, Васян разворачивается к нему
  const boardRight = () => { const c = cat.getBoundingClientRect(), b = board.getBoundingClientRect(); return b.left + b.width / 2 > c.left + c.width / 2; };
  const pose = (name) => {
    const s = ART + 'vasyan-' + name + '.webp';
    if (cat.getAttribute('src') !== s) cat.src = s;
    cat.classList.toggle('th-turn', (name === 'wind' || name === 'throw') && boardRight());
  };
  const say = (text, value, cls) => {
    const m = $('thMsg');
    m.className = 'th-msg' + (cls ? ' ' + cls : '');
    m.textContent = text || '';
    if (value != null) m.append(' ', Object.assign(el('b', '', value), { translate: false }));
  };

  // ---------- эффекты ----------
  const shake = () => anim(game, [{ translate: '0 0' }, { translate: '-6px 3px' }, { translate: '5px -3px' }, { translate: '-3px 2px' }, { translate: '0 0' }], 320);
  function flash(power = .75) {
    if (fx.querySelector('.th-flash')) return; // вспышки не накладываются: иначе подтормаживающая вкладка белеет целиком
    const f = el('span', 'th-flash');
    fx.append(f);
    anim(f, [{ opacity: power }, { opacity: 0 }], 260).then(() => f.remove());
    if (still()) f.remove();
  }
  // искры из клетки
  function sparks(node, color, n = 8) {
    if (still()) return;
    const r = node.getBoundingClientRect(), box = game.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const p = el('span', 'th-spark');
      p.style.left = r.left - box.left + r.width / 2 + 'px';
      p.style.top = r.top - box.top + r.height / 2 + 'px';
      p.style.background = color;
      fx.append(p);
      const a = Math.random() * 7, far = 24 + Math.random() * 50;
      p.animate([{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * far}px, ${Math.sin(a) * far}px) scale(0)`, opacity: 0 }],
        { duration: 350 + Math.random() * 300, easing: 'cubic-bezier(.15,.7,.3,1)' }).onfinish = () => p.remove();
    }
  }
  // дождь из картинок поверх всего слота
  function rain(names, n) {
    if (still()) return;
    const h = game.clientHeight;
    for (let i = 0; i < n; i++) {
      const p = el('img', 'th-drop');
      p.src = ART + names[i % names.length] + '.webp';
      p.alt = '';
      const size = 26 + Math.random() * 34;
      p.style.width = size + 'px';
      p.style.left = Math.random() * 94 + '%';
      fx.append(p);
      p.animate([{ transform: `translateY(${-size - 20}px) rotate(0deg)` }, { transform: `translateY(${h + 20}px) rotate(${Math.random() * 720 - 360}deg)` }],
        { duration: 1100 + Math.random() * 1200, delay: Math.random() * 900, easing: 'cubic-bezier(.35,.05,.75,.7)', fill: 'backwards' }).onfinish = () => p.remove();
    }
  }

  // ---------- поле ----------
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
  const cells = () => columns.flatMap((c) => [...c.children]);
  const put = (grid) => columns.forEach((col, x) => col.replaceChildren(...grid.slice(x * ROWS, (x + 1) * ROWS).map(cell)));
  // первое поле до игры — просто красивое
  put(Array.from({ length: COLS * ROWS }, (_, i) => (i === 7 ? SCATTER : i === 22 ? -10 : (i * 5 + (i >> 2)) % SYMS.length)));

  const step = () => columns[0].children[0].offsetHeight + (parseFloat(getComputedStyle(columns[0]).rowGap) || 0);

  // новое поле сыплется сверху, столбцы — по очереди; три храма — последние столбцы падают медленнее («а вдруг четвёртый»)
  async function drop(grid) {
    lines.replaceChildren();
    put(grid);
    const h = step();
    let temples = 0, late = 0;
    const runs = columns.map((col, x) => {
      const tease = temples >= 3;
      if (tease) late += 420;
      temples += grid.slice(x * ROWS, (x + 1) * ROWS).filter((v) => v === SCATTER).length;
      const wait1 = x * 55 + late;
      const run = Promise.all([...col.children].map((c, y) => anim(c, [{ transform: `translateY(${-(ROWS + 1) * h}px)` }, { transform: 'translateY(0)', offset: .82 }, { transform: 'translateY(-7%)', offset: .91 }, { transform: 'translateY(0)' }],
        430, { delay: (wait1 + (ROWS - y) * 22) * (cfg.turbo ? .4 : 1), easing: 'cubic-bezier(.45,.05,.6,1)' })));
      if (tease && !still()) { col.classList.add('th-tease'); snd('tick'); }
      return run.then(() => { col.classList.remove('th-tease'); snd('fall', 1 + x * .06); });
    });
    await Promise.all(runs);
    for (const c of board.querySelectorAll('.th-scatter')) anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], 380);
  }

  // линия через сыгравшие символы одного вида: слева направо, с точками и подписью «сколько · сколько принесли»
  function drawLine(sym, idx, label) {
    const box = lines.getBoundingClientRect(), all = cells();
    const pts = idx.map((i) => { const r = all[i].getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; });
    const d = 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
    const g = svg('g', {});
    g.append(svg('path', { d, class: 'th-line-back' }), svg('path', { d, class: 'th-line', stroke: LINE[sym] }));
    for (const [x, y] of pts) g.append(svg('circle', { cx: x, cy: y, r: 6, fill: LINE[sym], class: 'th-dot' }));
    const [mx, my] = pts[pts.length >> 1];
    const t = svg('g', { class: 'th-tag' });
    const w = label.length * 8.5 + 16;
    const tx = Math.min(box.width - w / 2 - 2, Math.max(w / 2 + 2, mx));
    t.append(svg('rect', { x: tx - w / 2, y: my - 13, width: w, height: 26, rx: 13, stroke: LINE[sym] }), svg('text', { x: tx, y: my + 5 }, label));
    g.append(t);
    lines.append(g);
    const path = g.children[1], len = path.getTotalLength();
    path.style.strokeDasharray = len;
    anim(path, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], 420, { easing: 'ease-out' });
    anim(t, [{ opacity: 0 }, { opacity: 1 }], 200, { delay: 260 * (cfg.turbo ? .4 : 1) });
  }

  // выигравшие подсвечиваются и соединяются линиями, взрываются, уцелевшие падают на их место, сверху — новые
  async function tumble(prev, grid, wins, bet) {
    const gone = new Set(wins.map((w) => w[0]));
    const hit = cells().filter((c, i) => gone.has(prev[i]));
    hit.forEach((c) => c.classList.add('th-hit'));
    board.classList.add('th-dim');
    let k = 0;
    for (const [sym, n, p, pat, shape] of wins) {
      lines.replaceChildren();
      // выигрыш за узор — подсвечиваем его клетки, за количество — все одинаковые
      const idx = shape || prev.map((v, i) => (v === sym ? i : -1)).filter((i) => i >= 0);
      if (cfg.lines) drawLine(sym, idx, `${shape ? PATTERNS[pat][0] : n} · +${shown(p, bet)}`);
      cells().forEach((c, i) => { if (idx.includes(i)) anim(c, [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], 420); });
      snd('good', 1 + k++ * .12);
      await wait(cfg.lines ? 850 : 380);
    }
    lines.replaceChildren();
    board.classList.remove('th-dim');
    snd('pop');
    hit.forEach((c) => sparks(c, LINE[+c.dataset.v]));
    shake();
    await Promise.all(hit.map((c) => anim(c, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.32)', opacity: 1, offset: .45 }, { transform: 'scale(.2)', opacity: 0 }], 300, { fill: 'forwards' })));
    put(grid);
    const h = step(), moves = [];
    columns.forEach((col, x) => {
      const old = prev.slice(x * ROWS, (x + 1) * ROWS);
      const kept = old.map((v, y) => (gone.has(v) ? -1 : y)).filter((y) => y >= 0);
      const fresh = ROWS - kept.length;
      [...col.children].forEach((c, y) => {
        const dy = y < fresh ? fresh : y - kept[y - fresh];
        if (dy) moves.push(anim(c, [{ transform: `translateY(${-dy * h}px)` }, { transform: 'translateY(0)', offset: .85 }, { transform: 'translateY(-6%)', offset: .93 }, { transform: 'translateY(0)' }], 300, { delay: x * 30 * (cfg.turbo ? .4 : 1), easing: 'ease-in' }));
      });
    });
    await Promise.all(moves);
    snd('fall');
    await wait(120);
  }

  // ---------- молнии ----------
  // ломаная молния: середина отрезка раз за разом уезжает вбок
  function jag(x1, y1, x2, y2, spread, depth = 5) {
    let pts = [[x1, y1], [x2, y2]];
    for (let d = 0; d < depth; d++, spread /= 2) {
      const next = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = Math.hypot(bx - ax, by - ay) || 1, off = (Math.random() - .5) * spread;
        next.push([(ax + bx) / 2 - (by - ay) / len * off, (ay + by) / 2 + (bx - ax) / len * off], pts[i]);
      }
      pts = next;
    }
    return pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  }
  // разряд на поле автомата: paths() заново отдаёт ломаные каждые 55 мс — ток дрожит, пока не пройдёт ms
  function discharge(ms, width, paths) {
    if (still()) return;
    const box = document.createElementNS(NS, 'svg');
    box.setAttribute('class', 'th-arcs');
    box.setAttribute('aria-hidden', 'true');
    const draw = () => box.replaceChildren(...paths().flatMap(([points, k = 1]) => ['glow', 'core'].map((cls) => {
      const line = document.createElementNS(NS, 'polyline');
      line.setAttribute('points', points);
      line.setAttribute('class', cls);
      line.setAttribute('stroke-width', width * k * (cls === 'glow' ? 3.2 : 1));
      return line;
    })));
    draw();
    stage.append(box);
    const timer = setInterval(draw, 55);
    setTimeout(() => { clearInterval(timer); box.remove(); }, ms * (cfg.turbo ? .4 : 1));
  }
  // где узел на поле сейчас: мерим заново при каждом рисунке, иначе прокрутка страницы уводит дуги в сторону
  const centre = (node) => { const r = node.getBoundingClientRect(), box = stage.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top, r.width / 2]; };
  // треск вокруг шара: короткие дуги по кругу и наружу
  function crackle(orb, ms) {
    discharge(ms, 2.2, () => {
      const [x, y, r] = centre(orb);
      return Array.from({ length: 6 }, () => {
        const a = Math.random() * 7, b = a + .6 + Math.random() * 1.4, out = r * (.8 + Math.random() * .7);
        return [jag(x + Math.cos(a) * r * .75, y + Math.sin(a) * r * .75, x + Math.cos(b) * out, y + Math.sin(b) * out, r * .7, 3)];
      });
    });
  }

  // молния бьёт от Васяна в каждый шар по одному разу: шар на миг трясётся под током
  async function lightning() {
    const orbs = [...board.querySelectorAll('.th-orb')];
    if (!orbs.length) return;
    pose('wind');
    await wait(260);
    pose('throw');
    // из кончика молнии в лапе (у развёрнутого она справа)
    const hand = () => {
      const from = cat.getBoundingClientRect(), box = stage.getBoundingClientRect();
      return [from.left + from.width * (cat.classList.contains('th-turn') ? .93 : .07) - box.left, from.top + from.height * .46 - box.top];
    };
    for (const o of orbs) {
      discharge(260, 4.5, () => {
        const [x1, y1] = hand(), [x2, y2] = centre(o);
        const main = jag(x1, y1, x2, y2, Math.hypot(x2 - x1, y2 - y1) * .28), mid = main.split(' ')[10 + Math.floor(Math.random() * 12)].split(',').map(Number);
        return [[main], [jag(mid[0], mid[1], mid[0] + (Math.random() - .5) * 120, mid[1] + (Math.random() - .5) * 120, 40, 4), .45]];
      });
      o.classList.add('th-zapped');
      crackle(o, 320);
      snd('zap', .9 + Math.random() * .3);
      flash();
      shake();
      sparks(o, '#bfe0ff', 22);
      anim(o, [{ transform: 'scale(1)' }, { transform: 'scale(1.45)' }, { transform: 'scale(1)' }], 300);
      await wait(340);
      o.classList.remove('th-zapped'); // ударило и отпустило
    }
    await wait(160);
  }

  const money = (tenths, bet) => Math.floor(tenths * bet / 10);
  // на мелких ставках выигрыш бывает меньше рофлана — не «+0», а «<1» (сервер его разыграет)
  const shown = (tenths, bet) => (tenths && tenths * bet < 10 ? '<1' : money(tenths, bet));
  function showWin(n) {
    winBox.textContent = n;
    winBox.parentNode.classList.toggle('on', n !== 0);
  }
  // счётчик докручивается до суммы
  async function count(node, from, to, ms) {
    if (still() || cfg.turbo || from === to) { node.textContent = to; return; }
    const t0 = performance.now();
    await new Promise((done) => {
      const tick = (now) => {
        const k = Math.min(1, Math.max(0, (now - t0) / ms));
        node.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
  }

  // ---------- заставки ----------
  // частица в точке (x, y) слота, летит по кадрам и исчезает; на заставке — под названием и суммой
  function bit(cls, x, y, frames, ms, color) {
    const p = el('span', cls);
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    if (color) p.style.background = color;
    (banner.hidden ? fx : banner).append(p);
    p.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => p.remove();
  }
  const at = (dx, dy, k = 1, turn = 0) => `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(${k}) rotate(${turn}deg)`;
  // салют: кольцо искр и звёзды
  function firework() {
    const x = game.clientWidth * (.1 + Math.random() * .8), y = game.clientHeight * (.08 + Math.random() * .5);
    const color = LINE[Math.floor(Math.random() * LINE.length)];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, far = 60 + Math.random() * 70;
      bit(i % 3 ? 'th-spark' : 'th-star', x, y, [{ transform: at(0, 0, 1.4), opacity: 1 }, { transform: at(Math.cos(a) * far, Math.sin(a) * far, 1), opacity: 1, offset: .7 },
        { transform: at(Math.cos(a) * far, Math.sin(a) * far + 30, .1), opacity: 0 }], 800 + Math.random() * 300, color);
    }
  }
  // фонтан монет снизу: взлетают веером и падают, переворачиваясь
  function fountain(n) {
    const x = game.clientWidth / 2, y = game.clientHeight - 10;
    for (let i = 0; i < n; i++) {
      const dx = (Math.random() - .5) * game.clientWidth, up = game.clientHeight * (.35 + Math.random() * .5);
      bit('th-coin', x, y, [{ transform: at(0, 0, .5) }, { transform: at(dx * .6, -up, 1.2, 360), offset: .45 }, { transform: at(dx, 40, 1, 900) }], 1300 + Math.random() * 700);
    }
  }
  // молния через весь экран
  function strike() {
    const x = game.clientWidth * (.1 + Math.random() * .8);
    bit('th-strike', x, game.clientHeight * .3, [{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: .2, offset: .3 }, { opacity: 1, offset: .45 }, { opacity: 0 }], 420);
    flash(.22);
    snd('zap', .8 + Math.random() * .4);
  }
  // пока заставка на экране — салюты и монеты; чем выше ступень, тем гуще, с третьей — молнии, с пятой — тряска
  let party = 0;
  function celebrate(level) {
    clearInterval(party);
    if (still()) return;
    let n = 0;
    const tick = () => {
      if (banner.hidden) { clearInterval(party); return; }
      n++;
      if (banner.childElementCount > 150) return; // вкладка подтормаживает — новые частицы не копим
      firework();
      if (level >= 2) fountain(5 + level * 3);
      if (level >= 3 && n % 2 === 0) strike();
      if (level >= 5) { firework(); shake(); }
    };
    tick();
    party = setInterval(tick, Math.max(260, 700 - level * 80));
  }
  function dress(title, bg, hero, kind) {
    banner.className = 'th-banner ' + kind;
    banner.style.backgroundImage = `url(${ART}${bg}.webp)`;
    $('thBannerT').textContent = title;
    let img = banner.querySelector('.th-hero');
    if (!img) { img = el('img', 'th-hero'); img.alt = ''; banner.children[1].prepend(img); }
    img.hidden = !hero;
    if (hero) img.src = ART + hero + '.webp';
  }
  const pop = () => {
    anim($('thBannerT'), [{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: .7 }, { transform: 'scale(1)' }], 420);
    const hero = banner.querySelector('.th-hero');
    if (hero && !hero.hidden) anim(hero, [{ transform: 'translateY(40px) scale(.6)', opacity: 0 }, { transform: 'translateY(-8px) scale(1.06)', opacity: 1, offset: .7 }, { transform: 'none' }], 500);
    flash();
    shake();
  };
  const press = (ms) => {
    let done;
    const p = new Promise((res) => { done = res; });
    banner.addEventListener('click', done, { once: true });
    const t = setTimeout(done, ms);
    return p.then(() => { clearTimeout(t); banner.removeEventListener('click', done); });
  };
  // начало и конец бонуса
  async function splash(title, value, bg, hero, names) {
    dress(title, bg, hero, 'th-bonus');
    $('thBannerV').textContent = value;
    banner.hidden = false;
    snd('fanfare');
    pop();
    rain(names, 40);
    celebrate(2);
    await press(cfg.turbo ? 1800 : 3400);
    banner.hidden = true;
  }
  // крупный выигрыш: сумма растёт, и по пути экран поднимается по ступеням; нажатие — сразу к итогу, второе — закрыть
  async function bigWin(win, bet) {
    const top = TIERS.filter((t) => win >= t.x * bet).length;
    if (!top || cfg.skip) return false;
    let at = -1, jumped = false;
    const level = (i) => {
      at = i;
      const t = TIERS[i];
      dress(t.name, t.bg, t.hero, 'th-t' + (i + 1));
      snd('fanfare', 1 + i * .07);
      pop();
      rain(t.rain, 22 + i * 12);
      fountain(14 + i * 8);
      celebrate(i + 1);
    };
    banner.hidden = false;
    level(0);
    const jump = () => { jumped = true; };
    banner.addEventListener('click', jump, { once: true });
    const total = (cfg.turbo ? .5 : 1) * (1600 + top * 1100), t0 = performance.now(), out = $('thBannerV');
    if (!still()) {
      await new Promise((done) => {
        let last = 0;
        const tick = (now) => {
          const k = jumped ? 1 : Math.min(1, Math.max(0, (now - t0) / total));
          const n = Math.round(win * (k < 1 ? k ** 1.6 : 1));
          out.textContent = n;
          while (at + 1 < top && n >= TIERS[at + 1].x * bet) level(at + 1);
          if (now - last > 90 && k < 1) { snd('coin', .8 + k); last = now; }
          if (k < 1) requestAnimationFrame(tick); else done();
        };
        requestAnimationFrame(tick);
      });
    } else level(top - 1);
    out.textContent = win;
    banner.removeEventListener('click', jump);
    rain(TIERS[top - 1].rain, 30);
    await press(cfg.turbo ? 1500 : 3200);
    banner.hidden = true;
    return true;
  }

  function night(on, big) {
    game.classList.toggle('th-night', on);
    if (!on) game.classList.remove('th-super');
    freeBox.parentNode.hidden = !on;
    S()?.theme(on ? (big ? 'super' : 'bonus') : 'thunder');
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
      await tumble(g, s.steps[i + 1].g, w, bet);
      showWin(shown(total + pay, bet));
      say('Выигрыш', '+' + shown(total + pay, bet), 'good');
    }
    if (s.mult > 1 && pay) {
      await lightning();
      multBox.textContent = '×' + s.mult;
      multBox.parentNode.hidden = false;
      anim(multBox.parentNode, [{ transform: 'scale(1.8)' }, { transform: 'scale(1)' }], 350);
      await wait(350);
    }
    if (s.win) {
      await count(winBox, money(total + pay, bet), money(total + s.win, bet), 600);
      showWin(shown(total + s.win, bet));
      winBox.parentNode.classList.add('on');
      anim(winBox.parentNode, [{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 300);
    }
    if (s.scatters >= 4 || (s.scatters >= 3 && game.classList.contains('th-night'))) {
      board.querySelectorAll('.th-scatter').forEach((c) => { c.classList.add('th-hit'); sparks(c, '#ffd84a', 14); });
      snd('win');
      await wait(900);
    }
  }

  async function show(script, bet, win) {
    showWin(0);
    say('');
    let total = 0;
    const [first, ...free] = script.spins;
    await spinShow(first, 0, bet);
    total += first.win;
    if (script.bonus) {
      pose('win');
      S()?.theme(script.bonus === 2 ? 'super' : 'bonus'); // дроп — прямо на заставке
      if (script.bonus === 2) await splash('Гнев Олимпа', FREE, 'god', '', ['orb-red', 'orb-orange', 'temple', 'gem-red']);
      else await splash('Бесплатные спины', FREE, 'sky-storm', 'temple', ['temple', 'orb-blue', 'orb-orange']);
      night(true, script.bonus === 2);
      game.classList.toggle('th-super', script.bonus === 2);
      freeBox.textContent = FREE;
      let left = FREE;
      for (const s of free) {
        freeBox.textContent = --left;
        await spinShow(s, total, bet);
        total += s.win;
        if (s.scatters) say('Храм даёт ещё спин: +' + s.scatters, null, 'good');
        left = s.free;
        freeBox.textContent = left;
        await wait(250);
      }
      pose('win');
      await splash('Выиграно в бонусе', win, 'sky-day', 'vasyan-win', ['bowl-food', 'fish', 'cracker', 'sushi', 'crown']);
      night(false);
      multBox.parentNode.hidden = true;
    }
    showWin(win);
    if (win >= TIERS[0].x * bet) { pose('win'); await bigWin(win, bet); }
    else if (win) { snd('win'); if (win >= bet * 2) { pose('win'); rain(['cracker', 'fish', 'ball'], 14); } }
  }

  // ---------- управление ----------
  const bet = () => (BETS.includes(cfg.bet) ? cfg.bet : 20);
  const anteOn = () => ante && bet() % 4 === 0;
  const stakeNow = (mode) => (mode === 'buy' ? bet() * BUY : mode === 'super' ? bet() * SUPER : mode === 'ante' ? bet() * 5 / 4 : bet());

  const peekLine = document.createElement('p');
  peekLine.className = 'kzw-peek';
  peekLine.hidden = true;
  $('thMsg').before(peekLine);
  let peekKey = '', peekSeq = 0;
  async function adminLine() {
    if (!C.canPeek() || $('kzThunder').hidden) { peekLine.hidden = true; peekKey = ''; return; }
    const ante = anteOn(), amount = bet(), key = amount + '|' + ante + '|' + peekSeq;
    if (key === peekKey || playing) return;
    peekKey = key;
    try {
      const { wins } = await C.api('/casino/peek', { game: 'thunder', amount });
      if (key !== peekKey) return;
      const part = (label, value) => { const s = document.createElement('span'), t = document.createElement('span'), n = document.createElement('b'); t.textContent = label; n.textContent = value; n.translate = false; s.append(t, ' ', n); return s; };
      peekLine.replaceChildren(part('Админ: выпадет', wins[ante ? 'ante' : 'spin']), ' · ', part('бонус', wins.buy), ' · ', part('супер', wins.super));
      peekLine.hidden = false;
    } catch (e) { peekLine.hidden = true; }
  }
  document.addEventListener('casino:ready', () => adminLine());
  document.addEventListener('casino:tab', () => setTimeout(adminLine));
  function paint() {
    adminLine();
    const at = BETS.indexOf(bet()), lock = playing || auto > 0;
    $('thBet').textContent = bet();
    $('thLess').disabled = lock || at === 0;
    $('thMore').disabled = lock || at === BETS.length - 1;
    $('thMax').disabled = lock || at === BETS.length - 1;
    $('thSpin').disabled = playing && !auto;
    $('thSpin').querySelector('span').textContent = auto ? 'Стоп' : 'Крутить';
    $('thLeft').textContent = auto || '';
    $('thAuto').disabled = lock;
    $('thAnte').disabled = lock || bet() % 4 !== 0;
    $('thAnte').setAttribute('aria-pressed', String(anteOn()));
    $('thTurbo').setAttribute('aria-pressed', String(cfg.turbo));
    $('thBuy').disabled = lock || anteOn();
    $('thBuySum').textContent = stakeNow('buy');
    $('thBuySum1').textContent = stakeNow('buy');
    $('thBuySum2').textContent = stakeNow('super');
    if (balance != null) $('thBalance').textContent = balance;
    paytable();
  }
  const setBalance = (n) => { balance = n; $('thBalance').textContent = n; C.balance(n); };

  async function once(mode) {
    const data = C.data();
    if (playing || C.busy() || !data) return null;
    const b = bet(), stake = stakeNow(mode);
    if (stake > data.balance) { say('Не хватает рофланов', null, 'bad'); return null; }
    playing = true;
    C.lock(true);
    say('');
    paint();
    setBalance(data.balance - stake);
    let out = null;
    const owner = who();
    try {
      const d = await C.api('/casino/play', { game: 'thunder', mode, amount: b, rid: crypto.randomUUID() });
      if (d.script) await show(d.script, b, d.round.win).catch((e) => console.error(e));
      // пока крутилось, вход могли сменить в другой вкладке — чужой баланс не подставляем
      if (who() !== owner) { await C.load(); balance = C.data()?.balance ?? null; return null; }
      C.apply(d);
      balance = d.balance;
      say(d.round.win ? 'Выигрыш' : 'Мимо', d.round.win ? '+' + d.round.win : null, d.round.win > d.round.stake ? 'good' : d.round.win ? '' : 'bad');
      out = d.round;
    } catch (e) {
      await C.load();
      balance = C.data()?.balance ?? null;
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', null, 'bad');
    } finally {
      night(false);
      board.classList.remove('th-dim');
      lines.replaceChildren();
      banner.hidden = true;
      playing = false;
      peekSeq++;
      C.lock(false);
      paint();
    }
    return out;
  }

  // чей вход сейчас: серия автоспина не должна тратить рофланы другого аккаунта
  const who = () => (localStorage.getItem('ocenshik.user.v1') || '') + (localStorage.getItem('casualhub.tokens.v1') || '');

  async function run(n) {
    const mode = anteOn() ? 'ante' : 'spin', mine = ++series, owner = who();
    auto = n;
    paint();
    // серия встаёт на бонусе, отказе, смене входа, уходе со вкладки и по «Стоп»
    while (mine === series && auto > 0 && !$('kzThunder').hidden && who() === owner) {
      auto--;
      const t0 = Date.now();
      const round = await once(mode);
      if (!round || round.bonus) break;
      await wait(350);
      // не чаще спина в 0,7 с: турбо без анимаций иначе упирается в лимит сервера
      await new Promise((done) => setTimeout(done, Math.max(0, 700 - (Date.now() - t0))));
    }
    // остановленную серию уже могла сменить новая: её не трогаем
    if (mine !== series) return;
    auto = 0;
    paint();
  }
  const relogin = () => { if (!playing) C.load()?.then(() => { balance = C.data()?.balance ?? null; if (balance == null) $('thBalance').textContent = ''; paint(); }); };
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') relogin(); });
  document.addEventListener('casualhub:auth', relogin);
  function spinPressed() {
    if (auto) { auto = 0; series++; paint(); return; }
    once(anteOn() ? 'ante' : 'spin');
  }
  $('thSpin').addEventListener('click', spinPressed);
  const setBet = (i) => { cfg.bet = BETS[Math.max(0, Math.min(BETS.length - 1, i))]; save(); snd('tap'); paint(); anim($('thBet'), [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], 220); };
  $('thLess').addEventListener('click', () => setBet(BETS.indexOf(bet()) - 1));
  $('thMore').addEventListener('click', () => setBet(BETS.indexOf(bet()) + 1));
  $('thMax').addEventListener('click', () => setBet(BETS.length - 1));
  $('thAnte').addEventListener('click', () => { ante = !ante; snd('tap'); paint(); });
  $('thTurbo').addEventListener('click', () => { cfg.turbo = !cfg.turbo; save(); snd('tap'); paint(); });

  // ---------- окна внутри слота ----------
  let opener = null;
  function open(box) {
    close();
    opener = document.activeElement;
    box.hidden = false;
    anim(box.firstElementChild, [{ transform: 'translateY(24px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260);
    box.querySelector('button, input')?.focus({ preventScroll: true });
  }
  function close() {
    const was = [...game.querySelectorAll('.th-over')].filter((b) => !b.hidden);
    was.forEach((b) => { b.hidden = true; });
    if (was.length && opener?.isConnected && game.contains(opener)) opener.focus({ preventScroll: true });
  }
  game.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target.classList.contains('th-over')) close();
  });
  game.addEventListener('keydown', (e) => { if (e.key === 'Escape' && game.querySelector('.th-over:not([hidden])')) { e.stopPropagation(); e.preventDefault(); close(); } });

  // гайд по страницам
  const pages = [...$('thGuide').querySelectorAll('.th-page')];
  let page = 0;
  function turn(i) {
    page = Math.max(0, Math.min(pages.length - 1, i));
    pages.forEach((p, k) => { p.hidden = k !== page; });
    $('thPrev').disabled = page === 0;
    $('thNext').textContent = page === pages.length - 1 ? 'Понятно' : 'Дальше';
    $('thDots').textContent = `${page + 1} / ${pages.length}`;
    anim(pages[page], [{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], 220);
  }
  $('thPrev').addEventListener('click', () => turn(page - 1));
  $('thNext').addEventListener('click', () => { if (page === pages.length - 1) close(); else turn(page + 1); });
  const guide = () => { open($('thGuide')); turn(0); };
  $('thHelp').addEventListener('click', guide);
  $('thHelloHelp').addEventListener('click', guide);

  // узоры: как выглядит, как называется и сколько платит (предметы / гемы)
  for (const [name, [gem, top], shape] of PATTERNS) {
    const li = el('li'), box = el('span', 'th-pattern');
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) box.append(el('i', shape[y]?.[x] === '#' ? 'on' : ''));
    li.append(box, el('strong', '', name), Object.assign(el('small', '', `×${top / 10} · ×${gem / 10}`), { translate: false }));
    $('thPatterns').append(li);
  }
  // ступени экранов выигрыша
  TIERS.forEach((t) => {
    const li = el('li'), img = el('img');
    img.src = ART + (t.hero || t.bg) + '.webp'; img.alt = ''; img.loading = 'lazy';
    const x = el('span'); x.append(el('span', '', 'от'), ' ', Object.assign(el('b', '', '×' + t.x), { translate: false }));
    li.append(img, el('strong', '', t.name), x);
    $('thTiers').append(li);
  });
  // таблица выплат: множитель ставки и он же в рофланах
  function paytable() {
    $('thPays').replaceChildren(...SYMS.map((s, i) => {
      const tr = el('tr'), img = el('img'), th = el('th');
      img.src = ART + s + '.webp'; img.alt = ''; img.loading = 'lazy';
      th.append(img);
      tr.append(th, ...PAYS[i].map((p) => { const td = el('td'); td.append(el('b', '', '×' + p / 10), el('small', '', +(p * bet() / 10).toFixed(1))); return td; }));
      return tr;
    }));
  }

  // настройки
  function paintSettings() {
    const s = S(), v = s?.vol() || { music: 0, sfx: 0 };
    $('thSound').checked = !!s?.on();
    $('thMusic').value = v.music;
    $('thSfx').value = v.sfx;
    $('thLinesOn').checked = cfg.lines;
    $('thSkip').checked = cfg.skip;
    $('thGreet').checked = cfg.greet;
  }
  $('thGear').addEventListener('click', () => { paintSettings(); open($('thSettings')); });
  $('thSound').addEventListener('change', (e) => S()?.set(e.target.checked));
  $('thMusic').addEventListener('input', (e) => S()?.setVol('music', +e.target.value));
  $('thSfx').addEventListener('change', (e) => { S()?.setVol('sfx', +e.target.value); snd('coin'); });
  for (const [id, key] of [['thLinesOn', 'lines'], ['thSkip', 'skip'], ['thGreet', 'greet']]) $(id).addEventListener('change', (e) => { cfg[key] = e.target.checked; save(); });
  $('thHelloOff').addEventListener('change', (e) => { cfg.greet = !e.target.checked; save(); });

  $('thAuto').addEventListener('click', () => open($('thAutoBox')));
  $('thAutoBox').querySelectorAll('[data-auto]').forEach((b) => b.addEventListener('click', () => { close(); run(+b.dataset.auto); }));
  // покупка дорогая — спрашиваем отдельным окном
  $('thBuy').addEventListener('click', () => { paint(); open($('thAsk')); });
  $('thAsk').querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => { close(); once(b.dataset.buy); }));

  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || $('kzThunder').hidden || e.defaultPrevented) return;
    if (e.target.closest?.('button, input, select, textarea, a, summary, [role="dialog"]') || game.querySelector('.th-over:not([hidden])')) return;
    e.preventDefault();
    if (!banner.hidden) banner.click(); else spinPressed();
  });

  window.CasualFull?.mount({ stage: game, into: $('thTop').querySelector('.th-tools'), cls: 'th-ico' });

  let greeted = false;
  document.addEventListener('casino:tab', (e) => {
    close();
    if (e.detail !== 'thunder') return;
    balance = C.data()?.balance ?? balance;
    say('');
    paint();
    if (!greeted && cfg.greet && !playing) {
      greeted = true;
      $('thHelloOff').checked = false;
      open($('thHello'));
      rain(['gem-red', 'gem-blue', 'gem-green', 'crown', 'fish'], 30);
      snd('fanfare');
    }
    // картинки поз, молний и экранов — заранее, чтобы не мигали в первом спине
    for (const n of ['vasyan-wind', 'vasyan-throw', 'vasyan-win', 'orb-blue', 'orb-green', 'orb-orange', 'orb-red', 'sky-storm', 'god']) new Image().src = ART + n + '.webp';
  });
  // переключили демо-счёт: серия прошлого счёта дальше не идёт
  document.addEventListener('casino:demo', () => {
    auto = 0;
    series++;
    balance = C.data()?.balance ?? null;
    if (balance == null) $('thBalance').textContent = '';
    paint();
  });
  document.addEventListener('casualhub:auth', () => { auto = 0; series++; setTimeout(() => { balance = C.data()?.balance ?? null; paint(); }, 800); });
  paint();
})();
