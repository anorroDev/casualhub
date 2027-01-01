// Казуал Хаб: «Затопленный подвал» (страница /games/cellar/, игра — games/cellar/app.js).
// Счёт: зачищенные комнаты×10 + враги + боссы×100 + 200 за победу. Потолок по времени щедрый, но конечный:
// на трёх этажах не больше ~30 комнат (300), ~180 врагов, 3 боссов (300) и победы (200).
import { makeSimpleGame } from './game-simple.js';

export const PLAY_MIN = 30, MAX_SCORE = 1200;
export const maxScore = (ms) => Math.min(MAX_SCORE, 150 + 12 * Math.floor(ms / 1000));
export const makeCellarRoutes = makeSimpleGame({
  id: 'cellar', kind: 'cellar_play', playMin: PLAY_MIN,
  check: (score, ms) => (score > maxScore(ms) ? 'Столько очков за это время не набрать.' : ''),
});
