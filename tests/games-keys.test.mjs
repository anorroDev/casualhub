// Игры Казуала на странице: клавиши, фокус и пауза — то, что у игр общее и легко теряется в одной из них.
// Настоящие games/<игра>/app.js без браузера (заглушки DOM, холста, хранилища и таймеров; внутренности игры — через
// строчку в конце скрипта, только здесь): зажатая клавиша (автоповтор) не начинает новую игру мимо итога и не тратит
// попытку задачи дня; пауза не отбирает фокус у окна, открытого поверх игры, а клавиши в таком окне игру не трогают.
// node --test tests/games-keys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// страница игры: files — скрипты до app.js, expose — что отдать тесту из app.js
async function page(game, files, expose, store = {}) {
  const fire = (on, type, e) => (on[type] || []).forEach((f) => f(e));
  const stage = { contains: (x) => !!(x && x.inStage) };
  const btn = { focused: 0, disabled: false, focus() { this.focused++; }, inStage: true };
  const el = () => {
    const on = {};
    return { inStage: true, on, innerHTML: '', textContent: '', hidden: false, disabled: false, style: {}, dataset: {}, title: '', width: 0, height: 0, tabIndex: 0,
      firstElementChild: { textContent: '' }, parentElement: { hidden: false },
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {},
      addEventListener(type, f) { (on[type] || (on[type] = [])).push(f); },
      querySelector: (sel) => (sel === '.btn.primary' ? btn : null), querySelectorAll: () => [], focus() {}, scrollIntoView() {}, contains: () => false,
      closest: (sel) => (sel === '.cg-stage' ? stage : null), appendChild() {},
      getBoundingClientRect: () => ({ top: 0, bottom: 100, left: 0, right: 160, width: 160, height: 100 }),
      getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }) };
  };
  const els = new Map(), timers = [], win = {}, doc = {}, clock = { t: 0 };
  // сеть: net.api(method, path) → ответ сервера (или обещание); без него запросы не отвечают
  const net = { api: null };
  const data = { ...store };
  const NOW = Date.UTC(2026, 11, 2, 12);
  class FakeDate extends Date { static now() { return NOW; } }
  const body = el(), root = el();
  const ctx = {
    console, Promise, Intl, Set, Map, Uint8ClampedArray, Uint32Array, Float32Array, Int32Array, Uint8Array, Date: FakeDate,
    document: { getElementById: (id) => (id === 'cd-style' ? null : (els.has(id) || els.set(id, el()), els.get(id))), createElement: el, querySelectorAll: () => [],
      addEventListener(type, f) { (doc[type] || (doc[type] = [])).push(f); }, head: el(), body, documentElement: root, hidden: false, activeElement: null, visibilityState: 'visible' },
    localStorage: { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } },
    getComputedStyle: () => ({ color: 'rgb(10,20,30)' }), MutationObserver: class { observe() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener(type, f) { (win[type] || (win[type] = [])).push(f); },
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout() {}, performance: { now: () => clock.t },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, innerHeight: 800, innerWidth: 1200, devicePixelRatio: 1,
    fetch: (url, o) => (net.api ? Promise.resolve(net.api(o.method, String(url).replace(/^\/api/, ''))).then((d) => ({ ok: true, status: 200, json: async () => d })) : new Promise(() => {})),
    CasualVasyan: { pixels: () => ({ w: 2, h: 2, px: [['#ffffff', null], [null, '#ffffff']] }), own: () => false },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(src(f), ctx);
  const app = src(`games/${game}/app.js`);
  assert.match(app, /\}\)\(\);\s*$/);
  vm.runInContext(app.replace(/\}\)\(\);\s*$/, `window.__T = ${expose}; })();`), ctx);
  await new Promise((r) => setImmediate(r)); // запуск страницы ждёт загрузки котика
  timers.length = 0;
  const key = (code, o = {}) => {
    const e = { code, key: o.key || code, repeat: !!o.repeat, target: o.target || body, prevented: false, preventDefault() { this.prevented = true; } };
    fire(win, 'keydown', e);
    return e;
  };
  return { T: ctx.__T, key, btn, body, data, clock, net, document: ctx.document, id: (k) => els.get(k),
    blur: () => fire(win, 'blur', {}), focusin: (target) => fire(doc, 'focusin', { target }),
    timers: () => { const run = timers.splice(0); run.forEach((f) => f()); } };
}
// окно поверх игры (друзья, «Что нового», меню ☰): не в поле игры
const foreign = () => ({ inStage: false, dataset: {}, closest: () => null });

const GAMES = [
  { game: 'arena', files: ['games/pix.js', 'games/arena/rules.js'], expose: '{ g, start: begin, end: () => finish("dead") }' },
  { game: 'tygydyk', files: ['games/pix.js', 'games/tygydyk/rules.js', 'games/diff.js'], expose: '{ g, start, end }' },
  { game: 'night', files: ['games/pix.js', 'games/night/maps.js', 'games/diff.js'], expose: '{ g, start }' },
];

for (const G of GAMES) {
  test(`${G.game}: пауза не отбирает фокус у окна поверх игры, а клавиши в нём игру не продолжают`, async () => {
    const P = await page(G.game, G.files, G.expose);
    P.T.start();
    assert.equal(P.T.g.state, 'play');
    // фокус ушёл в окно друзей — пауза; «Продолжить» фокус к себе не тянет
    const win = foreign();
    P.document.activeElement = win;
    P.focusin(win);
    assert.equal(P.T.g.state, 'pause', 'фокус ушёл из игры — пауза');
    P.timers();
    assert.equal(P.btn.focused, 0, 'фокус остался в окне поверх игры');
    // пробел и Enter в этом окне — ему, игра стоит
    P.key('Space', { target: win });
    P.key('Enter', { target: win });
    assert.equal(P.T.g.state, 'pause', 'клавиши в окне игру не продолжают');
    // а в самой игре — продолжают
    P.key('Space');
    assert.equal(P.T.g.state, 'play');
    // окно браузера потеряло фокус, фокус на странице — в игре: «Продолжить» в фокусе, как раньше
    P.document.activeElement = P.body;
    P.blur();
    assert.equal(P.T.g.state, 'pause');
    P.timers();
    assert.equal(P.btn.focused, 1, 'фокус в игре — кнопка паузы его получает');
  });
}

test('зажатый P не мигает паузой и продолжением', async () => {
  for (const G of GAMES) {
    const P = await page(G.game, G.files, G.expose);
    P.T.start();
    P.key('KeyP');
    assert.equal(P.T.g.state, 'pause', G.game);
    P.key('KeyP', { repeat: true });
    assert.equal(P.T.g.state, 'pause', G.game + ': автоповтор не продолжает');
    P.key('KeyP');
    assert.equal(P.T.g.state, 'play', G.game);
    P.key('KeyP', { repeat: true });
    assert.equal(P.T.g.state, 'play', G.game + ': автоповтор не ставит на паузу');
  }
});

test('зажатые пробел или Enter не начинают новую игру мимо итога (Арена, Тыгыдык)', async () => {
  for (const G of GAMES.filter((x) => x.game !== 'night')) {
    const P = await page(G.game, G.files, G.expose);
    P.T.start();
    P.T.end();
    assert.equal(P.T.g.state, 'over', G.game);
    P.clock.t = 5000; // защита от случайного нажатия сразу после конца уже прошла
    for (const c of ['Enter', 'Space']) {
      P.key(c, { repeat: true });
      assert.equal(P.T.g.state, 'over', `${G.game}: автоповтор ${c} — итог на месте`);
    }
    P.key('Enter');
    assert.equal(P.T.g.state, 'play', G.game + ': отдельное нажатие начинает новую');
  }
});

test('Арена: ответ сохранения прошлого забега не пишет в итог следующего', async () => {
  const user = { 'ocenshik.user.v1': JSON.stringify({ id: 'u_1' }), 'casualhub.tokens.v1': JSON.stringify({ u_1: 'tok' }) };
  const P = await page('arena', GAMES[0].files, GAMES[0].expose, user);
  // сервер: start отвечает сразу, score первого забега — когда отпустим, второго — не отвечает
  const top = { all: { best: 0, wins: 0 }, today: { best: 0, games: 1 }, board: [], friends: 0 };
  let release = null, scores = 0, runs = 0;
  P.net.api = (method, path) => {
    if (path === '/games/arena/start') return { run: 'r' + (++runs) };
    if (path === '/games/arena/score') { scores++; return scores === 1 ? new Promise((r) => { release = () => r({ ...top, xp: 7 }); }) : new Promise(() => {}); }
    return top;
  };
  const status = () => P.id('arStatus');
  P.T.start();
  P.T.end();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.equal(scores, 1, 'счёт первого забега ушёл');
  assert.match(status().innerHTML, /Сохраняю/);
  // новый забег кончился раньше, чем пришёл ответ про первый
  P.T.start();
  P.T.end();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.equal(scores, 2);
  release();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.match(status().innerHTML, /Сохраняю/, 'в итоге второго забега — его сохранение, а не «Сохранено +7» первого');
});

test('Логика Васяна: зажатая R не пускает Васяна снова — вторая попытка задачи дня не тратится', async () => {
  const P = await page('logic', ['games/pix.js', 'games/logic/engine.js', 'games/logic/levels.js', 'games/diff.js'], '{ g, tick, runBtn }');
  const { g } = P.T;
  assert.equal(g.tab, 'day');
  P.key('KeyR', { key: 'r' });
  assert.ok(g.run, 'Васян пошёл');
  assert.equal(g.guestTries, 1);
  for (let i = 0; i < 400 && g.run; i++) P.T.tick(1);
  assert.equal(g.run, null, 'дошёл до конца');
  P.key('KeyR', { key: 'r', repeat: true });
  assert.equal(g.run, null, 'автоповтор не пускает снова');
  assert.equal(g.guestTries, 1, 'попытка одна');
  // зажатый Enter на кнопке «Пустить Васяна» тоже не «нажимает» её раз за разом
  const e = { key: 'Enter', repeat: true, prevented: false, preventDefault() { this.prevented = true; } };
  (P.T.runBtn.on.keydown || []).forEach((f) => f(e));
  assert.equal(e.prevented, true, 'автоповтор Enter на кнопке отменён');
  // отдельное нажатие — новая попытка
  P.key('KeyR', { key: 'r' });
  assert.ok(g.run);
  assert.equal(g.guestTries, 2);
});
