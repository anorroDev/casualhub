// «Апгрейдер», «Маркет» и «Богачи» (вкладки в /casino/). Цены, шансы и исход — на сервере (functions/_lib/market.js).
(() => {
  const C = window.CasualCasino, $ = (id) => document.getElementById(id);
  if (!C || !$('kzUpgrade')) return;
  const esc = window.CasualUtil.esc;
  const TABS = ['upgrade', 'market', 'rich'];
  const TURNS = 9;
  let data = null, picked = new Set(), target = null, spinning = false, angle = 0, filter = 'col';

  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const snd = (n, p) => window.CasualSound?.play(n, p);
  const itemOf = (id) => data.items.find((x) => x.id === id);
  const art = (it) => {
    if (it.art) return `<img src="${it.art}" alt="" loading="lazy" decoding="async">`;
    const v = window.CasualVasyan?.svg?.('sit', it.vasyan, 3);
    return `<span class="mr-cat" aria-hidden="true">${v || ''}</span>`;
  };
  const say = (text, cls) => C.say(text, cls);
  const chance = () => {
    if (!data || !target) return 0;
    const value = data.inv.filter((x) => picked.has(x.key)).reduce((s, x) => s + x.value, 0);
    return value / itemOf(target).price * data.edge;
  };

  // карточка предмета: кнопка целиком (выбор) или с кнопкой действия снизу (маркет)
  const card = (it, { key, price, on, action, note, disabled }) => {
    const tag = action ? 'div' : 'button';
    return `<${tag} class="mr-item${on ? ' on' : ''}"${action ? '' : ` type="button" data-key="${esc(key)}" aria-pressed="${!!on}"`}>
      ${art(it)}<span class="mr-name">${esc(it.title)}</span><b translate="no">${price}</b>
      ${note ? `<small>${esc(note)}</small>` : ''}
      ${action ? `<button type="button" class="btn ${action.cls}" data-${action.name}="${esc(key)}"${disabled ? ' disabled' : ''}><span>${action.text}</span></button>` : ''}</${tag}>`;
  };

  function paintUpgrade() {
    for (const k of picked) if (!data.inv.some((x) => x.key === k)) picked.delete(k);
    const value = data.inv.filter((x) => picked.has(x.key)).reduce((s, x) => s + x.value, 0);
    if (target) {
      const t = itemOf(target);
      if (!t || (t.skin && t.owned) || (value && value / t.price * data.edge > data.maxChance)) target = null;
    }
    $('mrMine').innerHTML = data.inv.map((x) => card(itemOf(x.item) || { title: x.item }, { key: x.key, price: x.value, on: picked.has(x.key) })).join('')
      || '<p class="mr-empty">Пока ставить нечего: купи предмет в «Маркете».</p>';
    const goals = data.items.filter((t) => !(t.skin && t.owned) && value / t.price * data.edge <= data.maxChance).sort((a, b) => a.price - b.price);
    $('mrGoals').innerHTML = goals.map((t) => card(t, { key: t.id, price: t.full || t.price, on: target === t.id })).join('');
    const p = chance();
    $('mrValue').textContent = value;
    $('mrTarget').textContent = target ? itemOf(target).price : 0;
    $('mrChance').textContent = (p * 100).toFixed(p && p < .1 ? 2 : 1) + ' %';
    $('mrDial').style.setProperty('--p', p);
    $('mrGo').disabled = spinning || !picked.size || !target;
  }

  function paintMarket() {
    const own = new Map();
    for (const x of data.inv) own.set(x.item, (own.get(x.item) || 0) + 1);
    $('mrShop').innerHTML = data.items.filter((it) => (filter === 'col' ? !it.skin : it.skin)).map((it) => card(it, {
      key: it.id, price: it.price, note: !it.skin && own.get(it.id) ? `У тебя: ${own.get(it.id)}` : '',
      action: { name: 'buy', cls: 'primary', text: it.skin && it.owned ? 'Куплено' : 'Купить' },
      disabled: (it.skin && it.owned) || data.balance < it.price,
    })).join('');
    const sell = data.inv.filter((x) => x.sell != null);
    $('mrSell').innerHTML = sell.map((x) => card(itemOf(x.item), { key: x.key, price: x.sell, action: { name: 'sell', cls: 'ghost', text: 'Продать' } })).join('')
      || '<p class="mr-empty">Коллекция пока пустая.</p>';
    for (const b of $('kzMarket').querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
  }

  function paint() {
    if (!data) return;
    C.balance(data.balance);
    paintUpgrade();
    paintMarket();
  }

  async function load() {
    try { data = await C.api('/market'); paint(); } catch (e) { say(e.message, 'bad'); }
  }

  async function act(path, body, done) {
    if (C.busy()) return;
    C.lock(true);
    try {
      data = await C.api(path, body);
      say(done, 'good');
      snd('coin');
      paint();
      await C.load();
      paint(); // в демо load ставит в шапку демо-счёт, а тут всё за настоящие
    } catch (e) {
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
      await load();
    } finally { C.lock(false); }
  }

  // стрелка крутится и встаёт внутрь сектора шанса или мимо — куда выпало на сервере
  async function upgrade() {
    if (spinning || C.busy() || !picked.size || !target) return;
    spinning = true;
    C.lock(true);
    say('');
    $('mrGo').disabled = true;
    $('mrDial').className = 'mr-dial';
    try {
      const d = await C.api('/market/upgrade', { inputs: [...picked], target, rid: crypto.randomUUID() });
      peekLine.hidden = ghost.hidden = true;
      const won = d.round.win, title = d.items.find((x) => x.id === d.round.target)?.title || '';
      const next = Math.ceil(angle / 360) * 360 + TURNS * 360 + d.round.roll * 360;
      const ms = still() ? 0 : 9000;
      const needle = $('mrNeedle');
      needle.style.transition = ms ? `transform ${ms}ms cubic-bezier(.12,.7,.1,1)` : 'none';
      needle.style.transform = `rotate(${next}deg)`;
      angle = next;
      for (let t = 0; t < ms - 700; t += 160 + t / 14) setTimeout(() => snd('tick'), t);
      await new Promise((r) => setTimeout(r, ms + 100));
      $('mrDial').className = 'mr-dial ' + (won ? 'win' : 'lose');
      snd(won ? 'win' : 'lose');
      data = d;
      picked = new Set();
      if (won) target = null;
      say(won ? `Апгрейд удался: ${title}` : 'Не выгорело — предметы сгорели', won ? 'good' : 'bad');
      await C.load();
      paint();
    } catch (e) {
      say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad');
      await load();
    } finally {
      spinning = false;
      C.lock(false);
      paint();
    }
  }

  async function rich() {
    try {
      const d = await C.api('/market/rich');
      const row = (x) => `<tr${x.me ? ' class="me"' : ''}><td translate="no">${x.place}</td><td><a href="/profile/?u=${encodeURIComponent(x.handle || '')}" translate="no">${esc(x.username || x.handle || '')}</a></td><td translate="no">${x.roflans}</td><td translate="no">${x.items}</td></tr>`;
      $('mrRich').innerHTML = d.top.map(row).join('') + (d.mine ? row(d.mine) : '');
    } catch (e) { say(e.message, 'bad'); }
  }

  $('kzUpgrade').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]');
    if (!b || spinning) return;
    const key = b.dataset.key;
    if (b.closest('#mrGoals')) target = target === key ? null : key;
    else if (picked.has(key)) picked.delete(key);
    else if (picked.size < data.maxInputs) picked.add(key);
    else return say('Не больше шести предметов за раз', 'bad');
    $('mrDial').className = 'mr-dial';
    paintUpgrade();
    $(b.closest('#mrGoals') ? 'mrGoals' : 'mrMine').querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  });
  $('mrGo').addEventListener('click', upgrade);
  const peekLine = document.createElement('p');
  peekLine.className = 'kzw-peek';
  peekLine.hidden = true;
  $('mrGo').parentNode.before(peekLine);
  // и там, где встанет стрелка, — бледная стрелка-метка на круге
  const ghost = document.createElement('span');
  ghost.className = 'mr-needle mr-ghost';
  ghost.hidden = true;
  ghost.append(document.createElement('i'));
  $('mrNeedle').before(ghost);
  let peeking = false;
  async function adminLine() {
    if (!C.canPeek()) { peekLine.hidden = ghost.hidden = true; return; }
    if (peeking || !peekLine.hidden) return;
    peeking = true;
    try {
      const { roll } = await C.api('/casino/peek', { game: 'upgrade' });
      const t = document.createElement('span'), n = document.createElement('b');
      t.textContent = 'Админ: апгрейд удастся при шансе выше';
      n.textContent = (roll * 100).toFixed(2) + ' %';
      n.translate = false;
      peekLine.replaceChildren(t, ' ', n);
      ghost.style.transform = `rotate(${roll * 360}deg)`;
      peekLine.hidden = ghost.hidden = false;
    } catch (e) {} finally { peeking = false; }
  }
  $('kzUpgrade').addEventListener('click', () => adminLine());
  document.addEventListener('casino:tab', () => setTimeout(adminLine));
  $('kzMarket').addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; return paintMarket(); }
    const b = e.target.closest('[data-buy]'), s = e.target.closest('[data-sell]');
    if (b) act('/market/buy', { item: b.dataset.buy, price: itemOf(b.dataset.buy).price, rid: crypto.randomUUID() }, 'Куплено');
    else if (s) act('/market/sell', { key: s.dataset.sell }, 'Продано');
  });
  document.addEventListener('casino:tab', (e) => {
    if (!TABS.includes(e.detail)) return;
    if (e.detail === 'rich') rich(); else load();
  });
  document.addEventListener('casualhub:auth', () => { data = null; picked = new Set(); target = null; });
})();
