'use strict';
/* Сбор своей колоды и бестиарий «Казуалстоуна». Колоды лежат в этом браузере (casualhub.duel.decks.v1: герой → ключи карт),
   серверу уходят с началом боя, он сверяет их с правилами (customDeck в engine.js). */
(() => {
  const E = window.CasualDuel, UI = window.CasualDuelUI, LORE = window.CasualDuelLore || {};
  const $ = (id) => document.getElementById(id);
  const KEY = 'casualhub.duel.decks.v1';
  const box = $('duBook'), tools = $('duDeckBar'), menu = $('duMenu');
  if (!box || !tools || !UI) return;

  const stored = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* приватный режим */ } };
  // сохранённая колода героя; старая или испорченная — будто её нет
  const saved = (hero) => { const d = stored()[hero]; return d && E.customDeck(hero, d) ? d : null; };

  let mode = '', hero = '', picks = [], shown = '';
  const esc = window.CasualUtil.esc;
  const count = (key) => picks.filter((k) => k === key).length;
  const heroOf = (id) => E.HEROES.find((h) => h.id === id);
  const sorted = (list) => list.slice().sort((a, b) => a.cost - b.cost);

  function paintTools() {
    const own = saved(UI.hero());
    tools.innerHTML = `<button type="button" class="du-btn" data-open="deck">Собрать колоду</button>
      <button type="button" class="du-btn" data-open="book">Бестиарий</button>
      <span class="du-note">${own ? 'Своя колода' : 'Авто-колода'}</span>`;
  }

  const tile = (c) => `<div class="du-tile${count(c.key) ? ' on' : ''}">
    <button type="button" class="du-opt" data-add="${c.key}"${count(c.key) >= E.COPIES || picks.length >= E.DECK ? ' aria-disabled="true"' : ''}>${UI.card(c)}</button>
    <span class="du-qty"><button type="button" class="du-btn" data-sub="${c.key}"${count(c.key) ? '' : ' disabled'} aria-label="Убрать">−</button><b translate="no">${count(c.key)}/${E.COPIES}</b><button type="button" class="du-btn" data-add="${c.key}"${count(c.key) >= E.COPIES || picks.length >= E.DECK ? ' disabled' : ''} aria-label="Добавить">+</button></span></div>`;

  function deckHtml() {
    const curve = Array.from({ length: 7 }, (_, i) => picks.filter((k) => Math.min(6, E.pool(hero).find((c) => c.key === k).cost) === i).length);
    const top = Math.max(1, ...curve);
    return `<div class="du-book-head"><h2 class="du-h">Колода героя: ${heroOf(hero).name}</h2><button type="button" class="du-btn" data-close>Закрыть</button></div>
      <p class="du-note">Нажми на карту, чтобы взять её. Не больше двух одинаковых.</p>
      <div class="du-curve" role="img" aria-label="Цена в мане" translate="no">${curve.map((n, i) => `<span><i style="--n:${n / top}"></i><b>${i === 6 ? '6+' : i}</b></span>`).join('')}</div>
      <div class="du-book-bar"><strong>Выбрано ${picks.length} из 20</strong>
        <button type="button" class="du-btn gold" data-save${picks.length === E.DECK ? '' : ' disabled'}>Сохранить колоду</button>
        <button type="button" class="du-btn" data-fill>Добрать случайными</button>
        <button type="button" class="du-btn" data-clear>Очистить</button>
        <button type="button" class="du-btn" data-auto>Играть авто-колодой</button></div>
      <div class="du-grid">${sorted(E.pool(hero)).map(tile).join('')}</div>`;
  }

  const token = (key) => { const [name, cost, atk, hp] = E.TOKENS[key]; return { key, art: key, name, cost, atk, hp, type: 'minion', text: '' }; };
  function groups() {
    return [
      ['Нейтральные', sorted(E.BASE.filter((c) => !c.hero))],
      ...E.HEROES.map((h) => [h.name, sorted(E.BASE.filter((c) => c.hero === h.id))]),
      ['Призываемые', ['husk', 'king', 'toad'].map(token).concat([E.COIN])],
    ];
  }
  const entry = (c) => `<button type="button" class="du-opt" data-lore="${c.key}">${UI.card(c)}</button>`;
  function bookHtml() {
    const head = '<div class="du-book-head"><h2 class="du-h">Бестиарий</h2><button type="button" class="du-btn" data-close>Закрыть</button></div>';
    if (shown) {
      const h = heroOf(shown), c = h ? null : groups().flatMap((g) => g[1]).find((x) => x.key === shown);
      return `${head}<div class="du-page">${h ? UI.portrait(h) : `<span class="du-card du-big">${UI.inner(c)}</span>`}
        <div><h3>${esc(h ? h.name : c.name)}</h3><p>${esc(LORE[shown] || '')}</p>
        ${h ? `<p class="du-note"><strong>${h.passive.name}.</strong> <span>${h.passive.text}</span></p>` : c.text ? `<p class="du-note">${esc(c.text)}</p>` : ''}
        <button type="button" class="du-btn" data-back>Назад</button></div></div>`;
    }
    return `${head}<h3 class="du-h">Герои</h3><div class="du-grid">${E.HEROES.map((h) => `<button type="button" class="du-opt" data-lore="${h.id}">${UI.portrait(h)}<b>${h.name}</b></button>`).join('')}</div>
      ${groups().map(([title, list]) => `<h3 class="du-h">${title}</h3><div class="du-grid">${list.map(entry).join('')}</div>`).join('')}`;
  }

  let back = 0;
  function paint() {
    box.innerHTML = mode === 'deck' ? deckHtml() : bookHtml();
  }
  function open(next) {
    mode = next; shown = ''; hero = UI.hero(); picks = (saved(hero) || []).slice();
    paint();
    menu.hidden = true; box.hidden = false;
    box.scrollIntoView({ block: 'nearest' });
  }
  function close() {
    if (!mode) return;
    mode = ''; box.hidden = true; box.innerHTML = ''; menu.hidden = false;
    paintTools();
  }

  tools.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) open(b.dataset.open); });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    const d = b.dataset;
    if ('close' in d) return close();
    if ('back' in d) { shown = ''; paint(); box.scrollTop = back; return; }
    if (d.lore) { back = box.scrollTop; shown = d.lore; paint(); box.scrollTop = 0; return; }
    if ('save' in d) { const all = stored(); all[hero] = picks; write(all); return close(); }
    if ('auto' in d) { const all = stored(); delete all[hero]; write(all); return close(); }
    if (d.add) picks.push(d.add);
    else if (d.sub) picks.splice(picks.lastIndexOf(d.sub), 1);
    else if ('clear' in d) picks = [];
    else if ('fill' in d) {
      const free = E.pool(hero).flatMap((c) => Array(E.COPIES - count(c.key)).fill(c.key));
      while (picks.length < E.DECK && free.length) picks.push(free.splice(Math.floor(Math.random() * free.length), 1)[0]);
    } else return;
    const at = box.scrollTop;
    paint();
    box.scrollTop = at;
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('[data-hero]')) paintTools(); });
  window.CasualDuelDecks = { get: (id) => saved(id) || undefined, close };
  paintTools();
})();
