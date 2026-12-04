// Казуал Хаб: заголовок игры по буквам — появляются по очереди и раз в 8 секунд подпрыгивают волной (как на страницах режимов
// и у «Хронологии», «Выше или ниже», «Угадай по пикселям»). Для остальных игр: <h1 class="title" id="cgTitle">. Правила — те же,
// что в games/pixel/index.html: по кадрам, без плавного уплывания; в видах (unslop) — со скоростью и кривой вида; при «меньше
// движения» ничего не меняется.
(() => {
  const title = document.getElementById('cgTitle');
  if (!title) return;
  let calm = false;
  try { calm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  if (calm) return;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = document.createElement('style');
  css.textContent = `.title .ch { display: inline-block; transform-origin: 50% 100%; animation: ch-in .3s cubic-bezier(.2, .9, .25, 1.25) backwards calc(min(var(--i), 10) * 18ms), ch-wave 8s ease-in-out calc(.5s + var(--i) * 60ms) infinite; transition: color .25s, scale .35s cubic-bezier(.34, 1.56, .64, 1); }
.title .ch:hover { color: var(--accent); scale: 1 1.08; }
.title .w { display: inline-block; white-space: nowrap; }
@keyframes ch-in { from { opacity: 0; transform: translateY(40%); animation-timing-function: steps(3, end); } }
@keyframes ch-wave { 0%, 5%, 100% { translate: 0 0; animation-timing-function: steps(1, end); } 2.5% { translate: 0 -4%; animation-timing-function: steps(1, end); } }
html.unslop .title .ch { animation: u-in var(--mo-in) var(--mo-ease) backwards calc(min(var(--i), 10) * 14ms); transition: color .15s; }
html.unslop .title .ch:hover { scale: none; }
@media (prefers-reduced-motion: no-preference) { html.unslop[data-ui] .title .ch { animation: u-in var(--mo-in) var(--mo-ease) backwards calc(min(var(--i), 10) * 14ms), u-hop 8s ease-in-out calc(.5s + var(--i) * 60ms) infinite; } }`;
  document.head.appendChild(css);
  const text = title.textContent.trim();
  let i = 0;
  title.setAttribute('aria-label', text);
  title.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="ch" style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
})();
