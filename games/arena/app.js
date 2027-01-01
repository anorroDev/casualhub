/* Казуал Хаб: «Васян Арена» — арена на холсте (/games/arena/; волны, враги, оружие, вещи и цены — rules.js, сервер —
   functions/_lib/game-arena.js, общий пиксельный набор — /games/pix.js). Как Brotato: Васян бегает по арене, оружие
   (до шести) бьёт само по ближнему врагу, с врагов падает корм — это опыт и монетки. Волна кончается по времени; после
   неё — улучшение за каждый новый уровень (одно из четырёх) и магазин: оружие и вещи разной редкости, «перебросить»,
   «оставить в витрине» (замок), продать оружие; одинаковое оружие одной ступени сливается в ступень выше (I–IV).
   Эффекты на секунды — значками над полем: «мокрый», «испуг», «сытость», «ярость». 15 волн, боссы-пылесосы на 5-й, 10-й
   и 15-й; победа — финальный босс побеждён. «Забег дня» — зерно дня по Киеву: у всех одни стаи, витрины и улучшения
   (пока не перебросил), свободная игра — случайная.
   Управление: WASD или стрелки; мышью — зажать и вести (бежит к курсору); пальцем — вести по полю, как джойстиком.
   P или Esc — пауза; вкладку спрятали, окно потеряло фокус, нажали мышью мимо поля — тоже пауза.
   Рисунок: арена 480×320 пикселей, на экране кадр 240×160 вокруг Васяна (камера, как в Brotato); на экран — целым числом точек на пиксель (CasualPix.fitter). Васян — из vasyan.js
   (у хозяев — свой окрас и наряд), враги, снаряды и вещи нарисованы здесь. Слов на холсте нет — только цифры.
   Вошёл в аккаунт — забег уходит на сервер: start в начале (номер забега), score в конце (волны, враги, боссы, победа,
   время боя без пауз и магазина); оттуда же рекорды и лучшие «Забега дня» среди друзей. Гость играет без сохранения. */
(() => {
  const U = window.CasualUtil || {}, R = window.CasualArenaRules, X = window.CasualPix;
  const $ = (id) => document.getElementById(id);
  const cv = $('arCanvas'), frame = $('arFrame'), box = $('arBox'), over = $('arOver'), panel = $('arPanel');
  if (!cv || !R || !X) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  // музыка — весь забег, вместе с магазином между волнами: пауза, итог и уход со страницы её глушат (sound.js)
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const KEY = 'casualhub.arena.v1'; // выбор режима, сложности и первого оружия
  const pref = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } })();
  const savePref = () => { try { localStorage.setItem(KEY, JSON.stringify({ mode: g.mode, start: g.start, diff: g.diff })); } catch (e) {} };

  // ---------- мир ----------
  const W = 480, H = 320, M = 6; // арена и отступ от её края
  const VW = 240, VH = 160, PAD = 10; // кадр и насколько камера заглядывает за край арены
  const cam = { x: (W - VW) / 2, y: (H - VH) / 2 };
  const buf = document.createElement('canvas');
  const HD = 4; // кадр рисуется вчетверо крупнее: нарисованные картинки остаются гладкими
  buf.width = VW * HD; buf.height = VH * HD;
  const b = buf.getContext('2d');
  const clamp = (v, a, c) => Math.max(a, Math.min(c, v));
  const dist = (a, c) => Math.hypot(a.x - c.x, a.y - c.y);
  const angDiff = (a, c) => { let d = Math.abs(a - c) % (Math.PI * 2); return d > Math.PI ? Math.PI * 2 - d : d; };
  function segDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy || 1;
    const t = clamp(((px - x0) * dx + (py - y0) * dy) / l, 0, 1);
    return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
  }

  // ---------- нарисованные картинки ----------
  // пока картинка не загрузилась (или не нарисована вовсе), вместо неё — пиксельная
  const art = {};
  // «Старая графика» — пиксельные картинки; нарисованным остаётся только то, чего в пикселях нет
  const OLD = !!(window.CasualUtil && window.CasualUtil.art && window.CasualUtil.art.old), NEW_ONLY = ['boss', 'w_club', 'w_bomb', 'w_sling'];
  function load(name, src, done) {
    if (typeof Image !== 'function' || (OLD && !NEW_ONLY.includes(name))) return;
    const img = new Image();
    img.onload = () => { art[name] = img; if (done) done(img); };
    img.src = src;
  }
  function whiten(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  for (const n of ['cuke', 'pickle', 'spray', 'dryer', 'robo', 'boss']) load(n, `/art/v3/arena/${n}.webp`, (img) => { art[n + '_w'] = whiten(img); });
  const WEP_ART = ['paw', 'claws', 'yarn', 'bone', 'hiss', 'laser', 'club', 'bomb', 'sling'];
  for (const n of WEP_ART) load('w_' + n, `/art/v3/arena/w_${n}.webp`);
  for (const n of ['kibble', 'can', 'catnip']) load('i_' + n, `/art/v3/arena/i_${n}.webp`);
  load('swipe', '/art/v3/arena/swipe.webp');
  load('floor', '/art/v3/arena/floor.webp', () => { bgCv = null; });
  // картинка по центру точки: h — высота в клетках арены
  function putArt(img, x, y, h, flip, rot) {
    const w = h * (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
    b.save();
    b.translate(x, y);
    if (rot) b.rotate(rot);
    if (flip) b.scale(-1, 1);
    b.imageSmoothingEnabled = true;
    b.drawImage(img, -w / 2, -h / 2, w, h);
    b.restore();
  }

  // ---------- цвета ----------
  let C = null, bgCv = null;
  function colors() {
    C = { bg: X.theme('--panel-2', 'rgb(244,245,248)'), ink: X.theme('--ink', 'rgb(20,22,28)'), cell: X.theme('--cell', 'rgb(225,228,235)'),
      good: X.theme('--good', 'rgb(46,173,96)'), bad: X.theme('--bad', 'rgb(228,85,63)'), accent: X.theme('--accent', 'rgb(53,80,232)') };
    bgCv = null;
    X.clearText();
  }
  // пол арены — один раз на тему: ковёр с каймой и точки, как на фоне сайта
  function background() {
    if (bgCv) return bgCv;
    bgCv = document.createElement('canvas');
    bgCv.width = W; bgCv.height = H;
    const c = bgCv.getContext('2d');
    if (art.floor) {
      bgCv.width = W * 2; bgCv.height = H * 2;
      c.drawImage(art.floor, 0, 0, W * 2, H * 2);
      return bgCv;
    }
    c.fillStyle = X.rgb(C.bg); c.fillRect(0, 0, W, H);
    c.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.08));
    for (let y = 5, row = 0; y < H; y += 10, row++) for (let x = 5 + (row % 2) * 5; x < W; x += 10) c.fillRect(x, y, 1, 1);
    // коврики по углам: видно, что арена едет под Васяном
    c.fillStyle = X.rgb(X.mix(C.bg, C.accent, 0.05));
    for (const [x, y] of [[40, 34], [W - 130, 34], [40, H - 94], [W - 130, H - 94]]) c.fillRect(x, y, 90, 60);
    c.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.12));
    c.fillRect(2, 2, W - 4, 1); c.fillRect(2, H - 3, W - 4, 1); c.fillRect(2, 2, 1, H - 4); c.fillRect(W - 3, 2, 1, H - 4);
    c.fillStyle = X.rgb(X.mix(C.bg, C.accent, 0.1));
    c.fillRect(40, 30, W - 80, 1); c.fillRect(40, H - 31, W - 80, 1); c.fillRect(40, 30, 1, H - 60); c.fillRect(W - 41, 30, 1, H - 60);
    return bgCv;
  }

  // ---------- рисунки ----------
  const PAL = { G: '#2E7D32', g: '#43A047', l: '#8BCF7A', k: '#1B1B1F', w: '#FFFFFF', W: '#E8EBF0', r: '#E8483B', R: '#B23A27', b: '#4FA3F7', B: '#2F6FBF',
    s: '#D4EDFC', y: '#F2C230', Y: '#C9971A', o: '#F28E4C', p: '#F59AC4', P: '#8B6CFF', q: '#C3B0FF', n: '#A8693A', N: '#6E472C', e: '#9AA1AE',
    E: '#5E6573', L: '#D3D8E0', c: '#F3E8D6', m: '#3EC9A7' };
  const row = (inner) => '..R' + inner + 'R..';
  const ART = {
    cuke: ['..GGG..', '.GgglG.', '.GkgkG.', '.GgggG.', '.GglgG.', '.GgggG.', '.GgglG.', '.GgggG.', '..GGG..', '.G...G.'],
    cukeB: ['..GGG..', '.GgglG.', '.GkgkG.', '.GgggG.', '.GglgG.', '.GgggG.', '.GgglG.', '.GgggG.', '..GGG..', '..G.G..'],
    pickle: ['.GGGG.', 'GkggkG', 'GggggG', 'GglggG', '.GGGG.', 'G....G'],
    pickleB: ['.GGGG.', 'GkggkG', 'GggggG', 'GglggG', '.GGGG.', '.G..G.'],
    spray: ['..EEE..', '..EeE..', 'EEEEE..', '..LLL..', '.LbbbL.', '.LkbkL.', '.LbbbL.', '.LbsbL.', '.LbbbL.', '..LLL..'],
    dryer: ['...ppppp...', '..ppppppppE', 'EEpkpppkppE', '..ppppppppE', '...ppppp...', '.....pp....', '.....pp....', '.....EE....'],
    robo: ['...EEEEEE...', '.EEeeeeeeEE.', 'EeeeemmeeeeE', 'EeeeeeeeeeeE', 'EeeekeekeeeE', '.EEeeeeeeEE.', '...EEEEEE...'],
    boss: ['......RRRRRRRR......', '....RR' + 'r'.repeat(8) + 'RR....', '...R' + 'r'.repeat(12) + 'R...', row('rkkrrrrrrrrkkr'), row('rrwkrrrrrrwkrr'), row('rrwwrrrrrrwwrr'),
      row('r'.repeat(14)), row('rrrkkkkkkkkrrr'), row('rrrkwkwkwkkrrr'), row('r'.repeat(14)), '...R' + 'r'.repeat(12) + 'R...', '....RRRRRRRRRRRR....', '..EEE' + '.'.repeat(10) + 'EEE..', '...E' + '.'.repeat(12) + 'E...'],
    yarn: ['.PP.', 'PqPP', 'PPqP', '.PP.'],
    bone: ['w.w.w..', 'wwwwwwk', 'w.w.w..'],
    fish: ['.ooo.o', 'okoooo', '.ooo.o'],
    drop: ['.b.', 'bsb', 'bbb', '.b.'],
    kibble: ['nN', 'Nn'],
    can: ['LLLL', 'LbbL', 'LwwL', 'LLLL'],
    nip: ['.g.', 'gGg', '.G.'],
    coin: ['.yy.', 'yYYy', 'yYYy', '.yy.'],
    w_paw: ['.p.p.p.', '.......', '..ppp..', '.ppppp.', '.ppppp.', '..ppp..'],
    w_claws: ['W.W.W..', 'W.W.W..', '.W.W.W.', '.W.W.W.', '..W.W.W', '..W.W.W'],
    w_yarn: ['..PPP..', '.PqPPP.', 'PPPqPPP', 'PqPPPqP', 'PPPqPPP', '.PPPqP.', '..PPP.q'],
    w_bone: ['w..w.w.w.', '.wwwwwwwk', 'w..w.w.w.'],
    w_fish: ['.oooo..o', 'okoooooo', '.oooo..o'],
    w_hiss: ['.rrrrr.', 'r.....r', 'r.rrr.r', 'r.r.r.r', 'r.rrr.r', 'r.....r', '.rrrrr.'],
    w_laser: ['....rrr', '...r...', 'EEEr...', 'EyEE...', 'EEE....'],
    i_scratcher: ['..N..', '.ccc.', '.nnn.', '.ccc.', '.nnn.', 'NNNNN'],
    i_bell: ['..y..', '.yyy.', '.yyy.', 'yyyyy', '..k..'],
    i_pillow: ['bbbbbbb', 'bsssssb', 'bsssssb', 'bbbbbbb'],
    i_mint: ['..g..', '.ggg.', 'ggGgg', '.gGg.', '..G..'],
    i_magnet: ['w...w', 'r...r', 'r...r', '.rrr.'],
    i_dot: ['..r..', '.rrr.', 'rrwrr', '.rrr.', '..r..'],
    i_box: ['nnnnnn', 'nNNNNn', 'nnnnnn', 'nnnnnn'],
    i_socks: ['..ww', '..rr', '..ww', 'wwww', 'rrww'],
    i_cap: ['..y..', '..P..', '.PyP.', '.yPy.', 'PyPyP'],
    i_warmbowl: ['.e.e.', 'e.e..', '.....', 'LLLLL', '.LLL.'],
    i_valerian: ['..N..', '.ccc.', '.mmm.', '.mmm.', '.mmm.'],
    i_scarf: ['rwrwr', 'wrwrw', '...rw', '...wr'],
    i_mouse: ['.e....', 'eeeee.', 'eeeekp', '.e.e..'],
    i_tail: ['...oo', '..oo.', '.oo..', 'oo...', 'c....'],
    i_alarm: ['r...r', '.www.', 'wwkww', 'wwkkw', '.www.'],
    i_remote: ['EEE', 'ErE', 'EEE', 'EyE', 'EbE', 'EEE'],
    i_tin: ['LLLLL', 'LbbbL', 'LwbwL', 'LbbbL', 'LLLLL'],
    i_crown: ['y.y.y', 'yyyyy', 'yrybY', 'yyyyy'],
    i_catnip: ['g.g.g', '.ggg.', '..G..', '.NNN.', '.NNN.'],
    i_energy: ['..L..', 'PPPPP', 'PPyPP', 'PyyPP', 'PPyPP', 'PPPPP'],
    i_bed: ['P.....P', 'PPPPPPP', 'PcccccP', 'PPPPPPP'],
    i_slipper: ['..rrr', '.rrrr', 'rrrr.', 'rr...'],
    i_nine: ['rr.rr', 'rrrrr', 'rrwrr', '.rrr.', '..r..'],
    i_sharp: ['y.y.y', 'y.y.y', '.y.y.', '.y.y.'],
    i_goldfish: ['..yyy.y', '.yyyyyy', 'ykyyy.y', '.yyyyyy', '..yyy.y'],
    b_wet: ['.b.', 'bsb', 'bbb'],
    b_scared: ['rr', 'rr', 'rr', '..', 'rr'],
    b_fed: ['LLL', 'LbL', 'LLL'],
    b_frenzy: ['..r..', '.rrr.', 'rrRrr', '.rRr.', '..R..'],
  };
  // иконка улучшения — как у вещи с той же характеристикой
  const grid = (name) => (name === 'heart' ? window.CasualVasyan.pixels('heart') : X.fromRows(ART[name], PAL));
  const svgOf = (name, k = 3, off) => X.toSvg(X.outlined(grid(name)), k, off);
  const UP_ICON = { hp: 'heart', dmg: 'i_scratcher', as: 'i_bell', spd: 'i_mint', armor: 'i_box', range: 'i_dot', crit: 'i_mouse', dodge: 'i_scarf', regen: 'i_warmbowl', steal: 'i_valerian', pick: 'i_magnet', luck: 'i_cap', coins: 'coin', wet: 'b_wet' };
  const statPic = (id, k = 3) => OLD ? svgOf(UP_ICON[id] || 'heart', k) : `<img class="ar-wimg ar-s" src="/art/v3/arena/s_${id}.webp" alt="">`;
  // предметы, для которых картинка уже нарисована; остальные — пиксельные
  const ITEM_ART = ['warmbowl', 'valerian', 'scarf', 'mouse', 'tail', 'alarm', 'remote', 'tin', 'crown', 'catnip', 'energy', 'bed', 'slipper', 'nine', 'sharp', 'goldfish'];
  const itemPic = (id, k) => (!OLD && ITEM_ART.includes(id) ? `<img class="ar-wimg ar-i" src="/art/v3/arena/i_${id}.webp" alt="">` : svgOf('i_' + id, k));
  const wepPic = (id, k) => (WEP_ART.includes(id) && (!OLD || NEW_ONLY.includes('w_' + id)) ? `<img class="ar-wimg" src="/art/v3/arena/w_${id}.webp" alt="">` : svgOf('w_' + id, k));
  const FOE_ART = { cuke: ['cuke', 'cukeB'], pickle: ['pickle', 'pickleB'], spray: ['spray', 'spray'], dryer: ['dryer', 'dryer'], robo: ['robo', 'robo'], boss: ['boss', 'boss'] };
  const CAT_FRAMES = ['walkA', 'walkB', 'sit', 'blink', 'scared', 'jump', 'hang', 'hangB', 'lickA', 'lickB', 'wipeA', 'wipeB', 'washA', 'washB'];
  const WASH = ['lickA', 'lickB', 'lickA', 'lickB', 'wipeA', 'wipeB', 'wipeA', 'wipeB', 'washA', 'washB', 'washA', 'washB'];
  let S = null, look = '';
  // гладкий Васян — та же картинка, что на сайте; градиенты объёма вкладываются в сам рисунок
  function smoothCat(n, o, key) {
    if (OLD || typeof Image !== 'function') return;
    const big = window.CasualVasyan.hires && window.CasualVasyan.hires(n, o);
    if (big) { art['cat_' + n] = big; return; }
    const svg = window.CasualVasyan.svg && window.CasualVasyan.svg(n, o, 8);
    const g3 = document.getElementById('vy3s');
    if (!svg || !g3) return;
    const src = svg.replace(/^<svg([^>]*)>/, (m, a) => `<svg xmlns="http://www.w3.org/2000/svg"${a}>${g3.closest('defs').outerHTML}`);
    load('cat_' + n, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src), (img) => {
      if (key !== look) { delete art['cat_' + n]; return; }
      // svg с фильтрами — дорого рисовать в каждом кадре: один раз на холст
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      art['cat_' + n] = c;
    });
  }
  function sprites() {
    const V = window.CasualVasyan, mine = !!(V.own && V.own());
    const o = { coat: mine && V.skin ? V.skin() : 'classic', outfit: mine && V.outfit ? V.outfit() : 'none' };
    const key = o.coat + '|' + o.outfit;
    if (S && key === look) return;
    look = key;
    const cat = {};
    for (const n of CAT_FRAMES) { const p = X.outlined(V.pixels(n, o)); cat[n] = [X.toCanvas(p), X.toCanvas(X.mirror(p))]; }
    for (const n of CAT_FRAMES) { delete art['cat_' + n]; smoothCat(n, o, key); }
    if (S) { S.cat = cat; return; }
    const foe = {}, flash = {};
    for (const [k, names] of Object.entries(FOE_ART)) {
      foe[k] = names.map((n) => { const p = X.outlined(grid(n)); return [X.toCanvas(p), X.toCanvas(X.mirror(p))]; });
      flash[k] = X.toCanvas(X.tint(X.outlined(grid(names[0])), '#FFFFFF'));
    }
    const one = (n) => X.toCanvas(X.outlined(grid(n)));
    S = { cat, foe, flash, yarn: one('yarn'), bone: [one('bone'), X.toCanvas(X.mirror(X.outlined(grid('bone'))))], fish: [X.toCanvas(X.mirror(X.outlined(grid('fish')))), one('fish')],
      drop: one('drop'), kibble: one('kibble'), can: one('can'), nip: one('nip') };
  }

  // ---------- состояние ----------
  // state: load → ready → play ⇄ pause → level → shop → play … → over
  // diff — сложность, выбранная перед боем (R.DIFF; по умолчанию «Дефолтный»); runDiff — сложность идущего забега
  const g = { state: 'load', mode: pref.mode === 'free' ? 'free' : 'day', start: R.START.includes(pref.start) ? pref.start : 'paw', diff: Number.isInteger(pref.diff) && R.DIFF[pref.diff] ? pref.diff : 1, runDiff: 1, seed: '', wave: 0, wt: 0, fightBase: 0,
    times: [], gi: 0, summoned: 0, boss: null, srng: null, foes: [], marks: [], shots: [], spits: [], drops: [], fx: [], pops: [], rings: [], beams: [], swipes: [],
    kills: 0, bosses: 0, win: false, done: 0, pend: 0, shop: null, locked: [], runP: null, runTok: '', overT: 0, guard: 0, idle: 0, banner: 0, tickS: -1, why: '' };
  const pl = { x: W / 2, y: H / 2, face: 1, moving: false, walkT: 0, hp: 12, maxHp: 12, inv: 0, hitT: 0, lv: 1, xp: 0, coins: 0, weps: [], items: {}, ups: {}, st: { ...R.BASE },
    buffs: {}, regenT: 0, stealT: 0, livesUsed: 0, lives: 0, orbit: 0 };
  const keys = { l: false, r: false, u: false, d: false };
  let ptr = null, best = 0, guestBest = 0, seenToken = null;
  // чей сейчас вход: id профиля ('' — гость). Токен у того же человека может смениться, поэтому сверяем не его
  const who = () => { if (!X.token()) return ''; try { return String((JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null') || {}).id || ''); } catch (e) { return ''; } };

  function recalc() {
    const st = { ...R.BASE };
    for (const [id, n] of Object.entries(pl.items)) for (const [k, v] of Object.entries(R.ITEMS[id].st)) st[k] += v * n;
    for (const [k, v] of Object.entries(pl.ups)) st[k] += v;
    pl.st = st;
    pl.maxHp = Math.max(1, Math.round(st.hp));
    pl.hp = Math.min(pl.hp, pl.maxHp);
    pl.lives = Math.max(0, (pl.items.nine || 0) - pl.livesUsed);
  }
  const dif = () => R.DIFF[g.runDiff] || R.DIFF[1];
  const stat = (k) => { const v = pl.st[k] || 0, c = R.CAP[k]; return c == null ? v : Array.isArray(c) ? clamp(v, c[0], c[1]) : Math.min(c, v); };
  const near = (id) => { const k = R.WEAPONS[id].kind; return k === 'melee' || k === 'aura'; };
  const wRange = (w) => R.WEAPONS[w.id].range + stat('range') * (near(w.id) ? 0.4 : 1);
  const wCd = (w) => Math.max(0.12, R.WEAPONS[w.id].cd * R.TIER_CD[w.tier] / Math.max(0.5, 1 + (stat('as') + (pl.buffs.frenzy > 0 ? 40 : 0)) / 100));
  const wDmg = (w) => R.WEAPONS[w.id].dmg * R.TIER_DMG[w.tier] * Math.max(0.1, 1 + (stat('dmg') + stat(near(w.id) ? 'melee' : 'ranged')) / 100);
  const extraPierce = (w) => (w.id === 'bone' ? w.tier : 0), extraBounce = (w) => (w.id === 'yarn' ? w.tier : 0);

  function newRun() {
    g.seed = g.mode === 'day' ? 'arena:' + X.kyivDay() : 'arena:free:' + Math.random().toString(36).slice(2);
    g.runDiff = g.diff;
    Object.assign(g, { wave: 0, wt: 0, fightBase: 0, foes: [], marks: [], shots: [], spits: [], drops: [], fx: [], pops: [], rings: [], beams: [], swipes: [],
      kills: 0, bosses: 0, win: false, done: 0, pend: 0, shop: null, locked: [], overT: 0, why: '' });
    Object.assign(pl, { lv: 1, xp: 0, coins: 0, weps: [{ id: g.start, tier: 0, cd: 0.4, kick: 0, ang: 0 }], items: {}, ups: {}, buffs: {}, livesUsed: 0, hp: 999 });
    recalc();
    pl.hp = pl.maxHp;
  }

  // ---------- волна ----------
  function startWave(n) {
    g.wave = n; g.wt = 0; g.times = R.groupTimes(n); g.gi = 0; g.summoned = 0; g.boss = null; g.tickS = -1;
    g.srng = X.rng(g.seed + ':w' + n);
    g.foes = []; g.marks = []; g.shots = []; g.spits = []; g.drops = []; g.rings = []; g.beams = []; g.swipes = [];
    ptr = null; // палец или кнопку мыши отпустили над магазином (поле было спрятано) — pointerup сюда не дошёл
    // здоровье между волнами: на «Жестоком» и «Хардкорщике» возвращается только часть (heal)
    const heal = n === 1 ? 1 : dif().heal;
    Object.assign(pl, { x: W / 2, y: H / 2 + 10, hp: Math.min(pl.maxHp, Math.max(0, pl.hp) + pl.maxHp * heal), inv: 1, hitT: 0, buffs: {}, regenT: 0 });
    pl.weps.forEach((w, i) => { w.cd = 0.3 + i * 0.12; });
    if (R.BOSS_WAVES.includes(n)) g.marks.push({ x: pl.x, y: Math.max(24, pl.y - 56), type: 'boss', t: 0, life: 1.0 });
    g.banner = 1.3;
  }
  const typesFor = (wave) => Object.entries(R.ENEMIES).filter(([, d]) => d.from <= wave);
  function pickType(rnd) {
    const list = typesFor(g.wave), sum = list.reduce((s, [, d]) => s + d.w, 0);
    let x = rnd() * sum;
    for (const [k, d] of list) { x -= d.w; if (x < 0) return k; }
    return list[0][0];
  }
  // стая: метки на полу, через 0,7 с на их месте появляются враги (сколько меток, столько врагов — как считает сервер)
  function spawnGroup() {
    const rnd = g.srng, n = R.sizeOf(g.wave);
    // стая встаёт в 60–170 точках от Васяна: часть — за краем кадра, но дойти успевают все
    const dir = rnd() * Math.PI * 2, far = 60 + rnd() * 110, at = (v, max) => clamp(v, M + 14, max - M - 14);
    let cx = at(pl.x + Math.cos(dir) * far, W), cy = at(pl.y + Math.sin(dir) * far, H);
    if (Math.hypot(cx - pl.x, cy - pl.y) < 56) { cx = at(pl.x - Math.cos(dir) * far, W); cy = at(pl.y - Math.sin(dir) * far, H); }
    for (let i = 0; i < n; i++) {
      const type = pickType(rnd), a = rnd() * Math.PI * 2, rr = 3 + rnd() * 11;
      g.marks.push({ x: clamp(cx + Math.cos(a) * rr, M + 4, W - M - 4), y: clamp(cy + Math.sin(a) * rr, M + 6, H - M - 4), type, t: 0, life: 0.7 });
    }
  }
  function makeFoe(type, x, y) {
    if (type === 'boss') {
      const D = dif(), k = R.BOSS_WAVES.indexOf(g.wave), hp = R.BOSS.hp[Math.max(0, k)] * D.hp;
      // въезжает сверху полторы секунды — пока неуязвим (сервер не верит победе раньше 3 с финальной волны)
      return { type, boss: true, x, y: y - 84, ty: y, r: R.BOSS.r, hp, max: hp, spd: R.BOSS.spd * D.spd, dmg: (R.BOSS.dmg + Math.floor((g.wave - 1) / R.GROW.dmgEvery)) * D.dmg, st: 'enter', stT: 1.5,
        suckT: R.BOSS.suck[0] * 0.6, dashT: R.BOSS.dash[0] * 0.8, kx: 0, ky: 0, flash: 0, face: 1, t: 0, food: R.BOSS.food };
    }
    const D = dif(), d = R.ENEMIES[type], hp = d.hp * (1 + R.GROW.hpK * (g.wave - 1)) * D.hp;
    return { type, x, y, r: d.r, hp, max: hp, spd: d.spd * D.spd, dmg: (d.dmg + Math.floor((g.wave - 1) / R.GROW.dmgEvery)) * D.dmg, st: 'walk', stT: 0, t: Math.random() * 2,
      cd: d.shoot ? d.shoot[0] * (0.4 + Math.random() * 0.6) : d.dash ? d.dash[3] * Math.random() : d.hop ? d.hop[0] * Math.random() : 0,
      side: Math.random() < 0.5 ? -1 : 1, kx: 0, ky: 0, flash: 0, face: 1, food: d.food };
  }
  function summon(e) {
    for (let i = 0; i < R.SPAWN.summon[1]; i++) {
      const a = (i / R.SPAWN.summon[1]) * Math.PI * 2 + Math.random();
      g.foes.push(makeFoe('cuke', clamp(e.x + Math.cos(a) * 16, M + 4, W - M - 4), clamp(e.y + Math.sin(a) * 14, M + 6, H - M - 4)));
    }
    bits(e.x, e.y, ['#43A047', '#2E7D32'], 6);
  }

  // ---------- бой ----------
  const alive = (e) => !e.dead && e.st !== 'enter';
  function nearestFoe(x, y, range, skip) {
    let best = null, bd = Infinity;
    for (const e of g.foes) {
      if (!alive(e) || (skip && skip.has(e))) continue;
      const d = Math.hypot(e.x - x, e.y - y) - e.r;
      if (d <= range && d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function fire(w, dt) {
    w.kick = Math.max(0, w.kick - dt);
    w.cd -= dt * (pl.buffs.scared > 0 ? 0.5 : 1);
    if (w.cd > 0) return;
    const d = R.WEAPONS[w.id], range = wRange(w), t = nearestFoe(pl.x, pl.y, range);
    if (!t) { w.cd = 0; return; }
    w.cd = wCd(w);
    const ang = Math.atan2(t.y - pl.y, t.x - pl.x), cos = Math.cos(ang), sin = Math.sin(ang);
    w.kick = SWING; w.ang = ang;
    if (d.kind === 'melee') {
      for (const e of g.foes) if (alive(e) && dist(e, pl) <= range + e.r && angDiff(Math.atan2(e.y - pl.y, e.x - pl.x), ang) <= d.arc / 2 + 0.15) hit(e, w, ang, d.knock);
      g.swipes.push({ x: pl.x, y: pl.y, a: ang, r: range, arc: d.arc, t: 0, c: w.id === 'paw' ? PAL.p : PAL.W });
    } else if (d.kind === 'shot') {
      g.shots.push({ w, x: pl.x, y: pl.y - 2, vx: cos * d.speed, vy: sin * d.speed, left: range, pierce: (d.pierce || 0) + extraPierce(w), bounce: (d.bounce || 0) + extraBounce(w),
        boom: !!d.boomerang, back: false, hit: new Set(), spin: 0 });
    } else if (d.kind === 'bomb') {
      g.shots.push({ w, x: pl.x, y: pl.y - 2, vx: cos * d.speed, vy: sin * d.speed, left: Math.min(range, dist(t, pl)), pierce: 0, bounce: 0, bomb: true, hit: new Set(), spin: 0 });
    } else if (d.kind === 'aura') {
      for (const e of g.foes) if (alive(e) && dist(e, pl) <= range + e.r) hit(e, w, Math.atan2(e.y - pl.y, e.x - pl.x), d.knock);
      g.rings.push({ x: pl.x, y: pl.y, r: range, t: 0 });
    } else {
      const ex = pl.x + cos * range, ey = pl.y + sin * range;
      for (const e of g.foes) if (alive(e) && segDist(e.x, e.y, pl.x, pl.y, ex, ey) <= e.r + 2) hit(e, w, ang, 12);
      g.beams.push({ x0: pl.x, y0: pl.y - 2, x1: ex, y1: ey, t: 0 });
    }
  }
  function hit(e, w, ang, knock) {
    let dmg = wDmg(w);
    const crit = Math.random() * 100 < stat('crit');
    if (crit) dmg *= 1.75;
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg; e.flash = 0.08;
    if (knock && !e.boss) { e.kx += Math.cos(ang) * knock; e.ky += Math.sin(ang) * knock; }
    pop(String(dmg), crit ? '#F2C230' : X.rgb(C.ink), e.x, e.y - e.r - 1);
    if (stat('steal') > 0 && pl.stealT <= 0 && pl.hp < pl.maxHp && Math.random() * 100 < stat('steal')) { pl.hp = Math.min(pl.maxHp, pl.hp + 1); pl.stealT = 0.15; pop('+1', X.rgb(C.good), pl.x, pl.y - 10); }
    if (e.hp <= 0 && !e.dead) die(e);
  }
  function die(e) {
    e.dead = true;
    bits(e.x, e.y, e.boss ? ['#E8483B', '#B23A27', '#5E6573'] : e.type === 'robo' ? ['#9AA1AE', '#5E6573'] : e.type === 'spray' ? ['#4FA3F7', '#D3D8E0'] : e.type === 'dryer' ? ['#F59AC4', '#5E6573'] : ['#43A047', '#2E7D32'], e.boss ? 14 : 4);
    for (let i = 0; i < e.food; i++) g.drops.push({ k: 'kibble', x: e.x + (Math.random() - 0.5) * (e.boss ? 30 : 8), y: e.y + (Math.random() - 0.5) * (e.boss ? 24 : 8), fly: false });
    if (e.type === 'robo' || Math.random() < R.DROPS.can) g.drops.push({ k: 'can', x: e.x, y: e.y, fly: false });
    else if (Math.random() < R.DROPS.nip) g.drops.push({ k: 'nip', x: e.x, y: e.y, fly: false });
    if (e.boss) {
      g.bosses++; g.boss = null;
      snd('win');
      if (g.wave === R.WAVES) { g.win = true; finish('win'); }
    } else g.kills++;
  }
  function hurt(dmg) {
    if (pl.inv > 0 || g.state !== 'play') return;
    if (Math.random() * 100 < stat('dodge')) { pl.inv = 0.25; bits(pl.x, pl.y - 4, ['#FFFFFF', '#D3D8E0'], 3); return; }
    const a = stat('armor'), d = Math.max(0.5, dmg * (a >= 0 ? 1 / (1 + a * 0.12) : 1 + -a * 0.08));
    pl.hp -= d; pl.inv = R.INV; pl.hitT = 0.4;
    pop('-' + Math.max(1, Math.round(d)), X.rgb(C.bad), pl.x, pl.y - 12);
    if (pl.hp > 0) { snd('bad'); return; }
    if (pl.lives > 0) { pl.livesUsed++; recalc(); pl.hp = Math.ceil(pl.maxHp / 2); pl.inv = 2; snd('good'); bits(pl.x, pl.y, ['#E8483B', '#FFFFFF'], 10); return; }
    finish('dead');
  }
  const buff = (k) => { pl.buffs[k] = R.BUFFS[k].sec; };

  function updPlayer(dt) {
    let ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
    if (ptr && ptr.mode === 'stick') { const dx = ptr.cx - ptr.x0, dy = ptr.cy - ptr.y0, l = Math.hypot(dx, dy); if (l > 6) { const k = Math.min(1, (l - 6) / 22) / l; ix = dx * k; iy = dy * k; } }
    else if (ptr && ptr.mode === 'mouse') { const dx = ptr.sx + cam.x - pl.x, dy = ptr.sy + cam.y - pl.y, l = Math.hypot(dx, dy); if (l > 2) { ix = dx / l; iy = dy / l; } }
    const l = Math.hypot(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    const sp = R.SPEED * Math.max(0.3, 1 + stat('spd') / 100) * (pl.buffs.wet > 0 ? 0.6 : 1);
    let px = 0, py = 0;
    if (g.boss && g.boss.st === 'suck') { const dx = g.boss.x - pl.x, dy = g.boss.y - pl.y, d = Math.hypot(dx, dy) || 1; px = dx / d * R.BOSS.suck[2]; py = dy / d * R.BOSS.suck[2]; }
    const was = pl.x;
    pl.x = clamp(pl.x + (ix * sp + px) * dt, M + 5, W - M - 5);
    pl.y = clamp(pl.y + (iy * sp + py) * dt, M + 8, H - M - 3);
    pl.moving = Math.hypot(ix, iy) > 0.05;
    if (pl.moving) { pl.walkT += dt; if (Math.abs(ix) > 0.05) pl.face = ix > 0 ? 1 : -1; } else if (Math.abs(pl.x - was) > 0.01) pl.face = pl.x > was ? 1 : -1;
    pl.inv -= dt; pl.hitT -= dt; pl.stealT -= dt; pl.orbit += dt;
    for (const k of Object.keys(pl.buffs)) { pl.buffs[k] -= dt; if (pl.buffs[k] <= 0) delete pl.buffs[k]; }
    const reg = stat('regen') + (pl.buffs.fed > 0 ? 10 : 0);
    if (reg > 0 && pl.hp < pl.maxHp) { pl.regenT += dt; const every = 10 / reg; if (pl.regenT >= every) { pl.regenT -= every; pl.hp = Math.min(pl.maxHp, pl.hp + 1); } } else pl.regenT = 0;
  }
  function updFoe(e, dt) {
    e.t += dt; e.flash -= dt;
    if (e.st === 'enter') { e.y += 84 / 1.5 * dt; e.stT -= dt; if (e.stT <= 0) { e.st = 'walk'; e.y = e.ty; } return; }
    const dx = pl.x - e.x, dy = pl.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    let vx = ux * e.spd, vy = uy * e.spd;
    if (e.boss) {
      const B = R.BOSS;
      const rg = e.rage ? B.rage[1] : 1; // в добавочное время всасывает и бросается чаще
      e.suckT -= dt * rg; e.dashT -= dt * rg;
      if (e.st === 'suck') { vx = vy = 0; e.stT -= dt; if (e.stT <= 0) e.st = 'walk'; }
      else if (e.st === 'aim') { vx = vy = 0; e.stT -= dt; if (e.stT <= 0) { e.st = 'dash'; e.stT = B.dash[3]; } }
      else if (e.st === 'dash') { vx = e.hx * B.dash[2]; vy = e.hy * B.dash[2]; e.stT -= dt; if (e.stT <= 0) e.st = 'walk'; }
      else if (e.suckT <= 0) { e.st = 'suck'; e.stT = B.suck[1]; e.suckT = B.suck[0]; buff('scared'); snd('bad', 0.6); }
      else if (e.dashT <= 0 && d < 130) { e.st = 'aim'; e.stT = B.dash[1]; e.dashT = B.dash[0]; e.hx = ux; e.hy = uy; }
      // подмога: summon[1] огурцов на каждой summon[0]-й секунде волны (столько же считает сервер); в добавочное время — нет
      const due = Math.floor(Math.min(g.wt, R.waveTime(g.wave)) / R.SPAWN.summon[0] + 1e-9);
      while (g.summoned < due) { g.summoned++; summon(e); }
    } else {
      const D = R.ENEMIES[e.type];
      if (D.hop) {
        e.cd -= dt;
        if (e.st === 'hop') { vx = e.hx * D.hop[1]; vy = e.hy * D.hop[1]; e.stT -= dt; if (e.stT <= 0) e.st = 'walk'; }
        else if (e.cd <= 0) { e.st = 'hop'; e.stT = D.hop[2]; e.hx = ux; e.hy = uy; e.cd = D.hop[0]; }
      } else if (D.shoot) {
        const [nearR, farR] = D.keep;
        if (d < nearR) { vx = -vx; vy = -vy; } else if (d <= farR) { vx = -uy * e.spd * 0.6 * e.side; vy = ux * e.spd * 0.6 * e.side; }
        e.cd -= dt;
        if (e.cd <= 0 && d < 140) { e.cd = D.shoot[0]; g.spits.push({ x: e.x, y: e.y - 2, vx: ux * D.shoot[1], vy: uy * D.shoot[1], left: 170 }); }
      } else if (D.dash) {
        e.cd -= dt;
        if (e.st === 'aim') { vx = vy = 0; e.stT -= dt; if (e.stT <= 0) { e.st = 'dash'; e.stT = D.dash[2]; } }
        else if (e.st === 'dash') { vx = e.hx * D.dash[1]; vy = e.hy * D.dash[1]; e.stT -= dt; if (e.stT <= 0) { e.st = 'walk'; e.cd = D.dash[3]; } }
        else if (e.cd <= 0 && d < 100) { e.st = 'aim'; e.stT = D.dash[0]; e.hx = ux; e.hy = uy; }
      }
    }
    const kd = Math.pow(0.0005, dt);
    e.x = clamp(e.x + (vx + e.kx) * dt, M + e.r, W - M - e.r);
    e.y = clamp(e.y + (vy + e.ky) * dt, M + e.r, H - M - 2);
    e.kx *= kd; e.ky *= kd;
    if (Math.abs(vx) > 1) e.face = vx > 0 ? 1 : -1;
    if (d < e.r + 5) hurt(e.dmg);
  }
  // враги не лезут друг в друга (босс расталкивает остальных)
  function separate() {
    const f = g.foes;
    for (let i = 0; i < f.length; i++) {
      const a = f[i];
      if (a.dead || a.st === 'enter') continue;
      for (let j = i + 1; j < f.length; j++) {
        const c = f[j];
        if (c.dead || c.st === 'enter') continue;
        const dx = c.x - a.x, dy = c.y - a.y, min = a.r + c.r - 2, d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2, ux = dx / d, uy = dy / d;
        const wa = a.boss ? 0 : c.boss ? 1 : 0.5, wc = 1 - wa;
        a.x -= ux * push * 2 * wa; a.y -= uy * push * 2 * wa; c.x += ux * push * 2 * wc; c.y += uy * push * 2 * wc;
      }
    }
  }
  function updShots(dt) {
    for (let i = g.shots.length - 1; i >= 0; i--) {
      const s = g.shots[i], d = R.WEAPONS[s.w.id];
      if (s.boom && s.back) {
        const dx = pl.x - s.x, dy = pl.y - 2 - s.y, l = Math.hypot(dx, dy) || 1;
        s.vx = dx / l * d.speed * 1.1; s.vy = dy / l * d.speed * 1.1;
        if (l < 6) { g.shots.splice(i, 1); continue; }
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.spin += dt;
      s.left -= Math.hypot(s.vx, s.vy) * dt;
      // бомба долетела или задела кого-то — взрыв бьёт всех вокруг
      if (s.bomb) {
        if (s.left > 0 && !g.foes.some((e) => alive(e) && Math.hypot(e.x - s.x, e.y - s.y) <= e.r + 2)) continue;
        g.shots.splice(i, 1);
        for (const e of g.foes) if (alive(e) && Math.hypot(e.x - s.x, e.y - s.y) <= d.blast + e.r) hit(e, s.w, Math.atan2(e.y - s.y, e.x - s.x), 40);
        g.rings.push({ x: s.x, y: s.y, r: d.blast, t: 0 });
        bits(s.x, s.y, ['#6CCF5A', '#2E7D32', '#D9F2B4'], 10);
        continue;
      }
      if (s.left <= 0) { if (s.boom && !s.back) { s.back = true; s.hit.clear(); } else if (!s.boom) { g.shots.splice(i, 1); continue; } }
      if (s.x < 0 || s.x > W || s.y < 0 || s.y > H) { if (s.boom && !s.back) { s.back = true; s.hit.clear(); } else if (!s.boom) { g.shots.splice(i, 1); continue; } }
      for (const e of g.foes) {
        if (!alive(e) || s.hit.has(e) || Math.hypot(e.x - s.x, e.y - s.y) > e.r + 2) continue;
        s.hit.add(e);
        hit(e, s.w, Math.atan2(s.vy, s.vx), d.knock || 10);
        if (s.boom) continue;
        if (s.bounce > 0) {
          const n = nearestFoe(s.x, s.y, 64, s.hit);
          if (n) { s.bounce--; const a = Math.atan2(n.y - s.y, n.x - s.x); s.vx = Math.cos(a) * d.speed; s.vy = Math.sin(a) * d.speed; s.left = Math.max(s.left, 64); continue; }
        }
        if (s.pierce > 0) { s.pierce--; continue; }
        s.dead = true; break;
      }
      if (s.dead) g.shots.splice(i, 1);
    }
    for (let i = g.spits.length - 1; i >= 0; i--) {
      const s = g.spits[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.left -= Math.hypot(s.vx, s.vy) * dt;
      if (Math.hypot(pl.x - s.x, pl.y - 3 - s.y) < 5) { g.spits.splice(i, 1); if (pl.inv <= 0) buff('wet'); hurt((1 + Math.floor(g.wave / 7)) * dif().dmg); bits(s.x, s.y, ['#4FA3F7', '#D4EDFC'], 3); continue; }
      if (s.left <= 0 || s.x < 0 || s.x > W || s.y < 0 || s.y > H) g.spits.splice(i, 1);
    }
  }
  // корм: в радиусе сбора летит к Васяну; съел — опыт и монетка (иногда две — «Монетки»), банка — «сытость», мята — «ярость»
  function updDrops(dt) {
    const pick = R.PICK * Math.max(0.3, 1 + stat('pick') / 100);
    for (let i = g.drops.length - 1; i >= 0; i--) {
      const o = g.drops[i], dx = pl.x - o.x, dy = pl.y - 3 - o.y, d = Math.hypot(dx, dy);
      if (!o.fly && d < pick) o.fly = true;
      if (o.fly) { const v = 160 * dt; if (d <= Math.max(5, v)) { g.drops.splice(i, 1); take(o.k); continue; } o.x += dx / d * v; o.y += dy / d * v; }
    }
  }
  let coinSnd = 0;
  function take(k) {
    if (k === 'can') { buff('fed'); snd('good'); return; }
    if (k === 'nip') { buff('frenzy'); snd('good', 1.2); return; }
    pl.xp++; pl.coins += 1 + (Math.random() * 100 < stat('coins') ? 1 : 0);
    if (performance.now() - coinSnd > 90) { coinSnd = performance.now(); snd('coin', 1 + Math.min(0.5, pl.xp / 400)); }
    while (pl.xp >= R.need(pl.lv)) { pl.xp -= R.need(pl.lv); pl.lv++; g.pend++; snd('good', 1.3); pop('+1', X.rgb(C.accent), pl.x, pl.y - 16); }
  }

  function step(dt) {
    g.wt += dt; g.idle += dt; g.banner -= dt;
    const end = R.waveTime(g.wave);
    while (g.gi < g.times.length && g.wt >= g.times[g.gi]) { spawnGroup(); g.gi++; }
    for (let i = g.marks.length - 1; i >= 0; i--) {
      const m = g.marks[i];
      m.t += dt;
      if (m.t >= m.life) { g.marks.splice(i, 1); const e = makeFoe(m.type, m.x, m.y); g.foes.push(e); if (e.boss) g.boss = e; }
    }
    updPlayer(dt);
    for (const w of pl.weps) fire(w, dt);
    if (g.state !== 'play') return;
    for (const e of g.foes) if (!e.dead) updFoe(e, dt);
    if (g.state !== 'play') return;
    separate();
    updShots(dt);
    if (g.state !== 'play') return;
    keep(g.foes, notDead);
    updDrops(dt);
    updFx(dt);
    const left = Math.ceil(end - g.wt);
    if (left <= 3 && left > 0 && left !== g.tickS) { g.tickS = left; snd('tick'); }
    if (g.wt >= end) {
      // пылесоса нужно победить: пока он цел (или ещё въезжает), волна не кончается — он злится, но подмогу больше не зовёт
      const boss = g.foes.find((e) => e.boss && !e.dead);
      if (boss || g.marks.some((m) => m.type === 'boss')) { if (boss && !boss.rage) { boss.rage = true; boss.spd *= R.BOSS.rage[0]; snd('bad', 0.5); } }
      else endWave();
    }
  }
  function endWave() {
    g.fightBase += g.wt; // с добавочным временем, пока добивали пылесоса
    g.done = g.wave;
    // что не успел собрать — собирается само
    for (const o of g.drops) if (o.k === 'kibble') take('kibble');
    g.drops = [];
    if (g.wave >= R.WAVES) return; // финальную волну кончает победа над пылесосом — finish('win') в die()
    bits(pl.x, pl.y, ['#F2C230', '#FFFFFF'], 8);
    g.foes = []; g.marks = []; g.shots = []; g.spits = []; g.boss = null;
    snd('good');
    frame.classList.remove('playing');
    ptr = null;
    halt();
    if (g.pend > 0) showLevel(); else showShop(true);
  }

  // ---------- эффекты ----------
  function bits(x, y, cols, n) {
    if (calm) return;
    for (let i = 0; i < n; i++) g.fx.push({ x, y, vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90, c: cols[Math.floor(Math.random() * cols.length)], t: 0 });
    if (g.fx.length > 120) g.fx.splice(0, g.fx.length - 120);
  }
  // оставить в массиве только подходящее — на месте, без нового массива в каждом кадре
  function keep(a, ok) { let n = 0; for (let i = 0; i < a.length; i++) if (ok(a[i])) a[n++] = a[i]; a.length = n; }
  const fxOk = (p) => p.t < 0.45, popOk = (p) => p.t < 0.6, ringOk = (o) => o.t < 0.18, beamOk = (o) => o.t < 0.1, swipeOk = (o) => o.t < 0.18, notDead = (e) => !e.dead;
  function pop(s, c, x, y) { g.pops.push({ s, c, x, y, t: 0 }); if (g.pops.length > 24) g.pops.shift(); }
  function updFx(dt) {
    for (const p of g.fx) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.9; }
    keep(g.fx, fxOk);
    for (const p of g.pops) p.t += dt;
    keep(g.pops, popOk);
    for (const o of g.rings) o.t += dt;
    for (const o of g.beams) o.t += dt;
    for (const o of g.swipes) o.t += dt;
    keep(g.rings, ringOk); keep(g.beams, beamOk); keep(g.swipes, swipeOk);
  }

  // ---------- рисунок ----------
  const putC = (s, x, y) => b.drawImage(s.cv, Math.round(x - s.cx), Math.round(y - s.cy));
  function drawFoe(e, white) {
    const img = art[e.type];
    if (!img) return false;
    const s = S.foe[e.type][0][0], h = s.cv.height * (e.type === 'robo' ? 1.15 : e.type === 'boss' ? 1.75 : 1.3);
    // движения, как в наборе Vasyan-Units: огурец и пшикалка топают, огурчик пружинит, перед броском дрожат,
    // в рывке клонятся вперёд, все дышат. Крутим и тянем вокруг ног; при «меньше движения» стоят ровно
    let lift = 0, tilt = 0, sy = 1;
    if (!calm && !white) {
      const step = Math.sin(e.t * 11), walk = e.type === 'cuke' || e.type === 'spray';
      if (walk) lift = Math.abs(step) * 1.4;
      else if (e.type === 'pickle' && e.st === 'hop') lift = 4;
      tilt = e.st === 'aim' ? Math.sin(e.t * 58) * 0.11 : e.st === 'dash' ? 0.29 * (e.face < 0 ? -1 : 1) : walk ? 0.115 * step : Math.sin(e.t * 6) * 0.04;
      sy = e.type === 'pickle' && e.st !== 'hop' ? 1 + 0.09 * Math.sin(e.t * 9) : e.type === 'pickle' ? 1.09 : 1 + 0.033 * Math.sin(e.t * 8);
    }
    b.save();
    b.translate(e.x, e.y + h * 0.42 - lift);
    b.rotate(tilt);
    b.scale(1 / sy, sy);
    putArt(white ? art[e.type + '_w'] || img : img, 0, -h / 2, h, e.face > 0);
    b.restore();
    return true;
  }
  const putF = (s, x, y) => b.drawImage(s.cv, Math.round(x - s.cx), Math.round(y - s.y1 - 1)); // лапами на точку
  function catFrame() {
    if (g.state === 'over') return g.overT < 0.45 ? 'scared' : calm || Math.floor(g.overT / 0.4) % 2 ? 'hang' : 'hangB';
    if (pl.hitT > 0) return 'scared';
    if (pl.moving) pl.stoodAt = g.idle;
    if (pl.moving) return Math.floor(pl.walkT / 0.11) % 2 ? 'walkB' : 'walkA';
    const t = g.idle - (pl.stoodAt || 0);
    if (!calm && t > 1.2 && (t - 1.2) % 8 < WASH.length * 0.32) return WASH[Math.floor(((t - 1.2) % 8) / 0.32)];
    return g.idle % 3.2 < 0.16 ? 'blink' : 'sit';
  }
  const SWING = 0.24; // сколько длится замах на экране (урон проходит сразу)
  const ORB = { club: '#A9713F', bomb: '#6CCF5A', sling: '#F2C230', paw: '#F59AC4', claws: '#E8EBF0', yarn: '#8B6CFF', bone: '#FFFFFF', fish: '#F28E4C', hiss: '#E8483B', laser: '#E8483B' };
  const order = [], ME = { me: true, y: 0 }, byY = (a, c) => a.y - c.y;
  function draw() {
    if (!C) colors();
    // камера: Васян в середине, у края арены — чуть видно, что за ней
    cam.x = Math.round(clamp(pl.x - VW / 2, -PAD, W - VW + PAD));
    cam.y = Math.round(clamp(pl.y - VH / 2, -PAD, H - VH + PAD));
    b.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.3)); b.fillRect(0, 0, VW, VH);
    b.setTransform(HD, 0, 0, HD, 0, 0);
    b.imageSmoothingEnabled = false;
    b.save();
    b.translate(-cam.x, -cam.y);
    b.imageSmoothingEnabled = true;
    b.drawImage(background(), 0, 0, W, H);
    b.imageSmoothingEnabled = false;
    if (S && g.state !== 'ready' && g.state !== 'load') {
      // метки будущих врагов: мигающий крестик
      for (const m of g.marks) {
        if (!calm && Math.floor(m.t * 10) % 2) continue;
        b.fillStyle = X.rgb(C.bad, 0.85);
        const x = Math.round(m.x), y = Math.round(m.y), s = m.type === 'boss' ? 5 : 2;
        for (let i = -s; i <= s; i++) { b.fillRect(x + i, y + i, 1, 1); b.fillRect(x + i, y - i, 1, 1); }
      }
      for (const o of g.drops) {
        const img = art['i_' + (o.k === 'nip' ? 'catnip' : o.k)];
        if (img) putArt(img, o.x, o.y, o.k === 'kibble' ? 6 : 9); else putC(S[o.k], o.x, o.y);
      }
      for (const r of g.rings) { b.strokeStyle = X.rgb(C.bad, 0.6 * (1 - r.t / 0.18)); b.lineWidth = 1; b.beginPath(); b.arc(Math.round(r.x), Math.round(r.y), Math.max(1, r.r * Math.min(1, r.t / 0.12)), 0, Math.PI * 2); b.stroke(); }
      // враги и Васян — по высоте лап, ближние поверх дальних
      order.length = 0;
      for (const e of g.foes) order.push(e);
      ME.y = pl.y; order.push(ME);
      order.sort(byY);
      for (const e of order) {
        if (e.me) { drawCat(); continue; }
        const fr = S.foe[e.type][e.type === 'pickle' ? (e.st === 'hop' ? 1 : 0) : calm ? 0 : Math.floor(e.t / 0.25) % 2];
        const s = fr[e.face < 0 ? 1 : 0];
        const white = !calm && (e.flash > 0 || (e.st === 'aim' && Math.floor(e.t * 16) % 2));
        if (!drawFoe(e, white)) putC(white ? S.flash[e.type] : s, e.x, e.y);
        if (white) continue;
        if (e.st === 'suck' && !calm) { b.fillStyle = X.rgb(C.ink, 0.35); for (let k = 0; k < 6; k++) { const a = e.t * 6 + k; const rr = 18 + ((e.t * 40 + k * 7) % 22); b.fillRect(Math.round(e.x + Math.cos(a) * rr), Math.round(e.y + Math.sin(a) * rr), 1, 1); } }
      }
      drawWeapons();
      for (const s of g.shots) {
        const spr = s.w.id === 'yarn' ? S.yarn : s.w.id === 'bone' ? S.bone[s.vx < 0 ? 1 : 0] : S.fish[s.vx < 0 ? 1 : 0];
        if (s.w.id === 'sling') { b.fillStyle = PAL.k; b.beginPath(); b.arc(s.x, s.y, 2.6, 0, Math.PI * 2); b.fill(); b.fillStyle = '#F2C230'; b.beginPath(); b.arc(s.x, s.y, 1.8, 0, Math.PI * 2); b.fill(); continue; }
        const img = art['w_' + s.w.id];
        if (img) putArt(img, s.x, s.y, 8, s.vx < 0, calm ? 0 : (s.x + s.y) / 7);
        else putC(spr, s.x, s.y);
      }
      for (const s of g.spits) putC(S.drop, s.x, s.y);
      for (const sw of g.swipes) {
        if (art.swipe) {
          // нарисованная дуга: центр круга на картинке — (290, 269), радиус 235; смотрит влево
          const k = sw.r / 235, p = Math.min(1, sw.t / 0.18);
          b.save();
          b.translate(sw.x, sw.y - 2);
          b.rotate(sw.a - Math.PI + (calm ? 0 : (p - 0.5) * 0.5));
          b.scale(1, clamp(Math.sin(sw.arc / 2 + 0.2), 0.55, 1));
          b.globalAlpha = 1 - p * p * 0.85;
          b.imageSmoothingEnabled = true;
          b.drawImage(art.swipe, -290 * k, -269 * k, 512 * k, 512 * k);
          b.restore();
          continue;
        }
        b.fillStyle = sw.c;
        const n = 9;
        for (let k = 0; k < n; k++) { const a = sw.a - sw.arc / 2 + (sw.arc * k) / (n - 1), rr = sw.r * (0.75 + 0.25 * Math.sin((k / (n - 1)) * Math.PI)); b.fillRect(Math.round(sw.x + Math.cos(a) * rr), Math.round(sw.y - 2 + Math.sin(a) * rr), 1, 1); }
      }
      for (const be of g.beams) { b.strokeStyle = 'rgba(232,72,59,.9)'; b.lineWidth = 1; b.beginPath(); b.moveTo(Math.round(be.x0) + 0.5, Math.round(be.y0) + 0.5); b.lineTo(Math.round(be.x1) + 0.5, Math.round(be.y1) + 0.5); b.stroke(); }
      for (const p of g.fx) { b.fillStyle = p.c; b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
      for (const p of g.pops) {
        const t = X.text(p.s, p.c, X.rgb(C.bg)), rise = calm ? 0 : Math.min(6, Math.floor(p.t / 0.07));
        b.drawImage(t.cv, Math.round(clamp(p.x - t.w / 2, cam.x, cam.x + VW - t.w)), Math.round(p.y - rise - t.h));
      }
      // дальше — поверх кадра, в его координатах
      b.restore(); b.save();
      // пылесос за краем кадра: стрелка у края в его сторону
      const far = g.boss || g.marks.find((m) => m.type === 'boss');
      if (far) {
        const dx = far.x - cam.x - VW / 2, dy = far.y - cam.y - VH / 2;
        if (Math.abs(dx) > VW / 2 + 6 || Math.abs(dy) > VH / 2 + 6) {
          const k = Math.min((VW / 2 - 7) / (Math.abs(dx) || 1), (VH / 2 - 7) / (Math.abs(dy) || 1)), a = Math.atan2(dy, dx);
          const x = VW / 2 + dx * k, y = VH / 2 + dy * k;
          b.fillStyle = '#E8483B'; b.beginPath();
          b.moveTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
          b.lineTo(x + Math.cos(a + 2.5) * 5, y + Math.sin(a + 2.5) * 5);
          b.lineTo(x + Math.cos(a - 2.5) * 5, y + Math.sin(a - 2.5) * 5);
          b.fill();
        }
      }
      // полоса здоровья босса и номер волны в начале
      if (g.boss) {
        const w = 120, x = (VW - w) / 2, f = clamp(g.boss.hp / g.boss.max, 0, 1);
        b.fillStyle = X.rgb(C.ink, 0.5); b.fillRect(x - 1, 2, w + 2, 5);
        b.fillStyle = '#B23A27'; b.fillRect(x, 3, w, 3);
        b.fillStyle = '#E8483B'; b.fillRect(x, 3, Math.round(w * f), 3);
      }
      if (g.state === 'play' && g.banner > 0 && g.wave) {
        const t = X.text(String(g.wave), X.rgb(C.ink), X.rgb(C.bg));
        b.drawImage(t.cv, Math.round(VW / 2 - t.w * 2), 40, t.w * 4, t.h * 4);
      }
      if (ptr && ptr.mode === 'stick' && g.state === 'play') {
        const r = ptr.r, k = VW / (r.width || 1); // прямоугольник поля — с начала касания: не мерить страницу в каждом кадре
        const x0 = (ptr.x0 - r.left) * k, y0 = (ptr.y0 - r.top) * k, dx = (ptr.cx - ptr.x0) * k, dy = (ptr.cy - ptr.y0) * k, l = Math.hypot(dx, dy), m = Math.min(l, 10);
        b.strokeStyle = X.rgb(C.ink, 0.35); b.beginPath(); b.arc(Math.round(x0), Math.round(y0), 10, 0, Math.PI * 2); b.stroke();
        b.fillStyle = X.rgb(C.ink, 0.45);
        b.fillRect(Math.round(x0 + (l ? dx / l * m : 0)) - 2, Math.round(y0 + (l ? dy / l * m : 0)) - 2, 4, 4);
      }
    }
    b.restore();
    ctx.imageSmoothingEnabled = cv.width < buf.width;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
  }
  function drawCat() {
    if (pl.inv > 0 && g.state === 'play' && pl.hitT <= 0 && !calm && Math.floor(pl.inv * 12) % 2) return;
    const frame = catFrame(), s = S.cat[frame][pl.face < 0 ? 1 : 0], img = art['cat_' + frame];
    if (pl.inv > 0 && calm && g.state === 'play') b.globalAlpha = 0.6;
    if (img) { const h = s.cv.height * 1.15; putArt(img, pl.x, pl.y + 4 - h / 2, h, pl.face < 0); }
    else putF(s, pl.x, pl.y + 4);
    b.globalAlpha = 1;
  }
  // оружие летает вокруг Васяна и само бьёт: ближнее вылетает к цели и проходит дугой, метательное целится и отдаёт назад
  const POINT = { paw: -Math.PI / 4, claws: -Math.PI / 4, club: -Math.PI / 4, bone: 0, laser: Math.PI * 0.75, sling: -Math.PI / 2 }; // куда смотрит картинка
  function drawWeapons() {
    pl.weps.forEach((w, i) => {
      const d = R.WEAPONS[w.id], img = art['w_' + w.id];
      const a = (i / Math.max(1, pl.weps.length)) * Math.PI * 2 + (calm ? 0 : pl.orbit * 1.4);
      const p = w.kick > 0 ? 1 - w.kick / SWING : 0, hit = w.kick > 0 ? Math.sin(p * Math.PI) : 0;
      let x = pl.x + Math.cos(a) * 18, y = pl.y - 5 + Math.sin(a) * 13 + (calm ? 0 : Math.sin(g.idle * 4 + i * 2) * 1.2);
      let h = 10 + w.tier, rot = 0, flip = Math.cos(a) < 0;
      if (w.kick > 0) {
        if (d.kind === 'melee') {
          const sweep = calm ? 0 : (p - 0.5) * d.arc, to = w.ang + sweep, go = Math.min(1, hit * 1.6), r = wRange(w) * 0.8;
          x += (pl.x + Math.cos(to) * r - x) * go;
          y += (pl.y - 3 + Math.sin(to) * r - y) * go;
          rot = to - POINT[w.id] + (calm ? 0 : sweep * 0.5); flip = false; h *= 1 + hit * 0.35;
        } else if (d.kind === 'aura') { h *= 1 + hit * 0.8; flip = Math.cos(w.ang) < 0; }
        else {
          const back = d.kind === 'beam' ? 1.5 : 4;
          x -= Math.cos(w.ang) * back * hit; y -= Math.sin(w.ang) * back * hit;
          if (w.id in POINT) { rot = w.ang - POINT[w.id]; flip = false; }
          else if (!calm) rot = p * Math.PI * 2;
        }
      }
      if (img) { putArt(img, x, y, h, flip, rot); return; }
      b.fillStyle = PAL.k; b.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
      b.fillStyle = ORB[w.id]; b.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2 + (w.tier >= 2 ? 1 : 0), 2 + (w.tier >= 2 ? 1 : 0));
    });
  }

  // ---------- цикл ----------
  const loop = X.looper(tick);
  const runLoop = (fps) => loop.run(fps), halt = () => loop.halt();
  function tick(dt) {
    if (g.state === 'play') {
      let rest = dt;
      while (rest > 1e-6 && g.state === 'play') { const s = Math.min(rest, 1 / 60); step(s); rest -= s; }
    } else { g.idle += dt; g.overT += dt; updFx(dt); }
    draw();
    hud();
  }
  const fit = X.fitter(box, frame, cv, VW, VH, 0.68, () => draw());

  // ---------- над полем ----------
  const hudEl = { hp: $('arHp'), fill: $('arHpFill'), wave: $('arWave'), time: $('arTime'), coins: $('arCoins'), lv: $('arLv'), xp: $('arXp'), buffs: $('arBuffs'), pause: $('arPause'), must: $('arMust') };
  const PAUSE_ICON = hudEl.pause.innerHTML;
  const PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  let hudLast = '';
  function hud() {
    const hp = Math.max(0, Math.ceil(pl.hp)), left = g.wave ? Math.max(0, Math.ceil(R.waveTime(g.wave) - g.wt)) : 0;
    const bs = Object.entries(pl.buffs).map(([k, v]) => k + Math.ceil(v)).join(',');
    // время вышло, а пылесос цел — «Добей пылесос»
    const must = !!(g.wave && g.state === 'play' && g.wt >= R.waveTime(g.wave));
    const key = [hp, pl.maxHp, g.wave, left, pl.coins, pl.lv, Math.floor(pl.xp / R.need(pl.lv) * 20), bs, must].join('|');
    if (key === hudLast) return;
    hudLast = key;
    hudEl.hp.textContent = hp + '/' + pl.maxHp;
    hudEl.hp.setAttribute('aria-label', 'Здоровье: ' + hp + ' из ' + pl.maxHp);
    hudEl.fill.style.width = Math.round(clamp(pl.hp / pl.maxHp, 0, 1) * 100) + '%';
    hudEl.wave.textContent = (g.wave || 1) + '/' + R.WAVES;
    hudEl.time.textContent = X.mmss(left || (g.wave ? 0 : R.waveTime(1)));
    hudEl.time.classList.toggle('over', must);
    if (hudEl.must) hudEl.must.hidden = !must;
    hudEl.coins.textContent = pl.coins;
    hudEl.lv.textContent = pl.lv;
    hudEl.xp.style.width = Math.round(clamp(pl.xp / R.need(pl.lv), 0, 1) * 100) + '%';
    hudEl.buffs.innerHTML = Object.entries(pl.buffs).map(([k, v]) => `<span class="ar-buff${R.BUFFS[k].bad ? ' bad' : ''}" title="${esc(R.BUFFS[k].name)}">${k === 'wet' ? statPic('wet', 2) : svgOf('b_' + k, 2)}<small>${Math.ceil(v)}</small></span>`).join('');
  }
  function pauseIcon(paused) {
    hudEl.pause.innerHTML = paused ? PLAY_ICON : PAUSE_ICON;
    hudEl.pause.setAttribute('aria-label', paused ? 'Продолжить' : 'Пауза');
    hudEl.pause.title = paused ? 'Продолжить' : 'Пауза';
  }

  // ---------- панель под полем: перед боем, уровень, магазин ----------
  const stName = (k) => `<span>${esc(R.STAT_NAMES[k])}</span>`;
  const stVal = (k, v) => `<b class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}${R.PCT.has(k) ? '%' : ''}</b>`;
  const stList = (st) => `<ul class="ar-st">${Object.entries(st).map(([k, v]) => `<li>${stVal(k, v)} ${stName(k)}</li>`).join('')}</ul>`;
  function wepList(id, tier) {
    const d = R.WEAPONS[id], dmg = Math.round(d.dmg * R.TIER_DMG[tier]), cd = (d.cd * R.TIER_CD[tier]).toFixed(2).replace(/0$/, '');
    const extra = id === 'yarn' ? `<li><span>Отскоков к следующему врагу:</span> <b class="n">${d.bounce + tier}</b></li>` : id === 'bone' ? `<li><span>Пробивает врагов:</span> <b class="n">${d.pierce + tier}</b></li>`
      : d.boomerang ? '<li><span>Возвращается, как бумеранг</span></li>' : d.kind === 'aura' ? '<li><span>Бьёт всех вокруг</span></li>' : d.kind === 'beam' ? '<li><span>Луч: всех на линии</span></li>' : d.kind === 'bomb' ? '<li><span>Взрывается и бьёт всех рядом</span></li>' : id === 'club' ? '<li><span>Сильно отбрасывает</span></li>' : d.kind === 'melee' ? '<li><span>Удар по дуге вблизи</span></li>' : '';
    return `<ul class="ar-st"><li><b class="n">${dmg}</b> <span>урон</span></li><li><b class="n">${cd} с</b> <span>перезарядка</span></li><li><b class="n">${d.range}</b> <span>дальность</span></li>${extra}</ul>`;
  }
  // панель перерисовывается целиком: фокус возвращается на ту же кнопку (или на панель, если её больше нет) — иначе с
  // клавиатуры после каждой покупки пришлось бы идти Tab с начала страницы
  const FOCUS = ['mode', 'diff', 'start', 'buy', 'lock', 'sell', 'act'];
  function show(html) {
    // строка над полем видна и в магазине, а цикл кадров стоит (halt в конце волны): монетки, здоровье и уровень после
    // покупки, продажи, переброса и улучшения обновляются здесь, иначе вверху оставалось старое число
    hud();
    const a = document.activeElement, k = a && panel.contains(a) ? FOCUS.find((x) => a.dataset[x] != null) : '';
    const sel = k ? `[data-${k}="${a.dataset[k]}"]` : '';
    panel.innerHTML = html; panel.hidden = false;
    if (!sel) return;
    // кнопки больше нет (купленное) — фокус на саму панель, а не на «В бой»: второй Enter не начнёт волну раньше времени
    const el = panel.querySelector(sel);
    (el && !el.disabled ? el : panel).focus({ preventScroll: true });
  }
  const hideField = (on) => { frame.parentElement.hidden = on; };

  function showReady() {
    g.state = 'ready';
    over.hidden = true;
    hideField(true);
    halt(); // поле спрятано — рисовать нечего
    hudEl.pause.disabled = true;
    const modes = [['day', 'Забег дня', 'У всех одни волны и витрины, лучший — в списке друзей'], ['free', 'Свободная игра', 'Случайные волны, свой рекорд']];
    $('view').classList.add('cg-ready'); // вместо счёта — заголовок «Перед боем»
    show(`<div class="ar-ready">
      <p class="ar-goal">Переживи 15 волн: оружие бьёт само, твоё дело — бегать и собирать корм</p>
      <div class="ar-load">
        <p class="ar-h3">Режим</p>
        <div class="ar-seg" role="group" aria-label="Режим">${modes.map(([k, t, s]) => `<button type="button" data-mode="${k}" aria-pressed="${g.mode === k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>
        <p class="ar-h3">Первое оружие</p>
        <div class="ar-picks ar-start" role="group" aria-label="Первое оружие">${R.START.map((id) => `<button type="button" class="ar-card" data-start="${id}" aria-pressed="${g.start === id}"><span class="ar-top"><span class="ar-pic">${wepPic(id, 5)}</span><span class="ar-nm"><b>${esc(R.WEAPONS[id].name)}</b></span></span>${wepList(id, 0)}</button>`).join('')}</div>
      </div>
      <div class="ar-setup">
        <p class="ar-h3">Сложность</p>
        <div class="ar-seg ar-diff" role="group" aria-label="Сложность">${R.DIFF.map((d, i) => `<button type="button" data-diff="${i}" aria-pressed="${g.diff === i}"><b>${esc(d.name)}</b><small>${esc(d.desc)}</small><small class="ar-mul">${mulText(d.score)}</small></button>`).join('')}</div>
        ${R.DIFF[g.diff].rated ? '' : '<p class="ar-empty">На «Казуальном» волны и победа не идут в «Неделю игр», а опыта за победу нет</p>'}
      </div>
      <button type="button" class="btn primary ar-go" data-act="go">В бой</button>
      <div class="ar-rules">${P_GUEST()}
        <p class="ar-sub">15 волн, оружие бьёт само. С врагов падает корм — это опыт и монетки. Между волнами — улучшение за уровень и магазин. На 5-й, 10-й и 15-й волне — Лысый Барон: пока он цел, волна не кончится</p></div>
    </div>`);
  }
  // множитель очков сложности: «очки ×1,5» (в английском — с точкой)
  const mulText = (x) => 'очки ×' + String(x).replace('.', (window.CasualLang && window.CasualLang.lang === 'en') ? '.' : ',');
  const P_GUEST = () => (X.token() ? '' : '<p class="ar-empty"><span>Без входа рекорд не сохранится</span> · <a href="/opinion/#login">Войти</a></p>');

  // улучшения за уровень: четыре из UPGRADES, редкость — от уровня и удачи («Забег дня» — одни и те же у всех)
  function upOffers() {
    const rnd = X.rng(g.seed + ':u' + pl.lv + ':' + g.pend);
    const pool = R.UPGRADES.slice(), out = [];
    while (out.length < 4 && pool.length) {
      const [k, base] = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      const r = rarity(rnd, Math.max(1, Math.floor(pl.lv / 2)));
      out.push({ k, r, v: R.upValue(base, r) });
    }
    return out;
  }
  function rarity(rnd, wave) {
    const ws = R.rarityWeights(wave, stat('luck')), sum = ws.reduce((a, c) => a + c, 0);
    let x = rnd() * sum;
    for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x < 0) return i; }
    return 0;
  }
  let levelOffers = null;
  function showLevel() {
    g.state = 'level';
    hideField(true);
    hudEl.pause.disabled = true;
    levelOffers = upOffers();
    show(`<div class="ar-ph"><h2>Новый уровень</h2><span class="ar-coins"><span>Ур.</span><b>${pl.lv - g.pend + 1}</b></span></div>
      <p class="ar-sub"><span>Выбери улучшение</span>${g.pend > 1 ? ` · <span>ещё ${g.pend - 1}</span>` : ''}</p>
      <div class="ar-picks">${levelOffers.map((o, i) => `<button type="button" class="ar-card r${o.r}" data-up="${i}"><span class="ar-top"><span class="ar-pic">${statPic(o.k)}</span><span class="ar-nm"><b>${esc(R.STAT_NAMES[o.k])}</b><small>${esc(R.RARITY[o.r])}</small></span></span>${stList({ [o.k]: o.v })}</button>`).join('')}</div>`);
    focusFirst('[data-up]');
  }
  function chooseUp(i) {
    const o = levelOffers && levelOffers[i];
    if (!o || g.state !== 'level') return;
    pl.ups[o.k] = (pl.ups[o.k] || 0) + o.v;
    const was = pl.maxHp;
    recalc();
    if (pl.maxHp > was) pl.hp += pl.maxHp - was;
    g.pend--;
    snd('tap');
    if (g.pend > 0) showLevel(); else showShop(true);
  }

  // магазин после волны g.done: цены и редкость — по следующей волне
  function offer(rnd, nextWave) {
    if (rnd() < 0.32) {
      const ids = Object.keys(R.WEAPONS), id = ids[Math.floor(rnd() * ids.length)];
      const tw = R.tierWeights(nextWave), sum = tw.reduce((a, c) => a + c, 0);
      let x = rnd() * sum, tier = 0;
      for (let i = 0; i < tw.length; i++) { x -= tw[i]; if (x < 0) { tier = i; break; } }
      return { kind: 'wep', id, tier, price: R.priceAt(R.WEAPONS[id].price * R.PRICE.tier[tier], nextWave) };
    }
    const r = rarity(rnd, nextWave), pool = Object.keys(R.ITEMS).filter((id) => R.ITEMS[id].r === r);
    const id = pool[Math.floor(rnd() * pool.length)];
    return { kind: 'item', id, r, price: R.priceAt(R.PRICE.item[r], nextWave) };
  }
  function makeOffers() {
    const next = g.done + 1, rnd = X.rng(g.seed + ':s' + next + ':' + g.shop.rerolls);
    g.shop.offers = [0, 1, 2, 3].map((i) => {
      const old = g.shop.offers[i];
      const fresh = offer(rnd, next); // случай тянется всегда — витрины «Забега дня» совпадают и с замками
      return old && old.locked && !old.sold ? old : fresh;
    });
  }
  function showShop(fresh) {
    g.state = 'shop';
    hideField(true);
    hudEl.pause.disabled = true;
    if (fresh) {
      g.shop = { offers: g.locked.map((o) => ({ ...o, sold: false })), rerolls: 0 };
      g.locked = [];
      makeOffers();
    }
    const next = g.done + 1, rr = R.PRICE.reroll[0] + next + g.shop.rerolls * R.PRICE.reroll[1];
    const card = (o, i) => {
      const can = canBuy(o);
      const name = o.kind === 'wep' ? R.WEAPONS[o.id].name : R.ITEMS[o.id].name;
      const sub = o.kind === 'wep' ? `<span>Оружие</span> · ${R.TIER_NAMES[o.tier]}` : esc(R.RARITY[o.r]);
      const why = o.sold ? 'Куплено' : can === 'full' ? 'Нет места' : can === 'money' ? `Купить · ${o.price}` : `Купить · ${o.price}`;
      return `<div class="ar-card${o.kind === 'item' ? ' r' + o.r : o.tier ? ' r' + Math.min(3, o.tier) : ''}${o.locked ? ' locked' : ''}${o.sold ? ' sold' : ''}">
        <span class="ar-top"><span class="ar-pic">${o.kind === 'wep' ? wepPic(o.id, 3) : itemPic(o.id, 3)}</span><span class="ar-nm"><b>${esc(name)}</b><small>${sub}</small></span></span>
        ${o.kind === 'wep' ? wepList(o.id, o.tier) + (merges(o) ? '<p class="ar-empty">Сольётся с твоим в ступень выше</p>' : '') : stList(R.ITEMS[o.id].st) + (R.ITEMS[o.id].life ? '<p class="ar-empty">Один раз за забег встанешь с половиной здоровья</p>' : '')}
        <div class="ar-buy"><button type="button" class="btn ${can === 'ok' ? 'primary' : 'ghost'} small" data-buy="${i}"${can === 'ok' ? '' : ' disabled'}>${why}</button>
        <button type="button" class="ar-lock" data-lock="${i}" aria-pressed="${!!o.locked}" title="${o.locked ? 'Не держать в витрине' : 'Оставить в витрине до следующего магазина'}" aria-label="Оставить в витрине"${o.sold ? ' disabled' : ''}>${LOCK}</button></div></div>`;
    };
    const slots = Array.from({ length: R.SLOTS }, (_, i) => {
      const w = pl.weps[i];
      if (!w) return '<span class="ar-slot"><span>пусто</span></span>';
      return `<span class="ar-slot on" title="${esc(R.WEAPONS[w.id].name)}">${wepPic(w.id, 2)}<span class="t">${R.TIER_NAMES[w.tier]}</span>${pl.weps.length > 1 ? `<button type="button" class="ar-sell" data-sell="${i}">Продать · ${sellPrice(w)}</button>` : ''}</span>`;
    }).join('');
    const items = Object.entries(pl.items).map(([id, n]) => `<span class="ar-item" title="${esc(R.ITEMS[id].name)}">${itemPic(id, 2)}${n > 1 ? `<small>${n}</small>` : ''}</span>`).join('');
    const stats = Object.keys(R.STAT_NAMES).map((k) => `<div><dt>${esc(R.STAT_NAMES[k])}</dt><dd>${k === 'hp' ? pl.maxHp : Math.round(stat(k) * 10) / 10}${R.PCT.has(k) ? '%' : ''}</dd></div>`).join('');
    show(`<div class="ar-ph"><h2>Магазин</h2><span class="ar-coins" title="Монетки"><i>${statPic('coins')}</i><b>${pl.coins}</b></span></div>
      <p class="ar-sub"><span>Волна ${g.done} пройдена</span>. <span>Следующая — ${next} из ${R.WAVES}</span>${R.BOSS_WAVES.includes(next) ? '. <span>В ней — Лысый Барон</span>' : ''}</p>
      <div class="ar-picks">${g.shop.offers.map(card).join('')}</div>
      <div class="ar-acts"><button type="button" class="btn ghost" data-act="reroll"${pl.coins >= rr ? '' : ' disabled'}>Перебросить · ${rr}</button><button type="button" class="btn primary" data-act="next">В бой: волна ${next}</button></div>
      <div class="ar-own"><p class="ar-h3">Твоё оружие</p><div class="ar-slots">${slots}</div><p class="ar-h3">Вещи</p><div class="ar-items">${items || '<span class="ar-empty">Пока ничего</span>'}</div></div>
      <details class="ar-stats"><summary>Характеристики Васяна</summary><dl>${stats}</dl></details>`);
    g.shop.rr = rr;
    if (fresh) focusFirst('[data-act="next"]');
  }
  const LOCK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const merges = (o) => o.kind === 'wep' && o.tier < 3 && pl.weps.some((w) => w.id === o.id && w.tier === o.tier);
  function canBuy(o) {
    if (o.sold) return 'sold';
    if (o.kind === 'wep' && !merges(o) && pl.weps.length >= R.SLOTS) return 'full';
    return pl.coins >= o.price ? 'ok' : 'money';
  }
  const sellPrice = (w) => Math.max(1, Math.round(R.priceAt(R.WEAPONS[w.id].price * R.PRICE.tier[w.tier], g.done + 1) * R.PRICE.sell));
  function buy(i) {
    const o = g.shop && g.shop.offers[i];
    if (!o || canBuy(o) !== 'ok') return;
    pl.coins -= o.price;
    o.sold = true; o.locked = false;
    if (o.kind === 'wep') {
      const same = pl.weps.find((w) => w.id === o.id && w.tier === o.tier && w.tier < 3);
      if (same) { same.tier++; mergeUp(); snd('win'); } else { pl.weps.push({ id: o.id, tier: o.tier, cd: 0, kick: 0, ang: 0 }); snd('coin', 1.2); }
    } else {
      pl.items[o.id] = (pl.items[o.id] || 0) + 1;
      const was = pl.maxHp;
      recalc();
      if (pl.maxHp > was) pl.hp += pl.maxHp - was;
      snd('coin', 1.2);
    }
    showShop(false);
  }
  // после слияния могло получиться ещё два одинаковых одной ступени (было II и I, купил I) — они тоже сливаются
  function mergeUp() {
    for (let i = 0; i < pl.weps.length; i++) {
      const a = pl.weps[i], j = a.tier < 3 ? pl.weps.findIndex((w, k) => k !== i && w.id === a.id && w.tier === a.tier) : -1;
      if (j < 0) continue;
      a.tier++; pl.weps.splice(j, 1); i = -1;
    }
  }
  function sell(i) {
    const w = pl.weps[i];
    if (!w || pl.weps.length <= 1 || g.state !== 'shop') return;
    pl.coins += sellPrice(w);
    pl.weps.splice(i, 1);
    snd('skip');
    showShop(false);
  }
  function reroll() {
    if (!g.shop || pl.coins < g.shop.rr) return;
    pl.coins -= g.shop.rr;
    g.shop.rerolls++;
    makeOffers();
    snd('skip');
    showShop(false);
  }
  function nextWave() {
    if (g.state !== 'shop') return;
    g.locked = g.shop.offers.filter((o) => o.locked && !o.sold);
    play(g.done + 1);
  }
  const focusFirst = (sel) => setTimeout(() => { const el = panel.querySelector(sel); if (el && !panel.hidden) el.focus({ preventScroll: true }); }, 60);
  panel.tabIndex = -1;
  // зажатый Enter не «нажимает» кнопку раз за разом: иначе он выбирал бы улучшение за улучшением, перебрасывал витрину,
  // пока есть монетки, и из выбора улучшения сразу уводил в бой мимо магазина
  panel.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter' && e.target.closest('button')) e.preventDefault(); });
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.mode) { g.mode = t.dataset.mode; savePref(); snd('tap'); showReady(); }
    else if (t.dataset.diff != null) { g.diff = +t.dataset.diff; savePref(); snd('tap'); showReady(); }
    else if (t.dataset.start) { g.start = t.dataset.start; savePref(); snd('tap'); showReady(); }
    else if (t.dataset.up) chooseUp(+t.dataset.up);
    else if (t.dataset.buy) buy(+t.dataset.buy);
    else if (t.dataset.lock) { const o = g.shop.offers[+t.dataset.lock]; if (o && !o.sold) { o.locked = !o.locked; snd('tap'); showShop(false); } }
    else if (t.dataset.sell) sell(+t.dataset.sell);
    else if (t.dataset.act === 'reroll') reroll();
    else if (t.dataset.act === 'next') nextWave();
    else if (t.dataset.act === 'go') begin();
  });

  // ---------- игра ----------
  function begin() {
    if (!S || g.state === 'load') return;
    sprites();
    newRun();
    g.runTok = who();
    g.runP = g.runTok ? X.api('POST', '/games/arena/start', { mode: g.mode, diff: g.diff }).catch((e) => ({ error: e.message })) : null;
    snd('tap');
    play(1);
  }
  function play(n) {
    panel.hidden = true;
    $('view').classList.remove('cg-ready');
    hideField(false);
    fit();
    startWave(n);
    g.state = 'play';
    over.hidden = true;
    frame.classList.add('playing');
    hudEl.pause.disabled = false;
    pauseIcon(false);
    bgm(true);
    const r = frame.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) frame.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    runLoop(60);
  }
  // фокус и клавиши игры — только пока они не в другом окне или меню: друзья, «Что нового» и ☰ открываются поверх и ставят
  // фокус себе. Иначе «Продолжить» забирала его через 60 мс, и пробел в окне друзей продолжал бой под ним
  const stage = frame.closest('.cg-stage') || frame;
  const here = (el) => !el || el === document.body || el === document.documentElement || stage.contains(el);
  function overlay(html, focus) {
    over.innerHTML = `<div class="cg-card">${html}</div>`;
    over.hidden = false;
    if (focus) setTimeout(() => { const btn = over.querySelector('.btn.primary'); if (btn && g.state !== 'play' && !over.hidden && here(document.activeElement)) btn.focus({ preventScroll: true }); }, focus);
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    keys.l = keys.r = keys.u = keys.d = false; ptr = null;
    frame.classList.remove('playing');
    halt(); draw();
    bgm(false);
    pauseIcon(true);
    overlay(`<p class="cg-o-title">Пауза</p><p class="cg-o-meta"><span><span>Волна</span> <b>${g.wave}/${R.WAVES}</b></span></p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button><button type="button" class="btn ghost" data-act="quit">Сдаться</button></div>`, 60);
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
  // why: dead — Васян устал, win — финальный босс побеждён, quit — сдался
  function finish(why) {
    if (g.state === 'over') return;
    const fight = g.fightBase + g.wt; // и добавочное время, пока добивали пылесоса
    const waves = why === 'win' ? R.WAVES : g.done;
    g.state = 'over'; g.overT = 0; g.why = why;
    g.guard = performance.now() + 700;
    keys.l = keys.r = keys.u = keys.d = false; ptr = null;
    frame.classList.remove('playing');
    hudEl.pause.disabled = true;
    pauseIcon(false);
    const res = { waves, kills: g.kills, bosses: g.bosses, win: why === 'win', ms: Math.round(fight * 1000) };
    const score = R.scoreIn(res, g.runDiff), was = best, rec = was > 0 && score > was;
    bgm(false);
    snd(why === 'win' || rec ? 'win' : 'lose');
    if (!X.token()) { guestBest = Math.max(guestBest, score); best = guestBest; }
    const title = why === 'win' ? 'Победа!' : why === 'quit' ? 'Забег окончен' : 'Васян устал';
    overlay(`<p class="cg-o-title${why === 'win' || rec ? ' rec' : ''}" id="arOverT">${title}</p>
      <p class="cg-o-score">${score}</p>
      <p class="cg-o-meta">${was > 0 ? `<span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${was}</b></span>` : ''}<span><span>Волн</span> <b>${waves}/${R.WAVES}</b></span><span><span>Врагов</span> <b>${g.kills}</b></span><span><span>Время</span> <b>${X.mmss(fight)}</b></span><span><span>Сложность</span> <b>${esc(dif().name)}</b></span></p>
      <p class="cg-o-status" id="arStatus" role="status">${X.token() ? '' : '<span>Войди, чтобы сохранять рекорды и получать опыт</span> · <a href="/opinion/#login">Войти</a>'}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="again">Ещё раз</button><button type="button" class="btn ghost" data-act="prep">Сменить оружие</button></div>`, 700);
    save(res, g.runP, g.runTok);
    runLoop(20);
  }
  // my — номер сохранения: поздний ответ про прошлый забег не пишет в окно итога следующего
  let saveN = 0;
  async function save(res, runP, tok) {
    const my = ++saveN;
    const say = (html, bad) => { const el = $('arStatus'); if (el && my === saveN) { el.innerHTML = html; el.classList.toggle('bad', !!bad); } };
    if (!runP) { if (X.token()) say('<span>Этот забег начался без входа — счёт не сохранился</span>', true); return; }
    // забег начинал другой вход (вышел или сменил аккаунт посреди боя): чужим токеном счёт не шлём
    const moved = () => { if (who() === tok) return false; say('<span>Вход сменился посреди забега — счёт не сохранился</span>', true); return true; };
    if (moved()) return;
    say('<span>Сохраняю…</span>');
    const run = await runP;
    if (moved()) return;
    if (!run || !run.run) { say(`<span>${esc((run && run.error) || 'Нет связи с сервером. Счёт не сохранился')}</span>`, true); return; }
    try {
      // связь моргнула — пробуем ещё: один забег дважды не засчитается
      let d;
      for (let i = 0; ; i++) {
        try { d = await X.api('POST', '/games/arena/score', { run: run.run, ...res }); break; }
        catch (e) {
          // 409 на повторе — первый запрос дошёл, потерялся только ответ
          if (e.status === 409 && i) { d = await X.api('GET', '/games/arena/top'); break; }
          if (e.status || i >= 2) throw e; await new Promise((done) => setTimeout(done, 1500 * (i + 1))); }
      }
      if (who() === tok) applyTop(d);
      say(`<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
    } catch (e) { say(`<span>${esc(e.message)}</span>`, true); }
  }
  over.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'resume') resume();
    else if (a.dataset.act === 'quit') { g.state = 'play'; finish('quit'); }
    // «Ещё раз» появляется сразу и под пальцем: первые 0,7 с клик по ней не начинает новый забег мимо итога (как пробел и Enter)
    else if (a.dataset.act === 'again') { if (performance.now() > g.guard) begin(); }
    else if (a.dataset.act === 'prep') showReady();
  });

  // ---------- справа: рекорды и лучшие «Забега дня» ----------
  function applyTop(d) {
    if (!d || !d.all || !d.today) return;
    best = d.all.best || 0;
    $('arToday').textContent = d.today.best;
    $('arAll').textContent = d.all.best;
    $('arTodayN').textContent = d.today.games ? 'Забегов сегодня: ' + d.today.games : '';
    $('arWins').textContent = d.all.wins ? 'Побед: ' + d.all.wins : '';
    const list = d.board || [];
    $('arBoard').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}<small><span>волн: ${x.waves}</span> · <span>${esc((R.DIFF[x.diff] || R.DIFF[1]).name)}</span>${x.handle ? ` · <span translate="no">@${esc(x.handle)}</span>` : ''}</small></span><b class="pts">${+x.score || 0}</b></li>`).join('');
    $('arBoard').hidden = !list.length;
    $('arNoFriends').hidden = !!d.friends;
    $('arNoGames').hidden = !d.friends || list.some((x) => !x.me);
    $('arFriends').hidden = false;
  }
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    seenToken = t;
    $('arGuest').hidden = !!t;
    $('arRecs').hidden = !t;
    if (!t) { best = guestBest; $('arFriends').hidden = true; }
    else { best = 0; X.api('GET', '/games/arena/top').then((d) => { if (X.token() === t) applyTop(d); }).catch(() => {}); }
    if (g.state === 'ready') showReady();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // ---------- управление ----------
  // ползунок громкости — не ввод текста: посреди игры стрелки и пробел на нём — игре (игра их и гасит)
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') {
      if (KEYS[c]) { keys[KEYS[c]] = true; e.preventDefault(); }
      else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      else if (c === 'Space') e.preventDefault();
      return;
    }
    if (!here(e.target)) return; // клавиши в окне друзей, «Что нового» или меню — им, а не игре под ними
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    // зажатая клавиша (автоповтор): P не мигает паузой и продолжением, а пробел или Enter, которые держали, когда Васян
    // устал, не начинают новый забег мимо итога
    if (e.repeat) { if (c === 'Space' && !onCtl) e.preventDefault(); return; }
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if (g.state === 'over' && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); begin(); }
  });
  addEventListener('keyup', (e) => { if (KEYS[e.code]) keys[KEYS[e.code]] = false; });
  const toView = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / (r.width || 1) * VW, (e.clientY - r.top) / (r.height || 1) * VH]; };
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    const [sx, sy] = toView(e);
    ptr = e.pointerType === 'mouse' ? { id: e.pointerId, mode: 'mouse', sx, sy } : { id: e.pointerId, mode: 'stick', x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, r: cv.getBoundingClientRect() };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    if (ptr.mode === 'mouse') { const [sx, sy] = toView(e); ptr.sx = sx; ptr.sy = sy; } else { ptr.cx = e.clientX; ptr.cy = e.clientY; }
  });
  const ptrEnd = (e) => { if (ptr && e.pointerId === ptr.id) ptr = null; };
  cv.addEventListener('pointerup', ptrEnd);
  cv.addEventListener('pointercancel', ptrEnd);
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });
  hudEl.pause.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  // «Во весь экран» (/games/full.js): кнопка — перед паузой; выход из полноэкранного режима — пауза, как уход со страницы
  if (window.CasualFull) window.CasualFull.mount({ stage, before: hudEl.pause, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  // «Во весь экран» и «Звук» с ползунками громкости (.snd из /games/sound.js): нажатие и фокус на них посреди игры паузы не ставят
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  document.addEventListener('pointerdown', (e) => { if (g.state === 'play' && e.pointerType === 'mouse' && !frame.contains(e.target) && !hudEl.pause.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { keys.l = keys.r = keys.u = keys.d = false; pause(); });
  // фокус ушёл из игры (Tab к шапке; окно друзей или «Что нового», открытое с клавиатуры, поставило фокус себе) — тоже пауза
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !here(e.target) && !keepPlay(e.target)) pause(); });

  const recolor = () => { colors(); draw(); };
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui', 'class'] });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  if (dark.addEventListener) dark.addEventListener('change', recolor);
  document.addEventListener('casualhub:ui', () => setTimeout(recolor, 80));

  // ---------- запуск ----------
  colors();
  fit();
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
    if (!ready()) { show('<p class="cg-o-text">Не загрузился котик. Обнови страницу</p>'); return; }
    sprites();
    document.querySelectorAll('[data-spr]').forEach((el) => { const n = el.dataset.spr; el.innerHTML = (OLD ? ['boss'] : ['cuke', 'pickle', 'spray', 'dryer', 'robo', 'boss']).includes(n) ? `<img class="ar-wimg" src="/art/v3/arena/${n}.webp" alt="">` : svgOf(n, 2); });
    $('arCoinIco').innerHTML = statPic('coins', 2);
    auth();
    showReady();
    hud();
  });
})();
