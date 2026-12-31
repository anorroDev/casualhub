// «Банк Васяна» (вкладка казино): вклады под проценты. Всё считает сервер (functions/_lib/bank.js), здесь только показ.
(() => {
  const C = window.CasualCasino, $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const t = (s) => window.CasualLang?.t?.(s) || s;
  let data = null;

  const left = (until) => {
    const h = Math.ceil((until - data.now) / 36e5);
    return h > 48 ? ['Осталось дней: ', Math.ceil(h / 24)] : ['Осталось часов: ', Math.max(1, h)];
  };
  function paint() {
    C.balance(data.balance);
    $('bkList').replaceChildren(...(data.deposits.length ? data.deposits.map((d) => {
      const row = el('div', 'bk-row'), ripe = data.now >= d.until;
      const cell = (label, value) => { const s = el('span', 'kz-cell'); s.append(el('small', '', label), Object.assign(el('b', '', String(value)), { translate: false })); return s; };
      const when = ripe ? el('span', 'bk-ripe', 'Готов') : cell(...left(d.until));
      const btn = el('button', 'btn' + (ripe ? ' primary' : ' ghost'), ripe ? 'Забрать с процентами' : 'Забрать без процентов');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (!ripe && !confirm(t('Забрать вклад раньше срока? Проценты пропадут.'))) return;
        act('/bank/close', { id: d.id });
      });
      row.append(cell('Вклад', d.amount), cell('Проценты', '+' + d.interest), when, btn);
      return row;
    }) : [el('p', 'muted', 'Вкладов пока нет.')]));
  }
  async function act(path, body) {
    if (C.busy()) return;
    C.lock(true);
    C.say('');
    try { data = await C.api(path, body); paint(); }
    catch (e) { C.say(e.status ? e.message : 'Не получилось. Попробуй ещё раз.', 'bad'); }
    finally { C.lock(false); }
  }
  async function load() {
    try { data = await C.api('/bank'); paint(); } catch (e) { C.say(e.message, 'bad'); }
  }
  document.querySelectorAll('[data-bank-days]').forEach((b) => b.addEventListener('click', () => {
    act('/bank/open', { amount: Math.floor(+$('bkSum').value), days: +b.dataset.bankDays, rid: crypto.randomUUID() });
  }));
  document.addEventListener('casino:tab', (e) => { if (e.detail === 'bank') load(); });
})();
