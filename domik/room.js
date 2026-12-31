/* Обстановка комнаты: всё бесплатно и хранится только в этом браузере. Скрипт стоит сразу за комнатой — выбор виден с первой отрисовки. */
(() => {
  const KEY = 'casualhub.domik.room.v1';
  const room = document.getElementById('dkRoom');
  const svg = (w, h, body, par = 'xMidYMid meet') => `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="${par}" aria-hidden="true">${body}</svg>`;
  const r = (x, y, w, h, fill, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
  const c = (x, y, rad, fill) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}"/>`;
  const e = (x, y, rx, ry, fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
  const p = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
  const l = (d, stroke, width = 2) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  const lit = (shape) => shape + shape.replace(/fill="[^"]*"/, 'fill="url(#dkShine)"'); // объём: блик сверху, тень снизу
  const each = (list, f) => list.map(f).join('');
  const grad = (id, stops, x2 = 0) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="1">${each(stops, ([o, col, a = 1]) => `<stop offset="${o}" stop-color="${col}" stop-opacity="${a}"/>`)}</linearGradient>`;
  const DEFS = '<svg class="dk-defs" aria-hidden="true"><defs>'
    + grad('dkShine', [[0, '#fff', .4], [.5, '#fff', 0], [1, '#000', .28]], 1)
    + grad('dkDay', [[0, '#6fb7ee'], [1, '#dcf1fd']]) + grad('dkNight', [[0, '#0d1230'], [1, '#33407a']])
    + grad('dkSunset', [[0, '#5b3f86'], [.45, '#e8658a'], [1, '#ffc46b']]) + grad('dkRain', [[0, '#56667a'], [1, '#a8b4c2']])
    + grad('dkSnow', [[0, '#8ea6c8'], [1, '#e3ebf6']]) + grad('dkForest', [[0, '#8fc6e8'], [1, '#f4e9c8']])
    + '</defs></svg>';

  /* виды из окна */
  const sky = (id) => r(0, 0, 100, 100, `url(#${id})`);
  const scene = (body) => svg(100, 100, body, 'xMidYMid slice');
  const cloud = (x, y, fill) => e(x, y, 13, 6, fill) + c(x - 3, y - 4, 7, fill) + c(x + 6, y - 2, 5, fill);
  const fir = (x, y, h, fill, snow) => p(`M${x} ${y - h}l${h * .36} ${h}h-${h * .72}z`, fill) + (snow ? p(`M${x} ${y - h}l${h * .14} ${h * .4}l-${h * .14}-${h * .1}l-${h * .14} ${h * .1}z`, '#fff') : '');
  const roofs = (wall, roof, glow) => r(0, 80, 100, 20, wall) + p('M0 80L14 68L28 80zM24 84V72h22v12zM44 72L58 60L72 72zM47 72h22v10H47zM72 80L86 70L100 80z', roof)
    + r(60, 63, 4, 8, roof) + each([[6, 85], [16, 85], [30, 76], [38, 76], [52, 76], [62, 76], [80, 86], [90, 86], [34, 90], [56, 90]], ([x, y], i) => r(x, y, 5, 6, i % 3 ? glow : '#0003'));
  const falling = (cls, step, one) => { let out = ''; for (let y = -2 * step, row = 0; y <= 100 + step; y += step, row++) for (let x = 6; x < 100; x += 16) out += one(x + (x * 7 % 9) - (row % 2 ? 0 : 5), y + (x % 5) * 2); return `<g class="${cls}">${out}</g>`; };
  const stars = [[12, 14], [28, 30], [38, 10], [52, 24], [90, 14], [8, 42], [66, 44], [93, 40], [44, 46], [22, 54], [80, 54], [58, 8]];
  const VIEW = {
    day: scene(sky('dkDay') + c(74, 24, 15, '#fff3a866') + c(74, 24, 9, '#ffd93b') + `<g class="dk-drift">${cloud(24, 22, '#fff') + cloud(58, 42, '#ffffffd9')}</g>`
      + p('M0 70Q25 54 52 70T100 64V100H0z', '#8ccf6a') + p('M0 84Q35 70 66 84T100 80V100H0z', '#5fae4c')
      + lit(r(58, 66, 22, 18, '#f6e3b4')) + lit(p('M55 68L69 55L83 68z', '#c9503f')) + r(62, 71, 6, 6, '#7cc3ea') + r(72, 73, 5, 11, '#8a5a30')
      + r(22, 66, 5, 20, '#7a4c28') + lit(c(24, 62, 11, '#3f9145')) + lit(c(16, 68, 8, '#4ca352')) + lit(c(33, 68, 8, '#368a3d'))),
    night: scene(sky('dkNight') + each(stars, ([x, y], i) => `<g${i % 2 ? ' class="dk-twinkle"' : ''}>${c(x, y, i % 3 ? 1 : 1.6, '#fff')}</g>`)
      + c(73, 25, 17, '#fff6c01f') + p('M70 12a14 14 0 1 0 15 20a12 12 0 0 1-15-20z', '#fff2b8') + roofs('#141830', '#1f2547', '#ffd468')),
    sunset: scene(sky('dkSunset') + c(52, 68, 24, '#ffd27a55') + c(52, 68, 15, '#ffe08a') + `<g class="dk-drift">${e(26, 30, 18, 4, '#ff9fae99') + e(70, 44, 20, 3.5, '#ffd0a099')}</g>`
      + l('M62 22q4-4 8 0q4-4 8 0M78 34q3-3 6 0q3-3 6 0', '#3a2147', 1.4) + r(0, 68, 100, 32, '#6a3d76') + l('M38 74h28M44 80h18M34 87h16M56 93h14M10 78h12M76 84h14', '#ffcf7d', 1.8)
      + p('M14 82h22l-5 7H19z', '#2c1838') + p('M24 60v20H14zM26 66l9 14h-9z', '#3a2147')),
    rain: scene(sky('dkRain') + cloud(22, 18, '#47536a') + cloud(48, 14, '#56627a') + cloud(78, 22, '#404b60') + roofs('#4a5568', '#5d6a7e', '#f7d98b')
      + falling('dk-rain', 20, (x, y) => l(`M${x} ${y}l-2 7`, '#dbeafecc', 1))),
    snow: scene(sky('dkSnow') + p('M0 66Q30 48 62 68T100 62V100H0z', '#dfe8f5') + fir(16, 74, 30, '#2f5d4e', true) + fir(32, 70, 20, '#3b6d5c', true) + fir(88, 76, 34, '#2b5446', true)
      + p('M0 82Q30 70 60 82T100 80V100H0z', '#fff') + lit(r(52, 68, 20, 15, '#b9764a')) + p('M49 70L62 57L75 70z', '#fff') + r(56, 72, 6, 6, '#ffd468')
      + falling('dk-snow', 25, (x, y) => c(x, y, x % 3 ? 1.3 : 2, '#fff'))),
    forest: scene(sky('dkForest') + c(20, 20, 8, '#fff0b0') + `<g class="dk-drift">${cloud(70, 18, '#fff')}</g>`
      + lit(p('M-10 72L28 28L66 72z', '#7d8db0')) + lit(p('M34 74L72 34L110 74z', '#66789e')) + p('M28 28l10 12l-6-2l-4 4l-4-4l-6 2zM72 34l10 11l-6-2l-4 4l-4-4l-6 2z', '#fff')
      + each([4, 16, 27, 39, 62, 74, 86, 97], (x, i) => fir(x, 78 + i % 2 * 3, 20 + i % 3 * 4, '#3d7a52')) + r(0, 78, 100, 22, '#6cb4d8') + l('M20 86h18M58 92h22M46 83h10', '#fff9', 1.5)
      + p('M0 82Q14 80 24 100H0zM100 82Q84 82 74 100h26z', '#2f6b3f') + fir(8, 96, 26, '#245238') + fir(92, 98, 30, '#245238')),
  };

  /* коврики: лежат на полу, поэтому тянутся по ширине */
  const rug = (body) => svg(200, 60, e(100, 33, 98, 27, '#0002') + body, 'none');
  const oval = (rx, ry, fill) => e(100, 30, rx, ry, fill);
  const mat = (fill) => r(10, 6, 180, 48, fill, 5);
  const fringe = (col) => l(each([10, 17, 24, 31, 38, 45, 52], (y) => `M10 ${y}H2M190 ${y}h8`), col, 1.6);
  const RUG = {
    red: rug(oval(96, 27, '#f2c230') + oval(89, 23, '#a8362f') + oval(62, 15, '#c4493c') + oval(30, 7, '#a8362f') + lit(oval(96, 27, '#0000'))),
    rings: rug(each([['#1f4e8c', 96], ['#e8f1fb', 82], ['#3d7bc4', 68], ['#e8f1fb', 52], ['#2f66ab', 38], ['#a9cdf0', 20]], ([f, x]) => oval(x, x * .28, f)) + lit(oval(96, 27, '#0000'))),
    stripes: rug(mat('#f4ead6') + each(['#d9534a', '#f0a13a', '#4f9d69', '#3f78c0', '#8b5fb8'], (f, i) => r(22 + i * 34, 6, 20, 48, f)) + fringe('#f4ead6') + lit(mat('#0000'))),
    check: rug(mat('#eaf4e4') + each([0, 1, 2, 3, 4, 5, 6, 7, 8], (i) => r(10 + i * 20, 6, 10, 48, '#3f8f5a80')) + each([0, 1, 2], (i) => r(10, 6 + i * 19, 180, 10, '#3f8f5a80')) + fringe('#3f8f5a') + lit(mat('#0000'))),
    persian: rug(mat('#7d1f2b') + r(18, 11, 164, 38, '#e6c46a', 3) + r(23, 15, 154, 30, '#23365f', 2) + p('M100 16L150 30L100 44L50 30z', '#a8362f') + p('M100 21L128 30L100 39L72 30z', '#e6c46a') + e(100, 30, 12, 5, '#23365f')
      + each([[34, 21], [166, 21], [34, 39], [166, 39]], ([x, y]) => e(x, y, 7, 3.5, '#e6c46a')) + fringe('#efe2bf') + lit(mat('#0000'))),
    paw: rug(oval(96, 27, '#7a4fa3') + oval(88, 23, '#b993dd') + e(100, 39, 27, 11, '#fff') + each([[62, 25], [85, 15], [115, 15], [138, 25]], ([x, y]) => e(x, y, 11, 7, '#fff')) + lit(oval(96, 27, '#0000'))),
    star: rug(lit(p('M100 1L126 19L192 21L142 36L164 58L100 47L36 58L58 36L8 21L74 19z', '#f6c445')) + p('M100 13L114 25L146 27L122 35L132 47L100 41L68 47L78 35L54 27L86 25z', '#ffe18a')),
    fish: rug(lit(p('M16 30Q60-6 128 16Q150 24 160 26L196 4Q186 30 196 56L160 34Q150 38 128 44Q60 66 16 30z', '#2fa6a0')) + c(44, 24, 5, '#fff') + c(43, 24, 2.5, '#123') + l('M70 12q14 18 0 36M96 14q14 16 0 32M122 18q10 12 0 24', '#bdeeea', 3)),
    none: '',
  };

  /* украшения на стене */
  const art = (body) => svg(100, 80, body);
  const frame = (x, y, w, h, inside, wood = '#a86f32') => lit(r(x, y, w, h, wood, 2)) + r(x + 4, y + 4, w - 8, h - 8, '#fbf6ea') + inside;
  const nail = (x, y, to) => l(`M${x - to} 10L${x} ${y}L${x + to} 10`, '#6b5a48', .8) + c(x, y, 1.8, '#555');
  const face = (x, y, k, fur) => p(`M${x - 14 * k} ${y}L${x - 12 * k} ${y - 17 * k}L${x - 2 * k} ${y - 10 * k}h${4 * k}L${x + 12 * k} ${y - 17 * k}L${x + 14 * k} ${y}z`, fur) + e(x, y, 15 * k, 12 * k, fur)
    + e(x - 6 * k, y - 2 * k, 2.6 * k, 3.4 * k, '#222') + e(x + 6 * k, y - 2 * k, 2.6 * k, 3.4 * k, '#222') + p(`M${x - 2 * k} ${y + 3 * k}h${4 * k}l${-2 * k} ${2.5 * k}z`, '#e2798a')
    + l(`M${x - 8 * k} ${y + 4 * k}h${-10 * k}M${x + 8 * k} ${y + 4 * k}h${10 * k}`, '#0006', .8);
  const clock = () => {
    const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60;
    const hand = (deg, sec, len, w, col) => `<g transform="rotate(${deg} 50 40)"><g class="dk-hand" style="animation-duration:${sec}s">${l(`M50 40V${40 - len}`, col, w)}</g></g>`;
    return art(lit(c(50, 40, 37, '#8a5a30')) + c(50, 40, 31, '#fdf8ec') + l('M50 12v5M50 63v5M22 40h5M73 40h5M64 16l-2 3M36 16l2 3M74 26l-3 2M26 26l3 2M74 54l-3-2M26 54l3-2M64 64l-2-3M36 64l2-3', '#5a4632', 1.6)
      + hand(h * 30, 43200, 16, 3.6, '#2b2b33') + hand(m * 6, 3600, 24, 2.4, '#2b2b33') + hand(s * 6, 60, 27, 1, '#d23b3b') + c(50, 40, 2.8, '#d23b3b'));
  };
  const bulbs = ['#ff5d5d', '#ffc53d', '#4fd17a', '#4f9bff', '#d77bff'];
  const ART = {
    none: '',
    painting: art(nail(50, 3, 18) + frame(8, 10, 84, 66, r(14, 16, 72, 54, 'url(#dkDay)') + c(68, 30, 7, '#ffd93b') + p('M14 70V52L34 34L54 58L66 46L86 66v4z', '#5d8f78') + p('M14 70V60Q40 50 62 62T86 62v8z', '#3f8f4c'), '#d4a23c')),
    portrait: art(nail(50, 3, 14) + lit(e(50, 43, 31, 36, '#d4a23c')) + e(50, 43, 26, 31, '#7a2f3b') + face(50, 45, 1.15, '#e89a4a') + p('M38 66q12 8 24 0l4 4q-16 8-32 0z', '#2f66ab') + c(50, 71, 3, '#ffd93b')),
    clock: '',
    posters: art(lit(r(8, 8, 40, 62, '#23365f', 2)) + c(28, 30, 11, '#ffc53d') + p('M12 62L24 44L32 54L38 47L44 62z', '#e8658a') + r(14, 65, 28, 2, '#fff') + lit(r(54, 14, 38, 58, '#f2b33c', 2)) + face(73, 44, .9, '#33303c') + r(60, 62, 26, 3, '#7d1f2b') + c(28, 8, 2.5, '#d23b3b') + c(73, 14, 2.5, '#2563eb')),
    photos: art(frame(4, 14, 34, 40, face(21, 37, .55, '#8a8f9c')) + frame(42, 4, 30, 32, p('M46 32l8-12l6 8l4-4l4 8z', '#4f9d69') + c(64, 14, 3, '#ffc53d'), '#444a5a') + frame(62, 40, 34, 30, p('M79 62q-14-9-8-15q5-4 8 2q3-6 8-2q6 6-8 15z', '#e2556a')) + frame(28, 58, 28, 20, l('M34 70q8-8 16 0', '#3f78c0', 3), '#d4a23c')),
    garland: svg(400, 34, l('M0 3Q50 28 100 5Q150 30 200 5Q250 30 300 5Q350 28 400 3', '#3f5a3a', 1.5) + each([20, 45, 72, 120, 148, 176, 222, 250, 278, 322, 350, 378], (x, i) => {
      const t = (x % 100) / 100, y = 4 + 48 * t * (1 - t);
      return `<g class="dk-twinkle" style="animation-delay:-${i % 4 * .6}s">${c(x, y + 9, 10, bulbs[i % 5] + '40')}</g>` + r(x - 2.5, y, 5, 5, '#444', 1) + lit(e(x, y + 10, 4.5, 6.5, bulbs[i % 5]));
    }), 'xMidYMin meet'),
    mirror: art(lit(e(50, 40, 29, 38, '#c9973a')) + e(50, 40, 24, 33, 'url(#dkSnow)') + l('M36 32q3-14 14-20M38 46l3 8', '#fff', 3) + c(50, 3, 3, '#e6c46a') + c(50, 77, 3, '#e6c46a')),
    pennant: art(nail(50, 4, 36) + r(10, 10, 80, 5, '#8a5a30', 2.5) + lit(p('M22 15h56v44L50 76L22 59z', '#2563eb')) + l('M27 15v41l23 14l23-14V15', '#ffc53d', 2.5) + face(50, 42, .9, '#fff')),
  };

  /* полка и то, что на ней */
  const BOARD = e(50, 58, 46, 3, '#0001') + p('M14 49h6v13zM86 49h-6v13z', '#59391f') + lit(r(2, 44, 96, 7, '#8a5a30', 2)) + r(4, 45, 92, 1.5, '#fff5');
  const shelf = (body) => svg(100, 64, BOARD + body);
  const DECOR = {
    books: shelf(each([[10, 30, 8, '#d9534a'], [19, 34, 7, '#3f78c0'], [27, 26, 9, '#4f9d69'], [37, 32, 6, '#f0a13a'], [44, 28, 8, '#8b5fb8']], ([x, h, w, f]) => lit(r(x, 44 - h, w, h, f, 1)) + r(x + 1, 48 - h, w - 2, 2, '#ffe9a8'))
      + `<g transform="rotate(-18 60 44)">${lit(r(56, 16, 7, 28, '#2fa6a0', 1))}</g>` + lit(r(72, 37, 20, 7, '#a8362f', 1)) + lit(r(74, 31, 17, 6, '#23365f', 1))),
    plant: shelf(l('M30 34q-12 2-14 20q-1 6 3 9', '#3f8f4c', 1.6) + each([[18, 46], [15, 55], [20, 62]], ([x, y]) => e(x, y, 4, 2.6, '#4ca352')) + each([[32, 20, -35], [44, 12, 5], [56, 21, 40], [38, 24, -10], [51, 26, 20]], ([x, y, a]) => `<g transform="rotate(${a} ${x} ${y})">${lit(e(x, y, 6, 12, '#3f9145'))}</g>`)
      + lit(p('M30 28h28l-4 16H34z', '#c8663f')) + lit(r(28, 26, 32, 5, '#d97a4f', 1.5)) + lit(c(78, 37, 7, '#7cc3ea'))),
    vase: shelf(l('M50 26L36 10M50 26V6M50 26l15-14', '#3f8f4c', 1.6) + each([[36, 10, '#e8658a'], [50, 7, '#ffc53d'], [65, 12, '#8b5fb8']], ([x, y, f]) => each([[0, -4.5], [4.5, -1], [3, 4], [-3, 4], [-4.5, -1]], ([a, b]) => c(x + a, y + b, 3.4, f)) + c(x, y, 2.6, '#fff3c4'))
      + lit(p('M44 22h12l-2 5q9 6 5 17H41q-4-11 5-17z', '#3f78c0')) + l('M43 35h14', '#fff8', 2)),
    cup: shelf(lit(p('M36 8h28v8q0 12-14 14q-14-2-14-14z', '#f2c230')) + l('M36 12h-7q0 11 11 12M64 12h7q0 11-11 12', '#d9a520', 3) + r(47, 29, 6, 8, '#d9a520') + lit(r(39, 36, 22, 8, '#6e4a2a', 1)) + p('M50 11l2 4l4 .5l-3 3l1 4l-4-2l-4 2l1-4l-3-3l4-.5z', '#fff') + lit(c(80, 38, 6, '#d9534a'))),
    fish: shelf(lit(p('M24 16h52q10 14 0 28H24q-10-14 0-28z', '#9bd8ee')) + l('M26 20h48', '#fff', 1.5) + r(28, 39, 44, 4, '#d9b98a', 2) + l('M33 40q-4-8 1-16M66 40q5-7 0-13', '#3f9145', 2) + p('M44 30q8-9 18 0q-10 9-18 0l-7 5v-10z', '#f08a2e') + c(57, 28.5, 1.4, '#222') + c(66, 24, 1.6, '#fff') + c(63, 19, 1, '#fff')),
    candles: shelf(each([[24, 22, '#f4ead6'], [46, 30, '#e8a0b4'], [68, 16, '#b993dd']], ([x, h, f]) => `<g class="dk-twinkle">${c(x + 5, 37 - h, 9, '#ffc53d40')}</g>` + lit(r(x, 44 - h, 10, h, f, 2)) + p(`M${x + 5} ${31 - h}q6 8 0 11q-6-3 0-11z`, '#ff9d2e') + c(x + 5, 39 - h, 1.6, '#fff3a8'))),
    none: '',
  };

  /* мебель и игрушки: стоят у стены справа, позади лотка */
  const furn = (body) => svg(100, 130, e(50, 125, 40, 5, '#0003') + body, 'xMidYMax meet');
  const yarn = (x, y, rad, f) => lit(c(x, y, rad, f)) + l(`M${x - rad * .8} ${y - rad * .4}q${rad} ${rad * .1} ${rad * 1.3} ${rad * 1.1}M${x - rad * .5} ${y + rad * .7}q${rad * .2}-${rad} ${rad * 1.2}-${rad * 1.4}M${x - rad * .9} ${y + rad * .2}q${rad} 0 ${rad} ${rad * .7}`, '#fff8', 1.5);
  const FURN = {
    none: '',
    post: furn(lit(r(16, 112, 68, 12, '#8b5fb8', 4)) + lit(r(40, 24, 20, 90, '#d9b98a', 3)) + l(each([34, 44, 54, 64, 74, 84, 94, 104], (y) => `M41 ${y}l18-5`), '#a5825a') + lit(r(20, 16, 60, 11, '#8b5fb8', 5)) + l('M72 27v22', '#666', 1) + yarn(72, 56, 8, '#e8584d')),
    bed: furn(lit(e(50, 104, 46, 21, '#3f78c0')) + e(50, 101, 33, 12, '#2c588f') + lit(e(50, 105, 31, 10, '#f4ead6')) + l('M10 108q40 26 80 0', '#a9cdf0', 2)),
    lamp: furn(c(50, 30, 44, '#ffe08a2e') + lit(e(50, 122, 22, 5, '#555a66')) + lit(r(47, 36, 6, 86, '#8b909c', 2)) + lit(p('M32 8h36l14 36H18z', '#f6c870')) + l('M20 43h60', '#c98f2e', 3) + l('M64 44v14', '#8b909c', 1) + c(64, 60, 2.5, '#c98f2e')),
    plant: furn(each([[30, 52, -45], [70, 50, 45], [50, 24, 0], [34, 30, -25], [67, 29, 28], [42, 62, -20], [62, 64, 22]], ([x, y, a]) => `<g transform="rotate(${a} ${x} ${y})">${lit(e(x, y, 11, 22, '#3f9145'))}${l(`M${x} ${y - 16}v34`, '#2c6b32', 1)}</g>`)
      + l('M50 92V50', '#6b4a2a', 3) + lit(p('M28 90h44l-7 34H35z', '#c8663f')) + lit(r(25, 86, 50, 9, '#d97a4f', 3))),
    yarn: furn(yarn(30, 90, 15, '#e8658a') + yarn(66, 86, 17, '#4f9d69') + lit(p('M12 92h76l-8 32H20z', '#b9854a')) + l('M16 103h68M19 113h62M32 93l3 30M50 93v30M68 93l-3 30', '#8a5a30', 2) + lit(r(9, 89, 82, 8, '#d09c5e', 4)) + yarn(82, 116, 9, '#f0a13a') + l('M75 121q-20 8-40 3', '#f0a13a', 1.5)),
  };

  // ключ → [заголовок, блок в комнате (стены и пол — сама комната), картинки, названия]; первое название в списке не значит «по умолчанию»
  const GROUPS = {
    wall: ['Стены', null, null, { beige: 'Бежевые', mint: 'Мятные', blue: 'Голубые', pink: 'Розовые', dark: 'Тёмные', brick: 'Кирпич' }],
    floor: ['Пол', null, null, { wood: 'Доски', parquet: 'Тёмный паркет', tiles: 'Кафель', carpet: 'Ковролин' }],
    view: ['Вид из окна', '.dk-window', VIEW, { day: 'Солнечный день', night: 'Лунная ночь', sunset: 'Закат', rain: 'Дождь', snow: 'Снегопад', forest: 'Лес и горы' }],
    rug: ['Коврик', '.dk-rug', RUG, { red: 'Красный', rings: 'Синие круги', stripes: 'Полосатый', check: 'Клетчатый', persian: 'Восточный', paw: 'Лапка', star: 'Звезда', fish: 'Рыбка', none: 'Без коврика' }],
    art: ['Украшение на стене', '.dk-art', ART, { none: 'Без украшения', painting: 'Картина', portrait: 'Портрет кота', clock: 'Часы', posters: 'Постеры', photos: 'Фотографии', garland: 'Гирлянда', mirror: 'Зеркало', pennant: 'Вымпел' }],
    decor: ['Полка', '.dk-shelf', DECOR, { books: 'Книги', plant: 'Цветок', vase: 'Ваза', cup: 'Кубок', fish: 'Аквариум', candles: 'Свечи', none: 'Без полки' }],
    furn: ['Мебель и игрушки', '.dk-furn', FURN, { none: 'Без мебели', post: 'Когтеточка', bed: 'Лежанка', lamp: 'Торшер', plant: 'Фикус', yarn: 'Клубки' }],
  };
  const BASE = { wall: 'beige', floor: 'wood', view: 'day', rug: 'red', art: 'none', decor: 'books', furn: 'none' };
  const load = () => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (err) { /* нет доступа или мусор — как по умолчанию */ }
    return Object.fromEntries(Object.entries(BASE).map(([k, def]) => [k, s && Object.hasOwn(GROUPS[k][3], s[k]) ? s[k] : def]));
  };
  // «Новый дизайн» (не «Старая графика»): обстановка — картинками из /art/v3/domik/
  const newArt = () => document.documentElement.dataset.ui === 'v3' && !((window.CasualUtil && window.CasualUtil.art) || {}).old;
  const image = (path, x, y, w, h, par = 'xMidYMax meet') => `<image href="/art/v3/domik/${path}.webp" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${par}"/>`;
  function newPic(kind, v) {
    if (kind === 'view') return svg(100, 100, image(`view/${v}`, 0, 0, 100, 100, 'xMidYMid slice'), 'xMidYMid slice');
    if (kind === 'rug') return svg(100, 80, image(`rug/${v}`, 0, 0, 100, 80, 'none'), 'none'); // коврик лежит на полу: плющится по месту
    if (kind === 'furn') return svg(100, 80, image(`furn/${v}`, 0, 0, 100, 80));
    if (kind === 'decor') return svg(100, 80, image(`decor/${v}`, 14, 2, 72, 48) + image('decor/shelf', 0, 46, 100, 34, 'xMidYMin meet'));
    if (v === 'garland') return svg(480, 76, [0, 160, 320].map((x) => image('art/garland', x, 0, 160, 76)).join(''));
    if (v !== 'clock') return art(image(`art/${v}`, 2, 0, 96, 80, 'xMidYMid meet'));
    // часы идут по-настоящему: стрелки поверх картинки
    const d = new Date(), sec = d.getSeconds(), m = d.getMinutes() + sec / 60, h = d.getHours() % 12 + m / 60;
    const hand = (deg, dur, len, w, col) => `<g transform="rotate(${deg} 50 44)"><g class="dk-hand" style="animation-duration:${dur}s;transform-origin:50px 44px">${l(`M50 44V${44 - len}`, col, w)}</g></g>`;
    return art(image('art/clock', 2, 0, 96, 80, 'xMidYMid meet') + hand(h * 30, 43200, 11, 3, '#2b2b33') + hand(m * 6, 3600, 17, 2, '#2b2b33') + hand(sec * 6, 60, 19, 1, '#d23b3b') + c(50, 44, 2.2, '#d23b3b'));
  }
  const pic = (kind, v) => (v !== 'none' && newArt() ? newPic(kind, v) : kind === 'art' && v === 'clock' ? clock() : GROUPS[kind][2][v]);
  let state = load();
  const shown = {};
  let box = null;

  // что сменилось — перерисовать и «уронить» на место (как вещи кота); при первом показе без анимации
  function apply() {
    Object.entries(state).forEach(([kind, v]) => {
      if (shown[kind] === v) return;
      const first = shown[kind] === undefined, sel = GROUPS[kind][1], el = sel ? room.querySelector(sel) : room;
      shown[kind] = v;
      if (sel) { el.innerHTML = pic(kind, v); el.dataset.v = v; } else el.dataset[kind] = v;
      if (first) return;
      el.classList.remove('dk-swap'); void el.offsetWidth; el.classList.add('dk-swap');
    });
    if (box) box.querySelectorAll('[data-room]').forEach((b) => b.setAttribute('aria-pressed', state[b.dataset.room] === b.dataset.v));
  }
  const mini = (kind, v) => {
    const sel = GROUPS[kind][1];
    return `<span class="dk-mini" data-${sel ? 'kind' : kind}="${sel ? kind : v}">${sel ? pic(kind, v) : ''}</span>`;
  };
  function tiles() {
    box = document.getElementById('dkCustom');
    box.insertAdjacentHTML('beforeend', Object.entries(GROUPS).map(([kind, [title, , , names]], i) => `<details name="dk-custom"${i ? '' : ' open'}><summary>${title}</summary><div class="dk-row">${
      Object.entries(names).map(([v, name]) => `<button type="button" class="dk-item" data-room="${kind}" data-v="${v}">${mini(kind, v)}<b>${name}</b><small><span class="dk-on">Выбрано</span><span class="dk-wear">Выбрать</span></small></button>`).join('')}</div></details>`).join(''));
    apply();
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-room]');
      if (!b) return;
      state[b.dataset.room] = b.dataset.v;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { /* не сохранится — останется до перезагрузки */ }
      apply();
    });
  }

  room.insertAdjacentHTML('beforebegin', DEFS);
  apply();
  document.addEventListener('DOMContentLoaded', tiles);
  // сменили вид интерфейса — перерисовать обстановку и плитки
  document.addEventListener('casualhub:ui', () => {
    Object.keys(shown).forEach((k) => delete shown[k]);
    apply();
    if (box) box.querySelectorAll('[data-room]').forEach((b) => {
      const kind = b.dataset.room, mini = b.querySelector('.dk-mini');
      if (GROUPS[kind][1]) mini.innerHTML = pic(kind, b.dataset.v);
    });
  });
  addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === null) { state = load(); apply(); } });
})();
