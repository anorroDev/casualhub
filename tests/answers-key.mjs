// Ключ зашифрованных ответов игр (functions/_lib/answers.js) для тестов: переменная ANSWERS_KEY или secret/answers.key.
// Нет ключа — тесты, которым нужны ответы (загадки, «Угадай по пикселям», «Хронология», решения «Логики Васяна»),
// пропускаются: NO_KEY — причина для { skip }. ANSWERS_KEY=none — прогнать так, как будто ключа нет.
// Решатель «Логики» — тоже только локально (secret/logic-solver.mjs); нет его — solve = null.
import { readFileSync, existsSync } from 'node:fs';

const env = process.env.ANSWERS_KEY;
const keyFile = new URL('../secret/answers.key', import.meta.url);
export const ANSWERS_KEY = env === 'none' ? '' : env || (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '');
export const NO_KEY = ANSWERS_KEY ? false : 'нет ключа ответов (secret/answers.key или ANSWERS_KEY)';
const solverFile = new URL('../secret/logic-solver.mjs', import.meta.url);
export const solve = env !== 'none' && existsSync(solverFile) ? (await import(solverFile.href)).solve : null;
