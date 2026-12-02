/* Казуал Хаб: правила «Тыгыдыка» — прыжок, полки, что где лежит (игра — app.js). Потолок высоты по времени (CLIMB,
   maxScore) — копия из functions/_lib/game-tygydyk.js: по нему сервер проверяет счёт; tests/game-tygydyk.test.mjs сверяет
   их и проверяет, что даже «идеальный» Васян с этими прыжками, кормом и тыгыдыком не поднимается быстрее потолка. Мир — 120×180 пикселей (вертикально),
   y растёт вниз, высота — минус y; скорости — пикселей в секунду. */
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
  window.CasualTygydykRules = Object.freeze({ W, H, CLIMB, MAX_MS, maxScore, JUMP, GAP, WIDTH, odds, DECOY, LOOT, HAZ, ZOOM });
})();
