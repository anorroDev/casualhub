/* Оценка в рейтинге не разворачивается внутри списка: подробности открываются плиткой поверх страницы.
   Тело <details> остаётся на месте (кнопки, комментарии и перерисовки работают как раньше) и поднимается в
   верхний слой через popover, поэтому ему не мешают ни прокрутка списка, ни трансформации карточек. */
(() => {
  if (!HTMLElement.prototype.showPopover) return; // старый браузер: остаётся разворот в списке
  const root = document.documentElement;
  // окна, которые открываются из плитки: они лежат ниже верхнего слоя, поэтому плитка им уступает
  const OTHER = '.sheet:not([hidden]), .alb-ov, .pv, body.pop-open';
  let body = null, watch = null;

  const isShown = () => !!body && body.isConnected && body.matches(':popover-open');

  function close() {
    const was = body;
    body = null;
    if (watch) { watch.disconnect(); watch = null; }
    root.classList.remove('entry-popping');
    if (!was) return;
    const d = was.closest('details');
    if (was.isConnected && was.matches(':popover-open')) was.hidePopover();
    was.removeAttribute('popover');
    const head = was.querySelector(':scope > .e-pop-head');
    if (head) head.remove();
    if (d) { d.open = false; d.classList.remove('pop'); }
  }

  function head(d) {
    const h = document.createElement('div');
    h.className = 'e-pop-head';
    for (const sel of ['.e-name', '.badge', '.seal-chip']) {
      const n = d.querySelector(`summary ${sel}`);
      if (n) h.append(n.cloneNode(true));
    }
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'mini-btn e-pop-x'; x.textContent = '×';
    x.setAttribute('aria-label', 'Закрыть');
    x.addEventListener('click', () => shut(d));
    h.append(x);
    return h;
  }

  // закрыл сам человек: фокус возвращается на плитку
  function shut(d) {
    close();
    const s = d && d.querySelector('summary');
    if (s && s.isConnected) s.focus({ preventScroll: true });
  }

  function open(d) {
    const next = d.querySelector(':scope > .e-body');
    if (!next || (next === body && isShown())) return;
    close();
    d.classList.add('pop');
    d.open = true;
    body = next;
    body.prepend(head(d));
    body.setAttribute('popover', 'manual');
    body.showPopover();
    root.classList.add('entry-popping');
    watch = new MutationObserver(() => { if (document.querySelector(OTHER)) close(); });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    body.querySelector('.e-pop-x').focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    if (body && e.target === body) { // клик по затемнению: у него та же цель, что у самой плитки
      const r = body.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) shut(body.closest('details'));
      return;
    }
    const s = e.target.closest && e.target.closest('.entry summary');
    if (!s || e.defaultPrevented || e.target.closest('a, button')) return;
    e.preventDefault();
    open(s.parentElement);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isShown() || document.querySelector(OTHER)) return;
    e.preventDefault();
    shut(body.closest('details'));
  });

  // список перерисовали или оценку открыли из кода (журнал, ссылка): открытая плитка снова всплывает поверх
  new MutationObserver(() => {
    if (body && isShown()) return;
    const d = document.querySelector('.entry details[open]');
    if (d && !document.querySelector(OTHER)) { close(); open(d); } else if (body) close();
  }).observe(document.querySelector('main') || document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
})();
