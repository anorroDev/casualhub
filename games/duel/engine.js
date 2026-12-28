/* Казуал Хаб: движок «Казуалстоуна» — карточного боя с ботом. Один и тот же у страницы (games/duel/app.js), сервера
   (functions/_lib/game-duel.js пересчитывает партию по ходам игрока) и тестов. Обычный скрипт: кладёт CasualDuel в
   window или globalThis. Всё состояние — простой JSON; случайности только из seed (колоды и state.rng — кости, цели наугад).
   Стороны: 0 — игрок (ходит первым), 1 — бот (на старте на карту больше).
   Ходы: { t: 'play', i, to? } — карта i из руки, { t: 'attack', from, to }, { t: 'power', to? } — сила героя,
   { t: 'end' }. Цели и бойцы — по id карты (число), герои — 'h0' и 'h1'. apply() отдаёт новое состояние (вход не меняет)
   или null, если ход не по правилам; что случилось за ход — в state.events, по порядку:
     play { side, i, card, to? } · power { side, hero, to? } · attack { side, from, to }
     damage { to, n, hp, box?, fatigue? } (n — сколько пришлось на урон, у героя часть могла уйти в броню: armor — остаток)
     heal { to, n, hp } · armor { to, n, armor } · buff { to, atk, hp } · shield { to } · freeze { to }
     summon { side, card } · morph { to, card } · bounce { side, id, card } · death { side, id }
     draw { side, card } · burn { side, card } */
(function (root) {
  const DECK = 20, START = 3, BOARD = 5, HAND = 8, MANA = 10, TURNS = 60, COPIES = 2, SECRETS = 3;
  // mult — множитель здоровья героя бота, extra — лишние карты ему на старте, skill — как он играет (0 слабо, 1 попроще, 2 всерьёз)
  const DIFF = Object.freeze([
    { id: 'casual', name: 'Казуальный', mult: 0.6, extra: 0, skill: 0, rated: false },
    { id: 'default', name: 'Дефолтный', mult: 1, extra: 0, skill: 1, rated: true },
    { id: 'hard', name: 'Сложный', mult: 1.2, extra: 0, skill: 2, rated: true },
    { id: 'cruel', name: 'Жестокий', mult: 1.4, extra: 1, skill: 2, rated: true },
    { id: 'hardcore', name: 'Хардкорщик', mult: 1.6, extra: 1, skill: 2, rated: true },
  ].map(Object.freeze));

  function hero(id, name, hp, passive, pText, power, text, fx) {
    return Object.freeze({ id, name, art: id, hp, passive: { name: passive, text: pText }, power: { name: power, text, cost: 2, fx } });
  }
  const HEROES = Object.freeze([
    hero('dealer', 'Крупье Бездны', 30, 'Счастливая кость', 'В начале твоего хода самый крепкий враг получает 1 урона.',
      'Бросок', '1 урон самому слабому врагу.', { t: 'snipe', n: 1 }),
    hero('ash', 'Пепельная Королева', 30, 'Прах к праху', 'Гибнет твой боец — вражеский герой получает 1 урона.',
      'Поднять прах', 'Призови Прах 1/1.', { t: 'summon', token: 'husk' }),
    hero('archon', 'Железный Архонт', 30, 'Стальной строй', 'В конце твоего хода, если у тебя 2 бойца или больше, +1 брони.',
      'Ковка', 'Твой герой получает 3 брони.', { t: 'armor', n: 3 }),
    hero('blade', 'Неоновый Клинок', 30, 'Разгон', 'Каждая карта после первой за ход: 2 урона вражескому герою.',
      'Метнуть лезвие', '1 урона врагу на выбор.', { t: 'damage', n: 1 }),
  ]);
  const heroOf = (id) => HEROES.find((h) => h.id === id) || HEROES[0];

  const KW = Object.freeze({
    guard: { name: 'Страж', text: 'сначала бьют его' },
    rush: { name: 'Рывок', text: 'в первый ход бьёт только бойцов' },
    charge: { name: 'Натиск', text: 'бьёт сразу кого угодно' },
    box: { name: 'Щит', text: 'первый урон не в счёт' },
    stealth: { name: 'Скрытность', text: 'не цель для врага, пока не ударит' },
    poison: { name: 'Яд', text: 'раненый им боец гибнет' },
    lifesteal: { name: 'Вампиризм', text: 'его урон лечит твоего героя' },
    double: { name: 'Двойной удар', text: 'бьёт дважды за ход' },
    freeze: { name: 'Холод', text: 'кого атакует, тот пропускает ход' },
  });
  const TOKENS = Object.freeze({
    husk: ['Прах', 1, 1, 1],
    king: ['Король праха', 3, 3, 3],
    toad: ['Жаба', 1, 1, 1],
  });

  const cards = (n) => (n === 1 ? 'карту' : n + ' карты');
  const FX = {
    draw: (f) => 'возьми ' + cards(f.n),
    heal: (f) => 'лечит твоего героя на ' + f.n,
    damage: (f) => f.n + ' урона врагу на выбор' + (f.combo ? '. Комбо: ' + f.combo + ' урона' : ''),
    ping: (f) => f.n + ' урона вражескому герою',
    buff: (f) => '+' + f.n + '/+' + f.n + ' своему бойцу',
    morph: () => 'можешь превратить бойца в Жабу 1/1 без свойств',
    bounce: () => 'можешь вернуть бойца в руку хозяина',
    sacrifice: (f) => 'можешь принести в жертву своего бойца — тогда возьми ' + cards(f.n),
    gamble: (f) => 'наугад от +1 до +' + f.n + ' к атаке и отдельно от +1 до +' + f.n + ' к здоровью',
    self: (f) => 'твой герой получает ' + f.n + ' урона',
    reborn: () => 'восстаёт с 1 здоровьем (один раз)',
    summon: (f) => 'призови: ' + TOKENS[f.token][0] + ' ' + TOKENS[f.token][2] + '/' + TOKENS[f.token][3],
    armor: (f) => 'твой герой получает ' + f.n + ' брони',
    aoe: (f) => f.n + ' урона всем вражеским бойцам',
    quake: (f) => f.n + ' урона всем бойцам, и твоим тоже',
    dice: (f) => f.min + '–' + f.n + ' урона случайному врагу',
    wheel: (f) => f.n + ' выстрелов по 2 урона по кругу: по вражеским бойцам и герою',
    recall: (f) => 'верни на стол до ' + f.n + ' своих бойцов, погибших последними (кроме призванных свойствами)',
    aegis: (f) => 'твои бойцы получают Щит, герой — ' + f.n + ' брони',
    execute: (f) => 'уничтожь вражеского бойца с атакой ' + f.n + ' или больше',
    silence: () => 'можешь лишить вражеского бойца всех свойств и усилений',
    discover: () => 'раскопай: выбери 1 из 3 случайных карт',
    spellpower: (f) => 'твои чары наносят на ' + f.n + ' урона больше',
    aura: (f) => 'прочие твои бойцы получают +' + f.n + ' к атаке',
    rage: (f) => '+' + f.n + ' к атаке',
    grow: (f) => '+' + f.n + '/+' + f.n + ' этому бойцу',
    snare: () => 'вражеский боец, напавший на твоего героя, гибнет',
    ambush: (f) => 'боец, выставленный врагом, получает ' + f.n + ' урона',
    counter: () => 'следующие вражеские чары не сработают',
    coin: () => '+1 мана на этот ход',
  };
  const ON = { play: 'Выход: ', death: 'Напоследок: ', end: 'В конце твоего хода: ', combo: 'Комбо: ', aura: 'Пока жив: ', frenzy: 'Исступление: ', secret: 'Секрет: ' };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function describe(kw, fx) {
    const out = [];
    if (kw) out.push(KW[kw].name + ': ' + KW[kw].text + '.');
    if (fx) out.push(cap((fx.on ? ON[fx.on] : '') + FX[fx.t](fx)) + '.');
    return out.join(' ');
  }
  function minion(key, name, cost, atk, hp, kw, fx, own) {
    return { key, art: key, type: 'minion', hero: own || null, name, text: describe(kw, fx), cost, atk, hp, kw: kw || null, fx: fx || null };
  }
  function spell(key, name, cost, fx, own) {
    return { key, art: key, type: 'spell', hero: own || null, name, text: describe(null, fx), cost, fx };
  }
  const on = (when, t, n, more) => Object.assign({ on: when, t }, n === undefined ? {} : { n }, more);
  // перегрузка: следующим своим ходом не хватит столько маны
  const over = (card, n) => Object.assign(card, { over: n, text: (card.text ? card.text + ' ' : '') + 'Перегрузка: ' + n + '.' });
  // выбор из двух: свойство берётся при розыгрыше
  const choose = (card, a, b) => Object.assign(card, { choose: [a, b], text: 'Выбор: ' + cap(FX[a.t](a)) + ' или ' + FX[b.t](b) + '.' });
  const weapon = (key, name, cost, atk, dur) => ({ key, art: key, type: 'weapon', hero: null, name, text: 'Оружие героя: бьёт сам, ' + dur + ' раза.', cost, atk, hp: dur, fx: null });
  const secret = (key, name, cost, t, n) => spell(key, name, cost, on('secret', t, n));
  const COIN = Object.freeze(Object.assign(spell('coin', 'Монетка', 0, { t: 'coin' }), { coin: true }));
  const BASE = Object.freeze([
    minion('imp', 'Мелкий бес', 1, 1, 1, null, on('death', 'ping', 2)),
    minion('hound', 'Гончая пустошей', 2, 3, 2, 'rush'),
    minion('mercenary', 'Наёмник без имени', 3, 2, 3, 'poison'),
    minion('witch', 'Болотная ведьма', 4, 3, 3, null, on('play', 'morph')),
    minion('golem', 'Мшистый голем', 3, 2, 6, 'guard'),
    minion('raven', 'Ворон-вестник', 2, 1, 2, null, on('play', 'draw', 1)),
    minion('leech', 'Кровопийца', 4, 3, 5, 'lifesteal'),
    minion('frost', 'Дева инея', 3, 2, 4, 'freeze'),
    minion('bomber', 'Пороховой гоблин', 3, 3, 2, null, on('play', 'damage', 2)),
    minion('bard', 'Слепой бард', 2, 1, 4, null, on('end', 'heal', 2)),
    minion('mimic', 'Сундук-мимик', 2, 1, 3, 'guard', on('death', 'draw', 1)),
    minion('wyvern', 'Ржавая виверна', 5, 4, 3, null, on('play', 'bounce')),
    minion('titan', 'Спящий титан', 6, 6, 7, 'box'),
    minion('dragon', 'Дракон последней ставки', 8, 7, 6, null, on('play', 'ping', 5)),
    spell('storm', 'Чёрная гроза', 2, { t: 'quake', n: 3 }),
    spell('potion', 'Зелье из подвала', 2, { t: 'buff', n: 2 }),
    spell('dealer_dice', 'Кости судьбы', 2, { t: 'dice', n: 4, min: 3 }, 'dealer'),
    minion('dealer_joker', 'Безликий джокер', 3, 2, 1, null, on('play', 'gamble', 2), 'dealer'),
    spell('dealer_wheel', 'Колесо бездны', 4, { t: 'wheel', n: 6 }, 'dealer'),
    minion('dealer_debtor', 'Вечный должник', 3, 5, 5, null, on('end', 'self', 1), 'dealer'),
    minion('ash_knight', 'Пепельный рыцарь', 3, 4, 2, null, on('death', 'reborn'), 'ash'),
    minion('ash_urn', 'Урна королей', 3, 0, 4, 'guard', on('death', 'summon', undefined, { token: 'king' }), 'ash'),
    minion('ash_weeper', 'Плакальщица', 4, 3, 4, null, on('play', 'sacrifice', 2), 'ash'),
    spell('ash_return', 'Второе пришествие', 3, { t: 'recall', n: 2 }, 'ash'),
    minion('archon_sentry', 'Часовой кузни', 2, 2, 3, 'guard', on('end', 'armor', 1), 'archon'),
    minion('archon_colossus', 'Колосс', 7, 6, 6, null, on('play', 'aoe', 2), 'archon'),
    spell('archon_shield', 'Эгида', 2, { t: 'aegis', n: 2 }, 'archon'),
    spell('archon_hammer', 'Молот приговора', 3, { t: 'execute', n: 4 }, 'archon'),
    minion('blade_shadow', 'Теневой курьер', 2, 2, 2, 'stealth', on('combo', 'draw', 1), 'blade'),
    minion('blade_twins', 'Близнецы-клинки', 4, 4, 4, 'double', null, 'blade'),
    spell('blade_dash', 'Разрез', 2, { t: 'damage', n: 2, combo: 4 }, 'blade'),
    minion('blade_runner', 'Бегущая по крышам', 1, 2, 2, 'charge', null, 'blade'),
    minion('monk', 'Монах молчания', 4, 2, 5, null, on('play', 'silence')),
    weapon('hook', 'Крюк мытаря', 2, 2, 3),
    weapon('axe', 'Топор палача', 4, 4, 2),
    secret('snare', 'Капкан', 2, 'snare'),
    secret('ambush', 'Засада', 2, 'ambush', 4),
    secret('counter', 'Зеркало отмены', 2, 'counter'), // все секреты по 2: по мане не угадать какой
    minion('digger', 'Гробокопатель', 3, 3, 3, null, on('play', 'discover')),
    spell('map', 'Карта катакомб', 1, { t: 'discover' }),
    minion('adept', 'Адепт бездны', 3, 1, 4, null, on('aura', 'spellpower', 1)),
    over(spell('spark', 'Разряд', 1, { t: 'damage', n: 3 }), 1),
    over(minion('brute', 'Громила в долг', 2, 4, 4), 2),
    minion('banner', 'Знаменосец', 3, 1, 5, null, on('aura', 'aura', 1)),
    choose(minion('oracle', 'Хранитель развилки', 3, 2, 2), { t: 'damage', n: 2 }, { t: 'grow', n: 2 }),
    minion('ogre', 'Цепной громила', 4, 3, 6, null, on('frenzy', 'rage', 3)),
  ].map(Object.freeze));

  // случайность: mulberry32, число-состояние лежит в box.rng (у партии — в самом state)
  function next(box) {
    const a = box.rng = (box.rng + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function hashed(text) {
    let a = 2166136261;
    for (const c of String(text)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    return a | 0;
  }
  function rng(seed) {
    const box = { rng: hashed(seed) };
    return () => next(box);
  }
  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // 8 карт своего героя (по две) и 12 нейтральных из seed
  function build(heroId, rand) {
    const id = heroOf(heroId).id;
    const mine = BASE.filter((c) => c.hero === id);
    const neutral = shuffle(BASE.filter((c) => !c.hero), rand).slice(0, DECK - mine.length * COPIES);
    return clone(mine.concat(mine, neutral));
  }
  const buildDeck = (heroId, seed) => build(heroId, rng(seed + ':deck'));
  const botDeck = (heroId, seed) => build(heroId, rng(seed + ':bot'));
  // своя колода, как в ХС: 20 ключей из нейтральных и карт своего героя, не больше двух одинаковых; не по правилам — null
  const pool = (heroId) => BASE.filter((c) => !c.hero || c.hero === heroOf(heroId).id);
  function customDeck(heroId, keys) {
    if (!Array.isArray(keys) || keys.length !== DECK) return null;
    const own = pool(heroId), used = {}, out = [];
    for (const k of keys) {
      const card = own.find((c) => c.key === k);
      used[k] = (used[k] || 0) + 1;
      if (!card || used[k] > COPIES) return null;
      out.push(card);
    }
    return clone(out);
  }
  // бот берёт случайного из трёх других героев
  function botHero(heroId, seed) {
    const rest = HEROES.filter((h) => h.id !== heroOf(heroId).id);
    return rest[Math.floor(rng(seed + ':hero')() * rest.length)].id;
  }

  const face = (side) => 'h' + side;
  const find = (s, id) => s.sides[0].board.find((m) => m.id === id) || s.sides[1].board.find((m) => m.id === id);
  const sideOf = (s, m) => (s.sides[0].board.includes(m) ? 0 : 1);

  function draw(s, side) {
    const p = s.sides[side];
    const card = p.deck.shift();
    if (!card) {
      p.fatigue++;
      hit(s, face(side), p.fatigue, { fatigue: true });
    } else give(s, side, card);
  }
  function give(s, side, card, back) { // back — из стола, а не из колоды
    const p = s.sides[side];
    if (p.hand.length >= HAND) s.events.push({ e: 'burn', side, card, back });
    else {
      p.hand.push(card);
      s.events.push({ e: 'draw', side, card: clone(card), back });
    }
  }
  // урон; отдаёт, сколько прошло (0 — приняли на Щит)
  function hit(s, to, n, more) {
    const m = typeof to === 'string' ? s.sides[+to[1]] : find(s, to);
    if (!m || n <= 0) return 0;
    if (m.box) {
      m.box = false;
      s.events.push({ e: 'damage', to, n: 0, hp: m.hp, box: true });
      return 0;
    }
    const soak = Math.min(m.armor || 0, n);
    if (soak) m.armor -= soak;
    m.hp -= n - soak;
    s.events.push(Object.assign({ e: 'damage', to, n, hp: m.hp }, typeof to === 'string' ? { armor: m.armor } : {}, more));
    return n;
  }
  function heal(s, side, n) {
    const p = s.sides[side];
    const got = Math.max(0, Math.min(n, p.maxHp - p.hp));
    p.hp += got;
    s.events.push({ e: 'heal', to: face(side), n: got, hp: p.hp });
  }
  function armor(s, side, n) {
    const p = s.sides[side];
    p.armor += n;
    s.events.push({ e: 'armor', to: face(side), n, armor: p.armor });
  }
  function grow(s, m, atk, hp) {
    m.atk += atk;
    m.hp += hp;
    m.maxHp += hp;
    s.events.push({ e: 'buff', to: m.id, atk: m.atk, hp: m.hp });
  }
  const asMinion = (card) => Object.assign(clone(card), {
    base: [card.atk, card.hp], maxHp: card.hp, box: card.kw === 'box', stealth: card.kw === 'stealth',
    frozen: false, spent: false, sick: true, attacks: 0, aura: 0, raged: false,
  });
  // боец обратно в карту: без ран и усилений
  function asCard(m) {
    const c = Object.assign(clone(m), m.orig); // немота снимается вместе с картой
    [c.atk, c.hp] = c.base;
    for (const k of ['base', 'maxHp', 'box', 'stealth', 'frozen', 'spent', 'sick', 'attacks', 'aura', 'raged', 'orig']) delete c[k];
    return c;
  }
  function summon(s, side, card, more) {
    const p = s.sides[side];
    if (p.board.length >= BOARD) return;
    const m = Object.assign(asMinion(card), more);
    p.board.push(m);
    s.events.push({ e: 'summon', side, card: clone(m) });
  }
  function token(s, key) {
    const [name, cost, atk, hp] = TOKENS[key];
    return Object.assign(minion(key, name, cost, atk, hp), { id: ++s.nextId, token: true });
  }
  const pick = (s, list) => list[Math.floor(next(s) * list.length)];
  // живые цели: вражеские бойцы и герой
  const foes = (s, side) => s.sides[1 - side].board.filter((m) => m.hp > 0).map((m) => m.id).concat(face(1 - side));
  // пассивка крупье — по самому крепкому: добить слабого даром она не должна
  const toughest = (s, side) => { const b = s.sides[1 - side].board.filter((m) => m.hp > 0); return b.length ? b.reduce((a, m) => (m.hp > a.hp ? m : a)).id : face(1 - side); };
  // без кубика: боец с наименьшим здоровьем (из равных — левый), нет бойцов — герой
  const weakest = (s, side) => { const b = s.sides[1 - side].board.filter((m) => m.hp > 0); return b.length ? b.reduce((a, m) => (m.hp < a.hp ? m : a)).id : face(1 - side); };

  // немой боец: ни свойств, ни усилений; раны остаются
  function silence(s, m) {
    if (!m.orig) m.orig = { kw: m.kw, fx: m.fx, text: m.text };
    const [atk, hp] = m.base;
    Object.assign(m, { atk, maxHp: hp, hp: Math.min(m.hp, hp), kw: null, fx: null, text: '', box: false, stealth: false, frozen: false, aura: 0 });
    s.events.push({ e: 'silence', to: m.id, card: clone(m) });
  }
  const spellPower = (p) => p.board.reduce((n, m) => n + (m.fx && m.fx.t === 'spellpower' ? m.fx.n : 0), 0);
  // три разные нейтральные карты на выбор
  function discover(s, side) {
    const pool = BASE.filter((c) => !c.hero && !(c.fx && c.fx.t === 'discover'));
    s.sides[side].pending = shuffle(pool, () => next(s)).slice(0, 3).map((c) => Object.assign(clone(c), { id: ++s.nextId }));
    s.events.push({ e: 'discover', side });
  }
  // секрет side, срабатывающий на этот t: вскрывается и пропадает
  function reveal(s, side, t) {
    const p = s.sides[side], i = p.secrets.findIndex((c) => c.fx.t === t);
    if (i < 0) return null;
    const [card] = p.secrets.splice(i, 1);
    s.events.push({ e: 'reveal', side, card });
    return card;
  }

  // одно свойство: side — чей эффект, to — выбранная цель, src — боец, у которого оно есть, magic — это чары
  function effect(s, side, fx, to, src, combo, magic) {
    const p = s.sides[side], foe = s.sides[1 - side];
    const t = typeof to === 'number' ? find(s, to) : null;
    const plus = magic ? spellPower(p) : 0;
    switch (fx.t) {
      case 'draw': for (let i = 0; i < fx.n; i++) draw(s, side); break;
      case 'heal': heal(s, side, fx.n); break;
      case 'armor': armor(s, side, fx.n); break;
      case 'damage': if (to !== undefined) hit(s, to, (combo && fx.combo ? fx.combo : fx.n) + plus); break;
      case 'ping': hit(s, face(1 - side), fx.n); break;
      case 'self': hit(s, face(side), fx.n); break;
      case 'dice': hit(s, pick(s, foes(s, side)), fx.min + Math.floor(next(s) * (fx.n - fx.min + 1)) + plus); break;
      case 'snipe': hit(s, weakest(s, side), fx.n + plus); break;
      case 'wheel':
        for (let i = 0, at = 0; i < fx.n; i++) { // по кругу: бойцы слева направо, потом герой; погибший не сбивает очередь
          const all = foes(s, side), to = all[at %= all.length];
          hit(s, to, 2 + plus);
          if (foes(s, side).includes(to)) at++;
        }
        break;
      case 'buff': if (t) grow(s, t, fx.n, fx.n); break;
      case 'gamble': grow(s, src, 1 + Math.floor(next(s) * fx.n), 1 + Math.floor(next(s) * fx.n)); break;
      case 'aoe': for (const m of foe.board) hit(s, m.id, fx.n); break;
      case 'quake': for (const m of p.board.concat(foe.board)) hit(s, m.id, fx.n + plus); break;
      case 'silence': if (t) silence(s, t); break;
      case 'discover': discover(s, side); break;
      case 'grow': if (src) grow(s, src, fx.n, fx.n); break;
      case 'coin': p.mana++; break;
      case 'execute': if (t) t.hp = 0; break;
      case 'sacrifice':
        if (!t) break;
        t.hp = 0;
        for (let i = 0; i < fx.n; i++) draw(s, side);
        break;
      case 'aegis':
        for (const m of p.board) {
          m.box = true;
          s.events.push({ e: 'shield', to: m.id });
        }
        armor(s, side, fx.n);
        break;
      case 'summon': summon(s, side, token(s, fx.token)); break;
      case 'reborn': if (!src.spent) summon(s, side, asCard(src), { hp: 1, spent: true }); break;
      case 'recall':
        for (let i = 0; i < fx.n && p.grave.length && p.board.length < BOARD; i++) summon(s, side, p.grave.pop());
        break;
      case 'morph': {
        if (!t) break;
        const board = s.sides[sideOf(s, t)].board;
        const toad = Object.assign(asMinion(token(s, 'toad')), { id: t.id, sick: t.sick, attacks: t.attacks });
        board[board.indexOf(t)] = toad;
        s.events.push({ e: 'morph', to: t.id, card: clone(toad) });
        break;
      }
      case 'bounce': {
        if (!t) break;
        const owner = sideOf(s, t);
        s.sides[owner].board = s.sides[owner].board.filter((m) => m !== t);
        s.events.push({ e: 'bounce', side: owner, id: t.id, card: asCard(t) });
        give(s, owner, asCard(t), true);
        break;
      }
    }
  }

  // убрать погибших, выполнить «Напоследок», проверить героев
  function sweep(s) {
    for (;;) {
      const dead = [];
      s.sides.forEach((p, side) => {
        for (const m of p.board) if (m.hp <= 0) dead.push([side, m]);
        p.board = p.board.filter((m) => m.hp > 0);
      });
      if (!dead.length) break;
      for (const [side, m] of dead) {
        s.events.push({ e: 'death', side, id: m.id });
        const back = m.fx && m.fx.t === 'reborn' && !m.spent;
        if (!m.token && !back) s.sides[side].grave.push(asCard(m));
        if (s.sides[side].hero === 'ash') hit(s, face(1 - side), 1);
      }
      for (const [side, m] of dead) if (m.fx && m.fx.on === 'death') effect(s, side, m.fx, undefined, m);
    }
    for (const p of s.sides) {
      for (const m of p.board) {
        if (m.fx && m.fx.on === 'frenzy' && !m.raged && m.hp < m.maxHp) {
          m.raged = true;
          grow(s, m, m.fx.n, 0);
        }
      }
      for (const m of p.board) {
        const want = p.board.reduce((n, o) => n + (o !== m && o.fx && o.fx.t === 'aura' ? o.fx.n : 0), 0);
        if (want !== m.aura) {
          grow(s, m, want - m.aura, 0);
          m.aura = want;
        }
      }
    }
    s.sides.forEach((p, side) => {
      if (p.hp <= 0 && s.winner === null) s.winner = 1 - side;
    });
  }
  function startTurn(s, side) {
    const p = s.sides[side];
    s.side = side;
    p.max = Math.min(MANA, p.max + 1);
    p.mana = Math.max(0, p.max - p.over);
    p.over = 0;
    p.swung = false;
    p.played = 0;
    p.used = false;
    for (const m of p.board) {
      m.sick = false;
      m.attacks = 0;
    }
    draw(s, side);
    if (p.hero === 'dealer') hit(s, toughest(s, side), 1);
    sweep(s);
  }
  function endTurn(s, side) {
    const p = s.sides[side];
    for (const m of p.board.slice()) {
      if (s.sides.some((q) => q.hp <= 0)) break; // бой решён: дальше не лечат и не бьют
      if (m.fx && m.fx.on === 'end') effect(s, side, m.fx, undefined, m);
    }
    if (p.hero === 'archon' && p.board.length >= 2) armor(s, side, 1);
    sweep(s);
    for (const m of p.board) m.frozen = false;
    if (s.winner !== null) return;
    if (s.turn >= TURNS) {
      // предохранитель: обычно усталость заканчивает раньше. Побеждает тот, у кого осталась большая доля здоровья, поровну — бот
      const [a, b] = s.sides;
      s.winner = a.hp / a.maxHp > b.hp / b.maxHp ? 0 : 1;
      return;
    }
    s.turn++;
    startTurn(s, 1 - side);
  }

  function init(seed, heroes, decks, diff) {
    const d = DIFF[diff] ? diff : 1;
    const s = {
      seed, diff: d, rng: hashed(seed + ':game'), turn: 1, side: 0, winner: null, nextId: 0, events: [],
      sides: [0, 1].map((side) => {
        const h = heroOf(heroes[side]);
        const hp = side ? Math.round(h.hp * DIFF[d].mult) : h.hp;
        return { hero: h.id, hp, maxHp: hp, armor: 0, mana: 0, max: 0, fatigue: 0, played: 0, used: false, swung: false, over: 0, mull: true, pending: null, weapon: null, secrets: [], deck: [], hand: [], board: [], grave: [] };
      }),
    };
    s.sides.forEach((p, side) => {
      p.deck = shuffle(decks[side], rng(seed + ':shuffle:' + side)).map((c) => Object.assign(clone(c), { id: ++s.nextId }));
    });
    for (let i = 0; i < START; i++) draw(s, 0);
    for (let i = 0; i < START + 1 + DIFF[d].extra; i++) draw(s, 1);
    s.sides[1].armor = d ? 5 : 0;
    s.sides[1].hand.push(Object.assign(clone(COIN), { id: ++s.nextId })); // второму — монетка
    startTurn(s, 0);
    return s;
  }

  // враг может выбрать целью только того, кто не скрыт
  const seen = (s, side) => s.sides[1 - side].board.filter((m) => !m.stealth);
  // цели свойства при розыгрыше: null — цель не нужна
  function targets(s, side, fx) {
    if (!fx || (fx.on && fx.on !== 'play')) return null;
    const mine = s.sides[side].board.map((m) => m.id);
    const theirs = seen(s, side).map((m) => m.id);
    if (fx.t === 'damage') return theirs.concat(face(1 - side));
    if (fx.t === 'buff' || fx.t === 'sacrifice') return mine;
    if (fx.t === 'morph' || fx.t === 'bounce') return theirs.concat(mine);
    if (fx.t === 'execute') return seen(s, side).filter((m) => m.atk >= fx.n).map((m) => m.id);
    if (fx.t === 'silence') return theirs;
    return null;
  }
  const canAttack = (m) => m.atk > 0 && !m.frozen && m.attacks < (m.kw === 'double' ? 2 : 1) && (!m.sick || m.kw === 'rush' || m.kw === 'charge');

  function moves(s, side) {
    if (s.winner !== null || side !== s.side) return [];
    const me = s.sides[side], out = [];
    // сначала замена стартовых карт: i — какие карты руки заменить (биты); потом раскопка: i — что взять
    if (me.mull) return Array.from({ length: 1 << me.hand.length }, (_, i) => ({ t: 'mulligan', i })).filter((m) => me.hand.every((c, k) => !(c.coin && m.i & (1 << k))));
    if (me.pending) return me.pending.map((_, i) => ({ t: 'pick', i }));
    const room = me.board.length < BOARD;
    me.hand.forEach((c, i) => {
      if (c.cost > me.mana || (c.type === 'minion' && !room)) return;
      if (c.type === 'spell' && c.fx.t === 'recall' && (!room || !me.grave.length)) return;
      if (c.fx && c.fx.on === 'secret' && (me.secrets.length >= SECRETS || me.secrets.some((x) => x.key === c.key))) return;
      (c.choose || [c.fx]).forEach((fx, o) => {
        const head = c.choose ? { t: 'play', i, o } : { t: 'play', i };
        const to = targets(s, side, fx);
        if (!to) return out.push(head);
        for (const t of to) out.push(Object.assign({ to: t }, head));
        // боец выходит и без цели: когда выбирать некого или свойство «можешь»; заклинание без цели не сыграть
        if (c.type === 'minion' && (!to.length || ['morph', 'bounce', 'sacrifice', 'silence'].includes(fx.t))) out.push(head);
      });
    });
    const power = heroOf(me.hero).power;
    if (!me.used && me.mana >= power.cost && (power.fx.t !== 'summon' || room)) {
      const to = targets(s, side, power.fx);
      if (to) for (const t of to) out.push({ t: 'power', to: t });
      else out.push({ t: 'power' });
    }
    const open = seen(s, side);
    const guards = open.filter((m) => m.kw === 'guard');
    for (const m of me.board) {
      if (!canAttack(m)) continue;
      const aim = (guards.length ? guards : open).map((x) => x.id);
      if (!guards.length && !(m.sick && m.kw === 'rush')) aim.push(face(1 - side));
      for (const to of aim) out.push({ t: 'attack', from: m.id, to });
    }
    if (me.weapon && !me.swung) {
      for (const to of (guards.length ? guards.map((x) => x.id) : open.map((x) => x.id).concat(face(1 - side)))) out.push({ t: 'attack', from: face(side), to });
    }
    out.push({ t: 'end' });
    return out;
  }

  function play(s, side, move) {
    const p = s.sides[side];
    const [card] = p.hand.splice(move.i, 1);
    const combo = p.played > 0;
    p.mana -= card.cost;
    p.played++;
    p.over += card.over || 0;
    if (card.fx && card.fx.on === 'secret') {
      p.secrets.push(card);
      s.events.push({ e: 'secret', side, i: move.i, card: clone(card) });
      if (combo && p.hero === 'blade') hit(s, face(1 - side), 2);
      return;
    }
    const ev = { e: 'play', side, i: move.i, card: clone(card) };
    if (move.to !== undefined) ev.to = move.to;
    s.events.push(ev);
    let m = null;
    if (card.type === 'minion') p.board.push(m = asMinion(card));
    if (card.type === 'weapon') p.weapon = card;
    if (combo && p.hero === 'blade') hit(s, face(1 - side), 2);
    if (card.type === 'spell' && !card.coin && reveal(s, 1 - side, 'counter')) return;
    const fx = card.choose ? card.choose[move.o] : card.fx;
    if (fx && (!fx.on || fx.on === 'play' || (fx.on === 'combo' && combo))) effect(s, side, fx, move.to, m, combo, card.type === 'spell');
    if (m && m.hp > 0 && p.board.includes(m)) {
      const trap = reveal(s, 1 - side, 'ambush');
      if (trap) hit(s, m.id, trap.fx.n);
    }
  }
  // удар героя оружием: боец отвечает, прочность тратится
  function swing(s, side, move) {
    const p = s.sides[side];
    const d = typeof move.to === 'string' ? null : find(s, move.to);
    p.swung = true;
    s.events.push({ e: 'attack', side, from: move.from, to: move.to });
    const back = d ? d.atk : 0;
    hit(s, move.to, p.weapon.atk);
    if (back) strike(s, 1 - side, d, face(side), back);
    if (--p.weapon.hp <= 0) p.weapon = null;
    s.events.push({ e: 'weapon', side, weapon: clone(p.weapon) });
  }
  function attack(s, side, move) {
    if (typeof move.from === 'string') return swing(s, side, move);
    const a = find(s, move.from);
    const d = typeof move.to === 'string' ? null : find(s, move.to);
    a.attacks++;
    a.stealth = false;
    s.events.push({ e: 'attack', side, from: move.from, to: move.to });
    if (!d && reveal(s, 1 - side, 'snare')) {
      a.hp = 0;
      return;
    }
    const back = d ? d.atk : 0;
    strike(s, side, a, move.to, a.atk);
    if (d && a.kw === 'freeze') {
      d.frozen = true;
      s.events.push({ e: 'freeze', to: d.id });
    }
    if (back) strike(s, 1 - side, d, a.id, back);
  }
  function strike(s, side, src, to, n) {
    const done = hit(s, to, n);
    if (!done) return;
    if (src.kw === 'poison' && typeof to === 'number') find(s, to).hp = Math.min(0, find(s, to).hp);
    if (src.kw === 'lifesteal') heal(s, side, done);
  }

  function apply(state, side, move) {
    if (!move || !moves(state, side).some((m) => m.t === move.t && m.i === move.i && m.o === move.o && m.from === move.from && m.to === move.to)) return null;
    const s = clone(Object.assign({}, state, { events: [] }));
    if (move.t === 'end') {
      endTurn(s, side);
      return s;
    }
    if (move.t === 'mulligan') {
      const p = s.sides[side];
      const old = p.hand.filter((_, i) => move.i & (1 << i));
      p.hand = p.hand.filter((_, i) => !(move.i & (1 << i)));
      const fresh = p.deck.splice(0, old.length);
      p.hand.push(...fresh);
      p.deck = shuffle(p.deck.concat(old), () => next(s));
      p.mull = false;
      s.events.push({ e: 'mulligan', side, n: old.length, hand: clone(p.hand) });
      return s;
    }
    if (move.t === 'pick') {
      const p = s.sides[side];
      const card = p.pending[move.i];
      p.pending = null;
      give(s, side, card, true); // не из колоды
      return s;
    }
    if (move.t === 'play') play(s, side, move);
    else if (move.t === 'attack') attack(s, side, move);
    else {
      const p = s.sides[side], power = heroOf(p.hero).power;
      p.mana -= power.cost;
      p.used = true;
      s.events.push(Object.assign({ e: 'power', side, hero: p.hero }, move.to === undefined ? {} : { to: move.to }));
      effect(s, side, power.fx, move.to, null, false);
    }
    sweep(s);
    return s;
  }

  const worth = (m) => m.atk + m.hp + (m.kw || m.fx ? 1 : 0);
  // свой ход оружием: лицо — всегда, бойца — если добивает и герой не на последнем издыхании
  function rateSwing(s, side, move) {
    const me = s.sides[side], foe = s.sides[1 - side];
    if (typeof move.to === 'string') return me.weapon.atk >= foe.hp + foe.armor ? 1000 : 9;
    const t = find(s, move.to);
    if (t.box || me.weapon.atk < t.hp || me.hp + me.armor <= t.atk + 6) return t.kw === 'guard' && me.hp + me.armor > t.atk + 6 ? 1 : 0;
    return 20 + worth(t) - t.atk;
  }
  // насколько хорош ход для жадного бота; 0 и меньше — не делать
  function rate(s, side, move, skill) {
    const me = s.sides[side], foe = s.sides[1 - side];
    if (move.t === 'attack' && typeof move.from === 'string') return rateSwing(s, side, move);
    const hero1 = typeof move.to === 'string';
    const t = move.to === undefined || hero1 ? null : find(s, move.to);
    const ours = !!t && me.board.some((m) => m.id === t.id);
    const life = foe.hp + foe.armor;
    if (move.t === 'attack') {
      const a = find(s, move.from);
      if (skill === 0) return hero1 ? 10 : 5;
      if (hero1) {
        const reach = me.board.filter((m) => canAttack(m) && !(m.sick && m.kw === 'rush')).reduce((n, m) => n + m.atk, 0);
        return reach >= life ? 1000 : 10 + a.atk;
      }
      const kill = !t.box && (a.atk >= t.hp || a.kw === 'poison');
      const die = !a.box && t.atk > 0 && (t.atk >= a.hp || t.kw === 'poison');
      if (kill && !die) return 40 + worth(t) - worth(a) / 100;
      if (skill === 2 && kill && worth(t) >= worth(a) - 1) return 30 + worth(t) - worth(a);
      if (skill === 2 && t.box && !die) return 12;
      return t.kw === 'guard' ? 2 + (kill ? 1 : 0) : 0;
    }
    const isPower = move.t === 'power';
    const c = isPower ? heroOf(me.hero).power : me.hand[move.i];
    if (skill === 0 && (isPower || me.played > 0)) return 0; // слабый — одна карта за ход и без силы героя
    let v = isPower ? 50 : 100 + c.cost * 2;
    if (c.type === 'weapon') return me.weapon ? 0 : v;
    if (c.coin) return skill > 0 && me.hand.some((x) => !x.coin && x.cost === me.mana + 1) ? 200 : 0; // слабый играет одну карту за ход
    const fx = c.choose ? c.choose[move.o] : c.fx;
    if (!fx) return v;
    const isSpell = c.type === 'spell';
    const combo = me.played > 0;
    if (fx.combo || fx.on === 'combo') v += combo ? 4 : -8; // комбо лучше вторым
    if (fx.on === 'end' && fx.t === 'self') return me.hp + me.armor > 8 ? v : 0;
    if (fx.on && fx.on !== 'play') return v;
    switch (fx.t) {
      case 'damage': {
        const n = combo && fx.combo ? fx.combo : fx.n;
        if (hero1) return n >= life && skill > 0 ? 1000 : v + 1;
        if (!t) return v;
        if (ours) return 0;
        if (!t.box && n >= t.hp) return v + worth(t);
        return isSpell || isPower ? 0 : v;
      }
      case 'ping': return fx.n >= life ? 1000 : v;
      case 'buff': return ours ? v + (canAttack(t) ? 5 : 0) + t.atk / 10 : 0;
      case 'morph':
      case 'bounce': return !t ? v : !ours && worth(t) >= 7 ? v + worth(t) : 0;
      case 'sacrifice': return !t ? v : (t.token || (t.fx && t.fx.on === 'death')) && me.hand.length < HAND - 1 ? v + 3 : 0;
      case 'execute': return v + worth(t);
      case 'quake': {
        const lost = (p) => p.board.reduce((n, m) => n + (!m.box && m.hp <= fx.n ? worth(m) : 0), 0);
        const gain = lost(foe) - lost(me);
        return gain > 0 ? v + gain : 0;
      }
      case 'wheel': return foe.board.length >= me.board.length ? v : 0;
      case 'aegis': return me.board.length ? v : 0;
      case 'summon': return v + 5;
      case 'silence': return !t ? v : t.kw || t.fx || t.atk > t.base[0] ? v + worth(t) : 0;
      case 'grow': return v + 3;
      default: return v;
    }
  }
  // следующий ход бота (звать, пока ход его); смотрит только на стол, героев и свою руку
  function bot(state, side) {
    const list = moves(state, side);
    if (!list.length) return null;
    const me = state.sides[side];
    // меняет дорогое, берёт из раскопки самое дорогое из посильного
    if (me.mull) return { t: 'mulligan', i: me.hand.reduce((n, c, i) => n | (!c.coin && c.cost > 3 ? 1 << i : 0), 0) };
    if (me.pending) {
      const score = (c) => (c.cost <= me.max + 1 ? 100 + c.cost : -c.cost);
      return { t: 'pick', i: me.pending.reduce((best, c, i) => (score(c) > score(me.pending[best]) ? i : best), 0) };
    }
    const skill = side === 1 ? DIFF[state.diff].skill : 2;
    let best = list[list.length - 1], top = 0;
    for (const m of list) {
      if (m.t === 'end') continue;
      const v = rate(state, side, m, skill);
      if (v > top) {
        top = v;
        best = m;
      }
    }
    return best;
  }

  root.CasualDuel = { BASE, COIN, DIFF, HEROES, KW, TOKENS, DECK, COPIES, pool, customDeck, buildDeck, botDeck, botHero, init, apply, moves, bot };
})(typeof window !== 'undefined' ? window : globalThis);
