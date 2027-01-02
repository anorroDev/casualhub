/* Казуал Хаб: «Затопленный подвал». Три этажа комнат, Васян стреляет и уклоняется рывком; этажи — games/cellar/map.js.
   Счёт — комнаты×10 + враги + боссы×100 + 200 за победу (потолок по времени — functions/_lib/game-cellar.js).
   Оболочка (старт, сохранение, рекорды, друзья) — /games/simple.js. Весь текст — в разметке, на поле только картинки и цифры. */
(() => {
  const S = window.CasualSimple, M = window.CellarMap;
  const cv = document.getElementById('clCanvas');
  if (!S || !M || !cv) return;
  const A = S.create({ id: 'cellar', p: 'cl', onBest: () => hud() });
  const $ = A.$, over = $('Over'), frame = $('Frame'), pauseBtn = $('Pause');
  const c = cv.getContext('2d');
  const snd = (n, p) => { if (window.CasualSound) window.CasualSound.play(n, p); };
  const bgm = (on) => { if (window.CasualSound && window.CasualSound.bgm) window.CasualSound.bgm(on); };
  // своя мелодия у каждого этажа и каждого босса (треки — в /games/sound.js)
  const FLOOR_MUSIC = ['cellar', 'cellar2', 'cellar3'];
  const music = () => {
    const boss = room.type === 'boss' && !room.cleared && foes.find((e) => e.boss);
    if (window.CasualSound && window.CasualSound.theme) window.CasualSound.theme(boss ? 'cellar-' + boss.n : FLOOR_MUSIC[floorN]);
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PAUSE_ICON = pauseBtn.innerHTML, PLAY_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z"/></svg>';
  const { sin, cos, hypot, atan2, PI, min, max, floor: fl } = Math;
  const rnd = (n) => fl(Math.random() * n), clamp = (n, l, h) => min(h, max(l, n));

  const art = {};
  for (const n of 'room garden bossroom vault spider mimic boiler king mouse bat crab slime leech boot jelly plunger washer shroom pot wasp snail flytrap candle coinbug mirror armor dragon up down left right heart gem book crown key chest potion it-claw it-valerian it-boots it-whiskers it-lamp it-harpoon it-ninth it-cream it-nose it-spring it-bomb it-shield it-bell it-fishbone it-magnet it-umbrella it-clover it-firefly room-wall vault-wall garden-wall bossroom-wall'.split(' ')) {
    const im = new Image();
    im.onload = () => { if (g.state !== 'play') draw(); };
    art[n] = im;
  }
  const load = (list) => { for (const n of list) if (!art[n].src) art[n].src = 'art/' + n + '.webp'; };

  // название, что делает, картинка art/it-<…>.webp
  const ITEMS = {
    damage: ['Острый коготь', 'Урон выше', 'it-claw'],
    rate: ['Валерьянка', 'Стреляешь чаще', 'it-valerian'],
    speed: ['Быстрые лапы', 'Бегаешь быстрее', 'it-boots'],
    range: ['Длинные усы', 'Выстрел летит дальше', 'it-whiskers'],
    extra: ['Второй фонарик', 'Ещё один выстрел', 'it-lamp'],
    pierce: ['Гарпун', 'Выстрелы проходят насквозь', 'it-harpoon'],
    heart: ['Запасная жизнь', 'Ещё одно сердце', 'it-ninth'],
    heal: ['Миска сметаны', 'Все сердца снова целы', 'it-cream'],
    homing: ['Нюх на крыс', 'Выстрелы сами ищут цель', 'it-nose'],
    dash: ['Кошачий прыжок', 'Рывок чаще', 'it-spring'],
    bomb: ['Клубок-бомба', 'Три взрыва: клавиша E или значок слева сверху', 'it-bomb'],
    shield: ['Крышка-щит', 'Гасит первый удар в каждой комнате', 'it-shield'],
    bell: ['Колокольчик', 'Враги дольше приходят в себя', 'it-bell'],
    fishbone: ['Рыбья кость', 'Выстрелы возвращаются обратно', 'it-fishbone'],
    magnet: ['Магнит', 'Монеты сами летят к тебе', 'it-magnet'],
    umbrella: ['Зонтик', 'Вражеские выстрелы летят медленнее', 'it-umbrella'],
    clover: ['Клевер', 'Сердца и ключи выпадают чаще', 'it-clover'],
    firefly: ['Светлячок', 'Стреляет вместе с тобой', 'it-firefly'],
  };
  // враги: здоровье, скорость, радиус, пауза между приёмами. Приёмы: lunge — таран, shots — выстрелы веером (ring — по кругу);
  // движение: keep — держит дистанцию, circle — заходит по дуге, wobble — виляет; fly и hop — только анимация
  const FOES = {
    slime: { hp: 4, v: 62, r: 26, cd: 0, hop: true },
    crab: { hp: 5, v: 48, r: 28, cd: 3, lunge: true, circle: true },
    leech: { hp: 5, v: 44, r: 28, cd: 2.8, lunge: true },
    boot: { hp: 3, v: 40, r: 26, cd: 1.9, lunge: true, hop: true },
    jelly: { hp: 3, v: 52, r: 24, cd: 3.2, shots: 4, ring: true, wobble: 0.9, fly: true, color: '#7fe9ff' },
    plunger: { hp: 4, v: 45, r: 26, cd: 2.6, shots: 1 },
    spider: { hp: 4, v: 50, r: 26, cd: 2.6, shots: 3, keep: true },
    shroom: { hp: 5, v: 34, r: 28, cd: 3.4, shots: 6, ring: true, color: '#d9ff6a' },
    pot: { hp: 6, v: 14, r: 28, cd: 2.8, shots: 3, color: '#ff8fa3' },
    wasp: { hp: 2, v: 95, r: 22, cd: 2.2, lunge: true, wobble: 0.9, fly: true },
    snail: { hp: 8, v: 30, r: 30, cd: 3, shots: 1, color: '#b6ff5c' },
    mouse: { hp: 3, v: 55, r: 23, cd: 2.4, lunge: true, fly: true },
    bat: { hp: 2, v: 92, r: 22, cd: 0, wobble: 0.9, fly: true },
    candle: { hp: 4, v: 50, r: 24, cd: 2.5, shots: 2, keep: true, color: '#ffb03a' },
    coinbug: { hp: 7, v: 46, r: 30, cd: 3, lunge: true, circle: true },
    mirror: { hp: 3, v: 60, r: 24, cd: 2.1, shots: 1, keep: true, fly: true, color: '#d58cff' },
    armor: { hp: 6, v: 58, r: 26, cd: 2.7, lunge: true },
  };
  // на каждом этаже свои враги и свой босс: из двух выпадает один
  const POOLS = [
    ['slime', 'crab', 'leech', 'boot', 'jelly', 'plunger'],
    ['spider', 'shroom', 'pot', 'wasp', 'snail'],
    ['mouse', 'bat', 'candle', 'coinbug', 'mirror', 'armor'],
  ];
  const BOSSES = [
    [
      { n: 'mimic', name: 'Сундук-пожиратель', hp: 45, v: 80, cd: 2.4, shots: 3, lunge: true, color: '#e7ff69' },
      { n: 'washer', name: 'Стиральный монстр', hp: 50, v: 50, cd: 2.8, shots: 8, ring: true, color: '#bdf3ff' },
    ],
    [
      { n: 'boiler', name: 'Печной громила', hp: 80, v: 34, cd: 2.2, shots: 7, wobble: 0.6, color: '#ff663a' },
      { n: 'flytrap', name: 'Королева-мухоловка', hp: 80, v: 30, cd: 2.4, shots: 9, heads: true, color: '#9dff57' },
    ],
    [
      { n: 'king', name: 'Крысиный король', hp: 120, v: 40, cd: 2.2, shots: 12, ring: true, circle: true, color: '#ff689f' },
      { n: 'dragon', name: 'Шторный дракон', hp: 120, v: 55, cd: 2, shots: 5, lunge: true, color: '#ffd257' },
    ],
  ];
  const SKIN = ['room', 'garden', 'vault'];
  // общее для всех этажей — сразу
  load(Object.keys(art).filter((n) => !POOLS.flat().includes(n) && !BOSSES.flat().some((b) => b.n === n) && !n.startsWith('garden')));
  const DOOR = { up: [480, 88], down: [480, 560], left: [66, 322], right: [894, 322] };
  const ARRIVE = { up: [480, 500], down: [480, 150], left: [830, 322], right: [130, 322] };
  const ICON_COLOR = { boss: '#ff5a4a', treasure: '#ffd04a', shop: '#6fe08a' };

  const keys = new Set();
  const g = { state: 'ready', ms: 0, runP: null, tok: '', guard: 0 };
  let p, rooms, room, floorN, foes = [], shots = [], bits = [], stick = null, auto = false, t = 0, endIn = 0, toastT = 0, bumpT = 0, taken;

  const score = () => (g.cleared || 0) * 10 + (g.kills || 0) + (g.bosses || 0) * 100 + (g.won ? 200 : 0);
  function hud() {
    const s = score(), b = max(A.best, s);
    $('Score').textContent = s;
    $('Best').textContent = b;
    $('Floor').textContent = (floorN || 0) + 1;
    const mb = $('MenuBest');
    if (mb) { mb.hidden = !A.best; mb.querySelector('b').textContent = A.best; }
    $('BestBox').classList.toggle('up', g.state === 'play' && s > 0 && s >= A.best);
  }
  function toast(title, text) {
    const el = $('Toast');
    el.querySelector('b').textContent = title;
    el.querySelector('span').textContent = text || '';
    el.hidden = false;
    toastT = 2.6;
  }

  function reset() {
    p = { x: 480, y: 420, hp: 6, max: 6, coins: 0, keys: 0, dmg: 1, cool: 0, rate: 0.3, speed: 205, range: 0.75, shots: 1, pierce: false, homing: false,
      wait: 0, dashCd: 0.95, dash: 0, inv: 0, angle: -PI / 2, dir: 'down', step: 0, move: null, da: 0, got: [], bombs: 0, ward: false, boom: 0, fly: 0 };
    Object.assign(g, { ms: 0, cleared: 0, kills: 0, bosses: 0, won: false });
    taken = new Set();
    endIn = 0;
    $('Toast').hidden = true;
    build(0);
  }
  function build(n) {
    floorN = n;
    // враги, боссы и фон — только этого и следующего этажа: всё сразу грузить незачем
    for (const f of [n, n + 1]) if (POOLS[f]) load([...POOLS[f], ...BOSSES[f].map((b) => b.n), SKIN[f], SKIN[f] + '-wall']);
    rooms = M.floor();
    for (const r of rooms) {
      r.cleared = r.type !== 'fight' && r.type !== 'boss';
      r.seen = false;
      r.things = [];
      r.locked = r.type === 'treasure' && n > 0;
      if (r.type === 'treasure') r.things.push({ kind: 'item', id: newItem(), x: 480, y: 300 });
      if (r.type === 'shop') r.things.push({ kind: 'heart', price: 3, x: 330, y: 300 }, { kind: 'key', price: 4, x: 480, y: 300 },
        { kind: 'item', id: newItem(), price: 10, x: 630, y: 300 });
    }
    enter(rooms[0], null);
    hud();
  }
  function newItem() {
    let left = Object.keys(ITEMS).filter((k) => !taken.has(k));
    if (!left.length) left = ['heal'];
    const id = left[rnd(left.length)];
    if (id !== 'heal') taken.add(id);
    return id;
  }
  function enter(r, dir) {
    room = r; r.seen = true; shots = []; bits = []; foes = [];
    const at = dir ? ARRIVE[dir] : [480, 420];
    p.x = at[0]; p.y = at[1]; p.inv = max(p.inv, 0.8); p.dash = 0; p.ward = has('shield');
    $('Boss').hidden = true;
    if (r.cleared) return music();
    if (r.type === 'boss') {
      const b = BOSSES[floorN][rnd(2)];
      foes.push(foe({ ...b, r: 55, boss: true }, 480, dir === 'up' ? 220 : 300, b.hp));
      if (dir === 'down' || dir === null) foes[0].y = 380;
      if (dir === 'left' || dir === 'right') foes[0].x = dir === 'left' ? 320 : 640;
      $('Boss').textContent = b.name;
      $('Boss').hidden = false;
    } else {
      const pool = POOLS[floorN];
      const count = 3 + floorN + rnd(2);
      while (foes.length < count) {
        const x = 150 + rnd(660), y = 150 + rnd(340);
        if (hypot(x - p.x, y - p.y) < 230) continue;
        const n = pool[rnd(pool.length)];
        foes.push(foe({ n, ...FOES[n] }, x, y, Math.round(FOES[n].hp * (1 + floorN * 0.35))));
      }
    }
    if (has('bell')) for (const e of foes) e.wake += 1.3;
    music();
  }
  const has = (id) => p.got.includes(id);
  const foe = (def, x, y, hp) => ({ ...def, x, y, hp, max: hp, every: def.cd, cd: def.cd ? def.cd * (0.6 + Math.random() * 0.6) : 0, wake: 0.7, hit: 0, a: 0, rush: 0, j: rnd(6) });

  function fire(o, a, v, color, good, life) { if (!good && has('umbrella')) v *= 0.7; shots.push({ x: o.x, y: o.y, dx: cos(a) * v, dy: sin(a) * v, color, good, life, hit: new Set() }); }
  function spray(o, color) {
    if (calm) return;
    for (let i = 0; i < 10; i++) bits.push({ x: o.x, y: o.y, vx: cos(i * 2.4) * (60 + i * 10), vy: sin(i * 2.4) * 150, color, life: 0.31 });
  }
  function hurt() {
    if (p.inv > 0 || p.hp <= 0 || g.won) return;
    if (p.ward) { p.ward = false; p.inv = 1.15; spray(p, '#bfe8ff'); snd('skip'); return; }
    p.inv = 1.15; p.hp--; spray(p, '#ff614d'); snd('bad');
    if (p.hp <= 0) end(false);
  }
  function bound(o) { o.x = clamp(o.x, 88, 872); o.y = clamp(o.y, 106, 538); }
  // куда полетят выстрелы врага (по ним же рисуются линии предупреждения)
  function aims(e) {
    const n = e.shots || 0;
    return Array.from({ length: n }, (_, k) => {
      if (e.ring) return e.a + k * PI * 2 / n;
      if (e.heads) return e.a + (fl(k / 3) - 1) * 0.9 + (k % 3 - 1) * 0.16; // три головы — три веера
      return e.a + (k - (n - 1) / 2) * 0.25;
    });
  }

  function think(e, dt) {
    e.hit -= dt;
    if (e.wake > 0) { e.wake -= dt; return; }
    const d = hypot(p.x - e.x, p.y - e.y);
    if (e.every) e.cd -= dt;
    if (!e.every || e.cd > 0.6) {
      e.a = atan2(p.y - e.y, p.x - e.x);
      let a = e.a, v = e.v;
      if (e.wobble) a += sin(t * (e.boss ? 2 : 5) + e.j) * e.wobble;
      if (e.circle) a += 1.1;
      if (e.keep) { if (d < 230) a += PI; else if (d < 320) v = 0; }
      e.x += cos(a) * dt * v; e.y += sin(a) * dt * v;
    } else if (e.cd <= 0) {
      e.cd = e.every;
      if (e.lunge) e.rush = 0.3;
      for (const a of aims(e)) fire(e, a, (e.boss ? 160 : 144) + floorN * 10, e.color || '#ff786d', false, 8);
      spray(e, e.color || '#ff786d');
    }
    if (e.rush > 0) { e.rush -= dt; e.x += cos(e.a) * dt * 430; e.y += sin(e.a) * dt * 430; }
    bound(e);
    if (hypot(p.x - e.x, p.y - e.y) < e.r + 14) hurt();
  }

  function cleared() {
    room.cleared = true; g.cleared++; snd('good');
    const drop = (kind, dx = 0) => room.things.push({ kind, x: 480 + dx, y: 250 });
    if (room.type === 'boss') {
      $('Boss').hidden = true;
      music();
      if (floorN === 2) { g.won = true; endIn = 1.4; shots = []; } else {
        drop('heart', -110);
        room.things.push({ kind: 'item', id: newItem(), x: 590, y: 250, wait: 0.8 });
        room.things.push({ kind: 'hatch', x: 480, y: 322, wait: 0.8 });
        toast('Босс повержен', 'Прыгай в люк');
      }
    } else if (p.keys === 0 && rooms.some((r) => r.locked) && !rooms.some((r) => r.things.some((o) => o.kind === 'key' && !o.price))) drop('key');
    else {
      const k = Math.random(), lucky = has('clover') ? 1.6 : 1;
      if (k < 0.2 * lucky) drop('heart'); else if (k < 0.32 * lucky) drop('key'); else { drop('coin'); if (k > 0.6) drop('coin', 50); if (k > 0.85) drop('coin', -50); }
    }
    hud();
  }

  function apply(id) {
    if (id === 'damage') p.dmg += 1;
    if (id === 'rate') p.rate *= 0.72;
    if (id === 'speed') p.speed *= 1.18;
    if (id === 'range') p.range *= 1.45;
    if (id === 'extra') p.shots += 1;
    if (id === 'pierce') p.pierce = true;
    if (id === 'heart') { p.max += 1; p.hp += 1; }
    if (id === 'heal') p.hp = p.max;
    if (id === 'homing') p.homing = true;
    if (id === 'dash') p.dashCd *= 0.6;
    if (id === 'bomb') p.bombs += 3;
    if (id === 'shield') p.ward = true;
    if (!p.got.includes(id) && id !== 'heal') p.got.push(id);
    toast(ITEMS[id][0], ITEMS[id][1]);
  }

  // предмет под лапами: true — забрали
  function touch(o) {
    if (o.price && p.coins < o.price) { if (bumpT <= 0) { bumpT = 1.5; toast('Не хватает монет'); } return false; }
    // при полных сердцах сердце остаётся лежать, а «сметану» в лавке не продаём впустую
    if ((o.kind === 'heart' || (o.price && o.id === 'heal')) && p.hp >= p.max) { if (o.price && bumpT <= 0) { bumpT = 1.5; toast('Сердца и так целы'); } return false; }
    if (o.kind === 'hatch') { build(floorN + 1); toast('Новый этаж'); snd('win'); return false; }
    if (o.price) p.coins -= o.price;
    if (o.kind === 'heart') p.hp = min(p.max, p.hp + 2);
    if (o.kind === 'key') p.keys++;
    if (o.kind === 'coin') p.coins++;
    if (o.kind === 'item') apply(o.id);
    snd('coin');
    return true;
  }

  function doors() {
    const out = [];
    for (const [dir, [dx, dy]] of Object.entries(M.DIRS)) {
      const r = rooms.find((q) => q.x === room.x + dx && q.y === room.y + dy);
      if (r) out.push([dir, r]);
    }
    return out;
  }
  function atDoor(dir) {
    const midX = Math.abs(p.x - 480) < 56, midY = Math.abs(p.y - 322) < 56;
    return dir === 'up' ? midX && p.y <= 110 : dir === 'down' ? midX && p.y >= 534 : dir === 'left' ? midY && p.x <= 92 : midY && p.x >= 868;
  }

  function update(dt) {
    t += dt; bumpT -= dt;
    if (toastT > 0 && (toastT -= dt) <= 0) $('Toast').hidden = true;
    for (const k of ['cool', 'wait', 'dash', 'inv']) p[k] -= dt;
    let mx = +(keys.has('KeyD')) - keys.has('KeyA'), my = +(keys.has('KeyS')) - keys.has('KeyW');
    if (stick && hypot(stick.dx, stick.dy) > 8) { mx = stick.dx; my = stick.dy; }
    p.move = mx || my ? atan2(my, mx) : null;
    if (p.move !== null || p.dash > 0) {
      const a = p.dash > 0 ? p.da : p.move, v = p.dash > 0 ? 730 : p.speed;
      p.x += cos(a) * v * dt; p.y += sin(a) * v * dt; p.step += dt * 17; bound(p);
    } else p.step = 0;

    // стрелки — стреляем туда; на сенсорном экране — сами в ближайшего
    const ax = +keys.has('ArrowRight') - keys.has('ArrowLeft'), ay = +keys.has('ArrowDown') - keys.has('ArrowUp');
    let aim = ax || ay ? atan2(ay, ax) : null;
    const dist = (o) => hypot(o.x - p.x, o.y - p.y);
    if (aim === null && auto && foes.length) {
      const e = foes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      aim = atan2(e.y - p.y, e.x - p.x);
    }
    if (aim !== null) {
      p.angle = aim;
      if (p.cool <= 0) {
        p.cool = p.rate;
        for (let i = 0; i < p.shots; i++) fire(p, aim + (i - (p.shots - 1) / 2) * 0.17, 547, '#69f8ff', true, p.range);
        snd('tick');
      }
    } else if (p.move !== null) p.angle = p.move;
    const look = aim !== null ? aim : p.angle;
    p.dir = Math.abs(cos(look)) > 0.65 ? (cos(look) > 0 ? 'right' : 'left') : (sin(look) > 0 ? 'down' : 'up');

    for (const e of foes) { think(e, dt); if (g.state !== 'play') return; }
    p.boom -= dt;
    // светлячок стреляет в ближайшего сам, слабее хозяина
    if (has('firefly') && foes.length && (p.fly -= dt) <= 0) {
      p.fly = 0.9;
      const at = fly(), e = foes.reduce((a, b) => (hypot(b.x - at.x, b.y - at.y) < hypot(a.x - at.x, a.y - at.y) ? b : a));
      fire(at, atan2(e.y - at.y, e.x - at.x), 480, '#e6ff7a', true, 1);
      shots[shots.length - 1].dmg = 1;
    }
    if (has('magnet')) for (const o of room.things) {
      if (o.kind !== 'coin') continue;
      const a = atan2(p.y - o.y, p.x - o.x), d = hypot(p.x - o.x, p.y - o.y);
      o.x += cos(a) * min(d, 380 * dt); o.y += sin(a) * min(d, 380 * dt);
    }
    shots = shots.filter((s) => {
      if (s.good && p.homing && foes.length) {
        // пробивающий снаряд не разворачивается к тому, кого уже задел
        const fresh = foes.filter((q) => !(s.hit && (s.hit.has ? s.hit.has(q) : s.hit.includes(q))));
        const e = (fresh.length ? fresh : foes).reduce((a, b) => (hypot(b.x - s.x, b.y - s.y) < hypot(a.x - s.x, a.y - s.y) ? b : a));
        const v = hypot(s.dx, s.dy), a = atan2(s.dy, s.dx), d = atan2(sin(atan2(e.y - s.y, e.x - s.x) - a), cos(atan2(e.y - s.y, e.x - s.x) - a));
        const na = a + clamp(d, -5 * dt, 5 * dt);
        s.dx = cos(na) * v; s.dy = sin(na) * v;
      }
      s.x += s.dx * dt; s.y += s.dy * dt; s.life -= dt;
      if (s.good) {
        const e = foes.find((f) => f.hp > 0 && !s.hit.has(f) && hypot(s.x - f.x, s.y - f.y) < f.r + 8);
        if (e) {
          e.hp -= s.dmg || p.dmg; e.hit = 0.09; s.hit.add(e); spray(s, e.hp > 0 ? '#9efcff' : '#ffe075');
          if (!p.pierce) return false;
        }
      } else if (dist(s) < 25) { hurt(); return false; }
      // «рыбья кость»: долетев, выстрел один раз возвращается
      if (s.good && s.life <= 0 && !s.back && has('fishbone')) { s.back = true; s.dx = -s.dx; s.dy = -s.dy; s.life = p.range; s.hit = new Set(); }
      return s.life > 0 && s.x > 58 && s.x < 902 && s.y > 68 && s.y < 578;
    });
    if (g.state !== 'play') return;
    const dead = foes.filter((e) => e.hp <= 0);
    if (dead.length) {
      for (const e of dead) { if (e.boss) g.bosses++; else g.kills++; }
      foes = foes.filter((e) => e.hp > 0);
      hud();
    }
    bits = bits.filter((b) => { b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 370 * dt; return b.life > 0; });
    if (!foes.length && !room.cleared) cleared();
    if (endIn > 0 && (endIn -= dt) <= 0) { end(true); return; }

    const here = room;
    for (const o of [...here.things]) {
      if (o.wait > 0) { o.wait -= dt; continue; }
      if (hypot(o.x - p.x, o.y - p.y) < 38 && touch(o)) here.things.splice(here.things.indexOf(o), 1);
      if (room !== here) return;
    }
    if (room.cleared && !g.won) {
      for (const [dir, r] of doors()) {
        if (!atDoor(dir)) continue;
        if (r.locked) {
          if (p.keys > 0) { p.keys--; r.locked = false; snd('coin'); } else { if (bumpT <= 0) { bumpT = 1.5; toast('Нужен ключ'); } continue; }
        }
        enter(r, dir);
        break;
      }
    }
  }

  const fly = () => ({ x: p.x + cos(t * 2.4) * 46, y: p.y - 34 + sin(t * 2.4) * 22 });
  // клубок-бомба: бьёт всех в комнате
  function bomb() {
    if (g.state !== 'play' || p.bombs <= 0 || !foes.length) return;
    p.bombs--; shots = shots.filter((s) => s.good);
    for (const e of foes) { e.hp -= 12; e.hit = 0.2; spray(e, '#ff9a3c'); }
    snd('bad');
  }
  function pic(n, x, y, d, a = 0, s = 1, f = 1) {
    if (!art[n] || !art[n].naturalWidth) return;
    c.save(); c.translate(x, y); c.rotate(a); c.scale(f / s, s); c.drawImage(art[n], -d / 2, -d / 2, d, d); c.restore();
  }
  function oval(x, y, rx, ry, color) { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, PI * 2); c.fill(); }
  function line(x, y, x2, y2, color, w) { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); }
  function glow(x, y, r, color) {
    const q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, color); q.addColorStop(1, color.slice(0, 7) + '00');
    oval(x, y, r, r, q);
  }
  function coin(x, y, r) { oval(x, y, r, r, '#b7791f'); oval(x, y - 1, r - 3, r - 3, '#ffd257'); }
  function num(text, x, y) {
    c.font = 'bold 22px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.lineWidth = 4; c.strokeStyle = '#06101a'; c.strokeText(text, x, y); c.fillStyle = '#fff4ca'; c.fillText(text, x, y);
  }

  function unit(e) {
    const z = calm ? 0 : t, hero = e === p, n = hero ? p.dir : e.n, d = hero ? 103 : e.boss ? 188 : 98;
    const prep = !hero && e.every && e.cd < 0.6 ? 1 - max(0, e.cd) / 0.6 : 0;
    const u = z * 6 + (hero ? 0 : e.j), stride = hero && !calm ? sin(p.step) : 0;
    const lift = hero ? Math.abs(stride) * 5 : e.fly ? 8 + sin(u) * 7 : e.hop ? Math.abs(sin(u)) * 12 : Math.abs(sin(u)) * 3;
    const x = e.x, y = e.y - lift - (hero ? 13 : 8), f = hero ? 1 : cos(e.a) < 0 ? -1 : 1;
    oval(x, e.y + d * 0.28, d * 0.36, d * 0.105, '#00091c80');
    if (hero) {
      glow(x, y, 135, '#ffd47b45');
      if (p.dash > 0 && !calm) for (let i = 1; i < 4; i++) { c.globalAlpha = 0.45 / i; pic(n, x - i * 24 * cos(p.da), y - i * 24 * sin(p.da), d); }
      c.globalAlpha = p.inv > 0 ? 0.63 : 1;
    } else {
      if (e.wake > 0) c.globalAlpha = 0.35;
      if (prep) glow(x, y, d * 0.82, '#ff6b35aa');
    }
    c.save();
    if (!hero && e.hit > 0) c.filter = 'brightness(1.9)';
    pic(n, x, y + prep * 8, d, hero ? stride * 0.09 : calm ? 0 : sin(u) * 0.06, calm ? 1 : 1 - prep * 0.16 + (e.hop ? 0.12 : 0.025) * sin(u * 1.7), f);
    c.restore();
    c.globalAlpha = 1;
    if (!hero && !e.boss && e.hp < e.max) { line(x - 19, y - 44, x + 19, y - 44, '#120d1d', 6); line(x - 19, y - 44, x - 19 + 38 * e.hp / e.max, y - 44, '#ff7670', 3); }
  }

  // проёмы нарисованы на самих фонах: тёмная часть арки у каждого своя (вверх, вниз, влево; вправо — зеркально)
  const HOLE = {
    room: { up: [445, 40, 73, 54], down: [445, 557, 73, 40], left: [33, 280, 40, 83] },
    vault: { up: [445, 17, 72, 56], down: [445, 565, 72, 51], left: [17, 281, 53, 77] },
    garden: { up: [437, 23, 90, 60], down: [437, 563, 90, 50], left: [27, 261, 47, 104] },
    bossroom: { up: [437, 20, 90, 66], down: [437, 557, 90, 60], left: [17, 267, 53, 93] }
  };
  const ARCH = { up: [28, 28, 4, 4], down: [4, 4, 28, 28], left: [28, 4, 4, 28], right: [4, 28, 28, 4] };
  const DOOR_GLOW = { boss: '#ff3b30', treasure: '#ffd04a', shop: '#5dff9a' };
  // где прохода нет — кусок того же фона без проёма
  const PLUG = { up: [396, 0, 168, 106], down: [396, 544, 168, 96], left: [0, 222, 96, 182], right: [864, 222, 96, 182] };

  function door(bg, dir, r) {
    const [hx, y, w, h] = HOLE[bg][dir === 'right' ? 'left' : dir];
    const x = dir === 'right' ? 960 - hx - w : hx, cx = x + w / 2, cy = y + h / 2;
    const side = dir === 'left' || dir === 'right';
    // у сада и котельной решётка и створки нарисованы: открытый проход закрашиваем, закрытый оставляем
    const painted = bg === 'garden' || bg === 'bossroom';
    if (!painted || room.cleared) {
      c.fillStyle = '#05090f';
      c.beginPath();
      if (c.roundRect) c.roundRect(x, y, w, h, ARCH[dir]); else c.rect(x, y, w, h);
      c.fill();
    }
    if (room.cleared) glow(cx, cy, 46, '#ffd47b70');
    else if (!painted) {
      for (let i = 1; i < 4; i++) {
        if (side) line(x + 2, y + h * i / 4, x + w - 2, y + h * i / 4, '#8d99a6', 6);
        else line(x + w * i / 4, y + 2, x + w * i / 4, y + h - 2, '#8d99a6', 6);
      }
    }
    if (DOOR_GLOW[r.type]) glow(cx, cy, 70, DOOR_GLOW[r.type] + '80');
    if (r.locked) pic('key', cx, cy, 46);
  }

  function wall(bg, dir) {
    const img = art[bg + '-wall'], [x, y, w, h] = PLUG[dir];
    if (!img.naturalWidth) return;
    const k = img.naturalWidth / 960;
    c.drawImage(img, x * k, y * k, w * k, h * k, x, y, w, h);
  }

  function minimap() {
    const known = rooms.filter((r) => r.seen || doorsOf(r).some((q) => q.seen));
    const xs = rooms.map((r) => r.x), ys = rooms.map((r) => r.y);
    const W = 22, H = 17, left = 944 - (max(...xs) - min(...xs) + 1) * W, top = 14;
    c.fillStyle = '#04101bb8';
    c.fillRect(left - 7, top - 6, (max(...xs) - min(...xs) + 1) * W + 12, (max(...ys) - min(...ys) + 1) * H + 10);
    for (const r of known) {
      const x = left + (r.x - min(...xs)) * W, y = top + (r.y - min(...ys)) * H;
      c.fillStyle = r === room ? '#ffffff' : r.seen ? '#8fa6bd' : '#46586c';
      c.fillRect(x, y, W - 3, H - 3);
      if (ICON_COLOR[r.type]) oval(x + (W - 3) / 2, y + (H - 3) / 2, 4.5, 4.5, ICON_COLOR[r.type]);
    }
  }
  const doorsOf = (r) => rooms.filter((q) => Math.abs(q.x - r.x) + Math.abs(q.y - r.y) === 1);

  function draw() {
    c.clearRect(0, 0, 960, 640);
    const skin = room.type === 'boss' ? 'bossroom' : room.type === 'treasure' || room.type === 'shop' ? 'vault' : SKIN[floorN], bg = art[skin];
    c.fillStyle = '#0b1a26'; c.fillRect(0, 0, 960, 640);
    if (bg.naturalWidth) c.drawImage(bg, 0, 0, 960, 640);
    const open = new Map(doors());
    for (const dir of Object.keys(DOOR)) if (!open.has(dir)) wall(skin, dir);
    c.fillStyle = '#03142640'; c.fillRect(0, 0, 960, 640);
    for (const [dir, r] of open) door(skin, dir, r);
    for (const o of room.things) {
      if (o.kind === 'hatch') { oval(o.x, o.y, 62, 40, '#6b4a2f'); oval(o.x, o.y, 48, 29, '#020509'); continue; }
      const y = o.y + (calm ? 0 : sin(t * 4 + o.x) * 4);
      oval(o.x, o.y + 24, 24, 8, '#00091c80');
      if (o.kind === 'coin') coin(o.x, y, 14);
      else if (o.kind === 'item') { glow(o.x, y, 60, '#ffe07599'); pic(ITEMS[o.id][2], o.x, y, 62); } else pic(o.kind, o.x, y, 46);
      if (o.price) { coin(o.x - 16, o.y + 52, 10); num(o.price, o.x, o.y + 53); }
    }
    for (const e of foes) {
      if (!e.every || e.cd >= 0.6 || e.wake > 0) continue;
      c.setLineDash([9, 8]);
      for (const a of e.shots ? aims(e) : [e.a]) line(e.x, e.y, e.x + cos(a) * 310, e.y + sin(a) * 310, '#ffb57bad', 2.7);
      c.setLineDash([]);
    }
    [...foes, p].sort((a, b) => a.y - b.y).forEach(unit);
    if (has('firefly')) { const f = fly(); glow(f.x, f.y, 24, '#e6ff7a90'); pic('it-firefly', f.x, f.y, 30); }
    for (const s of shots) {
      glow(s.x, s.y, 26, s.color);
      line(s.x, s.y, s.x - s.dx * 0.045, s.y - s.dy * 0.045, s.color, 6);
      oval(s.x, s.y, s.good ? 5 : 8, s.good ? 5 : 8, '#fffde5');
    }
    for (const b of bits) oval(b.x, b.y, 3, 3, b.color);
    for (let i = 0; i < p.max; i++) { c.globalAlpha = i < p.hp ? 1 : 0.22; pic('heart', 32 + 32 * i, 30, 34); }
    c.globalAlpha = 1;
    coin(28, 66, 11); num(p.coins, 44, 67);
    pic('key', 96, 66, 30); num(p.keys, 114, 67);
    if (has('bomb')) { c.globalAlpha = p.bombs ? 1 : 0.3; pic('it-bomb', 164, 66, 36); c.globalAlpha = 1; num(p.bombs, 186, 67); }
    // собранные предметы — внизу слева
    p.got.forEach((id, i) => pic(ITEMS[id][2], 26 + (i % 7) * 32, 616 - fl(i / 7) * 30, 30));
    minimap();
    const b = foes.find((e) => e.boss);
    if (b) { line(267, 612, 693, 612, '#130e17', 16); line(268, 612, 692, 612, '#753940', 10); line(268, 612, 268 + 424 * max(0, b.hp) / b.max, 612, b.color, 9); }
    if (p.wait > 0) line(p.x - 22, p.y + 44, p.x - 22 + 44 * (1 - p.wait / p.dashCd), p.y + 44, '#86e6ff', 4);
  }

  let last = performance.now();
  function loop(now) {
    let dt = min(0.08, (now - last) / 1000); last = now;
    if (g.state === 'play') {
      g.ms += dt * 1000;
      while (dt > 0 && g.state === 'play') { const step = min(dt, 0.012); update(step); dt -= step; }
      draw();
    }
    requestAnimationFrame(loop);
  }

  function overlay(html) { A.overlay(html); over.classList.toggle('ready', g.state === 'ready'); const b = over.querySelector('[data-act]'); if (b) b.focus({ preventScroll: true }); }
  const btn = (act, text, cls = '') => `<button type="button" class="cl-btn ${cls}" data-act="${act}"><span>${text}</span></button>`;
  const record = (n) => `<p class="cl-rec"><span>Рекорд</span> <b>${n}</b></p>`;
  function showReady() {
    overlay(`<div class="cl-menu-screen"><p class="cl-title"><span>Затопленный подвал</span></p>
      ${btn('start', 'Играть', 'play')}${btn('how', 'Как играть')}
      <p class="cl-rec" id="clMenuBest"${A.best > 0 ? '' : ' hidden'}><span>Рекорд</span> <b>${A.best}</b></p>
      <p class="cl-rec" role="status">${A.guestNote()}</p></div>`);
  }
  function showHow() {
    overlay(`<div class="cl-panel how"><p class="cl-head">Как играть</p>
      <ul class="cl-rules"><li><span>Зачищенная комната</span><b>+10</b></li><li><span>Враг</span><b>+1</b></li><li><span>Босс</span><b>+100</b></li><li><span>Победа</span><b>+200</b></li></ul>
      <p class="cl-how cl-keys">WASD — идти, стрелки — стрелять, пробел — рывок, P — пауза</p>
      <p class="cl-how cl-touch">Веди пальцем — идти, коснись — рывок, стреляет Васян сам</p>
      ${btn('menu', 'Назад')}</div>`);
  }
  function toMenu() {
    g.state = 'ready';
    reset(); showReady(); draw();
  }
  const pauseIcon = (v) => { pauseBtn.innerHTML = v ? PLAY_ICON : PAUSE_ICON; pauseBtn.setAttribute('aria-label', v ? 'Продолжить' : 'Пауза'); pauseBtn.title = v ? 'Продолжить' : 'Пауза'; };
  function idle() { keys.clear(); stick = null; bgm(false); frame.classList.remove('playing'); }
  function start() {
    g.state = 'play';
    reset();
    g.tok = A.who();
    g.runP = A.begin();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    over.hidden = true;
    frame.classList.add('playing');
    pauseBtn.disabled = false;
    pauseIcon(false);
    snd('tap'); bgm(true);
    hud();
  }
  function pause() {
    if (g.state !== 'play') return;
    g.state = 'pause';
    idle();
    pauseIcon(true);
    overlay(`<div class="cl-panel"><p class="cl-head">Пауза</p>${btn('resume', 'Продолжить', 'play')}</div>`);
  }
  function resume() {
    if (g.state !== 'pause') return;
    g.state = 'play';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    over.hidden = true;
    frame.classList.add('playing');
    pauseIcon(false);
    bgm(true);
  }
  function end(win) {
    if (g.state !== 'play') return;
    g.state = 'over';
    idle();
    pauseBtn.disabled = true;
    $('Toast').hidden = true; $('Boss').hidden = true;
    g.guard = performance.now() + 600;
    const s = score(), was = A.best, rec = A.noteBest(s) && s > 0;
    hud();
    snd(win ? 'win' : 'lose');
    draw();
    overlay(`<div class="cl-panel"><p class="cl-head">${win ? 'Подвал очищен!' : 'Васян нахлебался воды'}</p>
      <p class="cl-score">${s}</p>
      ${rec ? '<p class="cl-rec"><b>Новый рекорд!</b></p>' : was > 0 ? record(was) : ''}
      <p class="cg-o-status" id="clStatus" role="status">${A.guestNote()}</p>
      <div class="cl-acts">${btn('start', 'Ещё раз', 'play')}${btn('menu', 'В меню')}</div></div>`);
    A.finish(s, Math.round(g.ms), g.runP, g.tok);
  }

  over.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act, late = performance.now() > g.guard; // после конца игры не жмётся случайно
    if (act === 'start') { if (late) start(); } else if (act === 'how') showHow(); else if (act === 'menu') { if (late || g.state === 'ready') toMenu(); } else resume();
  });

  const typing = (el) => !!(el && el.closest && el.closest('input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])'));
  function dash() {
    if (g.state !== 'play' || p.wait > 0) return;
    p.dash = 0.155; p.wait = p.dashCd; p.inv = max(0.31, p.inv); p.da = p.move === null ? p.angle : p.move;
    snd('skip');
  }
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (g.state === 'play') pause(); else resume(); return; }
    if (g.state !== 'play') return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code.startsWith('Arrow')) auto = false;
    if (e.code === 'KeyE' && !e.repeat) bomb();
    keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) dash();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  document.addEventListener('focusin', (e) => { if (g.state === 'play' && !document.querySelector('.cg-stage').contains(e.target) && !(e.target.closest && e.target.closest('[data-full], .snd'))) pause(); });
  cv.addEventListener('pointerdown', (e) => {
    if (g.state !== 'play') return;
    // значок бомбы в углу поля — кнопка (и для пальца, в том числе вторым)
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * 960 / r.width, y = (e.clientY - r.top) * 640 / r.height;
    if (has('bomb') && x > 132 && x < 214 && y > 40 && y < 100) { bomb(); e.stopPropagation(); return; }
    if (stick) return;
    auto = e.pointerType !== 'mouse';
    cv.setPointerCapture(e.pointerId);
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, far: 0, at: e.timeStamp };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!stick || stick.id !== e.pointerId) return;
    stick.dx = e.clientX - stick.x; stick.dy = e.clientY - stick.y;
    stick.far = max(stick.far, hypot(stick.dx, stick.dy));
  });
  cv.addEventListener('pointerup', (e) => { if (stick && stick.id === e.pointerId) { if (stick.far < 10 && e.timeStamp - stick.at < 300) dash(); stick = null; } });
  cv.addEventListener('pointercancel', (e) => { if (stick && stick.id === e.pointerId) stick = null; });
  // второй палец — рывок, пока первый держит направление
  frame.addEventListener('pointerdown', (e) => { if (g.state === 'play' && stick && e.pointerId !== stick.id && e.pointerType !== 'mouse') dash(); });
  cv.addEventListener('contextmenu', (e) => { if (g.state === 'play') e.preventDefault(); });

  pauseBtn.addEventListener('click', () => { if (g.state === 'play') pause(); else resume(); });
  if (window.CasualFull) window.CasualFull.mount({ stage: document.querySelector('.cg-stage'), before: pauseBtn, cls: 'btn ghost small cg-pause', onExit: () => pause() });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('blur', pause);

  reset(); showReady(); A.auth(); requestAnimationFrame(loop); draw();
})();
