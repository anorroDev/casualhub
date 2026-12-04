// Игры Казуала: «Во весь экран» (/games/full.js) и музыка (/games/sound.js) без браузера — заглушки DOM, Fullscreen API и
// Web Audio. Полный экран: вход и выход, пауза игры при выходе, фокус, ушедший из блока игры; музыка: только после жеста,
// тишина на паузе, в фоновой вкладке, при громкости 0 и выключенном «Звуке», таймер не остаётся.
// node --test tests/games-full.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

function classes() {
  const set = new Set();
  return { set, add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c), toggle(c, on) { if (on) set.add(c); else set.delete(c); } };
}

// страница с full.js: api — есть ли у браузера Fullscreen API; hang — браузер не отвечает на запрос вовсе (WebView в
// приложениях: обещание не выполняется и не отклоняется); timer — свои часы вместо setTimeout
function fullPage({ api = true, hang = false, timer = setTimeout } = {}) {
  const doc = {}, win = {}, calls = { request: 0, exit: 0, events: [] };
  const node = (inStage) => ({ nodeType: 1, inStage, classList: classes(), closest: () => null, getAttribute: () => null });
  const stage = node(true);
  stage.contains = (x) => !!(x && x.inStage);
  const D = {
    documentElement: { nodeType: 1, classList: classes() }, body: { nodeType: 1 }, head: { appendChild() {} },
    fullscreenEnabled: api, fullscreenElement: null,
    getElementById: () => null, createElement: () => ({}), querySelectorAll: () => [],
    addEventListener(type, f) { (doc[type] || (doc[type] = [])).push(f); },
    dispatchEvent(e) { calls.events.push(e.detail.on); },
    exitFullscreen() { calls.exit++; return Promise.resolve(); },
  };
  if (api) stage.requestFullscreen = () => { calls.request++; return hang ? new Promise(() => {}) : Promise.resolve(); };
  const ctx = {
    document: D, innerHeight: 800, setTimeout: timer, clearTimeout, getComputedStyle: () => ({}),
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    addEventListener(type, f) { (win[type] || (win[type] = [])).push(f); },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('games/full.js'), ctx);
  const fire = (on, type, e = {}) => (on[type] || []).forEach((f) => f(e));
  const browser = (el) => { D.fullscreenElement = el; fire(doc, 'fullscreenchange'); }; // браузер вошёл в полный экран или вышел
  return { F: ctx.CasualFull, D, stage, calls, node, browser, focusin: (target) => fire(doc, 'focusin', { target }),
    key: (key, target) => { const e = { key, target, defaultPrevented: false, preventDefault() {}, stopPropagation() {} }; fire(win, 'keydown', e); } };
}

test('во весь экран: Fullscreen API — вход, выход по Esc браузера ставит игру на паузу', () => {
  const P = fullPage();
  let paused = 0;
  P.F.mount({ stage: P.stage, onExit: () => paused++ });
  P.F.toggle();
  assert.equal(P.calls.request, 1);
  assert.equal(P.F.on(), false, 'пока браузер не ответил — не развёрнуто');
  P.browser(P.stage);
  assert.equal(P.F.on(), true);
  assert.ok(P.stage.classList.contains('cf-on'));
  assert.ok(!P.D.documentElement.classList.contains('cf-lock'), 'страницу запирает только разворот на окно');
  P.browser(null); // Esc: браузер вышел сам
  assert.equal(P.F.on(), false);
  assert.ok(!P.stage.classList.contains('cf-on'));
  assert.equal(paused, 1);
  assert.deepEqual(P.calls.events, [true, false]);
});

test('во весь экран: фокус ушёл из блока игры (Tab к странице под ним, окно поверх) — выходим, а не остаёмся с невидимым фокусом', () => {
  const P = fullPage();
  let paused = 0;
  P.F.mount({ stage: P.stage, onExit: () => paused++ });
  // на странице (не во весь экран) фокус ходит где угодно
  P.focusin(P.node(false));
  assert.equal(P.calls.exit, 0);
  P.F.toggle();
  P.browser(P.stage);
  // внутри блока игры и на <body> — остаёмся
  P.focusin(P.node(true));
  P.focusin(P.D.body);
  assert.equal(P.calls.exit, 0);
  // ссылка страницы под игрой
  P.focusin(P.node(false));
  assert.equal(P.calls.exit, 1);
  P.browser(null);
  assert.equal(P.F.on(), false);
  assert.equal(paused, 1);
});

test('во весь экран: без Fullscreen API (iPhone) — разворот на окно, Esc и кнопка выходят с паузой', () => {
  const P = fullPage({ api: false });
  let paused = 0;
  P.F.mount({ stage: P.stage, onExit: () => paused++ });
  P.F.toggle();
  assert.equal(P.F.on(), true);
  assert.ok(P.stage.classList.contains('cf-on'));
  assert.ok(P.D.documentElement.classList.contains('cf-lock'));
  // окно поверх разворота видно: фокус в нём режим не закрывает, Esc — ему
  P.focusin(P.node(false));
  P.key('Escape', P.node(false));
  assert.equal(P.F.on(), true);
  P.key('Escape', P.D.body);
  assert.equal(P.F.on(), false);
  assert.ok(!P.D.documentElement.classList.contains('cf-lock'));
  assert.equal(paused, 1);
  P.F.toggle(); P.F.toggle();
  assert.equal(P.F.on(), false);
  assert.equal(paused, 2);
});

test('во весь экран: браузер не отвечает на запрос (WebView в приложениях) — через пару секунд разворот на окно, а не мёртвая кнопка', () => {
  const later = [];
  const P = fullPage({ hang: true, timer: (f, ms) => later.push({ f, ms }) });
  let paused = 0;
  P.F.mount({ stage: P.stage, onExit: () => paused++ });
  P.F.toggle();
  assert.equal(P.calls.request, 1);
  assert.equal(P.F.on(), false, 'пока ждём браузер — не развёрнуто');
  const spare = later.find((t) => t.ms >= 1500);
  assert.ok(spare, 'есть запасной таймер');
  assert.ok(spare.ms <= 3000, 'ждать дольше трёх секунд — человек решит, что кнопка сломана');
  spare.f();
  assert.equal(P.F.on(), true);
  assert.ok(P.stage.classList.contains('cf-on'));
  assert.ok(P.D.documentElement.classList.contains('cf-lock'));
  // браузер всё же развернул позже — режим настоящий, страница под ним не заперта
  P.browser(P.stage);
  assert.equal(P.F.on(), true);
  assert.ok(!P.D.documentElement.classList.contains('cf-lock'));
  P.browser(null);
  assert.equal(P.F.on(), false);
  assert.equal(paused, 1);
});

test('во весь экран: браузер ответил вовремя — запасной таймер ничего не трогает', () => {
  const later = [];
  const P = fullPage({ timer: (f, ms) => later.push({ f, ms }) });
  P.F.mount({ stage: P.stage });
  P.F.toggle();
  P.browser(P.stage);
  later.forEach((t) => t.f());
  assert.equal(P.F.on(), true);
  assert.ok(!P.D.documentElement.classList.contains('cf-lock'), 'настоящий полный экран не подменяется разворотом');
  assert.deepEqual(P.calls.events, [true]);
});

// ---------- музыка ----------
function soundPage(store = {}) {
  const doc = {}, win = {}, data = { ...store };
  const timers = new Map(); let tid = 0;
  const A = { made: 0, resumed: 0, state: 'running', nodes: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, cancelAndHoldAtTime() {} });
  const mk = () => { A.nodes++; return { gain: param(), frequency: param(), detune: param(), Q: param(), connect() {}, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {} }; };
  class AC {
    constructor() { A.made++; this.currentTime = 0; this.sampleRate = 100; this.destination = {}; }
    get state() { return A.state; }
    resume() { A.resumed++; A.state = 'running'; return Promise.resolve(); }
    createGain() { return mk(); } createOscillator() { return mk(); } createBiquadFilter() { return mk(); } createBufferSource() { return mk(); }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    createPeriodicWave() { return {}; }
  }
  const D = { hidden: false, readyState: 'complete', querySelector: () => null, head: { appendChild() {} },
    addEventListener(type, f) { (doc[type] || (doc[type] = [])).push(f); } };
  const ctx = {
    document: D, location: { pathname: '/games/catch/' }, AudioContext: AC, Float32Array, Date, Math, JSON,
    localStorage: { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } },
    addEventListener(type, f) { (win[type] || (win[type] = [])).push(f); },
    setTimeout: (f, ms) => { timers.set(++tid, { f, ms, every: false }); return tid; },
    setInterval: (f, ms) => { timers.set(++tid, { f, ms, every: true }); return tid; },
    clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('games/sound.js'), ctx);
  const fire = (on, type, e = {}) => (on[type] || []).forEach((f) => f(e));
  const ticking = () => [...timers.values()].filter((t) => t.every).length; // идёт ли планировщик нот
  // затихание кончилось: сработали разовые таймеры
  const settle = () => { for (const [id, t] of [...timers]) if (!t.every) { timers.delete(id); t.f(); } };
  return { S: ctx.CasualSound, A, data, D, ticking, settle, timers,
    gesture: () => fire(win, 'pointerdown'), hide: (h) => { D.hidden = h; fire(doc, 'visibilitychange'); },
    storage: (key) => fire(win, 'storage', { key }) };
}

test('музыка: до первого жеста только ждёт, с жестом начинает; пауза и итог глушат, таймер не остаётся', () => {
  const P = soundPage();
  P.S.bgm(true);
  assert.equal(P.A.made, 0, 'до жеста звук не открывается');
  assert.equal(P.ticking(), 0);
  P.gesture();
  assert.equal(P.A.made, 1);
  assert.equal(P.ticking(), 1);
  // много пауз подряд — планировщик один, после затихания таймеров нет
  for (let i = 0; i < 20; i++) { P.S.bgm(false); assert.equal(P.ticking(), 0); P.S.bgm(true); assert.equal(P.ticking(), 1); }
  for (let i = 0; i < 20; i++) { P.S.bgm(false); P.settle(); P.S.bgm(true); assert.equal(P.ticking(), 1); }
  P.S.bgm(false);
  P.settle();
  assert.equal(P.timers.size, 0);
  assert.equal(P.A.made, 1, 'контекст звука один на страницу');
});

test('музыка: фоновая вкладка, громкость 0 и выключенный «Звук» — тишина; вернулось — играет дальше', () => {
  const P = soundPage();
  P.gesture();
  P.S.bgm(true);
  assert.equal(P.ticking(), 1);
  P.hide(true);
  assert.equal(P.ticking(), 0);
  P.hide(false);
  assert.equal(P.ticking(), 1);
  P.S.setVol('music', 0);
  assert.equal(P.ticking(), 0);
  assert.equal(JSON.parse(P.data['casualhub.volume.v1']).music, 0);
  P.S.setVol('music', 60);
  assert.equal(P.ticking(), 1);
  assert.ok(!('casualhub.volume.v1' in P.data), 'громкость по умолчанию ключа не оставляет');
  P.S.set(false);
  assert.equal(P.ticking(), 0);
  assert.equal(P.data['casualhub.sound.v1'], '0');
  P.S.set(true);
  assert.equal(P.ticking(), 1);
  // звук выключили в другой вкладке
  P.data['casualhub.sound.v1'] = '0';
  P.storage('casualhub.sound.v1');
  assert.equal(P.ticking(), 0);
});

test('музыка: браузер усыпил звук, пока вкладка была в фоне, — с возвращением музыка будит его сама', () => {
  const P = soundPage();
  P.gesture();
  P.S.bgm(true);
  P.hide(true);
  P.settle();
  P.A.state = 'interrupted';
  const was = P.A.resumed;
  P.hide(false);
  assert.equal(P.ticking(), 1);
  assert.equal(P.A.resumed, was + 1);
});

test('музыка: испорченная громкость в хранилище — значения по умолчанию, вне 0–100 — в границы', () => {
  assert.deepEqual({ ...soundPage({ 'casualhub.volume.v1': '{oops' }).S.vol() }, { music: 60, sfx: 100 });
  assert.deepEqual({ ...soundPage({ 'casualhub.volume.v1': '{"music":"x","sfx":null}' }).S.vol() }, { music: 60, sfx: 100 });
  assert.deepEqual({ ...soundPage({ 'casualhub.volume.v1': '{"music":250,"sfx":-5}' }).S.vol() }, { music: 100, sfx: 0 });
});
