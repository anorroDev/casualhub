/* Казуал Хаб: уровни на страницах — строка уровня в меню ☰, кружок у аватара, плашки наград и окно «Прогресс»
   (обзор, достижения, рейтинг недели, оформление, история, приглашение, итоги года). Подгружается из header-menu.js
   только у вошедших; если сервер ответил on: false (LEVELS = "0" или «только админы»), ничего не показывает.
   Правила опыта — на сервере (functions/_lib/levels.js), здесь только показ. */
(() => {
  if (window.CasualLevels) return;
  const U = window.CasualUtil || {};
  const esc = U.esc || ((v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const plural = U.plural || ((n, a, b, c) => { const x = Math.abs(n) % 100, y = x % 10; return x > 10 && x < 20 ? c : y > 1 && y < 5 ? b : y === 1 ? a : c; });
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); const t = u && (read('casualhub.tokens.v1') || {})[u.id]; return t || ''; };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nf = (n) => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  // полоса из 10 делений, как шкала оценок сайта: заполнено до ближайшего деления вверх, точное число — в тексте рядом
  function bar(p) { const v = Math.max(0, Math.min(100, +p || 0)); const c = v > 0 ? Math.min(100, Math.ceil(v / 10) * 10) : 0; return `<span class="lv-bar" style="--p:${c}" role="img" aria-label="${Math.round(v)}%"></span>`; }

  // fetch сайта без обёртки: обёртка ниже ловит заголовок x-levels у всех запросов страницы
  const rawFetch = window.fetch.bind(window);
  async function api(path, method = 'GET', body) {
    const r = await rawFetch('/api' + path, { method, cache: 'no-store', headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'Сервер не ответил'); e.status = r.status; throw e; }
    return d;
  }
  // ответ сервера с x-levels — у человека новые награды: забираем плашки
  window.fetch = async function (...args) {
    const res = await rawFetch(...args);
    try { if (res.headers.get('x-levels')) setTimeout(pullNews, 50); } catch (e) {}
    return res;
  };

  const CSS = `
.lv-row { display: grid !important; gap: 6px !important; text-align: left; cursor: pointer; }
/* в меню прямые span'ы кнопок header-menu.js делает строчными (display: inline !important) — здесь они блоки */
.hm-panel > .lv-row > .lv-top, .hm-panel > .lv-row > .lv-sub { display: flex !important; }
.hm-panel > .lv-row > .lv-bar { display: block !important; }
.lv-row .lv-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; width: 100%; font-size: 13.5px; }
.lv-row .lv-top b { font-weight: 700; }
/* длинное звание («Профессиональный нытик») переносится, а не раздвигает строку меню за край: колонка сетки — minmax(0, 1fr),
   опыт «85 / 300» остаётся справа */
.hm-panel > .lv-row { grid-template-columns: minmax(0, 1fr); }
.lv-row .lv-top { flex-wrap: wrap; row-gap: 2px; min-width: 0; }
.lv-row .lv-top b { min-width: 0; white-space: normal; overflow-wrap: anywhere; } /* строка — кнопка-«пилюля» с nowrap */
.lv-row .lv-top > span { margin-left: auto; flex: none; }
.lv-row .lv-top span { color: var(--ink-3, #8a8f9e); font-variant-numeric: tabular-nums; font-size: 12.5px; }
.lv-bar { position: relative; display: block; height: 8px; width: 100%; background: linear-gradient(90deg, var(--bad, #E4553F) 0 40%, var(--mid, #EAA92C) 40% 70%, var(--good, #2EAD60) 70%);
  -webkit-mask: repeating-linear-gradient(90deg, #000 0 calc(10% - 3px), transparent calc(10% - 3px) 10%); mask: repeating-linear-gradient(90deg, #000 0 calc(10% - 3px), transparent calc(10% - 3px) 10%); }
.lv-bar::after { content: ""; position: absolute; top: 0; bottom: 0; right: 0; width: calc((100 - var(--p, 0)) * 1%); background: var(--cell, color-mix(in srgb, var(--ink, #fff) 14%, transparent)); transition: width .5s; }
.lv-row .lv-sub { display: flex; gap: 12px; font-size: 12.5px; color: var(--ink-3, #8a8f9e); width: 100%; }
.lv-acc { position: relative; overflow: visible !important; }
/* кнопка уровня в шапке: кольцо прогресса с номером уровня и подпись */
.lv-hbtn { position: relative; display: inline-flex !important; align-items: center; gap: 7px; cursor: pointer; }
.lv-ring { position: relative; flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--accent, #3550E8) var(--p, 0%), color-mix(in srgb, var(--ink, #fff) 16%, transparent) 0); }
.lv-ring::before { content: ""; position: absolute; inset: 3px; border-radius: 50%; background: var(--panel, #1b1d24); }
.lv-ring b { position: relative; font: 800 11px/1 system-ui, sans-serif; color: var(--ink, #f3f4f6); font-variant-numeric: tabular-nums; }
.lv-hbtn .lv-hl { font-weight: 700; }
/* мигает, пока на кнопку ни разу не нажали */
.lv-hbtn.lv-pulse { animation: lv-pulse 1.8s ease-in-out infinite; border-color: color-mix(in srgb, var(--accent, #3550E8) 70%, transparent) !important; }
.lv-hbtn.lv-pulse::after { content: ""; position: absolute; top: -3px; right: -3px; width: 10px; height: 10px; border-radius: 50%; background: #E85FA5; box-shadow: 0 0 0 2px var(--panel, #1b1d24); }
@keyframes lv-pulse { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent, #3550E8) 60%, transparent); } 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--accent, #3550E8) 0%, transparent), 0 0 18px 2px color-mix(in srgb, var(--accent, #3550E8) 45%, transparent); } }
@media (prefers-reduced-motion: reduce) { .lv-hbtn.lv-pulse { animation: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent, #3550E8) 60%, transparent); } }
/* магазин за рофланы (/shop.js грузится по первому нажатию) */
.lv-shop { display: inline-flex !important; align-items: center; justify-content: center; cursor: pointer; }
@media (max-width: 480px) { .lv-hbtn .lv-hl { display: none; } .lv-hbtn { padding: 0 9px !important; } header .lv-shop { display: none !important; } }
/* строки меню: почта и (на телефоне, где в шапке нет места) магазин */
.hm-panel > .lv-mailrow, .hm-panel > .lv-shoprow { display: flex !important; align-items: center; gap: 8px !important; }
.hm-panel > .lv-shoprow { display: none !important; }
@media (max-width: 480px) { .hm-panel > .lv-shoprow { display: flex !important; } }
.lv-mailrow .lv-cnt { margin-left: auto; padding: 1px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #E4553F; color: #fff; }
.lv-mailrow .wn-dot { display: none !important; }
.lv-mail { display: grid; gap: 10px; }
.lv-letter { display: grid; gap: 6px; padding: 14px 16px; border-radius: 16px; border: 1px solid var(--line, #2b2e38); }
.lv-letter.new { border-color: color-mix(in srgb, var(--accent, #3550E8) 60%, var(--line, #2b2e38)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent, #3550E8) 14%, transparent); }
.lv-letter .top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.lv-letter b { font-size: 15px; }
.lv-letter small { color: var(--ink-3, #8a8f9e); font-size: 12px; white-space: nowrap; }
.lv-letter p { margin: 0; font-size: 13.5px; color: var(--ink-2, #b5b5b5); white-space: pre-line; overflow-wrap: anywhere; }
.lv-letter .act { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.lv-letter .gift { font-weight: 800; }
html.unslop .lv-hbtn.lv-pulse { animation-duration: 2.6s; }
.lv-num { position: absolute; right: -5px; bottom: -4px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: var(--accent, #3550E8); color: var(--on-accent, #fff); font: 700 10.5px/18px system-ui, sans-serif; text-align: center; box-shadow: 0 0 0 2px var(--panel, #1b1d24); pointer-events: none; z-index: 3; }
[data-ava].lv-has { position: relative; overflow: visible !important; }
[data-ava] > .lv-num { right: -4px; bottom: -3px; min-width: 16px; height: 16px; font-size: 9.5px; line-height: 16px; }
/* Рамки аватара — награды за уровни: пиксельные кольца в стиле значков званий (/art/frame/<id>.svg). Рамка — слой поверх
   аватара (::after), шире его: у колец сетка 40 клеток на аватар в 30, у «Мастера» 44, у «Легенды» 52 (отсюда inset).
   Анимированные — кадры в ряд, сдвиг ступеньками. Сам аватар должен быть position: relative (профиль, списки, предпросмотр) */
[class*="lv-frame-"]::after { content: ''; position: absolute; inset: -16.67%; z-index: 2; pointer-events: none; background: var(--fr) 0 0 / 100% 100% no-repeat; image-rendering: pixelated; }
/* рамка на аватаре одна: у кого с прежних времён надеты обе, видна рамка из «Прогресса» */
[class*="lv-frame-"][class*="sh-fr-"] { box-shadow: none !important; }
.lv-frame-frame1 { --fr: url(/art/v2/frame/frame1.webp); } .lv-frame-frame5 { --fr: url(/art/v2/frame/frame5.webp); }
.lv-frame-frame2 { --fr: url(/art/v2/frame/frame2.webp); } .lv-frame-frame3 { --fr: url(/art/v2/frame/frame3.webp); }
.lv-frame-frame4 { --fr: url(/art/v2/frame/frame4.webp); } .lv-frame-frame6 { --fr: url(/art/v2/frame/frame6.webp); }
.lv-frame-frame7 { --fr: url(/art/v2/frame/frame7.webp); } /* «Компания» — за трёх друзей по ссылке */
.lv-frame-frame8 { --fr: url(/art/v2/frame/frame8.webp); } /* «Новый год» — за 20 дней новогоднего календаря; огоньки мигают через один */
.lv-frame-frame9 { --fr: url(/art/v2/frame/frame9.webp); } /* «Марафон» — все Игры Казуала 7 дней подряд */
.lv-frame-frame8::after { background-size: 200% 100%; animation: lv-fr 1.4s steps(2, jump-none) infinite; }
.lv-frame-frame4::after { inset: -23.34%; }
.lv-frame-frame6::after { inset: -36.67%; }
.lv-frame-frame2::after, .lv-frame-frame6::after { background-size: 200% 100%; animation: lv-fr 1.4s steps(2, jump-none) infinite; }
.lv-frame-frame3::after { background-size: 600% 100%; animation: lv-fr 2.4s steps(6, jump-none) infinite; }
@keyframes lv-fr { to { background-position: 100% 0; } }
@media (prefers-reduced-motion: reduce) { [class*="lv-frame-"]::after { animation: none; } }
/* корона («Мастер», «Легенда») и котик Васян (25-й уровень): в профиле у аватара и в предпросмотре */
#avaWrap > .lv-crown, .lv-lk-ava > .lv-crown { position: absolute; left: 50%; top: -28px; width: 46px; height: auto; transform: translateX(-50%) rotate(-8deg); image-rendering: pixelated; z-index: 3; pointer-events: none; }
/* Васян — лист /art/v2/pet-vasyan.svg из 6 кадров (последний — моргнул) */
#avaWrap > .lv-pet, .lv-lk-ava > .lv-pet { position: absolute; right: -86px; top: -4px; width: 80px; height: 56px; z-index: 3; pointer-events: none; background: url(/art/v2/pet-vasyan.svg) 0 0 / 600% 100% no-repeat; animation: lv-blink 3s steps(6, jump-none) infinite; }
@keyframes lv-blink { to { background-position: 100% 0; } }
.lv-lk-ava > .lv-crown { width: 34px; top: -22px; }
.lv-lk-ava > .lv-pet { width: 46px; height: 32px; right: -52px; top: 0; }
/* ник: пиксельный контур (8-й), пиксельная тень (18-й), «Аркада» — объёмная тень ступеньками (27-й), радужный (35-й) */
.lv-nick-outline { --nk-o: color-mix(in srgb, var(--accent, #5B74FF) 50%, #120e16); text-shadow: .05em 0 0 var(--nk-o), -.05em 0 0 var(--nk-o), 0 .05em 0 var(--nk-o), 0 -.05em 0 var(--nk-o), .05em .05em 0 var(--nk-o), -.05em -.05em 0 var(--nk-o), .05em -.05em 0 var(--nk-o), -.05em .05em 0 var(--nk-o); }
.lv-nick-arcade { text-shadow: .04em .04em 0 var(--accent, #5B74FF), .08em .08em 0 color-mix(in srgb, var(--accent, #5B74FF) 65%, #120e16), .12em .12em 0 color-mix(in srgb, var(--accent, #5B74FF) 35%, #120e16), .16em .16em 0 #120e16; }
.lv-nick-shadow { text-shadow: .06em .06em 0 color-mix(in srgb, var(--accent, #5B74FF) 80%, #000), .12em .12em 0 color-mix(in srgb, var(--ink, #fff) 16%, transparent); }
.lv-nick-rainbow { background: linear-gradient(90deg, #F26A55 0 16.6%, #F2BA44 0 33.3%, #43C97A 0 50%, #14A3A8 0 66.6%, #5B74FF 0 83.3%, #E85FA5 0) 0 0 / 200% 100% repeat-x; -webkit-background-clip: text; background-clip: text; color: transparent !important; -webkit-text-fill-color: transparent; animation: lv-rb 3s steps(12) infinite; }
@keyframes lv-rb { to { background-position: 200% 0; } }
/* ник в профиле — отдельные буквы .ch со своей анимацией: градиент через фон на них не ложится,
   поэтому каждая буква своего цвета, а переливание — сдвиг оттенка у всего ника */
.lv-nick-rainbow:has(> .ch) { background: none; -webkit-text-fill-color: currentColor; color: inherit !important; animation: lv-hue 3s steps(6) infinite; }
.lv-nick-rainbow > .ch:nth-child(6n+1) { color: #F26A55 !important; } .lv-nick-rainbow > .ch:nth-child(6n+2) { color: #F2BA44 !important; } .lv-nick-rainbow > .ch:nth-child(6n+3) { color: #43C97A !important; } .lv-nick-rainbow > .ch:nth-child(6n+4) { color: #14A3A8 !important; } .lv-nick-rainbow > .ch:nth-child(6n+5) { color: #5B74FF !important; } .lv-nick-rainbow > .ch:nth-child(6n+6) { color: #E85FA5 !important; }
@keyframes lv-hue { to { filter: hue-rotate(360deg); } }
/* эффекты профиля: звездопад (22-й), пиксельный снег (13-й) и искры костра (33-й) в шапке, конфетти при открытии (45-й).
   Снег и искры — пиксельные плитки /art/fx/*.svg: снег падает, искры поднимаются, ступеньками */
.lv-fx-snow, .lv-fx-embers, .lv-fx-hearts { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: url(/art/fx/snow.svg) 0 0 / 128px 128px repeat; image-rendering: pixelated; animation: lv-snow 9s steps(64) infinite; }
.lv-fx-embers { background-image: url(/art/fx/embers.svg); animation: lv-embers 6s steps(48) infinite; }
.lv-fx-hearts { background: url(/art/fx/hearts.svg) 0 0 / 256px 256px repeat; animation: lv-hearts 14s steps(128) infinite; } /* за пятерых друзей по ссылке */
@keyframes lv-hearts { to { background-position: 0 -256px; } }
@keyframes lv-snow { to { background-position: 0 128px; } }
@keyframes lv-embers { to { background-position: 0 -128px; } }
.lv-fx-stars { position: absolute; inset: 0; z-index: 1; pointer-events: none; background: #fff; opacity: .85; -webkit-mask: url(/art/site/stars.webp) 0 0 / 260px 260px repeat; mask: url(/art/site/stars.webp) 0 0 / 260px 260px repeat; animation: lv-fall 10s steps(52) infinite; }
@keyframes lv-fall { to { -webkit-mask-position: 0 260px; mask-position: 0 260px; } }
.lv-conf { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 6; border-radius: inherit; }
.lv-conf i { position: absolute; top: -14px; width: 10px; height: 10px; animation: lv-cf 1.9s steps(16) var(--d, 0s) forwards; }
@keyframes lv-cf { to { transform: translate(var(--x, 0), 520px) rotate(180deg); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .lv-pet, .lv-nick-rainbow, .lv-fx-stars, .lv-fx-snow, .lv-fx-embers, .lv-fx-hearts { animation: none !important; } }
/* вкладка «Оформление»: предпросмотр профиля, замки, заметка для админа */
.lv-lk { position: relative; border-radius: 14px; overflow: hidden; background: var(--panel-2, #1d2129); }
.lv-lk-ban { position: relative; height: 112px; overflow: hidden; background: linear-gradient(135deg, color-mix(in srgb, var(--accent, #5B74FF) 35%, transparent), color-mix(in srgb, var(--good, #43C97A) 22%, transparent)); background-size: cover; background-position: center 70%; }
.lv-lk-row { position: relative; z-index: 2; display: flex; align-items: flex-end; gap: 18px; padding: 0 16px 30px 30px; margin-top: -34px; }
.lv-lk-ava { position: relative; flex: none; width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; background: var(--accent, #5B74FF); color: var(--on-accent, #fff); font: 800 30px/1 system-ui, sans-serif; }
.lv-lk-who { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; padding-bottom: 4px; }
.lv-lk-name { font: 800 24px/1.15 var(--font-display, system-ui), sans-serif; overflow-wrap: anywhere; color: var(--ink, #f3f4f6); }
.lv-lk .lv-chip { display: inline-flex; padding: 3px 10px; border-radius: 999px; background: color-mix(in srgb, var(--accent, #3550E8) 14%, transparent); font-size: 13px; font-weight: 600; }
.lv-lock { margin-left: 6px; font-size: 11px; font-weight: 700; color: var(--ink-3, #8a8f9e); white-space: nowrap; }
/* фон профиля: у карточки профиля — лёгкий оттенок, у баннера по умолчанию и у образца в «Оформлении» — пиксельная картинка из /art/bg */
.lv-bg-dawn { background-image: linear-gradient(135deg, color-mix(in srgb, #F5B942 16%, transparent), color-mix(in srgb, #E85FA5 14%, transparent)) !important; }
.lv-bg-night { background-image: linear-gradient(135deg, color-mix(in srgb, #3550E8 22%, transparent), color-mix(in srgb, #0D0F14 30%, transparent)) !important; }
.lv-bg-city { background-image: linear-gradient(135deg, color-mix(in srgb, #3550E8 16%, transparent), color-mix(in srgb, #F2BA44 10%, transparent)) !important; }
.lv-bg-forest { background-image: linear-gradient(135deg, color-mix(in srgb, #2EAD60 18%, transparent), color-mix(in srgb, #14A3A8 14%, transparent)) !important; }
.lv-bg-ember { background-image: linear-gradient(135deg, color-mix(in srgb, #F08A24 20%, transparent), color-mix(in srgb, #E4553F 14%, transparent)) !important; }
.lv-bg-legend { background-image: linear-gradient(135deg, color-mix(in srgb, #E2A925 26%, transparent), color-mix(in srgb, #9B6BFF 22%, transparent), color-mix(in srgb, #E85FA5 18%, transparent)) !important; }
.banner.lv-bg-dawn, .lv-lk-ban.lv-bg-dawn, .lv-pick .sw.lv-bg-dawn { background-image: url(/art/bg/dawn.webp) !important; }
.banner.lv-bg-night, .lv-lk-ban.lv-bg-night, .lv-pick .sw.lv-bg-night { background-image: url(/art/bg/night.webp) !important; }
.banner.lv-bg-city, .lv-lk-ban.lv-bg-city, .lv-pick .sw.lv-bg-city { background-image: url(/art/bg/city.webp) !important; }
.banner.lv-bg-forest, .lv-lk-ban.lv-bg-forest, .lv-pick .sw.lv-bg-forest { background-image: url(/art/bg/forest.webp) !important; }
.banner.lv-bg-ember, .lv-lk-ban.lv-bg-ember, .lv-pick .sw.lv-bg-ember { background-image: url(/art/bg/ember.webp) !important; }
.banner.lv-bg-legend, .lv-lk-ban.lv-bg-legend, .lv-pick .sw.lv-bg-legend { background-image: url(/art/bg/legend.webp) !important; }
.banner.lv-bg-horizon, .lv-lk-ban.lv-bg-horizon, .lv-pick .sw.lv-bg-horizon { background-image: url(/art/bg/horizon.webp) !important; }
.lv-pick .sw[class*="lv-bg-"] { background-image: none; background-size: cover !important; background-position: center !important; }
.lv-pick .sw.lv-bg-dawn { background-image: url(/art/bg/dawn-s.webp) !important; }
.lv-pick .sw.lv-bg-night { background-image: url(/art/bg/night-s.webp) !important; }
.lv-pick .sw.lv-bg-city { background-image: url(/art/bg/city-s.webp) !important; }
.lv-pick .sw.lv-bg-forest { background-image: url(/art/bg/forest-s.webp) !important; }
.lv-pick .sw.lv-bg-ember { background-image: url(/art/bg/ember-s.webp) !important; }
.lv-pick .sw.lv-bg-legend { background-image: url(/art/bg/legend-s.webp) !important; }
.lv-pick .sw.lv-bg-horizon { background-image: url(/art/bg/horizon-s.webp) !important; }
.banner[class*="lv-bg-"], .lv-lk-ban[class*="lv-bg-"] { background-size: cover !important; background-position: center 70% !important; }
.banner.lv-bg-legend, .lv-lk-ban.lv-bg-legend { background-position: center 15% !important; } /* сияние — вверху картинки */
.banner.lv-bg-horizon, .lv-lk-ban.lv-bg-horizon { background-position: center 35% !important; } /* луна — вверху справа */
/* эмблемы достижений: пиксельные картинки из листа /art/v2/ach.webp (6×7, порядок — ACH_SHEET в скрипте).
   Одни и те же в обычном и казуальном виде (html.unslop); линейный SVG остаётся только у скрытых «?» */
.lv-px { display: none; }
html .px > svg { display: none; }
html .px > .lv-px { display: block; width: 100%; height: 100%; background: url(/art/v2/ach.webp?v=2) calc(var(--ax) * 20%) calc(var(--ay) * 100% / 6) / 600% 700% no-repeat; }
html .lv-bi .ic.px { padding: 3px; background: color-mix(in srgb, var(--c1) 14%, var(--panel, #1b1d24)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c2) 45%, transparent); }
html .lv-sic.px { width: 22px; height: 22px; background: none; }
html .px > .lv-px.vasyan { background: url(/art/v2/pet-vasyan.svg) 0 50% / 600% auto no-repeat; }
html .px > .lv-px.disc { background: url(/art/v2/ach-fullalbum.svg) 50% / contain no-repeat; }
.lv-prof { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; font-size: 13px; color: var(--ink-2, #b5b5b5); }
/* кольцо с номером уровня — как у кнопки в шапке, только крупнее */
.lv-pring { position: relative; flex: none; width: 34px; height: 34px; border-radius: 50%; display: inline-grid; place-items: center; background: conic-gradient(var(--accent, #3550E8) var(--p, 0%), color-mix(in srgb, var(--ink, #fff) 16%, transparent) 0); }
.lv-pring::before { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: var(--panel, #1b1d24); }
.lv-pring b { position: relative; font: 800 13px/1 system-ui, sans-serif; color: var(--ink, #f3f4f6); font-variant-numeric: tabular-nums; }
/* у профиля при уровнях — только рамка уровня, без прежнего радужного кольца */
html.lv-on .ava-wrap > .ava-ring { display: none !important; }
.lv-sic { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 6px; color: #fff; background: linear-gradient(140deg, var(--c1), var(--c2)); }
.lv-sic svg { width: 13px; height: 13px; }
.lv-prof .lv-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: color-mix(in srgb, var(--accent, #3550E8) 14%, transparent); color: var(--ink, #f3f4f6); font-weight: 600; }
.lv-prof .lv-show { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); font-size: 12px; }
.lv-medal { display: inline-grid; place-items: center; flex: none; width: 22px; height: 22px; border-radius: 7px; color: #fff; font: 800 11px/1 system-ui, sans-serif; }
.lv-t0 { background: linear-gradient(135deg, var(--accent, #3550E8), #E85FA5); color: var(--on-accent, #fff); } .lv-t1 { background: #B06A35; } .lv-t2 { background: #8893A3; } .lv-t3 { background: #D99A1E; } .lv-tx { background: color-mix(in srgb, var(--ink, #fff) 12%, transparent); color: var(--ink-3, #8a8f9e); }

.lv-toast { position: fixed; z-index: 96; top: max(12px, env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); width: min(420px, calc(100 * var(--vw, 1vw) - 32px)); box-sizing: border-box; display: grid; gap: 4px; padding: 12px 10px 12px 14px; border-radius: 16px; border: 1px solid var(--line, #2b2e38); background: var(--panel, #17181c); color: var(--ink, #f2f2f2); box-shadow: 0 14px 34px rgb(0 0 0 / .3); font-size: 14px; line-height: 1.35; cursor: pointer; animation: lv-in .28s cubic-bezier(.22, 1, .36, 1); }
.lv-toast .lv-t-head { display: flex; align-items: center; gap: 10px; }
.lv-toast .lv-big { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; color: var(--on-accent, #fff); font: 800 18px/1 system-ui, sans-serif; background: linear-gradient(135deg, var(--accent, #3550E8), #E85FA5); }
.lv-toast b { font-weight: 700; }
.lv-toast ul { margin: 2px 0 0 50px; padding: 0; list-style: none; display: grid; gap: 2px; color: var(--ink-2, #b5b5b5); font-size: 13px; }
.lv-toast .x { margin-left: auto; flex: none; width: 28px; height: 28px; border: 0; border-radius: 50%; background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; cursor: pointer; }
@keyframes lv-in { from { transform: translate(-50%, -14px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .lv-toast { animation: none; } }

.lv-ov { position: fixed; inset: 0; z-index: 120; display: grid; place-items: center; padding: max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px)); background: rgb(6 8 12 / .5); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); }
.lv-card { width: min(980px, 100%); height: min(820px, 100%); display: grid; grid-template-rows: auto auto minmax(0, 1fr); border-radius: 24px; border: 1px solid var(--line, #2b2e38); background: var(--panel, #17181c); color: var(--ink, #f2f2f2); overflow: hidden; box-shadow: 0 40px 90px -30px rgb(0 0 0 / .7); animation: lv-card-in .28s cubic-bezier(.2, .9, .3, 1.12) both; }
@keyframes lv-card-in { from { opacity: 0; transform: translateY(10px) scale(.97); } }
.lv-body > * { animation: lv-up .24s cubic-bezier(.2, .8, .2, 1) backwards; }
.lv-body > :nth-child(2) { animation-delay: .03s; } .lv-body > :nth-child(n+3) { animation-delay: .06s; }
@keyframes lv-up { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .lv-card, .lv-body > * { animation: none; } }
.lv-head { display: flex; align-items: center; gap: 12px; padding: 22px 22px 14px 28px; }
.lv-head h2 { margin: 0; font-size: 24px; font-family: var(--font-display, inherit); }
.lv-head .x { margin-left: auto; width: 36px; height: 36px; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--ink, #fff) 8%, transparent); color: var(--ink, #fff); font-size: 16px; cursor: pointer; }
.lv-tabs { display: flex; gap: 8px; padding: 0 28px 16px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--line, #2b2e38); }
.lv-tabs::-webkit-scrollbar { display: none; }
/* на узком экране вкладки листаются вбок: правый край тает — видно, что дальше есть ещё */
@media (max-width: 700px) { .lv-tabs { -webkit-mask: linear-gradient(90deg, #000 82%, transparent); mask: linear-gradient(90deg, #000 82%, transparent); } }
.lv-tabs button { position: relative; flex: none; padding: 8px 15px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 13px; line-height: 1.2; cursor: pointer; }
.lv-tabs button[aria-selected="true"] { background: var(--accent, #3550E8); border-color: transparent; color: var(--on-accent, #fff); }
/* вкладки «в разработке»: серые, по наведению или нажатию — подсказка */
.lv-tabs button.soon { color: var(--ink-3, #8a8f9e); opacity: .55; cursor: default; border-style: dashed; }
.lv-tabs button.soon:hover, .lv-tabs button.soon.lv-tip { opacity: .8; }
.lv-tabs { position: relative; }
.lv-soon-tip { position: fixed; z-index: 140; padding: 4px 9px; border-radius: 8px; background: var(--ink, #f3f4f6); color: var(--panel, #1b1d24); font: 700 12px/1.2 system-ui, sans-serif; pointer-events: none; white-space: nowrap; }
/* одна колонка ровно по ширине окна: широкая кнопка или картинка во вкладке не раздвигают окно (иначе оно ехало вбок) */
.lv-body { overflow-y: auto; padding: 22px 28px 32px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; align-content: start; }
/* награды за уровни в «Обзоре» */
.lv-gifts { list-style: none; margin: 12px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 4px 14px; }
.lv-gifts li { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 3px 10px 3px 3px; border-radius: 10px; font-size: 13.5px; line-height: 1.3; color: var(--ink-2, #b8bcc8); }
.lv-gifts .l { flex: none; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; background: color-mix(in srgb, var(--ink, #fff) 7%, transparent); color: var(--ink, #f2f2f2); font-size: 12.5px; font-weight: 800; font-variant-numeric: tabular-nums; }
.lv-gifts .t { flex: 1; min-width: 0; }
.lv-gifts li.got { color: var(--ink-3, #8a8f9c); }
.lv-gifts li.got .l { background: color-mix(in srgb, #2EAD60 22%, transparent); color: #2EAD60; }
.lv-gifts li.next { background: color-mix(in srgb, var(--accent, #5B74FF) 12%, transparent); color: var(--ink, #f2f2f2); }
.lv-gifts li.next .l { background: var(--accent, #5B74FF); color: var(--on-accent, #fff); }
.lv-gifts i { flex: none; font-style: normal; font-weight: 800; color: #2EAD60; }
.lv-gifts b { flex: none; font-size: 11.5px; font-weight: 800; color: var(--accent, #5B74FF); }
.lv-box { border: 1px solid var(--line, #2b2e38); border-radius: 18px; padding: 18px 20px; display: grid; gap: 10px; background: var(--panel-2, color-mix(in srgb, var(--ink, #fff) 3%, transparent)); }
.lv-box h3 { margin: 0; font-size: 15px; }
.lv-hero { display: flex; align-items: center; gap: 16px; }
.lv-hero .n { font: 800 54px/0.9 var(--font-display, system-ui); color: var(--accent, #3550E8); font-variant-numeric: tabular-nums; }
.lv-hero .r { display: grid; gap: 2px; min-width: 0; flex: 1; }
.lv-hero .r b { font-size: 17px; }
.lv-hero .r span { font-size: 13px; color: var(--ink-3, #8a8f9e); }
/* значки званий сезона (/art/rank/<id>.svg): пиксельные, без сглаживания */
.lv-emb { flex: none; image-rendering: pixelated; }
.lv-emb.sm { width: 18px; height: 18px; margin-right: 6px; vertical-align: -4px; }
/* шапка «Обзора» — кнопка: открывает звания сезона */
.lv-hero-go { width: calc(100% + 16px); margin: -6px -8px; padding: 6px 8px; border: 0; border-radius: 16px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.lv-hero-go:hover { background: color-mix(in srgb, var(--ink, #fff) 5%, transparent); }
.lv-hero-go:focus-visible { outline: 2px solid var(--accent, #3550E8); outline-offset: 2px; }
.lv-hero .lv-go { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); font-size: 12.5px; font-weight: 700; color: var(--ink-2, #b5b5b5); }
.lv-hero .lv-go i { font-style: normal; font-size: 17px; line-height: 1; }
.lv-back { justify-self: start; padding: 6px 13px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 13px; line-height: 1.2; cursor: pointer; }
/* звания сезона: моё звание крупно, звёзды — сколько пройдено до следующего, ниже вся лестница */
.lv-rk-head { display: flex; align-items: center; gap: 16px; }
.lv-rk-head > div { display: grid; gap: 4px; min-width: 0; }
.lv-rk-head small { font-size: 12.5px; color: var(--ink-3, #8a8f9e); }
.lv-rk-head b { font: 800 26px/1.05 var(--font-display, system-ui); overflow-wrap: anywhere; }
.lv-rk-head > div > span:last-child { font-size: 13px; color: var(--ink-2, #b5b5b5); font-variant-numeric: tabular-nums; }
.lv-rk-stars { display: inline-flex; gap: 4px; }
.lv-rk-stars i { width: 13px; height: 13px; background: color-mix(in srgb, var(--ink, #fff) 16%, transparent); clip-path: polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); }
.lv-rk-stars i.on { background: #F5B942; }
.lv-rk { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.lv-rk-i { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 6px 10px; border-radius: 14px; }
.lv-rk-i b { display: block; font-size: 14.5px; }
.lv-rk-i small { display: block; font-size: 12px; color: var(--ink-3, #8a8f9e); }
.lv-rk-i.now { background: color-mix(in srgb, var(--accent, #3550E8) 12%, transparent); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent, #3550E8) 55%, transparent); }
.lv-rk-i.next .lv-emb { filter: grayscale(1); opacity: .45; }
.lv-rk-i.next b { color: var(--ink-2, #b5b5b5); }
.lv-rk-i .ok { font-weight: 800; color: var(--good, #2EAD60); }
.lv-rk-i .here { padding: 3px 9px; border-radius: 999px; background: var(--accent, #3550E8); color: var(--on-accent, #fff); font-size: 12px; font-weight: 700; white-space: nowrap; }
.lv-rk-i .left { font-size: 12px; color: var(--ink-3, #8a8f9e); white-space: nowrap; font-variant-numeric: tabular-nums; }
.lv-rk-hist { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.lv-rk-hist li { display: flex; align-items: center; gap: 10px; }
.lv-rk-hist b, .lv-rk-hist small { display: block; }
.lv-rk-hist small { font-size: 12px; color: var(--ink-3, #8a8f9e); }
.lv-board .lv-emb.sm { margin-right: 4px; }
.lv-chip .lv-emb.sm { width: 16px; height: 16px; margin-right: 4px; vertical-align: -3px; }
@media (max-width: 520px) {
  .lv-hero .lv-go > span { display: none; }
  .lv-rk-head .lv-emb { width: 72px; height: 72px; }
  .lv-rk-head b { font-size: 21px; }
  .lv-rk-i { grid-template-columns: 40px minmax(0, 1fr) auto; gap: 10px; padding: 6px 8px; }
  .lv-rk-i .lv-emb { width: 40px; height: 40px; }
}
.lv-muted { color: var(--ink-3, #8a8f9e); font-size: 13px; margin: 0; }
.lv-q { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; align-items: center; font-size: 14px; }
.lv-q .xp { font-weight: 700; font-variant-numeric: tabular-nums; }
/* бесплатная замена задания дня — маленькая кнопка после названия */
.lv-swap { margin-left: 8px; padding: 2px 9px; border: 1px solid var(--line, #2b2e38); border-radius: 999px; background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 11.5px; line-height: 1.4; vertical-align: 1px; cursor: pointer; }
.lv-swap:hover { color: var(--ink, #fff); border-color: var(--accent, #5B74FF); }
.lv-swap:disabled { opacity: .5; cursor: default; }
.lv-swap-note { margin: 0; }
.lv-q .lv-bar { grid-column: 1 / -1; height: 6px; }
/* подсказка под заданием: где это делается и что засчитывается (hint с сервера); у выполненного не нужна */
.lv-q { position: relative; }
.lv-qi { display: inline-grid; place-items: center; width: 18px; height: 18px; margin-left: 6px; padding: 0; border: 1px solid var(--line, #2b2e38); border-radius: 50%; background: transparent; color: var(--ink-2, #b5b5b5); font: italic 700 11px/1 Georgia, 'Times New Roman', serif; vertical-align: 1px; cursor: help; }
.lv-qi:hover, .lv-qi:focus-visible, .lv-qi[aria-expanded="true"] { color: var(--ink, #fff); border-color: var(--accent, #5B74FF); }
/* подсказка задания: под строкой, поверх соседних заданий */
.lv-q .lv-qh { display: none; position: absolute; z-index: 5; top: calc(100% - 4px); left: 0; width: min(360px, 100%); padding: 9px 12px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; background: var(--panel, #17181c); color: var(--ink-2, #b5b5b5); font-size: 12.5px; font-weight: 500; line-height: 1.45; text-decoration: none; box-shadow: 0 14px 30px -14px rgb(0 0 0 / .6); }
@media (hover: hover) { .lv-qi:hover + .lv-qh { display: block; } }
.lv-qi:focus-visible + .lv-qh, .lv-qi[aria-expanded="true"] + .lv-qh { display: block; }
.lv-q.done > span:first-child { color: var(--ink-3, #8a8f9e); text-decoration: line-through; }
.lv-q.done .lv-bar { background: var(--good, #2EAD60); }
.lv-streak { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.lv-streak .big { font: 800 30px/1 var(--font-display, system-ui); }
/* достижения: эмблема на цветной плашке, как ачивки в профиле */
.lv-bdg { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 10px; }
.lv-bi { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 12px; padding: 12px; border-radius: 14px; border: 1px solid var(--line, #2b2e38); background: var(--panel-2, var(--panel, #1b1d24)); min-width: 0; }
.lv-bi.got { padding-right: 30px; border-color: color-mix(in srgb, var(--c2) 35%, var(--line, #2b2e38)); background: linear-gradient(135deg, color-mix(in srgb, var(--c1) 12%, var(--panel-2, var(--panel, #1b1d24))), var(--panel-2, var(--panel, #1b1d24)) 65%); }
.lv-bi .ic { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; color: #fff; background: linear-gradient(140deg, var(--c1), var(--c2)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .35), inset 0 -2px 0 rgba(0, 0, 0, .14), 0 8px 16px -10px var(--c2); }
.lv-bi .ic svg { width: 24px; height: 24px; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, .22)); }
.lv-bi.off .ic { filter: grayscale(1); opacity: .45; box-shadow: none; }
.lv-bi b { display: block; font-size: 14px; line-height: 1.25; overflow-wrap: anywhere; }
.lv-bi.off b { color: var(--ink-2, #b5b5b5); }
.lv-bi small { display: block; margin-top: 2px; font-size: 12px; color: var(--ink-3, #8a8f9e); }
.lv-bi .lv-bar { margin-top: 7px; height: 6px; }
.lv-bi .ok { position: absolute; top: 9px; right: 10px; font-weight: 800; color: var(--c2); }
.lv-bi .pin { margin-top: 8px; padding: 4px 10px; white-space: nowrap; border-radius: 999px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 11.5px; line-height: 1.2; cursor: pointer; }
.lv-bi .pin[aria-pressed="true"] { background: var(--accent, #3550E8); color: var(--on-accent, #fff); border-color: transparent; }
.lv-more { margin-top: 4px; }
.lv-more summary { cursor: pointer; padding: 8px 2px; font-size: 13.5px; font-weight: 700; color: var(--accent, #3550E8); list-style: none; }
.lv-more summary::-webkit-details-marker { display: none; }
.lv-more[open] summary { margin-bottom: 8px; }
.lv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); gap: 12px; }
.lv-ach { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 12px; align-items: start; padding: 14px; border-radius: 16px; border: 1px solid var(--line, #2b2e38); }
.lv-ach .lv-medal { width: 44px; height: 44px; border-radius: 13px; font-size: 18px; }
.lv-ach b { display: block; font-size: 14px; }
.lv-ach span, .lv-ach small { display: block; font-size: 12px; color: var(--ink-3, #8a8f9e); }
.lv-ach.off { opacity: .55; }
.lv-bi .axp { display: inline-block; margin-top: 4px; font-style: normal; font-size: 11.5px; font-weight: 800; font-variant-numeric: tabular-nums; } /* опыт за достижение / следующую ступень */
.lv-ach .pin { margin-top: 8px; padding: 4px 10px; white-space: nowrap; border-radius: 999px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 11.5px; line-height: 1.2; cursor: pointer; justify-self: start; }
.lv-ach .pin[aria-pressed="true"] { background: var(--accent, #3550E8); color: var(--on-accent, #fff); border-color: transparent; }
.lv-board { display: grid; gap: 6px; }
.lv-board > div { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink, #fff) 4%, transparent); font-size: 14px; }
.lv-board > div.me { outline: 1.5px solid color-mix(in srgb, var(--accent, #3550E8) 55%, transparent); }
.lv-board em { font-style: normal; font-weight: 800; color: var(--ink-3, #8a8f9e); text-align: center; }
.lv-board b { font-variant-numeric: tabular-nums; }
.lv-seg { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); justify-self: start; }
.lv-segs { display: flex; flex-wrap: wrap; gap: 8px; }
.lv-prize img { vertical-align: -2px; margin-left: 3px; image-rendering: pixelated; }
.lv-prize { font-style: normal; font-size: 11.5px; font-weight: 700; margin-left: 6px; padding: 1px 7px; border-radius: 999px; color: var(--mid, #F2BA44); color: light-dark(#946610, var(--mid, #F2BA44)); background: color-mix(in srgb, var(--mid, #F2BA44) 16%, transparent); white-space: nowrap; }
.lv-top-prize { margin-top: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--mid, #F2BA44) 35%, transparent); font-size: 13px; }
.lv-top-prize p { margin: 4px 0 0; color: var(--ink-2, #b5b5b5); }
.lv-gap { margin: 0; text-align: center; color: var(--ink-3, #8a90a0); line-height: 1; padding: 2px 0; }
.lv-seg button { padding: 5px 12px; border: 0; border-radius: 999px; background: transparent; color: var(--ink-2, #b5b5b5); font: inherit; font-weight: 600; font-size: 13px; line-height: 1.2; cursor: pointer; }
.lv-seg button[aria-pressed="true"] { background: var(--accent, #3550E8); color: var(--on-accent, #fff); }
.lv-pick { display: flex; flex-wrap: wrap; gap: 8px; }
.lv-reset { font-variant-numeric: tabular-nums; color: var(--ink, #fff); white-space: nowrap; } /* таймер до новых заданий: «3 дня 7:30:49» одним куском */
.lv-nw { white-space: nowrap; } /* «4-е — 25», «ур. 3»: число не отрывается от подписи */
.lv-pick button { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; max-width: 100%; padding: 7px 12px; border-radius: 12px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink, #fff); font: inherit; font-weight: 600; font-size: 13px; line-height: 1.2; cursor: pointer; }
.lv-pick button[aria-pressed="true"] { border-color: var(--accent, #3550E8); background: color-mix(in srgb, var(--accent, #3550E8) 12%, transparent); box-shadow: inset 0 0 0 1px var(--accent, #3550E8), 0 0 0 3px color-mix(in srgb, var(--accent, #3550E8) 22%, transparent); } /* выбранное — рамка цвета темы */
.lv-pick button:disabled { opacity: .45; cursor: not-allowed; }
.lv-pick .dot { width: 18px; height: 18px; border-radius: 50%; }
/* цвет ника — пиксельный «камень»: квадрат с бликом и тенью внутри, как камни на значках званий */
.lv-pick [data-color] .dot { width: 16px; height: 16px; border-radius: 0; box-shadow: inset 2px 2px 0 rgb(255 255 255 / .38), inset -2px -2px 0 rgb(0 0 0 / .32); outline: 2px solid #120e16; }
/* рамка в выборе — маленький аватар с той же пиксельной рамкой; поля — чтобы рамке было куда выйти */
.lv-pick .fr { position: relative; flex: none; width: 22px; height: 22px; margin: 4px; border-radius: 50%; background: var(--accent, #5B74FF); }
.lv-pick .fr.lv-frame-frame4 { margin: 5px; } .lv-pick .fr.lv-frame-frame6 { margin: 8px 9px; }
/* шрифт ника в выборе: твой ник этим шрифтом и подпись */
.lv-pick .fnt { font-size: 18px; line-height: 1.15; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lv-pick .fnt-n { font-size: 11px; font-weight: 600; color: var(--ink-3, #8a8f9e); white-space: nowrap; }
.lv-pick .sw { width: 30px; height: 20px; border-radius: 6px; border: 1px solid var(--line, #2b2e38); }
.lv-tg { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; }
.lv-tg input { width: 20px; height: 20px; accent-color: var(--accent, #3550E8); flex: none; }
.lv-hist { display: grid; gap: 0; }
.lv-hist > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; padding: 8px 0; border-top: 1px solid var(--line, #2b2e38); font-size: 13.5px; }
.lv-hist > div:first-child { border-top: 0; }
.lv-hist .xp { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--accent, #3550E8); }
.lv-hist .gone .xp { color: var(--ink-3, #8a8f9e); text-decoration: line-through; }
.lv-hist small { grid-column: 1 / -1; color: var(--ink-3, #8a8f9e); font-size: 12px; }
.lv-rw { display: grid; gap: 0; }
.lv-rw > div { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 6px 0; font-size: 14px; }
.lv-rw .l { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; border: 2px solid var(--line, #2b2e38); }
.lv-rw .got .l { border-color: var(--accent, #3550E8); color: var(--accent, #3550E8); }
.lv-rw .no { color: var(--ink-3, #8a8f9e); }
.lv-rw .ok { color: var(--good, #43C97A); font-weight: 800; }
.lv-letter .lv-vy { width: 60px; height: 42px; flex: none; background: url(/art/v2/pet-vasyan.svg) 0 0 / 600% 100% no-repeat; animation: lv-blink 3s steps(6, jump-none) infinite; }
html.art-old .lv-pet, html.art-old .px > .lv-px.vasyan, html.art-old .lv-letter .lv-vy { background-image: url(/art/pet-vasyan.webp) !important; image-rendering: pixelated; }
html.art-old .px > .lv-px.disc { background-image: url(/art/ach-fullalbum.svg); }
.lv-link { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.lv-link input { flex: 1; min-width: 0; padding: 9px 12px; border-radius: 10px; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink, #fff); font: inherit; font-size: 13px; }
.lv-btn { padding: 9px 14px; border-radius: 10px; border: 0; background: var(--accent, #3550E8); color: var(--on-accent, #fff); font: inherit; font-weight: 700; font-size: 13.5px; line-height: 1.2; cursor: pointer; }
.lv-btn.ghost { background: transparent; color: var(--ink, #fff); border: 1px solid var(--line, #2b2e38); }
.lv-recap { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr)); gap: 10px; }
.lv-recap > div { padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line, #2b2e38); display: grid; gap: 2px; }
.lv-recap b { font: 800 26px/1.1 var(--font-display, system-ui); font-variant-numeric: tabular-nums; }
.lv-recap span { font-size: 12.5px; color: var(--ink-3, #8a8f9e); }
.lv-recap .wide { grid-column: 1 / -1; }
.lv-recap .wide b { font-size: 18px; }
/* итоги года экранами: все экраны в одной клетке сетки — высота не прыгает; кнопки над экранами — всегда на виду, без прокрутки */
.lv-story { gap: 14px; }
.lv-st-bar { display: flex; gap: 4px; }
.lv-st-bar i { flex: 1; height: 3px; border-radius: 2px; background: var(--line, #2b2e38); transition: background-color .2s; }
.lv-st-bar i.on { background: var(--accent, #3550E8); }
.lv-st-all { display: grid; touch-action: pan-y; }
.lv-st { grid-area: 1 / 1; display: grid; gap: 12px; align-content: start; min-width: 0; }
.lv-st.off { visibility: hidden; }
.lv-st.lv-st-end.off { display: none; }
.lv-st:not(.off) { animation: lv-up .24s cubic-bezier(.2, .8, .2, 1); }
.lv-st h3 { font-size: 17px; }
.lv-st-nav { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.lv-st-nav .lv-btn:disabled { opacity: .45; cursor: default; }
.lv-st-img { display: block; justify-self: center; width: min(100%, calc(min(calc(56 * var(--dvh, 1vh)), 460px) * .8)); height: auto; aspect-ratio: 4 / 5; border-radius: 14px; border: 1px solid var(--line, #2b2e38); background: #11131A; }
@media (prefers-reduced-motion: reduce) { .lv-st:not(.off) { animation: none; } .lv-st-bar i { transition: none; } }
/* новогодний календарь в «Почте»: 7 колонок с понедельника, клетка — день и подарок */
.lv-wk { display: grid; gap: 10px; }
.lv-wk ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.lv-wk li { display: grid; gap: 2px; min-width: 0; padding: 8px 10px; border: 1px solid var(--line, #2b2e38); border-radius: 10px; }
.lv-wk li b, .lv-wk li small { overflow-wrap: anywhere; }
.lv-wk li small { color: var(--ink-3, #8a8f9e); font-size: 12px; }
.lv-wk .lv-wk-h { font-size: 13px; font-weight: 700; margin: 2px 0 0; }
.lv-adv-cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.lv-adv-cal .wd { font-style: normal; font-size: 11px; color: var(--ink-3, #8a8f9e); text-align: center; }
.lv-adv-cal span { display: grid; place-items: center; padding: 5px 0 4px; border-radius: 9px; border: 1px solid var(--line, #2b2e38); font-variant-numeric: tabular-nums; min-width: 0; }
.lv-adv-cal span b { font-size: 13px; line-height: 1.15; }
.lv-adv-cal span small { font-size: 10.5px; line-height: 1.15; color: var(--ink-3, #8a8f9e); }
.lv-adv-cal .got { background: color-mix(in srgb, var(--good, #2EAD60) 16%, transparent); border-color: transparent; }
.lv-adv-cal .got small { color: var(--good-ink, var(--good, #2EAD60)); font-weight: 700; }
.lv-adv-cal .now { border-color: var(--accent, #3550E8); box-shadow: inset 0 0 0 1px var(--accent, #3550E8); }
.lv-adv-cal .miss { opacity: .45; }
.lv-adv-cal .miss b { text-decoration: line-through; }
.lv-adv-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.lv-adv-row .lv-muted { flex: 1 1 200px; }
.lv-adv-ava { position: relative; flex: none; width: 32px; height: 32px; margin: 6px; border-radius: 50%; background: var(--accent, #3550E8); }
.lv-adv-msg { margin: 0; font-size: 13px; color: var(--good-ink, var(--good, #2EAD60)); }
.lv-adv-msg:empty { display: none; }
.lv-adv-msg[data-tone="bad"] { color: var(--bad-ink, var(--bad, #E5484D)); }
.lv-err { color: #E4553F; font-size: 13px; margin: 0; }
/* «Пригласить»: ссылка, шаги, награды за друзей, кто пришёл */
.lv-inv-hero { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 18px; align-items: center; }
.lv-inv-hero .empty-art { width: 116px; height: auto; grid-row: span 2; }
.lv-inv-hero h3 { margin: 0; font: 800 20px/1.2 var(--font-display, system-ui); }
.lv-inv-hero p { margin: 0; }
.lv-inv-hero .lv-link { grid-column: 1 / -1; margin-top: 6px; }
@media (max-width: 520px) { .lv-inv-hero { grid-template-columns: minmax(0, 1fr); } .lv-inv-hero .empty-art { grid-row: auto; justify-self: center; width: 104px; } }
.lv-steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 8px; }
.lv-steps li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink, #fff) 4%, transparent); font-size: 13.5px; line-height: 1.35; }
.lv-steps .n { grid-row: span 2; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 8px; background: var(--accent, #5B74FF); color: var(--on-accent, #fff); font: 800 13px/1 var(--font-display, system-ui); }
.lv-steps small { color: var(--ink-3, #8a8f9e); font-size: 12.5px; }
.lv-ir { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 130px), 1fr)); gap: 8px; }
.lv-ir > div { position: relative; display: grid; justify-items: center; gap: 6px; padding: 14px 10px 12px; border-radius: 14px; border: 1px solid var(--line, #2b2e38); text-align: center; font-size: 13px; line-height: 1.3; }
.lv-ir > div.got { border-color: color-mix(in srgb, var(--good, #2EAD60) 55%, var(--line, #2b2e38)); }
.lv-ir > div.next { border-color: var(--accent, #5B74FF); background: color-mix(in srgb, var(--accent, #5B74FF) 8%, transparent); }
.lv-ir .pv { height: 46px; display: grid; place-items: center; }
.lv-ir .pv .fr { position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--accent, #5B74FF); }
.lv-ir .pv .dot { width: 22px; height: 22px; box-shadow: inset 2px 2px 0 rgb(255 255 255 / .38), inset -2px -2px 0 rgb(0 0 0 / .32); outline: 2px solid #120e16; }
.lv-ir .pv .sw { position: relative; overflow: hidden; width: 80px; height: 40px; border-radius: 8px; border: 1px solid var(--line, #2b2e38); background: #1b1424 center 80% / cover; }
.lv-ir .pv .sw.lv-bg-horizon { background-image: url(/art/bg/horizon-s.webp); }
.lv-ir .pv .sw > i { background-size: 128px 128px; }
.lv-ir .n { font-size: 12px; color: var(--ink-3, #8a8f9e); }
.lv-ir .got .n { color: var(--good, #2EAD60); font-weight: 700; }
.lv-ir.off > div:not(.got) .pv { opacity: .55; }
.lv-ppl { display: grid; gap: 6px; }
.lv-ppl > div { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink, #fff) 4%, transparent); font-size: 14px; }
.lv-ppl .av { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--accent, #5B74FF); color: var(--on-accent, #fff); font: 800 15px/1 var(--font-display, system-ui); }
.lv-ppl a { color: var(--ink, #fff); font-weight: 700; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lv-ppl a:hover { text-decoration: underline; }
.lv-ppl .st { display: block; font-size: 12.5px; color: var(--ink-3, #8a8f9e); }
.lv-ppl .st b { font-variant-numeric: tabular-nums; }
.lv-ppl .lv-bar { grid-column: 2 / -1; height: 5px; }
.lv-ppl .lv-btn { padding: 7px 12px; font-size: 12.5px; }
.lv-ppl .tag { font-size: 12px; font-weight: 700; color: var(--good, #2EAD60); white-space: nowrap; }
@media (max-width: 520px) { .lv-ppl .lv-btn { grid-column: 2 / -1; justify-self: start; } } /* на телефоне кнопка под ником, а не рядом */
/* таблица «За что сколько опыта» в «Обзоре» */
.lv-xpt > summary { list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; }
.lv-xpt > summary::-webkit-details-marker { display: none; }
.lv-xpt > summary h3 { margin: 0; }
.lv-xpt > summary i { font-style: normal; color: var(--ink-3, #8a8f9e); transition: transform .2s; }
.lv-xpt[open] > summary i { transform: rotate(90deg); }
.lv-xpt table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.lv-xpt th, .lv-xpt td { text-align: left; padding: 7px 8px; border-top: 1px solid var(--line, #2b2e38); vertical-align: top; }
.lv-xpt thead th { border-top: 0; font-size: 12px; font-weight: 700; color: var(--ink-3, #8a8f9e); }
.lv-xpt .g th { padding-top: 16px; border-top: 0; font-size: 14px; font-weight: 800; color: var(--ink, #fff); }
.lv-xpt td.xp { font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
.lv-xpt td.lim { color: var(--ink-3, #8a8f9e); font-size: 12.5px; }
@media (max-width: 520px) {
  .lv-xpt thead { display: none; }
  .lv-xpt tbody tr:not(.g) { display: grid; grid-template-columns: minmax(0, 1fr) auto; border-top: 1px solid var(--line, #2b2e38); padding: 6px 0; }
  .lv-xpt tbody tr:not(.g) td { border: 0; padding: 2px 4px; }
  .lv-xpt td.lim { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) { .lv-xpt > summary i { transition: none; } }
/* знакомство: всё размыто, кроме кнопки уровня (её копия лежит поверх размытия ровно на месте настоящей) */
.lv-spot { position: fixed; inset: 0; z-index: 130; background: rgb(8 10 16 / .55); -webkit-backdrop-filter: blur(9px) saturate(.8); backdrop-filter: blur(9px) saturate(.8); animation: lv-fade .25s ease both; }
@keyframes lv-fade { from { opacity: 0; } }
.lv-ov.lv-blur { -webkit-backdrop-filter: blur(9px) saturate(.8); backdrop-filter: blur(9px) saturate(.8); background: rgb(8 10 16 / .55); }
.lv-spot-btn { position: fixed; z-index: 131; margin: 0 !important; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent, #3550E8) 45%, transparent), 0 0 34px 6px color-mix(in srgb, var(--accent, #3550E8) 55%, transparent) !important; animation: lv-pulse 1.6s ease-in-out infinite; }
.lv-spot-tip { position: fixed; z-index: 131; width: min(300px, calc(100 * var(--vw, 1vw) - 32px)); padding: 14px 16px; border-radius: 16px; background: var(--panel, #17181c); color: var(--ink, #f2f2f2); border: 1px solid color-mix(in srgb, var(--accent, #3550E8) 50%, var(--line, #2b2e38)); box-shadow: 0 18px 40px -12px rgb(0 0 0 / .6); display: grid; gap: 4px; animation: lv-tip-in .28s .06s cubic-bezier(.22, 1, .36, 1) both; }
.lv-spot-tip b { font-size: 16px; }
.lv-spot-tip span { font-size: 13.5px; color: var(--ink-2, #b5b5b5); line-height: 1.4; }
.lv-spot-tip::before { content: ""; position: absolute; top: -7px; left: var(--ax, 28px); width: 12px; height: 12px; background: inherit; border-left: 1px solid color-mix(in srgb, var(--accent, #3550E8) 50%, var(--line, #2b2e38)); border-top: 1px solid color-mix(in srgb, var(--accent, #3550E8) 50%, var(--line, #2b2e38)); transform: rotate(45deg); }
@keyframes lv-tip-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) { .lv-spot, .lv-spot-tip, .lv-spot-btn { animation: none; } }
/* тур: одна карточка — картинка, заголовок, две строки */
.lv-tour { width: min(440px, 100%); display: grid; gap: 18px; padding: 26px 24px 20px; border-radius: 24px; border: 1px solid var(--line, #2b2e38); background: var(--panel, #17181c); color: var(--ink, #f2f2f2); box-shadow: 0 30px 70px -20px rgb(0 0 0 / .65); text-align: center; }
.lv-tour .pic { height: 132px; display: grid; place-items: center; }
.lv-tour h3 { margin: 0; font: 800 24px/1.15 var(--font-display, system-ui); text-wrap: balance; }
.lv-tour p { margin: 0; font-size: 14.5px; line-height: 1.5; color: var(--ink-2, #b5b5b5); text-wrap: balance; }
.lv-tour .dots { display: flex; justify-content: center; gap: 6px; }
.lv-tour .dots i { width: 7px; height: 7px; border-radius: 4px; background: color-mix(in srgb, var(--ink, #fff) 18%, transparent); transition: width .25s, background .25s; }
.lv-tour .dots i.on { width: 22px; background: var(--accent, #3550E8); }
.lv-tour .nav { display: flex; gap: 10px; }
.lv-tour .nav button { flex: 1; padding: 12px; border-radius: 14px; font: inherit; font-weight: 700; font-size: 14.5px; line-height: 1.2; cursor: pointer; border: 1px solid var(--line, #2b2e38); background: transparent; color: var(--ink, #fff); }
.lv-tour .nav .go { background: var(--accent, #3550E8); border-color: transparent; color: var(--on-accent, #fff); }
.lv-tour .slide { display: grid; gap: 10px; animation: lv-slide .26s cubic-bezier(.22, 1, .36, 1); }
@keyframes lv-slide { from { opacity: 0; transform: translateX(14px); } }
@media (prefers-reduced-motion: reduce) { .lv-tour .slide { animation: none; } }
.lv-bigring { position: relative; width: 112px; height: 112px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--accent, #3550E8) var(--p, 60%), color-mix(in srgb, var(--ink, #fff) 12%, transparent) 0); }
.lv-bigring::before { content: ""; position: absolute; inset: 10px; border-radius: 50%; background: var(--panel, #17181c); }
.lv-bigring b { position: relative; font: 800 44px/1 var(--font-display, system-ui); }
.lv-bigring small { position: absolute; bottom: -10px; left: 50%; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--accent, #3550E8); color: var(--on-accent, #fff); font: 700 11.5px/1.2 system-ui, sans-serif; white-space: nowrap; }
.lv-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; max-width: 360px; }
.lv-chips span { display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px; border-radius: 999px; border: 1px solid var(--line, #2b2e38); font-size: 13px; font-weight: 600; }
.lv-chips span b { color: var(--accent, #3550E8); font-variant-numeric: tabular-nums; }
.lv-tq { display: grid; gap: 8px; width: min(300px, 100%); text-align: left; }
.lv-tq div { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 12px; border: 1px solid var(--line, #2b2e38); font-size: 13.5px; }
.lv-tq div i { width: 18px; height: 18px; border-radius: 6px; border: 2px solid var(--line, #2b2e38); flex: none; }
.lv-tq div.ok i { background: #2EAD60; border-color: #2EAD60; }
.lv-tq div em { margin-left: auto; font-style: normal; font-weight: 800; }
/* золото опыта и рофланов: на светлой теме темнее (#946610 — 5:1 к белому; прежнее #D99A1E там было 2,2:1), на тёмной — как было.
   light-dark() берёт color-scheme темы — его ставит каждая страница; старый браузер оставит первое значение */
.lv-letter .gift, .lv-q .xp, .lv-bi .axp, .lv-ppl .st b, .lv-xpt td.xp, .lv-tq div em { color: #D99A1E; color: light-dark(#946610, #D99A1E); }
.lv-tmedals { display: flex; gap: 12px; align-items: flex-end; }
.lv-tmedals .lv-medal { width: 54px; height: 54px; border-radius: 16px; font-size: 22px; }
.lv-tmedals .lv-medal:nth-child(2) { width: 68px; height: 68px; font-size: 28px; }
.lv-tmail { position: relative; width: 120px; height: 86px; border-radius: 16px; border: 2px solid var(--line, #2b2e38); display: grid; place-items: center; }
.lv-tmail svg { width: 64px; height: 64px; color: var(--accent, #3550E8); }
.lv-tmail span { position: absolute; top: -10px; right: -10px; padding: 4px 9px; border-radius: 999px; background: #D99A1E; color: #fff; font: 800 13px/1 system-ui, sans-serif; }
html.unslop .lv-tour .nav .go, html.unslop .lv-tour .dots i.on { background: var(--accent, #3550E8); }
@media (max-width: 600px) { .lv-ov { padding: 0; } .lv-card { width: 100%; height: 100%; border-radius: 0; border: 0; } .lv-body { padding: 14px 16px 24px; } }
html.unslop .lv-bar { height: 7px; }
html.unslop .lv-toast .lv-big, html.unslop .lv-t0 { background: var(--accent, #3550E8); }
/* большие экраны: окно «Прогресс» крупнее на 2K и 4K */
@media (min-width: 2200px) { .lv-card { width: min(1240px, 100%); height: min(1000px, 100%); } }
@media (min-width: 3000px) { .lv-card { width: min(1560px, 100%); height: min(1240px, 100%); font-size: 17px; } .lv-head h2 { font-size: 30px; } }
`;
  const style = document.createElement('style');
  // прежняя графика — прежние файлы (CasualUtil.art), новая — без пиксельного увеличения
    style.textContent = U.art && U.art.old ? CSS.replace(/\/art\/v2\/[\w./-]+/g, (u) => U.art.url(u)) : CSS.replace(/image-rendering: pixelated/g, 'image-rendering: auto');
  document.head.appendChild(style);

  let ME = null;
  // до новых заданий дня — полночь по местному времени (сервер меняет задания по часовому поясу человека). Таймер в «Обзоре»
  const untilMidnight = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n; };
  // до нового задания недели — до понедельника, 00:00 по местному времени (неделя на сервере — с понедельника)
  const untilMonday = () => { const n = new Date(), d = (8 - n.getDay()) % 7 || 7; return new Date(n.getFullYear(), n.getMonth(), n.getDate() + d) - n; };
  const hms = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return Math.floor(t / 3600) + ':' + String(Math.floor(t / 60) % 60).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const dhms = (ms) => { const d = Math.floor(ms / 864e5); return (d ? d + ' ' + plural(d, 'день', 'дня', 'дней') + ' ' : '') + hms(ms - d * 864e5); };
  let resetT = 0;
  function tickReset() {
    clearInterval(resetT);
    const dayEnd = Date.now() + untilMidnight();
    const tick = () => {
      const els = document.querySelectorAll('[data-lv-reset]');
      if (!els.length) { clearInterval(resetT); return; }
      const ms = untilMidnight(), wk = untilMonday();
      els.forEach((e) => { e.textContent = e.dataset.lvReset === 'week' ? dhms(wk) : hms(ms); });
      // полночь: задания уже новые — обновить «Обзор»
      if (Date.now() >= dayEnd) { clearInterval(resetT); setTimeout(() => refreshMe().then(() => { if (tab === 'home' && document.querySelector('[data-lv-reset]')) render(); }).catch(() => {}), 2500); }
    };
    tick();
    resetT = setInterval(tick, 1000);
  }
  const FX_LAYER = ['stars', 'snow', 'embers', 'hearts']; // эффекты слоем в шапке профиля (конфетти — отдельно, при открытии)
  // шрифты ника (награды за уровни; id — как NICK_FONTS в levels.js): Google Fonts, грузятся только буквы ника (&text=).
  // Выбранный шрифт одинаков во всех видах интерфейса: начертание, насыщенность, регистр и интервал вид не меняет (!important)
  const FONTS = { comfortaa: ['Comfortaa', 700], caveat: ['Caveat', 700], lobster: ['Lobster', 400], press: ['Press Start 2P', 400], pacifico: ['Pacifico', 400], russo: ['Russo One', 400], amatic: ['Amatic SC', 700], kelly: ['Kelly Slab', 400], aladin: ['Aladin', 400], yeseva: ['Yeseva One', 400], unbounded: ['Unbounded', 700], underdog: ['Underdog', 400], marck: ['Marck Script', 400], glitch: ['Rubik Glitch', 400], ruslan: ['Ruslan Display', 400], paint: ['Rubik Wet Paint', 400], beastly: ['Rubik Beastly', 400] };
  { const st = document.createElement('style'); st.textContent = Object.entries(FONTS).map(([id, [f, w]]) => `:root .lv-font-${id} { font-family: '${f}', var(--font-display, system-ui), sans-serif !important; font-weight: ${w} !important; font-style: normal !important; font-synthesis: none; text-transform: none !important; letter-spacing: normal !important; font-variant: normal !important; font-feature-settings: normal !important; }`).join('\n'); document.head.appendChild(st); }
  const fontSeen = new Set();
  function needFonts(ids, text) {
    // буквы ника — и строчные, и заглавные: вид интерфейса может писать текст заглавными, а недостающая буква уходит в чужой шрифт
    const t = String(text || ''), list = ids.filter((id) => FONTS[id]), chars = [...new Set(t + t.toUpperCase() + t.toLowerCase())].join('');
    if (!list.length || !chars || fontSeen.has(list.join() + '|' + chars)) return;
    fontSeen.add(list.join() + '|' + chars);
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + list.map((id) => 'family=' + FONTS[id][0].replace(/ /g, '+') + (FONTS[id][1] === 700 ? ':wght@700' : '')).join('&') + '&text=' + encodeURIComponent(chars) + '&display=swap';
    document.head.appendChild(l);
  }
  // значок звания сезона: /art/rank/<id>.svg (id из ответа сервера, только латиница). В окнах без lazy — нужен сразу
  const emblem = (id, size, cls) => (/^[a-z]{2,12}$/.test(String(id || '')) ? `<img class="lv-emb${cls ? ' ' + cls : ''}" src="/art/v2/rank/${id}.webp" width="${size}" height="${size}" alt="" decoding="async">` : '');
  const rankTitle = (id) => { const r = ME && ME.season && (ME.season.ranks || []).find((x) => x.id === id); return r ? r.title : ''; };
  const NEWS_ICON = { level: '★', ach: '🏅', quest: '✓', quest_all: '✓', quest_week: '✓', streak: '🔥', first: '→', invite: '+', invite_me: '+', mentor: '★', invite_rw: '♥', ach_xp: '🏅', freeze: '❄', rank: '★', season: '★' };
  function newsLine(n) {
    if (n.t === 'rank') return `Новое звание: ${n.title}`;
    if (n.t === 'season') return `Начался ${n.title || 'новый сезон'}` + (n.prev && n.prev.rank ? `. Прошлый: ${rankTitle(n.prev.rank) || n.prev.rank}${n.prev.place ? `, ${n.prev.place}-е место` : ''}` : '');
    if (n.t === 'level') return `Новый уровень: ${n.to} · ${n.rank}`;
    if (n.t === 'ach') return `Достижение «${n.title}»${n.tier ? ' · ' + ['', 'бронза', 'серебро', 'золото'][n.tier] : ''}${n.xp ? ` · +${n.xp}` : ''}`;
    if (n.t === 'ach_xp') return `Опыт за полученные достижения · +${n.xp}`;
    if (n.t === 'quest') return `Задание выполнено: ${n.title}\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'quest_all') return `Все задания дня\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'quest_week') return `Задание недели: ${n.title}\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'streak') return `Серия ${n.streak} ${plural(n.streak, 'день', 'дня', 'дней')} подряд\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'freeze') return `«Заморозка» спасла серию: ${n.streak} ${plural(n.streak, 'день', 'дня', 'дней')}`;
    if (n.t === 'first') return `Первые шаги: ${n.title}\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'invite') return `Друг по твоей ссылке дошёл до 3-го уровня\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'invite_me') return `Приглашение друга засчитано\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'mentor') return `Друг по твоей ссылке дошёл до 10-го уровня\u00a0·\u00a0+${n.xp}`;
    if (n.t === 'invite_rw') return `Награда за друзей: ${n.title}`;
    if (n.t === 'gift') return `Подарок из почты ·\u00a0+${n.xp}\u00a0опыта`;
    return '';
  }

  // ---------- плашки наград ----------
  let pulling = false, noteT = 0;
  async function pullNews() {
    if (!ME || pulling) return;
    pulling = true;
    try {
      const d = await api('/levels/news');
      if (d.news && d.news.length) { showNews(d.news); refreshMe(); }
    } catch (e) {} finally { pulling = false; }
  }
  function showNews(list) {
    if (ME && ME.prefs && ME.prefs.notify === false) return;
    const lvl = [...list].reverse().find((n) => n.t === 'level');
    // новое звание сезона — его значок в заголовке плашки, если уровень не поднялся
    const rk = !lvl ? [...list].reverse().find((n) => n.t === 'rank') : null;
    // новый уровень или звание — в заголовке плашки, в списке их не повторяем
    const lines = list.filter((n) => !(lvl && n.t === 'level') && n !== rk).map(newsLine).filter(Boolean);
    if (!lines.length && !lvl && !rk) return;
    const head = lvl ? { big: lvl.to, title: `Новый уровень: ${lvl.rank}` } : rk ? { img: rk.rank, title: `Новое звание: ${rk.title}` } : { big: NEWS_ICON[list[0].t] || '★', title: lines.length > 1 ? 'Награды' : 'Награда' };
    let box = document.getElementById('lvToast');
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'lvToast';
    box.className = 'lv-toast';
    box.setAttribute('role', 'status');
    box.innerHTML = `<div class="lv-t-head"><span class="lv-big">${head.img ? emblem(head.img, 40) : esc(head.big)}</span><b>${esc(head.title)}</b><button type="button" class="x" aria-label="Закрыть">✕</button></div><ul>${lines.slice(0, 5).map((l) => `<li>${esc(l)}</li>`).join('')}${lines.length > 5 ? `<li>и ещё ${lines.length - 5}</li>` : ''}</ul>`;
    box.addEventListener('click', (e) => { box.remove(); if (!e.target.closest('.x')) openProgress('home'); });
    document.body.appendChild(box);
    clearTimeout(noteT);
    noteT = setTimeout(() => box.remove(), 8000);
  }
  // сигнал из комнаты присутствия (online.js): кто-то отреагировал — у меня награда
  document.addEventListener('casual-levels-news', pullNews);

  // ---------- строка в меню и кружок у аватара ----------
  function paintMenu() {
    const panel = document.getElementById('hmPanel');
    if (!panel || !ME) return;
    let row = panel.querySelector('.lv-row');
    if (!row) {
      const twin = panel.querySelector('.hm-all');
      row = document.createElement('button');
      row.type = 'button';
      row.className = (twin ? twin.className.replace(/\bhm-all\b/, '') : 'pill') + ' lv-row';
      row.addEventListener('click', () => openProgress('home'));
      if (twin) twin.after(row); else panel.prepend(row);
    }
    const q = ME.quests ? ME.quests.daily : [];
    const qd = q.filter((x) => x.done).length;
    row.title = 'Уровень, задания и достижения';
    // «Почта»: подарки и письма; непрочитанное — красная цифра, и точка на ☰ (header-menu.js ищет .wn-dot)
    let mail = panel.querySelector('.lv-mailrow');
    if (!mail) {
      mail = document.createElement('button');
      mail.type = 'button';
      mail.className = row.className.replace(/\blv-row\b/, '') + ' lv-mailrow';
      mail.title = 'Подарки и письма';
      mail.addEventListener('click', () => openProgress('mail'));
      row.after(mail);
      const shop = document.createElement('button');
      shop.type = 'button';
      shop.className = row.className.replace(/\blv-row\b/, '') + ' lv-shoprow';
      shop.title = 'Магазин: рофланы';
      shop.innerHTML = `${SHOP_ICON}<span class="hm-t">Магазин</span>`;
      shop.addEventListener('click', () => openShop());
      mail.after(shop);
    }
    const m = +ME.mail || 0;
    const mh = `${MAIL_ICON}<span class="hm-t">Почта</span>${m ? `<span class="lv-cnt">${m}</span><i class="wn-dot"></i>` : ''}`;
    if (mail.innerHTML !== mh) mail.innerHTML = mh;
    row.innerHTML = `<span class="lv-top"><b>${emblem(ME.rankId, 18, 'sm')}Уровень ${ME.level} · ${esc(ME.rank)}</b><span>${nf(ME.into)} / ${nf(ME.need)}</span></span>
      ${bar(Math.min(100, Math.round((ME.into / ME.need) * 100)))}
      <span class="lv-sub"><span>Задания ${qd}/${q.length}</span>${ME.streak.days ? `<span>🔥 ${ME.streak.days} ${plural(ME.streak.days, 'день', 'дня', 'дней')}</span>` : ''}${ME.event ? `<span>${esc(ME.event.title)}</span>` : ''}</span>`;
  }
  function paintAccount() {
    const header = document.querySelector('header');
    const box = header && header.querySelector('#account, [data-account], #userBar');
    // кружок — на самом аватаре (у #account на главной нет своего размера: display: contents)
    const acc = box && (box.querySelector('.avatar, .ava, img') || box);
    if (!acc || !ME) return;
    // своя цифра на аватаре только путала: уровень и так виден на кнопке «Уровень» рядом
    const n = acc.querySelector(':scope > .lv-num');
    if (n) n.remove();
  }
  // ---------- магазин за рофланы: /shop.js (window.CasualShop) грузится один раз — по нажатию или после /levels/me,
  // чтобы надетое (рамки, ник, курсор, фон) и проверка «куплено» для Васяна работали на любой странице ----------
  const loadShop = () => (window.CasualShop ? Promise.resolve(window.CasualShop)
    : window.CasualUtil && window.CasualUtil.script ? window.CasualUtil.script('/shop.js', () => !!window.CasualShop).then(() => window.CasualShop) : Promise.reject(new Error('нет util.js')));
  const openShop = (section) => loadShop().then((s) => s && s.open(section)).catch(() => {});
  // ---------- кнопки в шапке: уровень (мигает до первого нажатия) и магазин ----------
  const SEEN_KEY = 'casualhub.levels.seen.v1';
  // прошлый ответ /levels/me для шапки (уровень, прогресс, звание) — чтобы значок не появлялся с задержкой на каждой странице
  const HEAD_KEY = 'casualhub.lv.head.v1';
  let meLoad = null;
  const dropHead = () => { try { localStorage.removeItem(HEAD_KEY); } catch (e) {} document.querySelectorAll('header .lv-hbtn, header .lv-shop').forEach((b) => b.remove()); };
  const seen = () => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return true; } };
  const markSeen = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) {} document.querySelectorAll('.lv-hbtn.lv-pulse').forEach((b) => b.classList.remove('lv-pulse')); };
  const MAIL_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>';
  const SHOP_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>';
  let tipT = 0;
  function paintHeader(m = ME) {
    const header = document.querySelector('header');
    if (!header || !m) return;
    const bar = header.querySelector('.masthead-right > .user-bar') || header.querySelector('.user-bar') || header;
    const twin = bar.querySelector('.pill, .theme-btn');
    const cls = twin && /\bpill\b/.test(twin.className) ? 'pill' : 'theme-btn';
    // перед «Друзьями», а если их нет — перед профилем
    const before = bar.querySelector(':scope > [data-friends-btn]') || bar.querySelector(':scope > #account, :scope > [data-account], :scope > #userBar') || bar.querySelector(':scope > .hm-wrap');
    let btn = bar.querySelector(':scope > .lv-hbtn');
    btn = btn || (header.querySelector('.hm-left > .lv-hbtn'));
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = cls + ' lv-hbtn';
      btn.addEventListener('click', () => { markSeen(); if (ME) openProgress('home'); else if (meLoad) meLoad.then(() => { if (ME) openProgress('home'); }); });
      const shop = document.createElement('button');
      shop.type = 'button';
      shop.className = cls + ' lv-shop';
      shop.title = 'Магазин: рофланы';
      shop.setAttribute('aria-label', 'Магазин');
      shop.innerHTML = SHOP_ICON;
      shop.addEventListener('click', () => openShop());
      // место слева у логотипа (header-menu.js), иначе — перед «Друзьями»
      const slot = header.querySelector('.hm-left');
      if (slot) { slot.appendChild(btn); slot.appendChild(shop); }
      else if (before) { bar.insertBefore(btn, before); bar.insertBefore(shop, before); } else { bar.appendChild(btn); bar.appendChild(shop); }
    }
    const p = Math.min(100, Math.round((m.into / Math.max(1, m.need)) * 100));
    const html = `<span class="lv-ring" style="--p:${p}%"><b>${m.level}</b></span><span class="lv-hl">Уровень</span>`;
    if (btn.innerHTML !== html) btn.innerHTML = html;
    const t = `Уровень ${m.level} · ${m.rank} · ${m.into} / ${m.need} опыта`;
    if (btn.title !== t) { btn.title = t; btn.setAttribute('aria-label', t); }
    btn.classList.toggle('lv-pulse', !seen());
  }
  // котик Васян (подарок «Первой десятке»): vasyan.js показывает его только хозяину — флаг в этом браузере.
  // back — когда Васяна в последний раз вернули (ушёл навсегда, вернули в магазине): по нему vasyan.js возвращает
  // котика и здесь. Пишется раньше флага: vasyan.js, который грузится по флагу, уже видит время возврата
  function vasyanOwn(on, back) {
    let was = null, fresh = false;
    try {
      was = localStorage.getItem('casualhub.vasyan.own');
      fresh = back > 0 && String(back) !== localStorage.getItem('casualhub.vasyan.back');
      if (fresh) localStorage.setItem('casualhub.vasyan.back', String(back));
      if (on) localStorage.setItem('casualhub.vasyan.own', '1'); else localStorage.removeItem('casualhub.vasyan.own');
    } catch (e) {}
    if (!!was !== on || (on && fresh)) document.dispatchEvent(new CustomEvent('casualhub:vasyan', { detail: { own: on } }));
  }
  async function refreshMe() {
    try {
      const d = await api('/levels/me');
      if (!d.on) { ME = null; dropHead(); return; }
      ME = d;
      try { const u = read('ocenshik.user.v1'); if (u) localStorage.setItem(HEAD_KEY, JSON.stringify({ id: u.id, level: d.level, into: d.into, need: d.need, rank: d.rank })); } catch (e) {}
      vasyanOwn(!!d.vasyan, +d.vasyanBack || 0);
      loadShop().catch(() => {}); // надетое из магазина и «куплено» для Васяна — на любой странице
      document.documentElement.classList.add('lv-on');
      paintMenu();
      paintHeader();
      paintAccount();
      paintAvatars();
    } catch (e) {}
  }

  // ---------- кружки уровня у чужих аватаров ([data-ava] в комментариях и у друзей) ----------
  const looks = new Map(); // id -> оформление или null
  let pend = new Set(), lookT = 0;
  function paintAvatars(root) {
    if (!ME) return;
    const els = (root || document).querySelectorAll('[data-ava]');
    for (const el of els) {
      const id = el.getAttribute('data-ava');
      if (!/^[0-9a-f]{24}$/.test(id || '')) continue;
      if (looks.has(id)) decorate(el, looks.get(id));
      else pend.add(id);
    }
    if (pend.size && !lookT) lookT = setTimeout(loadLooks, 120);
  }
  async function loadLooks() {
    lookT = 0;
    const ids = [...pend].slice(0, 150);
    pend = new Set([...pend].slice(150));
    ids.forEach((id) => looks.set(id, null));
    try {
      const d = await api('/levels/users?ids=' + ids.join(','));
      for (const [id, l] of Object.entries(d.users || {})) looks.set(id, l);
    } catch (e) {}
    paintAvatars();
  }
  function decorate(el, l) {
    if (el.dataset.lv === (l ? l.level + l.frame : '-')) return;
    el.dataset.lv = l ? l.level + l.frame : '-';
    el.querySelectorAll(':scope > .lv-num').forEach((x) => x.remove());
    [...el.classList].filter((c) => c.startsWith('lv-frame-')).forEach((c) => el.classList.remove(c));
    if (!l || l.level < 2) return;
    el.classList.add('lv-has');
    if (l.frame) el.classList.add('lv-frame-' + l.frame);
    const n = document.createElement('i');
    n.className = 'lv-num';
    n.textContent = l.level;
    n.setAttribute('aria-hidden', 'true');
    el.appendChild(n);
  }
  let moT = 0;
  new MutationObserver((recs) => {
    if (window.CasualUtil.quiet(recs)) return;
    // строка уровня в профиле — в том же кадре, что и карточка профиля (из прошлого раза), а не через запрос: вёрстка не прыгает
    if (location.pathname.startsWith('/profile')) paintProfile();
    if (!ME) return;
    clearTimeout(moT); moT = setTimeout(() => { paintAvatars(); paintProfile(); paintAccount(); paintHeader(); }, 150);
  }).observe(document.documentElement, { subtree: true, childList: true });

  // ---------- профиль: уровень, звание, витрина, рамка, цвет ника и фон ----------
  // прошлый ответ /levels/profile для последних открытых профилей: строку уровня рисуем сразу, свежий ответ её поправит
  const PROF_KEY = 'casualhub.lv.prof.v1';
  const profCached = (id) => { const all = read(PROF_KEY); return (all && all[id]) || null; };
  const profKeep = (id, d) => {
    try {
      const all = read(PROF_KEY) || {};
      delete all[id];
      if (d && d.on && !d.hidden) all[id] = { on: true, level: d.level, into: d.into, need: d.need, rank: d.rank, look: d.look || {}, showcase: d.showcase || [] };
      const ids = Object.keys(all);
      ids.slice(0, Math.max(0, ids.length - 12)).forEach((k) => delete all[k]);
      localStorage.setItem(PROF_KEY, JSON.stringify(all));
    } catch (e) {}
  };
  let profFor = '', profData = null;
  let confFor = '';
  // пиксельное конфетти над карточкой профиля (награда 45-го уровня); при «меньше движения» — нет
  function burst(host) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const COLS = ['#F26A55', '#F2BA44', '#43C97A', '#5B74FF', '#E85FA5', '#E8EAF0'];
    const box = document.createElement('div');
    box.className = 'lv-conf'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = Array.from({ length: 40 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${COLS[i % COLS.length]};--d:${(i % 8) * 0.07}s;--x:${((i * 53) % 60) - 30}px"></i>`).join('');
    host.appendChild(box);
    setTimeout(() => box.remove(), 2600);
  }
  const ACH_TOTAL = 25;
  async function paintProfile() {
    if (!location.pathname.startsWith('/profile')) return;
    const hero = document.querySelector('.card.hero');
    const who = hero && hero.querySelector('.who');
    if (!who || who.querySelector(':scope > .lv-prof:not([data-stale])')) return; // уже нарисовано (карточка своя у каждого профиля)
    const idOf = (w) => { const seen = w.querySelector('[data-seen]'), me = read('ocenshik.user.v1'); return seen ? seen.getAttribute('data-seen') : (me && me.serverId) || (me && me.id) || ''; };
    const id = idOf(who);
    if (!/^[0-9a-f]{24}$/.test(id)) return;
    // строка из прошлого раза (data-stale) заменяется свежей, когда придёт ответ; готовую не трогаем
    const cur = who.querySelector('.lv-prof[data-for="' + id + '"]');
    if (cur && !cur.dataset.stale) return;
    // /levels/me ещё не пришёл: только то, что помним с прошлого раза, без запросов
    if (!ME) { const c = !cur && profCached(id); if (c) paintProf(hero, who, id, c, true); return; }
    if (profFor !== id) {
      profFor = id; profData = null;
      const c = !cur && profCached(id);
      if (c) paintProf(hero, who, id, c, true);
      try { profData = await api('/levels/profile?id=' + id); profKeep(id, profData); } catch (e) { profData = null; }
    }
    // пока ждали ответа, профиль мог перерисоваться: берём карточку заново
    const d = profData, hero2 = document.querySelector('.card.hero'), who2 = hero2 && hero2.querySelector('.who');
    const now = who2 && who2.querySelector('.lv-prof[data-for="' + id + '"]');
    if (!d || !who2 || idOf(who2) !== id || (now && !now.dataset.stale)) return;
    if (!d.on || d.hidden) { who2.querySelectorAll('.lv-prof').forEach((x) => x.remove()); return; }
    paintProf(hero2, who2, id, d, false);
  }
  function paintProf(hero, who, id, d, stale) {
    who.querySelectorAll('.lv-prof').forEach((x) => x.remove());
    const box = document.createElement('div');
    box.className = 'lv-prof';
    box.dataset.for = id;
    if (stale) box.dataset.stale = '1';
    const pr = Math.min(100, Math.round(((+d.into || 0) / Math.max(1, +d.need || 1)) * 100));
    box.innerHTML = `<span class="lv-pring" style="--p:${pr}%" title="Уровень ${d.level} · ${esc(d.rank)}" aria-label="Уровень ${d.level}"><b>${d.level}</b></span>${d.look.rank ? `<span class="lv-chip">${emblem(d.look.rankId, 16, 'sm')}${esc(d.look.rank)}</span>` : ''}${(d.showcase || []).map((a) => { const art = ACH_ART[a.code] || ACH_ART.critic; return `<span class="lv-show"><i class="lv-sic px" style="--c1:${art[0]};--c2:${art[1]}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${art[2]}</svg>${achPx(a.code)}</i>${esc(a.title)}</span>`; }).join('')}`;
    const sub = who.querySelector('.sub');
    if (sub) sub.after(box); else who.appendChild(box);
    const name = hero.querySelector('#profileName');
    if (name && d.look.color && ME && ME.colors) name.style.color = ME.colors[d.look.color] || '';
    const ava = hero.querySelector('#avaWrap');
    if (ava) { [...ava.classList].filter((c) => c.startsWith('lv-frame-')).forEach((c) => ava.classList.remove(c)); if (d.look.frame) ava.classList.add('lv-frame-' + d.look.frame); }
    // ник с тенью или радужный, корона у «Мастера» и «Легенды», котик Васян, звездопад в шапке, конфетти один раз за просмотр
    if (name) { [...name.classList].filter((c) => c.startsWith('lv-nick-')).forEach((c) => name.classList.remove(c)); if (d.look.nick) name.classList.add('lv-nick-' + d.look.nick); }
    // шрифт ника: класс и сам шрифт (только буквы этого ника)
    if (name) { [...name.classList].filter((c) => c.startsWith('lv-font-')).forEach((c) => name.classList.remove(c)); if (d.look.font && FONTS[d.look.font]) { name.classList.add('lv-font-' + d.look.font); needFonts([d.look.font], name.textContent); } }
    if (ava) {
      ava.querySelectorAll(':scope > .lv-crown, :scope > .lv-pet').forEach((x) => x.remove());
      if (d.look.frame === 'frame4' || d.look.frame === 'frame6') ava.insertAdjacentHTML('beforeend', '<img class="lv-crown" src="/art/v2/crown.svg" width="44" height="30" alt="" aria-hidden="true">');
      if (d.look.pet) ava.insertAdjacentHTML('beforeend', '<i class="lv-pet" aria-hidden="true"></i>');
    }
    const anyBan = hero.querySelector('.banner');
    if (anyBan) { anyBan.querySelectorAll(':scope > i[class^="lv-fx-"]').forEach((x) => x.remove()); if (FX_LAYER.includes(d.look.fx)) anyBan.insertAdjacentHTML('beforeend', `<i class="lv-fx-${d.look.fx}" aria-hidden="true"></i>`); }
    if (d.look.fx === 'confetti' && confFor !== id) { confFor = id; burst(hero); }
    const banner = hero.querySelector('.banner.def');
    [...hero.classList].filter((c) => c.startsWith('lv-bg-')).forEach((c) => hero.classList.remove(c));
    if (d.look.bg) hero.classList.add('lv-bg-' + d.look.bg);
    if (banner && d.look.bg) banner.classList.add('lv-bg-' + d.look.bg);
    if (!stale) paintProfileAch(id);
  }
  // карточка «Ачивки» в профиле: одна система с «Прогрессом» (свой профиль — всё, чужой — только полученное)
  let achFor = '', achData = null;
  async function paintProfileAch(id) {
    const card = [...document.querySelectorAll('#app .card')].find((c) => { const h = c.querySelector('.head h2'); return h && h.textContent.trim() === 'Ачивки'; });
    if (!card || card.dataset.lv === id) return;
    if (achFor !== id) { achFor = id; achData = null; try { achData = (await api('/levels/achievements?id=' + id)).items; } catch (e) { achData = null; } }
    if (!achData || card.dataset.lv === id) return;
    card.dataset.lv = id;
    const got = achData.filter((a) => a.got).length;
    const label = card.querySelector('.head .label');
    if (label) label.textContent = `${got} из ${ACH_TOTAL}`;
    // общая полоска «открыто N%» над списком — по тем же достижениям
    const sum = card.querySelector(':scope > .ach-sum');
    if (sum) {
      const p = Math.round((got / ACH_TOTAL) * 100);
      sum.setAttribute('aria-label', `Открыто ${p}% достижений`);
      const i = sum.querySelector('.tr i'), bb = sum.querySelector('b');
      if (i) i.style.width = p + '%';
      if (bb) bb.textContent = p + '%';
    }
    card.querySelectorAll(':scope > .bdg, :scope > .bdg-more, :scope > details').forEach((x) => x.remove());
    const box = document.createElement('div');
    box.className = 'lv-prof-ach';
    box.innerHTML = achData.length ? achList(achData, false) : '<p class="lv-muted">Пока нет полученных достижений.</p>';
    card.appendChild(box);
    fitAch(card, box);
  }
  // свободное место в карточке «Ачивки» — под ачивки из «Ещё N»: неполный последний ряд дополняем всегда (высоты он
  // почти не добавляет), дальше — по ряду, пока карточка не растёт (обычная высота блока) и ничего не уходит в прокрутку
  // (высоту блока задали вручную). Поменялся размер карточки (ширина окна, высоту блока потянули) — заново от «полученные + 6»
  let achRO = null;
  function fitAch(card, box) {
    if (achRO) { achRO.disconnect(); achRO = null; }
    const main = box.querySelector(':scope > .lv-bdg'), more = box.querySelector(':scope > .lv-more');
    const rest = more && more.querySelector('.lv-bdg'), sum = more && more.querySelector('summary');
    if (!main || !rest || !sum) return;
    const all = [...main.children, ...rest.children], base = main.children.length;
    let cur = base, lastW = -1, lastH = -1;
    // переносим только те карточки, что меняют место: страница профиля перерисовывается на каждую перемену в разметке
    const put = (n) => {
      if (n > cur) main.append(...all.slice(cur, n));
      else if (n < cur) rest.prepend(...all.slice(n, cur));
      cur = n;
      const t = `Ещё ${all.length - n}`;
      if (sum.textContent !== t) sum.textContent = t;
      more.hidden = n >= all.length;
    };
    const cols = () => Math.max(1, getComputedStyle(main).gridTemplateColumns.split(' ').filter(Boolean).length);
    const roomy = () => card.scrollHeight <= card.clientHeight + 1;
    // всё синхронно, без кадра между «добавили» и «убрали»: раскладка профиля не видит промежуточной высоты
    const fit = () => {
      if (!card.isConnected || more.open || !card.getClientRects().length) return;
      const c = cols();
      let n = Math.min(all.length, Math.ceil(base / c) * c); // исходные и неполный ряд до конца
      put(n);
      if (!roomy()) { n = base; put(n); }
      while (n < all.length) {
        const h0 = card.getBoundingClientRect().height, next = Math.min(all.length, n + c);
        put(next);
        if (card.getBoundingClientRect().height > h0 + 0.5 || !roomy()) { put(n); break; }
        n = next;
      }
      const r = card.getBoundingClientRect();
      lastW = r.width; lastH = r.height;
    };
    fit();
    more.addEventListener('toggle', () => { if (!more.open) fit(); });
    if (!('ResizeObserver' in window)) return;
    let raf = 0;
    achRO = new ResizeObserver(() => {
      const r = card.getBoundingClientRect();
      if (Math.abs(r.width - lastW) < 0.5 && Math.abs(r.height - lastH) < 0.5) return; // это мы сами и подогнали
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; fit(); });
    });
    achRO.observe(card);
  }

  // ---------- окно «Прогресс» ----------
  const TABS = [['home', 'Обзор'], ['mail', 'Почта'], ['ach', 'Достижения'], ['board', 'Рейтинг'], ['hist', 'История'], ['recap', 'Итоги 2026'], ['look', 'Оформление'], ['invite', 'Пригласить']];
  const SOON_TABS = new Set(); // вкладки «в разработке»: серые, с подсказкой (сейчас таких нет)
  const soon = (k) => SOON_TABS.has(k);
  let ov = null, tab = 'home', lastFocus = null;
  function openProgress(which) {
    if (!ME) return;
    markSeen();
    shown = ''; // открыли окно — вкладка появляется с анимацией
    tab = which || tab;
    lastFocus = document.activeElement;
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'lv-ov';
      ov.innerHTML = `<div class="lv-card" role="dialog" aria-modal="true" aria-labelledby="lvTitle"><div class="lv-head"><h2 id="lvTitle">Прогресс</h2><button type="button" class="x" aria-label="Закрыть">✕</button></div><div class="lv-tabs" role="tablist"></div><div class="lv-body" id="lvBody"></div></div>`;
      ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('.lv-head .x')) closeProgress(); });
      ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeProgress(); });
    }
    document.body.appendChild(ov);
    document.documentElement.style.overflow = 'hidden';
    renderTabs();
    render();
    // фокус — внутрь окна: на выбранную вкладку, а если её не видно — на само окно
    requestAnimationFrame(() => { const b = ov.querySelector('.lv-tabs [aria-selected="true"]'); const card = ov.querySelector('.lv-card'); if (b) b.focus(); else if (card) { card.tabIndex = -1; card.focus(); } });
  }
  function closeProgress() {
    if (!ov) return;
    soonTip(null);
    ov.remove();
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function renderTabs() {
    const t = ov.querySelector('.lv-tabs');
    if (soon(tab)) tab = 'home';
    t.innerHTML = TABS.filter(([k]) => k !== 'recap' || ME.recap).map(([k, n]) => soon(k)
      ? `<button type="button" class="soon" data-soon-tab="${k}" aria-disabled="true" aria-label="${n} — в разработке">${n}</button>`
      : `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab || (k === 'home' && tab === 'ranks')}">${n}${k === 'mail' && +ME.mail ? ` (${ME.mail})` : ''}</button>`).join('');
    t.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => { tab = b.dataset.tab; renderTabs(); render(); });
      b.addEventListener('pointerenter', () => prefetch(b.dataset.tab));
      b.addEventListener('focus', () => prefetch(b.dataset.tab));
    });
    t.querySelectorAll('[data-soon-tab]').forEach((b) => {
      const show = () => soonTip(b), hide = () => soonTip(null);
      b.addEventListener('mouseenter', show); b.addEventListener('mouseleave', hide); b.addEventListener('focus', show); b.addEventListener('blur', hide);
      b.addEventListener('click', () => { show(); clearTimeout(tipT); tipT = setTimeout(hide, 1500); });
    });
  }
  // подсказка «В разработке» над серой вкладкой (вкладки прокручиваются вбок, поэтому подсказка — поверх окна)
  function soonTip(b) {
    let tip = document.querySelector('.lv-soon-tip');
    if (!b) { if (tip) tip.remove(); return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'lv-soon-tip'; tip.setAttribute('role', 'status'); document.body.appendChild(tip); }
    tip.textContent = 'В разработке';
    const r = b.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - 120, r.left + r.width / 2 - 50)) + 'px';
    tip.style.top = r.bottom + 8 + 'px';
  }
  const body = () => ov.querySelector('#lvBody');
  let seq = 0, shown = '';
  // вкладка → последний HTML: при переключении показывается сразу, свежий приходит следом
  const tabCache = new Map();
  const PREFETCH = new Set(['home', 'ach', 'board', 'hist', 'look']); // без побочных действий: их можно грузить заранее
  const prefetch = (k) => { if (!PREFETCH.has(k) || tabCache.has(k) || !VIEWS[k]) return; Promise.resolve().then(() => VIEWS[k]()).then((h) => { if (!tabCache.has(k)) tabCache.set(k, h); }, () => {}); };
  // перерисовка той же вкладки (после нажатия): прокрутка на месте, анимации появления сразу доиграны —
  // иначе в видах интерфейса карточки «въезжали» заново на каждый клик. Бесконечные (рамки, радужный ник) идут как шли
  const settle = (b) => { try { b.getAnimations({ subtree: true }).forEach((a) => { if (a.effect && a.effect.getTiming().iterations !== Infinity) a.finish(); }); } catch (e) {} };
  async function render() {
    const my = ++seq;
    const b = body();
    const again = shown === tab && b.childElementCount > 0;
    const switched = !!shown && shown !== tab;
    let instant = again;
    if (!again) {
      // сразу, не дожидаясь сервера: прошлый вид этой вкладки или «Загружаю…»
      b.scrollTop = 0;
      const c = tabCache.get(tab);
      b.innerHTML = c || '<p class="lv-muted">Загружаю…</p>';
      if (switched) settle(b);
      if (c && BIND[tab]) BIND[tab](b);
      shown = tab;
      instant = switched || !!c;
    }
    try {
      const html = await VIEWS[tab]();
      if (my !== seq || !ov.isConnected) return;
      tabCache.set(tab, html);
      const top = b.scrollTop;
      b.innerHTML = html;
      if (instant) { b.scrollTop = top; settle(b); }
      shown = tab;
      if (BIND[tab]) BIND[tab](b);
    } catch (e) {
      if (my === seq) b.innerHTML = `<p class="lv-err">${esc(e.message || 'Не получилось загрузить')}</p>`;
    }
  }
  const pct = (a, b) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
  // что даёт каждый уровень: оформление (rewards) и еда Васяну (foods); взятые — с галочкой, ближайшая — подсвечена
  function levelGifts(m) {
    const by = new Map();
    const add = (lv, html) => { if (!by.has(lv)) by.set(lv, []); by.get(lv).push(html); };
    (m.rewards || []).forEach((r) => add(+r.level, esc(r.title)));
    (m.foods || []).forEach((f) => add(+f.level, `<span>Еда Васяну:</span> <span>${esc(f.title)}</span>`));
    const lvls = [...by.keys()].filter((l) => l > 1).sort((a, b) => a - b);
    if (!lvls.length) return '';
    const next = lvls.find((l) => l > m.level);
    return `<ol class="lv-gifts">${lvls.map((l) => {
      const got = l <= m.level;
      return `<li class="${got ? 'got' : l === next ? 'next' : ''}"><span class="l">${l}</span><span class="t">${by.get(l).join('<span class="sep"> · </span>')}</span>${got ? '<i aria-hidden="true">✓</i>' : l === next ? '<b>следующая</b>' : ''}</li>`;
    }).join('')}</ol>`;
  }
  // эмблемы достижений: [цвет 1, цвет 2, рисунок 24×24] — тот же вид, что у ачивок в профиле
  const ACH_ART = {
    first10: ['#F9A8D4', '#F28E4C', '<path d="M5 20v-9L4 4l4.5 3h7L20 4l-1 7v9z"/><path d="M9.5 12.5h.01M14.5 12.5h.01M11 15.5h2"/>'],
    founder: ['#67E8F9', '#0284C7', '<path d="M12 3c3 2 4.5 5.5 4.5 9.5L14.6 16H9.4l-1.9-3.5C7.5 8.5 9 5 12 3z"/><circle cx="12" cy="9.6" r="1.6"/><path d="M7.6 12.4L5 15v3.2l4.2-2.2M16.4 12.4L19 15v3.2l-4.2-2.2M10.6 18.5L12 21l1.4-2.5"/>'],
    first_steps: ['#86EFAC', '#16A34A', '<path d="M8 3.5c1.6 0 2.6 1.6 2.6 3.6S9.6 11 8 11 5.4 9.1 5.4 7.1 6.4 3.5 8 3.5zM7.4 13.5h1.8l.4 2.5c.2 1.4-.6 2.5-1.6 2.5s-1.8-1.1-1.6-2.5zM16 7.5c1.6 0 2.6 1.6 2.6 3.6S17.6 15 16 15s-2.6-1.9-2.6-3.9 1-3.6 2.6-3.6zM15.4 17.5h1.8l.4 1.5c.2 1.4-.6 1.5-1.6 1.5s-1.8-.1-1.6-1.5z"/>'],
    riddler: ['#FDE68A', '#D97706', '<circle cx="12" cy="12" r="8.2"/><path d="M9.6 9.7a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.5M12 16.9h.01"/>'],
    critic: ['#60A5FA', '#4F46E5', '<path d="M3.5 9L12 4.5 20.5 9z"/><path d="M6.5 11v6M10.2 11v6M13.8 11v6M17.5 11v6M4 20h16"/>'],
    reviewer: ['#5EEAD4', '#0D9488', '<path d="M4.5 19.5l2.6-7.6L15 4l5 5-7.9 7.9z"/><path d="M4.5 19.5l5.2-5.2"/><circle cx="11.2" cy="12.8" r="1.5"/>'],
    omnivore: ['#C084FC', '#7C3AED', '<circle cx="12" cy="12" r="8.2"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z" fill="currentColor"/>'],
    finisher: ['#FCA5A5', '#DC2626', '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.5h16M8.5 3.5v3M15.5 3.5v3M8.8 14.5l2.2 2.2 4.4-4.4"/>'],
    moved: ['#FDBA74', '#EA580C', '<path d="M4 12h12M12 6.5l5.5 5.5-5.5 5.5"/><path d="M20 5v14"/>'],
    fullalbum: ['#C4B5FD', '#7C3AED', '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="2.6"/><path d="M12 6.2a5.8 5.8 0 0 1 5.8 5.8M12 17.8A5.8 5.8 0 0 1 6.2 12"/>'],
    tiermaker: ['#6EE7B7', '#059669', '<rect x="4" y="4.5" width="4" height="3.4" rx="1"/><rect x="4" y="10.3" width="4" height="3.4" rx="1"/><rect x="4" y="16.1" width="4" height="3.4" rx="1"/><path d="M11 6.2h9M11 12h6M11 17.8h3"/>'],
    masterpiece: ['#FDE68A', '#D97706', '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>'],
    soul: ['#A78BFA', '#6D28D9', '<circle cx="9" cy="8.2" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M15.6 5.2a3.2 3.2 0 0 1 0 6M17 13.6a5.5 5.5 0 0 1 3.5 5.9"/>'],
    chatter: ['#93C5FD', '#2563EB', '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>'],
    fan: ['#F9A8D4', '#DB2777', '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>'],
    popular: ['#FDBA74', '#EA580C', '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6 0-3.6 3-5.6 3.6-9.2 2.6 1.5 4.4 4 4.4 6.6 1-.8 1.5-2 1.6-3.1 1.8 1.6 3.4 3.7 3.4 5.7 0 3.4-2.6 6-6.5 6z"/>'],
    recruiter: ['#A5B4FC', '#4338CA', '<circle cx="10" cy="8" r="3.4"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0"/><path d="M18.5 7.5v6M15.5 10.5h6"/>'],
    mentor: ['#93C5FD', '#1D4ED8', '<path d="M12 4.5L22 9l-10 4.5L2 9z"/><path d="M6 11v4.5c0 1.6 2.7 3 6 3s6-1.4 6-3V11M20 10v5.5"/>'],
    invited: ['#F9A8D4', '#DB2777', '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/><path d="M12 17.2s-2.6-1.5-2.6-3.3a1.4 1.4 0 0 1 2.6-.7 1.4 1.4 0 0 1 2.6.7c0 1.8-2.6 3.3-2.6 3.3z" fill="currentColor" stroke="none"/>'],
    auctioneer: ['#FCD34D', '#B45309', '<circle cx="12" cy="12" r="8.2"/><path d="M12 12V3.8M12 12l7.2 4M12 12l-7.2 4"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>'],
    lucky: ['#86EFAC', '#15803D', '<circle cx="9" cy="9" r="3.2"/><circle cx="15" cy="9" r="3.2"/><circle cx="9" cy="15" r="3.2"/><circle cx="15" cy="15" r="3.2"/><path d="M12 12l5 8"/>'],
    rhythm: ['#FDBA74', '#C2410C', '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6 0-3.6 3-5.6 3.6-9.2 2.6 1.5 4.4 4 4.4 6.6 1-.8 1.5-2 1.6-3.1 1.8 1.6 3.4 3.7 3.4 5.7 0 3.4-2.6 6-6.5 6z"/><path d="M12 18a2.4 2.4 0 0 1-2.4-2.4c0-1.4 1.2-2.2 1.5-3.6 1.4.9 3.3 2 3.3 3.6A2.4 2.4 0 0 1 12 18z"/>'],
    questor: ['#5EEAD4', '#0F766E', '<rect x="4.5" y="4" width="15" height="16.5" rx="2.5"/><path d="M8 9l1.5 1.5L12 8M8 14.5l1.5 1.5L12 13.5M14 9.3h2.5M14 14.8h2.5"/>'],
    night: ['#818CF8', '#3730A3', '<path d="M5.5 4.5L8 7.2A6 6 0 0 1 16 7.2l2.5-2.7V14a6.5 6.5 0 0 1-13 0z"/><circle cx="9.4" cy="11.3" r="2"/><circle cx="14.6" cy="11.3" r="2"/><path d="M11.2 14.6l.8 1.4.8-1.4z"/>'],
    strict: ['#F87171', '#C81E1E', '<path d="M7 13.5V4.5H4.5v9z"/><path d="M7 13.5l3.6 6.5c1.4 0 2.3-1.1 2-2.4l-.7-3.6h5.3a2 2 0 0 0 2-2.4l-1.3-6A2 2 0 0 0 15.9 4.5H7"/>'],
    nope: ['#FCA5A5', '#B91C1C', '<circle cx="12" cy="12" r="8.2"/><path d="M6.2 6.2l11.6 11.6"/>'],
    comeback: ['#67E8F9', '#0E7490', '<path d="M9 7L4.5 11.5 9 16"/><path d="M4.5 11.5H14a5.5 5.5 0 0 1 0 11h-2"/>'],
    event: ['#F0ABFC', '#A21CAF', '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.5h16M8.5 3.5v3M15.5 3.5v3"/><path d="M12 12l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z"/>'],
    recap2026: ['#FDE68A', '#CA8A04', '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18v-3H3zM12 6v14M12 6c-1-2.5-4.5-2.5-4.5-.5S10 6 12 6zm0 0c1-2.5 4.5-2.5 4.5-.5S14 6 12 6z"/>'],
    unanimous: ['#FCA5A5', '#DC2626', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'],
    contrarian: ['#93C5FD', '#2563EB', '<path d="M6.5 12c3-4.5 9-4.5 12 0-3 4.5-9 4.5-12 0zM6.5 12 3 9v6z"/><path d="M15 11h.01"/>'],
    telepath: ['#C4B5FD', '#7C3AED', '<circle cx="12" cy="10" r="6.5"/><path d="M7 20h10M9 16.5 8 20M15 16.5l1 3.5"/>'],
    // Игры Казуала
    chronologist: ['#FDE68A', '#B45309', '<path d="M6 3.5h12M6 20.5h12M7.5 3.5c0 4 4.5 5.5 4.5 8.5s-4.5 4.5-4.5 8.5M16.5 3.5c0 4-4.5 5.5-4.5 8.5s4.5 4.5 4.5 8.5"/>'],
    pixeleye: ['#93C5FD', '#2563EB', '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><rect x="9.5" y="9.5" width="5" height="5"/>'],
    hunch: ['#86EFAC', '#DC2626', '<path d="M7 20V5M3.5 8.5 7 5l3.5 3.5M17 4v15M13.5 15.5 17 19l3.5-3.5"/>'],
    paws: ['#F9A8D4', '#DB2777', '<circle cx="6" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14" cy="6" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M12 11c3 0 5.5 3.5 5.5 6 0 1.8-1.6 2.5-3 2.5-1 0-1.7-.5-2.5-.5s-1.5.5-2.5.5c-1.4 0-3-.7-3-2.5 0-2.5 2.5-6 5.5-6z"/>'],
    gamer: ['#C4B5FD', '#6D28D9', '<path d="M7 7h10a4.5 4.5 0 0 1 4.4 5.4l-.9 4.4a2.6 2.6 0 0 1-4.6 1.1L14.4 16H9.6l-1.5 1.9a2.6 2.6 0 0 1-4.6-1.1l-.9-4.4A4.5 4.5 0 0 1 7 7z"/><path d="M8 10v4M6 12h4M15.5 11h.01M18 13h.01"/>'],
    gamesking: ['#FDE68A', '#CA8A04', '<path d="M3.5 8.5 8 13l4-7 4 7 4.5-4.5L19 19H5z"/><path d="M5 19h14"/>'],
    games_7: ['#FDBA74', '#EA580C', '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-4 1-8z"/><path d="M10 13h4l-2 5"/>'],
  };
  // пиксельная эмблема: клетка листа /art/v2/ach.webp (6×7) — порядок клеток свой, не порядок ACH_ART: новые достижения
  // дописываются в конец листа и сюда же (незнакомый код — как у «Критика»)
  const ACH_SHEET = ['founder', 'first_steps', 'critic', 'reviewer', 'omnivore', 'finisher', 'moved', 'tiermaker', 'masterpiece', 'soul', 'chatter', 'fan',
    'popular', 'recruiter', 'auctioneer', 'lucky', 'rhythm', 'questor', 'night', 'strict', 'nope', 'comeback', 'event', 'recap2026', 'riddler', 'mentor', 'invited',
    'unanimous', 'contrarian', 'telepath',
    'chronologist', 'pixeleye', 'hunch', 'paws', 'gamer', 'gamesking',
    'games_7']; // в 7-м ряду свободны ещё пять клеток
  function achPx(code) {
    if (code === 'first10') return '<i class="lv-px vasyan"></i>'; // эмблема — сам Васян
    if (code === 'fullalbum') return '<i class="lv-px disc"></i>'; // пластинка — отдельным файлом, на листе её нет
    const i = ACH_SHEET.indexOf(code), k = i < 0 ? ACH_SHEET.indexOf('critic') : i;
    return `<i class="lv-px" style="--ax:${k % 6};--ay:${Math.floor(k / 6)}"></i>`;
  }
  const TIER = ['', 'бронза', 'серебро', 'золото'];
  function achCard(a, pin, show) {
    const art = ACH_ART[a.code] || ACH_ART.critic;
    const sub = a.got ? (a.next ? `${a.desc} · дальше ${a.have || 0} из ${a.next}` : a.desc) : a.next ? `${a.desc} · ${a.have || 0} из ${a.next}` : a.desc;
    const p = a.next && a.have != null ? pct(a.have, a.next) : null;
    return `<div class="lv-bi ${a.got ? 'got' : 'off'}" style="--c1:${art[0]};--c2:${art[1]}" title="${esc(a.title)}: ${esc(a.desc)}">`
      + `<span class="ic${a.got || !a.hidden ? ' px' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${a.got || !a.hidden ? art[2] : '<path d="M9.2 9a2.9 2.9 0 1 1 4.1 2.6c-.8.4-1.3 1.1-1.3 2v.6M12 17.5h.01"/>'}</svg>${a.got || !a.hidden ? achPx(a.code) : ''}</span>`
      + `<span><b>${esc(a.title)}${a.got && a.tiers > 1 ? ' · ' + TIER[a.tier] : ''}</b><small>${esc(sub)} · есть у ${a.rarity}%</small>${a.xp && (!a.got || a.next) ? `<em class="axp" title="Опыт за ${a.got ? 'следующую ступень' : 'это достижение'}">+${a.xp} опыта</em>` : ''}${p != null && (!a.got || a.next) ? bar(p) : ''}`
      + `${pin && a.got ? `<button type="button" class="pin" data-pin="${esc(a.code)}" aria-pressed="${show.has(a.code)}">${show.has(a.code) ? 'В профиле ✓' : 'В профиль'}</button>` : ''}</span>`
      + `${a.got ? '<span class="ok" aria-label="Получено">✓</span>' : ''}</div>`;
  }
  // полученные сверху, из остальных выше те, до которых ближе; дальние — под «Ещё N»
  function achList(items, pin) {
    const show = new Set((ME && ME.prefs && ME.prefs.showcase) || []);
    const near = (a) => (a.next && a.have != null ? a.have / a.next : 0);
    const got = items.filter((a) => a.got), rest = items.filter((a) => !a.got).sort((x, y) => near(y) - near(x));
    const first = rest.slice(0, 6), more = rest.slice(6);
    return `<div class="lv-bdg">${got.concat(first).map((a) => achCard(a, pin, show)).join('')}</div>`
      + (more.length ? `<details class="lv-more"><summary>Ещё ${more.length}</summary><div class="lv-bdg">${more.map((a) => achCard(a, pin, show)).join('')}</div></details>` : '');
  }
  // таблица «За что сколько опыта»: подписи здесь, цифры и лимиты — из правил сервера (ME.xpRules), чтобы не разойтись
  const XP_TABLE = [
    ['Оценки', [['rate', 'Новая оценка с баллами'], ['review', 'Отзыв к оценке: плюсы, минусы и заметки вместе от 100 знаков'], ['rate_full', 'Оценка целиком: баллы по 2+ критериям и обложка'], ['plan_done', 'Оценил то, что было «В планах»'], ['album_track', 'Трек, оценённый в разборе альбома'], ['album_full', 'Разобрал альбом по трекам целиком'], ['import', 'Оценка из импорта Letterboxd']]],
    ['Друзья', [['friend', 'Новый друг'], ['react', 'Реакция на оценку или тир-лист друга'], ['comment', 'Комментарий или запись на стене'], ['got_react', 'Твою оценку отметили реакцией'], ['got_comment', 'Тебе написали комментарий']]],
    ['Тир-листы', [['tier', 'Новый тир-лист от 8 элементов'], ['tier_share', 'Поделился тир-листом'], ['tier_coop', '«Тир-лист вместе»: разложил хотя бы половину'], ['tier_coop_host', 'Провёл «Тир-лист вместе», где голосовали трое']]],
    ['Лоты и игры', [['lots_host', 'Провёл сбор лотов до победителя (от 3 участников)'], ['lot_add', 'Лот в чужой сбор'], ['lot_win', 'Твой лот победил в чужом сборе (от 3 участников)'], ['predict_win', 'Угадал победителя сбора'], ['bingo_win', 'Линия в бинго одним из первых трёх (от 3 зрителей)'], ['king_host', 'Довёл «Царя Горы» до конца (2 боя с голосами зрителей)'], ['king_vote', 'Голос в бою чужого турнира'], ['riddle', 'Отгадал загадку дня'], ['guess', 'Сыграл в «Угадай оценку друга»']]],
    ['Игры Казуала', [['catch_play', 'Сыграл в «Васянскую рыбалку»'], ['catch_record', 'Новый рекорд в «Васянской рыбалке»'], ['pixel', 'Угадал картинку дня в «Угадай по пикселям»'], ['pixel_fast', '«Угадай по пикселям» с 1-й или 2-й попытки'], ['chrono', 'Расставил «Хронологию» дня'], ['chrono_perfect', '«Хронология» без единой ошибки'], ['hilo', 'Верный ответ в «Выше или ниже»'], ['hilo_streak', 'Серия от 10 в «Выше или ниже»'], ['games_all', 'Сыграл за день во все Игры Казуала'], ['games_king', 'Первое место в «Неделе игр»'], ['duel_play', 'Доиграл партию в «Казуалстоуне»'], ['duel_win', 'Победа в «Казуалстоуне»'], ['arena_play', 'Прошёл волну в «Васян Арене»'], ['arena_win', 'Победил в «Васян Арене»'], ['tygydyk_play', 'Прыгнул выше 30 м в «Тыгыдыке»'], ['tygydyk_high', 'Прыгнул выше 500 м в «Тыгыдыке»'], ['logic_day', 'Решил задачу дня в «Логике Васяна»'], ['logic_level', 'Новый уровень «Логики Васяна»'], ['night_win', 'Пережил ночь в «Не-Васяне»'], ['cukes_play', 'Сыграл в «Огуречную оборону»'], ['cukes_long', 'Продержался три минуты в «Огуречной обороне»'], ['cellar_play', 'Спустился в «Затопленный подвал»'], ['snake_play', 'Сыграл в «Змейку с Васяном»'], ['mines_win', 'Расчистил поле в «Васян-сапёре»']]],
    ['Каждый день', [['visit', 'Зашёл на сайт'], ['quest', 'Задание дня', '3 в день'], ['quest_all', 'Все три задания дня', 'раз в день'], ['quest_week', 'Задание недели', 'раз в неделю'], ['@streak', 'Серия дней подряд: 7, 30, 100', 'за каждую отметку'], ['@first', 'Первые шаги', 'каждый один раз']]],
    ['Достижения', [['@achT', 'Ступень достижения: бронза, серебро, золото', 'один раз за каждую'], ['@achOne', 'Достижение с одной ступенью и особые', 'один раз']]],
    ['Приглашения', [['invite', 'Друг по твоей ссылке подтвердил почту и дошёл до 3-го уровня — вам обоим', 'за друга, пригласившему до 5 в неделю'], ['mentor', 'Друг по твоей ссылке дошёл до 10-го уровня', 'за каждого друга']]],
  ];
  function xpLim(r) {
    const out = [];
    if (r.day != null) out.push(r.day === 1 ? 'раз в день' : `${r.day} в день`);
    if (r.tail) out.push(`потом по +${r.tail.xp}, ещё ${r.tail.day}`);
    if (r.pair != null) out.push(`с одним человеком — ${r.pair}`);
    if (r.ever != null) out.push(`до ${r.ever} за всё время`);
    return out.length ? out.join(', ') : 'без лимита';
  }
  let xptOpen = false; // раскрыта ли таблица: перерисовка «Обзора» её не сворачивает
  function xpTable(m) {
    const R = m.xpRules || {};
    const rows = XP_TABLE.map(([g, list]) => {
      const tr = list.map(([k, what, lim]) => {
        let xp = '', l = lim;
        if (k === '@streak') xp = Object.values(m.streakBonus || {}).map((v) => '+' + v).join(' / ');
        else if (k === '@first') { const f = m.firstXp || []; xp = f.length ? `+${Math.min(...f)}…${Math.max(...f)}` : ''; }
        else if (k === '@achT') xp = ((m.achXp && m.achXp.tiers) || []).map((v) => '+' + v).join(' / ');
        else if (k === '@achOne') xp = m.achXp && m.achXp.one ? '+' + m.achXp.one : '';
        else if (R[k]) { xp = '+' + R[k].xp; if (!l) l = xpLim(R[k]); }
        return xp ? `<tr><td>${esc(what)}</td><td class="xp">${xp}</td><td class="lim">${esc(l || '')}</td></tr>` : '';
      }).join('');
      return tr ? `<tr class="g"><th colspan="3">${esc(g)}</th></tr>${tr}` : '';
    }).join('');
    if (!rows) return '<p class="lv-muted">Опыт дают оценки, отзывы, тир-листы, реакции и комментарии друзьям, лоты. У каждого действия дневной лимит; удалишь — опыт уйдёт.</p>';
    return `<details class="lv-box lv-xpt"${xptOpen ? ' open' : ''}><summary><h3>За что сколько опыта</h3><i aria-hidden="true">›</i></summary>
      <table><thead><tr><th>Действие</th><th>Опыт</th><th>Лимит</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="lv-muted">Сверх лимита действие засчитывается, но без опыта. Удалишь оценку, отзыв или комментарий — опыт за них уйдёт. День считается по твоему часовому поясу${m.event ? `; сейчас идёт «${esc(m.event.title)}» — ×${m.event.mult} за отмеченные действия` : ''}.</p></details>`;
  }
  // награды за друзей по ссылке: превью, подпись и сколько нужно друзей
  const FRIENDS = (n) => `${n} ${plural(n, 'друг', 'друга', 'друзей')}`;
  function invPreview(r, colors) {
    if (r.kind === 'color') return `<span class="dot" style="background:${(colors || {})[r.id] || '#3DD6A3'}"></span>`;
    if (r.kind === 'frame') return `<span class="fr lv-frame-${esc(r.id)}"></span>`;
    if (r.kind === 'fx') return `<span class="sw"><i class="lv-fx-${esc(r.id)}" aria-hidden="true"></i></span>`;
    if (r.kind === 'bg') return `<span class="sw lv-bg-${esc(r.id)}"></span>`;
    return '';
  }
  function invRewards(list, counted, colors) {
    const next = list.find((r) => counted < r.n);
    return `<div class="lv-ir">${list.map((r) => { const got = counted >= r.n; return `<div class="${got ? 'got' : r === next ? 'next' : ''}"><span class="pv" aria-hidden="true">${invPreview(r, colors)}</span><b>${esc(r.title)}</b><span class="n">${got ? 'Открыто ✓' : `${FRIENDS(r.n)} · ${Math.min(counted, r.n)} из ${r.n}`}</span></div>`; }).join('')}</div>`;
  }
  const medal = (a) => `<i class="lv-medal ${a.got ? 'lv-t' + (a.tiers > 1 ? a.tier : 0) : 'lv-tx'}">${a.got || !a.hidden ? esc(a.title.charAt(0)) : '?'}</i>`;
  const VIEWS = {
    async home() {
      await refreshMe();
      const m = ME, q = m.quests;
      // бесплатная замена: одна в день, у невыполненного задания
      const swapBtn = (x) => (q.swap && !x.done && !x.paid ? `<button type="button" class="lv-swap" data-swap="${esc(x.code)}" title="Заменить на другое задание — одна бесплатная замена в день">Заменить</button>` : '');
      // подсказка (где это делается и что засчитывается) — за значком «i» рядом с названием: видна при наведении
      // или по нажатию; где нужно больше одного раза — «1 из 3»
      let qn = 0;
      const qHint = (x) => (x.hint && !x.done ? `<button type="button" class="lv-qi" data-qi aria-expanded="false" aria-describedby="lvQh${++qn}" aria-label="Подробнее">i</button><span class="lv-qh" id="lvQh${qn}" role="tooltip">${esc(x.hint)}</span>` : '');
      const qOf = (x) => ` · ${x.progress} из ${x.goal}`; // «· 1 из 3» не разрывается на узком экране
      const daily = q.daily.map((x) => `<div class="lv-q${x.done ? ' done' : ''}"><span>${esc(x.title)}${x.goal > 1 ? qOf(x) : ''}${qHint(x)}${swapBtn(x)}</span><span class="xp">+${x.xp}</span>${bar(pct(x.progress, x.goal))}</div>`).join('');
      const w = q.weekly;
      const steps = m.steps ? `<div class="lv-box"><h3>Первые шаги</h3>${m.steps.map((s) => `<div class="lv-q${s.done ? ' done' : ''}"><span>${esc(s.title)}</span><span class="xp">+${s.xp}</span></div>`).join('')}</div>` : '';
      // шапка: значок звания сезона, уровень и опыт за всё время; нажатие открывает звания сезона и всю лестницу
      const hero = `<span class="n">${m.level}</span><span class="r"><b>${esc(m.rank)}</b><span>${nf(m.xp)} опыта всего · до ${m.level + 1}-го уровня ещё ${nf(m.need - m.into)}</span>${bar(pct(m.into, m.need))}</span>`;
      return `${m.season ? `<button type="button" class="lv-hero lv-hero-go" data-ranks aria-label="Звания сезона: ${esc(m.rank)}">${emblem(m.season.rank, 56)}${hero}<span class="lv-go"><span>Звания</span><i aria-hidden="true">›</i></span></button>` : `<div class="lv-hero">${hero}</div>`}
        ${m.event ? `<div class="lv-box"><h3>${esc(m.event.title)}</h3><p class="lv-muted">×${m.event.mult} опыта до ${new Date(m.event.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}.${m.event.free && m.event.free.length ? ` <span>Оценки в категориях: ${esc(m.event.free.join(', '))} — без дневного лимита.</span>` : ''}</p></div>` : ''}
        <div class="lv-box"><div class="lv-streak"><span class="big">🔥 ${m.streak.days}</span><div><b>${m.streak.days ? `${plural(m.streak.days, 'день', 'дня', 'дней')} подряд` : 'Серии пока нет'}</b><p class="lv-muted">${m.streak.today ? 'Сегодня уже засчитан.' : 'Оцени что-нибудь или отреагируй другу, чтобы засчитать сегодня.'} Лучшая серия: ${m.streak.best}. «Заморозок»: ${m.streak.freezes} — спасают серию, если пропустишь день.</p></div></div></div>
        <div class="lv-box"><h3>Задания дня</h3>${daily || '<p class="lv-muted">Заданий пока нет.</p>'}<p class="lv-muted">За все три — ещё +${q.allXp}${q.allPaid ? ' (получено)' : ''}. Новые задания через <b class="lv-reset" data-lv-reset>${hms(untilMidnight())}</b>.</p><p class="lv-muted lv-swap-note">${q.swap ? 'Не нравится задание — одно в день можно заменить бесплатно.' : 'Замена задания на сегодня потрачена — завтра будет новая.'}</p><p class="lv-err" id="lvSwapMsg" role="status"></p></div>
        ${w ? `<div class="lv-box"><h3>Задание недели</h3><div class="lv-q${w.done ? ' done' : ''}"><span>${esc(w.title)}${qOf(w)}${qHint(w)}</span><span class="xp">+${w.xp}</span>${bar(pct(w.progress, w.goal))}</div><p class="lv-muted">Новое задание через <b class="lv-reset" data-lv-reset="week">${dhms(untilMonday())}</b>.</p></div>` : ''}
        ${steps}
        ${xpTable(m)}`;
    },
    // звания сезона: моё крупно со звёздами до следующего, лестница от «Величайшего» вниз, уровень и прошлые сезоны
    async ranks() {
      const m = ME, s = m && m.season;
      if (!s || !(s.ranks || []).length) return '<button type="button" class="lv-back" data-home>‹ Обзор</button><p class="lv-muted">Звания сезона пока не включены.</p>';
      const rs = s.ranks, i = Math.max(0, rs.findIndex((r) => r.id === s.rank)), cur = rs[i], next = rs[i + 1];
      const days = s.end ? Math.max(0, Math.ceil((s.end - Date.now()) / 864e5)) : null;
      // сброс назначают по Киеву (админка, объявление): дата и время — тоже по Киеву, иначе у кого-то вышло бы «30 ноября»
      // на английском строка собирается здесь же: месяц и «дней» внутри одной строки словарь lang-en не переведёт
      const lg = (window.CasualLang && window.CasualLang.lang) || 'ru', en = lg === 'en', uk = lg === 'uk', loc = en ? 'en-GB' : uk ? 'uk-UA' : 'ru-RU';
      const T = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t);
      const kyiv = { timeZone: 'Europe/Kiev' };
      const when = s.end ? `${new Date(s.end).toLocaleDateString(loc, { ...kyiv, day: 'numeric', month: 'long' })}, ${new Date(s.end).toLocaleTimeString(loc, { ...kyiv, hour: '2-digit', minute: '2-digit' })} ${en ? 'Kyiv time' : uk ? 'за Києвом' : 'по Киеву'}` : '';
      const reset = days == null ? '' : en ? ` · resets in ${days} ${days === 1 ? 'day' : 'days'}, ${when}`
        : uk ? ` · до скидання ${days} ${plural(days, 'день', 'дні', 'днів')}, ${when}` : ` · до сброса ${days} ${plural(days, 'день', 'дня', 'дней')}, ${when}`;
      const part = next ? Math.max(0, Math.min(1, (s.xp - cur.xp) / Math.max(1, next.xp - cur.xp))) : 1;
      const lit = Math.min(5, Math.floor(part * 5));
      const stars = Array.from({ length: 5 }, (_, k) => `<i class="${k < lit ? 'on' : ''}"></i>`).join('');
      const list = rs.map((r, k) => {
        const st = k < i ? 'done' : k === i ? 'now' : 'next';
        const right = st === 'done' ? '<span class="ok" aria-label="Пройдено">✓</span>' : st === 'now' ? '<span class="here">Ты здесь</span>' : `<span class="left">ещё ${nf(r.xp - s.xp)}</span>`;
        return `<li class="lv-rk-i ${st}">${emblem(r.id, 48)}<span><b>${esc(r.title)}</b><small>${r.xp ? `от ${nf(r.xp)} опыта за сезон` : 'с начала сезона'}</small></span>${right}</li>`;
      }).reverse().join('');
      const hist = (s.history || []).map((h) => `<li>${emblem(h.rank, 32)}<span><b>${esc(h.title)}</b><small>${esc(rankTitle(h.rank))} · ${nf(h.xp)} опыта${h.place ? ` · ${h.place}-е место` : ''}</small></span></li>`).join('');
      return `<button type="button" class="lv-back" data-home>‹ Обзор</button>
        <div class="lv-box"><div class="lv-rk-head">${emblem(cur.id, 96)}<div><small>${esc(en ? T(s.title) : s.title)}${reset}</small><b>${esc(cur.title)}</b><span class="lv-rk-stars" role="img" aria-label="${lit} из 5 звёзд до следующего звания">${stars}</span><span>${nf(s.xp)} опыта за сезон</span></div></div>
          ${next ? `${bar(Math.round(part * 100))}<p class="lv-muted">До звания «${esc(next.title)}» ещё ${nf(next.xp - s.xp)} опыта.</p>` : '<p class="lv-muted">Это самое высокое звание сезона.</p>'}</div>
        <div class="lv-box"><h3>Звания сезона</h3><ol class="lv-rk">${list}</ol>
          <p class="lv-muted">Звание считается по опыту, набранному за сезон. Сезон длится три месяца: в конце звания у всех сбрасываются, а итог остаётся в истории.</p></div>
        <div class="lv-box"><h3>Уровень ${m.level}</h3><p class="lv-muted">${nf(m.xp)} опыта за всё время. Уровень не сбрасывается и открывает награды: оформление профиля и еду для Васяна.</p>${levelGifts(m)}</div>
        ${hist ? `<div class="lv-box"><h3>Прошлые сезоны</h3><ul class="lv-rk-hist">${hist}</ul></div>` : ''}`;
    },
    async mail() {
      const d = await api('/levels/mail');
      VIEWS.mailIds = d.items.filter((g) => !g.read).map((g) => g.id);
      const when = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
      // письмо с ёлки (tree.js): текст — пожелание друга, его не переводим
      const rows = d.items.map((g) => `<div class="lv-letter${!g.read || ((g.xp || g.kind === 'vasyan') && !g.claimed) ? ' new' : ''}"><div class="top"><b>${esc(g.title)}</b><small>${when(g.at)}</small></div>
        ${g.body ? `<p${g.kind === 'tree' ? ' translate="no"' : ''}>${esc(g.body)}</p>` : ''}
        ${g.kind === 'vasyan' ? `<div class="act"><span class="lv-vy" aria-hidden="true"></span>${g.claimed ? '<span class="lv-muted">Васян уже у тебя — гуляет внизу экрана</span>' : `<button type="button" class="lv-btn" data-claim="${esc(g.id)}">Забрать котика</button>`}</div>` : ''}
        ${g.xp ? `<div class="act"><span class="gift">+${g.xp} ${g.kind === 'roflans' || g.kind === 'tree' ? plural(g.xp, 'рофлан', 'рофлана', 'рофланов') : 'опыта'}</span>${g.claimed ? '<span class="lv-muted">Забрано</span>' : `<button type="button" class="lv-btn" data-claim="${esc(g.id)}">Забрать</button>`}${g.until && !g.claimed ? `<span class="lv-muted">до ${when(g.until)}</span>` : ''}</div>` : ''}</div>`).join('');
      return `${weeklyBox(d.weekly)}${d.advent ? adventBox(d.advent) : ''}<p class="lv-muted">Сюда приходят подарки от администрации и письма о новых уровнях.</p><div class="lv-mail">${rows || '<p class="lv-muted">Писем пока нет.</p>'}</div><p class="lv-err" id="lvMailMsg" role="status"></p>`;
    },
    async ach() {
      const d = await api('/levels/achievements');
      const got = d.items.filter((a) => a.got).length;
      const show = new Set(ME.prefs.showcase || []);
      return `<p class="lv-muted">${got ? `Получено ${got} из ${d.items.length}. Три любимых можно показать в профиле.` : `Пока ни одного из ${d.items.length} — первое уже близко: ниже видно, сколько осталось.`}</p>${achList(d.items, true)}`;
    },
    async board() {
      const scope = VIEWS.scope || 'friends', period = VIEWS.period || 'week';
      const d = await api('/levels/board?scope=' + scope + (period === 'all' ? '&period=all' : ''));
      // два переключателя: чей рейтинг и за какое время
      const segs = `<div class="lv-segs"><div class="lv-seg" role="group" aria-label="Чей рейтинг"><button type="button" data-scope="friends" aria-pressed="${scope === 'friends'}">Друзья</button><button type="button" data-scope="all" aria-pressed="${scope === 'all'}">Весь сайт</button></div>
        <div class="lv-seg" role="group" aria-label="За какое время"><button type="button" data-period="week" aria-pressed="${period === 'week'}">За неделю</button><button type="button" data-period="all" aria-pressed="${period === 'all'}">За всё время</button></div></div>`;
      if (scope === 'friends' && d.top.filter((x) => !x.me).length === 0) {
        return `${segs}
          <div class="lv-box"><h3>Пока соревноваться не с кем</h3><p class="lv-muted">Добавь друзей через кнопку «Друзья» в шапке — тут появится, кто из вас набрал больше опыта. А пока загляни во «Весь сайт».</p></div>`;
      }
      const prize = (x) => (x.prize ? ` <i class="lv-prize" title="Столько рофланов придёт, если неделя закончится сейчас: ${x.sitePlace}-е место на сайте" aria-label="+${x.prize} рофланов">+${x.prize}<img src="/art/v2/shop/roflan-coin.svg" width="12" height="12" alt="" decoding="async"></i>` : '');
      const row = (x, val, p) => `<div class="${x.me ? 'me' : ''}"><em>${x.place}</em><span>${emblem(x.rankId, 18, 'sm')}<span class="lv-bn" data-uid="${esc(x.id)}">${esc(x.username)}</span>${x.level ? ` · <span class="lv-nw">ур. ${x.level}</span>` : ''}${p ? prize(x) : ''}</span><b>${nf(val)}</b></div>`;
      if (period === 'all') {
        const rows = d.top.map((x) => row(x, x.xp)).join('');
        return `${segs}
        <div class="lv-box"><h3>Опыт за всё время</h3><div class="lv-board">${rows || '<p class="lv-muted">Пока никто не набрал опыта.</p>'}${d.mine ? `<p class="lv-gap" aria-hidden="true">…</p>${row(d.mine, d.mine.xp)}` : ''}</div>
        <p class="lv-muted">Весь опыт с первого дня — он не сбрасывается. Звания считаются отдельно, по сезону.</p></div>`;
      }
      const rows = d.top.map((x) => row(x, x.week, true)).join('');
      const pz = d.prize;
      return `${segs}
        <div class="lv-box"><h3>Опыт за неделю</h3><div class="lv-board">${rows || '<p class="lv-muted">На этой неделе пока никто не набрал опыта.</p>'}</div>
        ${d.best ? `<p class="lv-muted">Лучший прогресс: ${esc(d.best.username)}${d.best.growth != null ? ` — +${d.best.growth}% к прошлой неделе` : ' — новичок недели'}.</p>` : ''}
        ${pz ? `<div class="lv-top-prize"><b>Награда топ-5 сайта</b><p>${pz.base.map((v, i) => `<span class="lv-nw">${i + 1}-е — ${v}</span>`).join(' · ')} <span>рофланов за место и +1 за каждые ${pz.per} опыта недели (до +${pz.max}). Нужно от ${pz.min} опыта за неделю.</span></p>
          <p>Награды придут в «Почту», а рейтинг обнулится через <b class="lv-reset" data-lv-reset="week">${dhms(untilMonday())}</b>.</p></div>` : '<p class="lv-muted">Рейтинг обнуляется в понедельник.</p>'}</div>`;
    },
    async look() {
      await refreshMe();
      const m = ME, u = m.unlocked, p = m.prefs;
      // уровень, на котором открывается награда (для подписи на закрытой кнопке)
      const at = (id) => (m.rewards.find((r) => r.id === id) || {}).level || '';
      // награды за друзей по ссылке открываются не уровнем: на замке — сколько друзей нужно
      const byInv = (id) => (m.invRewards || []).find((r) => r.id === id);
      // награды за ивенты (новогодний календарь) — тоже не уровнем
      const byEv = (id) => (m.evRewards || []).find((r) => r.id === id);
      const lock = (id) => `<small class="lv-lock">${byEv(id) ? (byEv(id).ach ? 'серия игр' : 'календарь') : byInv(id) ? FRIENDS(byInv(id).n) : at(id) + ' ур.'}</small>`;
      const why = (id) => (byEv(id) && byEv(id).ach ? 'Откроется за все Игры Казуала 7 дней подряд' : byEv(id) ? `Откроется за ${(m.advent && m.advent.frameAt) || 20} дней новогоднего календаря — он в «Почте»` : byInv(id) ? `Откроется, когда ${FRIENDS(byInv(id).n)} по твоей ссылке дойдут до 3-го уровня` : `Откроется на ${at(id)}-м уровне`);
      const opt = (attr, val, cur, open, need, inner) => `<button type="button" data-${attr}="${val}" aria-pressed="${cur === val}"${val && !open ? ` disabled title="${why(need)}"` : ''}>${inner}${val && !open ? lock(need) : ''}</button>`;
      // «Новый год» видна, пока идёт календарь, и у тех, кто её уже получил
      const FR = { '': 'Без рамки', frame1: 'Казуал', frame5: 'Пиксель', frame2: 'Неон', frame3: 'Переливы', frame4: 'Мастер', frame6: 'Легенда', frame7: 'Компания', ...(m.advent || u.frames.includes('frame8') ? { frame8: 'Новый год' } : {}), frame9: 'Марафон' };
      const BG = { '': 'Без фона', dawn: 'Закат', night: 'Ночь', city: 'Город', forest: 'Лес', ember: 'Уют', legend: 'Легенда', horizon: 'Горизонт' };
      const NK = { '': 'Обычный', outline: 'Контур', shadow: 'С тенью', arcade: 'Аркада', rainbow: 'Радужный' };
      const nmOf = () => { const a = read('ocenshik.user.v1') || {}; return a.username || a.name || 'Ты'; };
      const FX = { '': 'Без эффекта', snow: 'Снег', stars: 'Звездопад', embers: 'Искры', confetti: 'Конфетти', hearts: 'Сердечки' };
      const frames = Object.keys(FR).map((f) => opt('frame', f, p.frame, u.frames.includes(f), f, `${f ? `<span class="fr fr-ava lv-frame-${f}"></span>` : ''}${FR[f]}`)).join('');
      const colors = ['', ...Object.keys(m.colors)].map((c) => opt('color', c, p.color, u.colors.includes(c), c === 'gold' || byInv(c) ? c : 'colors', c ? `<span class="dot" style="background:${m.colors[c]}" aria-label="${c}"></span>` : 'Обычный')).join('');
      const nicks = Object.keys(NK).map((n) => opt('nick', n, p.nick, u.nicks.includes(n), n, n ? `<span class="lv-nick-${n}">${NK[n]}</span>` : NK[n])).join('');
      // шрифты: твой ник каждым шрифтом (закрытые тоже видно — чтобы было, ради чего расти)
      const fontIds = Object.keys(FONTS);
      const fonts = opt('font', '', p.font, true, '', '<span class="fnt">' + esc(nmOf()) + '</span><small class="fnt-n">Обычный</small>')
        + fontIds.map((f) => opt('font', f, p.font, (u.fonts || []).includes(f), 'font:' + f, `<span class="fnt lv-font-${f}">${esc(nmOf())}</span><small class="fnt-n">${esc(FONTS[f][0])}</small>`)).join('');
      needFonts(fontIds, nmOf());
      const bgs = ['', ...m.bgs].map((g) => opt('bg', g, p.bg, u.bgs.includes(g), g === 'legend' ? 'frame6' : byInv(g) ? g : 'bgs', `${g ? `<span class="sw lv-bg-${g}"></span>` : ''}${BG[g]}`)).join('');
      const fxs = Object.keys(FX).map((f) => opt('fx', f, p.fx, u.fx.includes(f), f, FX[f])).join('');
      const pet = [['', 'Не показывать'], ['1', 'Показывать']].map(([v, t]) => opt('pet', v, p.pet ? '1' : '', u.pet, 'pet', t)).join('');
      const rw = m.rewards.map((r) => { const got = m.level >= r.level; return `<div class="${got ? 'got' : ''}"><span class="l">${r.level}</span><span class="${got ? '' : 'no'}">${esc(r.title)}</span>${got ? '<span class="ok" aria-label="Открыто">✓</span>' : ''}</div>`; }).join('');
      const tg = (k, label, on) => `<label class="lv-tg"><span>${label}</span><input type="checkbox" data-tg="${k}"${on ? ' checked' : ''}></label>`;
      // предпросмотр: так профиль увидят другие
      const acc = read('ocenshik.user.v1') || {};
      const nm = acc.username || acc.name || 'Ты';
      const crown = p.frame === 'frame4' || p.frame === 'frame6' ? '<img class="lv-crown" src="/art/v2/crown.svg" width="44" height="30" alt="">' : '';
      const prev = `<div class="lv-lk" aria-label="Так твой профиль увидят другие">
          <div class="lv-lk-ban${p.bg ? ' lv-bg-' + p.bg : ''}">${FX_LAYER.includes(p.fx) ? `<i class="lv-fx-${p.fx}" aria-hidden="true"></i>` : ''}</div>
          <div class="lv-lk-row">
            <span class="lv-lk-ava${p.frame ? ' lv-frame-' + p.frame : ''}">${esc(nm.charAt(0).toUpperCase())}${crown}${p.pet ? '<i class="lv-pet" aria-hidden="true"></i>' : ''}</span>
            <div class="lv-lk-who"><b class="lv-lk-name${p.nick ? ' lv-nick-' + p.nick : ''}${p.font ? ' lv-font-' + p.font : ''}"${p.color && m.colors[p.color] ? ` style="color:${m.colors[p.color]}"` : ''}>${esc(nm)}</b>${m.rank ? `<span class="lv-chip">${emblem(m.rankId, 16, 'sm')}${esc(m.rank)}</span>` : ''}${p.fx === 'confetti' ? '<span class="lv-muted">+ конфетти при открытии профиля</span>' : ''}</div>
          </div>
        </div>`;
      return `
        <div class="lv-box">${prev}</div>
        <div class="lv-box"><h3>Рамка аватара</h3><div class="lv-pick">${frames}</div></div>
        <div class="lv-box"><h3>Ник в профиле</h3><div class="lv-pick">${colors}</div><div class="lv-pick" style="margin-top:8px">${nicks}</div></div>
        <div class="lv-box"><h3>Шрифт ника</h3><div class="lv-pick">${fonts}</div></div>
        <div class="lv-box"><h3>Фон профиля</h3><div class="lv-pick">${bgs}</div></div>
        <div class="lv-box"><h3>Эффект и котик</h3><div class="lv-pick">${fxs}</div><p class="lv-muted" style="margin:10px 0 6px">Котик Васян рядом с аватаром</p><div class="lv-pick">${pet}</div></div>
        <div class="lv-box"><h3>Награды за уровни</h3><div class="lv-rw">${rw}</div></div>
        ${(m.invRewards || []).length ? `<div class="lv-box"><h3>Награды за друзей</h3><p class="lv-muted">Их не открыть уровнем: только когда друзья по твоей ссылке дойдут до 3-го уровня.</p>${invRewards(m.invRewards, +m.invites || 0, m.colors)}<button type="button" class="lv-btn ghost" data-go-invite style="justify-self:start">Пригласить друга</button></div>` : ''}
        <div class="lv-box"><h3>Видимость и уведомления</h3>${tg('hideLevel', 'Скрыть мой уровень от других', p.hideLevel)}${tg('hideBoard', 'Не показывать меня в рейтинге недели', p.hideBoard)}${tg('notify', 'Плашки о наградах', p.notify)}</div>
        <p class="lv-err" id="lvLookMsg" role="status"></p>`;
    },
    async hist() {
      const d = await api('/levels/history');
      const rows = d.items.map((x) => `<div class="${x.gone ? 'gone' : ''}"><span>${esc(x.what)}${x.name ? ` «${esc(x.name)}»` : ''}</span><span class="xp">${x.xp > 0 ? '+' : ''}${x.xp}</span><small>${new Date(x.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${x.gone ? ' · удалено, опыт списан' : ''}</small></div>`).join('');
      return `<div class="lv-box"><h3>Последние начисления</h3><div class="lv-hist">${rows || '<p class="lv-muted">Пока пусто.</p>'}</div></div>`;
    },
    async invite() {
      const [d, ach] = await Promise.all([api('/levels/invite'), api('/levels/achievements').catch(() => null)]);
      VIEWS.invData = d;
      const art = window.CasualUtil && window.CasualUtil.emptyArt ? window.CasualUtil.emptyArt('friends').replace(' loading="lazy"', '') : '';
      const share = navigator.share ? '<button type="button" class="lv-btn ghost" id="lvShare">Поделиться</button>' : '';
      const hero = `<div class="lv-box lv-inv-hero">${art}<h3>Зови друзей — вместе веселее</h3><p class="lv-muted">Оценивайте игры и кино, собирайте тир-листы и крутите колесо компанией. За друзей, которые прижились на сайте, — опыт и оформление, которого нет за уровни.</p>
        <div class="lv-link"><input id="lvInv" readonly value="${esc(d.url)}" aria-label="Ссылка-приглашение"><button type="button" class="lv-btn" id="lvCopy">Скопировать</button>${share}</div>
        <p class="lv-muted" id="lvCopyMsg" role="status"></p></div>`;
      const how = `<div class="lv-box"><h3>Как это работает</h3><ol class="lv-steps">
        <li><span class="n">1</span><b>Отправь ссылку</b><small>в чат, в личку — куда удобно</small></li>
        <li><span class="n">2</span><b>Друг регистрируется</b><small>и сразу присылает тебе заявку в друзья</small></li>
        <li><span class="n">3</span><b>3-й уровень: +${d.xp} обоим</b><small>и шаг к наградам за друзей</small></li>
        <li><span class="n">4</span><b>10-й уровень: тебе +${d.mentorXp}</b><small>и достижение «Наставник»</small></li></ol></div>`;
      const next = d.rewards.find((r) => !r.got);
      const rw = `<div class="lv-box"><h3>Награды за друзей</h3><p class="lv-muted">${next ? `Засчитано друзей: ${d.counted}. До награды «${esc(next.title)}» — ещё ${FRIENDS(next.n - d.counted)}.` : 'Все награды за друзей открыты — спасибо, что зовёшь людей!'}</p>${invRewards(d.rewards, d.counted, ME && ME.colors)}${d.counted ? '<button type="button" class="lv-btn ghost" data-go-look style="justify-self:start">Надеть в «Оформлении»</button>' : ''}</div>`;
      const row = (p) => {
        const href = /^[a-z0-9_][a-z0-9_.]{1,18}[a-z0-9_]$/.test(p.handle || '') ? '/profile/' + p.handle : '/profile/?id=' + encodeURIComponent(p.id);
        let st, prog = '';
        if (p.stage >= 2) st = `Наставник · <b>+${d.xp + d.mentorXp}</b>`;
        else if (p.stage === 1) { st = `Засчитано · <b>+${d.xp}</b> · до 10-го уровня: ${p.level} из 10`; prog = bar(pct(p.level, 10)); }
        else { st = `Уровень ${p.level} из 3 — засчитается на 3-м`; prog = bar(pct(p.level - 1, 2)); }
        const act = p.rel === 'incoming' ? `<button type="button" class="lv-btn" data-accept="${esc(p.id)}">Принять в друзья</button>` : p.rel === 'friend' ? '<span class="tag">В друзьях</span>' : '';
        return `<div><span class="av" aria-hidden="true">${esc((p.username || '?').charAt(0).toUpperCase())}</span><span><a href="${esc(href)}">${esc(p.username)}</a><span class="st">${st}</span></span>${act}${prog}</div>`;
      };
      const ppl = `<div class="lv-box"><h3>Пришли по твоей ссылке${d.people.length ? ` · ${d.people.length}` : ''}</h3>${d.people.length ? `<div class="lv-ppl">${d.people.map(row).join('')}</div>` : '<p class="lv-muted">Пока никого. Первый друг, дошедший до 3-го уровня, откроет мятный цвет ника.</p>'}</div>`;
      const by = d.by ? `<div class="lv-box"><h3>Тебя позвал ${esc(d.by.username)}</h3><p class="lv-muted">${d.by.stage ? `Засчитано: вы оба получили +${d.xp} опыта.` : `Дойди до 3-го уровня — и вы оба получите +${d.xp} опыта. Сейчас у тебя ${ME ? ME.level : 1}-й.`}</p></div>` : '';
      const codes = d.by ? ['recruiter', 'mentor', 'invited'] : ['recruiter', 'mentor'];
      const items = ach && ach.items ? codes.map((c) => ach.items.find((a) => a.code === c)).filter(Boolean) : [];
      const show = new Set((ME && ME.prefs && ME.prefs.showcase) || []);
      const achBox = items.length ? `<div class="lv-box"><h3>Достижения</h3><div class="lv-bdg">${items.map((a) => achCard(a, false, show)).join('')}</div></div>` : '';
      return `${hero}${by}${how}${rw}${ppl}${achBox}<p class="lv-muted">Засчитывается, только когда друг подтвердит почту и сам дойдёт до 3-го уровня. Опыт за друзей — не больше 5 в неделю. Награды за друзей — только оформление профиля.</p>`;
    },
    // итоги года — экранами по одному (как истории): год в оценках, самые-самые, музыка, друзья, режимы, прогресс, картинка.
    // Экран без данных не показывается; листают кнопки, стрелки и свайп (BIND.recap)
    async recap() {
      const d = await api('/levels/recap');
      VIEWS.recapData = d;
      const c = (big, small, wide) => `<div${wide ? ' class="wide"' : ''}><b>${big}</b><span>${small}</span></div>`;
      const cells = (list) => `<div class="lv-recap">${list.filter(Boolean).join('')}</div>`;
      const mu = d.music || {}, m = d.modes || {};
      const slides = [];
      const add = (title, body) => slides.push(`<h3>${title}</h3>${body}`);
      add('Твой 2026 на Казуал Хабе', cells([
        c(d.ratings, plural(d.ratings, 'оценка', 'оценки', 'оценок') + ' за год'),
        d.avg != null && c(d.avg, 'средний балл'),
        c(d.cats, plural(d.cats, 'категория', 'категории', 'категорий')),
        d.favs > 0 && c(d.favs, 'в избранном'),
        d.plans > 0 && c(d.plans, 'добавлено в «В планах»'),
        d.topCat && c(esc(d.topCat.name), `любимая категория · ${d.topCat.n} ${plural(d.topCat.n, 'оценка', 'оценки', 'оценок')}`, true),
      ]));
      if (d.best || d.worst || d.hot || d.longest) add('Самые-самые', cells([
        d.best && c(`${esc(d.best.name)} · ${d.best.total}`, 'лучшая оценка года', true),
        d.worst && c(`${esc(d.worst.name)} · ${d.worst.total}`, 'самая строгая оценка', true),
        d.hot && c(`${esc(d.hot.name)} · ${d.hot.mine}`, `самая спорная оценка · у друзей в среднем ${d.hot.theirs}`, true),
        d.longest && c(esc(d.longest.name), `самый длинный отзыв · ${d.longest.chars} ${plural(d.longest.chars, 'символ', 'символа', 'символов')}`, true),
      ]));
      if (mu.albums) add('Музыка', cells([
        c(mu.albums, plural(mu.albums, 'альбом разобран по трекам', 'альбома разобрано по трекам', 'альбомов разобрано по трекам')),
        c(mu.tracks, plural(mu.tracks, 'трек', 'трека', 'треков')),
        mu.top && c(`${esc(mu.top.name)} · ${mu.top.total}`, 'альбом года', true),
        mu.track && c(`${esc(mu.track.name)} · ${mu.track.v}`, `трек года · ${esc(mu.track.album)}`, true),
      ]));
      const given = d.reactsGiven + d.commentsGiven, got = d.reactsGot + d.commentsGot;
      if (given || got || d.friend) add('Друзья', cells([
        c(given, 'реакций и комментариев друзьям'),
        c(got, 'получил от друзей'),
        d.friend && c(esc(d.friend.username), `друг года · ${d.friend.together} реакций и комментариев друг другу`, true),
      ]));
      const P = (n, a, b, c) => [n, plural(+n || 0, a, b, c)];
      const modes = [
        P(d.tierlists, 'тир-лист', 'тир-листа', 'тир-листов'), P(m.tierCoop, 'тир-лист вместе', 'тир-листа вместе', 'тир-листов вместе'),
        P(d.lotRooms, 'сбор лотов', 'сбора лотов', 'сборов лотов'), P(m.lotsWon, 'победа твоего лота', 'победы твоих лотов', 'побед твоих лотов'),
        P(m.kingHosted, 'турнир «Царя Горы»', 'турнира «Царя Горы»', 'турниров «Царя Горы»'), P(m.kingVotes, 'голос в «Царе Горы»', 'голоса в «Царе Горы»', 'голосов в «Царе Горы»'),
        P(m.riddles, 'загадка отгадана', 'загадки отгаданы', 'загадок отгадано'), P(m.predictWins, 'прогноз сбылся', 'прогноза сбылись', 'прогнозов сбылось'),
        P(m.bingoWins, 'победа в бинго', 'победы в бинго', 'побед в бинго'), P(m.guesses, 'день в «Угадай оценку друга»', 'дня в «Угадай оценку друга»', 'дней в «Угадай оценку друга»'),
        P(m.quests, 'задание выполнено', 'задания выполнены', 'заданий выполнено'),
      ].filter(([n]) => +n > 0);
      if (modes.length) add('Режимы и задания', cells(modes.map(([n, t]) => c(n, t))));
      add('Прогресс', cells([
        c(d.level, 'уровень · ' + esc(d.rank)),
        c(d.achievements, plural(d.achievements, 'достижение', 'достижения', 'достижений')),
        d.bestStreak > 0 && c(d.bestStreak, plural(d.bestStreak, 'день подряд — рекорд', 'дня подряд — рекорд', 'дней подряд — рекорд')),
        d.roflans > 0 && c(d.roflans, plural(d.roflans, 'рофлан', 'рофлана', 'рофланов') + ' за год'),
      ]));
      slides.push(`<h3>Твой 2026 одной картинкой</h3><img class="lv-st-img" alt="Итоги 2026 картинкой" data-recap-img>
        <div class="lv-link"><button type="button" class="lv-btn" id="lvRecapImg">Сохранить картинкой</button><span class="lv-muted" id="lvRecapMsg" role="status"></span></div>`);
      const n = slides.length;
      return `<div class="lv-box lv-story" data-story>
        <div class="lv-st-bar" aria-hidden="true">${slides.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>
        <div class="lv-st-nav"><button type="button" class="lv-btn ghost" data-st="-1" disabled>Назад</button><span class="lv-muted" data-st-n aria-live="polite">1 из ${n}</span><button type="button" class="lv-btn" data-st="1">Дальше</button></div>
        <div class="lv-st-all">${slides.map((s, i) => `<section class="lv-st${i === n - 1 ? ' lv-st-end' : ''}${i ? ' off' : ''}"${i ? ' aria-hidden="true" inert' : ''}>${s}</section>`).join('')}</div>
      </div>`;
    },
  };
  const BIND = {
    // шапка «Обзора» → звания сезона и обратно (вкладка «Обзор» остаётся выбранной)
    home(b) {
      tickReset();
      const go = b.querySelector('[data-ranks]'); if (go) go.addEventListener('click', () => { tab = 'ranks'; renderTabs(); render(); });
      // «За что сколько опыта»: открываем и закрываем сами (по тексту, значку и с клавиатуры), а не полагаемся на details:
      // перерисовка «Обзора» сразу после нажатия иначе возвращала таблицу свёрнутой
      const xt = b.querySelector('.lv-xpt');
      if (xt) {
        const sum = xt.querySelector('summary');
        sum.setAttribute('aria-expanded', String(xt.open));
        sum.addEventListener('click', (e) => { e.preventDefault(); xptOpen = !xt.open; xt.open = xptOpen; sum.setAttribute('aria-expanded', String(xptOpen)); });
      }
      // «i» у задания: нажатие открывает и закрывает подсказку (на телефоне наведения нет), открыта одна
      b.querySelectorAll('[data-qi]').forEach((btn) => btn.addEventListener('click', () => {
        const on = btn.getAttribute('aria-expanded') !== 'true';
        b.querySelectorAll('[data-qi][aria-expanded="true"]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
        btn.setAttribute('aria-expanded', String(on));
      }));
      if (!b.lvQiOut) { b.lvQiOut = true; b.addEventListener('click', (e) => { if (!e.target.closest('[data-qi]')) b.querySelectorAll('[data-qi][aria-expanded="true"]').forEach((x) => x.setAttribute('aria-expanded', 'false')); }); }
      b.querySelectorAll('[data-swap]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        const msg = b.querySelector('#lvSwapMsg');
        try { await api('/levels/quest/swap', 'POST', { code: btn.dataset.swap }); await render(); }
        catch (e) { btn.disabled = false; if (msg) msg.textContent = e.message || 'Не получилось заменить задание'; }
      }));
    },
    ranks(b) { const back = b.querySelector('[data-home]'); if (back) { back.addEventListener('click', () => { tab = 'home'; renderTabs(); render(); }); back.focus({ preventScroll: true }); } },
    mail(b) {
      // открыл почту — всё прочитано
      if ((VIEWS.mailIds || []).length) api('/levels/mail/read', 'POST', {}).then((r) => { ME.mail = r.unread; paintMenu(); renderTabs(); }).catch(() => {});
      const msg = b.querySelector('#lvMailMsg');
      // новогодний календарь: подарок дня (рофланы; на 20-м дне — ещё и рамка «Новый год»)
      const adv = b.querySelector('[data-advent]');
      if (adv) adv.addEventListener('click', async () => {
        adv.disabled = true;
        try {
          const r = await api('/levels/advent', 'POST', {});
          ME.mail = r.unread;
          paintMenu();
          await refreshMe();
          renderTabs();
          await render();
          const m2 = document.getElementById('lvAdvMsg');
          if (m2) m2.textContent = `+${r.roflans} ${plural(r.roflans, 'рофлан', 'рофлана', 'рофланов')} — уже в магазине.${r.frame ? ' Рамка «Новый год» — твоя: надень её в «Оформлении».' : ''}`;
        } catch (e) { adv.disabled = false; const m2 = b.querySelector('#lvAdvMsg'); if (m2) { m2.textContent = e.message; m2.dataset.tone = 'bad'; } }
      });
      b.querySelectorAll('[data-claim]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const r = await api('/levels/mail/claim', 'POST', { id: btn.dataset.claim });
          ME.mail = r.unread;
          if (r.gained) showNews([{ t: 'gift', xp: r.gained }]);
          if (r.vasyan) vasyanOwn(true);
          await refreshMe();
          renderTabs();
          await render();
          const m2 = document.getElementById('lvMailMsg');
          if (r.roflans && m2) m2.textContent = `+${r.roflans} ${plural(r.roflans, 'рофлан', 'рофлана', 'рофланов')} — уже в магазине.`;
        } catch (e) { btn.disabled = false; if (msg) msg.textContent = e.message; }
      }));
    },
    ach(b) {
      b.querySelectorAll('[data-pin]').forEach((btn) => btn.addEventListener('click', async () => {
        const cur = new Set(ME.prefs.showcase || []);
        const c = btn.dataset.pin;
        if (cur.has(c)) cur.delete(c); else { if (cur.size >= 3) { const first = [...cur][0]; cur.delete(first); } cur.add(c); }
        try { const r = await api('/levels/prefs', 'PUT', { showcase: [...cur] }); ME.prefs = r.prefs; profFor = ''; render(); } catch (e) {}
      }));
    },
    board(b) {
      tickReset(); // таймер до конца недели — как у задания недели
      b.querySelectorAll('[data-scope]').forEach((btn) => btn.addEventListener('click', () => { VIEWS.scope = btn.dataset.scope; render(); }));
      b.querySelectorAll('[data-period]').forEach((btn) => btn.addEventListener('click', () => { VIEWS.period = btn.dataset.period; render(); }));
      // ники из магазина (эффект и значок) — как у людей в профиле
      const names = [...b.querySelectorAll('.lv-bn[data-uid]')];
      if (names.length) loadShop().then((s) => s.look(names.map((n) => n.dataset.uid))).then((m) => names.forEach((n) => { if (n.isConnected) window.CasualShop.dress({ name: n }, m[n.dataset.uid]); })).catch(() => {});
    },
    look(b) {
      const msg = b.querySelector('#lvLookMsg');
      const save = async (patch) => {
        try { const r = await api('/levels/prefs', 'PUT', patch); ME.prefs = r.prefs; profFor = ''; paintAccount(); render(); }
        catch (e) { if (msg) msg.textContent = e.message; }
      };
      b.querySelectorAll('[data-frame]').forEach((x) => x.addEventListener('click', () => save({ frame: x.dataset.frame })));
      b.querySelectorAll('[data-color]').forEach((x) => x.addEventListener('click', () => save({ color: x.dataset.color })));
      b.querySelectorAll('[data-bg]').forEach((x) => x.addEventListener('click', () => save({ bg: x.dataset.bg })));
      b.querySelectorAll('[data-nick]').forEach((x) => x.addEventListener('click', () => save({ nick: x.dataset.nick })));
      b.querySelectorAll('[data-font]').forEach((x) => x.addEventListener('click', () => save({ font: x.dataset.font })));
      b.querySelectorAll('[data-fx]').forEach((x) => x.addEventListener('click', () => save({ fx: x.dataset.fx })));
      b.querySelectorAll('[data-pet]').forEach((x) => x.addEventListener('click', () => save({ pet: x.dataset.pet === '1' })));
      b.querySelectorAll('[data-tg]').forEach((x) => x.addEventListener('change', () => save({ [x.dataset.tg]: x.checked })));
      const inv = b.querySelector('[data-go-invite]');
      if (inv) inv.addEventListener('click', () => { tab = 'invite'; renderTabs(); render(); });
    },
    invite(b) {
      const inp = b.querySelector('#lvInv'), msg = b.querySelector('#lvCopyMsg');
      b.querySelector('#lvCopy').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(inp.value); msg.textContent = 'Скопировано — отправь другу.'; }
        catch (e) { inp.select(); msg.textContent = 'Выделил ссылку — скопируй её.'; }
      });
      const T = (t) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(t) : t); // текст для системного окна «Поделиться» — не в разметке, словарь сам его не увидит
      const sh = b.querySelector('#lvShare');
      if (sh) sh.addEventListener('click', () => { navigator.share({ title: T('Казуал Хаб'), text: T('Залетай ко мне в Казуал Хаб: оцениваем игры и кино, собираем тир-листы и крутим колесо'), url: inp.value }).catch(() => {}); });
      const look = b.querySelector('[data-go-look]');
      if (look) look.addEventListener('click', () => { tab = 'look'; renderTabs(); render(); });
      b.querySelectorAll('[data-accept]').forEach((btn) => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { await api('/friends/accept', 'POST', { userId: btn.dataset.accept }); btn.replaceWith(Object.assign(document.createElement('span'), { className: 'tag', textContent: 'В друзьях' })); }
        catch (e) { btn.disabled = false; msg.textContent = e.message || 'Не получилось принять заявку'; }
      }));
    },
    recap(b) {
      const box = b.querySelector('[data-story]');
      if (!box) return;
      const all = [...box.querySelectorAll('.lv-st')], bars = [...box.querySelectorAll('.lv-st-bar i')];
      const prev = box.querySelector('[data-st="-1"]'), next = box.querySelector('[data-st="1"]'), cnt = box.querySelector('[data-st-n]');
      const last = all.length - 1;
      let at = 0, painted = false;
      // последний экран — предпросмотр той же картинки, что сохраняется
      const paint = () => {
        if (painted) return;
        painted = true;
        const img = box.querySelector('[data-recap-img]');
        try { img.src = drawRecap(VIEWS.recapData).toDataURL('image/png'); } catch (e) { img.remove(); }
      };
      const go = (k) => {
        k = Math.max(0, Math.min(last, k));
        if (k === at) return;
        at = k;
        all.forEach((s, j) => {
          const off = j !== at;
          s.classList.toggle('off', off);
          s.inert = off;
          if (off) s.setAttribute('aria-hidden', 'true'); else s.removeAttribute('aria-hidden');
        });
        bars.forEach((x, j) => x.classList.toggle('on', j <= at));
        prev.disabled = at === 0;
        next.textContent = at === last ? 'Сначала' : 'Дальше';
        cnt.textContent = `${at + 1} из ${all.length}`;
        if (at === last) paint();
      };
      next.addEventListener('click', () => go(at === last ? 0 : at + 1));
      prev.addEventListener('click', () => go(at - 1));
      box.addEventListener('keydown', (e) => {
        if (e.target.closest('input, textarea')) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
      });
      // свайп пальцем: влево — дальше, вправо — назад (вертикальная прокрутка окна остаётся)
      let sx = null, sy = 0;
      const area = box.querySelector('.lv-st-all');
      area.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { sx = e.clientX; sy = e.clientY; } });
      area.addEventListener('pointercancel', () => { sx = null; });
      area.addEventListener('pointerup', (e) => {
        if (sx == null) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        sx = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1));
      });
      b.querySelector('#lvRecapImg').addEventListener('click', () => saveRecap(VIEWS.recapData, b.querySelector('#lvRecapMsg')));
    },
  };

  // «Итоги недели» (functions/_lib/weekly.js): за 7 дней — кто из друзей что оценил, самая спорная оценка, лидер по опыту
  function weeklyBox(w) {
    if (!w || w.nofriends || (!w.friends.length && !w.hot && !w.leader)) return '';
    const nm = (x) => (x.me ? 'Ты' : `<span translate="no">${esc(x.username || '—')}</span>`);
    const rows = w.friends.map((f) => `<li><b translate="no">${esc(f.username || '—')}</b> <span>${f.n} ${plural(f.n, "оценка", "оценки", "оценок")}</span><small translate="no">${f.items.map((i) => `${esc(i.name)} — ${i.total}`).join(' · ')}</small></li>`).join('');
    const hot = w.hot ? `<p class="lv-wk-h">Самая спорная оценка</p><ul><li><b translate="no">${esc(w.hot.name)}</b><small>${w.hot.scores.map((s) => `${nm(s)}: ${s.total}`).join(' · ')}</small></li></ul>` : '';
    const lead = w.leader ? `<p class="lv-wk-h">Лидер недели</p><ul><li>${nm(w.leader)} <span>— ${nf(w.leader.xp)} опыта</span></li></ul>` : '';
    return `<div class="lv-box lv-wk"><h3>Итоги недели</h3>${rows ? `<p class="lv-wk-h">Что оценили друзья за неделю</p><ul>${rows}</ul>` : '<p class="lv-muted">За неделю друзья ничего не оценили.</p>'}${hot}${lead}</div>`;
  }
  // новогодний календарь вверху «Почты» (декабрь, дни по Киеву; сервер — functions/_lib/advent.js): сетка по неделям
  // с понедельника (1 декабря 2026 — вторник), у дня — подарок, забранное — галочкой, пропущенное — зачёркнуто
  function adventBox(a) {
    const got = new Set(a.opened || []), n = got.size, gift = a.gifts[a.day - 1] || 0;
    const RF = (v) => `${v} ${plural(v, 'рофлан', 'рофлана', 'рофланов')}`;
    const head = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((w) => `<i class="wd">${w}</i>`).join('');
    const days = a.gifts.map((g, i) => {
      const d = i + 1, st = got.has(d) ? 'got' : d === a.day ? 'now' : d < a.day ? 'miss' : 'next';
      return `<span class="${st}" title="${d} декабря — ${RF(g)}"><b>${d}</b><small>${st === 'got' ? '✓' : g}</small></span>`;
    }).join('');
    const left = Math.max(0, a.frameAt - n);
    return `<div class="lv-box lv-adv"><h3>Новогодний календарь</h3>
      <div class="lv-adv-cal">${head}<i class="pad"></i>${days}</div>
      <div class="lv-adv-row">${a.today ? `<span class="lv-muted">Подарок за сегодня забран. Завтра — новый.</span>` : `<button type="button" class="lv-btn" data-advent>Забрать подарок дня · ${RF(gift)}</button>`}</div>
      <div class="lv-adv-row"><span class="lv-adv-ava lv-frame-frame8" aria-hidden="true"></span><p class="lv-muted"><span>Забрано дней: ${n} из ${a.gifts.length}.</span> <span>${a.frame ? 'Рамка «Новый год» — твоя: она в «Оформлении».' : `За ${a.frameAt} — рамка «Новый год», осталось ${left}.`}</span> <span>Пропущенный день не вернуть: подарок забирают только в свой день.</span></p></div>
      <p class="lv-muted">А ещё у каждого в профиле стоит ёлка: повесь друзьям игрушки с пожеланиями и положи подарки — всё откроется в новогоднюю ночь.</p>
      <p class="lv-adv-msg" id="lvAdvMsg" role="status"></p></div>`;
  }

  // карточка итогов года картинкой (рисуется в браузере; подписи переводит холст — lang-core.js).
  // Шесть плиток и четыре строки: строки — по важности, звание всегда последней
  function drawRecap(d) {
    const W = 1080, H = 1350, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#11131A'); bg.addColorStop(1, '#1D1530');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const acc = g.createLinearGradient(80, 0, W - 80, 0);
    acc.addColorStop(0, '#5B74FF'); acc.addColorStop(.55, '#E85FA5'); acc.addColorStop(1, '#F5B942');
    g.fillStyle = acc; g.fillRect(80, 110, 160, 10);
    g.fillStyle = '#F1F2F6';
    g.font = '800 92px system-ui, sans-serif';
    g.fillText('Мой 2026', 80, 230);
    g.font = '500 38px system-ui, sans-serif';
    g.fillStyle = '#B7BCCB';
    g.fillText('на Казуал Хабе', 80, 290);
    const fit = (t, w) => { t = String(t); while (g.measureText(t).width > w && t.length > 4) t = t.slice(0, -2) + '…'; return t; };
    const mu = d.music || {};
    const cells = [
      [d.ratings, plural(d.ratings, 'оценка', 'оценки', 'оценок')], [d.avg != null ? d.avg : '—', 'средний балл'],
      mu.tracks ? [mu.tracks, plural(mu.tracks, 'трек', 'трека', 'треков')] : [d.tierlists, plural(d.tierlists, 'тир-лист', 'тир-листа', 'тир-листов')],
      [d.reactsGiven + d.commentsGiven, 'реакций и комментариев'], [d.level, 'уровень'],
      d.bestStreak ? [d.bestStreak, plural(d.bestStreak, 'день подряд', 'дня подряд', 'дней подряд')] : [d.achievements, plural(d.achievements, 'достижение', 'достижения', 'достижений')],
    ];
    cells.forEach(([big, small], i) => {
      const x = 80 + (i % 2) * 470, y = 340 + Math.floor(i / 2) * 170;
      g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.roundRect(x, y, 440, 150, 26); g.fill();
      g.fillStyle = '#F1F2F6'; g.font = '800 70px system-ui, sans-serif'; g.fillText(fit(big, 380), x + 30, y + 82);
      g.fillStyle = '#9AA0B2'; g.font = '500 28px system-ui, sans-serif'; g.fillText(fit(small, 380), x + 30, y + 124);
    });
    const lines = [
      d.best && ['Лучшая оценка', `${d.best.name} · ${d.best.total}`], mu.top && ['Альбом года', `${mu.top.name} · ${mu.top.total}`],
      d.hot && !(d.best && d.best.name === d.hot.name) && ['Самая спорная оценка', `${d.hot.name} · ${d.hot.mine}`], d.friend && ['Друг года', d.friend.username],
      d.topCat && ['Любимая категория', d.topCat.name],
    ].filter(Boolean).slice(0, 3).concat([['Звание', d.rank]]);
    let y = 885;
    for (const [k, v] of lines) {
      g.fillStyle = '#9AA0B2'; g.font = '500 28px system-ui, sans-serif'; g.fillText(k, 80, y);
      g.fillStyle = '#F1F2F6'; g.font = '700 40px system-ui, sans-serif'; g.fillText(fit(v, W - 160), 80, y + 48);
      y += 95;
    }
    g.fillStyle = '#6E7489'; g.font = '500 28px system-ui, sans-serif'; g.fillText(location.host, 80, H - 70);
    return cv;
  }
  function saveRecap(d, msg) {
    if (!d) return;
    drawRecap(d).toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'casualhub-2026.png', { type: 'image/png' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Мой 2026 на Казуал Хабе' }); return; } } catch (e) {}
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'casualhub-2026.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (msg) msg.textContent = 'Картинка сохранена.';
    }, 'image/png');
  }

  // ---------- знакомство с уровнями (один раз на аккаунт) ----------
  const INTRO_KEY = 'casualhub.levels.intro.v1';
  const introDone = () => { try { if (localStorage.getItem(INTRO_KEY) === '1') return true; } catch (e) {} return !!(ME && ME.prefs && ME.prefs.intro); };
  let spot = null;
  // знакомство пропустили (Esc, нажатие мимо кнопки): больше не показывать
  const introSkip = () => {
    try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {}
    markSeen();
    api('/levels/prefs', 'PUT', { intro: true }).then((r) => { if (ME && r && r.prefs) ME.prefs = r.prefs; }).catch(() => {});
  };
  // всё размыто, видна только кнопка уровня: нажать её — путь дальше (Esc и нажатие мимо — закрыть)
  function spotlight() {
    const real = document.querySelector('.lv-hbtn');
    if (!real || spot || tour) return;
    // кнопка должна быть на экране: шапка у многих страниц (сбор лотов) уезжает при прокрутке, а прокрутку подсветка
    // запирает — копия кнопки и подсказка встали бы за край, и на экране осталось бы одно затемнение
    let r = real.getBoundingClientRect();
    if (r.width && (r.top < 0 || r.bottom > innerHeight)) {
      const y = scrollY + r.top, html = document.documentElement, was = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      scrollTo(scrollX, y < innerHeight / 2 ? 0 : y - 12);
      html.style.scrollBehavior = was;
      r = real.getBoundingClientRect();
    }
    // кнопку так и не видно (спрятана в меню, шапка скрыта) — сразу знакомство: его окно по центру видно всегда
    if (!r.width || !r.height || r.top < 0 || r.bottom > innerHeight) { openIntro(); return; }
    spot = { ov: document.createElement('div'), tip: document.createElement('div'), btn: real.cloneNode(true) };
    spot.ov.className = 'lv-spot';
    spot.btn.classList.add('lv-spot-btn');
    spot.btn.classList.remove('lv-pulse');
    spot.tip.className = 'lv-spot-tip';
    spot.tip.setAttribute('role', 'dialog');
    spot.tip.setAttribute('aria-label', 'Новое на сайте: уровни');
    spot.tip.innerHTML = '<b>Новое: уровни</b><span>Получай опыт за оценки и общение с друзьями. Нажми, чтобы узнать, как это работает.</span>';
    const place = () => {
      // кадр, заказанный до закрытия подсветки (в фоновой вкладке кадры ждут, пока её откроют), уже не нужен
      if (!spot) return;
      const r = real.getBoundingClientRect();
      Object.assign(spot.btn.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      const tw = Math.min(300, innerWidth - 32);
      const left = Math.max(16, Math.min(r.left, innerWidth - tw - 16));
      spot.tip.style.left = left + 'px';
      spot.tip.style.top = r.bottom + 14 + 'px';
      spot.tip.style.setProperty('--ax', Math.max(14, Math.min(tw - 26, r.left + r.width / 2 - left - 6)) + 'px');
    };
    // сначала убираем прокрутку страницы: без полосы прокрутки шапка сдвигается, и копия встала бы мимо кнопки
    document.documentElement.style.overflow = 'hidden';
    place();
    requestAnimationFrame(place);
    spot.place = place;
    addEventListener('resize', place);
    addEventListener('scroll', place, { passive: true });
    // шапка может сдвинуться и позже (шрифты, объявление, меню): копия всё время стоит ровно на кнопке
    spot.tick = setInterval(place, 300);
    spot.btn.addEventListener('click', () => { endSpot(); openIntro(); });
    spot.tip.addEventListener('click', () => { endSpot(); openIntro(); });
    // только кнопка: клавиатура тоже не уходит под размытие. Но запереть человека нельзя: Esc и нажатие мимо — закрыть
    spot.ov.addEventListener('keydown', (e) => e.preventDefault());
    spot.ov.addEventListener('click', () => { endSpot(); introSkip(); });
    spot.key = (e) => { if (e.key === 'Escape') { e.preventDefault(); endSpot(); introSkip(); } };
    addEventListener('keydown', spot.key);
    document.body.append(spot.ov, spot.btn, spot.tip);
    setTimeout(() => spot && spot.btn.focus(), 50);
  }
  function endSpot() {
    if (!spot) return;
    removeEventListener('resize', spot.place);
    removeEventListener('scroll', spot.place);
    removeEventListener('keydown', spot.key);
    clearInterval(spot.tick);
    spot.ov.remove(); spot.btn.remove(); spot.tip.remove();
    spot = null;
    document.documentElement.style.overflow = '';
  }
  document.addEventListener('focusin', (e) => { if (spot && !spot.btn.contains(e.target) && !spot.tip.contains(e.target)) spot.btn.focus(); });

  // тур: пять карточек, на каждой картинка, заголовок и пара строк
  function slides() {
    const m = ME, lv = m.level, p = Math.max(8, Math.round((m.into / Math.max(1, m.need)) * 100));
    const past = m.xp > 0;
    return [
      {
        pic: `<div class="lv-bigring" style="--p:${p}%"><b>${lv}</b><small>${esc(m.rank)}</small></div>`,
        h: past ? `У тебя уже ${lv}-й уровень` : 'Теперь у всех есть уровень',
        t: past ? `Это за всё, что ты успел сделать на сайте раньше: ${nf(m.xp)} опыта. Дальше — больше.` : 'Делай то, что и так делаешь на сайте, — и уровень будет расти.',
      },
      {
        pic: '<div class="lv-chips"><span>Оценка <b>+10</b></span><span>Отзыв <b>+5</b></span><span>Тир-лист <b>+25</b></span><span>Реакция другу <b>+3</b></span><span>Комментарий <b>+6</b></span><span>Новый друг <b>+15</b></span><span>Сбор лотов <b>+30</b></span></div>',
        h: 'Опыт за то, что ты любишь',
        t: 'Больше всего — за общение с друзьями. У каждого действия есть дневной лимит, а удалённое списывается.',
      },
      {
        pic: '<div class="lv-tq"><div class="ok"><i></i>Поставь 2 новые оценки<em>+15</em></div><div class="ok"><i></i>Отреагируй на 3 оценки<em>+15</em></div><div><i></i>Отгадай загадку дня<em>+15</em></div></div>',
        h: 'Задания и серия',
        t: 'Каждый день три задания. Заходи подряд — растёт серия, а «заморозка» спасёт, если пропустишь день.',
      },
      {
        pic: `<div class="lv-tmedals">${['critic', 'masterpiece', 'soul'].map((c) => `<span class="lv-bi got" style="--c1:${ACH_ART[c][0]};--c2:${ACH_ART[c][1]};padding:0;border:0;background:none"><span class="ic px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ACH_ART[c][2]}</svg>${achPx(c)}</span></span>`).join('')}</div>`,
        h: 'Достижения',
        t: 'Бронза, серебро и золото за оценки, тир-листы и общение. Три любимых видны у тебя в профиле.',
      },
      {
        pic: `<div class="lv-tmail">${MAIL_ICON.replace('width="17" height="17"', '')}<span>+50</span></div>`,
        h: 'Подарки в почте',
        t: 'В меню ☰ → «Почта» приходят подарки от нас. А в «Рейтинге» видно, кто из друзей сильнее на этой неделе.',
      },
    ];
  }
  let tour = null;
  function openIntro() {
    if (!ME) return;
    const list = slides();
    let i = 0;
    tour = document.createElement('div');
    tour.className = 'lv-ov lv-blur';
    tour.style.zIndex = '132';
    tour.innerHTML = '<div class="lv-tour" role="dialog" aria-modal="true" aria-labelledby="lvTourH"></div>';
    const box = tour.firstElementChild;
    const draw = () => {
      const s = list[i], last = i === list.length - 1;
      box.innerHTML = `<div class="slide"><div class="pic">${s.pic}</div><h3 id="lvTourH">${s.h}</h3><p>${s.t}</p></div>
        <div class="dots" aria-hidden="true">${list.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="nav">${i ? '<button type="button" class="back">Назад</button>' : ''}<button type="button" class="go">${last ? 'Поехали' : 'Дальше'}</button></div>`;
      box.querySelector('.go').addEventListener('click', () => { if (last) finish(); else { i++; draw(); } });
      const back = box.querySelector('.back');
      if (back) back.addEventListener('click', () => { i--; draw(); });
      box.querySelector('.go').focus();
    };
    tour.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' && i < list.length - 1) { i++; draw(); }
      if (e.key === 'ArrowLeft' && i > 0) { i--; draw(); }
      // Esc — закрыть знакомство насовсем (без окна «Прогресс»)
      if (e.key === 'Escape') { e.preventDefault(); tour.remove(); tour = null; document.documentElement.style.overflow = ''; introSkip(); }
    });
    document.body.appendChild(tour);
    document.documentElement.style.overflow = 'hidden';
    draw();
  }
  async function finish() {
    try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {}
    markSeen();
    if (tour) { tour.remove(); tour = null; }
    document.documentElement.style.overflow = '';
    try { const r = await api('/levels/prefs', 'PUT', { intro: true }); ME.prefs = r.prefs; } catch (e) {}
    openProgress('home');
    pullNews();
  }

  // вход, выход или другой профиль без перезагрузки (окно входа в Мнении — сигнал casualhub:auth из friends.js,
  // соседняя вкладка — storage): прошлый аккаунт не должен остаться ни в шапке, ни в меню, ни в окне «Прогресс»
  const who = () => { const u = read('ocenshik.user.v1'); return token() && u && u.id ? String(u.id) : ''; };
  let authFor = who();
  function auth() {
    const now = who();
    if (now === authFor) return;
    authFor = now;
    ME = null; meLoad = null;
    looks.clear(); pend = new Set(); tabCache.clear(); profFor = ''; profData = null; shown = '';
    closeProgress(); ov = null;
    endSpot();
    if (tour) { tour.remove(); tour = null; document.documentElement.style.overflow = ''; }
    dropHead();
    document.querySelectorAll('#hmPanel .lv-row, #hmPanel .lv-mailrow, #hmPanel .lv-shoprow, #lvToast, .lv-prof').forEach((x) => x.remove());
    document.querySelectorAll('[data-lv]').forEach((el) => {
      delete el.dataset.lv;
      el.classList.remove('lv-has');
      [...el.classList].filter((c) => c.startsWith('lv-frame-')).forEach((c) => el.classList.remove(c));
      el.querySelectorAll(':scope > .lv-num').forEach((x) => x.remove());
    });
    document.documentElement.classList.remove('lv-on');
    vasyanOwn(false);
    if (now) (meLoad = refreshMe()).then(welcome);
  }
  // первый ответ /levels/me (при загрузке страницы и после входа): новичку — подсветка кнопки уровня, остальным — плашки наград
  function welcome() {
    if (ME && !introDone()) { setTimeout(spotlight, 400); return; }
    if (ME) { pullNews(); if (/^#progress$/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); openProgress('home'); } }
  }
  document.addEventListener('casualhub:auth', auth);
  addEventListener('storage', (e) => { if (e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') auth(); });

  // fonts — подгрузить шрифты ника (магазин показывает ими превью)
  window.CasualLevels = { open: openProgress, refresh: refreshMe, news: pullNews, intro: openIntro, fonts: needFonts };
  if (!token()) return;
  { const u = read('ocenshik.user.v1'), c = read(HEAD_KEY); if (token() && u && c && c.id === u.id) paintHeader(c); }
  document.documentElement.classList.remove('hdr-wait'); // шапка собрана — показать разом (header-menu.js ждал значок уровня)
  (meLoad = refreshMe()).then(welcome);
})();
