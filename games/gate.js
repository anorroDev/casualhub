// Игры только для вошедших: без входа страницу закрывает экран «Войди» (сервер тоже отдаёт 401). Вошёл в соседней вкладке — страница перезагружается.
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const signed = () => { const u = read('ocenshik.user.v1'); return !!(u && (read('casualhub.tokens.v1') || {})[u.id]); };
  if (signed()) {
    addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') { if (!signed()) location.reload(); } });
    return;
  }
  const box = document.createElement('div');
  box.setAttribute('role', 'dialog');
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(10,12,20,.82);backdrop-filter:blur(6px);font-family:inherit';
  box.innerHTML = '<div style="max-width:360px;padding:26px 24px;border-radius:18px;background:var(--panel,#fff);color:var(--ink,#111);text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.4)"><h2 style="margin:0 0 8px;font-size:20px">Войди, чтобы играть</h2><p style="margin:0 0 16px;font-size:14px;opacity:.75">Игры доступны только с аккаунтом.</p><a href="/opinion/#login" class="btn primary" style="display:inline-block;padding:10px 22px;border-radius:12px;background:var(--accent,#3550E8);color:var(--panel,#fff);font-weight:700;text-decoration:none">Войти</a></div>';
  const put = () => document.body.appendChild(box);
  if (document.body) put(); else addEventListener('DOMContentLoaded', put);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') { if (signed()) location.reload(); } });
})();