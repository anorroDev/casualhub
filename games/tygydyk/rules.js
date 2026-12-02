/* Казуал Хаб: правила «Тыгыдыка» — прыжок, полки, что где лежит (игра — app.js). Потолок высоты по времени (CLIMB,
   maxScore) — копия из functions/_lib/game-tygydyk.js: по нему сервер проверяет счёт; tests/game-tygydyk.test.mjs сверяет
   их и проверяет, что даже «идеальный» Васян с этими прыжками, кормом и тыгыдыком не поднимается быстрее потолка. Мир — 120×180 пикселей (вертикально),
   y растёт вниз, высота — минус y; скорости — пикселей в секунду. Сложность (DIFF) меняет только опасности, плашки,
   мокрые полки, ширину полок и коробки. */
(() => {
  const W = 120, H = 180;
  const CLIMB = { px: 10, vmax: 250, lead: 2 };
  const MAX_MS = 2 * 3600e3;
  const maxScore = (ms) => Math.ceil((Math.max(0, Math.min(MAX_MS, +ms || 0)) / 1000 + CLIMB.lead) * CLIMB.vmax / CLIMB.px);
  // g — тяжесть; v — обычный отскок; spring — с рыбкой; button — множитель кнопки-пружины; rocket и rocketSec — «тыгыдык»;
  // run — бег вбок, acc — разгон; wet — во сколько раз медленнее мокрый; slip — сколько секунд несёт с мокрой полки
  const JUMP = { g: 520, v: 262, spring: 420, button: 1.55, rocket: 260, rocketSec: 2.4, run: 118, acc: 900, wet: 0.6, slip: 0.45 };
  // промежуток между полками: от min внизу до max на высоте grow (пикселей), всегда меньше высоты обычного прыжка
  const GAP = { min: 16, max: 52, grow: 3000 };
  // ширина полок: карточка, плашка (ездит), мокрая полка, кнопка-пружина, «тост» (ломается)
  const WIDTH = { card: 24, pill: 22, wet: 26, button: 16, toast: 22 };
  // доли видов полок от сложности d (0 внизу … 1 на высоте GAP.grow): ездящих, мокрых и кнопок; остальное — карточки
  const odds = (d) => ({ pill: 0.08 + 0.32 * d, wet: 0.05 + 0.15 * d, button: 0.07 });
  // лишняя полка рядом (ловушка): шанс и что на ней — «тост» или карточка с огурцом (огурцы — с высоты cukeFrom)
  const DECOY = { p0: 0.25, pK: 0.2, cuke: 0.32, cukeFrom: 600 };
  // что лежит на полке: корм, рыбка (прыжок выше), коробка (защита от одного удара)
  const LOOT = { food: 0.3, fish: 0.04, box: 0.03 };
  // пылесосы-дроны — с высоты droneFrom, шанс на ряд полок; тучки с каплями — с высоты cloudFrom, раз в cloudEvery секунд
  const HAZ = { droneFrom: 1500, drone0: 0.06, droneK: 0.06, droneSpd: [24, 46], cloudFrom: 3000, cloudEvery: [6, 10], wetSec: 2.5 };
  const ZOOM = 8; // сколько корма до «тыгыдыка»
  // сложность: 0 «Казуальный» … 4 «Хардкорщик» (названия — games/diff.js, «в зачёт» — functions/_lib/game-diff.js). Множители
  // к числам выше: from — высоты, с которых начинаются огурцы, пылесосы и тучки (DECOY.cukeFrom, HAZ.droneFrom, cloudFrom);
  // cuke — доля ловушек с огурцом, decoy — шанс ловушки рядом с полкой; drone и droneSpd — шанс пылесоса на ряд и его
  // скорость; pill — скорость плашек; wet — доля мокрых полок; width — ширина полок; box — доля коробок. Прыжок, промежутки
  // между полками, корм, рыбки и кнопки — одни на всех: на них стоит потолок высоты по времени (CLIMB), и «идеальный» Васян
  // из tests/game-tygydyk.test.mjs на любой сложности поднимается одинаково. У «Дефолтного» всё ×1 — прежняя игра
  const DIFF = Object.freeze([
    { id: 'casual', desc: 'Огурцов и пылесосов меньше, полки шире, плашки медленнее', from: 1.7, cuke: 0.5, decoy: 0.8, drone: 0.5, droneSpd: 0.8, pill: 0.75, wet: 0.6, width: 1.2, box: 1.5 },
    { id: 'default', desc: 'Как задумано', from: 1, cuke: 1, decoy: 1, drone: 1, droneSpd: 1, pill: 1, wet: 1, width: 1, box: 1 },
    { id: 'hard', desc: 'Огурцов и пылесосов больше, плашки быстрее', from: 0.75, cuke: 1.3, decoy: 1.15, drone: 1.35, droneSpd: 1.12, pill: 1.15, wet: 1.3, width: 0.92, box: 0.8 },
    { id: 'cruel', desc: 'Ловушек ещё больше, полки уже, коробок меньше', from: 0.55, cuke: 1.6, decoy: 1.3, drone: 1.7, droneSpd: 1.24, pill: 1.3, wet: 1.6, width: 0.85, box: 0.6 },
    { id: 'hardcore', desc: 'Огурцы почти с самого низа, узкие полки, быстрые пылесосы', from: 0.35, cuke: 2, decoy: 1.45, drone: 2.1, droneSpd: 1.36, pill: 1.45, wet: 1.9, width: 0.78, box: 0.4 },
  ].map((d) => Object.freeze(d)));
  window.CasualTygydykRules = Object.freeze({ W, H, CLIMB, MAX_MS, maxScore, JUMP, GAP, WIDTH, odds, DECOY, LOOT, HAZ, ZOOM, DIFF });
})();
