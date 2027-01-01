// Казуал Хаб: «Васян-сапёр» (страница /games/mines/, игра — games/mines/app.js, правила — rules.js).
// Поле 9×9, 10 огурцов, победа — открыть все клетки без огурцов. Счёт — за победу: WIN_BASE минус секунды (не меньше
// WIN_MIN), проигрыш — 0. Для счёта победа быстрее MIN_WIN_MS не бывает (числа — те же в games/mines/app.js, сверяет
// tests/game-simple.test.mjs).
// Поле вошедшего держит сервер (таблица mines_boards), результат он записывает сам — присланный счёт не принимается:
//   POST /games/mines/open  { run, cells } → { cells: [[клетка, число]] }; конец игры — ещё { boom | won, mines, ms, score… }
//   POST /games/mines/pause { run, on }    — часы сервера стоят, клетки не открываются
import { makeSimpleGame } from './game-simple.js';

export const WIN_BASE = 300, WIN_MIN = 10, MIN_WIN_MS = 3000;
const PAUSE_FREE = 60e3; // пауза — чтобы отойти, а не думать над открытым полем: больше из времени не вычитается
export const winScore = (ms) => Math.max(WIN_MIN, WIN_BASE - Math.floor(ms / 1000));

const W = 9, N = W * W, MINES = 10;
const BUSY = 'Не получилось, попробуй ещё раз';
const nb = (i) => { const x = i % W, y = (i / W) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const a = x + dx, c = y + dy; if (a >= 0 && c >= 0 && a < W && c < W) r.push(c * W + a); } return r; };
// строка из 81 знака: '1' — огурец; на клетке первого хода его нет
function lay(safe) {
  const m = Array(N).fill('0'), b = new Uint8Array(1);
  for (let n = 0; n < MINES;) {
    crypto.getRandomValues(b);
    const i = b[0] % N;
    if (b[0] >= N * 3 || i === safe || m[i] === '1') continue; // байты 243–255 отброшены: все клетки равновероятны
    m[i] = '1'; n++;
  }
  return m.join('');
}

export const makeMinesRoutes = makeSimpleGame({
  id: 'mines', kind: 'mines_win', playMin: 1,
  schema: ['CREATE TABLE IF NOT EXISTS mines_boards (run TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL, mines TEXT NOT NULL, opened TEXT NOT NULL, paused_at INTEGER NOT NULL DEFAULT 0, paused_ms INTEGER NOT NULL DEFAULT 0)'],
  routes(h, { ensure, record, runOf, BAD_RUN, RUN_TTL }) {
    const { json, fail } = h;
    return {
      async 'POST /games/mines/score'() { return fail(409, 'Обнови страницу — игра обновилась'); },
      async 'POST /games/mines/open'({ env, request, me }) {
        if (h.burst && h.burst('mines-open:' + me.id, 300, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
        const b = await h.readBody(request);
        const run = runOf(b), cells = b.cells;
        if (!Array.isArray(cells) || !cells.length || cells.length > 8 || !cells.every((i) => Number.isInteger(i) && i >= 0 && i < N)) return fail(400, BUSY);
        if (!run) return fail(409, BAD_RUN);
        await ensure(env);
        const now = Date.now();
        const r = await env.DB.prepare('SELECT at FROM mines_runs WHERE id = ? AND user_id = ?').bind(run, me.id).first();
        if (!r || now - r.at > RUN_TTL) return fail(409, BAD_RUN);
        let board = await env.DB.prepare('SELECT at, mines, opened, paused_at, paused_ms FROM mines_boards WHERE run = ? AND user_id = ?').bind(run, me.id).first();
        if (!board) {
          board = { at: now, mines: lay(cells[0]), opened: '0'.repeat(N), paused_at: 0, paused_ms: 0 };
          const [, ins] = await env.DB.batch([
            env.DB.prepare('DELETE FROM mines_boards WHERE at < ?').bind(now - RUN_TTL),
            env.DB.prepare('INSERT OR IGNORE INTO mines_boards (run, user_id, at, mines, opened) VALUES (?, ?, ?, ?, ?)').bind(run, me.id, now, board.mines, board.opened),
          ]);
          if (!(ins.meta && ins.meta.changes)) return fail(409, BUSY);
        }
        if (board.paused_at) return fail(409, BUSY);
        const { mines } = board, opened = [...board.opened], fresh = [];
        const count = (i) => nb(i).filter((j) => mines[j] === '1').length;
        let boom = -1, stale = false;
        for (const i of cells) {
          if (board.opened[i] === '1') { stale = true; continue; }
          if (mines[i] === '1') { boom = i; break; }
          const st = [i];
          while (st.length) {
            const k = st.pop();
            if (opened[k] === '1') continue;
            opened[k] = '1';
            const n = count(k);
            fresh.push([k, n]);
            if (!n) st.push(...nb(k));
          }
        }
        // страница просит уже открытую клетку — прошлый ответ до неё не дошёл: отдаём всё открытое
        const out = stale ? opened.flatMap((o, i) => (o === '1' ? [[i, count(i)]] : [])) : fresh;
        const won = boom < 0 && opened.filter((o) => o === '1').length === N - MINES;
        if (boom < 0 && !won) {
          if (fresh.length) {
            const up = await env.DB.prepare('UPDATE mines_boards SET opened = ?1 WHERE run = ?2 AND user_id = ?3 AND opened = ?4 AND paused_at = 0').bind(opened.join(''), run, me.id, board.opened).run();
            if (!(up.meta && up.meta.changes)) return fail(409, BUSY);
          }
          return json({ cells: out });
        }
        // конец игры: результат и удаление строки игры — одним batch, записывается ровно один раз
        // пауза — чтобы отойти, а не думать над открытым полем: из времени вычитается не больше PAUSE_FREE
        const ms = Math.max(0, now - board.at - Math.min(board.paused_ms, PAUSE_FREE));
        const state = await record({ env, request, me }, won ? winScore(Math.max(ms, MIN_WIN_MS)) : 0, now, run,
          [env.DB.prepare('DELETE FROM mines_boards WHERE run = ?').bind(run)]);
        if (!state) return fail(409, BAD_RUN);
        return json({ ...state, ...(won ? { won: true } : { boom }), cells: out, ms, mines: [...mines].flatMap((m, i) => (m === '1' ? [i] : [])) });
      },
      async 'POST /games/mines/pause'({ env, request, me }) {
        if (h.burst && h.burst('mines-pause:' + me.id, 120, 60e3)) return fail(429, 'Слишком часто. Подожди немного.');
        const b = await h.readBody(request);
        const run = runOf(b);
        if (!run || typeof b.on !== 'boolean') return fail(409, BAD_RUN);
        await ensure(env);
        await env.DB.prepare(b.on
          ? 'UPDATE mines_boards SET paused_at = ?1 WHERE run = ?2 AND user_id = ?3 AND paused_at = 0'
          : 'UPDATE mines_boards SET paused_ms = paused_ms + ?1 - paused_at, paused_at = 0 WHERE run = ?2 AND user_id = ?3 AND paused_at > 0').bind(Date.now(), run, me.id).run();
        return json({ ok: true });
      },
    };
  },
});
