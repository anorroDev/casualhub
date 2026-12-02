/* Казуал Хаб: сложность в Играх Казуала — пять уровней, одни на все игры. Что именно меняется в игре, решает сама игра в
   своих правилах (по номеру уровня 0–4); здесь — общие названия, множитель очков, «в зачёт», запоминание выбора и кнопки.
   id, name, score и rated — копия DIFF из functions/_lib/game-diff.js (сверяет tests/game-diff.test.mjs).
   Правила для всех игр: «Дефолтный» — игра такой, какой была до сложностей; «Казуальный» (rated: false) — тренировка: в
   «Неделю игр», рекорды для достижений и опыт за них не идёт (опыт — только за саму игру). Множитель score — только у игр,
   где счёт — очки («Васян ловит еду», «Огуречная оборона», «Васян Арена»).
   CasualDiff:
   - LIST — [{ id, name, score, rated }]: 0 «Казуальный» … 4 «Хардкорщик»; DEF — 1 («Дефолтный»);
   - get(game) / set(game, i) — выбор для игры в этом браузере (casualhub.diff.v1: { [game]: i }), по умолчанию DEF;
   - name(i), mul(x) — «очки ×1,5» (в английском — с точкой);
   - html(cur, desc, o) — кнопки выбора: button[data-diff=i] с названием, описанием игры desc[i] и множителем очков
     (o.noScore — без множителя: счёт в игре — не очки); o.lock — выбор закрыт (у остальных кнопок disabled);
   - note(i) — подпись под кнопками у «Казуального» (или '').
   Стили кнопок вставляются в <head> один раз (встроенные стили CSP разрешает). */
(() => {
  const LIST = Object.freeze([
    { id: 'casual', name: 'Казуальный', score: 0.5, rated: false },
    { id: 'default', name: 'Дефолтный', score: 1, rated: true },
    { id: 'hard', name: 'Сложный', score: 1.5, rated: true },
    { id: 'cruel', name: 'Жестокий', score: 2, rated: true },
    { id: 'hardcore', name: 'Хардкорщик', score: 3, rated: true },
  ].map((d) => Object.freeze(d)));
  const DEF = 1, KEY = 'casualhub.diff.v1';
  const ok = (i) => Number.isInteger(i) && i >= 0 && i < LIST.length;
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  const get = (game) => { const v = read()[game]; return ok(v) ? v : DEF; };
  const set = (game, i) => { if (!ok(i)) return; try { const all = read(); all[game] = i; localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* без хранилища — только на эту игру */ } };
  const name = (i) => (LIST[i] || LIST[DEF]).name;
  const mul = (x) => 'очки ×' + String(x).replace('.', (window.CasualLang && window.CasualLang.lang === 'en') ? '.' : ',');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function html(cur, desc, o = {}) {
    return `<div class="cd-diff" role="group" aria-label="Сложность">${LIST.map((d, i) => `<button type="button" data-diff="${i}" aria-pressed="${cur === i}"${o.lock && cur !== i ? ' disabled' : ''}>`
      + `<b>${esc(d.name)}</b>${desc && desc[i] ? `<small>${esc(desc[i])}</small>` : ''}${o.noScore ? '' : `<small class="cd-mul">${mul(d.score)}</small>`}</button>`).join('')}</div>`;
  }
  const note = (i) => (i === 0 ? '<p class="cd-note">«Казуальный» — для тренировки: в «Неделю игр», рекорды и достижения не идёт</p>' : '');

  if (!document.getElementById('cd-style')) {
    const st = document.createElement('style');
    st.id = 'cd-style';
    st.textContent = `.cd-diff { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.cd-diff button { display: grid; gap: 2px; justify-items: start; align-content: start; flex: 1 1 108px; min-width: 0; padding: 8px 10px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.cd-diff button b { font-size: 13.5px; }
.cd-diff button small { font-size: 12px; line-height: 1.3; color: var(--ink-2); }
.cd-diff .cd-mul { color: var(--accent); font-weight: 700; }
.cd-diff button[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); background: var(--accent-soft); }
.cd-diff button:disabled { opacity: .45; cursor: not-allowed; }
.cd-diff button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.cd-note { margin: 4px 0 0; font-size: 12.5px; color: var(--ink-2); }
@media (max-width: 560px) { .cd-diff button { flex: 1 1 46%; } }`;
    document.head.appendChild(st);
  }
  window.CasualDiff = Object.freeze({ LIST, DEF, get, set, name, mul, html, note });
})();
