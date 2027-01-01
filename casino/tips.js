// Памятка при входе в казино: как играть с каким запасом рофланов. Показывается, пока человек не попросил не показывать.
(() => {
  const C = window.CasualCasino, KEY = 'casualhub.casino.tips.v1';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // [от скольких рофланов, кому, что советуем]
  const TIERS = [
    [0, 'Меньше 100 рофланов', 'Сначала демо-счёт. Всерьёз: рулетка на красное или чёрное и «Ракетка» по 1 рофлану.'],
    [100, 'От 100 до 1000', 'Ставки по 1–5: слот, «Васян Тайм», рулетка. Купить бонус в слоте пока рано.'],
    [1000, 'Больше 1000', 'Ставки до 20. Бонус в слоте покупай, только если не жалко всей его цены. Часть положи в банк под проценты.'],
    [null, 'Кому не жалко', 'Крупные ставки и «Гнев Олимпа»: шанс большого выигрыша есть, но чаще это просто траты.'],
  ];
  const RULES = ['Казино в среднем забирает 3–7 % с каждой ставки: в долгую выиграть нельзя.',
    'Не ставь за раз больше пятидесятой части запаса и не отыгрывайся.',
    'Рофланы за деньги не покупаются, и это всё ещё игра.'];
  let shown = false;
  const off = () => { try { return localStorage.getItem(KEY) === '0'; } catch (e) { return false; } };

  function show(balance) {
    const box = el('dialog', 'kz-tips');
    box.setAttribute('aria-labelledby', 'kzTipsT');
    const title = el('h2', 'mk-h', 'Как играть и не остаться без рофланов');
    title.id = 'kzTipsT';
    const mine = balance < 100 ? 0 : balance < 1000 ? 1 : 2;
    const list = el('ul', 'kz-tiers');
    TIERS.forEach(([, who, what], i) => {
      const li = el('li', i === mine ? 'mine' : '');
      li.append(el('b', '', who), el('span', '', what));
      if (i === mine) li.append(el('small', '', 'Это про тебя'));
      list.append(li);
    });
    const rules = el('ul', 'kz-rules');
    rules.append(...RULES.map((r) => el('li', '', r)));
    const never = el('label', 'kz-never'), check = el('input');
    check.type = 'checkbox';
    never.append(check, el('span', '', 'Больше не показывать'));
    const ok = el('button', 'btn primary', 'Понятно');
    ok.type = 'button';
    ok.addEventListener('click', () => box.close());
    box.addEventListener('close', () => {
      if (check.checked) try { localStorage.setItem(KEY, '0'); } catch (e) {}
      box.remove();
    });
    const art = el('img', 'kz-tips-art');
    art.src = '/art/v3/casino/tips-vasyan.webp';
    art.alt = '';
    box.append(art, title, list, rules, never, ok);
    document.body.append(box);
    box.showModal();
  }

  document.addEventListener('casino:ready', () => {
    if (shown || off() || !C.data()) return;
    shown = true;
    show(C.data().balance);
  });
})();
