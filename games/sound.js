/* Казуал Хаб: звук и музыка мини-игр (/games/<игра>/). Всё — синтез в браузере (Web Audio), без звуковых файлов.
   CasualSound:
   - play(имя, высота) — короткие пиксельные «бипы» в тон играм: tap (кнопка, ход), skip, good (верно), coin (поймал еду;
     высота — по ценности), bad (мимо, удар), tick (последние секунды хода), lose (проиграл), win (победа, рекорд);
   - bgm(true | false) — фоновая музыка: true, пока идёт игра, false — пауза, итог, конец. Трек — по адресу страницы
     (/games/<id>/ → TRACKS[id], на другой странице — общий hub): у каждой игры своя короткая зацикленная мелодия (мелодия и
     бас, у бодрых — барабаны; каждый второй круг мелодия бывает октавой ниже, каждый четвёртый — отдыхает), в «Не-Васяне» —
     не мелодия, а тихий тревожный гул (amb). Затихает и нарастает плавно (~0,5 с); в фоновой вкладке молчит, вернулись —
     играет дальше, если игра всё ещё просит; после тишины дольше 15 с — с начала круга;
   - on() / set(вкл) — общий выключатель всего звука (кнопка «Звук»; выключен — casualhub.sound.v1 = '0', на всех играх);
   - vol() → { music, sfx } (0–100) и setVol('music' | 'sfx', n) — громкость: ползунки «Музыка» и «Звуки» рядом с кнопкой,
     casualhub.volume.v1 — JSON { music, sfx } (у значения по умолчанию — музыка 60, звуки 100 — ключа нет). На слух —
     квадрат доли (ползунок ощущается ровно); 0 — тишина: звуков нет вовсе, музыка не играет. Двигают ползунок музыки —
     она звучит ещё пару секунд, даже если игра стоит: слышно, что выбрал.
   Кнопка и ползунки — под описанием игры (.masthead .lede). Звук начинается только после первого нажатия или клавиши на
   странице (так требуют браузеры): до него bgm(true) только запоминается, и музыка начнётся с первым жестом. Выключатель
   и громкость, сменённые в другой вкладке, действуют и здесь (storage). Музыку ставит планировщик с запасом: ноты — на
   ~0,25 с вперёд по часам звука, таймер идёт, только пока она звучит; узлы нот отключаются, как только нота кончилась. */
(() => {
  const KEY = 'casualhub.sound.v1', VKEY = 'casualhub.volume.v1';
  const DEF = { music: 60, sfx: 100 };
  let on = true;
  try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}
  const pct100 = (x, d) => (typeof x === 'number' && isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : d);
  function readVol() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(VKEY) || 'null'); } catch (e) {}
    return { music: pct100(v && v.music, DEF.music), sfx: pct100(v && v.sfx, DEF.sfx) };
  }
  let vol = readVol();
  const level = (v) => (v / 100) * (v / 100);

  // ноты подряд: [частота, длительность в секундах, форма волны, громкость]
  const SND = {
    tap: [[880, 0.04, 'square', 0.025]],
    skip: [[520, 0.06, 'triangle', 0.07], [390, 0.09, 'triangle', 0.07]],
    good: [[660, 0.07, 'square', 0.035], [990, 0.11, 'square', 0.035]],
    coin: [[988, 0.05, 'square', 0.03], [1319, 0.1, 'square', 0.03]],
    bad: [[196, 0.1, 'sawtooth', 0.045], [147, 0.17, 'sawtooth', 0.045]],
    tick: [[1400, 0.025, 'square', 0.02]],
    lose: [[392, 0.13, 'triangle', 0.08], [330, 0.13, 'triangle', 0.08], [247, 0.32, 'triangle', 0.08]],
    win: [[523, 0.09, 'square', 0.035], [659, 0.09, 'square', 0.035], [784, 0.09, 'square', 0.035], [1047, 0.26, 'square', 0.04]],
    // казино: символ упал, взорвался, ударила молния, большой выигрыш
    fall: [[220, 0.05, 'triangle', 0.09]],
    pop: [[523, 0.05, 'triangle', 0.09], [784, 0.05, 'triangle', 0.09], [1175, 0.1, 'sine', 0.06]],
    zap: [[1760, 0.03, 'sawtooth', 0.04], [330, 0.05, 'square', 0.04], [1319, 0.04, 'sawtooth', 0.035], [110, 0.2, 'sawtooth', 0.05]],
    fanfare: [[523, 0.11, 'square', 0.035], [523, 0.07, 'square', 0.035], [659, 0.11, 'square', 0.035], [784, 0.18, 'square', 0.04], [659, 0.09, 'square', 0.035], [1047, 0.45, 'square', 0.045]],
  };

  // ---------- контекст и общие узлы громкости: звуки и музыка ----------
  let ctx = null, dead = false, sfxBus = null, musBus = null;
  function ensure() {
    if (ctx) return true;
    if (dead) return false;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { dead = true; return false; }
      ctx = new AC();
      sfxBus = ctx.createGain(); sfxBus.gain.value = level(vol.sfx); sfxBus.connect(ctx.destination);
      musBus = ctx.createGain(); musBus.gain.value = level(vol.music); musBus.connect(ctx.destination);
      return true;
    } catch (e) { ctx = null; dead = true; return false; }
  }
  const wake = () => { if (ctx && ctx.state !== 'running') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } };
  function gains() {
    if (!ctx) return;
    try { const t = ctx.currentTime; sfxBus.gain.setTargetAtTime(level(vol.sfx), t, 0.015); musBus.gain.setTargetAtTime(level(vol.music), t, 0.03); } catch (e) {}
  }
  // узлы отыгравшей ноты — прочь из графа
  const drop = (...ns) => () => { for (const n of ns) { try { n.disconnect(); } catch (e) {} } };
  // снять расписание параметра, оставив его там, где он сейчас (затухание повернули назад)
  function hold(p, t) {
    try {
      if (p.cancelAndHoldAtTime) { p.cancelAndHoldAtTime(t); return; }
      const v = p.value;
      p.cancelScheduledValues(t);
      p.setValueAtTime(v, t);
    } catch (e) {}
  }

  function play(name, pitch = 1) {
    const notes = SND[name];
    if (!on || !notes || !vol.sfx || document.hidden || !ensure()) return;
    try {
      wake();
      let t = ctx.currentTime + 0.01;
      for (const [f, d, type, v] of notes) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        g.gain.value = 0; // до первого события расписания громкость узла — 1: без этого бывает щелчок в начале
        o.type = type;
        o.frequency.setValueAtTime(f * pitch, t);
        // мягкие края: без щелчков в начале и в конце ноты
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(v, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g);
        g.connect(sfxBus);
        o.onended = drop(o, g);
        o.start(t);
        o.stop(t + d + 0.02);
        t += d * 0.9;
      }
    } catch (e) {}
  }

  // ---------- музыка: треки ----------
  // Трек: bpm, div — шагов на долю (2 — восьмые), voices — голоса (первый — мелодия): w — форма волны (p25, p12 — пиксельный
  // «пульс» с узкой долей, как у старых приставок), v — громкость пика (до ползунка), gate — какую часть длины нота звучит,
  // sus и dec — уровень и скорость спада после атаки; s — такты: «C5» — нота, «-» тянет прошлую, «.» — пауза. drums — такт
  // ударных: k — бочка, s — малый, h — хэт, t — тиканье. alt — на сколько полутонов сдвинуть мелодию каждый второй круг,
  // rest — каждый rest-й круг мелодия отдыхает. Музыка тише звуков игры: пики 0,02–0,07, да ещё ползунок (60 % — 0,36).
  const TRACKS = {
    // «Васянская рыбалка» — весёлая: до мажор, арпеджио вверх и сбег вниз
    catch: { bpm: 136, div: 2, drums: 'khshkhsh', alt: -12, rest: 4, voices: [
      { w: 'p25', v: 0.042, gate: 0.78, sus: 0.55, dec: 0.08, s: ['C5 E5 G5 E5 C6 . G5 .', 'A4 C5 E5 C5 A5 . E5 .', 'F4 A4 C5 A4 F5 . A5 .', 'G5 F5 E5 D5 C5 . B4 .'] },
      { w: 'triangle', v: 0.07, gate: 0.6, sus: 0.8, dec: 0.15, s: ['C3 . G2 . C3 . G2 .', 'A2 . E2 . A2 . E2 .', 'F2 . C3 . F2 . C3 .', 'G2 . D3 . G2 . B2 .'] },
    ] },
    // «Тыгыдык» — прыгучая: фа мажор, бас скачет через октаву, мелодия — прыжками
    tygydyk: { bpm: 150, div: 2, drums: 'k.skk.s.', rest: 4, voices: [
      { w: 'p25', v: 0.04, gate: 0.6, sus: 0.45, dec: 0.07, s: ['F5 . A5 C6 . A5 F5 .', 'D5 . F5 A5 . F5 D5 .', 'D5 . F5 Bb5 . A5 G5 F5', 'E5 . G5 C6 . Bb5 G5 E5'] },
      { w: 'triangle', v: 0.07, gate: 0.45, sus: 0.7, dec: 0.1, s: ['F2 F3 F2 F3 F2 F3 F2 F3', 'D2 D3 D2 D3 D2 D3 D2 D3', 'Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2', 'C2 C3 C2 C3 C2 C3 C2 C3'] },
    ] },
    // «Васян Арена» — бодрая и быстрая: ля минор, гонящий бас, ми мажор в конце круга
    arena: { bpm: 164, div: 2, drums: 'khshkksh', rest: 4, voices: [
      { w: 'square', v: 0.032, gate: 0.85, sus: 0.6, dec: 0.09, s: ['A4 . C5 . E5 . A5 G5', 'F5 . E5 . C5 . A4 .', 'G4 . B4 . D5 . G5 F5', 'E5 . G#5 . B5 . G#5 E5'] },
      { w: 'p25', v: 0.034, gate: 0.55, sus: 0.6, dec: 0.08, s: ['A2 A2 A3 A2 A2 A2 A3 A2', 'F2 F2 F3 F2 F2 F2 F3 F2', 'G2 G2 G3 G2 G2 G2 G3 G2', 'E2 E2 E3 E2 E2 E2 G#2 B2'] },
    ] },
    // «Огуречная оборона» — бодрая, маршем: ре минор, до, си-бемоль, ля
    cukes: { bpm: 152, div: 2, drums: 'k.s.kks.', alt: -12, voices: [
      { w: 'p12', v: 0.04, gate: 0.7, sus: 0.5, dec: 0.08, s: ['A4 A4 D5 . A4 A4 F5 .', 'G4 G4 C5 . G4 G4 E5 .', 'F4 F4 Bb4 . D5 . F5 .', 'E5 . A4 . C#5 . E5 .'] },
      { w: 'triangle', v: 0.07, gate: 0.5, sus: 0.75, dec: 0.12, s: ['D3 . D3 D3 A2 . D3 .', 'C3 . C3 C3 G2 . C3 .', 'Bb2 . Bb2 Bb2 F2 . Bb2 .', 'A2 . A2 A2 E2 . C#3 .'] },
    ] },
    // «Казуалстоун» — зловещая, не пиксельная: гул на ре, низкие струнные и хор (ми-бемоль и соль-диез против ре минора),
    // дальний колокол и удары большого барабана, как сердце
    duel: { bpm: 60, div: 2, drone: [73.42, 73.9], drums: 'b..b............', voices: [
      { w: 'strings', v: 0.026, gate: 1, s: ['D3 - - - - - - -', 'Bb2 - - - - - - -', 'G2 - - - - - - -', 'A2 - - - - - - -', 'D3 - - - - - - -', 'F3 - - - - - - -', 'Eb3 - - - - - - -', 'A2 - - - C#3 - - -'] },
      { w: 'choir', v: 0.017, gate: 1, s: ['. . . . A3 - - -', 'F4 - - - - - - -', 'D4 - - - - - - -', 'C#4 - - - - - - -', '. . . . F4 - - -', 'G#3 - - - - - - -', 'G4 - - - - - - -', 'E4 - - - - - - -'] },
      { w: 'bell', v: 0.03, gate: 1, s: ['D4 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'G#4 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . . . . .'] },
    ] },
    // «Змейка с Васяном» — вкрадчивая: ми минор, ровный пульс
    snake: { bpm: 132, div: 2, drums: 'k.h.k.hh', voices: [
      { w: 'p25', v: 0.036, gate: 0.65, sus: 0.5, dec: 0.08, s: ['E5 . G5 . B4 . D5 .', 'C5 . E5 . G4 . B4 .', 'A4 . C5 . E5 . D5 .', 'B4 . D#5 . F#5 . B4 .'] },
      { w: 'triangle', v: 0.07, gate: 0.5, sus: 0.75, dec: 0.12, s: ['E3 . E3 E3 . E3 . .', 'C3 . C3 C3 . C3 . .', 'A2 . A2 A2 . A2 . .', 'B2 . B2 B2 . B2 . .'] },
    ] },
    // «Затопленный подвал» — сырой и тревожный: ре минор, капли и глухой бас
    cellar: { bpm: 100, div: 2, drums: 'b...h...b..hh...', voices: [
      { w: 'p12', v: 0.03, gate: 0.4, sus: 0.5, dec: 0.1, s: ['D5 . . A4 . F5 . .', 'Bb4 . . F4 . D5 . .', 'G4 . . D5 . Bb4 . .', 'A4 . . C#5 . E5 . .'] },
      { w: 'triangle', v: 0.07, gate: 0.6, sus: 0.75, dec: 0.14, s: ['D3 . D3 . . D3 F3 .', 'Bb2 . Bb2 . . Bb2 D3 .', 'G2 . G2 . . G2 Bb2 .', 'A2 . A2 . . A2 C#3 .'] },
    ] },
    // Подвал, 2 этаж — затопленная оранжерея: ми дорийский, прыгучий бас и шорох
    cellar2: { bpm: 112, div: 2, drums: 'k.hh.khh', voices: [
      { w: 'p25', v: 0.028, gate: 0.65, sus: 0.5, dec: 0.08, s: ['E5 . G5 . B5 . A5 .', '. . C#5 . E5 . . .', 'D5 . F#5 . A5 . G5 .', '. . B4 . D5 . . .', 'C5 . E5 . G5 . F#5 .', '. . A4 . C#5 . E5 .', 'B4 . D#5 . F#5 . A5 .', 'G5 F#5 E5 . . . . .'] },
      { w: 'triangle', v: 0.07, gate: 0.5, sus: 0.75, dec: 0.12, s: ['E3 . . B2 . E3 . .', 'A2 . . E3 . A2 . .', 'D3 . . A2 . D3 . .', 'G2 . . D3 . G2 . .', 'C3 . . G2 . C3 . .', 'A2 . . E3 . A2 . .', 'B2 . . F#2 . B2 . .', 'E3 . . B2 . E2 . .'] },
      { w: 'p12', v: 0.012, gate: 0.3, sus: 0.4, dec: 0.06, s: ['. . B4 . . . B4 .', '. . C#5 . . . C#5 .', '. . A4 . . . A4 .', '. . B4 . . . B4 .', '. . G4 . . . G4 .', '. . A4 . . . A4 .', '. . F#4 . . . F#4 .', '. . G4 . . . . .'] },
    ] },
    // Подвал, 3 этаж — старое хранилище: до минор, хор, колокол и редкий большой барабан
    cellar3: { bpm: 88, div: 2, drums: 'b.......b.....h.', voices: [
      { w: 'triangle', v: 0.05, gate: 0.92, sus: 0.75, dec: 0.22, s: ['C5 - - - D#5 - D5 -', 'C5 - - - G4 - - -', 'G#4 - - - C5 - D#5 -', 'D5 - - - - - . .', 'F5 - - - D#5 - D5 -', 'D#5 - - - C5 - - -', 'D5 - - - B4 - G4 -', 'C5 - - - - - . .'] },
      { w: 'strings', v: 0.022, gate: 1, s: ['C3 - - - - - - -', 'G#2 - - - - - - -', 'F2 - - - - - - -', 'G2 - - - - - - -', 'F2 - - - - - - -', 'G#2 - - - - - - -', 'G2 - - - - - - -', 'C3 - - - - - - -'] },
      { w: 'bell', v: 0.02, gate: 1, s: ['C4 . . . . . . .', '. . . . . . . .', '. . . . G4 . . .', '. . . . . . . .', 'C4 . . . . . . .', '. . . . . . . .', '. . . . D4 . . .', '. . . . . . . .'] },
      { w: 'p12', v: 0.01, gate: 0.35, sus: 0.4, dec: 0.08, s: ['. . G4 . . D#4 . .', '. . G4 . . D#4 . .', '. . F4 . . C4 . .', '. . G4 . . D4 . .', '. . F4 . . C4 . .', '. . G#4 . . D#4 . .', '. . G4 . . D4 . .', '. . G4 . . . . .'] },
    ] },
    // Сундук-пожиратель: крадётся полутонами и хватает
    'cellar-mimic': { bpm: 148, div: 2, drums: 'k.s.kks.', voices: [
      { w: 'square', v: 0.03, gate: 0.65, sus: 0.5, dec: 0.08, s: ['A4 . A#4 . A4 . G#4 .', 'A4 . C5 . E5 . . .', 'A4 . A#4 . A4 . G#4 .', 'F5 E5 D#5 E5 . . . .', 'D5 . D#5 . D5 . C#5 .', 'D5 . F5 . A5 . . .', 'B4 . C5 . D5 . D#5 .', 'E5 . . E5 E5 . . .'] },
      { w: 'p25', v: 0.032, gate: 0.5, sus: 0.6, dec: 0.08, s: ['A2 A2 A3 A2 A2 A2 A3 A2', 'A2 A2 A3 A2 A2 A2 A3 A2', 'A2 A2 A3 A2 A2 A2 A3 A2', 'F2 F2 F3 F2 F2 F2 F3 F2', 'D2 D2 D3 D2 D2 D2 D3 D2', 'D2 D2 D3 D2 D2 D2 D3 D2', 'B1 B1 B2 B1 B1 B1 B2 B1', 'E2 E2 E3 E2 E2 E2 E3 E2'] },
    ] },
    // Стиральный монстр: соль минор, крутящееся арпеджио, как барабан машинки
    'cellar-washer': { bpm: 160, div: 2, drums: 'khkhkskh', voices: [
      { w: 'p25', v: 0.03, gate: 0.5, sus: 0.5, dec: 0.07, s: ['G4 A#4 D5 G5 D5 A#4 G4 A#4', 'G4 C5 D#5 G5 D#5 C5 G4 C5', 'F4 A#4 D5 F5 D5 A#4 F4 A#4', 'F#4 A4 D5 F#5 D5 A4 F#4 A4', 'G4 A#4 D5 G5 A#5 G5 D5 A#4', 'D#4 G4 A#4 D#5 G5 D#5 A#4 G4', 'C4 D#4 G4 C5 D#5 C5 G4 D#4', 'D4 F#4 A4 C5 D5 F#5 A5 F#5'] },
      { w: 'triangle', v: 0.07, gate: 0.5, sus: 0.75, dec: 0.12, s: ['G2 . D3 . G2 . D3 .', 'C3 . G2 . C3 . G2 .', 'A#2 . F2 . A#2 . F2 .', 'D3 . A2 . D3 . A2 .', 'G2 . D3 . G2 . D3 .', 'D#2 . A#2 . D#2 . A#2 .', 'C3 . G2 . C3 . G2 .', 'D3 . A2 . D3 D3 D3 D3'] },
    ] },
    // Печной громила: ре фригийский, тяжёлая медь и молоты
    'cellar-boiler': { bpm: 126, div: 2, drums: 'b..bb.s.b..bbsss', voices: [
      { w: 'brass', v: 0.022, gate: 0.85, s: ['D4 - - . D4 . D#4 -', 'D4 - - . . . . .', 'F4 - - . F4 . D#4 -', 'D4 - - . . . . .', 'G4 - - . G4 . F4 -', 'D#4 - - . F4 - D#4 -', 'D4 . D#4 . F4 . G4 .', 'D4 - - - - - . .'] },
      { w: 'square', v: 0.03, gate: 0.55, sus: 0.65, dec: 0.1, s: ['D2 D2 . D2 . D2 D#2 .', 'D2 D2 . D2 . D2 C2 .', 'D2 D2 . D2 . D2 D#2 .', 'D2 D2 . D2 . A1 C2 .', 'G2 G2 . G2 . G2 F2 .', 'D#2 D#2 . D#2 . D#2 F2 .', 'D2 D2 D#2 D#2 F2 F2 G2 G2', 'D2 . D2 . D2 D2 D2 D2'] },
    ] },
    // Королева-мухоловка: фа-диез минор, вьётся и щёлкает
    'cellar-flytrap': { bpm: 144, div: 2, drums: 'k.hsk.hs', voices: [
      { w: 'p12', v: 0.034, gate: 0.65, sus: 0.5, dec: 0.08, s: ['F#5 . . C#5 . . A5 .', 'G#5 . F#5 . E5 . C#5 .', 'D5 . . A4 . . F#5 .', 'E#5 . . C#5 . G#5 . .', 'F#5 . . C#5 . . B5 .', 'A5 . G#5 . F#5 . E5 .', 'D5 E5 F#5 . G#5 . A5 .', 'G#5 . . E#5 . C#5 . .'] },
      { w: 'square', v: 0.014, gate: 0.3, sus: 0.4, dec: 0.05, s: ['. A4 . A4 . A4 . .', '. A4 . A4 . A4 . .', '. F#4 . F#4 . F#4 . .', '. G#4 . G#4 . G#4 . .', '. A4 . A4 . A4 . .', '. A4 . A4 . A4 . .', '. F#4 . F#4 . F#4 . .', '. G#4 . G#4 . G#4 . .'] },
      { w: 'triangle', v: 0.07, gate: 0.5, sus: 0.75, dec: 0.12, s: ['F#2 . . F#2 . . F#3 .', 'F#2 . . F#2 . . E2 .', 'D2 . . D2 . . D3 .', 'C#2 . . C#2 . . C#3 .', 'F#2 . . F#2 . . F#3 .', 'F#2 . . F#2 . . E2 .', 'D2 . . D2 . . D3 .', 'C#2 . . C#2 C#3 . C#2 .'] },
    ] },
    // Крысиный король: до минор, марш с медью и хором
    'cellar-king': { bpm: 152, div: 2, drums: 'k.s.k.ssk.s.ksss', voices: [
      { w: 'brass', v: 0.022, gate: 0.85, s: ['C4 . C4 C4 G4 - - -', 'G#4 . G4 F4 G4 - - -', 'C5 . C5 C5 D#5 - D5 -', 'C5 - B4 - G4 - - -', 'F4 . F4 F4 C5 - - -', 'D#4 . D#4 D#4 A#4 - - -', 'D4 . F4 . G#4 . B4 .', 'C5 - - - C5 . . .'] },
      { w: 'choir', v: 0.012, gate: 1, s: ['C4 - - - - - - -', 'F4 - - - D#4 - - -', 'D#4 - - - - - - -', 'D4 - - - - - - -', 'F4 - - - - - - -', 'D#4 - - - - - - -', 'D4 - - - - - - -', 'D#4 - - - - - - -'] },
      { w: 'square', v: 0.028, gate: 0.55, sus: 0.6, dec: 0.08, s: ['C2 C2 C3 C2 C2 C2 C3 C2', 'F2 F2 F3 F2 F2 F2 F3 F2', 'C2 C2 C3 C2 C2 C2 C3 C2', 'G2 G2 G3 G2 G2 G2 G3 G2', 'F2 F2 F3 F2 F2 F2 F3 F2', 'D#2 D#2 D#3 D#2 D#2 D#2 D#3 D#2', 'G2 G2 G3 G2 G2 G2 G3 G2', 'C2 C2 C3 C2 C2 C2 C3 C2'] },
    ] },
    // Шторный дракон: ми минор гармонический, быстрый полёт
    'cellar-dragon': { bpm: 172, div: 2, drums: 'kshskksh', voices: [
      { w: 'p25', v: 0.032, gate: 0.75, sus: 0.6, dec: 0.08, s: ['E5 - B4 E5 G5 - F#5 E5', 'D#5 - B4 D#5 F#5 - A5 F#5', 'G5 - E5 G5 B5 - A5 G5', 'F#5 E5 D#5 C5 B4 - - -', 'C5 - E5 A5 C6 - B5 A5', 'B5 - G5 E5 B4 - E5 G5', 'A5 G5 F#5 E5 D#5 F#5 A5 B5', 'E5 - - - E6 . . .'] },
      { w: 'strings', v: 0.018, gate: 1, s: ['E3 - - - - - - -', 'B2 - - - - - - -', 'E3 - - - - - - -', 'B2 - - - - - - -', 'A2 - - - - - - -', 'E3 - - - - - - -', 'B2 - - - - - - -', 'E3 - - - - - - -'] },
      { w: 'square', v: 0.028, gate: 0.5, sus: 0.6, dec: 0.07, s: ['E2 E2 E3 E2 E2 E2 E3 E2', 'B1 B1 B2 B1 B1 B1 B2 B1', 'E2 E2 E3 E2 E2 E2 E3 E2', 'B1 B1 B2 B1 B1 B1 B2 B1', 'A1 A1 A2 A1 A1 A1 A2 A1', 'E2 E2 E3 E2 E2 E2 E3 E2', 'B1 B1 B2 B1 B1 B1 B2 B1', 'E2 E2 E3 E2 E2 E2 E3 E2'] },
    ] },
    // «Васян-сапёр» — тихая и сосредоточенная: ля минор, редкие ноты, без барабанов
    mines: { bpm: 84, div: 2, voices: [
      { w: 'triangle', v: 0.05, gate: 0.9, sus: 0.7, dec: 0.22, s: ['A4 - - C5 - - E5 -', 'F4 - - A4 - - C5 -', 'G4 - - B4 - - D5 -', 'E4 - - G#4 - - B4 -'] },
      { w: 'p12', v: 0.022, gate: 0.4, sus: 0.5, dec: 0.1, s: ['A2 . . . E3 . . .', 'F2 . . . C3 . . .', 'G2 . . . D3 . . .', 'E2 . . . B2 . . .'] },
    ] },
    // «Выше или ниже» — с лёгким напряжением: ровный пульс баса, бас спускается по полутонам, мелодия «спрашивает»
    hilo: { bpm: 120, div: 2, drums: 'h.hhh.hh', voices: [
      { w: 'p12', v: 0.038, gate: 0.72, sus: 0.5, dec: 0.1, s: ['E5 . . F5 E5 . . .', 'C5 . . D5 C5 . B4 .', 'A4 . . C5 F5 . E5 .', 'D5 . . E5 G#4 . B4 .'] },
      { w: 'p25', v: 0.028, gate: 0.4, sus: 0.6, dec: 0.06, s: ['A2 A2 A2 A2 A2 A2 A2 A2', 'A2 A2 A2 A2 G#2 G#2 G#2 G#2', 'F2 F2 F2 F2 F2 F2 F2 F2', 'E2 E2 E2 E2 E2 E2 E2 E2'] },
    ] },
    // «Логика Васяна» — спокойная: соль мажор, протяжная мелодия над тихим арпеджио, без барабанов
    logic: { bpm: 92, div: 2, voices: [
      { w: 'triangle', v: 0.055, gate: 0.95, sus: 0.7, dec: 0.25, s: ['D5 - - - B4 - - -', 'E5 - D5 - B4 - - -', 'C5 - E5 - G5 - - -', 'F#5 - E5 - D5 - - -'] },
      { w: 'p25', v: 0.02, gate: 0.6, sus: 0.4, dec: 0.08, s: ['G4 B4 D5 B4 G4 B4 D5 B4', 'E4 G4 B4 G4 E4 G4 B4 G4', 'C4 E4 G4 E4 C4 E4 G4 E4', 'D4 F#4 A4 F#4 D4 F#4 A4 F#4'] },
      { w: 'triangle', v: 0.05, gate: 0.9, sus: 0.8, dec: 0.3, s: ['G2 - - - D3 - - -', 'E2 - - - B2 - - -', 'C3 - - - G2 - - -', 'D3 - - - A2 - - -'] },
    ] },
    // «Хронология» — спокойная, с тиканьем часов: ре мажор, бас спускается
    chrono: { bpm: 100, div: 2, drums: 't.t.t.t.', alt: -12, voices: [
      { w: 'p12', v: 0.036, gate: 0.5, sus: 0.4, dec: 0.07, s: ['A5 . F#5 . D5 . F#5 .', 'E5 . C#5 . A4 . C#5 .', 'D5 . B4 . F#4 . B4 .', 'G4 . B4 . D5 . C#5 .'] },
      { w: 'triangle', v: 0.06, gate: 0.92, sus: 0.8, dec: 0.3, s: ['D3 - - - A2 - - -', 'C#3 - - - A2 - - -', 'B2 - - - F#2 - - -', 'G2 - - - A2 - - -'] },
    ] },
    // «Угадай по пикселям» — спокойная, загадочная: ми минор, колокольчики над тянущимся басом
    pixel: { bpm: 88, div: 2, drums: '..h...h.', alt: -12, voices: [
      { w: 'triangle', v: 0.055, gate: 0.95, sus: 0, dec: 0.22, s: ['B5 . G5 . E5 . . .', 'C6 . G5 . E5 . . .', 'B5 . G5 . D5 . . .', 'A5 . F#5 . D5 . F#5 .'] },
      { w: 'p25', v: 0.02, gate: 0.97, sus: 0.7, dec: 0.3, s: ['E3 - - - B2 - - -', 'C3 - - - G2 - - -', 'G2 - - - D3 - - -', 'D3 - - - A2 - - -'] },
    ] },
    // «Не-Васян» — не мелодия: гул и редкие тихие ноты не в лад (amb, ниже)
    night: { amb: true },
    // «Казино»: вальяжный свинг в фа мажоре — электропиано, шагающий бас, щётки
    casino: { bpm: 104, div: 2, drums: 'k.hsh.hs', alt: -12, rest: 4, voices: [
      { w: 'p25', v: 0.034, gate: 0.6, sus: 0.45, dec: 0.12, s: ['A4 . C5 . E5 - D5 C5', 'D5 . . A4 . . F4 .', 'G4 . Bb4 . D5 - F5 E5', 'D5 . C5 . . . G4 .', 'A4 . C5 . E5 - G5 F5', 'F#5 . . D5 . . A4 .', 'Bb4 . D5 . F5 . E5 D5', 'C5 . . . . . . .'] },
      { w: 'triangle', v: 0.075, gate: 0.7, sus: 0.7, dec: 0.14, s: ['F2 . A2 . C3 . D3 .', 'D3 . C3 . A2 . F#2 .', 'G2 . Bb2 . D3 . E3 .', 'C3 . Bb2 . G2 . E2 .', 'F2 . A2 . C3 . Eb3 .', 'D3 . C3 . A2 . A2 .', 'Bb2 . D3 . F2 . G2 .', 'C3 . G2 . C3 . E2 .'] },
      { w: 'p12', v: 0.016, gate: 0.3, sus: 0.4, dec: 0.08, s: ['. . E4 . . . E4 .', '. . C4 . . . C4 .', '. . F4 . . . F4 .', '. . E4 . . . Bb3 .', '. . E4 . . . E4 .', '. . C4 . . . C4 .', '. . D4 . . . D4 .', '. . E4 . . . Bb3 .'] },
    ] },
    // «Гром Васяна»: олимпийская фанфара в ре мажоре — трубы в два голоса, струнные, литавры, колокола
    thunder: { bpm: 104, div: 2, drums: 'b..bb...b.b.bbbs', voices: [
      { w: 'brass', v: 0.034, gate: 0.9, s: ['D4 . D4 D4 A4 - - -', 'B4 . A4 G4 A4 - - -', 'D5 . D5 D5 C#5 - B4 -', 'A4 - - - - - . .', 'D4 . D4 D4 A4 - - -', 'B4 . C#5 D5 E5 - - -', 'F#5 - E5 D5 E5 . C#5 .', 'D5 - - - - - . .', 'F#5 - - D5 A5 - - -', 'G5 - F#5 E5 D5 - B4 -', 'G5 - - E5 B5 - - -', 'A5 - - - E5 - C#5 E5', 'F#5 - - D5 A5 - - -', 'B5 - A5 G5 F#5 - D5 -', 'E5 . F#5 G5 A5 - C#5 -', 'D6 - - - - - . .'] },
      { w: 'brass', v: 0.018, gate: 0.9, s: ['A3 . A3 A3 F#4 - - -', 'G4 . F#4 E4 F#4 - - -', 'F#4 . F#4 F#4 A4 - G4 -', 'E4 - - - - - . .', 'A3 . A3 A3 F#4 - - -', 'G4 . A4 B4 C#5 - - -', 'D5 - C#5 B4 A4 . A4 .', 'A4 - - - - - . .', 'A4 - - F#4 D5 - - -', 'D5 - - B4 B4 - G4 -', 'E5 - - B4 G5 - - -', 'E5 - - - C#5 - A4 C#5', 'D5 - - A4 F#5 - - -', 'G5 - F#5 E5 D5 - A4 -', 'C#5 . D5 E5 E5 - A4 -', 'F#5 - - - - - . .'] },
      { w: 'strings', v: 0.02, gate: 1, s: ['D3 - - - - - - -', 'G2 - - - - - - -', 'B2 - - - - - - -', 'A2 - - - - - - -', 'D3 - - - - - - -', 'E3 - - - - - - -', 'A2 - - - - - - -', 'D3 - - - - - - -', 'D3 - - - - - - -', 'G2 - - - - - - -', 'E3 - - - - - - -', 'A2 - - - - - - -', 'D3 - - - - - - -', 'G2 - - - - - - -', 'A2 - - - - - - -', 'D3 - - - - - - -'] },
      { w: 'triangle', v: 0.055, gate: 0.6, sus: 0.7, dec: 0.14, s: ['D2 . D2 D2 D2 . A1 .', 'G2 . G2 G2 G2 . D2 .', 'B1 . B1 B1 B1 . F#2 .', 'A1 . A1 A1 A1 . E2 .', 'D2 . D2 D2 D2 . A1 .', 'E2 . E2 E2 E2 . B1 .', 'A1 . A1 A1 A1 . E2 .', 'D2 . D2 D2 D2 . A1 .', 'D2 . D2 D2 D2 . A1 .', 'G2 . G2 G2 G2 . D2 .', 'E2 . E2 E2 E2 . B1 .', 'A1 . A1 A1 A1 . E2 .', 'D2 . D2 D2 D2 . A1 .', 'G2 . G2 G2 G2 . D2 .', 'A1 . A1 A1 A1 . E2 .', 'D2 . D2 D2 D2 . A1 .'] },
      { w: 'bell', v: 0.016, gate: 1, s: ['D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'D6 . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'D6 . . . A5 . . .'] },
    ] },
    // бесплатные спины «Грома»: та же фанфара быстрее — с бегущими арпеджио и чаще литавры
    bonus: { bpm: 132, div: 2, drums: 'bhshbbsh', voices: [
      { w: 'brass', v: 0.036, gate: 0.85, s: ['D4 . D4 D4 A4 - - -', 'B4 . A4 G4 A4 - - -', 'D5 . D5 D5 C#5 - B4 -', 'A4 - - - - - . .', 'D4 . D4 D4 A4 - - -', 'B4 . C#5 D5 E5 - - -', 'F#5 - E5 D5 E5 . C#5 .', 'D5 - - - - - . .', 'F#5 - - D5 A5 - - -', 'G5 - F#5 E5 D5 - B4 -', 'G5 - - E5 B5 - - -', 'A5 - - - E5 - C#5 E5', 'F#5 - - D5 A5 - - -', 'B5 - A5 G5 F#5 - D5 -', 'E5 . F#5 G5 A5 - C#5 -', 'D6 - - - - - . .'] },
      { w: 'brass', v: 0.018, gate: 0.85, s: ['A3 . A3 A3 F#4 - - -', 'G4 . F#4 E4 F#4 - - -', 'F#4 . F#4 F#4 A4 - G4 -', 'E4 - - - - - . .', 'A3 . A3 A3 F#4 - - -', 'G4 . A4 B4 C#5 - - -', 'D5 - C#5 B4 A4 . A4 .', 'A4 - - - - - . .', 'A4 - - F#4 D5 - - -', 'D5 - - B4 B4 - G4 -', 'E5 - - B4 G5 - - -', 'E5 - - - C#5 - A4 C#5', 'D5 - - A4 F#5 - - -', 'G5 - F#5 E5 D5 - A4 -', 'C#5 . D5 E5 E5 - A4 -', 'F#5 - - - - - . .'] },
      { w: 'p25', v: 0.018, gate: 0.5, sus: 0.4, dec: 0.07, s: ['D4 F#4 A4 D5 A4 F#4 D4 F#4', 'G3 B3 D4 G4 D4 B3 G3 B3', 'B3 D4 F#4 B4 F#4 D4 B3 D4', 'A3 C#4 E4 A4 E4 C#4 A3 C#4', 'D4 F#4 A4 D5 A4 F#4 D4 F#4', 'E4 G4 B4 E5 B4 G4 E4 G4', 'A3 C#4 E4 A4 E4 C#4 A3 C#4', 'D4 F#4 A4 D5 F#5 D5 A4 F#4', 'D4 F#4 A4 D5 A4 F#4 D4 F#4', 'G3 B3 D4 G4 D4 B3 G3 B3', 'B3 D4 F#4 B4 F#4 D4 B3 D4', 'A3 C#4 E4 A4 E4 C#4 A3 C#4', 'D4 F#4 A4 D5 A4 F#4 D4 F#4', 'E4 G4 B4 E5 B4 G4 E4 G4', 'A3 C#4 E4 A4 E4 C#4 A3 C#4', 'D4 F#4 A4 D5 F#5 D5 A4 F#4'] },
      { w: 'square', v: 0.026, gate: 0.55, sus: 0.6, dec: 0.08, s: ['D2 D2 D2 D2 D2 D2 A1 D2', 'G2 G2 G2 G2 G2 G2 D2 G2', 'B1 B1 B1 B1 B1 B1 F#2 B1', 'A1 A1 A1 A1 A1 A1 E2 A1', 'D2 D2 D2 D2 D2 D2 A1 D2', 'E2 E2 E2 E2 E2 E2 B1 E2', 'A1 A1 A1 A1 A1 A1 E2 A1', 'D2 D2 D2 D2 D2 D2 A1 D2', 'D2 D2 D2 D2 D2 D2 A1 D2', 'G2 G2 G2 G2 G2 G2 D2 G2', 'E2 E2 E2 E2 E2 E2 B1 E2', 'A1 A1 A1 A1 A1 A1 E2 A1', 'D2 D2 D2 D2 D2 D2 A1 D2', 'G2 G2 G2 G2 G2 G2 D2 G2', 'A1 A1 A1 A1 A1 A1 E2 A1', 'D2 D2 D2 D2 D2 D2 A1 D2'] },
      { w: 'bell', v: 0.018, gate: 1, s: ['D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'D6 . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . A5 . . .', 'D6 . . . . . . .', '. . . . . . . .', '. . . . . . . .', 'D6 . . . A5 . . .'] },
    ] },
    // другие страницы — общий трек
    hub: { bpm: 120, div: 2, drums: 'khshkhsh', voices: [
      { w: 'p25', v: 0.04, gate: 0.75, sus: 0.55, dec: 0.08, s: ['E5 . G5 . C6 . G5 .', 'D5 . G5 . B5 . G5 .', 'C5 . E5 . A5 . E5 .', 'C5 . F5 . A5 . G5 .'] },
      { w: 'triangle', v: 0.07, gate: 0.6, sus: 0.8, dec: 0.15, s: ['C3 . G2 . C3 . G2 .', 'G2 . D3 . G2 . D3 .', 'A2 . E3 . A2 . E3 .', 'F2 . C3 . F2 . C3 .'] },
    ] },
  };
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = (s) => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return m ? 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) : null; };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // такты → ноты по шагам: at[шаг] = [{ голос, нота, длина в шагах }]
  function compile(T) {
    const voices = T.voices.map((v) => {
      const toks = v.s.join(' ').trim().split(/\s+/), ev = [];
      toks.forEach((t, i) => {
        const last = ev[ev.length - 1];
        if (t === '-') { if (last && last.at + last.len === i) last.len++; return; }
        const m = t === '.' ? null : midi(t);
        if (m != null) ev.push({ at: i, m, len: 1 });
      });
      return { ...v, n: toks.length, ev };
    });
    const n = Math.max(...voices.map((v) => v.n));
    const at = Array.from({ length: n }, () => []);
    voices.forEach((v, vi) => v.ev.forEach((e) => at[e.at].push({ vi, m: e.m, len: e.len })));
    const drums = T.drums ? Array.from({ length: n }, (_, i) => T.drums[i % T.drums.length]) : null;
    return { ...T, voices, n, at, per: T.div * 4, drums };
  }
  let ID = (/\/games\/([a-z]+)\//.exec(location.pathname) || /^\/(casino)\//.exec(location.pathname) || [])[1];
  let TR = null;
  const track = () => TR || (TR = TRACKS[ID] && TRACKS[ID].amb ? TRACKS[ID] : compile(TRACKS[ID] || TRACKS.hub));

  // ---------- музыка: голоса ----------
  // струнные и хор: две расстроенные пилы через фильтр, медленно входят и долго гаснут
  function swell(dst, t, f, dur, V) {
    const lp = ctx.createBiquadFilter(), g = ctx.createGain(), choir = V.w === 'choir';
    g.gain.value = 0; // см. play()
    lp.type = choir ? 'bandpass' : 'lowpass';
    lp.frequency.value = choir ? 850 : 520;
    lp.Q.value = choir ? 1.4 : 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(V.v, t + Math.min(1.4, dur / 2));
    g.gain.setTargetAtTime(0, t + dur, 0.5);
    lp.connect(g);
    g.connect(dst);
    [-9, 9].forEach((cents, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.detune.setValueAtTime(cents, t);
      o.connect(lp);
      o.onended = i ? drop(o, lp, g) : drop(o);
      o.start(t);
      o.stop(t + dur + 2);
    });
  }
  // колокол: несколько негармоничных синусов, верхние гаснут быстрее
  function bell(dst, t, f, V) {
    [[1, 1, 4.5], [2.01, 0.5, 3], [2.76, 0.35, 2], [5.4, 0.15, 1]].forEach(([mul, amp, len]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      g.gain.value = 0; // см. play()
      o.frequency.setValueAtTime(f * mul, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(V.v * amp, t + 0.01);
      g.gain.setTargetAtTime(0, t + 0.01, len / 4);
      o.connect(g);
      g.connect(dst);
      o.onended = drop(o, g);
      o.start(t);
      o.stop(t + len);
    });
  }
  // медные: две пилы, фильтр «раскрывается» на атаке, звук держится всю ноту
  function brass(dst, t, f, dur, V, acc) {
    const lp = ctx.createBiquadFilter(), g = ctx.createGain(), len = Math.max(0.12, dur * V.gate);
    g.gain.value = 0; // см. play()
    lp.type = 'lowpass';
    lp.Q.value = 1;
    lp.frequency.setValueAtTime(f * 1.5, t);
    lp.frequency.linearRampToValueAtTime(f * 6, t + 0.07);
    lp.frequency.setTargetAtTime(f * 3, t + 0.07, 0.25);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(V.v * acc, t + 0.035);
    g.gain.setTargetAtTime(V.v * acc * 0.75, t + 0.035, 0.12);
    g.gain.setTargetAtTime(0, t + len, 0.06);
    lp.connect(g);
    g.connect(dst);
    [-6, 6].forEach((cents, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.detune.setValueAtTime(cents, t);
      o.connect(lp);
      o.onended = i ? drop(o, lp, g) : drop(o);
      o.start(t);
      o.stop(t + len + 0.4);
    });
  }
  function tone(dst, t, f, dur, V, acc) {
    if (V.w === 'brass') return brass(dst, t, f, dur, V, acc);
    if (V.w === 'strings' || V.w === 'choir') return swell(dst, t, f, dur, V);
    if (V.w === 'bell') return bell(dst, t, f, V);
    // не чиптюн: бас — мягкий щипок, мелодия — как электропиано (основной тон и тихие обертоны)
    const low = f < 200, len = Math.max(0.25, dur * V.gate), tau = Math.max(low ? 0.18 : 0.14, len * 0.55);
    (low ? [['triangle', 1, 1]] : [['sine', 1, 1], ['sine', 2, 0.3], ['sine', 3, 0.1]]).forEach(([type, mul, amp]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      g.gain.value = 0; // см. play(): без этого — щелчок
      o.type = type;
      o.frequency.setValueAtTime(f * mul, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(V.v * acc * amp * (low ? 1.1 : 1.35), t + (low ? 0.02 : 0.012));
      g.gain.setTargetAtTime(0, t + 0.02, tau / mul);
      o.connect(g);
      g.connect(dst);
      o.onended = drop(o, g);
      o.start(t);
      o.stop(t + len + 0.6);
    });
  }
  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }
  // ударные: k — бочка (синус вниз), t — тиканье, s — малый и h — хэт (шум через фильтр)
  function hit(dst, t, k, acc) {
    const g = ctx.createGain();
    g.gain.value = 0; // см. play(): у шума через фильтр иначе щёлкал первый отсчёт (пик ×6 к хэту)
    let src, f = null, pk, dec;
    if (k === 'k' || k === 't' || k === 'b') {
      src = ctx.createOscillator();
      src.type = 'sine';
      if (k === 'b') { src.frequency.setValueAtTime(95, t); src.frequency.exponentialRampToValueAtTime(34, t + 0.4); pk = 0.11; dec = 0.7; } else
      if (k === 'k') { src.frequency.setValueAtTime(150, t); src.frequency.exponentialRampToValueAtTime(45, t + 0.1); pk = 0.06; dec = 0.16; }
      else { src.frequency.setValueAtTime(1900, t); pk = 0.022; dec = 0.03; }
    } else {
      src = ctx.createBufferSource();
      src.buffer = noise();
      f = ctx.createBiquadFilter();
      if (k === 's') { f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 0.8; pk = 0.03; dec = 0.1; }
      else { f.type = 'highpass'; f.frequency.value = 7000; pk = 0.008; dec = 0.035; }
    }
    pk *= acc;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(pk, t + 0.002);
    g.gain.setTargetAtTime(0, t + 0.002, dec / 3);
    if (f) { src.connect(f); f.connect(g); } else src.connect(g);
    g.connect(dst);
    src.onended = f ? drop(src, f, g) : drop(src, g);
    if (f) src.start(t, Math.random() * 0.6); else src.start(t);
    src.stop(t + dec * 2 + 0.05);
  }

  // ---------- музыка: «Не-Васян» — гул ----------
  // два чуть расстроенных гула (A2: медленные биения), фильтр и громкость медленно колышутся; изредка — тихая нота не в лад
  // (малая секунда, тритон, большая септима к гулу), иногда с соседом на полутон выше
  const AMB = ['Bb4', 'Eb5', 'F5', 'B4', 'G#4'].map(midi);
  function ambStart(r, now, freqs) {
    const lp = ctx.createBiquadFilter(), sw = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 3;
    sw.gain.value = 1;
    lp.connect(sw);
    sw.connect(r.fade);
    r.nodes.push(lp, sw);
    for (const f of freqs || [110, 110.45]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = 0.018;
      o.connect(g); g.connect(lp); o.start(now);
      r.nodes.push(o, g);
    }
    for (const [rate, depth, param] of [[0.07, 260, lp.frequency], [0.11, 0.35, sw.gain]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = rate; g.gain.value = depth;
      o.connect(g); g.connect(param); o.start(now);
      r.nodes.push(o, g);
    }
    r.amb = now + 2.5 + Math.random() * 3;
  }
  function pad(dst, t, f, pk) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    g.gain.value = 0; // см. play()
    o.type = 'triangle';
    o.frequency.setValueAtTime(f, t);
    o.detune.setValueAtTime(-8, t);
    o.detune.linearRampToValueAtTime(8, t + 3); // чуть плывёт
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(pk, t + 0.9);
    g.gain.setTargetAtTime(0, t + 1.4, 0.7);
    o.connect(g);
    g.connect(dst);
    o.onended = drop(o, g);
    o.start(t);
    o.stop(t + 5.5);
  }
  function ambTick(r, now) {
    if (now + LOOK < r.amb) return;
    const t = Math.max(now + 0.05, r.amb), m = AMB[Math.floor(Math.random() * AMB.length)];
    pad(r.fade, t, hz(m), 0.016);
    if (Math.random() < 0.3) pad(r.fade, t + 0.6, hz(m + 1), 0.011);
    r.amb = t + 5 + Math.random() * 7;
  }

  // ---------- музыка: планировщик ----------
  // run — звучащая музыка: fade — её затухание и нарастание, nodes — долгие узлы (гул), next — время следующего шага.
  // pos и pass — шаг и круг: после паузы музыка продолжается с того же места (после тишины дольше 15 с — с начала)
  const LOOK = 0.25, TICK = 50, FADE = 0.12, FRESH = 15000;
  let want = false, unlocked = false, hear = 0, hearT = 0, run = null, pos = 0, pass = 0, offAt = 0;
  const should = () => (want || hear > Date.now()) && on && vol.music > 0 && unlocked && !document.hidden;
  // у этих тем музыка не синтезом, а записью: казино, «Колесо» и его бонусные игры, слот «Гром Васяна» и оба бонуса
  const FILES = {
    casino: '/games/music/midnight-spins.mp3?v=1',
    wheel: '/games/music/the-reveal.mp3?v=1',
    wheelbonus: '/games/music/final-question.mp3?v=1',
    wild: '/games/music/wild.mp3?v=1',
    rocket: '/games/music/rocket.mp3?v=1',
    upgrade: '/games/music/upgrade.mp3?v=1',
    market: '/games/music/market.mp3?v=1',
    catch: '/games/music/catch.mp3?v=1',
    arena: '/games/music/arena.mp3?v=1',
    thunder: '/games/music/aegean-night.mp3?v=1',
    bonus: '/games/music/bonus.mp3?v=1',
    super: '/games/music/lyres-gambit.mp3?v=1',
  };
  const NEXT = { thunder: ['bonus', 'super'], wheel: ['wheelbonus', 'wild'] }; // грузим заранее, чтобы бонус не запоздал
  const DROP = 70; // в записи бонуса дроп на 70-й секунде — бонус начинается прямо с него
  const players = {};
  const player = (id) => players[id] || (players[id] = Object.assign(new Audio(FILES[id]), { loop: true, preload: 'auto' }));
  let sounding = null;
  function fileStop() { if (sounding) { sounding.pause(); sounding = null; } }
  function filePlay(id) {
    const a = player(id);
    NEXT[id]?.forEach(player);
    if (sounding !== a) {
      fileStop();
      sounding = a;
      // бонусы — каждый раз заново, остальные темы продолжаются с того же места
      if (id === 'bonus') a.currentTime = DROP;
      if (id === 'super' || id === 'wheelbonus' || id === 'wild') a.currentTime = 0;
    }
    a.volume = Math.min(1, (vol.music / 100) ** 2 * 0.7);
    if (a.paused) a.play()?.catch(() => {});
  }
  function sync() {
    const live = should();
    if (live && FILES[ID] && typeof Audio === 'function') { stopMusic(); filePlay(ID); return; }
    fileStop();
    if (live) startMusic(); else stopMusic();
  }
  function tick() {
    const r = run;
    if (!r || !ctx || r.stopT) return;
    const now = ctx.currentTime;
    if (r.next < now) r.next = now + 0.03; // вкладка или звук стояли — дальше с «сейчас», без пачки нот разом
    if (TR.amb) { try { ambTick(r, now); } catch (e) {} return; }
    const st = 60 / TR.bpm / TR.div;
    while (r.next < now + LOOK) {
      const t = r.next, acc = pos % TR.per === 0 ? 1 : pos % TR.div === 0 ? 0.9 : 0.78;
      try {
        for (const e of TR.at[pos]) {
          if (e.vi === 0 && TR.rest && pass % TR.rest === TR.rest - 1) continue;
          tone(r.fade, t, hz(e.m + (e.vi === 0 && TR.alt && pass % 2 ? TR.alt : 0)), e.len * st, TR.voices[e.vi], acc);
        }
        if (TR.drums && TR.drums[pos] !== '.') hit(r.fade, t, TR.drums[pos], acc);
      } catch (e) {}
      r.next += st;
      if (++pos >= TR.n) { pos = 0; pass++; }
    }
  }
  let room = null;
  function hall() {
    if (room) return room;
    const n = Math.floor(ctx.sampleRate * 1.8), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    const conv = ctx.createConvolver(), wet = ctx.createGain();
    conv.buffer = buf;
    wet.gain.value = 0.3;
    conv.connect(wet);
    wet.connect(musBus);
    return (room = conv);
  }
  function startMusic() {
    if (run && !run.stopT) return;
    if (!ensure()) return;
    track();
    wake(); // браузер усыпил звук, пока вкладка была в фоне (iPhone), — будим, не дожидаясь нажатия
    try {
      const now = ctx.currentTime;
      if (run) {
        // ещё затихала — снова громче, с того же места
        clearTimeout(run.stopT); run.stopT = 0;
        hold(run.fade.gain, now);
        run.fade.gain.setTargetAtTime(1, now, FADE);
      } else {
        if (Date.now() - offAt > FRESH) { pos = 0; pass = 0; }
        const fade = ctx.createGain();
        fade.gain.value = 0; // см. play(): гул «Не-Васяна» стартует сразу
        fade.gain.setValueAtTime(0, now);
        fade.gain.setTargetAtTime(1, now, FADE);
        fade.connect(musBus);
        try { fade.connect(hall()); } catch (e) {} // эхо зала
        run = { fade, nodes: [], timer: 0, stopT: 0, next: now + 0.05, amb: 0 };
        if (TR.amb || TR.drone) ambStart(run, now, TR.drone);
      }
      clearInterval(run.timer);
      run.timer = setInterval(tick, TICK);
      tick();
    } catch (e) {}
  }
  function stopMusic() {
    if (!run || run.stopT) return;
    const r = run;
    clearInterval(r.timer); r.timer = 0;
    offAt = Date.now();
    try { const now = ctx.currentTime; hold(r.fade.gain, now); r.fade.gain.setTargetAtTime(0, now, FADE); } catch (e) {}
    // затихла (ноты наперёд — не дальше LOOK) — гул выключаем, всё из графа прочь
    r.stopT = setTimeout(() => {
      if (run !== r) return;
      run = null;
      for (const n of r.nodes) { try { if (n.stop) n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} }
      try { r.fade.disconnect(); } catch (e) {}
    }, 700);
  }
  function bgm(v) { want = !!v; sync(); }
  // другой трек на той же странице (в «Казино» — своя музыка у вкладки «Гром» и у бесплатных спинов)
  function theme(id) {
    if (id === ID || !(FILES[id] || TRACKS[id]) || TRACKS[id]?.amb) return;
    ID = id; pos = 0; pass = 0;
    if (TRACKS[id]) TR = compile(TRACKS[id]);
    sync();
  }

  // первый жест на странице открывает звук (и будит его, если браузер его усыпил); до него музыка только ждёт
  function unlock() {
    unlocked = true;
    if (!on) return;
    if (ensure()) wake();
    sync();
  }
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click']) addEventListener(ev, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', sync);

  // ---------- выключатель и громкость ----------
  function set(v) {
    on = !!v;
    try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '0'); } catch (e) {}
    paintBtn();
    sync();
  }
  function setVol(kind, v) {
    if (kind !== 'music' && kind !== 'sfx') return;
    v = pct100(+v, vol[kind]);
    if (vol[kind] === v) return;
    vol = { ...vol, [kind]: v };
    try { if (vol.music === DEF.music && vol.sfx === DEF.sfx) localStorage.removeItem(VKEY); else localStorage.setItem(VKEY, JSON.stringify(vol)); } catch (e) {}
    gains();
    paintVol();
    sync();
  }
  // двигают ползунок музыки — она звучит, пока двигают, и ещё пару секунд, даже если игра стоит
  function listen() {
    hear = Date.now() + 2000;
    clearTimeout(hearT);
    hearT = setTimeout(sync, 2050);
    sync();
  }

  // ---------- под описанием игры: кнопка «Звук» и ползунки громкости ----------
  const ICON_ON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6h2.5L8 3v10L4.5 10H2z"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6h2.5L8 3v10L4.5 10H2z"/><path d="M11 6l4 4M15 6l-4 4"/></svg>';
  // «60 %» — по-русски и по-украински с неразрывным пробелом, по-английски — «60%»
  const pct = (v) => (window.CasualLang && window.CasualLang.lang === 'en' ? v + '%' : v + ' %');
  let box = null, btn = null;
  function paintBtn() {
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Выключить звук' : 'Включить звук';
    btn.innerHTML = (on ? ICON_ON : ICON_OFF) + '<span>Звук</span>';
    box.classList.toggle('off', !on);
  }
  function paintVol() {
    if (!box) return;
    box.querySelectorAll('input[data-vol]').forEach((r) => {
      const v = vol[r.dataset.vol], out = r.parentNode.querySelector('b');
      if (+r.value !== v) r.value = v;
      r.setAttribute('aria-valuetext', pct(v));
      if (out) out.textContent = pct(v);
    });
  }
  // выключен общий звук — ползунки видны, но приглушены; на узком экране без чисел (значение — в aria-valuetext)
  const CSS = '.snd{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;margin-top:12px}'
    + '.snd-btn{height:34px;padding:0 12px;gap:6px;font-size:13px}.snd-btn[aria-pressed="false"]{color:var(--ink-2)}'
    + '.snd-vol{display:inline-flex;align-items:center;gap:8px;min-width:0;max-width:100%;font-size:13px;font-weight:600;color:var(--ink-2);cursor:pointer}'
    + '.snd-vol input{flex:0 1 112px;width:112px;min-width:64px;height:24px;margin:0;accent-color:var(--accent);cursor:pointer}'
    + '.snd-vol input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}'
    + '.snd-vol b{min-width:3.4em;font-weight:600;font-variant-numeric:tabular-nums}'
    + '.snd.off .snd-vol{opacity:.5}'
    + '@media (max-width:420px){.snd{gap:8px 12px}.snd-vol b{display:none}.snd-vol input{width:84px;flex-basis:84px}}';
  function mount() {
    const lede = document.querySelector('.masthead .lede');
    if (!lede || box) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    box = document.createElement('div');
    box.className = 'snd';
    const range = (k, name, label) => `<label class="snd-vol"><span>${name}</span><input type="range" min="0" max="100" step="5" data-vol="${k}" aria-label="${label}"><b aria-hidden="true"></b></label>`;
    box.innerHTML = '<button type="button" class="btn ghost snd-btn"></button>' + range('music', 'Музыка', 'Громкость музыки') + range('sfx', 'Звуки', 'Громкость звуков');
    btn = box.querySelector('.snd-btn');
    btn.addEventListener('click', () => { set(!on); play('tap'); });
    // мышью или пальцем покрутили и отпустили — фокус снимаем, чтобы стрелки снова управляли игрой
    box.addEventListener('pointerup', (e) => { if (e.target.matches('input[data-vol]')) e.target.blur(); });
    box.addEventListener('input', (e) => {
      const r = e.target.closest && e.target.closest('input[data-vol]');
      if (!r) return;
      setVol(r.dataset.vol, +r.value);
      if (r.dataset.vol === 'music') listen();
    });
    // отпустили ползунок звуков — короткий звук на новой громкости
    box.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('input[data-vol="sfx"]')) play('coin'); });
    paintBtn();
    paintVol();
    lede.after(box);
  }
  // выключили звук или сменили громкость в другой вкладке — и здесь
  addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== VKEY && e.key !== null) return;
    try { on = localStorage.getItem(KEY) !== '0'; } catch (x) {}
    vol = readVol();
    gains();
    paintBtn();
    paintVol();
    sync();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.CasualSound = Object.freeze({ play, on: () => on, set, bgm, theme, vol: () => ({ music: vol.music, sfx: vol.sfx }), setVol });
})();
