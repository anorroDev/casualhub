// Казуал Хаб: «Змейка с Васяном» (страница /games/snake/, игра — games/snake/app.js, правила — rules.js).
// Васян-змейка ест кусочки корма; счёт — съеденные. Шаг змейки — STEP_MS, так что съесть больше ms/STEP_MS + 1 нельзя
// (игра ходит не быстрее, см. games/snake/app.js; проверяет tests/game-simple.test.mjs).
import { makeSimpleGame } from './game-simple.js';

export const STEP_MS = 80, PLAY_MIN = 5;
// не меньше шага на кусок, а шаг ускоряется постепенно (150→90 мс в игре, здесь на 10 мс снисходительнее); поле 16×16
export const CELLS = 256;
export const maxScore = (ms) => {
  let n = 0;
  for (let t = 0; n < CELLS; n++) { t += Math.max(STEP_MS, 140 - 3 * n); if (t > ms) break; }
  return n + 1;
};
export const makeSnakeRoutes = makeSimpleGame({
  id: 'snake', kind: 'snake_play', playMin: PLAY_MIN,
  check: (score, ms) => (score > maxScore(ms) ? 'Столько корма за это время не съесть.' : ''),
});
