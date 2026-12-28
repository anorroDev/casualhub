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
    tools.innerHTML = `<span class="du-deckback" aria-hidden="true"></span>
      <div class="du-deckt"><b>${own ? 'Своя колода' : 'Авто-колода'}</b><span class="du-note">${own ? 'Твои 20 карт для любого боя' : 'Новые 20 карт на каждый бой'}</span></div>
      <button type="button" class="du-btn" data-open="deck">${own ? 'Изменить колоду' : 'Собрать колоду'}</button>
      <button type="button" class="du-btn" data-open="book">Бестиарий</button>`;
  }

  const tile = (c) => `<div class="du-tile${count(c.key) ? ' on' : ''}${count(c.key) >= E.COPIES ? ' max' : ''}">
    <button type="button" class="du-opt" data-add="${c.key}"${count(c.key) >= E.COPIES || picks.length >= E.DECK ? ' aria-disabled="true"' : ''}>${UI.card(c)}</button>
    <span class="du-qty"><button type="button" class="du-btn" data-sub="${c.key}"${count(c.key) ? '' : ' disabled'} aria-label="Убрать">−</button><b translate="no">${count(c.key)}/${E.COPIES}</b><button type="button" class="du-btn" data-add="${c.key}"${count(c.key) >= E.COPIES || picks.length >= E.DECK ? ' disabled' : ''} aria-label="Добавить">+</button></span><p class="du-cap">${esc(c.text)}</p></div>`;

  // строка списка колоды: нажатие убирает одну копию
  const line = (c) => `<button type="button" class="du-line" data-sub="${c.key}" title="Убрать"><img src="/art/v2/duel/${c.art}.webp" data-art="${c.art}" alt="" draggable="false">
    <span class="du-gemc">${c.cost}</span><span class="du-line-n">${esc(c.name)}</span>${count(c.key) > 1 ? `<span class="du-line-x" translate="no">×${count(c.key)}</span>` : ''}</button>`;
  const shelf = (title, list, one) => `<h3 class="du-h3"><span>${title}</span><small>${list.length}</small></h3><div class="du-grid">${list.map(one).join('')}</div>`;

  function deckHtml() {
    const pool = sorted(E.pool(hero)), full = picks.length === E.DECK;
    const curve = Array.from({ length: 7 }, (_, i) => picks.filter((k) => Math.min(6, pool.find((c) => c.key === k).cost) === i).length);
    const top = Math.max(1, ...curve), taken = pool.filter((c) => count(c.key));
    return `<div class="du-book-head"><h2 class="du-h">Колода героя: ${heroOf(hero).name}</h2><button type="button" class="du-btn" data-close>Закрыть</button></div>
      <div class="du-build">
        <div class="du-pool"><p class="du-note">Нажми на карту, чтобы взять её. Не больше двух одинаковых.</p>
          ${shelf('Карты героя', pool.filter((c) => c.hero), tile)}${shelf('Нейтральные', pool.filter((c) => !c.hero), tile)}</div>
        <div class="du-aside">
          <div class="du-curve" role="img" aria-label="Цена в мане" translate="no">${curve.map((n, i) => `<span><i${n ? '' : ' class="nil"'} style="--n:${n / top}">${n || ''}</i><b>${i === 6 ? '6+' : i}</b></span>`).join('')}</div>
          <div class="du-list">${taken.length ? taken.map(line).join('') : '<p class="du-note">Здесь появятся выбранные карты</p>'}</div>
          <div class="du-acts"><button type="button" class="du-btn" data-fill${full ? ' disabled' : ''}>Добрать случайными</button>
            <button type="button" class="du-btn" data-clear${picks.length ? '' : ' disabled'}>Очистить</button>
            <button type="button" class="du-btn" data-auto>Играть авто-колодой</button></div>
          <div class="du-foot"><strong>Выбрано ${picks.length} из 20</strong><div class="du-bar20" aria-hidden="true"><i style="--p:${picks.length / E.DECK}"></i></div>
            <button type="button" class="du-btn gold" data-save${full ? '' : ' disabled'}>Сохранить колоду</button></div>
        </div>
      </div>`;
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
    const head = `<div class="du-book-head">${shown ? '<button type="button" class="du-btn" data-back>Назад</button>' : ''}<h2 class="du-h">Бестиарий</h2><button type="button" class="du-btn" data-close>Закрыть</button></div>`;
    const all = groups();
    if (shown) {
      const h = heroOf(shown), c = h ? null : all.flatMap((g) => g[1]).find((x) => x.key === shown);
      return `${head}<div class="du-page">${h ? `<div class="du-port">${UI.portrait(h)}</div>` : `<span class="du-card du-big">${UI.inner(c)}</span>`}
        <div><h3 class="du-h">${esc(h ? h.name : c.name)}</h3><p class="du-lore">${esc(LORE[shown] || '')}</p>
        ${h ? UI.skills(h) : c.text ? `<p class="du-rule">${esc(c.text)}</p>` : ''}</div></div>`;
    }
    // главы героев со своими картами, потом общие полки
    const chapter = (h, i) => `<section class="du-chap"><button type="button" class="du-opt du-port" data-lore="${h.id}" aria-label="${h.name}">${UI.portrait(h)}</button>
      <div class="du-chap-t"><h3 class="du-h">${h.name}</h3>${UI.skills(h)}<button type="button" class="du-btn" data-lore="${h.id}">Читать историю</button></div>
      <div class="du-grid">${all[i + 1][1].map(entry).join('')}</div></section>`;
    return `${head}${E.HEROES.map(chapter).join('')}${[all[0], all[all.length - 1]].map(([title, list]) => `<div class="du-shelf">${shelf(title, list, entry)}</div>`).join('')}`;
  }

  let back = 0;
  function paint() {
    box.innerHTML = mode === 'deck' ? deckHtml() : bookHtml();
  }
  function open(next) {
    mode = next; shown = ''; hero = UI.hero(); picks = (saved(hero) || []).slice();
    paint();
    menu.hidden = true; box.hidden = false;
    box.scrollTop = 0;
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
    const at = box.scrollTop, listAt = box.querySelector('.du-list').scrollTop;
    paint();
    box.scrollTop = at; box.querySelector('.du-list').scrollTop = listAt;
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('[data-hero]')) paintTools(); });
  window.CasualDuelDecks = { get: (id) => saved(id) || undefined, close };
  paintTools();
})();
