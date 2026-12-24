// Казуал Хаб: сложность Игр Казуала — пять уровней, одни на все игры (страница — games/diff.js, CasualDiff). Что меняется
// в самой игре, решают правила игры (по номеру уровня); здесь — то, что нужно серверу:
// score — множитель счёта (только у игр, где счёт — очки: «Васянская рыбалка», «Огуречная оборона», «Васян Арена»);
// rated — идёт ли результат в «Неделю игр», рекорды для достижений и опыт за них. «Казуальный» — тренировка: опыт только
// за саму игру. «Дефолтный» — игра такой, какой была до сложностей: строки, записанные раньше, — его.
export const DIFF = [
  { id: 'casual', score: 0.5, rated: false },
  { id: 'default', score: 1, rated: true },
  { id: 'hard', score: 1.5, rated: true },
  { id: 'cruel', score: 2, rated: true },
  { id: 'hardcore', score: 3, rated: true },
];
export const DIFF_DEF = 1;
// уровень из запроса: целое 0–4, иначе «Дефолтный»
export const diffOf = (v) => (Number.isInteger(v) && v >= 0 && v < DIFF.length ? v : DIFF_DEF);
export const isRated = (d) => DIFF[diffOf(d)].rated;
// очки с множителем сложности
export const scoreIn = (score, d) => Math.round(score * DIFF[diffOf(d)].score);
