// Казуал Хаб: страница отзыва по ссылке /r/<код>.
// Собирается на сервере и не содержит ни одного скрипта: весь текст экранируется, а заголовок CSP
// запрещает странице выполнять любой код. Поэтому даже если в оценке окажется что-то вредное,
// оно покажется просто текстом. Ссылку создаёт хозяин оценки в Мнении (POST /api/share) или тир-листа (POST /api/tierlist-share).
import { cleanRating, readShelf, SAFE_URL, MUSIC_LINK_RE } from '../_lib/shelf.js';
import { sharedCollection } from '../_lib/collections.js';

const SHARE_RE = /^[A-Za-z0-9]{12}$/;
// язык страницы: тот, что человек выбрал на сайте (кука ставится в i18n.js)
const TEXT = {
  ru: {
    html: 'ru', locale: 'ru-RU', verdicts: ['Ужас', 'Провал', 'Плохо', 'Слабо', 'Средне', 'Нормально', 'Неплохо', 'Хорошо', 'Отлично', 'Шедевр'], notRated: 'Без оценки', notRatedLow: 'без оценки',
    tierBy: 'Тир-лист от', tierSite: 'Тир-листы Казуала', tierUntitled: 'Без названия', tierPool: 'Не разложено', tierMake: 'Собрать свой тир-лист', tierFoot: 'Тир-лист открыт по ссылке. Свои можно собирать в Тир-листах Казуала, это бесплатно.', close: 'Закрыть', tierGoneTitle: 'Тир-лист недоступен', tierGone: 'Владелец закрыл ссылку или удалил тир-лист.', tierOpen: 'Открыть Тир-листы',
    site: 'Казуал Хаб', opinion: 'Мнение Казуала', outOf: 'из 10', ratingBy: 'оценка от', ratingByCap: 'Оценка от', fav: '★ В избранном', crit: 'Критерии', listen: '🎧 Слушать', pros: '➕ Плюсы', cons: '➖ Минусы', notes: 'Заметки',
    rate: 'Оценить что-нибудь своё', listBy: 'Подборка от', listFork: 'Забрать себе', listEmpty: 'В этой подборке пока нечего показать.', listFoot: 'Эта подборка открыта по ссылке. Свою можно собрать в Мнении Казуала, это бесплатно.',
    foot: 'Отзыв открыт по ссылке. Свои оценки можно вести в Мнении Казуала, это бесплатно.', goneTitle: 'Ссылка недоступна', gone: 'Хозяин закрыл ссылку или удалил то, что она открывала.', open: 'Открыть Мнение Казуала', home: 'На главную', wait: 'Слишком много запросов, подожди минуту.',
  },
  uk: {
    html: 'uk', locale: 'uk-UA', verdicts: ['Жах', 'Провал', 'Погано', 'Слабко', 'Середньо', 'Нормально', 'Непогано', 'Добре', 'Чудово', 'Шедевр'], notRated: 'Без оцінки', notRatedLow: 'без оцінки',
    tierBy: 'Тір-ліст від', tierSite: 'Тір-лісти Казуала', tierUntitled: 'Без назви', tierPool: 'Не розкладено', tierMake: 'Зібрати свій тір-ліст', tierFoot: 'Тір-ліст відкрито за посиланням. Свої можна збирати в Тір-лістах Казуала, це безкоштовно.', close: 'Закрити', tierGoneTitle: 'Тір-ліст недоступний', tierGone: 'Власник закрив посилання або видалив тір-ліст.', tierOpen: 'Відкрити Тір-лісти',
    site: 'Казуал Хаб', opinion: 'Думка Казуала', outOf: 'з 10', ratingBy: 'оцінка від', ratingByCap: 'Оцінка від', fav: '★ В обраному', crit: 'Критерії', listen: '🎧 Слухати', pros: '➕ Плюси', cons: '➖ Мінуси', notes: 'Нотатки',
    rate: 'Оцінити щось своє', listBy: 'Добірка від', listFork: 'Забрати собі', listEmpty: 'У цій добірці поки нічого показати.', listFoot: 'Ця добірка відкрита за посиланням. Свою можна зібрати в Думці Казуала, це безкоштовно.',
    foot: 'Відгук відкрито за посиланням. Свої оцінки можна вести в Думці Казуала, це безкоштовно.', goneTitle: 'Посилання недоступне', gone: 'Власник закрив посилання або видалив те, що воно відкривало.', open: 'Відкрити Думку Казуала', home: 'На головну', wait: 'Забагато запитів, зачекай хвилину.',
  },
  en: {
    html: 'en', locale: 'en-GB', verdicts: ['Awful', 'Flop', 'Bad', 'Weak', 'Average', 'Okay', 'Not bad', 'Good', 'Great', 'Masterpiece'], notRated: 'Not rated', notRatedLow: 'not rated',
    tierBy: 'Tier list by', tierSite: 'Casual Tier Lists', tierUntitled: 'Untitled', tierPool: 'Not placed', tierMake: 'Make your own tier list', tierFoot: 'This tier list is open by link. You can make your own in Casual Tier Lists for free.', close: 'Close', tierGoneTitle: 'Tier list unavailable', tierGone: 'The owner closed the link or deleted the tier list.', tierOpen: 'Open Tier Lists',
    site: 'Casual Hub', opinion: 'Casual Opinion', outOf: 'out of 10', ratingBy: 'rated by', ratingByCap: 'Rated by', fav: '★ In favorites', crit: 'Criteria', listen: '🎧 Listen', pros: '➕ Pros', cons: '➖ Cons', notes: 'Notes',
    rate: 'Rate something yourself', listBy: 'Collection by', listFork: 'Copy to my lists', listEmpty: 'Nothing to show in this collection yet.', listFoot: 'This collection is open by link. You can build your own in Casual Opinion for free.',
    foot: 'This review is open by link. You can keep your own ratings in Casual Opinion for free.', goneTitle: 'Link unavailable', gone: 'The owner closed the link or deleted what it opened.', open: 'Open Casual Opinion', home: 'Home', wait: 'Too many requests, wait a minute.',
  },
};
const langOf = (request) => { const m = /(?:^|;\s*)casualhub_lang=(en|uk)\b/.exec(request.headers.get('cookie') || ''); return m ? TEXT[m[1]] : TEXT.ru; };
// статусы, стандартные категории и критерии лежат в оценке по-русски
const EN_WORDS = { __proto__: null, 'Завершено': 'Completed', 'Просмотрено': 'Watched', 'В процессе': 'In progress', 'В планах': 'Planned', 'Брошено': 'Dropped', 'Сингл': 'Single', 'Альбом': 'Album', 'Игры': 'Games', 'Фильмы и сериалы': 'Films and series', 'Музыка и альбомы': 'Music and albums', 'Книги': 'Books', 'Еда и заведения': 'Food and places', 'Аниме и манга': 'Anime and manga', 'Мультики': 'Cartoons', 'Мультфильмы': 'Animated films', 'Юмор': 'Humor', 'Сюжет и серии': 'Story and episodes', 'Рисовка и анимация': 'Art and animation', 'Озвучка и музыка': 'Voices and music', 'Для всей семьи': 'For the whole family', 'Музыка и озвучка': 'Music and voice acting', 'Персонажи': 'Characters', 'Эмоции': 'Emotions', 'Гаджеты и техника': 'Gadgets and tech', 'Геймплей': 'Gameplay', 'Сюжет': 'Story', 'Графика': 'Graphics', 'Звук и музыка': 'Sound and music', 'Атмосфера': 'Atmosphere', 'Реиграбельность': 'Replayability', 'Концовка': 'Ending', 'Техническое состояние': 'Technical condition', 'Актёрская игра': 'Acting', 'Режиссура': 'Direction', 'Визуал': 'Visuals', 'Музыка и звук': 'Music and sound', 'Пересматриваемость': 'Rewatchability'};
const UK_WORDS = { __proto__: null, 'Завершено': 'Завершено', 'Просмотрено': 'Переглянуто', 'В процессе': 'У процесі', 'В планах': 'У планах', 'Брошено': 'Кинуто', 'Сингл': 'Сингл', 'Альбом': 'Альбом', 'Игры': 'Ігри', 'Фильмы и сериалы': 'Фільми й серіали', 'Музыка и альбомы': 'Музика й альбоми', 'Книги': 'Книги', 'Еда и заведения': 'Їжа й заклади', 'Аниме и манга': 'Аніме й манга', 'Мультики': 'Мультики', 'Мультфильмы': 'Мультфільми', 'Юмор': 'Гумор', 'Сюжет и серии': 'Сюжет і серії', 'Рисовка и анимация': 'Малювання й анімація', 'Озвучка и музыка': 'Озвучення й музика', 'Для всей семьи': 'Для всієї родини', 'Музыка и озвучка': 'Музика й озвучення', 'Персонажи': 'Персонажі', 'Эмоции': 'Емоції', 'Гаджеты и техника': 'Гаджети й техніка', 'Геймплей': 'Геймплей', 'Сюжет': 'Сюжет', 'Графика': 'Графіка', 'Звук и музыка': 'Звук і музика', 'Атмосфера': 'Атмосфера', 'Реиграбельность': 'Реіграбельність', 'Концовка': 'Фінал', 'Техническое состояние': 'Технічний стан', 'Актёрская игра': 'Акторська гра', 'Режиссура': 'Режисура', 'Визуал': 'Візуал', 'Музыка и звук': 'Музика й звук', 'Пересматриваемость': 'Переглядуваність' };
// статусы словами вида категории — как CasualUtil.status в util.js: «Завершено» у книги — «Прочитано», у игры — «Пройдено»
Object.assign(EN_WORDS, { 'Прочитано': 'Read', 'Читаю': 'Reading', 'Хочу прочитать': 'Want to read', 'Пройдено': 'Completed', 'Играю': 'Playing', 'Хочу поиграть': 'Want to play',
  'Смотрю': 'Watching', 'Хочу посмотреть': 'Want to watch', 'Попробовано': 'Tried', 'Хожу сюда': 'Regular here', 'Хочу попробовать': 'Want to try', 'Не вернусь': "Won't return",
  'Опробовано': 'Tried out', 'Пользуюсь': 'Using', 'Хочу купить': 'Want to buy', 'Не пользуюсь': 'No longer using' });
Object.assign(UK_WORDS, { 'Прочитано': 'Прочитано', 'Читаю': 'Читаю', 'Хочу прочитать': 'Хочу прочитати', 'Пройдено': 'Пройдено', 'Играю': 'Граю', 'Хочу поиграть': 'Хочу пограти',
  'Смотрю': 'Дивлюся', 'Хочу посмотреть': 'Хочу подивитися', 'Попробовано': 'Скуштовано', 'Хожу сюда': 'Ходжу сюди', 'Хочу попробовать': 'Хочу скуштувати', 'Не вернусь': 'Не повернуся',
  'Опробовано': 'Випробувано', 'Пользуюсь': 'Користуюся', 'Хочу купить': 'Хочу купити', 'Не пользуюсь': 'Не користуюся' });
const ST_KIND = [
  ['game', /игр|ігр|game/], ['movie', /фильм|фільм|сериал|серіал|кино|кіно|мульт|film|movie|series|cartoon|animat/], ['book', /книг|литератур|літератур|book/],
  ['anime', /аниме|аніме|манг|anime|manga/], ['food', /еда|заведен|ресторан|кафе|кухн|їжа|заклад|food|restaurant|cafe|dining/],
  ['tech', /гаджет|ґаджет|техник|техні|электрон|електрон|смартфон|gadget|tech|electronic|device/],
];
const ST_WATCH = ['Просмотрено', 'Смотрю', 'Хочу посмотреть', 'Брошено'];
const ST_WORDS = { book: ['Прочитано', 'Читаю', 'Хочу прочитать', 'Брошено'], game: ['Пройдено', 'Играю', 'Хочу поиграть', 'Брошено'], movie: ST_WATCH, anime: ST_WATCH, hentai: ST_WATCH,
  food: ['Попробовано', 'Хожу сюда', 'Хочу попробовать', 'Не вернусь'], tech: ['Опробовано', 'Пользуюсь', 'Хочу купить', 'Не пользуюсь'] };
const statusWord = (s, catName) => {
  const v = String(s || ''), i = /Завершено|Просмотрено/.test(v) ? 0 : /В процессе/.test(v) ? 1 : /В планах/.test(v) ? 2 : /Брошено/.test(v) ? 3 : -1;
  const k = String(catName || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (i < 0 || /^муз[ыи]к|^music/.test(k)) return v;
  const kind = /хентай|hentai|18\s*\+|nsfw/i.test(k) ? 'hentai' : (ST_KIND.find(([, re]) => re.test(k)) || [''])[0];
  return ST_WORDS[kind] ? ST_WORDS[kind][i] : v;
};
const WORDS = { en: EN_WORDS, uk: UK_WORDS };
const word = (T, v) => { const W = WORDS[T.html]; return W ? W[v] || String(v || '').replace(/[А-Яа-яЁё][А-Яа-яЁё ]*[А-Яа-яЁё]/g, (m) => W[m] || m) : v; };
const verdict = (t, T) => (t == null ? T.notRated : T.verdicts[Math.max(1, Math.min(10, Math.round(t))) - 1]);
const tier = (t) => (t == null ? 'none' : t >= 7.5 ? 'good' : t >= 5 ? 'mid' : 'bad');
const tierV = (v) => (v >= 8 ? 'good' : v >= 5 ? 'mid' : v >= 1 ? 'bad' : 'none');
const fmt = (n, T) => Number(n).toLocaleString(T.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lines = (t) => String(t || '').split(/\r?\n/).map((x) => x.replace(/^[+\-•*]\s*/, '').trim()).filter(Boolean).slice(0, 30);

const HITS = new Map();
function tooFast(ip) {
  const now = Date.now();
  let h = HITS.get(ip);
  if (!h || h.reset <= now) { h = { n: 0, reset: now + 60e3 }; HITS.set(ip, h); }
  if (HITS.size > 20000) for (const [k, v] of HITS) if (v.reset <= now) HITS.delete(k);
  return ++h.n > 120;
}

// у страницы свои строгие правила: ни скриптов, ни форм, ни встраивания в чужие сайты
const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'public, max-age=60',
  vary: 'Cookie',
  'x-content-type-options': 'nosniff',
  // как в _headers: на ответы Functions он сам не действует
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'content-security-policy': "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const CSS = `
:root { --bg: #0D0F14; --panel: #161920; --panel-2: #1D2129; --ink: #E8EAF0; --ink-2: #A3A9B8; --ink-3: #7B8191; --line: #2A2F3A; --cell: #272C36;
  --accent: #8C9BFF; --good: #43C97A; --mid: #F2BA44; --bad: #F26A55; --on-tier: #0D0F14; color-scheme: dark; }
@media (prefers-color-scheme: light) { :root { --bg: #ECEEF3; --panel: #FFFFFF; --panel-2: #F4F5F8; --ink: #14161C; --ink-2: #565C6B; --ink-3: #666C7B;
  --line: #DADDE5; --cell: #E1E4EB; --accent: #3550E8; --good: #2EAD60; --mid: #EAA92C; --bad: #E4553F; --on-tier: #14161C; color-scheme: light; } }
* { box-sizing: border-box; margin: 0; }
body { min-height: 100vh; background: var(--bg); color: var(--ink); font: 400 16px/1.5 Onest, ui-sans-serif, system-ui, sans-serif;
  padding: max(16px, env(safe-area-inset-top)) 16px 40px; display: grid; justify-items: center; }
.wrap { width: min(620px, 100%); display: grid; gap: 14px; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
@font-face { font-family: "Casual Digits"; src: url(https://fonts.gstatic.com/s/jersey10/v4/GftH7vZKsggXMf9n_J5n_5jh.woff2) format("woff2"); font-weight: 100 900; font-display: swap; unicode-range: U+0030-0039; size-adjust: 112%; }
.brand { font-family: "Casual Digits", Handjet, Onest, sans-serif; font-weight: 800; font-size: 26px; color: var(--ink); text-decoration: none; display: inline-flex; align-items: center; gap: 8px; }
.pill { display: inline-flex; align-items: center; height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); text-decoration: none; font-weight: 600; font-size: 14px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 22px; padding: 20px; display: grid; gap: 16px; animation: rise .6s cubic-bezier(.34, 1.56, .64, 1) both; }
@keyframes rise { from { transform: translateY(18px) scale(.985); } }
.photo { width: 100%; max-height: 420px; object-fit: cover; border-radius: 16px; background: var(--panel-2); }
.head { display: flex; gap: 14px; align-items: flex-start; justify-content: space-between; }
h1 { font-family: "Casual Digits", Handjet, Onest, sans-serif; font-weight: 800; font-size: clamp(34px, 8vw, 54px); line-height: .95; overflow-wrap: anywhere; }
.score { flex: none; display: grid; justify-items: center; gap: 4px; }
.badge { min-width: 76px; padding: 8px 12px; border-radius: 16px; text-align: center; font-family: "Casual Digits", Handjet, Onest, sans-serif; font-weight: 800; font-size: 40px; line-height: 1; background: var(--cell); color: var(--ink); }
.badge[data-tier="good"] { background: var(--good); color: var(--on-tier); } .badge[data-tier="mid"] { background: var(--mid); color: var(--on-tier); } .badge[data-tier="bad"] { background: var(--bad); color: var(--on-tier); }
.verdict { font-size: 13px; font-weight: 700; color: var(--ink-2); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 3px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); font-size: 13px; font-weight: 600; color: var(--ink-2); max-width: 100%; overflow-wrap: anywhere; }
.by { font-size: 14px; color: var(--ink-2); }
.by b { color: var(--ink); }
.label { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); margin-bottom: 6px; }
.crit { list-style: none; padding: 0; display: grid; gap: 10px; }
.crit li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; }
.crit .n { font-weight: 600; overflow-wrap: anywhere; }
.crit .v { font-family: "Casual Digits", Handjet, Onest, sans-serif; font-weight: 800; font-size: 22px; line-height: 1; }
.cells { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(10, 1fr); gap: 3px; }
.cells i { height: 8px; border-radius: 3px; background: var(--cell); }
.cells i.on { background: var(--t, var(--accent)); }
.crit li[data-tier="good"] { --t: var(--good); } .crit li[data-tier="mid"] { --t: var(--mid); } .crit li[data-tier="bad"] { --t: var(--bad); }
.cnote { grid-column: 1 / -1; font-size: 13.5px; color: var(--ink-2); }
.pc { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.pc div { padding: 12px; border-radius: 14px; background: var(--panel-2); border: 1px solid var(--line); }
.pc ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; font-size: 14.5px; overflow-wrap: anywhere; }
.note { white-space: pre-wrap; overflow-wrap: anywhere; }
.cta { display: flex; flex-wrap: wrap; gap: 8px; }
.ls { list-style: none; padding: 0; display: grid; gap: 10px; }
.ls li { display: flex; gap: 12px; align-items: center; padding: 10px; border-radius: 14px; background: var(--panel-2); border: 1px solid var(--line); }
.ls img { flex: none; width: 56px; height: 56px; object-fit: cover; border-radius: 10px; }
.lt { flex: 1; min-width: 0; display: grid; gap: 4px; overflow-wrap: anywhere; }
.ls .badge { flex: none; min-width: 58px; font-size: 26px; }
.btn { display: inline-flex; align-items: center; justify-content: center; height: 46px; padding: 0 20px; border-radius: 14px; font-weight: 700; text-decoration: none; }
.btn.primary { background: var(--ink); color: var(--bg); }
.btn.ghost { border: 1px solid var(--line); color: var(--ink); background: var(--panel); }
.wrap.wide { width: min(980px, 100%); }
.tb { display: grid; gap: 6px; }
.tr { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 6px; }
.tn { display: grid; place-items: center; min-height: 76px; padding: 6px; border-radius: 12px; background: var(--c, var(--cell)); color: var(--on-tier); font-weight: 800; text-align: center; overflow-wrap: anywhere; }
.ti { display: flex; flex-wrap: wrap; gap: 6px; align-content: flex-start; min-height: 76px; padding: 6px; border-radius: 12px; background: var(--panel-2); }
.tc { display: grid; gap: 2px; width: 72px; }
.tc img { display: block; width: 72px; height: 72px; object-fit: cover; border-radius: 10px; background: var(--cell); }
.tc span { display: grid; place-items: center; min-height: 72px; padding: 4px; border-radius: 10px; background: var(--cell); font-size: 12.5px; font-weight: 600; text-align: center; overflow-wrap: anywhere; }
.tz { display: block; cursor: zoom-in; }
.lb { display: none; position: fixed; inset: 0; z-index: 9; place-items: center; padding: 16px; background: rgba(13, 15, 20, .86); cursor: zoom-out; }
.lb:target { display: grid; }
.tc .lb img { width: auto; height: auto; max-width: 100%; max-height: 100%; min-width: min(60vw, 240px); border-radius: 14px; object-fit: contain; animation: lb-in .5s cubic-bezier(.34, 1.56, .64, 1) both; }
@keyframes lb-in { from { transform: translateY(40px) scale(.7); } }
.tc small { font-size: 11.5px; line-height: 1.2; color: var(--ink-2); overflow-wrap: anywhere; }
.foot { text-align: center; font-size: 12.5px; color: var(--ink-3); }
.empty { text-align: center; display: grid; gap: 12px; justify-items: center; padding: 30px 20px; }
@media (prefers-reduced-motion: reduce) { .card, .tc .lb img { animation: none; } }`;

function page(T, title, body, meta, tier, foot) {
  return `<!doctype html>
<html lang="${T.html}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
${meta || ''}
<link rel="icon" href="/favicon.ico?v=3" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Handjet:wght@600..800&family=Onest:wght@400..700&display=swap">
<style>${CSS}</style>
</head>
<body><div class="wrap${tier ? ' wide' : ''}">
<div class="top"><a class="brand" href="/"><svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#14161C"/><g fill="none" stroke-width="5"><path d="M9.21 24.19A9.6 9.6 0 0 1 8.75 11.1" stroke="#F26A55"/><path d="M9.45 10.38A9.6 9.6 0 0 1 22.55 10.38" stroke="#F2BA44"/><path d="M23.25 11.1A9.6 9.6 0 0 1 22.79 24.19" stroke="#43C97A"/></g><g><path d="M16 17.4L22.28 13.48" fill="none" stroke="#E8EAF0" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="17.4" r="3" fill="#E8EAF0"/></g></svg>casualhub</a><a class="pill" href="/opinion/">${T.opinion}</a></div>
${body}
<p class="foot">${foot || (tier ? T.tierFoot : T.foot)}</p>
</div></body></html>`;
}

// закрытая ссылка тоже с предпросмотром: мессенджер не покажет пустую карточку
const goneMeta = (T, head, tierPage) => [
  `<meta name="description" content="${esc(tierPage ? T.tierGone : T.gone)}">`,
  '<meta property="og:type" content="website">',
  `<meta property="og:site_name" content="${T.site}">`,
  `<meta property="og:title" content="${esc(head + ' · ' + T.site)}">`,
  `<meta property="og:description" content="${esc(tierPage ? T.tierGone : T.gone)}">`,
  `<meta property="og:image" content="https://casualhub.pages.dev/og/${tierPage ? 'tierlist' : 'opinion'}.jpg">`,
  '<meta name="twitter:card" content="summary_large_image">',
].join('\n');
function notFound(T, tierPage) {
  const head = tierPage ? T.tierGoneTitle : T.goneTitle;
  return new Response(page(T, `${head} · ${T.site}`, `<main class="card empty"><h1>${head}</h1>
<p class="by">${tierPage ? T.tierGone : T.gone}</p>
<div class="cta"><a class="btn primary" href="${tierPage ? '/tierlist/' : '/opinion/'}">${tierPage ? T.tierOpen : T.open}</a><a class="btn ghost" href="/">${T.home}</a></div></main>`, goneMeta(T, head, tierPage), tierPage), { status: 404, headers: HEADERS });
}

// тир-лист по ссылке: цвета и адреса картинок проверяются ещё раз, весь текст экранируется
const TIER_COLOR_RE = /^#[0-9a-f]{6}$/i, TIER_SRC_RE = /^\/wheel\/hub\/(?!.*\.\.)[\w\-\/.]{1,120}\.(png|webp|gif|jpe?g)$/i, TIER_IMG_RE = /^ti_\w+$/;
function tierResponse(request, T, id, user, l, at) {
  const origin = new URL(request.url).origin;
  const src = (it) => (it.kind === 'img' && TIER_IMG_RE.test(String(it.img)) ? `/api/share/${id}/img?k=${encodeURIComponent(it.img)}` : it.kind === 'url' && TIER_SRC_RE.test(String(it.src)) ? it.src : '');
  let shot = 0;
  const card = (key) => {
    const it = l.items && l.items[key];
    if (!it) return '';
    const u = src(it);
    if (!u) return `<div class="tc"><span>${esc(it.name || '?')}</span></div>`;
    const n = ++shot;
    return `<div class="tc"><a class="tz" href="#p${n}"><img src="${esc(u)}" alt="${esc(it.name || '')}" loading="lazy" decoding="async"></a>${l.captions && it.name ? `<small>${esc(it.name)}</small>` : ''}<a class="lb" id="p${n}" href="#_" aria-label="${T.close}"><img src="${esc(u)}" alt="" loading="lazy" decoding="async"></a></div>`;
  };
  const rows = (Array.isArray(l.rows) ? l.rows : []).map((row) => `<div class="tr"><div class="tn" style="--c:${TIER_COLOR_RE.test(String(row.color)) ? row.color : '#9AA0AE'}">${esc(row.label)}</div><div class="ti">${(row.items || []).map(card).join('')}</div></div>`).join('');
  const pool = (Array.isArray(l.pool) ? l.pool : []).map(card).join('');
  const name = l.title || T.tierUntitled;
  const title = `${name} · ${T.tierSite}`;
  const desc = `${T.tierBy} ${user.username} (@${user.uname})`;
  const first = Object.values(l.items || {}).map(src).find(Boolean);
  const meta = [
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${T.site}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(origin + '/r/' + id)}">`,
    `<meta property="og:image" content="${esc(origin + (first || '/og/tierlist.jpg'))}">`,
    `<meta name="twitter:card" content="${first ? 'summary' : 'summary_large_image'}">`,
  ].join('\n');
  const when = at ? new Date(at).toLocaleDateString(T.locale, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const body = `<main class="card">
<h1>${esc(name)}</h1>
<p class="by">${T.tierBy} <b>${esc(user.username)}</b> @${esc(user.uname)}${when ? ' · ' + esc(when) : ''}</p>
<div class="tb">${rows}</div>
${pool ? `<section><p class="label">${T.tierPool}</p><div class="ti">${pool}</div></section>` : ''}
<div class="cta"><a class="btn primary" href="/tierlist/">${T.tierMake}</a><a class="btn ghost" href="/">${T.site}</a></div>
</main>`;
  return new Response(request.method === 'HEAD' ? null : page(T, title, body, meta, true), { headers: HEADERS });
}

// подборка по ссылке: что показывать, решает collectionView (без «только я» и примеров)
function listResponse(request, T, id, user, l) {
  const origin = new URL(request.url).origin;
  let cover = '';
  const rows = l.items.map((it) => {
    const p = it.photo;
    const photo = p && p.remote ? `/api/share/${id}/img?i=${it.i}` : p && p.url && SAFE_URL.test(p.url) ? p.url : '';
    if (photo && !cover) cover = photo.startsWith('/') ? origin + photo : photo;
    const own = it.rid !== undefined, t = own ? it.total : null; // в забранной подборке оценок нет
    const chips = [it.cat ? word(T, it.cat) : '', it.status ? word(T, statusWord(it.status, it.cat)) : ''].filter(Boolean);
    return `<li>${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<div class="lt"><b translate="no">${esc(it.name)}</b><div class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></div>${own ? `<span class="badge" data-tier="${tier(t)}">${t != null ? fmt(t, T) : '—'}</span>` : ''}</li>`;
  }).join('');
  const title = `${l.title} · ${T.opinion}`;
  const desc = `${T.listBy} ${user.username} (@${user.uname})`;
  const meta = [
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${T.site}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(origin + '/r/' + id)}">`,
    `<meta property="og:image" content="${esc(cover || origin + '/og/opinion.jpg')}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n');
  const body = `<main class="card">
<h1 translate="no">${esc(l.title)}</h1>
<p class="by">${T.listBy} <b translate="no">${esc(user.username)}</b> <span translate="no">@${esc(user.uname)}</span></p>
${rows ? `<ol class="ls">${rows}</ol>` : `<p class="by">${T.listEmpty}</p>`}
<div class="cta"><a class="btn primary" href="/opinion/?fork=${id}">${T.listFork}</a><a class="btn ghost" href="/">${T.home}</a></div>
</main>`;
  return new Response(request.method === 'HEAD' ? null : page(T, title, body, meta, false, T.listFoot), { headers: HEADERS });
}

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  const id = String(params.id || '');
  const T = langOf(request);
  if (!SHARE_RE.test(id) || !env.DB) return notFound(T);
  if (tooFast(request.headers.get('CF-Connecting-IP') || 'local')) return new Response(T.wait, { status: 429, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
  let sh, user, r;
  try {
    sh = await env.DB.prepare('SELECT owner_id, rid FROM shares WHERE id = ?').bind(id).first();
    if (!sh) return notFound(T);
    user = await env.DB.prepare('SELECT username, uname, banned FROM users WHERE id = ?').bind(sh.owner_id).first();
    if (user && user.banned) return notFound(T, sh.rid.startsWith('t.'));
    if (sh.rid.startsWith('t.')) {
      if (!user) return notFound(T, true);
      const row = await env.DB.prepare('SELECT data, at, private FROM tierlists WHERE user_id = ? AND id = ?').bind(sh.owner_id, sh.rid.slice(2)).first();
      if (!row || row.data == null || row.private) return notFound(T, true); // «только я» по ссылке не открывается
      return tierResponse(request, T, id, user, JSON.parse(row.data), row.at);
    }
    if (sh.rid.startsWith('c.')) {
      const list = user && await sharedCollection(env, sh.owner_id, sh.rid);
      return list ? listResponse(request, T, id, user, list) : notFound(T);
    }
    const shelf =readShelf(await env.DB.prepare('SELECT data FROM shelves WHERE user_id = ?').bind(sh.owner_id).first());
    r = cleanRating(shelf.ratings.find((x) => x && x.id === sh.rid && !x.example));
  } catch (e) { return notFound(T); }
  if (!r || !user || r.vis === 'private') return notFound(T);

  const origin = new URL(request.url).origin;
  const t = typeof r.total === 'number' ? r.total : null;
  const cat = word(T, r.catLabel || r.catName || '');
  const photo = r.photo && r.photo.remote ? `/api/share/${id}/img` : r.photo && r.photo.url && SAFE_URL.test(r.photo.url) ? r.photo.url : '';
  const when = (() => { const d = new Date(r.updatedAt || r.createdAt || 0); return isNaN(d) || !+d ? '' : d.toLocaleDateString(T.locale, { day: 'numeric', month: 'long', year: 'numeric' }); })();
  const scores = (r.scores || []).filter((s) => s && (s.v > 0 || s.note)).slice(0, 30);
  const pros = lines(r.pros), cons = lines(r.cons);
  const title = `${T.html === 'en' ? '“' : '«'}${r.name}${T.html === 'en' ? '”' : '»'} — ${t != null ? fmt(t, T) + ' ' + T.outOf : T.notRatedLow} · ${T.opinion}`;
  const desc = `${verdict(t, T)}${cat ? ' · ' + cat : ''} · ${T.ratingBy} ${user.username} (@${user.uname})`;
  const meta = [
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="${T.site}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(origin + '/r/' + id)}">`,
    `<meta property="og:image" content="${esc(!photo ? origin + '/og/opinion.jpg' : photo.startsWith('/') ? origin + photo : photo)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n');

  const body = `<main class="card">
${photo ? `<img class="photo" src="${esc(photo)}" alt="" referrerpolicy="no-referrer">` : ''}
<div class="head"><h1>${esc(r.name)}</h1>
<div class="score"><span class="badge" data-tier="${tier(t)}">${t != null ? fmt(t, T) : '—'}</span><span class="verdict">${esc(verdict(t, T))}</span></div></div>
<div class="chips">${r.fav ? `<span class="chip">${T.fav}</span>` : ''}${cat ? `<span class="chip">${esc(cat)}</span>` : ''}${r.status ? `<span class="chip">${esc(word(T, statusWord(r.status, r.catLabel || r.catName)))}</span>` : ''}${r.meta ? `<span class="chip">${esc(r.meta)}</span>` : ''}</div>
${typeof r.link === 'string' && MUSIC_LINK_RE.test(r.link) ? `<p><a class="btn ghost" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${T.listen}</a></p>` : ''}
<p class="by">${T.ratingByCap} <b>${esc(user.username)}</b> @${esc(user.uname)}${when ? ' · ' + esc(when) : ''}</p>
${scores.length ? `<section><p class="label">${T.crit}</p><ul class="crit">${scores.map((s) => `<li data-tier="${tierV(s.v)}"><span class="n">${esc(word(T, s.name))}</span><span class="v">${s.v || '—'}</span><span class="cells">${Array.from({ length: 10 }, (_, i) => `<i${i < s.v ? ' class="on"' : ''}></i>`).join('')}</span>${s.note ? `<span class="cnote">${esc(s.note)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
${pros.length || cons.length ? `<section class="pc">${pros.length ? `<div><p class="label">${T.pros}</p><ul>${pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${cons.length ? `<div><p class="label">${T.cons}</p><ul>${cons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</section>` : ''}
${r.note ? `<section><p class="label">${T.notes}</p><p class="note">${esc(r.note)}</p></section>` : ''}
<div class="cta"><a class="btn primary" href="/opinion/">${T.rate}</a><a class="btn ghost" href="/">${T.site}</a></div>
</main>`;
  return new Response(request.method === 'HEAD' ? null : page(T, title, body, meta), { headers: HEADERS });
}
