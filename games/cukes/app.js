/* Казуал Хаб: «Огуречная оборона» — тир на холсте (/games/cukes/; волны, очки и огурцы — rules.js, сервер —
   functions/_lib/game-cukes.js, пиксельный набор — /games/pix.js). Васян сидит у миски внизу, сверху волнами идут огурцы:
   обычные, корнишоны (быстрые), петляющие, кабачки (три попадания), двойные (делятся на двух малышей), огуродроны (летают
   поперёк) и каждые пять волн — огурец-гигант. Игрок целится и стреляет клубками; огурец дошёл до линии миски — утащил
   кусочек корма (гигант — два), корма нет — конец. С огурца иногда падает усиление: тройной клубок, лазер (луч насквозь),
   холод (огурцы медленнее), банка корма (+1 в миску) и «Бах!» (все огурцы на поле, кроме гиганта, — сразу). Усиление
   ловится выстрелом или само, когда долетит до миски.
   Волны идут по часам (rules.js: spawnTimes), а не по убитым — огурцы не ждут. Управление: мышь — целиться, нажать или
   держать — стрелять; палец — коснуться, куда стрелять, держать — очередь; ← → — прицел, пробел — огонь. P или Esc —
   пауза. Слов на холсте нет. Вошёл — start в начале (со сложностью), score в конце (очки без множителя и время без пауз).
   Сложность (games/diff.js, CasualDiff; что меняет — R.DIFF): выбирается под полем до игры, помнится для этой игры; во
   время игры видна выбранная, остальные недоступны. Счёт над полем и в итоге — с множителем сложности (так его сохранит
   сервер), «+2» над огурцом — очки самого огурца. */
(() => {
  const U = window.CasualUtil || {}, R = window.CasualCukesRules, X = window.CasualPix, DF = window.CasualDiff;
  const $ = (id) => document.getElementById(id);
  const cv = $('cuCanvas'), frame = $('cuFrame'), box = $('cuBox'), over = $('cuOver');
  if (!cv || !R || !X || !DF) return;
  const ctx = cv.getContext('2d');
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = motion.matches;
  if (motion.addEventListener) motion.addEventListener('change', (e) => { calm = e.matches; });
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  // музыка — пока идёт игра: пауза, итог и уход со страницы её глушат (sound.js)
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  const W = 180, H = 120, LINE = 100, CX = 84, CY = 104;
  const buf = document.createElement('canvas');
  buf.width = W; buf.height = H;
  const b = buf.getContext('2d');
  b.imageSmoothingEnabled = false;
  const clamp = (v, a, c) => Math.max(a, Math.min(c, v));

  // ---------- цвета и рисунки ----------
  let C = null, bgCv = null;
  function colors() {
    C = { bg: X.theme('--panel-2', 'rgb(244,245,248)'), ink: X.theme('--ink', 'rgb(20,22,28)'), cell: X.theme('--cell', 'rgb(225,228,235)'),
      accent: X.theme('--accent', 'rgb(53,80,232)'), good: X.theme('--good', 'rgb(46,173,96)'), bad: X.theme('--bad', 'rgb(228,85,63)') };
    bgCv = null;
    X.clearText();
  }
  function background() {
    if (bgCv) return bgCv;
    bgCv = document.createElement('canvas');
    bgCv.width = W; bgCv.height = H;
    const c = bgCv.getContext('2d');
    c.fillStyle = X.rgb(C.bg); c.fillRect(0, 0, W, H);
    c.fillStyle = X.rgb(X.mix(C.bg, C.ink, 0.08));
    for (let y = 5, row = 0; y < LINE; y += 10, row++) for (let x = 5 + (row % 2) * 5; x < W; x += 10) c.fillRect(x, y, 1, 1);
    c.fillStyle = X.rgb(X.mix(C.bg, C.bad, 0.35));
    for (let x = 0; x < W; x += 4) c.fillRect(x, LINE, 2, 1);
    c.fillStyle = X.rgb(C.cell); c.fillRect(0, LINE + 6, W, H - LINE - 6);
    c.fillStyle = X.rgb(X.mix(C.cell, C.ink, 0.14)); c.fillRect(0, LINE + 6, W, 1);
    return bgCv;
  }
  const PAL = { G: '#2E7D32', g: '#43A047', l: '#8BCF7A', k: '#1B1B1F', D: '#1E5A23', d: '#2F6B33', Y: '#C9971A', y: '#F2C230', e: '#9AA1AE', E: '#5E6573', r: '#E8483B', P: '#8B6CFF', q: '#C3B0FF', L: '#D3D8E0', b: '#4FA3F7', s: '#D4EDFC', n: '#A8693A', N: '#6E472C', w: '#FFFFFF' };
  const ART = {
    cuke: ['..GGG..', '.GgglG.', '.GkgkG.', '.GgggG.', '.GglgG.', '.GgggG.', '.GgglG.', '..GGG..'],
    pickle: ['.GGG.', 'GkgkG', 'GgggG', 'GglgG', '.GGG.'],
    zig: ['..GGG..', '.GlglG.', '.GkgkG.', '.GlglG.', '.GgggG.', '.GlglG.', '..GGG..'],
    zuc: ['..DDDDD..', '.DddlddD.', '.DdkdkdD.', '.DdddddD.', '.DddlddD.', '.DdddddD.', '.DddlddD.', '.DdddddD.', '..DDDDD..'],
    split: ['..GGG..', '.GgglG.', '.GkgkG.', '.wwwww.', '.GglgG.', '.GgggG.', '..GGG..'],
    drone: ['E.....E', '.eeeee.', '..GGG..', '.GkgkG.', '.GgggG.', '..GGG..'],
    mini: ['.GG.', 'GkkG', 'GggG', '.GG.'],
    boss: ['....GGGGGG....', '..GGggggggGG..', '.GgglggggglgG.', 'GggkkggggkkggG', 'GgkkkggggkkkgG', 'GggggggggggggG', 'GgglgggggglggG', 'GgggrrrrrrgggG', 'GggrwrwrwrrggG', 'GgggrrrrrrgggG', 'GgglgggggglggG', 'GggggggggggggG', 'GgglgggggglggG', 'GggggggggggggG', '.GgglggggglgG.', '..GGggggggGG..', '....GGGGGG....'],
    yarn: ['.PP.', 'PqPP', 'PPqP', '.PP.'],
    triple: ['P.P.P', 'PqPqP', '.P.P.'],
    laser: ['..rrr', '.r...', 'EEr..', 'EyE..', 'EEE..'],
    cold: ['..b..', 'b.b.b', '.bsb.', 'b.b.b', '..b..'],
    can: ['LLLL', 'LbbL', 'LwwL', 'LLLL'],
    bomb: ['..y..', '.kkk.', 'kkkkk', 'kkkkk', '.kkk.'],
    bowl: ['..nnnnnnnn..', '.nNnNnNnNnn.', 'LLLLLLLLLLLL', '.LeeeeeeeeL.', '..LLLLLLLL..'],
  };
  const POWERS = ['triple', 'laser', 'cold', 'can', 'bomb'];
  let S = null, look = '';
  function sprites() {
    const V = window.CasualVasyan, mine = !!(V.own && V.own());
    const o = { coat: mine && V.skin ? V.skin() : 'classic', outfit: mine && V.outfit ? V.outfit() : 'none' };
    const key = o.coat + '|' + o.outfit;
    if (S && key === look) return;
    look = key;
    const cat = {};
    for (const n of ['sit', 'blink', 'scared']) { const p = X.outlined(V.pixels(n, o)); cat[n] = [X.toCanvas(p), X.toCanvas(X.mirror(p))]; }
    if (S) { S.cat = cat; return; }
    const one = (n) => X.toCanvas(X.outlined(X.fromRows(ART[n], PAL)));
    S = { cat };
    for (const n of Object.keys(ART)) S[n] = one(n);
    for (const n of ['cuke', 'pickle', 'zig', 'zuc', 'split', 'drone', 'mini', 'boss']) S[n + 'F'] = X.toCanvas(X.tint(X.outlined(X.fromRows(ART[n], PAL)), '#FFFFFF'));
  }
  const svgOf = (n, k = 2) => X.toSvg(X.outlined(X.fromRows(ART[n], PAL)), k);

  // ---------- состояние ----------
  // state: load → ready → play ⇄ pause → over
  // score — очки без множителя (их проверяет и умножает сервер), на экране — shown(); diff — сложность, выбранная для
  // следующей игры (CasualDiff, помнится для 'cukes'), runDiff — сложность идущей (или последней) игры, runTok — кто её начал
  const GAME = 'cukes';
  const g = { state: 'load', t: 0, next: 0, wave: 1, foes: [], shots: [], beams: [], drops: [], fx: [], pops: [], score: 0, lives: 0, fireT: 0, aim: -Math.PI / 2,
    pow: null, powT: 0, cold: 0, runP: null, runTok: '', overT: 0, guard: 0, beat: false, bossN: 0, banner: 0, times: [], ti: 0, idle: 0, hitT: 0, flash: 0,
    diff: DF.get(GAME), runDiff: DF.get(GAME) };
  const dif = () => R.DIFF[g.runDiff] || R.DIFF[DF.DEF];
  g.lives = dif().lives;
  // счёт с множителем сложности — как его посчитает сервер (scoreIn в functions/_lib/game-diff.js)
  const scoreIn = (raw, d) => Math.round(raw * (DF.LIST[d] || DF.LIST[DF.DEF]).score);
  const shown = () => scoreIn(g.score, g.runDiff);
  // кто вошёл (id аккаунта; без входа — ''): счёт уходит только от того же входа, что начинал игру
  const who = () => { if (!X.token()) return ''; try { return String((JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null') || {}).id || ''); } catch (e) { return ''; } };
  const keys = { l: false, r: false, fire: false };
  let ptr = null, mouse = null, best = 0, guestBest = 0, seenToken = null, spaceHeld = false, spaceOver = false, saveN = 0;

  function reset() {
    Object.assign(g, { t: 0, wave: 1, foes: [], shots: [], beams: [], drops: [], fx: [], pops: [], score: 0, lives: dif().lives, fireT: 0, aim: -Math.PI / 2, pow: null, powT: 0, cold: 0, overT: 0, beat: false, bossN: 0, banner: 1.2, times: R.spawnTimes(1, g.runDiff), ti: 0, hitT: 0, flash: 0, runP: null, runTok: '' });
    keys.l = keys.r = keys.fire = false; ptr = null;
    hud(true);
  }
  // огурцы по расписанию волн; в начале каждой пятой — гигант
  const typesFor = (w) => Object.entries(R.FOES).filter(([, d]) => d.from && d.from <= w);
  function pickType() { const l = typesFor(g.wave), s = l.reduce((a, [, d]) => a + d.w, 0); let x = Math.random() * s; for (const [k, d] of l) { x -= d.w; if (x < 0) return k; } return 'cuke'; }
  // скорость — от волны и сложности (гигант — только от волны), здоровье гиганта — от его номера и сложности
  function spawn(k, x, y) {
    const d = R.FOES[k], boss = k === 'boss', sp = (1 + R.SPEED_UP * (g.wave - 1)) * (boss ? 1 : dif().spd);
    const hp = boss ? R.bossHp(g.bossN, g.runDiff) : d.hp;
    g.foes.push({ k, x, y, x0: x, hp, max: hp, vy: d.vy * sp, r: d.r, t: Math.random() * 6, vx: d.fly ? (Math.random() < 0.5 ? -1 : 1) * d.fly * sp : 0, flash: 0 });
  }
  function waveTick() {
    const w = Math.floor(g.t / R.WAVE.sec + 1e-9) + 1;
    if (w !== g.wave) { g.wave = w; g.times = R.spawnTimes(w, g.runDiff); g.ti = 0; g.banner = 1.2; snd('good', 0.9); hud(); }
    if (g.wave % R.WAVE.bossEvery === 0 && g.bossN < g.wave / R.WAVE.bossEvery) { g.bossN++; spawn('boss', 90, -12); snd('bad', 0.6); }
    while (g.ti < g.times.length && g.t >= g.times[g.ti]) { spawn(pickType(), 12 + Math.random() * (W - 24), -6); g.ti++; }
  }

  // ---------- бой ----------
  const gun = () => [CX + Math.cos(g.aim) * 10, CY - 6 + Math.sin(g.aim) * 10];
  // угол на точку поля. Точка ниже рогатки считается на её уровне: иначе угол выходил за пределы и прицел
  // из левого нижнего угла перескакивал вправо
  const aimAt = (p) => clamp(Math.atan2(Math.min(p.y - (CY - 6), -0.01), p.x - CX), -Math.PI + 0.12, -0.12);
  // выстрел, если клубок готов: и очередь, и одиночное нажатие — с одной паузой (у лазера она длиннее)
  function tryFire() { if (g.fireT > 0) return; g.fireT = R.FIRE * (g.pow === 'laser' ? 1.4 : 1); fire(); }
  function fire() {
    const [x, y] = gun();
    if (g.pow === 'laser') {
      const ex = x + Math.cos(g.aim) * 260, ey = y + Math.sin(g.aim) * 260;
      g.beams.push({ x0: x, y0: y, x1: ex, y1: ey, t: 0 });
      for (const f of g.foes) if (!f.dead && segDist(f.x, f.y, x, y, ex, ey) <= f.r + 1.5) hit(f, 1);
      for (const p of g.drops) if (!p.got && segDist(p.x, p.y, x, y, ex, ey) <= 4) take(p);
      snd('tap', 1.6);
      return;
    }
    const spread = g.pow === 'triple' ? [-0.2, 0, 0.2] : [0];
    for (const da of spread) g.shots.push({ x, y, vx: Math.cos(g.aim + da) * R.SHOT, vy: Math.sin(g.aim + da) * R.SHOT });
    snd('tap', 1.1);
  }
  function segDist(px, py, x0, y0, x1, y1) { const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy || 1, t = clamp(((px - x0) * dx + (py - y0) * dy) / l, 0, 1); return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy)); }
  function hit(f, dmg) {
    f.hp -= dmg; f.flash = 0.08;
    if (f.hp > 0) { snd('skip', 1.4); return; }
    f.dead = true;
    g.score += R.POINTS[f.k];
    pop('+' + R.POINTS[f.k], f.k === 'boss' ? X.rgb(C.accent) : X.rgb(C.good), f.x, f.y - f.r - 2);
    bits(f.x, f.y, ['#43A047', '#8BCF7A', '#2E7D32'], f.k === 'boss' ? 16 : 5);
    snd('coin', f.k === 'boss' ? 1.6 : 1 + R.POINTS[f.k] * 0.08);
    if (f.k === 'split') { spawn('mini', f.x - 5, f.y); spawn('mini', f.x + 5, f.y); }
    if (f.k !== 'mini' && Math.random() < R.POWER.chance * dif().power) g.drops.push({ k: POWERS[Math.floor(Math.random() * POWERS.length)], x: f.x, y: f.y, got: false });
    if (!g.beat && best > 0 && shown() > best) { g.beat = true; snd('win'); newEl.hidden = false; clearTimeout(newT); newT = setTimeout(() => { newEl.hidden = true; }, 2500); }
    hud();
  }
  // усиления: тройной клубок, лазер и холод — на время; банка корма (до полной миски своей сложности) и «Бах!» — сразу
  function take(p) {
    if (p.got) return;
    p.got = true;
    snd('good', 1.3);
    if (p.k === 'can') { g.lives = Math.min(dif().lives, g.lives + 1); pop('+1', X.rgb(C.good), CX + 22, CY - 8); }
    else if (p.k === 'bomb') { for (const f of g.foes) if (!f.dead) { if (f.k === 'boss') hit(f, 10); else { f.hp = 0.0001; hit(f, 1); } } if (!calm) g.flash = 0.2; }
    else if (p.k === 'cold') g.cold = R.POWER.cold;
    else { g.pow = p.k; g.powT = R.POWER[p.k]; }
    hud();
  }
  function steal(f) {
    f.dead = true;
    const n = f.k === 'boss' ? 2 : 1;
    g.lives -= n;
    snd('bad');
    bits(CX + 22, CY - 2, ['#A8693A', '#6E472C'], 6);
    pop('-' + n, X.rgb(C.bad), CX + 22, CY - 8);
    g.hitT = 0.5;
    hud();
    if (g.lives <= 0) end();
  }

  function step(dt) {
    g.t += dt; g.idle += dt; g.banner -= dt; g.hitT = (g.hitT || 0) - dt; g.flash = Math.max(0, (g.flash || 0) - dt);
    waveTick();
    // прицел
    if (keys.l) g.aim -= 1.8 * dt;
    if (keys.r) g.aim += 1.8 * dt;
    g.aim = mouse ? aimAt(mouse) : clamp(g.aim, -Math.PI + 0.12, -0.12);
    g.fireT -= dt;
    if (keys.fire || ptr) tryFire();
    if (g.pow) { g.powT -= dt; if (g.powT <= 0) { g.pow = null; hud(); } }
    if (g.cold > 0) { g.cold -= dt; if (g.cold <= 0) hud(); }
    const slow = g.cold > 0 ? 0.4 : 1;
    for (const f of g.foes) {
      if (f.dead) continue;
      f.t += dt; f.flash -= dt;
      const d = R.FOES[f.k];
      f.y += f.vy * slow * dt;
      if (d.zig) f.x = clamp(f.x0 + Math.sin(f.t * d.zig[1]) * d.zig[0], 8, W - 8);
      if (d.fly) { f.x += f.vx * slow * dt; if (f.x < 8 || f.x > W - 8) { f.vx = -f.vx; f.x = clamp(f.x, 8, W - 8); } }
      if (f.y + f.r >= LINE) steal(f);
      if (g.state !== 'play') return;
    }
    for (let i = g.shots.length - 1; i >= 0; i--) {
      const s = g.shots[i];
      s.x += s.vx * dt; s.y += s.vy * dt;
      let gone = s.x < -4 || s.x > W + 4 || s.y < -6;
      for (const f of g.foes) { if (gone) break; if (!f.dead && Math.hypot(f.x - s.x, f.y - s.y) <= f.r + 2) { hit(f, 1); gone = true; } }
      for (const p of g.drops) { if (gone) break; if (!p.got && Math.hypot(p.x - s.x, p.y - s.y) <= 5) { take(p); gone = true; } }
      if (gone) g.shots.splice(i, 1);
    }
    for (const p of g.drops) { if (p.got) continue; p.y += 20 * dt; if (p.y >= LINE - 2) take(p); }
    g.drops = g.drops.filter((p) => !p.got);
    g.foes = g.foes.filter((f) => !f.dead);
    updFx(dt);
    hudPow();
  }

  // ---------- эффекты ----------
  function bits(x, y, cols, n) {
    if (calm) return;
    for (let i = 0; i < n; i++) g.fx.push({ x, y, vx: (Math.random() - 0.5) * 80, vy: -30 - Math.random() * 50, c: cols[Math.floor(Math.random() * cols.length)], t: 0 });
    if (g.fx.length > 90) g.fx.splice(0, g.fx.length - 90);
  }
  function pop(s, c, x, y) { g.pops.push({ s, c, x, y, t: 0 }); if (g.pops.length > 14) g.pops.shift(); }
  function updFx(dt) {
    for (const p of g.fx) { p.t += dt; p.vy += 200 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    g.fx = g.fx.filter((p) => p.t < 0.5);
    for (const p of g.pops) p.t += dt;
    g.pops = g.pops.filter((p) => p.t < 0.7);
    for (const be of g.beams) be.t += dt;
    g.beams = g.beams.filter((be) => be.t < 0.09);
  }

  // ---------- рисунок ----------
  const put = (s, x, y) => b.drawImage(s.cv, Math.round(x - s.cx), Math.round(y - s.cy));
  function draw() {
    if (!C) colors();
    b.drawImage(background(), 0, 0);
    if (S) {
      if (g.cold > 0) { b.fillStyle = 'rgba(79,163,247,.12)'; b.fillRect(0, 0, W, LINE); }
      for (const p of g.drops) put(S[p.k], p.x, p.y + (calm ? 0 : Math.round(Math.sin(g.t * 6))));
      for (const f of g.foes) {
        put(f.flash > 0 ? S[f.k + 'F'] : S[f.k], f.x, f.y);
        if (f.k === 'drone' && !calm) { b.fillStyle = '#9AA1AE'; const w = Math.floor(g.t * 20) % 2 ? 4 : 2; b.fillRect(Math.round(f.x - w), Math.round(f.y - 6), w * 2, 1); }
        // полоска здоровья: у гиганта — широкая вверху поля (он входит сверху, над ним места нет)
        if (f.max > 1) { const boss = f.k === 'boss', w = boss ? 60 : 8, x = boss ? W / 2 - 30 : Math.round(f.x - w / 2), y = boss ? 2 : Math.max(1, Math.round(f.y - f.r - 4)); b.fillStyle = X.rgb(C.ink, 0.35); b.fillRect(x, y, w, 2); b.fillStyle = X.rgb(C.bad); b.fillRect(x, y, Math.round(w * clamp(f.hp / f.max, 0, 1)), 2); }
      }
      for (const s of g.shots) put(S.yarn, s.x, s.y);
      for (const be of g.beams) { b.strokeStyle = 'rgba(232,72,59,.9)'; b.lineWidth = 1; b.beginPath(); b.moveTo(Math.round(be.x0) + 0.5, Math.round(be.y0) + 0.5); b.lineTo(Math.round(be.x1) + 0.5, Math.round(be.y1) + 0.5); b.stroke(); }
      // Васян, рогатка и миска
      const [gx, gy] = gun();
      b.fillStyle = X.rgb(C.ink, 0.5);
      if (g.state === 'play' || g.state === 'ready') for (let k = 1; k <= 4; k++) b.fillRect(Math.round(gx + Math.cos(g.aim) * k * 5), Math.round(gy + Math.sin(g.aim) * k * 5), 1, 1);
      b.fillStyle = '#8B6CFF'; b.fillRect(Math.round(gx) - 1, Math.round(gy) - 1, 3, 3);
      const fr = g.state === 'over' ? 'scared' : (g.hitT || 0) > 0 ? 'scared' : g.idle % 3.2 < 0.15 ? 'blink' : 'sit';
      const cs = S.cat[fr][Math.cos(g.aim) < 0 ? 1 : 0];
      b.drawImage(cs.cv, Math.round(CX - cs.cx), LINE + 6 - cs.y1 - 1);
      put(S.bowl, CX + 22, LINE + 3);
      // корм в миске — кучка по числу жизней
      b.fillStyle = '#A8693A';
      for (let i = 0; i < Math.max(0, g.lives); i++) b.fillRect(CX + 17 + (i % 5) * 2, LINE - (i % 2), 2, 1);
      for (const p of g.fx) { b.fillStyle = p.c; b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
      for (const p of g.pops) { const t = X.text(p.s, p.c, X.rgb(C.bg)), rise = calm ? 0 : Math.min(7, Math.floor(p.t / 0.07)); b.drawImage(t.cv, Math.round(clamp(p.x - t.w / 2, 0, W - t.w)), Math.round(p.y - rise - t.h)); }
      if (g.state === 'play' && g.banner > 0) { const t = X.text(String(g.wave), X.rgb(C.ink), X.rgb(C.bg)); b.drawImage(t.cv, Math.round(W / 2 - t.w * 2), 30, t.w * 4, t.h * 4); }
      if (mouse && g.state === 'play') { b.fillStyle = X.rgb(C.accent); const x = Math.round(mouse.x), y = Math.round(mouse.y); b.fillRect(x - 3, y, 2, 1); b.fillRect(x + 2, y, 2, 1); b.fillRect(x, y - 3, 1, 2); b.fillRect(x, y + 2, 1, 2); }
      if (g.flash > 0) { b.fillStyle = `rgba(255,255,255,${(g.flash * 3).toFixed(2)})`; b.fillRect(0, 0, W, H); }
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
  }

  // ---------- цикл ----------
  const loop = X.looper((dt) => {
    if (g.state === 'play') { let rest = dt; while (rest > 1e-6 && g.state === 'play') { const s = Math.min(rest, 1 / 60); step(s); rest -= s; } }
    else { g.idle += dt; g.overT += dt; updFx(dt); }
    draw();
  });
  const fit = X.fitter(box, frame, cv, W, H, 0.7, () => draw());

  // ---------- над полем ----------
  const scoreEl = $('cuScore'), bestEl = $('cuBest'), bestBox = $('cuBestBox'), waveEl = $('cuWave'), foodEl = $('cuFood'), powEl = $('cuPow'), newEl = $('cuNew'), pauseBtn = $('cuPause');
  const PAUSE_ICON = pauseBtn.innerHTML, PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  let newT = 0, powLast = '';
  function hud() {
    const s = shown();
    scoreEl.textContent = s;
    bestEl.textContent = Math.max(best, s);
    bestBox.classList.toggle('up', best > 0 && s > best);
    waveEl.textContent = g.wave;
    foodEl.innerHTML = Array.from({ length: dif().lives }, (_, i) => `<i class="${i < g.lives ? '' : 'off'}"></i>`).join('');
    foodEl.setAttribute('aria-label', 'Корм в миске: ' + Math.max(0, g.lives));
    hudPow();
  }
  const POW_NAME = { triple: 'Тройной клубок', laser: 'Лазер', cold: 'Холод' };
  function hudPow() {
    if (!g.pow && !(g.cold > 0) && !powLast) return; // усилений нет и не было — каждый шаг ничего не собираем
    const parts = [];
    if (g.pow) parts.push([g.pow, Math.ceil(g.powT)]);
    if (g.cold > 0) parts.push(['cold', Math.ceil(g.cold)]);
    const key = parts.map((p) => p.join(':')).join(',');
    if (key === powLast) return;
    powLast = key;
    powEl.innerHTML = parts.map(([k, s]) => `<span class="ar-ico">${svgOf(k, 2)}</span><span>${POW_NAME[k]}</span> <b>${s}</b>`).join(' ');
  }
  const pauseIcon = (p) => { pauseBtn.innerHTML = p ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', p ? 'Продолжить' : 'Пауза'); pauseBtn.title = p ? 'Продолжить' : 'Пауза'; };

  // ---------- под полем: сложность ----------
  // до игры и после — выбор (помнится для этой игры), во время игры и на паузе видна выбранная, остальные недоступны.
  // Перерисовка не теряет фокус: с клавиатуры можно идти по кнопкам дальше
  const diffBox = $('cuDiff');
  const DESC = R.DIFF.map((x) => x.desc);
  const GOAL = 'Огурцы идут к миске Васяна. Целься и стреляй клубками. Каждые пять волн — огурец-гигант';
  function diffUI() {
    if (!diffBox) return;
    const a = document.activeElement, f = a && diffBox.contains(a) ? a.dataset.diff : undefined;
    const lock = g.state === 'play' || g.state === 'pause';
    // на широком экране это меню рядом с полем: что делать и «Обороняться» — здесь, на узком и во весь экран — поверх поля (CSS)
    const first = g.state === 'ready' || g.state === 'load';
    diffBox.innerHTML = `<p class="cg-goal">${GOAL}</p><span class="label" aria-hidden="true">Сложность</span>${DF.html(g.diff, DESC, { lock })}${DF.note(g.diff)}${first ? `<button type="button" class="btn primary cg-go" data-act="start"${g.state === 'load' ? ' disabled' : ''}>Обороняться</button>` : ''}`;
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
    // до первой игры над полем — корм новой сложности; после игры там остаётся её итог, до «Ещё раз»
    if (g.state === 'ready' || g.state === 'load') { g.runDiff = i; g.lives = dif().lives; hud(); draw(); }
    diffUI();
  });

  // ---------- поверх поля ----------
  const GUEST = '<span>Войди, чтобы сохранять рекорды и получать опыт</span> · <a href="/opinion/#login">Войти</a>';
  // фокус и клавиши игры — только пока они не в другом окне или меню: друзья, «Что нового» и ☰ открываются поверх и ставят
  // фокус себе. Иначе кнопка паузы забирала его через 60 мс, а Esc, которым закрывали окно, продолжал игру под ним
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
    overlay(`<p class="cg-o-text">${GOAL}</p>
      <button type="button" class="btn primary" data-act="start">Обороняться</button>${X.token() ? '' : `<p class="cg-o-note">${GUEST}</p>`}`);
  }
  function showOver(score, ms, rec, was) {
    overlay(`<p class="cg-o-title${rec ? ' rec' : ''}">${rec ? 'Новый рекорд!' : 'Огурцы всё съели'}</p>
      <p class="cg-o-score">${score}</p>
      <p class="cg-o-meta">${was > 0 ? `<span><span>${rec ? 'Прошлый рекорд' : 'Рекорд'}</span> <b>${was}</b></span>` : ''}<span><span>Волна</span> <b>${g.wave}</b></span><span><span>Время</span> <b>${X.mmss(ms / 1000)}</b></span><span class="cg-o-dif"><span>Сложность</span> <b>${esc(DF.name(g.runDiff))}</b></span></p>
      <p class="cg-o-status" id="cuStatus" role="status">${X.token() ? '' : GUEST}</p>
      <div class="cg-o-acts"><button type="button" class="btn primary" data-act="start">Ещё раз</button><a class="btn ghost" href="/games/">Все игры</a></div>`, 700);
  }
  // «Ещё раз» появляется сразу и под пальцем, которым ещё стреляли: первые 0,7 с клик по ней не начинает новую игру мимо итога (как пробел и Enter)
  over.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (!a) return; if (a.dataset.act === 'start') { if (performance.now() > g.guard) start(); } else if (a.dataset.act === 'resume') resume(); });

  // ---------- игра ----------
  function start() {
    if (!S || g.state === 'load') return;
    sprites();
    fit();
    g.runDiff = g.diff; // сложность — та, что выбрана под полем; до конца игры она не меняется
    reset();
    g.state = 'play';
    diffUI();
    snd('tap');
    over.hidden = true;
    frame.classList.add('playing');
    pauseBtn.disabled = false;
    pauseIcon(false);
    g.runTok = who();
    g.runP = g.runTok ? X.api('POST', '/games/cukes/start', { diff: g.runDiff }).catch((e) => ({ error: e.message })) : null;
    bgm(true);
    const r = frame.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) frame.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    loop.run(60);
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    spaceOver = spaceHeld;
    keys.l = keys.r = keys.fire = false; ptr = null;
    frame.classList.remove('playing');
    loop.halt(); draw();
    bgm(false);
    pauseIcon(true);
    overlay(`<p class="cg-o-title">Пауза</p><div class="cg-o-acts"><button type="button" class="btn primary" data-act="resume">Продолжить</button></div>`, 60);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    over.hidden = true;
    frame.classList.add('playing');
    pauseIcon(false);
    bgm(true);
    loop.run(60);
  }
  function end() {
    g.state = 'over'; g.overT = 0;
    g.guard = performance.now() + 700;
    spaceOver = spaceHeld; // пробел был зажат: это его нажатие «Ещё раз» не нажмёт (см. keyup)
    keys.l = keys.r = keys.fire = false; ptr = null;
    clearTimeout(newT); newEl.hidden = true;
    frame.classList.remove('playing');
    pauseBtn.disabled = true;
    pauseIcon(false);
    diffUI(); // сложность снова можно выбрать — для следующей игры
    // на сервер — очки без множителя (он проверит их потолком своей сложности и умножит сам), на экран — с ним
    const raw = g.score, score = shown(), ms = Math.round(g.t * 1000), was = best, rec = was > 0 && score > was;
    bgm(false);
    snd(rec ? 'win' : 'lose');
    if (!X.token()) { guestBest = Math.max(guestBest, score); best = guestBest; }
    showOver(score, ms, rec, was);
    save(raw, ms, g.runP, g.runTok);
    loop.run(20);
  }
  // tok — кто начинал игру (who()): вышел или сменил аккаунт посреди игры — чужим входом счёт не шлём, а пришедшие
  // рекорды в панель не пишем. my — номер сохранения: ответ про прошлую игру не пишет в окно итога следующей
  async function save(raw, ms, runP, tok) {
    const my = ++saveN;
    const say = (html, bad) => { const el = $('cuStatus'); if (el && my === saveN) { el.innerHTML = html; el.classList.toggle('bad', !!bad); } };
    if (!runP) { if (X.token()) say('<span>Эта игра началась без входа — счёт не сохранился</span>', true); return; }
    const moved = () => {
      if (who() === tok) return false;
      if (X.token()) say('<span>Вход сменился посреди игры — счёт не сохранился</span>', true); else say(GUEST);
      return true;
    };
    if (moved()) return;
    say('<span>Сохраняю…</span>');
    const run = await runP;
    if (moved()) return;
    if (!run || !run.run) { say(`<span>${esc((run && run.error) || 'Нет связи с сервером. Счёт не сохранился')}</span>`, true); return; }
    try {
      const d = await X.api('POST', '/games/cukes/score', { run: run.run, score: raw, ms });
      if (who() === tok) applyTop(d); // счёт сохранён тому, кто играл; пока шёл ответ, вход сменился — его рекорды в панель не пишем
      say(`<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
    } catch (e) { say(`<span>${esc(e.message)}</span>`, true); }
  }

  // ---------- справа ----------
  function applyTop(d) {
    if (!d || !d.all || !d.today) return;
    best = d.all.best || 0;
    if (g.state !== 'play') hud();
    $('cuToday').textContent = d.today.best;
    $('cuAll').textContent = d.all.best;
    $('cuTodayN').textContent = d.today.games ? 'Игр сегодня: ' + d.today.games : '';
    const list = d.board || [];
    // под ником — сложность лучшей игры дня
    $('cuBoard').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}<small><span>${esc(DF.name(x.diff))}</span>${x.handle ? ` · <span translate="no">@${esc(x.handle)}</span>` : ''}</small></span><b class="pts">${+x.score || 0}</b></li>`).join('');
    $('cuBoard').hidden = !list.length;
    $('cuNoFriends').hidden = !!d.friends;
    $('cuNoGames').hidden = !d.friends || list.some((x) => !x.me);
    $('cuFriends').hidden = false;
  }
  function auth() {
    const t = X.token();
    if (t === seenToken) return;
    seenToken = t;
    $('cuGuest').hidden = !!t;
    $('cuRecs').hidden = !t;
    if (!t) { best = guestBest; $('cuFriends').hidden = true; if (g.state !== 'play') hud(); }
    else { best = 0; X.api('GET', '/games/cukes/top').then((d) => { if (X.token() === t) applyTop(d); }).catch(() => {}); }
    if (g.state === 'ready') showReady();
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // ---------- управление ----------
  // ползунок громкости — не ввод текста: посреди игры стрелки и пробел на нём — игре (игра их и гасит)
  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const c = e.code;
    if (g.state === 'play') {
      if (c === 'ArrowLeft' || c === 'KeyA') { keys.l = true; mouse = null; e.preventDefault(); }
      else if (c === 'ArrowRight' || c === 'KeyD') { keys.r = true; mouse = null; e.preventDefault(); }
      else if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') { keys.fire = true; if (c === 'Space') spaceHeld = true; e.preventDefault(); }
      else if (c === 'KeyP' || c === 'Escape') { e.preventDefault(); if (!e.repeat) pause(); }
      return;
    }
    if (!here(e.target)) return; // клавиши в окне друзей, «Что нового» или меню (и Esc, который его закрыл) — им, а не игре под ними
    // зажатая клавиша (автоповтор): P не мигает паузой, а пробел, которым стреляли до последнего огурца, не начинает
    // новую игру мимо итога и не прокручивает страницу
    if (e.repeat) { if (c === 'Space') e.preventDefault(); return; }
    if (c === 'Space') spaceOver = false; // новое нажатие — обычное
    const onCtl = !!(e.target.closest && e.target.closest('button, a, [role="button"], summary'));
    if (g.state === 'pause' && (c === 'KeyP' || c === 'Escape' || ((c === 'Space' || c === 'Enter') && !onCtl))) { e.preventDefault(); resume(); return; }
    if ((g.state === 'ready' || g.state === 'over') && (c === 'Space' || c === 'Enter') && !onCtl && performance.now() > g.guard) { e.preventDefault(); start(); }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.l = false;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.r = false;
    else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') keys.fire = false;
    // пробел — огонь: отпущенный, он не нажимает кнопку, на которой фокус, — ни паузу во время игры, ни «Ещё раз»,
    // куда фокус перешёл, пока пробел ещё держали после конца игры
    if (e.code === 'Space') { if (g.state === 'play' || spaceOver) e.preventDefault(); spaceHeld = spaceOver = false; }
  });
  const toWorld = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / (r.width || 1) * W, y: (e.clientY - r.top) / (r.height || 1) * H }; };
  cv.addEventListener('pointermove', (e) => { if (g.state !== 'play') return; mouse = toWorld(e); });
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') mouse = null; });
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    mouse = toWorld(e);
    ptr = { id: e.pointerId };
    g.aim = aimAt(mouse);
    tryFire();
  });
  const pEnd = (e) => { if (ptr && e.pointerId === ptr.id) { ptr = null; if (e.pointerType !== 'mouse') mouse = null; } };
  cv.addEventListener('pointerup', pEnd);
  cv.addEventListener('pointercancel', pEnd);
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });
  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  // «Во весь экран» (/games/full.js): кнопка — перед паузой; выход из полноэкранного режима — пауза, как уход со страницы
  if (window.CasualFull) window.CasualFull.mount({ stage, before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  // «Во весь экран» и «Звук» с ползунками громкости (.snd из /games/sound.js): нажатие и фокус на них посреди игры паузы не ставят
  const keepPlay = (el) => !!(el && el.closest && el.closest('[data-full], .snd'));
  let tapAt = -1e3; // второй щелчок двойного по «Старт» (кнопка бывает сбоку от поля) паузу не ставит
  document.addEventListener('pointerdown', (e) => { if (g.state !== 'play') { tapAt = e.timeStamp; return; } if (e.timeStamp - tapAt > 500 && e.pointerType === 'mouse' && !frame.contains(e.target) && !pauseBtn.contains(e.target) && !keepPlay(e.target)) pause(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', () => { keys.l = keys.r = keys.fire = spaceHeld = spaceOver = false; pause(); });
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
  diffUI(); // выбрать сложность можно, пока грузится котик
  const ready = () => !!(window.CasualVasyan && typeof window.CasualVasyan.pixels === 'function');
  (U.script ? U.script('/vasyan.js', ready) : Promise.resolve()).catch(() => {}).then(() => window.CasualVasyan && window.CasualVasyan.rig && window.CasualVasyan.rig()).then(() => {
    if (!ready()) { overlay('<p class="cg-o-text">Не загрузился котик. Обнови страницу</p>'); return; }
    sprites();
    document.querySelectorAll('[data-spr]').forEach((el) => { el.innerHTML = svgOf(el.dataset.spr, el.dataset.spr === 'boss' ? 1 : 2); });
    reset();
    auth();
    showReady();
    loop.run(20);
  });
})();
