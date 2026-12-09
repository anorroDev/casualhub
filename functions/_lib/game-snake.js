// Казуал Хаб: «Змейка с Васяном» (страница /games/snake/, игра — games/snake/app.js, правила — rules.js).
// Васян-змейка ест кусочки корма; счёт — съеденные. Шаг змейки — STEP_MS, так что съесть больше ms/STEP_MS + 1 нельзя
// (игра ходит не быстрее, см. games/snake/app.js; проверяет tests/game-simple.test.mjs).
import { makeSimpleGame } from './game-simple.js';

export const STEP_MS = 80, PLAY_MIN = 5;
export const maxScore = (ms) => Math.floor(ms / STEP_MS) + 1;
export const makeSnakeRoutes = makeSimpleGame({
  id: 'snake', kind: 'snake_play', playMin: PLAY_MIN,
  check: (score, ms) => (score > maxScore(ms) ? 'Столько корма за это время не съесть.' : ''),
});
