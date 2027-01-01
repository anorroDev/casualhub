/* Казуал Хаб: правила «Васян Арены» — волны, враги, оружие, вещи, улучшения и цены (игра — app.js). Время волн, стаи
   и очки (WAVES … scoreOf) — копия из functions/_lib/game-arena.js: по ним сервер проверяет счёт, а tests/game-arena.test.mjs
   сверяет. Остальное — только для страницы. Мир — 240×160 пикселей спрайтов, скорости — пикселей в секунду. */
(() => {
  // ---------- волны (как на сервере) ----------
  const WAVES = 15, BOSS_WAVES = [5, 10, 15];
  const SPAWN = { first: 0.6, gap0: 2.4, gapK: 0.1, gapMin: 0.8, size0: 2, sizeK: 3, quiet: 1, bossGap: 1.5, summon: [6, 3] };
  const SCORE = { wave: 100, kill: 1, boss: 150, win: 500 };
  const waveTime = (i) => Math.min(55, 17 + 3 * i);
  const gapOf = (i) => Math.max(SPAWN.gapMin, SPAWN.gap0 - SPAWN.gapK * i) * (BOSS_WAVES.includes(i) ? SPAWN.bossGap : 1);
  const sizeOf = (i) => SPAWN.size0 + Math.floor(i / SPAWN.sizeK);
  function groupsIn(i, t) {
    const end = Math.min(t, waveTime(i) - SPAWN.quiet);
    return end < SPAWN.first ? 0 : Math.floor((end - SPAWN.first) / gapOf(i) + 1e-9) + 1;
  }
  const summonsIn = (i, t) => (BOSS_WAVES.includes(i) ? Math.floor(Math.max(0, t) / SPAWN.summon[0] + 1e-9) * SPAWN.summon[1] : 0);
  const scoreOf = ({ waves, kills, bosses, win }) => waves * SCORE.wave + kills * SCORE.kill + bosses * SCORE.boss + (win ? SCORE.win : 0);
  // сложность: hp, dmg, spd — множители здоровья, урона и скорости врагов и пылесоса; heal — какая доля здоровья
  // возвращается в начале каждой волны после первой; score — множитель счёта. id, score и rated — копия DIFF из
  // functions/_lib/game-arena.js: на «Казуальном» (rated: false) волны и победа не идут в «Неделю игр», опыта за победу нет
  const DIFF = [
    { id: 'casual', name: 'Казуальный', desc: 'Враги слабее и медленнее', hp: 0.65, dmg: 0.6, spd: 0.9, heal: 1, score: 0.5, rated: false },
    { id: 'default', name: 'Дефолтный', desc: 'Как задумано', hp: 1, dmg: 1, spd: 1, heal: 1, score: 1, rated: true },
    { id: 'hard', name: 'Сложный', desc: 'Враги крепче, быстрее и больнее бьют', hp: 1.35, dmg: 1.25, spd: 1.07, heal: 1, score: 1.5, rated: true },
    { id: 'cruel', name: 'Жестокий', desc: 'Ещё злее, а между волнами лечишься наполовину', hp: 1.75, dmg: 1.5, spd: 1.13, heal: 0.5, score: 2, rated: true },
    { id: 'hardcore', name: 'Хардкорщик', desc: 'Для тех, кто не боится: лечения между волнами почти нет', hp: 2.2, dmg: 1.8, spd: 1.2, heal: 0.25, score: 3, rated: true },
  ];
  const scoreIn = (run, d) => Math.round(scoreOf(run) * (DIFF[d] || DIFF[1]).score);
  // секунды волны, когда выходят стаи (столько же, сколько groupsIn за всю волну)
  function groupTimes(i) {
    const out = [], n = groupsIn(i, waveTime(i));
    for (let k = 0; k < n; k++) out.push(SPAWN.first + k * gapOf(i));
    return out;
  }

  // ---------- враги ----------
  // hp, spd — скорость, dmg — урон касанием, r — радиус, from — с какой волны, w — как часто среди стаи, food — сколько корма
  // падает. Корнишон прыгает (hop: раз в столько секунд, скорость прыжка, сколько длится), пульверизатор держится поодаль
  // и брызгает (shoot: перезарядка, скорость капли; капля делает «мокрым»), фен разгоняется и летит рывком (dash:
  // замах, скорость, длительность, перерыв), робот-пылесос толстый и медленный
  const ENEMIES = {
    cuke: { name: 'Огурец', hp: 5, spd: 30, dmg: 1, r: 5, from: 1, w: 10, food: 1 },
    pickle: { name: 'Корнишон', hp: 3, spd: 8, dmg: 1, r: 4, from: 3, w: 6, food: 1, hop: [1.1, 125, 0.24] },
    spray: { name: 'Пульверизатор', hp: 7, spd: 26, dmg: 1, r: 5, from: 4, w: 4, food: 1, shoot: [2.4, 82], keep: [58, 78] },
    dryer: { name: 'Фен', hp: 10, spd: 20, dmg: 2, r: 6, from: 6, w: 3, food: 2, dash: [0.6, 175, 0.5, 2.6] },
    robo: { name: 'Робот-пылесос', hp: 30, spd: 14, dmg: 2, r: 7, from: 8, w: 2, food: 4 },
  };
  // босс-пылесос: здоровье на 5-й, 10-й и 15-й волне; раз в suck[0] с всасывает (suck[1] с тянет к себе со скоростью
  // suck[2] и пугает), раз в dash[0] с бросается (замах, скорость), раз в summon (SPAWN) зовёт огурцы. Волна с ним не
  // кончится, пока он цел: время вышло — пылесос злится (скорость ×rage[0], всасывает и бросается в rage[1] раза чаще),
  // но подмогу больше не зовёт — её сервер считает только во время волны
  const BOSS = { name: 'Лысый Барон', hp: [260, 640, 1300], spd: 19, dmg: 3, r: 12, food: 30, suck: [7, 1.6, 46], dash: [9, 0.7, 150, 0.6], rage: [1.35, 1.6] };
  // с волной враги крепче: здоровье ×(1 + hpK·(i − 1)), урон касанием +1 раз в dmgEvery волн
  const GROW = { hpK: 0.22, dmgEvery: 5 };

  // ---------- Васян ----------
  // hp — здоровье; dmg, as, spd, melee, ranged, pick, coins — проценты (урон, скорость атаки, скорость бега, урон вблизи,
  // урон издалека, радиус сбора, лишние монетки); armor — броня; range — дальность (пикселей); crit и dodge — шансы, %;
  // regen — восстановление (1 здоровья раз в 10/regen с); steal — вампиризм, % (шанс вылечить 1 при попадании); luck —
  // удача (чаще редкое в магазине и среди улучшений)
  const BASE = { hp: 12, dmg: 0, as: 0, spd: 0, melee: 0, ranged: 0, armor: 0, range: 0, crit: 5, dodge: 0, regen: 0, steal: 0, pick: 0, luck: 0, coins: 0 };
  const SPEED = 72, PICK = 22, INV = 0.6, SLOTS = 6;
  const STAT_NAMES = { hp: 'Здоровье', dmg: 'Урон', as: 'Скорость атаки', spd: 'Скорость бега', melee: 'Урон вблизи', ranged: 'Урон издалека',
    armor: 'Броня', range: 'Дальность', crit: 'Крит', dodge: 'Уклонение', regen: 'Восстановление', steal: 'Вампиризм', pick: 'Радиус сбора', luck: 'Удача', coins: 'Монетки' };
  const PCT = new Set(['dmg', 'as', 'spd', 'melee', 'ranged', 'crit', 'dodge', 'steal', 'pick', 'coins']);
  const CAP = { dodge: 60, crit: 100, as: [-50, 300], spd: [-50, 150] };

  // ---------- оружие ----------
  // kind: melee — удар по дуге (arc — ширина, радианы), shot — снаряд (bounce — отскоков к следующему врагу, pierce —
  // насквозь, boomerang — возвращается), aura — волна вокруг, beam — луч. dmg и cd — у I ступени; ступени I–IV — урон
  // ×TIER_DMG, перезарядка ×TIER_CD; у клубка отскоков и у кости «насквозь» — +1 за ступень. price — цена I ступени
  const TIER_DMG = [1, 1.7, 2.8, 4.5], TIER_CD = [1, 0.92, 0.84, 0.75], TIER_NAMES = ['I', 'II', 'III', 'IV'];
  const WEAPONS = {
    paw: { name: 'Лапа', kind: 'melee', dmg: 7, cd: 0.95, range: 24, arc: 1.5, knock: 46, price: 14 },
    claws: { name: 'Когти', kind: 'melee', dmg: 3, cd: 0.4, range: 18, arc: 1.1, knock: 10, price: 15 },
    yarn: { name: 'Клубок', kind: 'shot', dmg: 5, cd: 1.15, range: 96, speed: 130, bounce: 1, price: 16 },
    bone: { name: 'Рыбья кость', kind: 'shot', dmg: 4, cd: 0.8, range: 116, speed: 190, pierce: 1, price: 16 },
    fish: { name: 'Рыбка-бумеранг', kind: 'shot', dmg: 6, cd: 1.5, range: 82, speed: 125, boomerang: true, pierce: 99, price: 20 },
    hiss: { name: 'Шипение', kind: 'aura', dmg: 4, cd: 1.7, range: 30, knock: 64, price: 18 },
    laser: { name: 'Лазерная указка', kind: 'beam', dmg: 8, cd: 1.4, range: 150, price: 22 },
    club: { name: 'Дубина', kind: 'melee', dmg: 14, cd: 1.8, range: 26, arc: 2.2, knock: 90, price: 20 },
    bomb: { name: 'Мятная бомба', kind: 'bomb', dmg: 9, cd: 2.1, range: 90, speed: 110, blast: 26, price: 22 },
    sling: { name: 'Рогатка', kind: 'shot', dmg: 8, cd: 1.3, range: 130, speed: 230, knock: 40, price: 19 },
  };
  const START = ['paw', 'yarn', 'bone'];

  // ---------- вещи ----------
  // r — редкость (0 обычная … 3 легендарная), st — что меняет; life — один раз за забег встаёт с половиной здоровья
  const RARITY = ['Обычная', 'Редкая', 'Эпическая', 'Легендарная'];
  const ITEMS = {
    scratcher: { name: 'Когтеточка', r: 0, st: { dmg: 8 } },
    bell: { name: 'Колокольчик', r: 0, st: { as: 8 } },
    pillow: { name: 'Подушка', r: 0, st: { hp: 3 } },
    mint: { name: 'Мята', r: 0, st: { spd: 6 } },
    magnet: { name: 'Магнит-рыбка', r: 0, st: { pick: 35 } },
    dot: { name: 'Лазерная точка', r: 0, st: { range: 14 } },
    box: { name: 'Коробка', r: 0, st: { armor: 1 } },
    socks: { name: 'Носки', r: 0, st: { spd: 10, armor: -1 } },
    cap: { name: 'Колпак', r: 0, st: { luck: 10 } },
    warmbowl: { name: 'Миска с подогревом', r: 1, st: { regen: 1 } },
    valerian: { name: 'Валерьянка', r: 1, st: { steal: 4 } },
    scarf: { name: 'Шарфик', r: 1, st: { dodge: 6 } },
    mouse: { name: 'Мышка на верёвочке', r: 1, st: { crit: 6 } },
    tail: { name: 'Пушистый хвост', r: 1, st: { hp: 5, armor: 1, spd: -3 } },
    alarm: { name: 'Будильник', r: 1, st: { as: 10, spd: 5 } },
    remote: { name: 'Пульт', r: 1, st: { range: 20, ranged: 8 } },
    tin: { name: 'Консервная банка', r: 1, st: { hp: 4, regen: 1, spd: -4 } },
    crown: { name: 'Корона', r: 2, st: { coins: 20, luck: 15 } },
    catnip: { name: 'Кошачья мята', r: 2, st: { dmg: 18, hp: -2 } },
    energy: { name: 'Энергетик', r: 2, st: { as: 22, armor: -1 } },
    bed: { name: 'Лежанка', r: 2, st: { regen: 2, hp: 4 } },
    slipper: { name: 'Тапок', r: 2, st: { melee: 30 } },
    nine: { name: 'Девять жизней', r: 3, st: { hp: 2 }, life: 1 },
    sharp: { name: 'Острые когти', r: 3, st: { crit: 12, dmg: 10 } },
    goldfish: { name: 'Золотая рыбка', r: 3, st: { coins: 35, luck: 25, pick: 40 } },
  };
  // улучшения за уровень: характеристика и прибавка у обычного; у редкого и выше — ×UP_MUL
  const UPGRADES = [['hp', 3], ['dmg', 6], ['as', 6], ['spd', 5], ['armor', 1], ['range', 12], ['crit', 4], ['dodge', 4], ['regen', 1], ['steal', 3], ['pick', 25], ['luck', 8]];
  const UP_MUL = [1, 1.6, 2.4, 3.5];
  const upValue = (base, r) => Math.max(1, Math.round(base * UP_MUL[r]));
  // опыта до следующего уровня
  const need = (lv) => 6 + 4 * lv;

  // ---------- магазин ----------
  // цена вещи — по редкости, оружия — по ступени; дорожает на waveK с каждой волной. Перебросить витрину — reroll[0] + волна,
  // и дороже на reroll[1] за каждый раз в этом магазине. Продать оружие — за sell от цены
  const PRICE = { item: [12, 26, 48, 85], tier: [1, 2, 3.6, 6.2], waveK: 0.09, reroll: [2, 1], sell: 0.4, weapon: 0.35 };
  const priceAt = (base, wave) => Math.max(1, Math.round(base * (1 + PRICE.waveK * (wave - 1))));
  // веса редкостей на этой волне при этой удаче (обычные — всегда 100)
  function rarityWeights(wave, luck) {
    const k = 1 + Math.max(0, luck) / 50;
    return [100, (10 + 4 * wave) * k, wave >= 4 ? (2 + 1.5 * (wave - 3)) * k : 0, wave >= 8 ? (0.5 + 0.8 * (wave - 7)) * k : 0];
  }
  // ступень оружия в витрине: с 6-й волны бывает II, с 10-й — III, с 13-й — IV
  function tierWeights(wave) { return [100, wave >= 6 ? 6 * (wave - 5) : 0, wave >= 10 ? 4 * (wave - 9) : 0, wave >= 13 ? 3 * (wave - 12) : 0]; }

  // ---------- эффекты ----------
  // на секунды: «мокрый» (−40 % скорости бега, от капли пульверизатора), «испуг» (оружие перезаряжается вдвое дольше, от
  // пылесоса), «сытость» (+1 здоровья в секунду, банка корма), «ярость» (+40 % скорости атаки, кошачья мята с пола)
  const BUFFS = { wet: { name: 'Мокрый', sec: 2.5, bad: true }, scared: { name: 'Испуг', sec: 2.2, bad: true }, fed: { name: 'Сытость', sec: 4 }, frenzy: { name: 'Ярость', sec: 5 } };
  // что ещё падает с врагов, кроме корма: банка — шанс can, с робота-пылесоса — всегда; мята — шанс nip
  const DROPS = { can: 0.012, nip: 0.01 };

  window.CasualArenaRules = Object.freeze({
    WAVES, BOSS_WAVES, SPAWN, SCORE, waveTime, gapOf, sizeOf, groupsIn, summonsIn, scoreOf, groupTimes, DIFF, scoreIn,
    ENEMIES, BOSS, GROW, BASE, SPEED, PICK, INV, SLOTS, STAT_NAMES, PCT, CAP,
    TIER_DMG, TIER_CD, TIER_NAMES, WEAPONS, START, RARITY, ITEMS, UPGRADES, UP_MUL, upValue, need,
    PRICE, priceAt, rarityWeights, tierWeights, BUFFS, DROPS,
  });
})();
