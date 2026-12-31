/* Главная: клик по своей лучшей оценке открывает карточку Мнения здесь же (iframe /opinion/?pop=id) */
(() => {
  let box = null, opener = null;
  function close(saved) {
    if (!box) return;
    box.remove(); box = null;
    document.documentElement.style.overflow = '';
    if (saved) location.reload(); else if (opener) opener.focus({ preventScroll: true });
  }
  document.addEventListener('click', e => {
    const row = e.target.closest('[data-go^="/opinion/#r="]');
    if (!row || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    opener = row.closest('a, button');
    box = document.createElement('iframe');
    box.title = row.title || 'Мнение Казуала';
    const t = row.getBoundingClientRect(); // iframe во всё окно — координаты совпадают
    box.src = '/opinion/?pop=' + row.dataset.go.split('#r=')[1] + '&from=' + [t.left, t.top, t.width, t.height].map(Math.round).join(',');
    box.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:rgb(0 0 0 / .55)';
    // разные color-scheme у страницы и окна — и браузер красит окно непрозрачным: страницы под ним не видно
    box.style.colorScheme = getComputedStyle(document.documentElement).colorScheme;
    box.addEventListener('load', () => { if (!box) return; box.style.background = 'transparent'; box.focus(); }); // затемняет уже само окно
    document.documentElement.style.overflow = 'hidden';
    document.body.append(box);
  }, true);
  addEventListener('message', e => {
    if (box && e.origin === location.origin && e.source === box.contentWindow && e.data && e.data.casPop === 'close') close(e.data.saved);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();
