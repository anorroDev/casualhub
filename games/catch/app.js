/* Казуал Хаб: «Васянская рыбалка» — игра на холсте (/games/catch/; кто клюёт и как идёт борьба — rules.js, сервер —
   functions/_lib/game-catch.js). Васян сидит на мостках: заброс (держи — растёт сила, отпусти — поплавок полетел), поклёвка
   (поплавок ушёл под воду — подсекай), вываживание (держишь — мотаешь, натяжение растёт; отпустил — падает; 100 % — леска
   лопнула, долго висит свободно — рыба ушла). Всё одной кнопкой: мышь или палец по полю, пробел или Enter. 90 секунд, начатое
   вываживание доигрывается. Порванная леска забирает крючок; крючки кончились — конец.
   Сложность (games/diff.js; что меняет — R.DIFF) выбирается под полем до игры, помнится и уходит в start. P или Esc — пауза;
   вкладку спрятали, окно потеряло фокус, нажали мимо поля — тоже пауза.
   Рисунок: мир 180×120 пикселей на отдельном холсте, на экран — целым числом точек экрана на пиксель (CasualPix.fitter).
   Васян — пиксели из vasyan.js (CasualVasyan.pixels), у хозяев Васяна — свой окрас и наряд; рыба и мусор нарисованы здесь.
   Слов на холсте нет — подсказки лежат поверх поля обычным текстом (#cgHint), их переводит lang-core. «Меньше движения» —
   без волн, брызг и дрожи.
   Вошёл в аккаунт — улов уходит на сервер: start в начале игры (номер забега), score в конце (список выловленного; очки
   сервер считает сам). Гость играет без сохранения. */
(() => {
  const U = window.CasualUtil || {};
  const R = window.CasualCatchRules, DF = window.CasualDiff, P = window.CasualPix;
  const $ = (id) => document.getElementById(id);
  const cv = $('cgCanvas'), frame = $('cgFrame'), box = $('cgBox'), over = $('cgOver');
  if (!cv || !R || !DF || !P) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const read = U.read || ((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } });
  const { api, token, rgb, mix, fromRows, outlined, mirror, toCanvas, toSvg, text } = P;
  // кто вошёл (id аккаунта; без входа — ''): по нему улов уходит только тому, кто начинал игру
  const who = () => { if (!token()) return ''; const u = read('ocenshik.user.v1'); return String((u && u.id) || ''); };
  const onMq = (mq, f) => { if (mq.addEventListener) mq.addEventListener('change', f); else if (mq.addListener) mq.addListener(f); };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  onMq(motion, (e) => { calm = e.matches; });

  // ---------- мир ----------
  const W = 180, H = 120, SEA = 72, DECK = 66; // SEA — поверхность воды, DECK — настил мостков
  const CATX = 28, TIP = { x: 64, y: 40 };    // где сидит Васян и конец удочки
  const BOB_NEAR = 80, BOB_FAR = 168;          // куда долетает поплавок при слабом и сильном забросе
  const bobX = (power) => Math.round(BOB_NEAR + (BOB_FAR - BOB_NEAR) * power);
  const buf = document.createElement('canvas');
  buf.width = W; buf.height = H;
  const b = buf.getContext('2d');

  // ---------- цвета темы ----------
  let C = null, bgCv = null;
  function colors() {
    const t = P.theme;
    C = {
      bg: t('--panel-2', 'rgb(244,245,248)'), ink: t('--ink', 'rgb(20,22,28)'), cell: t('--cell', 'rgb(225,228,235)'),
      good: t('--good', 'rgb(46,173,96)'), bad: t('--bad', 'rgb(228,85,63)'), accent: t('--accent', 'rgb(53,80,232)'),
    };
    bgCv = null;
    P.clearText();
  }
  const WATER = [58, 128, 196];
  function background() {
    if (bgCv) return bgCv;
    bgCv = document.createElement('canvas');
    bgCv.width = W; bgCv.height = H;
    const g = bgCv.getContext('2d');
    g.fillStyle = rgb(C.bg); g.fillRect(0, 0, W, H);
    // дальний берег
    g.fillStyle = rgb(mix(C.bg, C.ink, 0.1));
    for (let x = 0; x < W; x += 2) { const h = 7 + Math.round(3 * Math.sin(x / 11) + 2 * Math.sin(x / 4.7)); g.fillRect(x, SEA - h, 2, h); }
    const top = mix(C.bg, WATER, 0.55), deep = mix(C.bg, WATER, 0.85);
    for (let y = SEA; y < H; y++) { g.fillStyle = rgb(mix(top, deep, Math.min(1, Math.floor((y - SEA) / 8) / 5))); g.fillRect(0, y, W, 1); }
    // мостки: настил и сваи
    const wood = [150, 103, 62], dark = [104, 68, 40];
    g.fillStyle = rgb(dark); for (const x of [6, 26, 46]) g.fillRect(x, DECK + 4, 4, H - DECK - 4);
    g.fillStyle = rgb(wood); g.fillRect(0, DECK, 54, 5);
    g.fillStyle = rgb(dark); g.fillRect(0, DECK + 4, 54, 1);
    for (let x = 9; x < 54; x += 10) g.fillRect(x, DECK, 1, 4);
    return bgCv;
  }

  // ---------- спрайты ----------
  const FISH_ROWS = ['........oo....', '......oobboo..', 't...oobbbbbbo.', 'tt.obbbbbbbeko', 'tttbbbbbbbbbbo', 'tt.obwwwwwwwo.', 't...oowwwwoo..', '.......oo.....'];
  const BIG_ROWS = ['..........ooo.......', '.......ooobbboo.....', 't....oobbbbbbbbboo..', 'tt..obbbbbbbbbbbbbo.', 'ttt.obbbbbbbbbbbbeko', 'ttttbbbbbbbbbbbbbbbo', 'ttt.obbbwwwwwwwwwwo.', 'tt..oowwwwwwwwwwoo..', 't.....oooowwwooo....', '.........oooo.......'];
  const fishSpr = (rows, body, fin, belly = '#E7EEF4') => fromRows(rows, { o: '#1B1B1F', b: body, t: fin, w: belly, e: '#FFFFFF', k: '#1B1B1F' });
  const ART = {
    karas: () => fishSpr(FISH_ROWS, '#D9A441', '#B07C22', '#F3D89A'),
    okun: () => fishSpr(FISH_ROWS, '#5E9A4C', '#E0603A'),
    lesch: () => fishSpr(BIG_ROWS, '#A9B5C4', '#7D8899'),
    shuka: () => fishSpr(BIG_ROWS, '#6F8B3A', '#4F6426', '#D9E6A8'),
    som: () => fishSpr(BIG_ROWS, '#5A5F6E', '#3F4350', '#AEB4C2'),
    gold: () => fishSpr(FISH_ROWS, '#FFC53D', '#FF8A1E', '#FFE9A8'),
    tsar: () => fishSpr(BIG_ROWS, '#C24A4A', '#FFC53D', '#FFD9A0'),
    boot: () => fromRows(['.bbbbb....', '.bbbbb....', '.bbbbb....', '.bbbbbb...', '.bbbbbbbbb', 'bbbbbbbbbb', 'ssssssssss', '.ss....ss.'], { b: '#6B4A32', s: '#3A2A1E' }),
    can: () => fromRows(['.ssssss.', 'sggggggs', '.rrrrrr.', '.rwwrrr.', '.rrrrrr.', '.rrrrrr.', 'sggggggs', '.ssssss.'], { s: '#5B616E', g: '#C9CFD9', r: '#C8483A', w: '#F2F4F7' }),
    weed: () => fromRows(['.g....g..', '.gg..gg..', '..g..g.g.', '..gg.g.g.', '...ggg.g.', '....gg.g.', '...gg.gg.', '....ggg..'], { g: '#3F8F4A' }),
    chest: () => fromRows(['..bbbbbbbb..', '.bbbbbbbbbb.', 'bbbbbbbbbbbb', 'yyyyyyyyyyyy', 'bbbbbyybbbbb', 'bbbbbyybbbbb', 'bbbbbbbbbbbb', 'yyyyyyyyyyyy'], { b: '#8A5A2B', y: '#FFC53D' }),
    hook: () => fromRows(['.ss..', '.s.s.', '.ss..', '.s...', '.s...', '.s..s', '.s..s', '..ss.'], { s: '#9AA3B2' }),
  };
  const NAMES = { boot: 'Дырявый ботинок', can: 'Консервная банка', weed: 'Водоросли', karas: 'Карасик', okun: 'Окунь', lesch: 'Лещ', shuka: 'Щука', chest: 'Сундучок', som: 'Сом', gold: 'Золотая рыбка', tsar: 'Царь-карп' };
  const CAT_FRAMES = ['sit', 'blink', 'eatA', 'scared', 'jump', 'hang'];
  let S = null, look = '';
  // окрас и наряд — свои, если Васян у тебя есть (CasualVasyan.own), иначе «Классика» без наряда
  function sprites() {
    const V = window.CasualVasyan;
    const mine = !!(V.own && V.own());
    const o = { coat: mine && V.skin ? V.skin() : 'classic', outfit: mine && V.outfit ? V.outfit() : 'none' };
    const key = o.coat + '|' + o.outfit;
    if (S && key === look) return;
    look = key;
    const cat = {};
    for (const n of CAT_FRAMES) cat[n] = toCanvas(outlined(V.pixels(n, o)));
    if (S) { S.cat = cat; return; }
    const grids = {}, items = {};
    for (const [k, f] of Object.entries(ART)) { grids[k] = outlined(f()); items[k] = toCanvas(grids[k]); }
    S = { cat, grids, items };
  }

  // ---------- состояние игры ----------
  // state: load → ready → play ⇄ pause → over → play …
  // ph (внутри play): idle — можно забрасывать, aim — копится сила, fly — летит, wait — ждём, bite — клюёт, fight — тянем,
  // show — показываем улов. diff — выбранная для следующей игры, runDiff — сложность идущей (или последней)
  const GAME = 'catch', VERSION = 2;
  const g = { state: 'load', ph: 'idle', t: 0, pt: 0, power: 0, hold: false, bx: BOB_NEAR, zone: 0, wait: 0, nibbles: [], nib: 0, f: null, last: null, got: {}, catches: [], score: 0, hooks: 0, fx: [], pops: [],
    runP: null, runTok: '', idleT: 0, overT: 0, guard: 0, beat: false, joyT: 0, sadT: 0, diff: DF.get(GAME), runDiff: DF.get(GAME) };
  const dif = () => R.dif(g.runDiff);
  g.hooks = dif().hooks;
  // счёт с множителем сложности — как его посчитает сервер (scoreIn в functions/_lib/game-diff.js)
  const scoreIn = (raw, d) => Math.round(raw * (DF.LIST[d] || DF.LIST[DF.DEF]).score);
  const shown = () => scoreIn(g.score, g.runDiff);
  // best — рекорд для строки над полем: у вошедшего — за всё время с сервера, у гостя — лучший за этот заход на страницу;
  // saveN — номер сохранения: ответ про прошлую игру не пишет в итог следующей
  let best = 0, guestBest = 0, seenToken = null, saveN = 0;

  function reset() {
    Object.assign(g, { ph: 'idle', t: 0, pt: 0, power: 0, hold: false, f: null, last: null, got: {}, catches: [], score: 0, hooks: dif().hooks, fx: [], pops: [], runP: null, runTok: '', overT: 0, beat: false, joyT: 0, sadT: 0 });
    clearTimeout(newT); newEl.hidden = true;
    hudScore(); hudLives(); hint();
  }

  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); }; // звуки — /games/sound.js
  // музыка — пока идёт игра: пауза, итог и уход со страницы её глушат (sound.js)
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };

  // ---------- подсказка поверх поля ----------
  const HINTS = { idle: 'Держи и отпусти — забросить', aim: 'Отпусти — заброс', fly: '', wait: 'Ждём поклёвку…', bite: 'Клюёт! Жми!', fight: 'Держи — тяни, отпусти — не порви леску' };
  const hintEl = $('cgHint');
  let hintNow = '';
  function hint() {
    let html = '';
    if (g.state === 'play' || g.state === 'pause') {
      if (g.ph === 'show' && g.last) html = g.last.msg ? `<span>${g.last.msg}</span>` : `<span>${NAMES[g.last.id]}</span>${g.last.points ? ` <b>+${g.last.points}</b>` : ''}`;
      else if (HINTS[g.ph]) html = `<span>${HINTS[g.ph]}</span>`;
    }
    if (html === hintNow) return;
    hintNow = html;
    hintEl.innerHTML = html;
    hintEl.hidden = !html;
    hintEl.classList.toggle('hot', g.ph === 'bite');
  }

  // ---------- ход рыбалки ----------
  const phase = (ph) => { g.ph = ph; g.pt = 0; hint(); };
  function splash(x, n) {
    if (calm) return;
    for (let i = 0; i < n; i++) g.fx.push({ x, y: SEA, vx: (Math.random() - 0.5) * 50, vy: -25 - Math.random() * 40, t: 0 });
    if (g.fx.length > 60) g.fx.splice(0, g.fx.length - 60);
  }
  function miss(msg, sound) {
    g.last = { msg };
    g.sadT = 0.7;
    g.f = null;
    snd(sound || 'skip');
    phase('show');
  }
  function press() {
    if (g.state !== 'play') return;
    g.hold = true;
    if (g.ph === 'idle') { g.power = 0; phase('aim'); }
    else if (g.ph === 'bite') {
      g.f = R.fight(g.hooked, Math.random);
      splash(g.bx, 8);
      snd('good');
      phase('fight');
    } else if (g.ph === 'wait') { splash(g.bx, 3); miss('Рано! Рыба испугалась', 'bad'); }
  }
  function release() {
    g.hold = false;
    if (g.state !== 'play' || g.ph !== 'aim') return;
    g.bx = bobX(g.power);
    g.zone = R.zoneOf(g.power);
    snd('tap', 1.2);
    phase('fly');
  }
  function landCatch() {
    const id = g.f.id, points = R.FISH[id].points;
    g.got[id] = (g.got[id] || 0) + 1;
    g.catches.push(id);
    g.score += points;
    g.last = { id, points };
    g.f = null;
    g.joyT = points ? 0.5 : 0;
    g.sadT = points ? 0 : 0.6;
    splash(g.bx, 10);
    snd(points ? 'coin' : 'skip', points >= 80 ? 1.5 : points >= 30 ? 1.26 : 1);
    if (points) g.pops.push({ s: '+' + points, c: rgb(points >= 80 ? C.accent : C.good), x: CATX + 14, y: 32, t: 0 });
    // побил свой рекорд посреди игры — плашка «Новый рекорд!» на пару секунд (один раз за игру)
    if (!g.beat && best > 0 && shown() > best) {
      g.beat = true;
      snd('win');
      newEl.hidden = false;
      clearTimeout(newT); newT = setTimeout(() => { newEl.hidden = true; }, 2500);
    }
    hudScore(true);
    phase('show');
  }
  function step(dt) {
    g.t += dt; g.pt += dt; g.idleT += dt; g.joyT -= dt; g.sadT -= dt;
    updFx(dt);
    // время вышло: начатую борьбу доигрываем, остальное кончается
    if (g.t >= R.DURATION && g.ph !== 'fight') { end(); return; }
    if (g.ph === 'aim') { const k = (g.pt / 0.8) % 2; g.power = k <= 1 ? k : 2 - k; }
    else if (g.ph === 'fly') {
      if (g.pt >= R.FLIGHT) {
        splash(g.bx, 5);
        snd('tap', 0.7);
        g.wait = R.waitFor(g.zone, Math.random);
        // пустые подёргивания перед поклёвкой: сбивают с толку, но не позже чем за 0,4 с до неё
        g.nibbles = [];
        for (let i = 0, n = Math.floor(Math.random() * 3); i < n; i++) g.nibbles.push(0.3 + Math.random() * Math.max(0, g.wait - 0.9));
        g.nib = 0;
        phase('wait');
      }
    } else if (g.ph === 'wait') {
      if (g.nibbles.some((t) => g.pt >= t && g.pt - dt < t)) { g.nib = 0.2; snd('tick'); }
      g.nib -= dt;
      if (g.pt >= g.wait) {
        g.hooked = R.pick(g.zone, g.got, Math.random);
        snd('good', 1.4);
        splash(g.bx, 4);
        phase('bite');
      }
    } else if (g.ph === 'bite') {
      if (g.pt >= dif().bite) miss('Ушла…', 'skip');
    } else if (g.ph === 'fight') {
      const r = R.step(g.f, g.hold, dt, g.runDiff, Math.random);
      if (r === 'caught') landCatch();
      else if (r === 'snap') {
        g.hooks--;
        hudLives(true);
        splash(g.bx, 10);
        if (g.hooks <= 0) { g.f = null; end(); return; }
        miss('Леска лопнула!', 'bad');
      } else if (r) miss('Ушла…', 'skip');
    } else if (g.ph === 'show') {
      if (g.pt >= 0.9) phase('idle');
    }
  }
  function updFx(dt) {
    for (const p of g.fx) { p.t += dt; p.vy += 200 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    g.fx = g.fx.filter((p) => p.t < 0.6 && p.y <= SEA + 2);
    for (const p of g.pops) p.t += dt;
    g.pops = g.pops.filter((p) => p.t < 1);
  }

  // ---------- рисунок ----------
  const put = (s, x, y) => b.drawImage(s.cv, Math.round(x - s.cx), Math.round(y - s.cy));
  function line(x0, y0, x1, y1, color, sag = 0) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    b.fillStyle = color;
    for (let i = 0; i <= n; i++) { const k = i / n; b.fillRect(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)), 1, 1); }
  }
  function bar(x, y, w, v, color) {
    b.fillStyle = rgb(mix(C.bg, C.ink, 0.35)); b.fillRect(x - 1, y - 1, w + 2, 6);
    b.fillStyle = rgb(C.bg); b.fillRect(x, y, w, 4);
    b.fillStyle = color; b.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, v))), 4);
  }
  function catFrame() {
    if (g.state === 'over') return g.overT < 0.45 ? 'scared' : 'hang';
    if (g.ph === 'bite') return 'scared';
    if (g.sadT > 0) return 'scared';
    if (g.joyT > 0 && !calm) return 'jump';
    if (g.ph === 'show' && g.last && g.last.points) return 'eatA';
    return g.idleT % 3.2 < 0.16 ? 'blink' : 'sit';
  }
  // где поплавок сейчас
  function bobber(now) {
    if (g.ph === 'fly') { const k = Math.min(1, g.pt / R.FLIGHT); return { x: TIP.x + (g.bx - TIP.x) * k, y: TIP.y + (SEA - TIP.y) * k - (calm ? 0 : Math.sin(Math.PI * k) * 26) }; }
    let x = g.bx, y = SEA;
    if (g.ph === 'wait') y += (calm ? 0 : Math.sin(now * 2.6) * 0.8) + (g.nib > 0 ? 2 : 0);
    else if (g.ph === 'bite') y += 5;
    else if (g.ph === 'fight' && g.f) {
      // чем ближе к концу борьбы, тем ближе к мосткам; перед рывком и в рывок дрожит
      x = g.bx - (g.bx - (TIP.x + 8)) * g.f.prog;
      const warn = g.f.tug > 0 || g.f.next < R.WARN;
      if (warn && !calm) x += Math.floor(now * 24) % 2 ? 1 : -1;
      y += g.f.tug > 0 ? 4 : 2;
    }
    return { x, y };
  }
  function draw() {
    if (!C) colors();
    b.drawImage(background(), 0, 0);
    if (!S) { blit(); return; }
    const now = calm ? 0 : g.idleT;
    // тени рыб под водой и блики
    b.fillStyle = 'rgba(10,30,60,.22)';
    for (const [y, sp, ph, w] of [[88, 7, 0, 8], [101, -5, 60, 11], [112, 9, 130, 7]]) {
      const x = Math.round(((ph + now * sp) % (W + 30) + W + 30) % (W + 30)) - 15;
      b.fillRect(x, y, w, 3); b.fillRect(x + 1, y - 1, w - 3, 5);
      b.fillRect(sp > 0 ? x - 3 : x + w + 1, y - 1, 2, 5);
    }
    b.fillStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 14; i++) { const x = (i * 37 + 9 + Math.round(now * 4)) % W, y = SEA + 2 + (i * 13) % 42; if (x > 56 || y > 108) b.fillRect(x, y, 3, 1); }
    // Васян на мостках и удочка
    const s = S.cat[catFrame()];
    const lift = g.joyT > 0 && !calm ? Math.round(Math.sin(Math.PI * (1 - g.joyT / 0.5)) * 4) : 0;
    b.drawImage(s.cv, Math.round(CATX - s.cx), DECK - s.y1 - lift);
    const playing = g.state === 'play' || g.state === 'pause';
    const out = playing && ['fly', 'wait', 'bite', 'fight'].includes(g.ph);
    const bend = g.ph === 'fight' && g.f ? Math.round(g.f.ten * 7) : 0;
    const tip = { x: TIP.x, y: TIP.y + bend + (g.ph === 'aim' ? -Math.round(g.power * 5) : 0) };
    line(CATX + 7, DECK - 8, tip.x, tip.y, rgb([122, 82, 48]));
    const ink = rgb(mix(C.bg, C.ink, 0.7));
    if (out) {
      const bp = bobber(now);
      line(tip.x, tip.y, bp.x, bp.y - 2, ink, g.ph === 'wait' ? 5 : g.ph === 'fight' && g.f ? Math.max(0, 4 - g.f.ten * 8) : 0);
      // поплавок: красный верх, белый низ (под водой его меньше)
      b.fillStyle = '#E4553F'; b.fillRect(Math.round(bp.x) - 1, Math.round(bp.y) - 3, 3, 2);
      if (g.ph !== 'bite') { b.fillStyle = '#F4F6F8'; b.fillRect(Math.round(bp.x) - 1, Math.round(bp.y) - 1, 3, 2); }
      b.fillStyle = 'rgba(255,255,255,.55)'; b.fillRect(Math.round(bp.x) - 4, SEA, 2, 1); b.fillRect(Math.round(bp.x) + 3, SEA, 2, 1);
    } else line(tip.x, tip.y, tip.x + 3, tip.y + 12, ink);
    for (const p of g.fx) { b.fillStyle = 'rgba(232,244,255,.9)'; b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    if (g.ph === 'show' && g.last && g.last.id && playing) put(S.items[g.last.id], CATX + 14, 22);
    if (g.ph === 'bite' && playing && (calm || Math.floor(g.pt / 0.1) % 2 === 0)) { const t = text('!', rgb(C.bad), rgb(C.bg)); b.drawImage(t.cv, Math.round(g.bx - t.w / 2), SEA - 16); }
    if (playing) {
      // где какая глубина: при забросе — метки на воде и шкала силы
      if (g.ph === 'aim') {
        b.fillStyle = 'rgba(255,255,255,.6)';
        for (const z of R.ZONES.slice(0, 2)) b.fillRect(bobX(z.to), SEA - 3, 1, 6);
        b.fillRect(bobX(g.power) - 1, SEA - 6, 3, 1); b.fillRect(bobX(g.power), SEA - 5, 1, 2);
        bar(64, 14, 52, g.power, rgb(C.accent));
      }
      if (g.ph === 'fight' && g.f) {
        const hot = g.f.ten > 0.72;
        bar(52, 8, 76, g.f.ten, rgb(hot ? C.bad : g.f.ten > 0.45 ? [234, 169, 44] : C.good));
        bar(52, 17, 76, g.f.prog, rgb(C.accent));
        put(S.items.hook, 45, 10);
        put(S.items.karas, 41, 19);
      }
      const left = Math.max(0, Math.ceil(R.DURATION - g.t));
      const t = text(Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), rgb(left <= 10 ? C.bad : C.ink), rgb(C.bg));
      b.drawImage(t.cv, W - t.w - 3, 3);
    }
    for (const p of g.pops) { const t = text(p.s, p.c, rgb(C.bg)), rise = calm ? 0 : Math.min(8, Math.floor(p.t / 0.08)); b.drawImage(t.cv, Math.round(p.x - t.w / 2 + 16), Math.round(p.y - rise - t.h)); }
    blit();
  }
  function blit() {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
  }

  // ---------- цикл ----------
  let stop = null, loopFps = 0;
  function runLoop(fps) {
    if (stop && loopFps === fps) return;
    if (stop) stop();
    loopFps = fps;
    const fn = (k) => { tick(k / 60); };
    if (U.loop) { stop = U.loop(fn, fps); return; }
    let raf = 0, last = 0;
    const f = (now) => { raf = requestAnimationFrame(f); const k = last ? Math.min(4, (now - last) / (1000 / 60)) : 1; last = now; if (!document.hidden) fn(k); };
    raf = requestAnimationFrame(f);
    stop = () => cancelAnimationFrame(raf);
  }
  function halt() { if (stop) stop(); stop = null; loopFps = 0; }
  function tick(dt) {
    if (g.state === 'play') {
      let rest = dt;
      while (rest > 1e-6 && g.state === 'play') { const s = Math.min(rest, 1 / 60); step(s); rest -= s; }
    } else {
      g.idleT += dt; g.overT += dt;
      updFx(dt);
    }
    draw();
  }
  const fit = P.fitter(box, frame, cv, W, H, 0.7, () => draw());

  // ---------- над полем: счёт, рекорд, крючки ----------
  const scoreEl = $('cgScore'), bestEl = $('cgBest'), bestBox = $('cgBestBox'), newEl = $('cgNew'), livesEl = $('cgLives'), pauseBtn = $('cgPause');
  const PAUSE_ICON = pauseBtn.innerHTML;
  const PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  let hookOn = '', hookOff = '', newT = 0;
  function hudScore(bump) {
    const s = shown();
    scoreEl.textContent = s;
    bestEl.textContent = Math.max(best, s);
    bestBox.classList.toggle('up', best > 0 && s > best); // рекорд бьётся прямо сейчас — цветом акцента
    if (bump && !calm) { scoreEl.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.classList.add('bump'); }
  }
  // крючки — сколько раз ещё можно порвать леску (по сложности этой игры)
  function hudLives(lost) {
    if (!hookOn) return;
    const n = dif().hooks;
    livesEl.innerHTML = Array.from({ length: n }, (_, i) => `<span${lost && i === g.hooks ? ' class="lost"' : ''}>${i < g.hooks ? hookOn : hookOff}</span>`).join('');
    livesEl.classList.toggle('many', n > 3);
    livesEl.setAttribute('aria-label', 'Крючки: ' + Math.max(0, g.hooks));
  }
  function pauseIcon(paused) {
    pauseBtn.innerHTML = paused ? PLAY_ICON : PAUSE_ICON;
    pauseBtn.setAttribute('aria-label', paused ? 'Продолжить' : 'Пауза');
    pauseBtn.title = paused ? 'Продолжить' : 'Пауза';
  }

  // ---------- под полем: сложность ----------
  // до игры и после — выбор (помнится для этой игры), во время игры и на паузе видна выбранная, остальные недоступны.
  // Перерисовка не теряет фокус: с клавиатуры можно идти по кнопкам дальше
  const diffBox = $('cgDiff');
  const DESC = R.DIFF.map((x) => x.desc);
  const goal = (d) => `<span>Забрось удочку, подсеки и вытяни рыбу. У тебя 90 секунд</span>. <span>Крючки: ${R.dif(d).hooks}</span>`;
  function diffUI() {
    if (!diffBox) return;
    const a = document.activeElement, f = a && diffBox.contains(a) ? a.dataset.diff : undefined;
    const lock = g.state === 'play' || g.state === 'pause';
    // на широком экране это меню рядом с полем: что делать и «Рыбачить» — здесь, на узком и во весь экран — поверх поля (CSS)
    const first = g.state === 'ready' || g.state === 'load';
    diffBox.innerHTML = `<p class="cg-goal">${goal(g.diff)}</p><span class="label" aria-hidden="true">Сложность</span>${DF.html(g.diff, DESC, { lock })}${DF.note(g.diff)}${first ? `<button type="button" class="btn primary cg-go" data-act="start"${g.state === 'load' ? ' disabled' : ''}>Рыбачить</button>` : ''}`;
    diffBox.hidden = false;
    if (f != null) { const btn = diffBox.querySelector(`[data-diff="${f}"]`); if (btn && !btn.disabled) btn.focus({ preventScroll: true }); }
  }
  if (diffBox) diffBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="start"]')) { start(); return; }
    const t = e.target.closest('[data-diff]');
    if (!t || t.disabled || g.state === 'play' || g.state === 'pause') return;
    const i = +t.dataset.diff;
    if (!R.DIFF[i] || i === g.diff) return;
    g.diff = i;
    DF.set(GAME, i);
    snd('tap');
    // до первой игры над полем — крючки новой сложности; после игры там остаётся её итог, до «Сыграть ещё»
    if (g.state === 'ready' || g.state === 'load') { g.runDiff = i; g.hooks = dif().hooks; hudLives(); hudScore(); }
    if (g.state === 'ready') showReady(); else diffUI();
  });

  // ---------- поверх поля ----------
  const GUEST = '<span>Войди, чтобы сохранять рекорды и получать опыт</span> · <a href="/opinion/#login">Войти</a>';
  const guestNote = () => (token() ? '' : `<p class="cg-o-note">${GUEST}</p>`);
  // фокус и клавиши игры — только пока они не в другом окне или меню: друзья, «Что нового» и ☰ открываются поверх и ставят
  // фокус себе. Иначе кнопка паузы забирала его через 60 мс, и пробел в окне друзей продолжал игру под ним
  const stage = frame.closest('.cg-stage') || frame;
  const here = (el) => !el || el === document.body || el === document.documentElement || stage.contains(el);
  function overlay(html, focus) {
    over.innerHTML = `<div class="cg-card">${html}</div>`;
    over.hidden = false;
    over.classList.toggle('ready', g.state === 'ready');
    if (focus) setTimeout(() => { const btn = over.querySelector('.btn.primary'); if (btn && g.state !== 'play' && !over.hidden && here(document.activeElement)) btn.focus({ preventScroll: true }); }, focus);
  }
  function showReady() {
    g.state = 'ready';
    diffUI();
    hint();
    overlay(`<p class="cg-o-text">${goal(g.runDiff)}</p>
      <button type="button" class="btn primary" data-act="start">Рыбачить</button>${guestNote()}`);
  }
  function showOver(score, rec, was) {
    const fish = g.catches.filter((id) => R.FISH[id].points);
    const top = fish.reduce((a, id) => (!a || R.FISH[id].points > R.FISH[a].points ? id : a), '');
    overlay(`<p class="cg-o-title${rec ? ' rec' : ''}" id="cgOverT">${rec ? 'Новый рекорд!' : 'Рыбалка окончена'}</p>
      <p class="cg-o-score">${score}</p>
      <p class="cg-o-meta">${was > 0 ? `<span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${was}</b></span>` : ''}<span><span>Поймано рыбы</span> <b>${fish.length}</b></span>${top ? `<span><span>Лучший улов</span> <b><span>${NAMES[top]}</span></b></span>` : ''}<span class="cg-o-dif"><span>Сложность</span> <b>${esc(DF.name(g.runDiff))}</b></span></p>
      <p class="cg-o-status" id="cgStatus" role="status">${token() ? '' : GUEST}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Сыграть ещё</button><a class="btn ghost" href="/games/">Все игры</a></div>`, 700);
  }
  over.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    // «Ещё раз» появляется сразу и под пальцем: первые 0,7 с клик по ней не начинает новую игру мимо итога (как пробел и Enter)
    if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); }
    else if (a.dataset.act === 'resume') resume();
    else if (a.dataset.act === 'restart') start();
  });

  // ---------- игра ----------
  function start() {
    if (!S || g.state === 'load') return;
    sprites(); // окрас могли сменить, пока шла прошлая игра
    fit(); // окно могли поменять, пока вкладка была в фоне (там нет ни кадров, ни событий resize)
    g.runDiff = g.diff; // сложность — та, что выбрана под полем; до конца игры она не меняется
    g.state = 'play';
    reset();
    diffUI();
    snd('tap');
    over.hidden = true;
    frame.classList.add('playing');
    pauseBtn.disabled = false;
    pauseIcon(false);
    // номер забега — сразу, не дожидаясь ответа: улов уйдёт с ним в конце (и только от того же входа — runTok)
    g.runTok = who();
    g.runP = g.runTok ? api('POST', '/games/catch/start', { v: VERSION, diff: g.runDiff }).catch((e) => ({ error: e.message })) : null;
    bgm(true);
    const r = frame.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) frame.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    runLoop(60);
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    g.hold = false;
    if (g.ph === 'aim') phase('idle');
    frame.classList.remove('playing');
    halt();
    draw();
    bgm(false);
    pauseIcon(true);
    overlay(`<p class="cg-o-title">Пауза</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button><button type="button" class="btn ghost" data-act="restart">Заново</button></div>`, 60);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    over.hidden = true;
    frame.classList.add('playing');
    pauseIcon(false);
    bgm(true);
    runLoop(60);
  }
  function end() {
    g.state = 'over'; g.overT = 0; g.hold = false; g.ph = 'idle'; g.joyT = 0; g.sadT = 0;
    g.guard = performance.now() + 700; // пробел или Enter сразу после конца не начинают новую игру
    clearTimeout(newT); newEl.hidden = true;
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    pauseIcon(false);
    hint();
    diffUI(); // сложность снова можно выбрать — для следующей игры
    const score = shown(), ms = Math.round(g.t * 1000);
    const was = best, rec = was > 0 && score > was;
    bgm(false);
    snd(rec ? 'win' : 'lose');
    if (!token()) { guestBest = Math.max(guestBest, score); best = guestBest; }
    showOver(score, rec, was);
    save(g.catches.slice(), ms, g.runP, g.runTok);
    runLoop(20);
  }
  // улов — на сервер (только вошедшим, только с номером забега и только от того же входа, что начинал игру); ответ — свежие
  // рекорды и лучшие за сегодня. my — номер сохранения: поздний ответ про прошлую игру не пишет в итог следующей
  async function save(catches, ms, runP, tok) {
    const my = ++saveN;
    const say = (html, bad) => { const el = $('cgStatus'); if (el && my === saveN) { el.innerHTML = html; el.classList.toggle('bad', !!bad); } };
    if (!runP) { if (token()) say('<span>Эта игра началась без входа — счёт не сохранился</span>', true); return; }
    // вышел или сменил аккаунт посреди игры: чужим входом счёт не шлём, а пришедшие рекорды в панель не пишем
    const moved = () => {
      if (who() === tok) return false;
      if (token()) say('<span>Вход сменился посреди игры — счёт не сохранился</span>', true); else say(GUEST);
      return true;
    };
    if (moved()) return;
    say('<span>Сохраняю…</span>');
    const run = await runP;
    if (moved()) return;
    if (!run || !run.run) { say(`<span>${esc((run && run.error) || 'Нет связи с сервером. Счёт не сохранился')}</span>`, true); return; }
    try {
      const d = await api('POST', '/games/catch/score', { v: VERSION, run: run.run, catches, ms });
      if (who() === tok) applyTop(d); // счёт сохранён тому, кто играл; пока шёл ответ, вход сменился — его рекорды в панель не пишем
      if (d.record && my === saveN) { const t = $('cgOverT'); if (t) { t.textContent = 'Новый рекорд!'; t.classList.add('rec'); } }
      say(`<span>${d.record ? 'Рекорд сохранён' : 'Сохранено'}</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
    } catch (e) { say(`<span>${esc(e.message)}</span>`, true); }
  }

  // ---------- справа: рекорды и лучшие за сегодня ----------
  function applyTop(d) {
    if (!d || !d.all || !d.today) return;
    best = d.all.best || 0;
    if (g.state !== 'play') hudScore();
    $('cgToday').textContent = d.today.best;
    $('cgAll').textContent = d.all.best;
    $('cgTodayN').textContent = d.today.games ? 'Игр сегодня: ' + d.today.games : '';
    const list = d.board || [];
    // ник — текст человека: translate="no" (иначе совпавший со словарём ник перевёлся бы); под ним — сложность лучшей игры
    $('cgBoard').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}<small><span>${esc(DF.name(x.diff))}</span>${x.handle ? ` · <span translate="no">@${esc(x.handle)}</span>` : ''}</small></span><b class="pts">${+x.score || 0}</b></li>`).join('');
    $('cgBoard').hidden = !list.length;
    $('cgNoFriends').hidden = !!d.friends;
    $('cgNoGames').hidden = !d.friends || list.some((x) => !x.me);
    $('cgFriends').hidden = false;
  }
  // вошли или вышли (здесь или в другой вкладке): рекорды и друзья — для нового аккаунта, гостю — приглашение войти
  function auth() {
    const t = token();
    if (t === seenToken) return;
    seenToken = t;
    $('cgGuest').hidden = !!t;
    $('cgRecs').hidden = !t;
    if (!t) { best = guestBest; $('cgFriends').hidden = true; if (g.state !== 'play') hudScore(); }
    else { best = 0; api('GET', '/games/catch/top').then((d) => { if (token() === t) applyTop(d); }).catch(() => {}); }
    if (g.state === 'ready') showReady();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // ---------- управление ----------
  // ползунок громкости — не ввод текста: посреди игры стрелки и пробел на нём — игре (игра их и гасит)
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  const ACTION = ['Space', 'Enter', 'ArrowDown', 'KeyS'];
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    // на кнопке или ссылке пробел и Enter — им самим; посреди игры пробел всё равно удочке, а Enter — кнопке
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    if (g.state === 'play') {
      if (ACTION.includes(c) && here(e.target) && !(c === 'Enter' && onCtl)) { e.preventDefault(); if (!e.repeat) press(); }
      else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      return;
    }
    if (!here(e.target)) return; // клавиши в окне друзей, «Что нового» или меню — им, а не игре под ними
    // зажатая клавиша (автоповтор): P не мигает паузой и продолжением, а пробел или Enter, которые держали, когда игра
    // кончилась, не начинают новую мимо итога
    if (e.repeat) { if (c === 'Space') e.preventDefault(); return; }
    if (g.state === 'pause' && (c === 'KeyP' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if ((g.state === 'ready' || g.state === 'over') && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); start(); }
  });
  addEventListener('keyup', (e) => { if (ACTION.includes(e.code) && ptr === null) release(); });
  // мышь или палец по полю: нажал — то же, что пробел
  let ptr = null;
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play' || ptr !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    ptr = e.pointerId;
    press();
  });
  const ptrEnd = (e) => { if (ptr !== e.pointerId) return; ptr = null; release(); };
  cv.addEventListener('pointerup', ptrEnd);
  cv.addEventListener('pointercancel', ptrEnd);
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  // нажали мышью мимо поля (шапка, меню, ссылка) — пауза (палец мимо поля — нет: промахнуться им легко); вкладку спрятали
  // или окно потеряло фокус — тоже пауза
  // «Во весь экран» (/games/full.js): кнопка — перед паузой; выход из полноэкранного режима — пауза, как уход со страницы
  if (window.CasualFull) window.CasualFull.mount({ stage, before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  // «Во весь экран» и «Звук» с ползунками громкости (.snd из /games/sound.js): нажатие и фокус на них посреди игры паузы не ставят
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  let tapAt = -1e3; // второй щелчок двойного по «Старт» (кнопка бывает сбоку от поля) паузу не ставит
  document.addEventListener('pointerdown', (e) => { if (g.state !== 'play') { tapAt = e.timeStamp; return; } if (e.timeStamp - tapAt > 500 && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { ptr = null; pause(); });
  // фокус ушёл из игры (Tab к шапке; окно друзей или «Что нового», открытое с клавиатуры, поставило фокус себе) — тоже пауза
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !here(e.target) && !keepPlay(e.target)) pause(); });

  // тема, вид или тема системы сменились — сцена в новых цветах
  const recolor = () => { colors(); draw(); };
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui', 'class'] });
  onMq(matchMedia('(prefers-color-scheme: dark)'), recolor);
  document.addEventListener('casualhub:ui', () => setTimeout(recolor, 80));

  // ---------- запуск ----------
  colors();
  fit();
  diffUI(); // выбрать сложность можно, пока грузится котик
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
    if (!ready()) { overlay('<p class="cg-o-text">Не загрузился котик. Обнови страницу</p>'); return; }
    sprites();
    document.querySelectorAll('[data-spr]').forEach((el) => { const p = S.grids[el.dataset.spr]; if (p) el.innerHTML = toSvg(p, el.dataset.k ? +el.dataset.k : 2); });
    hookOn = toSvg(S.grids.hook, 2);
    hookOff = toSvg(S.grids.hook, 2, true);
    hudLives();
    hudScore();
    auth();
    showReady();
    runLoop(20);
  });
})();
