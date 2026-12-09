// Казуал Хаб: «Васян-сапёр» (страница /games/mines/, игра — games/mines/app.js, правила — rules.js).
// Поле 9×9, 10 огурцов, победа — открыть все клетки без огурцов. Счёт — за победу: WIN_BASE минус секунды (не меньше
// WIN_MIN), проигрыш — 0. Победа быстрее MIN_WIN_MS не бывает (числа — те же в games/mines/app.js, сверяет
// tests/game-simple.test.mjs).
import { makeSimpleGame } from './game-simple.js';

export const WIN_BASE = 300, WIN_MIN = 10, MIN_WIN_MS = 3000;
export const winScore = (ms) => Math.max(WIN_MIN, WIN_BASE - Math.floor(ms / 1000));
export const makeMinesRoutes = makeSimpleGame({
  id: 'mines', kind: 'mines_win', playMin: 1,
  check: (score, ms) => {
    if (score === 0) return '';
    if (ms < MIN_WIN_MS) return 'Так быстро поле не расчистить.';
    return score > winScore(ms) ? 'Столько очков за это время не набрать.' : '';
  },
});
