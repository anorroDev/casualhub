/* Казуал Хаб: окно «Настройки» — разделы слева (на телефоне — списком, раздел открывается целиком).
   Грузится из header-menu.js при первом открытии. Аккаунт и безопасность работают через /api (PUT /account,
   /sessions, /account/delete), остальное хранится в этом браузере. Новый пункт — в SECTIONS и render-функцию раздела. */
(() => {
  const API = '/api';
  const read = window.CasualUtil.read; // общий, /util.js
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const esc = window.CasualUtil.esc; // общий, /util.js
  const user = () => read('ocenshik.user.v1');
  const token = () => { const u = user(); return u && u.id ? (read('casualhub.tokens.v1') || {})[u.id] || null : null; };
  async function api(path, method = 'GET', body) {
    const t = token();
    const r = await fetch(API + path, { method, cache: 'no-store', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.error || 'Не получилось, попробуй ещё раз.');
    return d;
  }

  const I = (p) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const SECTIONS = [
    { id: 'account', name: 'Аккаунт', desc: 'Ник, юзернейм, профиль', icon: I('<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1-3.8 4-5.8 7.5-5.8s6.5 2 7.5 5.8"/>') },
    { id: 'security', name: 'Безопасность', desc: 'Пароль, почта, устройства', icon: I('<path d="M12 3l7 2.6v5.6c0 4.4-3 7.8-7 9.3-4-1.5-7-4.9-7-9.3V5.6z"/><path d="M9 12l2.2 2.2L15.5 10"/>') },
    { id: 'privacy', name: 'Приватность', desc: 'Кто что видит', icon: I('<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>') },
    { id: 'look', name: 'Внешний вид', desc: 'Тема, вид, язык', icon: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>') },
    { id: 'data', name: 'Данные', desc: 'Импорт, обложки, копия', icon: I('<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/>') },
    { id: 'general', name: 'Общее', desc: 'Примеры, 18+, подсказки', icon: I('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>') },
  ];

  const STYLE = `
.st-sheet { position: fixed; inset: 0; z-index: 110; display: grid; place-items: center; padding: 16px; background: rgba(8, 10, 14, .6); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.st-sheet[hidden] { display: none; }
.st-row[hidden] { display: none; }
.st-card { position: relative; width: min(880px, 100%); height: min(640px, calc(100 * var(--dvh, 1vh) - 32px)); display: grid; grid-template-columns: 230px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); border: 1px solid var(--line, #2b2e38); border-radius: 20px; background: var(--panel, #1b1d24); color: var(--ink, #f3f4f6); box-shadow: 0 30px 70px -28px rgba(0, 0, 0, .7); overflow: hidden; animation: st-in .24s cubic-bezier(.22, 1, .36, 1); }
@keyframes st-in { from { transform: translateY(12px) scale(.98); opacity: 0; } }
.st-nav { min-height: 0; display: grid; align-content: start; gap: 2px; padding: 18px 10px; border-right: 1px solid var(--line, #2b2e38); background: var(--panel-2, #23262f); overflow: auto; }
.st-nav h2 { margin: 0 0 10px; padding: 0 10px; font-size: 19px; }
.st-nb { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 10px; border: 0; border-radius: 11px; background: transparent; color: var(--ink-2, #b9bdc8); font: inherit; font-size: 14px; font-weight: 600; text-align: left; cursor: pointer; }
.st-nb:hover { background: color-mix(in srgb, var(--ink, #fff) 6%, transparent); color: var(--ink, #f3f4f6); }
.st-nb[aria-current="page"] { background: var(--accent-soft, rgba(53, 80, 232, .16)); color: var(--ink, #f3f4f6); }
.st-nb[aria-current="page"] .st-ni { color: var(--accent, #3550E8); }
.st-ni { flex: none; display: grid; place-items: center; width: 22px; color: var(--ink-3, #8b8f9c); }
.st-nt { display: grid; gap: 1px; min-width: 0; }
.st-nt small { display: none; font-size: 12.5px; font-weight: 500; color: var(--ink-3, #8b8f9c); }
.st-ngo { display: none; margin-left: auto; font-size: 22px; color: var(--ink-3, #8b8f9c); }
.st-main { display: grid; grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; }
.st-head { display: flex; align-items: center; gap: 10px; padding: 16px 18px 12px 24px; }
.st-head h3 { flex: 1; margin: 0; font-size: 19px; }
.st-back { display: none; flex: none; height: 36px; padding: 0 10px 0 6px; border: 0; border-radius: 10px; background: transparent; color: var(--accent, #3550E8); font: inherit; font-size: 14.5px; font-weight: 600; cursor: pointer; }
.st-x { flex: none; width: 36px; height: 36px; border: 1px solid var(--line, #2b2e38); border-radius: 50%; background: transparent; color: inherit; font-size: 15px; cursor: pointer; }
.st-x:hover, .st-back:hover { background: color-mix(in srgb, var(--ink, #fff) 6%, transparent); }
.st-body { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 0 24px 24px; display: grid; gap: 22px; align-content: start; }
.st-grp { display: grid; gap: 8px; }
.st-lab { font-size: 12.5px; font-weight: 700; color: var(--ink-3, #8b8f9c); }
.st-box { display: grid; border: 1px solid var(--line, #2b2e38); border-radius: 14px; background: var(--panel-2, #23262f); }
.st-box > * + * { border-top: 1px solid var(--line, #2b2e38); }
.st-row { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 10px 14px; color: inherit; text-decoration: none; }
a.st-row:hover, label.st-row:hover { background: color-mix(in srgb, var(--ink, #fff) 4%, transparent); }
.st-box > :first-child { border-radius: 13px 13px 0 0; } .st-box > :last-child { border-radius: 0 0 13px 13px; } .st-box > :only-child { border-radius: 13px; }
label.st-row { cursor: pointer; }
.st-t { flex: 1; min-width: 0; display: grid; gap: 2px; }
.st-t b { font-size: 14.5px; font-weight: 600; }
.st-t small { font-size: 12.5px; line-height: 1.35; color: var(--ink-2, #b9bdc8); }
.st-go { flex: none; font-size: 22px; color: var(--ink-3, #8b8f9c); }
.st-sw { position: relative; flex: none; width: 42px; height: 24px; margin: 0; appearance: none; -webkit-appearance: none; border-radius: 99px; background: var(--line, #3a3e4a); cursor: pointer; transition: background .2s; }
.st-sw::after { content: ''; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .3); transition: transform .2s; }
.st-sw:checked { background: var(--accent, #3550E8); }
.st-sw:checked::after { transform: translateX(18px); }
.st-sw:focus-visible { outline: 2px solid var(--accent, #3550E8); outline-offset: 2px; }
.st-form { display: grid; gap: 10px; padding: 14px; }
.st-f { display: grid; gap: 5px; }
.st-f > span { font-size: 13px; font-weight: 600; color: var(--ink-2, #b9bdc8); }
.st-in { width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--line, #2b2e38); border-radius: 11px; background: var(--panel, #1b1d24); color: var(--ink, #f3f4f6); font: inherit; font-size: 15px; }
.st-in:focus { outline: none; border-color: var(--accent, #3550E8); box-shadow: 0 0 0 3px var(--accent-soft, rgba(53, 80, 232, .2)); }
.st-at { display: flex; align-items: center; border: 1px solid var(--line, #2b2e38); border-radius: 11px; background: var(--panel, #1b1d24); }
.st-at > span { padding-left: 12px; color: var(--ink-3, #8b8f9c); }
.st-at .st-in { border: 0; background: transparent; padding-left: 2px; }
.st-at:focus-within { border-color: var(--accent, #3550E8); box-shadow: 0 0 0 3px var(--accent-soft, rgba(53, 80, 232, .2)); }
.st-at:focus-within .st-in { box-shadow: none; }
.st-hint { font-size: 12.5px; line-height: 1.35; color: var(--ink-3, #8b8f9c); }
.st-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.st-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 0 16px; border: 1px solid var(--line, #2b2e38); border-radius: 11px; background: transparent; color: var(--ink, #f3f4f6); font: inherit; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer; }
.st-btn:hover { background: color-mix(in srgb, var(--ink, #fff) 6%, transparent); }
.st-btn.pri { border-color: transparent; background: var(--ink, #f3f4f6); color: var(--panel, #1b1d24); }
.st-btn.pri:hover { opacity: .9; }
.st-btn.bad { border-color: color-mix(in srgb, #e5484d 55%, transparent); color: #f2555a; }
.st-btn.bad:hover { background: color-mix(in srgb, #e5484d 12%, transparent); }
.st-btn.bad.pri { background: #e5484d; color: #fff; border-color: transparent; }
.st-btn:disabled { opacity: .5; cursor: default; }
.st-msg { font-size: 13px; font-weight: 600; }
.st-msg[data-tone="ok"] { color: #2EAD60; } .st-msg[data-tone="bad"] { color: #f2555a; }
.st-me { display: flex; align-items: center; gap: 14px; padding: 14px; }
.st-ava { flex: none; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background-size: cover; background-position: center; color: #fff; font-size: 22px; font-weight: 800; }
.st-me .st-t b { font-size: 17px; }
.st-dev { display: flex; align-items: center; gap: 12px; padding: 12px 14px; }
.st-dev .st-ni { width: 36px; height: 36px; border-radius: 10px; background: var(--panel, #1b1d24); }
.st-tag { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 99px; background: var(--accent-soft, rgba(53, 80, 232, .16)); color: var(--accent, #3550E8); font-size: 11.5px; font-weight: 700; vertical-align: 1px; }
.st-fold > summary { list-style: none; cursor: pointer; }
.st-fold > summary::-webkit-details-marker { display: none; }
.st-fold > summary:hover { background: color-mix(in srgb, var(--ink, #fff) 4%, transparent); }
.st-fold[open] > summary .st-btn { opacity: .55; }
.st-fold > .st-form { padding-top: 2px; }
.st-qr { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.st-qr svg { flex: none; width: 176px; height: 176px; border-radius: 12px; }
.st-qr > .st-t { flex: 1 1 180px; }
.st-key { font: 600 14px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .06em; word-break: normal; user-select: all; color: var(--ink, #f3f4f6); }
.st-codes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.st-codes code { padding: 8px 10px; border: 1px solid var(--line, #2b2e38); border-radius: 10px; background: var(--panel, #1b1d24); font: 600 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; text-align: center; letter-spacing: .06em; user-select: all; }
.st-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink-2, #b9bdc8); cursor: pointer; }
.st-check input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent, #3550E8); }
.st-danger { border-color: color-mix(in srgb, #e5484d 40%, var(--line, #2b2e38)); }
.st-themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; padding: 12px; }
.st-th { display: grid; gap: 6px; padding: 6px; border: 2px solid transparent; border-radius: 12px; background: transparent; color: var(--ink, #f3f4f6); font: inherit; font-size: 13px; font-weight: 600; text-align: left; cursor: pointer; }
.st-th:hover { background: color-mix(in srgb, var(--ink, #fff) 5%, transparent); }
.st-th[aria-pressed="true"] { border-color: var(--accent, #3550E8); background: var(--accent-soft, rgba(53, 80, 232, .16)); }
.st-th i { position: relative; display: block; height: 40px; border-radius: 8px; background: var(--pb); box-shadow: inset 0 0 0 1px rgb(127 127 127 / .25); overflow: hidden; }
.st-th i::before { content: ''; position: absolute; left: 6px; right: 6px; top: 6px; height: 12px; border-radius: 4px; background: var(--pp); }
.st-th i::after { content: ''; position: absolute; left: 6px; bottom: 6px; width: 46%; height: 8px; border-radius: 99px; background: var(--pa); }
/* вид интерфейса: карточка с маленьким превью — «Аа» шрифтом вида, полоска-карточка и кнопка в его манере.
   Превью рисуются здесь, а не файлами /ui/*.css: те грузятся, только когда вид выбран */
.st-uis { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(232px, 100%), 1fr)); gap: 8px; padding: 12px; }
.st-ui { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 12px; align-items: center; padding: 8px; border: 2px solid transparent; border-radius: 12px; background: transparent; color: var(--ink, #f3f4f6); font: inherit; text-align: left; cursor: pointer; }
.st-ui:hover { background: color-mix(in srgb, var(--ink, #fff) 5%, transparent); }
.st-ui[aria-pressed="true"] { border-color: var(--accent, #3550E8); background: var(--accent-soft, rgba(53, 80, 232, .16)); }
.st-ui > span { display: grid; gap: 2px; min-width: 0; }
.st-ui > span b { font-size: 14px; }
.st-ui > span small { font-size: 12px; line-height: 1.35; color: var(--ink-3, #8a8f9e); }
.st-uis .st-pv { position: relative; display: block; width: 72px; height: 52px; border-radius: 10px; background: var(--bg, #0d0f14); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink, #888) 18%, transparent); overflow: hidden; font-style: normal; }
.st-uis .st-pv b { position: absolute; left: 8px; top: 5px; font: 700 15px/1 system-ui, sans-serif; color: var(--ink, #f3f4f6); }
.st-uis .st-pv s { position: absolute; left: 8px; right: 8px; top: 25px; height: 9px; border-radius: 5px; background: var(--panel, #1b1d24); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink, #888) 22%, transparent); }
.st-uis .st-pv u { position: absolute; left: 8px; bottom: 6px; width: 30px; height: 8px; border-radius: 99px; background: var(--accent, #3550E8); }
.st-uis .st-pv[data-pv="v3"] s { left: 22px; height: 12px; background: var(--accent, #3550E8); box-shadow: none; }
.st-uis .st-pv[data-pv="v3"]::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 16px; background: var(--panel, #191D26); }
.st-uis .st-pv[data-pv="v3"] :is(b, u) { left: 22px; }
.st-uis .st-pv[data-pv="normal"] s { box-shadow: 0 0 10px color-mix(in srgb, var(--accent, #3550E8) 55%, transparent); }
.st-uis .st-pv[data-pv="normal"]::before { content: ''; position: absolute; right: -10px; top: -12px; width: 38px; height: 38px; border-radius: 50%; background: color-mix(in srgb, var(--accent, #3550E8) 40%, transparent); filter: blur(8px); }
.st-uis .st-pv[data-pv="minimal"] b { font: 600 16px/1 -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif; letter-spacing: -.02em; }
.st-uis .st-pv[data-pv="minimal"] s { border-radius: 8px; height: 10px; box-shadow: 0 2px 6px -3px rgb(0 0 0 / .4); }
.st-uis .st-pv[data-pv="minimal"] u { background: color-mix(in srgb, var(--accent, #3550E8) 25%, transparent); }
.st-uis .st-pv[data-pv="pixel"] b { font: 700 18px/1 var(--font-display, monospace); }
.st-uis .st-pv[data-pv="pixel"] s { border-radius: 0; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ink, #888) 45%, transparent), 2px 2px 0 color-mix(in srgb, var(--ink, #888) 35%, transparent); }
.st-uis .st-pv[data-pv="pixel"] u { border-radius: 0; box-shadow: 2px 2px 0 color-mix(in srgb, var(--ink, #888) 45%, transparent); }
.st-uis .st-pv[data-pv="paper"] b { font: 700 16px/1 Georgia, "Times New Roman", serif; }
.st-uis .st-pv[data-pv="paper"] s { border-radius: 0; background: transparent; box-shadow: none; border-top: 1px solid var(--ink-3, #8a8f9e); border-bottom: 1px solid var(--ink-3, #8a8f9e); height: 7px; }
.st-uis .st-pv[data-pv="paper"] u { border-radius: 2px; background: transparent; box-shadow: inset 0 0 0 1px var(--ink-2, #b9bdc8); }
.st-uis .st-pv[data-pv="lobby"] { background: var(--panel, #1b1d24); }
.st-uis .st-pv[data-pv="lobby"]::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 12px; background: color-mix(in srgb, var(--bg, #000) 70%, #000); }
.st-uis .st-pv[data-pv="lobby"] b { left: 18px; font: 700 14px/1 system-ui, sans-serif; }
.st-uis .st-pv[data-pv="lobby"] s { left: 18px; border-radius: 6px; background: color-mix(in srgb, var(--ink, #fff) 8%, transparent); box-shadow: inset 3px 0 0 var(--accent, #3550E8); }
.st-uis .st-pv[data-pv="lobby"] u { left: 18px; }
.st-uis .st-pv[data-pv="arena"] b { font: 700 15px/1 "Oswald", "Arial Narrow", sans-serif; font-stretch: condensed; text-transform: uppercase; letter-spacing: .04em; }
.st-uis .st-pv[data-pv="arena"] s { border-radius: 0; clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px); }
.st-uis .st-pv[data-pv="arena"] u { border-radius: 0; clip-path: polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%); }
.st-uis .st-pv[data-pv="arena"]::after { content: ''; position: absolute; left: 0; top: 0; width: 14px; height: 2px; background: var(--accent, #3550E8); }
.st-seg { display: inline-flex; gap: 4px; padding: 4px; border: 1px solid var(--line, #2b2e38); border-radius: 12px; }
.st-seg button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 9px; background: transparent; color: var(--ink-2, #b9bdc8); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.st-seg button[aria-pressed="true"] { background: var(--ink, #f3f4f6); color: var(--panel, #1b1d24); }
.st-seg button:disabled { opacity: .4; cursor: default; }
/* язык: флаг перед названием — картинкой из /art/flag/<код>.svg, потому что эмодзи флагов Windows показывает буквами */
.st-lang button { display: inline-flex; align-items: center; gap: 7px; }
.st-flag { flex: none; width: 18px; height: 12px; border-radius: 2px; box-shadow: 0 0 0 1px color-mix(in srgb, var(--ink, #fff) 18%, transparent); }
/* три языка в ряд — 320–370 px смотря по виду (шире всех «Арена»): где строка уже (телефон, крупный размер сайта),
   они встают столбиком на всю ширину. Ширина — самой строки (container), а не окна: @media не видит zoom размера интерфейса */
.st-langrow { container-type: inline-size; flex-wrap: wrap; }
/* подписи — не меньше 200 px рядом с кнопками: иначе (flex: 1 — основа 0) строка не переносилась, и на 768 px
   «Язык писем» с пояснением сжимались в столбик по слову, а кнопки занимали всю ширину. Не влезает — кнопки встают под подпись */
.st-row.st-langrow > .st-t { flex: 1 1 200px; } /* с .st-row: иначе на телефоне эти 200 px перебивало общее «.st-row > .st-t» (120 px) */
@container (max-width: 380px) {
  .st-lang { display: grid; flex: 1 1 100%; min-width: 0; }
  .st-lang button { justify-content: flex-start; }
}
/* размер интерфейса: «−», сам размер (ширина постоянная, чтобы кнопки не прыгали под курсором) и «+» */
.st-size { flex: none; }
.st-size button { min-width: 40px; padding: 0 10px; font-variant-numeric: tabular-nums; }
.st-size button[data-size-cur] { min-width: 68px; }
.st-size button:not([data-size-cur]) { font-size: 19px; line-height: 1; }
.st-empty { display: grid; gap: 12px; justify-items: start; padding: 18px; }
.st-empty p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-2, #b9bdc8); }
.st-toast { position: absolute; left: 50%; bottom: 16px; z-index: 2; width: max-content; max-width: calc(100% - 32px); padding: 10px 16px; border-radius: 12px; background: var(--ink, #f3f4f6); color: var(--panel, #1b1d24); font-size: 14px; font-weight: 600; text-align: center; transform: translate(-50%, 12px); opacity: 0; pointer-events: none; transition: opacity .2s, transform .25s; }
.st-toast.on { opacity: 1; transform: translate(-50%, 0); }
/* полосы прокрутки — общие для сайта, в /base.css */
@media (max-width: 719px) {
  .st-sheet { padding: 0; place-items: stretch; }
  /* весь экран: окно растянуто по слою настроек (100dvh старые iPhone не знают) */
  .st-card { width: 100%; height: 100%; grid-template-columns: minmax(0, 1fr); border: 0; border-radius: 0; }
  .st-nav { padding: max(14px, env(safe-area-inset-top)) 12px 24px; border-right: 0; background: var(--panel, #1b1d24); gap: 4px; }
  .st-nav h2 { display: flex; align-items: center; justify-content: space-between; padding: 0 4px 6px; font-size: 24px; }
  .st-nb { min-height: 60px; padding: 10px 12px; border: 1px solid var(--line, #2b2e38); background: var(--panel-2, #23262f); color: var(--ink, #f3f4f6); }
  .st-nb[aria-current="page"] { background: var(--panel-2, #23262f); }
  .st-nb[aria-current="page"] .st-ni { color: var(--ink-3, #8b8f9c); }
  .st-nt small, .st-ngo { display: block; }
  .st-card[data-view="list"] .st-main { display: none; }
  .st-card[data-view="sec"] .st-nav { display: none; }
  .st-head { padding: max(12px, env(safe-area-inset-top)) 12px 8px 8px; }
  .st-back { display: inline-flex; align-items: center; }
  .st-head h3 { font-size: 18px; text-align: center; }
  .st-body { padding: 0 14px calc(24px + env(safe-area-inset-bottom)); }
  /* не влезает подпись и кнопка (Русский/English на 320 px) — кнопка уходит под подпись, а не вылезает вбок.
     Подписи — не меньше 120 px рядом с кнопкой: с основой 0 (flex: 1) строка не переносилась, и подпись с пояснением
     сжималась в столбик по слову («Размер / интерфейса» рядом с «− 100% +»); «Сменить» и «Показать» остаются справа */
  .st-row { flex-wrap: wrap; }
  .st-row > .st-t { flex: 1 1 120px; min-width: min-content; }
}
@media (min-width: 720px) { .st-nav-x { display: none; } }
@media (prefers-reduced-motion: reduce) { .st-card { animation: none; } .st-sw, .st-sw::after { transition: none; } }
html.unslop .st-card { box-shadow: 0 24px 60px -30px rgb(0 0 0 / .45); }
html.unslop .st-sheet { backdrop-filter: none; -webkit-backdrop-filter: none; }
/* большие экраны: на 2K (и 4K при масштабе 150%) и на 4K окно крупнее, а не узкое, как на телефоне */
@media (min-width: 2200px) { .st-card { width: min(1100px, 100%); height: min(820px, calc(100 * var(--dvh, 1vh) - 32px)); grid-template-columns: 270px minmax(0, 1fr); } }
@media (min-width: 3000px) { .st-card { width: min(1380px, 100%); height: min(1040px, calc(100 * var(--dvh, 1vh) - 32px)); grid-template-columns: 320px minmax(0, 1fr); font-size: 17px; } }`;

  let box = null, card = null, cur = 'account', me = null, toastT = 0, mailOn = false;
  fetch(API + '/auth/options', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((o) => { mailOn = !!(o && o.mail); }).catch(() => {});
  const $ = (s) => box.querySelector(s);
  const $$ = (s) => [...box.querySelectorAll(s)];
  const narrow = () => matchMedia('(max-width: 719px)').matches;
  function toast(t) {
    const n = $('.st-toast');
    n.textContent = t;
    n.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => n.classList.remove('on'), 2600);
  }
  const msg = (form, text, tone) => { const m = form.querySelector('.st-msg'); if (m) { m.textContent = text || ''; m.dataset.tone = tone || ''; } };
  const row = (o) => `<${o.href ? `a href="${esc(o.href)}"` : 'div'} class="st-row"${o.attr ? ' ' + o.attr : ''}><span class="st-t"><b>${esc(o.name)}</b>${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span>${o.href ? '<span class="st-go" aria-hidden="true">›</span>' : o.end || ''}</${o.href ? 'a' : 'div'}>`;
  const toggle = (o) => `<label class="st-row"><span class="st-t"><b>${esc(o.name)}</b>${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span><input type="checkbox" class="st-sw" ${o.attr}${o.on ? ' checked' : ''}></label>`;
  // пункт, который раскрывает свою форму по кнопке справа: длинные формы не висят открытыми все сразу
  const fold = (o) => `<details class="st-fold"${o.attr ? ' ' + o.attr : ''}><summary class="st-row"><span class="st-t"><b>${esc(o.name)}</b>${o.desc ? `<small>${o.desc}</small>` : ''}</span><span class="st-btn${o.bad ? ' bad' : ''}" aria-hidden="true">${esc(o.btn)}</span></summary>${o.form}</details>`;
  const grp = (title, inner, cls) => `<section class="st-grp">${title ? `<span class="st-lab">${esc(title)}</span>` : ''}<div class="st-box${cls ? ' ' + cls : ''}">${inner}</div></section>`;
  const needAccount = (what) => grp('', `<div class="st-empty"><p>${esc(what)} Войди или создай аккаунт: это бесплатно и занимает минуту.</p><a class="st-btn pri" href="/opinion/#login">Войти или создать аккаунт</a></div>`);
  const ago = (t) => {
    if (!t) return '';
    const m = Math.round((Date.now() - t) / 60e3);
    if (m < 2) return 'только что';
    if (m < 60) return `${m} мин назад`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} ч назад`;
    return day(t);
  };
  // даты и страны — на языке сайта
  const loc = () => ({ en: 'en-US', uk: 'uk-UA' })[window.CasualLang && window.CasualLang.lang] || 'ru-RU';
  const day = (t, year) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
  const country = (c) => { try { return c ? new Intl.DisplayNames([loc().slice(0, 2)], { type: 'region' }).of(c) : ''; } catch (e) { return c || ''; } };
  // поменяли ник, юзернейм или почту здесь — та же запись в браузере, чтобы кнопка профиля и Мнение сразу видели новое
  function patchLocal(fields) {
    const u = user();
    if (!u) return;
    if (fields.name && fields.name !== u.name && !/^(data:image\/|https?:\/\/)/.test(u.avatar || '')) u.avatar = fields.name.charAt(0).toUpperCase();
    Object.assign(u, fields);
    write('ocenshik.user.v1', u);
    const all = read('ocenshik.users.v1');
    if (Array.isArray(all)) { const i = all.findIndex((x) => x && x.id === u.id); if (i >= 0) { all[i] = { ...all[i], ...fields, avatar: u.avatar }; write('ocenshik.users.v1', all); } }
    // Мнение держит профиль в памяти и при следующем сохранении записало бы старый: правим и там
    try {
      if (typeof state !== 'undefined' && state && state.user && state.user.id === u.id) {
        Object.assign(state.user, fields, { avatar: u.avatar });
        (state.users || []).forEach((x) => { if (x && x.id === u.id) Object.assign(x, fields, { avatar: u.avatar }); });
        if (fields.name) (state.ratings || []).forEach((r) => { if (r.author && r.author.id === u.id) r.author = { ...r.author, name: fields.name, avatar: u.avatar }; });
        if (typeof renderUserBar === 'function') renderUserBar();
      }
    } catch (e) {}
    if (window.CasualAccount) window.CasualAccount.render();
  }
  function forgetAccount() {
    const u = user();
    const t = read('casualhub.tokens.v1') || {};
    if (u) delete t[u.id];
    write('casualhub.tokens.v1', t);
    try { localStorage.removeItem('ocenshik.user.v1'); } catch (e) {}
  }

  // ---------- копия оценок: тот же файл, что «Резервная копия» в Мнении ----------
  // фото оценок лежат в IndexedDB (photo-store.js): на страницах без него скрипт подгружается
  const photoStore = () => (window.CasualPhotos ? Promise.resolve(window.CasualPhotos) : new Promise((res) => {
    const sc = document.createElement('script'); sc.src = '/photo-store.js';
    sc.onload = () => res(window.CasualPhotos || null); sc.onerror = () => res(null); document.head.appendChild(sc);
  }));
  const stampOf = (x) => +new Date(x.updatedAt || x.createdAt || 0) || 0;
  async function makeBackup() {
    const ratings = (read('ocenshik.ratings.v2') || []).filter((r) => r && typeof r.id === 'string' && !r.example);
    const ps = await photoStore();
    if (ps) {
      const keys = ratings.filter((r) => r.photo && ps.isKey(r.photo.ref) && !r.photo.data).map((r) => r.photo.ref);
      const got = keys.length ? await ps.getMany(keys) : {};
      ratings.forEach((r, i) => { const k = r.photo && r.photo.ref; if (k && got[k]) ratings[i] = { ...r, photo: { id: got[k], data: got[k], w: r.photo.w || 0, h: r.photo.h || 0 } }; });
    }
    // пароли в файл не попадают: копию могут и переслать
    return { version: 2, appName: 'Мнение Казуала', exportedAt: new Date().toISOString(), ratings, categories: read('ocenshik.cats.v2') || [], users: (read('ocenshik.users.v1') || []).map(({ pass, ...x }) => x), log: read('ocenshik.log.v2') || [] };
  }
  // бережное восстановление: недостающие добавляются, более свежие из файла заменяют старые, остальное не трогается
  async function restoreFrom(file) {
    if (file.size > 60e6) throw new Error('Файл слишком большой для копии оценок.');
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { throw new Error('Не получилось прочитать файл: это не копия оценок.'); }
    const list = Array.isArray(data) ? data : data && Array.isArray(data.ratings) ? data.ratings : null;
    const inFile = (list || []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id && r.id.length <= 120 && typeof r.name === 'string' && r.name.trim() && !r.example).slice(0, 5000);
    if (!inFile.length) throw new Error('В этом файле нет оценок.');
    const u = user();
    const local = (read('ocenshik.ratings.v2') || []).filter((r) => r && typeof r.id === 'string');
    const at = new Map(local.map((r, i) => [r.id, i]));
    const people = new Set((read('ocenshik.users.v1') || []).map((x) => x && x.id));
    // удалённые раньше (здесь и, если вошёл, в аккаунте): восстановленная оценка свежее отметки, и синхронизация её не уберёт
    const tomb = new Map((read('casualhub.deleted.v1') || []).filter((d) => d && d.id).map((d) => [d.id, +d.at || 0]));
    let acc = null;
    if (token()) {
      try {
        acc = me || (await api('/me')).user;
        const sh = await api('/shelf/' + encodeURIComponent(acc.id));
        (sh.deleted || []).forEach((d) => { if (d && d.id) tomb.set(d.id, Math.max(tomb.get(d.id) || 0, +d.at || 0)); });
      } catch (e) {}
    }
    const ps = await photoStore();
    let added = 0, updated = 0;
    for (const r0 of inFile) {
      const r = { ...r0 };
      // копия с другого устройства: оценки становятся твоими, а не чужого профиля, которого здесь нет
      if (u && (!r.author || !people.has(r.author.id))) r.author = { id: u.id, name: u.name, avatar: u.avatar, color: u.color };
      const t = tomb.get(r.id);
      if (t && stampOf(r) <= t) r.updatedAt = new Date(t + 1000).toISOString();
      const i = at.get(r.id);
      if (i != null && stampOf(r) <= stampOf(local[i])) continue;
      // фото из файла — в IndexedDB, в оценке остаётся ссылка (иначе тяжёлые фото не влезут в браузер)
      const d = r.photo && [r.photo.data, r.photo.id].find((x) => typeof x === 'string' && x.startsWith('data:image/'));
      if (d && ps) { const key = ps.keyOf(d); if (await ps.put(key, d)) r.photo = { ref: key, w: r.photo.w || 0, h: r.photo.h || 0 }; }
      if (i == null) { at.set(r.id, local.length); local.push(r); added++; } else { local[i] = r; updated++; }
    }
    const ids = new Set(inFile.map((r) => r.id));
    write('casualhub.deleted.v1', (read('casualhub.deleted.v1') || []).filter((d) => !(d && ids.has(d.id))));
    // категории: добавляются только те, которых нет (по id или названию)
    const fileCats = Array.isArray(data.categories) ? data.categories.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.criteria)) : [];
    const cats = read('ocenshik.cats.v2');
    const have = Array.isArray(cats) ? cats : [];
    const newCats = fileCats.filter((c) => !have.some((x) => x && (x.id === c.id || String(x.name || '').trim().toLowerCase() === c.name.trim().toLowerCase())));
    if (newCats.length) {
      write('ocenshik.cats.v2', [...have, ...newCats].slice(0, 40));
      write('ocenshik.catsDeleted.v1', (read('ocenshik.catsDeleted.v1') || []).filter((d) => !(d && newCats.some((c) => c.id === d.id))));
      if (acc) { const m = read('ocenshik.catsAt.v1') || {}; m[acc.id] = Date.now(); write('ocenshik.catsAt.v1', m); }
    }
    if (added || updated) {
      try { localStorage.setItem('ocenshik.ratings.v2', JSON.stringify(local)); }
      catch (e) { throw new Error('В браузере не хватает места для всех оценок из файла.'); }
    }
    return { added, updated, same: inFile.length - added - updated, cats: newCats.length };
  }

  // ---------- разделы ----------
  // языки — для «Язык сайта» и «Язык писем»: флаг перед названием, название — на самом языке (не переводится)
  const LANGS = [['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English']];
  const langBtns = (attr, cur, off) => LANGS.map(([id, name]) => `<button type="button" ${attr}="${id}" lang="${id}" aria-pressed="${cur === id}"${off ? ' disabled' : ''}><img class="st-flag" src="/art/flag/${id}.svg" width="18" height="12" alt="" decoding="async">${name}</button>`).join('');
  const MAIL_LANG_AUTO = 'Как язык сайта, пока не выберешь другой', MAIL_LANG_PICKED = 'Письма придут на этом языке, даже если сменить язык сайта';
  const R = {};
  R.account = () => {
    const u = user();
    if (!u || !token()) return needAccount('Ник, юзернейм и профиль есть у аккаунта.');
    const img = typeof u.avatar === 'string' && /^(data:image\/|https?:\/\/)/.test(u.avatar);
    const since = me && me.createdAt ? day(me.createdAt, true) : '';
    return grp('', `<div class="st-me"><span class="st-ava" style="${img ? `background-image:url('${esc(u.avatar)}')` : `background-color:${esc(u.color || '#3550E8')}`}">${img ? '' : esc(String(u.name || '?').charAt(0).toUpperCase())}</span>
        <span class="st-t"><b>${esc(u.name)}</b><small>@${esc((me && me.handle) || u.handle || '')}${since ? ` · <span>с нами с ${esc(since)}</span>` : ''}</small></span></div>`)
      + grp('Ник и юзернейм', `<form class="st-form" data-f="names">
          <label class="st-f"><span>Ник</span><input class="st-in" name="name" value="${esc(u.name)}" minlength="2" maxlength="24" required autocomplete="nickname"></label>
          <span class="st-hint">Так тебя видят все. Может совпадать с чужим ником.</span>
          <label class="st-f"><span>Юзернейм</span><span class="st-at"><span>@</span><input class="st-in" name="handle" value="${esc((me && me.handle) || u.handle || '')}" minlength="3" maxlength="21" autocapitalize="none" autocorrect="off" spellcheck="false"></span></label>
          <span class="st-hint">По нему тебя находят друзья и по нему можно войти. Латиница, цифры, «_» и «.».</span>
          <div class="st-acts"><button type="submit" class="st-btn pri">Сохранить</button><span class="st-msg" role="status"></span></div></form>`)
      + grp('Профиль', row({ name: 'Аватар, обложка и виджеты', desc: 'Меняются прямо на странице профиля: нажми «Изменить профиль»', href: '/profile/?edit=1' })
        + row({ name: 'Все мои оценки', desc: 'Список, плитки и тир-лист на отдельной странице', href: '/profile/?all=1' }))
      + grp('', `<div class="st-row"><span class="st-t"><b>Выйти из аккаунта</b><small>Оценки в этом браузере останутся, войти можно в любой момент</small></span><button type="button" class="st-btn" data-do="logout">Выйти</button></div>`);
  };
  R.security = () => {
    if (!user() || !token()) return needAccount('Пароль, почта и устройства есть у аккаунта.');
    const mail = (me && me.email) || user().email || '';
    return grp('Вход', fold({ name: 'Пароль', desc: 'После смены на остальных устройствах нужно будет войти заново', btn: 'Сменить', form: `<form class="st-form" data-f="pass">
          <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
          <label class="st-f"><span>Новый пароль</span><input class="st-in" type="password" name="pass" autocomplete="new-password" minlength="8" required></label>
          <label class="st-f"><span>Новый пароль ещё раз</span><input class="st-in" type="password" name="pass2" autocomplete="new-password" minlength="8" required></label>
          ${codeField()}
          <label class="st-check"><input type="checkbox" data-show> Показать пароли</label>
          <span class="st-hint">От 8 символов и не из самых простых вроде «12345678».</span>
          <div class="st-acts"><button type="submit" class="st-btn pri">Сменить пароль</button><span class="st-msg" role="status"></span></div></form>` })
        + fold({ name: 'Почта', desc: mail ? esc(mail) + (me && me.emailOk ? ' · <span>подтверждена</span>' : mailOn && me ? ' · <span>не подтверждена</span>' : ' · <span>по почте тоже можно войти</span>') : 'Не указана', btn: 'Сменить', form: `<form class="st-form" data-f="mail">
          <label class="st-f"><span>Новая почта</span><input class="st-in" type="email" name="email" autocomplete="email" required placeholder="name@mail.com"></label>
          <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
          ${codeField()}
          <div class="st-acts"><button type="submit" class="st-btn pri">Сменить почту</button><span class="st-msg" role="status"></span></div></form>` })
      + (mail && mailOn && me && !me.emailOk ? `<div class="st-row"><span class="st-t"><b>Подтвердить почту</b><small>Пришлём письмо со ссылкой. С подтверждённой почтой забытый пароль можно сбросить</small></span><button type="button" class="st-btn" data-do="verify-mail">Отправить письмо</button></div>` : ''))
      + grp('Двухфакторная защита', tfaBlock())
      + `<section class="st-grp"><span class="st-lab">Где выполнен вход</span><div class="st-box" id="stDevs"><div class="st-row"><span class="st-t"><small>Загружаю устройства…</small></span></div></div>
          <div class="st-acts"><button type="button" class="st-btn" data-do="others" hidden>Выйти на всех остальных устройствах</button></div></section>`
      + grp('Удаление', fold({ name: 'Удалить аккаунт', desc: 'Навсегда, вместе со всем на сервере', btn: 'Удалить…', bad: true, form: `<form class="st-form" data-f="delete">
          <span class="st-hint">Аккаунт и всё, что лежит на сервере, удалятся сразу и навсегда: оценки в облаке, тир-листы, друзья, комментарии, реакции и сборы лотов. Вернуть нельзя. Оценки в этом браузере останутся гостевыми.</span>
          <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
          <label class="st-f"><span>Впиши свой юзернейм для подтверждения</span><span class="st-at"><span>@</span><input class="st-in" name="confirm" autocapitalize="none" autocorrect="off" spellcheck="false" required></span></label>
          ${codeField()}
          <div class="st-acts"><button type="submit" class="st-btn bad pri">Удалить аккаунт навсегда</button><span class="st-msg" role="status"></span></div></form>` }), 'st-danger');
  };
  // двухфакторная защита: выключена — подключение по QR-коду, включена — запасные коды и выключение
  // с двухфакторной защитой смена почты и пароля просит ещё и код
  function codeField() {
    return me && me.twoFactor ? '<label class="st-f"><span>Код из приложения или запасной</span><input class="st-in" name="code" autocomplete="one-time-code" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="12" required></label>' : '';
  }
  function tfaBlock() {
    if (me && me.twoFactor) {
      return fold({ name: 'Включена', desc: `При входе нужен код из приложения · запасных кодов: ${me.backupLeft}`, btn: 'Настроить', form: `<div class="st-form" data-tfa>
          <form class="st-form" data-f="tfa-codes" style="padding:0">
            <span class="st-hint"><b>Новые запасные коды.</b> Старые перестанут работать. Нужен код из приложения.</span>
            <label class="st-f"><span>Код из приложения</span><input class="st-in" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="6" required></label>
            <div class="st-acts"><button type="submit" class="st-btn">Получить новые коды</button><span class="st-msg" role="status"></span></div></form>
          <form class="st-form" data-f="tfa-free" style="padding:12px 0 0;border-top:1px solid var(--line, #2b2e38)">
            <span class="st-hint"><b>Вход по коду без пароля</b></span>
            <span class="st-hint">Войти можно будет по почте или @юзернейму и коду из приложения, без пароля. Удобнее, но слабее: кто держит телефон с приложением, тот и войдёт</span>
            <span class="st-hint">После 10 неверных кодов подряд вход по коду выключится сам — включишь его снова здесь</span>
            <span class="st-hint">Сменишь пароль — вход по коду тоже выключится</span>
            <span class="st-hint">${me.codeLogin ? 'Сейчас вход по коду включён' : 'Сейчас вход по коду выключен'}</span>
            ${me.codeLogin ? '' : '<label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>'}
            <label class="st-f"><span>Код из приложения</span><input class="st-in" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="12" required></label>
            <div class="st-acts"><button type="submit" class="st-btn${me.codeLogin ? ' bad' : ''}">${me.codeLogin ? 'Выключить вход по коду' : 'Включить вход по коду'}</button><span class="st-msg" role="status"></span></div></form>
          <form class="st-form" data-f="tfa-off" style="padding:12px 0 0;border-top:1px solid var(--line, #2b2e38)">
            <span class="st-hint"><b>Выключить защиту.</b> Входить можно будет снова только по паролю.</span>
            <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
            <label class="st-f"><span>Код из приложения или запасной</span><input class="st-in" name="code" autocomplete="one-time-code" maxlength="12" required></label>
            <div class="st-acts"><button type="submit" class="st-btn bad">Выключить</button><span class="st-msg" role="status"></span></div></form></div>` });
    }
    return fold({ name: 'Выключена', desc: 'Включи: при входе, кроме пароля, понадобится код из приложения на телефоне. Даже узнав пароль, чужой не войдёт', btn: 'Включить', form: `<div class="st-form" data-tfa>
        <span class="st-hint">Нужно приложение-аутентификатор: Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden или любое похожее.</span>
        <div class="st-acts"><button type="button" class="st-btn pri" data-do="tfa-start">Показать QR-код</button><span class="st-msg" role="status"></span></div></div>` });
  }
  const loadQR = () => (window.CasualQR ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = '/qr.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); }));
  // запасные коды показываются один раз: скопировать, скачать файлом
  function showCodes(box, codes) {
    box.innerHTML = `<span class="st-hint"><b>Запасные коды.</b> Сохрани их: каждый работает один раз и выручит, если телефона нет под рукой. Больше их не покажем.</span>
      <div class="st-codes">${codes.map((c) => `<code>${esc(c)}</code>`).join('')}</div>
      <div class="st-acts"><button type="button" class="st-btn" data-do="codes-copy">Скопировать</button><button type="button" class="st-btn" data-do="codes-save">Скачать файлом</button><button type="button" class="st-btn pri" data-do="codes-done">Готово, сохранил</button></div>`;
    box.dataset.codes = codes.join('\n');
  }

  R.privacy = () => {
    const acc = user() && token();
    return (acc ? grp('Друзья', toggle({ name: 'Показывать друзьям, что я в сети', desc: 'Зелёная точка у тебя в списке друзей. Выключишь — друзья не увидят, когда ты на сайте', attr: 'data-online', on: !(me && me.hideOnline) })) : needAccount('Друзья и «в сети» есть у аккаунта.'))
      + grp('Оценки и тир-листы', row({ name: 'Кто видит оценки', desc: 'У каждой оценки свой выбор в форме: все, друзья или только я. Всем сразу — кнопкой «Приватность» в рейтинге Мнения', href: '/opinion/#rating' })
        + row({ name: 'Кто видит тир-листы', desc: 'Выбирается в редакторе тир-листа под кнопками', href: '/tierlist/' }));
  };
  // размер интерфейса (/util.js, CasualUtil.size): «−», выбранный размер (нажатие возвращает 100 %) и «+».
  // Крупный размер, с которым странице осталось бы меньше 320 px ширины, не ставится: «+» гаснет, под названием — почему
  const sizeRow = () => {
    const sz = window.CasualUtil.size;
    if (!sz) return '';
    if (!sz.ok()) return row({ name: 'Размер интерфейса', desc: 'В этом браузере размер сайта меняется масштабом самого браузера: Ctrl (на Mac — ⌘) и «+» или «−»', attr: 'data-size-row' });
    const cur = sz.stored(), now = sz.get(), i = sz.list.indexOf(cur), smaller = sz.list[i - 1], bigger = sz.list[i + 1];
    const room = !!bigger && sz.fits(bigger);
    const desc = now !== cur ? `Выбрано ${cur}%, но на таком узком экране помещается только ${now}%`
      : bigger && !room ? 'Крупнее на этом экране не поместится' : 'Весь сайт крупнее или мельче: текст, кнопки и окна. Запоминается в этом браузере';
    return `<div class="st-row" data-size-row><span class="st-t"><b>Размер интерфейса</b><small>${esc(desc)}</small></span><span class="st-seg st-size" role="group" aria-label="Размер интерфейса"><button type="button" data-size="${smaller || ''}" aria-label="Мельче"${smaller ? '' : ' disabled'}>−</button><button type="button" data-size="100" data-size-cur title="Вернуть обычный размер" aria-pressed="${cur === 100}">${cur}%</button><button type="button" data-size="${bigger || ''}" aria-label="Крупнее"${room ? '' : ' disabled'}>+</button></span></div>`;
  };
  // перерисовать строку размера на месте (после нажатия, смены в другой вкладке или когда окно сузили); keep — какой кнопке вернуть фокус
  function paintSize(keep) {
    const old = box && box.querySelector('[data-size-row]');
    if (!old) return;
    old.insertAdjacentHTML('afterend', sizeRow());
    const fresh = old.nextElementSibling;
    old.remove();
    if (keep == null || !fresh) return;
    const bs = fresh.querySelectorAll('[data-size]');
    const b = bs[keep] && !bs[keep].disabled ? bs[keep] : bs[1];
    if (b) b.focus({ preventScroll: true });
  }
  document.addEventListener('casualhub:size', () => paintSize());
  R.look = () => {
    const curTheme = window.CasualThemes ? window.CasualThemes.current() : 'auto';
    const list = (window.CasualThemes && window.CasualThemes.list) || [];
    const lang = (window.CasualLang && window.CasualLang.lang) || 'ru';
    const ui = window.CasualThemes && window.CasualThemes.ui; // вид интерфейса: «Обычный», «Казуальный», «Пиксель»…
    return grp('Тема', `<div class="st-themes">${list.map((t) => {
        const p = t.prev, bg = t.id === 'auto' ? `linear-gradient(135deg, ${p.bg} 50%, ${p.panel} 50%)` : p.bg;
        return `<button type="button" class="st-th" data-st-theme="${esc(t.id)}" aria-pressed="${t.id === curTheme}"><i style="--pb:${bg};--pp:${t.id === 'auto' ? '#FFFFFF' : p.panel};--pa:${p.accent}"></i>${esc(t.name)}</button>`;
      }).join('')}</div>`)
      + (ui ? grp('Вид интерфейса', `<div class="st-uis">${ui.list.map((x) => `<button type="button" class="st-ui" data-st-ui="${esc(x.id)}" aria-pressed="${x.id === ui.current()}"><i class="st-pv" data-pv="${esc(x.id)}" aria-hidden="true"><b>Аа</b><s></s><u></u></i><span><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></span></button>`).join('')}</div>`) : '')
      + (window.CasualUtil.size ? grp('Размер', sizeRow()) : '')
      + (window.CasualUtil.art ? grp('Графика', toggle({ name: 'Старая графика', desc: 'Котик Васян, значки и спрайты игр — как раньше, пиксельные. Страница перезагрузится', attr: 'data-art-old', on: window.CasualUtil.art.old })) : '')
      // снег — только в новогодние дни (util.js → CasualUtil.snow, рисует snow.js)
      + (window.CasualUtil.snow && window.CasualUtil.snow.season() ? grp('Снег', toggle({ name: 'Снег на страницах', desc: window.CasualUtil.snow.calm() ? 'Не идёт: в системе включено «уменьшить движение»' : 'Новогодний, до 10 января', attr: 'data-snow', on: window.CasualUtil.snow.on() })) : '')
      // выбор скинов Васяна рисует сам vasyan.js в [data-vasyan-skins]
      + (window.CasualVasyan && window.CasualVasyan.own() ? grp('Котик Васян', toggle({ name: 'Котик Васян на сайте', desc: 'Гуляет по сайту: его можно погладить, миску — наполнить и перетащить, а лоток — убрать', attr: 'data-vasyan', on: window.CasualVasyan.on() }) + '<div data-vasyan-skins></div>') : '')
      + grp('Язык', `<div class="st-row st-langrow"><span class="st-t"><b>Язык сайта</b><small>Страница перезагрузится</small></span><span class="st-seg st-lang" role="group" aria-label="Язык сайта">${langBtns('data-lang', lang)}</span></div>`);
  };
  // «Импорт из Steam» — только если на сайте есть ключ Steam (loadSteamRow после отрисовки раздела)
  R.data = () => grp('Импорт', row({ name: 'Импорт из Letterboxd', desc: 'Перенести оценки фильмов из архива Letterboxd', href: '/opinion/#letterboxd', attr: 'data-lb-open data-close' })
      + row({ name: 'Импорт из Steam', desc: 'Перенести игры из своего профиля Steam: с баллом или в «В планах»', href: '/opinion/#steam', attr: 'data-sm-open data-close data-sm-row hidden' }))
    + grp('Обложки и названия', row({ name: 'Обновить обложки и названия', desc: 'Подтянуть к сохранённым оценкам обложки, русские названия, год и жанры', href: '/opinion/#refresh', attr: 'data-refresh-open data-close' }))
    + grp('Копия', `<div class="st-row"><span class="st-t"><b>Скачать копию</b><small>Оценки, категории, фото и журнал из этого браузера в одном файле</small></span><button type="button" class="st-btn" data-do="backup">Скачать</button></div>
        <div class="st-row"><span class="st-t"><b>Восстановить из копии</b><small>Каких оценок нет — добавит, более старые обновит, остальные не тронет. Подходит и копия из профиля в Мнении</small></span><label class="st-btn">Выбрать файл<input type="file" accept=".json,application/json" data-restore hidden></label></div>`);
  R.general = () => {
    const ex = (() => { try { return localStorage.getItem('casualhub.examples.v1') !== '0'; } catch (e) { return true; } })();
    const nsfw = window.CasualUtil.nsfw;
    return grp('Контент 18+', toggle({ name: 'Показывать обложки 18+', desc: 'Обложки из категории «Хентай» — без размытия. Выключено — они размыты, а подсказка при наведении объясняет почему. Только в этом браузере', attr: 'data-nsfw-set', on: nsfw.on() }))
      + grp('Примеры', toggle({ name: 'Показывать примеры', desc: 'Пример топа на главной и участники в пустом Колесе. Выключишь — они уберутся и больше не появятся', attr: 'data-examples', on: ex }))
      // письма об обновлениях (functions/_lib/mailout.js): состояние приходит с сервера — loadMailPrefs() после отрисовки
      + (user() && token() ? grp('Письма', toggle({ name: 'Письма об обновлениях', desc: 'Когда на сайте выходит что-то новое — короткое письмо на подтверждённую почту. Отписаться можно и из самого письма', attr: 'data-mailnews disabled', on: false })
        // язык писем (mail_prefs.lang_pick): пока не выбран — как язык сайта; кнопки оживит loadMailPrefs()
        + `<div class="st-row st-langrow"><span class="st-t"><b>Язык писем</b><small data-maillang-note>${MAIL_LANG_AUTO}</small></span><span class="st-seg st-lang" role="group" aria-label="Язык писем">${langBtns('data-maillang', '', true)}</span></div>`)
        // уведомления в Telegram (functions/_lib/tg.js): группа появится, только если бот на сайте подключён — loadTg()
        + '<div data-tg-grp hidden></div>' : '')
      + grp('Подсказки', `<div class="st-row"><span class="st-t"><b>Показать подсказки снова</b><small>Окно «Впервые тут?» снова откроется на каждой странице при следующем заходе</small></span><button type="button" class="st-btn" data-do="howto">Показать</button></div>`
        + toggle({ name: 'Круглая кнопка помощи в углу', desc: 'Появляется внизу справа, когда шапка уехала вверх. «Помощь» в меню и клавиша «?» остаются', attr: 'data-howtofab', on: (() => { try { return localStorage.getItem('casualhub.howto.fab') !== '0'; } catch (e) { return true; } })() }));
  };

  async function loadDevices() {
    const boxD = $('#stDevs');
    if (!boxD) return;
    try {
      const { sessions } = await api('/sessions');
      if (!$('#stDevs')) return;
      boxD.innerHTML = sessions.map((s) => {
        const where = [s.current ? 'сейчас здесь' : s.seen ? 'заходил ' + ago(s.seen) : '', country(s.country), s.created ? 'вход ' + day(s.created) : ''].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ');
        const phone = /iPhone|Android/.test(s.ua);
        return `<div class="st-dev"><span class="st-ni" aria-hidden="true">${phone ? I('<rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M11 18h2"/>') : I('<rect x="3" y="4.5" width="18" height="12" rx="1.8"/><path d="M8 20h8M12 16.5V20"/>')}</span>
          <span class="st-t"><b>${esc(s.ua || 'Устройство')}${s.current ? '<span class="st-tag">Это устройство</span>' : ''}</b><small>${where || 'вход был раньше, чем сайт начал запоминать устройства'}</small></span>
          ${s.current ? '' : `<button type="button" class="st-btn" data-end="${esc(s.id)}">Выйти</button>`}</div>`;
      }).join('') || '<div class="st-row"><span class="st-t"><small>Нет активных входов.</small></span></div>';
      const others = $('[data-do="others"]');
      if (others) others.hidden = !sessions.some((s) => !s.current);
    } catch (e) {
      boxD.innerHTML = `<div class="st-row"><span class="st-t"><small>${esc(e.message)}</small></span></div>`;
    }
  }

  function show(id, fromList) {
    cur = SECTIONS.some((s) => s.id === id) ? id : 'account';
    const s = SECTIONS.find((x) => x.id === cur);
    box.querySelectorAll('.st-nb').forEach((b) => b.setAttribute('aria-current', b.dataset.sec === cur ? 'page' : 'false'));
    $('.st-head h3').textContent = s.name;
    $('.st-body').innerHTML = R[cur]();
    $('.st-body').scrollTop = 0;
    card.dataset.view = 'sec';
    if (cur === 'security') loadDevices();
    if (cur === 'general') { loadMailPrefs(); loadTg(); }
    if (cur === 'data' && token()) api('/steam/on').then((d) => { const r = $('[data-sm-row]'); if (r && d && d.on) r.hidden = false; }).catch(() => {});
    if (fromList && narrow()) $('.st-back').focus({ preventScroll: true });
  }
  // «Письма об обновлениях»: включён ли, и можно ли вообще (почта подтверждена)
  async function loadMailPrefs() {
    const t = $('[data-mailnews]');
    if (!t) return;
    try {
      const p = await api('/mail/prefs');
      if (!t.isConnected) return;
      t.checked = !!p.news;
      t.disabled = !p.verified;
      if (!p.verified) { const d = t.closest('.st-row') && t.closest('.st-row').querySelector('small'); if (d) d.textContent = 'Письма приходят только на подтверждённую почту. Подтверди её в разделе «Безопасность».'; }
      paintMailLang(p);
    } catch (e) { /* сервер без рассылки или нет связи: переключатель так и остаётся выключенным */ }
  }
  // «Telegram»: группа есть, только если бот на сайте подключён (/tg/me → on). Не привязан — «Подключить»: ссылка на бота
  // с одноразовым кодом, «Старт» в Telegram привяжет чат; пока ждём — спрашиваем сервер раз в 3 секунды (до 3 минут).
  // Привязан — что присылать и «Отключить»
  const TG_KINDS = [['friend', 'Заявки в друзья', 'Кто хочет добавить и кто принял заявку'], ['react', 'Реакции', 'На твои оценки и тир-листы'], ['comment', 'Комментарии', 'Под твоими оценками и на стене'], ['poke', 'Тычки', 'Друг зовёт вернуться'], ['dust', 'Пыль на профиле', 'Когда давно не заходишь'], ['streak', 'Серия сгорает', 'Вечером, если ничего не сделано'], ['seal', 'Конверты', 'Скоро вскроются сами'], ['quests', 'Задания дня', 'Если остались невыполненные'], ['login', 'Вход в аккаунт', 'Когда кто-то входит под твоим именем']];
  let tgPoll = 0;
  function paintTg(s, waiting) {
    const g = $('[data-tg-grp]');
    if (!g) return;
    g.hidden = false;
    g.innerHTML = grp('Telegram', s.linked
      ? TG_KINDS.map(([k, n, d]) => toggle({ name: n, desc: d, attr: `data-tg-kind="${k}"`, on: s.prefs[k] })).join('')
        + `<div class="st-row"><span class="st-t"><b>Бот @${esc(s.bot)}</b><small>Сообщения приходят от него. Отключить можно и командой /stop в боте</small></span><button type="button" class="st-btn" data-tg="unlink">Отключить</button></div>`
      : waiting
        ? '<div class="st-row"><span class="st-t"><b>Уведомления в Telegram</b><small>Открой бота и нажми «Старт» — подключится сразу</small></span><button type="button" class="st-btn" data-tg="reopen">Открыть ещё раз</button></div>'
        : fold({ name: 'Уведомления в Telegram', desc: 'Заявки в друзья, реакции и комментарии — сообщением от бота, даже когда сайт закрыт', btn: 'Подключить', form: `<form class="st-form" data-f="tg">
          <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
          <div class="st-acts"><button type="submit" class="st-btn pri">Подключить</button><span class="st-msg" role="status"></span></div></form>` }));
  }
  async function loadTg(waiting) {
    if (!$('[data-tg-grp]')) return;
    let s;
    try { s = await api('/tg/me'); } catch (e) { return; }
    if (!s.on || !$('[data-tg-grp]')) return;
    paintTg(s, waiting && !s.linked);
    return s;
  }
  let tgUrl = '';
  // привязка просит текущий пароль; ошибку показывает форма
  async function tgLink(password) {
    const r = await api('/tg/link', 'POST', { password });
    tgUrl = r.url;
    window.open(r.url, '_blank', 'noopener');
    clearInterval(tgPoll);
    const t0 = Date.now();
    await loadTg(true);
    tgPoll = setInterval(async () => {
      const s = await loadTg(Date.now() - t0 < 180e3);
      if (!$('[data-tg-grp]') || (s && s.linked) || Date.now() - t0 > 180e3) { clearInterval(tgPoll); if (s && s.linked) toast('Telegram подключён'); }
    }, 3000);
  }
  // «Язык писем»: на каком языке письма придут (lang) и выбран ли он здесь (pick) или взят с языка сайта
  function paintMailLang(p) {
    $$('[data-maillang]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.maillang === p.lang)); b.disabled = !p.verified; });
    const n = $('[data-maillang-note]');
    if (n) n.textContent = p.pick ? MAIL_LANG_PICKED : MAIL_LANG_AUTO;
  }

  function build() {
    if (!document.getElementById('stCss')) { const st = document.createElement('style'); st.id = 'stCss'; st.textContent = STYLE; document.head.appendChild(st); }
    box = document.createElement('div');
    box.className = 'st-sheet';
    box.hidden = true;
    box.innerHTML = `<div class="st-card" role="dialog" aria-modal="true" aria-labelledby="stTitle" data-view="sec">
      <nav class="st-nav" aria-label="Разделы настроек"><h2 id="stTitle">Настройки<button type="button" class="st-x st-nav-x" data-close aria-label="Закрыть">✕</button></h2>
        ${SECTIONS.map((s) => `<button type="button" class="st-nb" data-sec="${s.id}"><span class="st-ni">${s.icon}</span><span class="st-nt">${esc(s.name)}<small>${esc(s.desc)}</small></span><span class="st-ngo" aria-hidden="true">›</span></button>`).join('')}</nav>
      <div class="st-main"><div class="st-head"><button type="button" class="st-back" data-back>‹ Назад</button><h3></h3><button type="button" class="st-x" data-close aria-label="Закрыть">✕</button></div><div class="st-body"></div></div>
      <div class="st-toast" role="status" aria-live="polite"></div></div>`;
    document.body.appendChild(box);
    card = $('.st-card');

    box.addEventListener('click', async (e) => {
      if (e.target === box || e.target.closest('[data-close]')) { close(); return; }
      const nb = e.target.closest('.st-nb');
      if (nb) { show(nb.dataset.sec, true); return; }
      if (e.target.closest('[data-back]')) { card.dataset.view = 'list'; const b = box.querySelector(`.st-nb[data-sec="${cur}"]`); if (b) b.focus({ preventScroll: true }); return; }
      // Telegram: подключить (ссылка на бота) или отключить
      const tg = e.target.closest('[data-tg]');
      if (tg) {
        if (tg.dataset.tg === 'reopen') { window.open(tgUrl, '_blank', 'noopener'); return; }
        tg.disabled = true;
        try { await api('/tg/unlink', 'POST', {}); clearInterval(tgPoll); await loadTg(); toast('Telegram отключён'); } catch (er) { tg.disabled = false; toast(er.message); }
        return;
      }
      // свой атрибут: data-theme стоит и на <html>, closest нашёл бы его при любом нажатии в окне
      const th = e.target.closest('[data-st-theme]');
      if (th) {
        // тема ставится и запоминается для всех страниц (/themes.js), новая расходится кругом от нажатой карточки
        if (window.CasualThemes) window.CasualThemes.apply(th.dataset.stTheme, true, th);
        box.querySelectorAll('[data-st-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b === th)));
        return;
      }
      // вид интерфейса ставится и запоминается для всех страниц (/themes.js), без перезагрузки
      const uib = e.target.closest('[data-st-ui]');
      if (uib) {
        if (window.CasualThemes && window.CasualThemes.ui) window.CasualThemes.ui.apply(uib.dataset.stUi, true);
        box.querySelectorAll('[data-st-ui]').forEach((b) => b.setAttribute('aria-pressed', String(b === uib)));
        return;
      }
      // размер интерфейса ставится и запоминается в этом браузере (/util.js), без перезагрузки
      const szb = e.target.closest('[data-size]');
      if (szb) {
        const v = +szb.dataset.size, at = [...szb.parentElement.children].indexOf(szb);
        if (v && !szb.disabled) { window.CasualUtil.size.apply(v, true); paintSize(at); }
        return;
      }
      const lang = e.target.closest('[data-lang]');
      if (lang && window.CasualLang && lang.getAttribute('aria-pressed') !== 'true') { window.CasualLang.set(lang.dataset.lang); return; }
      // язык писем: нажатие закрепляет его, даже если он уже совпадал с языком сайта
      const ml = e.target.closest('[data-maillang]');
      if (ml && !ml.disabled) {
        const btns = $$('[data-maillang]');
        btns.forEach((b) => { b.disabled = true; });
        try {
          const r = await api('/mail/prefs', 'PUT', { lang: ml.dataset.maillang });
          paintMailLang(r);
          toast({ ru: 'Письма об обновлениях будут приходить по-русски', uk: 'Письма об обновлениях будут приходить по-украински', en: 'Письма об обновлениях будут приходить по-английски' }[r.lang]);
        } catch (er) { btns.forEach((b) => { b.disabled = false; }); toast(er.message); }
        return;
      }
      const end = e.target.closest('[data-end]');
      if (end) {
        end.disabled = true;
        try { await api('/sessions/' + end.dataset.end, 'DELETE'); toast('Вышли на этом устройстве'); loadDevices(); }
        catch (er) { end.disabled = false; toast(er.message); }
        return;
      }
      const act = e.target.closest('[data-do]');
      if (!act) return;
      const what = act.dataset.do;
      if (what === 'others') {
        // второе нажатие подтверждает
        if (!act.dataset.armed) { act.dataset.armed = '1'; act.textContent = 'Точно выйти везде, кроме этого?'; setTimeout(() => { if (act.isConnected) { delete act.dataset.armed; act.textContent = 'Выйти на всех остальных устройствах'; } }, 4000); return; }
        act.disabled = true;
        try { const r = await api('/sessions/others', 'POST'); toast(r.n ? `Вышли на других устройствах: ${r.n}` : 'Других входов не было'); loadDevices(); }
        catch (er) { toast(er.message); }
        act.disabled = false; delete act.dataset.armed; act.textContent = 'Выйти на всех остальных устройствах';
      } else if (what === 'logout') {
        // в Мнении выход знает сама страница (локальный профиль и синхронизация), на других — то же самое здесь
        if (typeof window.logoutUser === 'function') { await window.logoutUser(); close(); return; }
        try { await api('/logout', 'POST'); } catch (er) {}
        forgetAccount();
        location.reload();
      } else if (what === 'backup') {
        act.disabled = true;
        try {
          const data = await makeBackup();
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
          a.download = `casualhub-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          toast(`В копии оценок: ${data.ratings.length}`);
        } catch (er) { toast('Не получилось собрать копию'); }
        act.disabled = false;
      } else if (what === 'tfa-start') {
        const boxT = act.closest('[data-tfa]');
        act.disabled = true;
        try {
          const [r] = await Promise.all([api('/2fa/start', 'POST'), loadQR()]);
          const key = r.secret.replace(/(.{4})/g, '$1 ').trim();
          boxT.innerHTML = `<span class="st-hint"><b>1.</b> Отсканируй QR-код приложением-аутентификатором${narrow() ? ' или нажми «Открыть в приложении»' : ''}.</span>
            <div class="st-qr">${window.CasualQR.svg(r.uri, 176)}<span class="st-t"><small>Не получается отсканировать? Добавь вручную по ключу:</small><span class="st-key">${esc(key)}</span>${narrow() ? `<a class="st-btn" href="${esc(r.uri)}" style="justify-self:start;margin-top:6px">Открыть в приложении</a>` : ''}</span></div>
            <form class="st-form" data-f="tfa-on" style="padding:0"><span class="st-hint"><b>2.</b> Впиши текущий пароль и 6 цифр, которые показывает приложение для «CasualHub».</span>
              <label class="st-f"><span>Текущий пароль</span><input class="st-in" type="password" name="current" autocomplete="current-password" required></label>
              <label class="st-f"><span>Код из приложения</span><input class="st-in" name="code" autocomplete="one-time-code" inputmode="numeric" maxlength="6" required></label>
              <div class="st-acts"><button type="submit" class="st-btn pri">Включить защиту</button><span class="st-msg" role="status"></span></div></form>`;
          const i = boxT.querySelector('input[name="code"]'); if (i && !narrow()) i.focus();
        } catch (er) { act.disabled = false; msg(boxT, er.message, 'bad'); }
      } else if (what === 'codes-copy') {
        const codes = act.closest('[data-codes]').dataset.codes;
        try { await navigator.clipboard.writeText(codes); toast('Коды скопированы'); } catch (er) { toast('Не получилось скопировать: выдели коды вручную'); }
      } else if (what === 'codes-save') {
        const codes = act.closest('[data-codes]').dataset.codes;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([`Казуал Хаб — запасные коды для входа (@${(me && me.handle) || ''})\nКаждый код работает один раз.\n\n${codes}\n`], { type: 'text/plain' }));
        a.download = 'casualhub-backup-codes.txt';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } else if (what === 'codes-done') {
        show('security');
      } else if (what === 'verify-mail') {
        act.disabled = true;
        try { await api('/email/verify-send', 'POST'); act.textContent = 'Письмо отправлено'; toast('Письмо отправлено: открой ссылку из него'); }
        catch (er) { act.disabled = false; toast(er.message); }
      } else if (what === 'howto') {
        try { localStorage.removeItem('casualhub.howto.v1'); } catch (er) {}
        toast('Подсказки покажутся при следующем заходе на страницы');
      }
    });

    box.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!d.matches || !d.matches('.st-fold') || !d.open) return;
      box.querySelectorAll('.st-fold[open]').forEach((x) => { if (x !== d) x.open = false; });
      const i = d.querySelector('input'); if (i && !narrow()) i.focus({ preventScroll: true });
    }, true);

    box.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.matches('[data-show]')) { t.closest('form').querySelectorAll('input[type="password"], input[data-pw]').forEach((i) => { i.type = t.checked ? 'text' : 'password'; i.dataset.pw = '1'; }); return; }
      if (t.matches('[data-restore]')) {
        const f = t.files && t.files[0];
        t.value = '';
        if (!f) return;
        try {
          const r = await restoreFrom(f);
          if (!r.added && !r.updated && !r.cats) { toast(`Всё из файла уже есть: ${r.same}`); return; }
          toast(`Добавлено: ${r.added}, обновлено: ${r.updated}`);
          // Мнение перечитает оценки и отправит их в аккаунт
          setTimeout(() => { if (/^\/opinion\/?$/.test(location.pathname)) { location.hash = 'rating'; location.reload(); } else location.href = '/opinion/#rating'; }, 1200);
        } catch (er) { toast(er.message); }
        return;
      }
      // 18+: включить можно только подтвердив возраст; выключается без вопросов
      if (t.matches('[data-nsfw-set]')) {
        const T = (x) => (window.CasualLang && window.CasualLang.t ? window.CasualLang.t(x) : x);
        if (t.checked && !confirm(T('Обложки 18+ будут видны без размытия. Тебе есть 18 лет?'))) { t.checked = false; return; }
        window.CasualUtil.nsfw.set(t.checked);
        return;
      }
      if (t.matches('[data-examples]')) {
        try { localStorage.setItem('casualhub.examples.v1', t.checked ? '1' : '0'); } catch (er) {}
        window.dispatchEvent(new CustomEvent('casualhub:examples', { detail: t.checked }));
        return;
      }
      if (t.matches('[data-mailnews]')) {
        t.disabled = true;
        try { const r = await api('/mail/prefs', 'PUT', { news: t.checked }); t.checked = !!r.news; toast(t.checked ? 'Письма об обновлениях будут приходить' : 'Письма об обновлениях больше не придут'); }
        catch (er) { t.checked = !t.checked; toast(er.message); }
        t.disabled = false;
        return;
      }
      if (t.matches('[data-online]')) {
        t.disabled = true;
        try { me = (await api('/account', 'PUT', { hideOnline: !t.checked })).user || me; toast(t.checked ? 'Друзья видят, когда ты в сети' : 'Друзья больше не видят, когда ты в сети'); }
        catch (er) { t.checked = !t.checked; toast(er.message); }
        t.disabled = false;
      }
      if (t.matches('[data-tg-kind]')) {
        t.disabled = true;
        try { await api('/tg/prefs', 'PUT', { [t.dataset.tgKind]: t.checked }); } catch (er) { t.checked = !t.checked; toast(er.message); }
        t.disabled = false;
      }
      if (t.matches('[data-howtofab]')) {
        try { localStorage.setItem('casualhub.howto.fab', t.checked ? '1' : '0'); } catch (er) {}
        document.dispatchEvent(new CustomEvent('casualhub:howto-fab'));
        toast(t.checked ? 'Кнопка помощи в углу включена' : 'Кнопка помощи в углу выключена');
      }
      if (t.matches('[data-art-old]')) window.CasualUtil.art.set(t.checked);
      if (t.matches('[data-snow]')) { window.CasualUtil.snow.set(t.checked); toast(t.checked ? 'Снег пошёл' : 'Снег выключен'); }
      // «Казуальный вид» (data-unslop) переключает themes.js сам, «Котика Васяна» (data-vasyan) — vasyan.js
    });

    box.addEventListener('submit', async (e) => {
      const f = e.target.closest('form[data-f]');
      if (!f) return;
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const btn = f.querySelector('[type="submit"]');
      msg(f, '');
      try {
        if (f.dataset.f === 'names') {
          const name = String(v.name || '').trim().replace(/\s+/g, ' '), handle = String(v.handle || '').trim().replace(/^@+/, '').toLowerCase();
          if (name.length < 2) throw new Error('Ник: минимум 2 символа.');
          btn.disabled = true;
          me = (await api('/account', 'PUT', { username: name, handle })).user;
          patchLocal({ name: me.username, handle: me.handle });
          msg(f, 'Сохранено', 'ok');
          $('.st-me .st-t b').textContent = me.username;
        } else if (f.dataset.f === 'pass') {
          if (String(v.pass).length < 8) throw new Error('Новый пароль: от 8 символов.');
          if (v.pass !== v.pass2) throw new Error('Новые пароли не совпадают.');
          btn.disabled = true;
          me = (await api('/account', 'PUT', { password: v.pass, current: v.current, code: v.code })).user;
          f.reset();
          msg(f, 'Пароль сменён. На остальных устройствах нужно войти заново.', 'ok');
          loadDevices();
        } else if (f.dataset.f === 'mail') {
          const em = String(v.email || '').trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) throw new Error('Нужна почта, например name@mail.com.');
          btn.disabled = true;
          me = (await api('/account', 'PUT', { email: em, current: v.current, code: v.code })).user;
          patchLocal({ email: me.email });
          show('security');
          toast('Почта сменена');
          return;
        } else if (f.dataset.f === 'tfa-on') {
          btn.disabled = true;
          const r = await api('/2fa/enable', 'POST', { code: v.code, password: v.current });
          me = r.user;
          showCodes(f.closest('[data-tfa]'), r.codes);
          toast('Двухфакторная защита включена');
          return;
        } else if (f.dataset.f === 'tfa-codes') {
          btn.disabled = true;
          const r = await api('/2fa/codes', 'POST', { code: v.code });
          me = r.user;
          showCodes(f.closest('[data-tfa]'), r.codes);
          return;
        } else if (f.dataset.f === 'tfa-free') {
          // вход по коду из приложения без пароля (qr-login.js в окне входа): включает и выключает сам человек
          btn.disabled = true;
          const on = !(me && me.codeLogin);
          me = (await api('/2fa/free', 'POST', on ? { on, code: v.code, password: v.current } : { on, code: v.code })).user;
          show('security');
          toast(on ? 'Вход по коду включён' : 'Вход по коду выключен');
          return;
        } else if (f.dataset.f === 'tfa-off') {
          btn.disabled = true;
          me = (await api('/2fa/disable', 'POST', { password: v.current, code: v.code })).user;
          show('security');
          toast('Двухфакторная защита выключена');
          return;
        } else if (f.dataset.f === 'tg') {
          btn.disabled = true;
          await tgLink(v.current);
          return;
        } else if (f.dataset.f === 'delete') {
          btn.disabled = true;
          await api('/account/delete', 'POST', { password: v.current, confirm: v.confirm, code: v.code });
          forgetAccount();
          location.href = '/';
          return;
        }
      } catch (er) {
        msg(f, er.message, 'bad');
      }
      if (btn) btn.disabled = false;
    });

    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) close(); });
  }

  let lastFocus = null;
  async function open(section) {
    if (!box) build();
    lastFocus = document.activeElement;
    box.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    if (narrow() && !section) { show(cur); card.dataset.view = 'list'; box.querySelector('.st-nb').focus({ preventScroll: true }); }
    else { show(section || cur); $('.st-x[data-close]:not(.st-nav-x)').focus({ preventScroll: true }); }
    // свежие данные аккаунта: почта, дата регистрации, «в сети»
    if (token()) {
      try {
        me = (await api('/me')).user;
        // перерисовываем раздел с новыми данными, если человек ещё ничего в нём не начал вводить
        if (!box.hidden && ['account', 'security', 'privacy'].includes(cur) && !box.querySelector('.st-body :focus')) { const v = card.dataset.view; show(cur); card.dataset.view = v; }
      } catch (e) {}
    }
  }
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true;
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  window.CasualSettings = { open, close };
})();
