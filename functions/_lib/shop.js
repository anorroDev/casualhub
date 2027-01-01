// Казуал Хаб: магазин — валюта «рофланы» (по-английски Souls), каталог, баланс и покупки. Адреса — shop-api.js,
// окно магазина — /shop.js, вкладка в админке — /admin/shop.js.
//
// Рофланы отдельно не начисляются: заработанное считается по тому, что уже есть на сайте, — опыт за всё время
// (user_level.xp: оценки, отзывы, задания, серии, заходы — всё, за что дают опыт), достижения и итоговые звания
// прошлых сезонов. Траты и подарки — журнал shop_log (delta < 0 — потрачено или снято, > 0 — пришло подарком: от админа,
// за топ недели и другое). Баланс = заработанное + сумма delta, поэтому «Как заработать» сходится
// с ним: заработанное + подарки (всё, что не покупка, — gifts) − потрачено. Уровни для магазина ничего не пишут, а опыт,
// который потом сняли (удалил оценку), уменьшает и заработанное: баланс может уйти ниже нуля, тогда купить ничего
// нельзя, пока не наберётся снова.
//
// Покупка — одна пачка запросов: списание пишется, только если хватает рофланов и предмета ещё нет, а предмет
// попадает в shop_owned, только если списание записалось. У покупки свой id в журнале, повтор ничего не удваивает.
// Что купил — shop_owned; как это носить, решает страница: vasyan.js — окрасы и наряды Васяна, /shop.js — фон и курсор.
// Купить можно только оформление и «заморозку» серии; ни опыта, ни званий за рофланы нет, случайных наград тоже.
// Папка _lib не становится адресом сайта.
import { levelsMode, ensureLevels, ACHIEVEMENTS, REWARDS, EVENT_REWARDS, FREEZE_MAX, freezesNow, weekStart, dayKey } from './levels.js';

// ---------- сколько рофланов за что ----------
export const XP_PER_ROFLAN = 10; // 1 рофлан за каждые 10 опыта
export const ACH_PAY = [0, 15, 55, 155]; // за достижение: бронза 15, серебро ещё 40, золото ещё 100 (сумма за все ступени)
export const ACH_SPECIAL = 30; // особое: «Основатель хаба», «Первая десятка», «Первые шаги», «Итоги года»
// за итоговое звание сезона (id званий — как у сезонов в levels.js)
// за звание в конце сезона (сезон — три месяца, поэтому втрое больше, чем было за месячный)
export const SEASON_PAY = { people: 0, casual: 30, couch: 75, whiner: 150, champion: 240, godlike: 360, taste: 510, legend: 690, greatest: 900 };
export { FREEZE_MAX }; // «заморозок» не больше двух — правило серии в levels.js (freezesNow)
// ---------- скидка (админка → «Магазин»): meta.shop_sale = { id, pct, sec, until, title } ----------
// pct — сколько процентов долой (5–90), sec — раздел магазина ('' — весь), until — до когда. Цена со скидкой считается
// здесь же, при покупке, поэтому подменить её со страницы нельзя. Бесплатное остаётся бесплатным, дешевле 1 рофлана не бывает
export const SALE_SECS = { profile: 'Профиль', nick: 'Ник', wheel: 'Колесо', tier: 'Тир-листы', site: 'Сайт', perks: 'Бонусы', vasyan: 'Васян' };
let saleCache = { at: 0, v: null, db: null };
export async function readSale(env, now = Date.now()) {
  if (saleCache.db !== env.DB || saleCache.at < now - 15e3) {
    let v = null;
    try { const r = await env.DB.prepare("SELECT v FROM meta WHERE k = 'shop_sale'").first(); v = r ? JSON.parse(r.v) : null; } catch (e) {}
    saleCache = { at: now, v, db: env.DB };
  }
  const s = saleCache.v;
  return s && +s.pct > 0 && +s.until > now ? s : null;
}
export const forgetSale = () => { saleCache = { at: 0, v: null, db: null }; };
export const salePrice = (it, sale) => (sale && it && it.price > 0 && (!sale.sec || sale.sec === it.sec) ? Math.max(1, Math.round((it.price * (100 - sale.pct)) / 100)) : it ? it.price : 0); // «заморозок» серии больше двух не бывает и без магазина (levels.js, streakStep)

// ---------- каталог ----------
// sec — раздел окна; kind — что это; price 0 — есть у всех; consumable — расходуется (можно купить снова).
// slot — что надевается (в каждом слоте надето одно, сервер помнит это в shop_wear, и оно одинаково на всех устройствах).
// pub — надетое видят другие (рамка аватара, значок и стиль ника: GET /shop/look); остальное видит только сам человек.
// Как выглядит каждый предмет, решает /shop.js (рамки, значки, стили ника, палитры колеса и тир-листа, конфетти);
// окрасы и наряды Васяна рисует vasyan.js (id общие с ним), носит их тоже он.
const wearable = [
  // профиль: рамка аватара и значок у ника — их видят все
  ['shop.frame.none', 'profile', 'frame', 'Без рамки', 0],
  ['shop.frame.wood', 'profile', 'frame', 'Рамка «Дерево»', 40],
  ['shop.frame.mint', 'profile', 'frame', 'Рамка «Мята»', 70],
  ['shop.frame.fire', 'profile', 'frame', 'Рамка «Огонь»', 160],
  ['shop.frame.ice', 'profile', 'frame', 'Рамка «Лёд»', 160],
  ['shop.frame.retro', 'profile', 'frame', 'Рамка «Ретро»', 320],
  ['shop.frame.royal', 'profile', 'frame', 'Рамка «Королевская»', 800],
  ['shop.badge.none', 'profile', 'badge', 'Без значка', 0],
  ['shop.badge.potato', 'profile', 'badge', 'Значок «Картошка»', 25],
  ['shop.badge.coffee', 'profile', 'badge', 'Значок «Кофе»', 45],
  ['shop.badge.heart', 'profile', 'badge', 'Значок «Сердце»', 60],
  ['shop.badge.bolt', 'profile', 'badge', 'Значок «Молния»', 120],
  ['shop.badge.roflan', 'profile', 'badge', 'Значок «Рофлан»', 350],
  // ник: как написано имя в профиле и списках
  ['shop.nick.none', 'nick', 'nick', 'Обычный ник', 0],
  ['shop.nick.serif', 'nick', 'nick', 'Ник с засечками', 60],
  ['shop.nick.pixel', 'nick', 'nick', 'Пиксельный ник', 90],
  ['shop.nick.outline', 'nick', 'nick', 'Ник с контуром', 150],
  ['shop.nick.wave', 'nick', 'nick', 'Ник с волной', 220],
  // Колесо: цвета секторов и конфетти на победу (видит сам человек на своём колесе)
  ['shop.wheel.default', 'wheel', 'wheel', 'Обычное колесо', 0],
  ['shop.wheel.candy', 'wheel', 'wheel', 'Колесо «Конфеты»', 100],
  ['shop.wheel.ocean', 'wheel', 'wheel', 'Колесо «Океан»', 140],
  ['shop.wheel.neon', 'wheel', 'wheel', 'Колесо «Неон»', 200],
  ['shop.wheel.arcade', 'wheel', 'wheel', 'Колесо «Аркада»', 300],
  ['shop.confetti.default', 'wheel', 'confetti', 'Обычное конфетти', 0],
  ['shop.confetti.hearts', 'wheel', 'confetti', 'Конфетти «Сердечки»', 80],
  ['shop.confetti.stars', 'wheel', 'confetti', 'Конфетти «Звёзды»', 120],
  ['shop.confetti.roflan', 'wheel', 'confetti', 'Конфетти «Рофланы»', 450],
  // тир-листы: цвета рядов новых тир-листов, палитра рядов и фон картинки при скачивании
  ['shop.tier.default', 'tier', 'tier', 'Обычная тема', 0],
  ['shop.tier.pastel', 'tier', 'tier', 'Тема «Пастель»', 90],
  ['shop.tier.arcade', 'tier', 'tier', 'Тема «Аркада»', 180],
  ['shop.tier.night', 'tier', 'tier', 'Тема «Ночь»', 250],
  // сайт: фон и курсор
  ['site.bg.stars', 'site', 'bg', 'Фон «Звёзды»', 0],
  ['site.bg.horizon', 'site', 'bg', 'Фон «Пейзаж»', 250],
  ['site.cursor.default', 'site', 'cursor', 'Обычный курсор', 0],
  ['site.cursor.pixel', 'site', 'cursor', 'Курсор «Пиксель»', 80],
  ['site.cursor.paw', 'site', 'cursor', 'Курсор «Лапка»', 120],
].map(([id, sec, slot, title, price]) => ({ id, sec, kind: slot, slot, title, price, pub: ['frame', 'badge', 'nick'].includes(slot) }));
// еда Васяна (id общие с vasyan.js): сухой корм — у всех; остальная открывается по одной за каждый уровень, начиная
// со 2-го (unlock — уровень), или покупается раньше. Насыпает её vasyan.js (CasualVasyan.setFood), сервер только знает,
// чья она: куплена или уровень >= unlock
export const FOODS = [
  ['kibble', 'Сухой корм', 0],
  ['fish', 'Рыбка', 40],
  ['milk', 'Молоко', 40],
  ['sausage', 'Сосиска', 60],
  ['cheese', 'Сыр', 60],
  ['chicken', 'Курочка', 80],
  ['pelmeni', 'Пельмени', 80],
  ['noodles', 'Доширак', 60],
  ['shrimp', 'Креветки', 120],
  ['pizza', 'Пицца', 120],
  ['watermelon', 'Арбуз', 100],
  ['sushi', 'Суши', 160],
  ['shawarma', 'Шаурма', 150],
  ['cake', 'Тортик', 200],
].map(([name, title, price], i) => ({ id: 'vasyan.food.' + name, sec: 'vasyan', kind: 'food', title, price, unlock: price ? i + 1 : 0 }));
const FOOD_ITEMS = FOODS;
// миски и лотки Васяна (id и названия общие с BOWLS и BOXES в vasyan.js): первая — у всех, часть продаётся, а часть
// не продаётся — их открывают достижения (ach — код достижения). Тайное достижение странице не называем (secret: true),
// обычное — называем (achieve: название). Ставит миску и лоток vasyan.js (CasualVasyan.setBowl / setBox), сервер только
// знает, чьи они
export const BOWLS = [
  ['steel', 'Стальная', 0],
  ['red', 'Красная', 40],
  ['dots', 'В горошек', 70],
  ['wood', 'Деревянная', 90],
  ['sea', 'С рыбкой', 120], // не fish: так называется еда, а превью в магазине различает их по id
  ['gold', 'Золотая', 300],
  ['moon', 'Лунная', 0, 'night'],
  ['ref', 'Судейская', 0, 'strict'],
  ['nope', 'Несогласная', 0, 'nope'],
  ['home', 'Домашняя', 0, 'comeback'],
  ['paw', 'С лапкой', 0, 'soul'],
  ['note', 'Нотная', 0, 'fullalbum'],
  ['chess', 'Шахматная', 0, 'riddler'],
].map(([name, title, price, ach]) => ({ id: 'vasyan.bowl.' + name, sec: 'vasyan', kind: 'bowl', title, price, ...(ach ? { ach } : {}) }));
export const BOXES = [
  ['blue', 'Синий', 0],
  ['pink', 'Розовый', 40],
  ['green', 'Зелёный', 40],
  ['wood', 'Деревянный', 90],
  ['tiger', 'Тигровый', 120],
  ['gold', 'Золотой', 300],
  ['retro', 'Ретро', 0, 'rhythm'],
  ['space', 'Космос', 0, 'critic'],
  ['crown', 'Королевский', 0, 'questor'],
  ['party', 'Праздничный', 0, 'event'],
].map(([name, title, price, ach]) => ({ id: 'vasyan.box.' + name, sec: 'vasyan', kind: 'box', title, price, ...(ach ? { ach } : {}) }));
// оформление из «Прогресса» (рамки, цвета, стили и шрифты ника, фоны, эффекты, котик в профиле) открывается только уровнем:
// в магазине его нет. Один день 12 ноября 2026 его можно было купить раньше уровня (id look.<награда>) — купленное тогда
// остаётся у купивших: levels.js узнаёт о нём через boughtLooks
const LOOK_KINDS = ['frame', 'color', 'bg', 'nick', 'font', 'fx', 'pet'];
// награды за ивенты (EVENT_REWARDS) выдаются так же — строкой look.<id> с ценой 0 (advent.js)
const LOOK_REWARD = new Map([...REWARDS.filter((r) => LOOK_KINDS.includes(r.kind) && r.level > 1), ...EVENT_REWARDS].map((r) => ['look.' + r.id.replace(':', '.'), r.id]));
// своё ли: бесплатное, куплено, открыто уровнем или (миска, лоток) достижением
const ownedBy = (it, st) => (it.ach ? !!(st.achs && st.achs.has(it.ach)) : !it.price) || st.owned.has(it.id) || (!!it.unlock && st.level >= it.unlock);
// котик Васян есть у «Первой десятки» (забрал письмо с котиком — claimed), у всех с уровня награды «Васян в профиле»
// (PET_LEVEL, 25-й) и у купивших её 12 ноября (look.pet — pet). Одно правило на всё: магазин (окрасы, наряды, миски,
// лотки, еда), /levels/me (по нему vasyan.js пускает котика гулять внизу экрана) и письмо о новом уровне (levels.js)
export const PET_LEVEL = (REWARDS.find((r) => r.kind === 'pet') || { level: 25 }).level;
export const hasVasyan = (claimed, level, pet) => !!claimed || (+level || 0) >= PET_LEVEL || !!pet;
// ушёл ли Васян навсегда (gone — когда; таблица — ensureShop) и когда его в последний раз вернули (back — время сервера,
// строка vasyan.back в shop_log, vasyanBack ниже). Строка в ответе одна всегда
export const vasyanGone = (env, uid) => env.DB.prepare("SELECT (SELECT at FROM vasyan_gone WHERE user_id = ?1) AS gone, "
  + "(SELECT MAX(at) FROM shop_log WHERE user_id = ?1 AND item = 'vasyan.back') AS back").bind(uid);
export async function markVasyanGone(env, uid, now = Date.now()) {
  await ensureShop(env);
  await env.DB.prepare('INSERT OR IGNORE INTO vasyan_gone (user_id, at) VALUES (?, ?)').bind(uid, now).run();
}
// забрал ли письмо «Первой десятки» с котиком (gift_box, gift_id vasyan:<uid>)
export const vasyanClaim = (env, uid) => env.DB.prepare('SELECT 1 AS ok FROM gift_box WHERE gift_id = ? AND user_id = ? AND claimed = 1').bind('vasyan:' + uid, uid);
// есть ли у человека Васян сейчас (не ушёл) — то же, что vasyan в shopState, но одной пачкой без баланса и каталога:
// для «Васяна в гостях» (vasyan-visit.js), где спрашивают про чужого котика
export async function vasyanNow(env, uid) {
  await ensureLevels(env);
  await ensureShop(env);
  const [lv, gift, pet, gone] = await env.DB.batch([
    env.DB.prepare('SELECT level FROM user_level WHERE user_id = ?').bind(uid),
    vasyanClaim(env, uid),
    env.DB.prepare("SELECT 1 AS ok FROM shop_owned WHERE user_id = ? AND item = 'look.pet'").bind(uid),
    env.DB.prepare('SELECT 1 AS ok FROM vasyan_gone WHERE user_id = ?').bind(uid),
  ]);
  const row = (lv.results || [])[0];
  return !(gone.results || []).length && hasVasyan((gift.results || []).length, row ? +row.level || 1 : 1, (pet.results || []).length);
}
// какая еда открылась, когда уровень вырос с from до to (для письма о новом уровне)
export const foodsUnlocked = (from, to) => FOODS.filter((f) => f.unlock > (+from || 0) && f.unlock <= (+to || 0));
export const SLOTS = ['frame', 'badge', 'nick', 'wheel', 'confetti', 'tier', 'bg', 'cursor'];
export const ITEMS = [
  ...wearable,
  { id: 'perk.freeze', sec: 'perks', kind: 'freeze', title: 'Заморозка серии', price: 60, consumable: true },
  { id: 'vasyan.skin.classic', sec: 'vasyan', kind: 'skin', title: 'Классика', price: 0 },
  { id: 'vasyan.skin.ginger', sec: 'vasyan', kind: 'skin', title: 'Рыжий', price: 120 },
  { id: 'vasyan.skin.black', sec: 'vasyan', kind: 'skin', title: 'Чёрный', price: 120 },
  { id: 'vasyan.skin.white', sec: 'vasyan', kind: 'skin', title: 'Белый', price: 150 },
  { id: 'vasyan.skin.tabby', sec: 'vasyan', kind: 'skin', title: 'Серый полосатый', price: 150 },
  { id: 'vasyan.skin.btabby', sec: 'vasyan', kind: 'skin', title: 'Коричневый табби', price: 150 },
  { id: 'vasyan.skin.siamese', sec: 'vasyan', kind: 'skin', title: 'Сиамский', price: 200 },
  { id: 'vasyan.skin.calico', sec: 'vasyan', kind: 'skin', title: 'Трёхцветный', price: 200 },
  { id: 'vasyan.skin.ghost', sec: 'vasyan', kind: 'skin', title: 'Призрак', price: 400 },
  { id: 'vasyan.outfit.none', sec: 'vasyan', kind: 'outfit', title: 'Без наряда', price: 0 },
  { id: 'vasyan.outfit.bow', sec: 'vasyan', kind: 'outfit', title: 'Бантик', price: 60 },
  { id: 'vasyan.outfit.scarf', sec: 'vasyan', kind: 'outfit', title: 'Шарф', price: 80 },
  { id: 'vasyan.outfit.glasses', sec: 'vasyan', kind: 'outfit', title: 'Очки', price: 100 },
  { id: 'vasyan.outfit.hat', sec: 'vasyan', kind: 'outfit', title: 'Шляпа', price: 120 },
  { id: 'vasyan.outfit.headphones', sec: 'vasyan', kind: 'outfit', title: 'Наушники', price: 150 },
  { id: 'vasyan.outfit.crown', sec: 'vasyan', kind: 'outfit', title: 'Корона', price: 300 },
  ...FOOD_ITEMS,
  ...BOWLS,
  ...BOXES,
];
const BY_ID = new Map(ITEMS.map((x) => [x.id, x]));
export const itemOf = (id) => BY_ID.get(String(id || '')) || null;
const ACH_DEF = new Map(ACHIEVEMENTS.map((a) => [a.code, a]));

// магазин открыт там же, где уровни: LEVELS = "0" — закрыт, "admins" — только админам (решает shop-api.js), "1" — всем
export const shopOn = (env) => levelsMode(env) !== 'off';

// ---------- таблицы ----------
const ready = new WeakSet(); // по базе: в тестах их несколько, в Worker'е одна
export async function ensureShop(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS shop_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, item TEXT, delta INTEGER NOT NULL, reason TEXT NOT NULL, note TEXT, by_id TEXT, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS shop_log_user ON shop_log(user_id, at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS shop_log_at ON shop_log(at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS shop_owned (user_id TEXT NOT NULL, item TEXT NOT NULL, price INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, item))'),
    // что надето: в каждом слоте одно; нет строки — надето бесплатное «как у всех»
    env.DB.prepare('CREATE TABLE IF NOT EXISTS shop_wear (user_id TEXT NOT NULL, slot TEXT NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, slot))'),
    // Васян ушёл навсегда (отношения упали до нуля, vasyan.js → POST /shop/vasyan/gone): у человека его больше нет нигде
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_gone (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)'),
    // отношения с Васяном 0–100: их считает vasyan.js в браузере и присылает сюда (POST /shop/vasyan/bond), админка показывает
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_bond (user_id TEXT PRIMARY KEY, bond INTEGER NOT NULL, at INTEGER NOT NULL)'),
    // Васяна подарили другу (POST /shop/vasyan/give): у отдавшего он ушёл насовсем — вернуть его за рофланы нельзя
    env.DB.prepare('CREATE TABLE IF NOT EXISTS vasyan_given (user_id TEXT PRIMARY KEY, to_id TEXT NOT NULL, at INTEGER NOT NULL)'),
    // той же пачкой: лишний поход в базу на холодном старте не нужен
    ...LOG_INDEXES.map((sql) => env.DB.prepare(sql)),
  ]);
  ready.add(env.DB);
}
// чтобы ставка и опрос не читали весь журнал человека: сумма — прямо из индекса, летящие ставки и «ставил ли на раунд» — по своим.
// Условия в запросах casino.js должны повторять выражения индексов слово в слово, иначе SQLite их не возьмёт
const LOG_INDEXES = [
  'CREATE INDEX IF NOT EXISTS shop_log_sum ON shop_log(user_id, delta, reason)',
  "CREATE INDEX IF NOT EXISTS shop_log_round ON shop_log(user_id, json_extract(note, '$.game'), json_extract(note, '$.round')) WHERE reason = 'casino' AND json_valid(note)",
  `CREATE INDEX IF NOT EXISTS shop_log_live ON shop_log(user_id) WHERE reason = 'casino' AND instr(note, '"live":1') > 0`,
];

// ---------- заработанное ----------
// итоговые звания прошлых сезонов (id звания) — из таблицы итогов сезонов. Её заводят сезоны (levels.js); имя
// таблицы и колонок — только здесь. Таблицы нет (сезонов ещё не было) — за сезоны ничего, без ошибки.
export const SEASON_SQL = 'SELECT rank FROM season_results WHERE user_id = ?';
async function seasonRanksOf(env, uid) {
  try {
    const { results } = await env.DB.prepare(SEASON_SQL).bind(uid).all();
    return (results || []).map((r) => String(r.rank || ''));
  } catch (e) {
    return [];
  }
}
// xp — опыт за всё время, ach — строки достижений { code, tier }, seasons — id итоговых званий
export function earnedFrom(xp, ach, seasons) {
  const fromXp = Math.floor(Math.max(0, +xp || 0) / XP_PER_ROFLAN);
  let fromAch = 0;
  for (const a of ach || []) {
    const def = ACH_DEF.get(a && a.code);
    if (!def) continue;
    fromAch += def.special ? ACH_SPECIAL : ACH_PAY[Math.max(1, Math.min(3, Math.floor(+a.tier || 1)))];
  }
  const fromSeason = (seasons || []).reduce((s, r) => s + (SEASON_PAY[r] || 0), 0);
  return { xp: fromXp, ach: fromAch, season: fromSeason, total: fromXp + fromAch + fromSeason };
}

// только заработанное и баланс, одной пачкой — для казино и биржи: им не нужно всё остальное из shopState
export async function fundsOf(env, uid) {
  await ensureLevels(env);
  await ensureShop(env);
  const [lv, ach, log] = await env.DB.batch([
    env.DB.prepare('SELECT xp FROM user_level WHERE user_id = ?').bind(uid),
    env.DB.prepare('SELECT code, tier FROM achievements WHERE user_id = ?').bind(uid),
    env.DB.prepare('SELECT COALESCE(SUM(delta), 0) AS sum FROM shop_log WHERE user_id = ?').bind(uid),
  ]);
  const earned = earnedFrom((lv.results || [])[0]?.xp, ach.results || [], await seasonRanksOf(env, uid)).total;
  return { earned, balance: earned + (+(log.results || [])[0]?.sum || 0) };
}

// всё про человека одной пачкой: заработано, баланс, что куплено, есть ли Васян, сколько «заморозок»
export async function shopState(env, uid, now = Date.now()) {
  await ensureLevels(env);
  await ensureShop(env);
  const [lv, ach, log, own, gift, worn, gone, given, mail] = await env.DB.batch([
    env.DB.prepare('SELECT xp, level, freezes, freeze_week, tz FROM user_level WHERE user_id = ?').bind(uid),
    env.DB.prepare('SELECT code, tier FROM achievements WHERE user_id = ?').bind(uid),
    // подарки — всё, что пришло не покупкой (от админа, награды за топ недели, с ёлки и другие): с ними «Как заработать» сходится
    // с балансом. Подарок другу под ёлку (reason 'tree', минус) — трата, как покупка (tree.js)
    env.DB.prepare("SELECT COALESCE(SUM(delta), 0) AS sum, COALESCE(SUM(CASE WHEN reason = 'buy' OR (reason = 'tree' AND delta < 0) THEN -delta ELSE 0 END), 0) AS spent, "
      + "COALESCE(SUM(CASE WHEN reason = 'casino' THEN delta ELSE 0 END), 0) AS casino, "
      + "COALESCE(SUM(CASE WHEN reason IN ('buy', 'casino') OR (reason = 'tree' AND delta < 0) THEN 0 ELSE delta END), 0) AS gifts FROM shop_log WHERE user_id = ?").bind(uid),
    env.DB.prepare('SELECT item FROM shop_owned WHERE user_id = ?').bind(uid),
    vasyanClaim(env, uid),
    env.DB.prepare('SELECT slot, item FROM shop_wear WHERE user_id = ?').bind(uid),
    vasyanGone(env, uid),
    env.DB.prepare('SELECT to_id FROM vasyan_given WHERE user_id = ?').bind(uid),
    env.DB.prepare('SELECT 1 AS ok FROM gifts WHERE id = ? AND to_id = ?').bind('vasyan:' + uid, uid), // письмо с Васяном (его могли и не забрать)
  ]);
  const row = (lv.results || [])[0] || null;
  const ownedSet = new Set((own.results || []).map((x) => x.item));
  const sums = (log.results || [])[0] || {};
  const earned = earnedFrom(row ? row.xp : 0, ach.results || [], await seasonRanksOf(env, uid));
  const level = row ? +row.level || 1 : 1;
  const sale = await readSale(env);
  const week = weekStart(dayKey(now, (row && row.tz) || 'UTC')); // неделя человека — для недельной «заморозки»
  // ушёл и вернули — только у того, у кого Васян был (hasVasyan): строка ухода у остальных ничего не значит
  const g = (gone.results || [])[0] || {}, had = hasVasyan((gift.results || []).length, level, ownedSet.has('look.pet'));
  return {
    sale,
    earned,
    spent: +sums.spent || 0,
    gifts: +sums.gifts || 0,
    casino: +sums.casino || 0,
    balance: earned.total + (+sums.sum || 0),
    owned: ownedSet,
    achs: new Set((ach.results || []).map((a) => String(a.code))), // полученные достижения: открывают тайные миски
    wear: wearMap(worn.results || [], ownedSet),
    level,
    vasyanGone: !!g.gone && had,
    vasyanBack: had ? +g.back || 0 : 0,
    vasyan: !g.gone && had,
    vasyanGiven: !!(given.results || []).length && had, // отдан другу: назад не вернуть
    vasyanMail: !had && !(given.results || []).length && !!(mail.results || []).length, // письмо с Васяном лежит в «Почте», не забрано
    hasLevel: !!row,
    // с недельной, которая придёт с первым действием недели: её видно уже сейчас (freezesNow)
    freezes: row ? freezesNow(row, week).freezes : 1,
    week,
  };
}

// надетое по слотам: только известные предметы своего слота, и только купленные (вдруг покупку сняли)
function wearMap(rows, ownedSet) {
  const out = {};
  for (const r of rows) {
    const it = itemOf(r.item);
    if (it && it.slot === r.slot && (!it.price || !ownedSet || ownedSet.has(it.id))) out[r.slot] = it.id;
  }
  return out;
}
const DEFAULT = Object.fromEntries(SLOTS.map((s) => [s, (ITEMS.find((x) => x.slot === s && !x.price) || {}).id]));

// вещь за достижение: тайное не называем, обычное — называем
const achView = (x) => {
  if (!x.ach) return {};
  const a = ACH_DEF.get(x.ach);
  return !a || a.hidden ? { secret: true } : { achieve: a.title };
};
// что отдать странице
export function shopView(st) {
  return {
    on: true,
    balance: Math.max(0, st.balance),
    debt: st.balance < 0 ? -st.balance : 0,
    earned: st.earned,
    spent: st.spent,
    gifts: st.gifts,
    rate: XP_PER_ROFLAN,
    vasyan: st.vasyan,
    vasyanGone: !!st.vasyanGone,
    vasyanBack: st.vasyanBack || 0,
    vasyanGiven: !!st.vasyanGiven,
    vasyanMail: !!st.vasyanMail,
    vasyanBackPrice: VASYAN_BACK,
    freezes: st.freezes,
    freezeMax: FREEZE_MAX,
    wear: { ...DEFAULT, ...(st.wear || {}) },
    // unlock — с какого уровня еда своя без покупки; byLevel — своя именно за уровень (не куплена);
    // за достижение (не продаётся): secret — тайное (какое — не говорим), achieve — название обычного
    sale: st.sale ? { pct: st.sale.pct, sec: st.sale.sec || '', until: st.sale.until, title: st.sale.title || '' } : null,
    items: ITEMS.map((x) => ({ id: x.id, sec: x.sec, kind: x.kind, slot: x.slot || null, pub: !!x.pub, title: x.title, price: salePrice(x, st.sale), ...(salePrice(x, st.sale) !== x.price ? { was: x.price } : {}), consumable: !!x.consumable,
      owned: ownedBy(x, st), unlock: x.unlock || 0, byLevel: !!x.unlock && st.level >= x.unlock && !st.owned.has(x.id), ...achView(x) })),
  };
}

// ---------- надеть ----------
// рамка на аватаре одна: надели магазинную — рамка из «Прогресса» снимается (при выключенных уровнях таблицы нет)
const dropLookFrame = (env, uid) => env.DB.prepare("UPDATE user_level SET prefs = json_set(prefs, '$.frame', '') WHERE user_id = ? AND json_valid(prefs)").bind(uid).run().catch(() => {});
// надеть купленное (или бесплатное «как у всех» — тогда строка слота просто убирается)
export async function wear(env, uid, itemId, now = Date.now()) {
  const it = itemOf(itemId);
  if (!it || !it.slot) return { err: [400, 'Это не надевается.'] };
  await ensureShop(env);
  if (!it.price) {
    await env.DB.prepare('DELETE FROM shop_wear WHERE user_id = ? AND slot = ?').bind(uid, it.slot).run();
    return { ok: true, st: await shopState(env, uid) };
  }
  const r = await env.DB.prepare('INSERT INTO shop_wear (user_id, slot, item, at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM shop_owned WHERE user_id = ?1 AND item = ?3) '
    + 'ON CONFLICT(user_id, slot) DO UPDATE SET item = excluded.item, at = excluded.at').bind(uid, it.slot, it.id, now).run();
  if (!(r.meta && r.meta.changes)) return { err: [403, 'Сначала это нужно купить.'] };
  if (it.slot === 'frame') await dropLookFrame(env, uid);
  return { ok: true, st: await shopState(env, uid) };
}
// оформление из «Прогресса», купленное 12 ноября 2026 (тогда его продавали), у людей из списка: uid → Set(id наград) — для levels.js (что открыто и что видят другие)
export async function boughtLooks(env, ids) {
  const out = new Map();
  const list = [...new Set((ids || []).map(String).filter(Boolean))].slice(0, 200);
  if (!list.length) return out;
  await ensureShop(env);
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT user_id, item FROM shop_owned WHERE item LIKE 'look.%' AND user_id IN (${part.map(() => '?').join(', ')})`).bind(...part).all();
    for (const r of results || []) {
      const rid = LOOK_REWARD.get(r.item);
      if (rid) (out.get(r.user_id) || out.set(r.user_id, new Set()).get(r.user_id)).add(rid);
    }
  }
  return out;
}
// что надето у людей из списка — только то, что видят другие (рамка, значок, ник)
export async function looksOf(env, ids) {
  await ensureShop(env);
  const list = [...new Set((ids || []).map(String).filter((x) => /^[0-9a-f]{24}$/.test(x)))].slice(0, 200);
  const out = {};
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT user_id, slot, item FROM shop_wear WHERE user_id IN (${part.map(() => '?').join(', ')}) AND slot IN ('frame', 'badge', 'nick')`).bind(...part).all();
    for (const r of results || []) {
      const it = itemOf(r.item);
      if (it && it.pub && it.slot === r.slot) (out[r.user_id] = out[r.user_id] || {})[r.slot] = it.id;
    }
  }
  return out;
}

// ---------- покупка ----------
// rid — id запроса от страницы (для расходуемого: повтор того же запроса не купит второй раз)
const RID_RE = /^[a-z0-9]{6,32}$/i;
// хватает ли рофланов: заработанное (?6) + сумма журнала >= цена (?4). Проверка — в той же пачке, что и списание
const ENOUGH = '?6 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) >= ?4';
// seen — цена, которую человек видел на кнопке (страница шлёт её с покупкой; у старых вкладок её нет)
export async function buy(env, uid, itemId, { rid = '', now = Date.now(), seen } = {}) {
  const it = itemOf(itemId);
  if (!it) return { err: [400, 'Такого в магазине нет.'] };
  if (!it.price && !it.ach) return { ok: true, free: true };
  const st = await shopState(env, uid, now);
  // миска или лоток за достижение не продаётся: своя, только когда достижение получено
  if (it.ach) {
    if (ownedBy(it, st)) return { ok: true, already: true, st };
    const a = ACH_DEF.get(it.ach);
    return { err: [403, a && !a.hidden ? `Это не купить: открывается достижением «${a.title}».` : 'Это не купить: открывается тайным достижением.'] };
  }
  // еда, которую уже открыл уровень, — своя и без покупки: рофланы не списываются
  if (it.unlock && st.level >= it.unlock) return { ok: true, already: true, st };
  if (it.sec === 'vasyan' && !st.vasyan) return { err: [403, 'Окрасы, наряды, миски, лотки и еда — для тех, у кого есть котик Васян: первая десятка и все с 25-го уровня.'] };
  if (!it.consumable && st.owned.has(it.id)) return { ok: true, already: true, st };
  if (it.kind === 'freeze') {
    if (!st.hasLevel) return { err: [409, 'Серии ещё нет: заморозка пригодится, когда начнёшь серию.'] };
    if (st.freezes >= FREEZE_MAX) return { err: [409, `Заморозок уже ${FREEZE_MAX} — больше не помещается.`] };
  }
  const price = salePrice(it, st.sale);
  // скидка кончилась, пока магазин был открыт: дороже, чем на кнопке, молча не списываем — пусть увидит новую цену
  if (Number.isFinite(seen) && price > seen) return { err: [409, `Скидка закончилась: теперь цена — ${price}. Нажми «Купить» ещё раз, если всё равно берёшь.`] };
  if (st.balance < price) return { err: [409, `Не хватает рофланов: нужно ещё ${price - Math.max(0, st.balance)}.`], need: price - Math.max(0, st.balance) };
  const id = it.consumable ? `buy:${uid}:${it.id}:${RID_RE.test(rid) ? rid : now}` : `own:${uid}:${it.id}`;
  const log = (extra) => env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, ?3, -?4, 'buy', NULL, NULL, ?5 WHERE ${ENOUGH} AND ${extra}`)
    .bind(id, uid, it.id, price, now, st.earned.total);
  const writes = it.kind === 'freeze'
    ? [
      // сначала — недельная «заморозка», которая пришла бы с первым действием недели (freezesNow, streakStep): иначе
      // купленная заняла бы её место (больше двух не бывает), и бесплатная пропала бы
      env.DB.prepare('UPDATE user_level SET freezes = MIN(?3, COALESCE(freezes, 1) + 1), freeze_week = ?2 WHERE user_id = ?1 AND freeze_week IS NOT NULL AND freeze_week < ?2').bind(uid, st.week, FREEZE_MAX),
      log(`EXISTS (SELECT 1 FROM user_level WHERE user_id = ?2 AND COALESCE(freezes, 1) < ${FREEZE_MAX})`),
      // «заморозка» — только если списание записала именно эта пачка: changes() — сколько строк вставила команда выше.
      // По времени (at = now) нельзя: повтор того же запроса в ту же миллисекунду добавил бы вторую
      env.DB.prepare('UPDATE user_level SET freezes = COALESCE(freezes, 1) + 1 WHERE user_id = ?1 AND changes() > 0').bind(uid),
    ]
    : [
      log('NOT EXISTS (SELECT 1 FROM shop_owned WHERE user_id = ?2 AND item = ?3)'),
      env.DB.prepare('INSERT OR IGNORE INTO shop_owned (user_id, item, price, at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM shop_log WHERE id = ?5)').bind(uid, it.id, price, now, id),
      // купленное сразу надевается — только если покупку записала эта пачка (changes() — строка shop_owned выше)
      ...(it.slot ? [env.DB.prepare('INSERT INTO shop_wear (user_id, slot, item, at) SELECT ?1, ?2, ?3, ?4 WHERE changes() > 0 '
        + 'ON CONFLICT(user_id, slot) DO UPDATE SET item = excluded.item, at = excluded.at').bind(uid, it.slot, it.id, now)] : []),
    ];
  const res = await env.DB.batch(writes);
  const iLog = it.kind === 'freeze' ? 1 : 0; // где в пачке списание
  const done = !!(res[iLog] && res[iLog].meta && res[iLog].meta.changes);
  if (done && it.slot === 'frame') await dropLookFrame(env, uid); // купленная рамка надевается сразу
  const after = await shopState(env, uid, now);
  if (done) return { ok: true, item: it, st: after };
  // не записалось: этот же запрос уже прошёл раньше, предмет купили в соседней вкладке или рофланов уже не хватает
  if (!it.consumable && after.owned.has(it.id)) return { ok: true, already: true, st: after };
  if (it.consumable && (await env.DB.prepare('SELECT 1 FROM shop_log WHERE id = ?').bind(id).first())) return { ok: true, already: true, st: after };
  if (it.kind === 'freeze' && after.freezes >= FREEZE_MAX) return { err: [409, `Заморозок уже ${FREEZE_MAX} — больше не помещается.`] };
  return { err: [409, 'Не хватает рофланов.'], need: Math.max(1, price - Math.max(0, after.balance)) };
}

// ---------- вернуть Васяна ----------
// ушёл навсегда (отношения упали до нуля) — вернуть можно письмом с извинениями и VASYAN_BACK рофланами. Списание
// и возврат — одной пачкой: списание пишется, только пока он ещё ушёл и рофланов хватает, а строка ухода удаляется,
// только если списание записала эта пачка (двойной клик не спишет дважды). Время возврата (back) — по нему vasyan.js
// во всех браузерах аккаунта узнаёт, что Васян снова дома (/levels/me → casualhub.vasyan.back)
export const VASYAN_BACK = 1500;
// раскаяние Васян узнаёт по словам: «прости», «извини», «виноват», «больше не буду»… на трёх языках сайта
export const SORRY = /прост|прощ|извин|винова|раска|каюсь|сожале|стыд|больше не буду|не буду больше|не повторится|пробач|вибач|винн|шкоду|сором|розка|каюся|більше не буду|не повториться|sorry|forgive|apolog|regret|ashamed|pardon|my bad|my fault|was wrong|never again/i;
export async function vasyanBack(env, uid, letter, now = Date.now()) {
  const text = String(letter == null ? '' : letter).replace(/\s+/g, ' ').trim();
  const st = await shopState(env, uid, now);
  if (!st.vasyanGone) return st.vasyan ? { ok: true, already: true, back: st.vasyanBack, st } : { err: [403, 'Котика Васяна у тебя нет — возвращать некого.'] };
  if (st.vasyanGiven) return { err: [403, 'Ты подарил Васяна другу — обратно он не вернётся.'] };
  if (text.length < 12) return { err: [400, 'Напиши Васяну письмо: хотя бы пару слов от души.'] };
  if (text.length > 600) return { err: [400, 'Письмо слишком длинное: Васян столько не прочитает.'] };
  if (!SORRY.test(text)) return { err: [400, 'Васян прочитал письмо и не нашёл в нём извинений. Попроси прощения по-настоящему.'] };
  const short = VASYAN_BACK - Math.max(0, st.balance);
  if (short > 0) return { err: [409, `Не хватает рофланов: нужно ещё ${short}.`], need: short };
  const id = `back:${uid}:${now}`;
  const res = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, ?3, -?4, 'buy', NULL, NULL, ?5 WHERE ${ENOUGH} `
      + 'AND EXISTS (SELECT 1 FROM vasyan_gone WHERE user_id = ?2)').bind(id, uid, 'vasyan.back', VASYAN_BACK, now, st.earned.total),
    env.DB.prepare('DELETE FROM vasyan_gone WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM shop_log WHERE id = ?2)').bind(uid, id),
  ]);
  const done = !!(res[0] && res[0].meta && res[0].meta.changes);
  const after = await shopState(env, uid, now);
  if (done) return { ok: true, back: now, st: after };
  // не записалось: вернули в соседней вкладке — или рофланов за это время стало меньше
  if (!after.vasyanGone) return { ok: true, already: true, back: after.vasyanBack, st: after };
  return { err: [409, 'Не хватает рофланов.'], need: Math.max(1, VASYAN_BACK - Math.max(0, after.balance)) };
}

// письмо без награды в «Почту» (просто прочитать)
const infoLetter = (env, id, uid, title, body, now) => env.DB.prepare("INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at) VALUES (?, ?, 'gift', ?, ?, 0, ?)").bind(id, uid, title, body, now);
const LEFT_TITLE = 'Васян ушёл от тебя', LEFT_BODY = 'Васян ушёл от тебя: ты плохо за ним смотрел. Администрация забрала котика, и теперь у него другой хозяин.';

// ---------- подарить Васяна ----------
// Отдать котика другу насовсем: у отдавшего он уходит (vasyan_gone + vasyan_given — назад за рофланы не вернуть), у друга появляется.
// Другу, у которого Васяна нет, приходит письмо в «Почту» (забрал — котик гуляет у него; id письма vasyan:<uid>, как у «Первой десятки»);
// тому, кто сам его отдавал раньше, он возвращается сразу: строки ухода и дара снимаются. Тому, у кого Васян уже есть
// (или ушёл из-за отношений), дарить нельзя
// admin — передача из админки: можно не другу, письмо «от администрации»
export async function vasyanGive(env, uid, toId, now = Date.now(), admin = false) {
  toId = String(toId || '');
  if (!toId || toId === uid) return { err: [400, 'Выбери друга, которому подарить Васяна.'] };
  const [a, b] = uid < toId ? [uid, toId] : [toId, uid];
  const fr = admin || await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE a = ? AND b = ? AND status = 'accepted'").bind(a, b).first();
  if (!fr) return { err: [403, 'Васяна можно подарить только другу.'] };
  const to = await env.DB.prepare('SELECT id, username FROM users WHERE id = ? AND COALESCE(banned, 0) = 0').bind(toId).first();
  const from = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(uid).first();
  if (!to) return { err: [404, 'Такого человека нет.'] };
  const [st, rs] = [await shopState(env, uid, now), await shopState(env, toId, now)];
  // админ может передать и отнятого (отданного) Васяна: так ошибочное «забрать» отменяется
  const limbo = admin && st.vasyanGiven;
  if (!st.vasyan && !limbo) return { err: [403, 'У тебя нет Васяна, которого можно подарить.'] };
  const back = !!(await env.DB.prepare('SELECT 1 AS ok FROM vasyan_given WHERE user_id = ?').bind(toId).first());
  // письмо с Васяном ещё в «Почте»: передача поверх него пропала бы впустую
  if (rs.vasyan || rs.vasyanMail || (rs.vasyanGone && !back)) return { err: [409, `У ${to.username} уже есть Васян.`] };
  // котик уходит от отдавшего первым: двойной клик не подарит его дважды
  const gone = await env.DB.prepare('INSERT OR IGNORE INTO vasyan_gone (user_id, at) VALUES (?, ?)').bind(uid, now).run();
  const mineGone = !!(gone.meta && gone.meta.changes); // строку ухода поставил этот вызов (у забранного она уже была)
  if (!mineGone && !limbo) return { err: [409, 'Васян уже ушёл от тебя.'] };
  const who = admin ? 'Администрация' : String((from && from.username) || 'Друг').slice(0, 60);
  const mine = admin
    ? ['Котик Васян — теперь твой', 'Прошлый хозяин плохо относился к Васяну, поэтому администрация передала его тебе. Он будет гулять у тебя внизу экрана, его можно гладить и кормить из миски в левом углу. Береги его: если отношения упадут до нуля, он уйдёт.']
    : [`Котик Васян — от ${who}`, `${who} дарит тебе котика Васяна насовсем. Он будет гулять у тебя внизу экрана, его можно гладить и кормить из миски в левом углу. Береги его: если отношения упадут до нуля, он уйдёт.`];
  let res;
  try {
    res = await env.DB.batch([
      env.DB.prepare('INSERT OR REPLACE INTO vasyan_given (user_id, to_id, at) VALUES (?, ?, ?)').bind(uid, toId, now),
      env.DB.prepare('DELETE FROM vasyan_gone WHERE user_id = ?').bind(toId),
      env.DB.prepare('DELETE FROM vasyan_given WHERE user_id = ?').bind(toId),
      env.DB.prepare("INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at) VALUES (?, ?, 'vasyan', ?, ?, 0, ?)").bind('vasyan:' + toId, toId, mine[0], mine[1], now),
    ]);
  } catch (e) {
    // передача не записалась — снимаем только свою строку ухода. У забранного админом она была до этого вызова:
    // котика у него забрали, и неудачная передача его не возвращает
    if (mineGone) await env.DB.prepare('DELETE FROM vasyan_gone WHERE user_id = ?').bind(uid).run();
    throw e;
  }
  // передача записана; письма — только сообщают о ней, их сбой её не отменяет
  if (admin) {
    // у получателя письмо-носитель уже было (он получал Васяна раньше) — сообщаем отдельным письмом
    if (!((res[3].meta && res[3].meta.changes) || 0)) await infoLetter(env, `vasyan-new:${toId}:${now}`, toId, mine[0], mine[1], now).run();
    // прежнему хозяину — что котик ушёл (если ему не возвращают прежнего: тогда он и не терял)
    if (!limbo) await infoLetter(env, `vasyan-left:${uid}:${now}`, uid, LEFT_TITLE, LEFT_BODY, now).run();
  }
  return { ok: true, to: { id: to.id, username: to.username }, st: await shopState(env, uid, now) };
}

// первые десять аккаунтов сайта (как firstTen в levels-api.js): им положен Васян, даже если письмо ещё не создано
// (оно создаётся, когда человек заходит на сайт, а кто не заходит — остаётся без письма)
export async function isFirstTen(env, uid) {
  const { results } = await env.DB.prepare('SELECT id FROM users ORDER BY created_at ASC, id ASC LIMIT 10').all();
  return (results || []).some((r) => r.id === uid);
}
// ждёт ли человека Васян в «Почте» (письмо есть или ещё не создано у первой десятки)
async function mailWaiting(env, uid, st) {
  return !st.vasyan && !st.vasyanGiven && !st.vasyanGone && (!!st.vasyanMail || await isFirstTen(env, uid));
}
// админ забирает за человека письмо с Васяном (он не заходит на сайт): котик становится его, его можно передать дальше
export async function vasyanClaimFor(env, uid, now = Date.now()) {
  const st = await shopState(env, uid, now);
  if (st.vasyan) return { ok: true, already: true, st };
  if (!(await mailWaiting(env, uid, st))) return { err: [409, 'У этого человека нет письма с Васяном.'] };
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO gifts (id, to_id, kind, title, body, xp, at) VALUES (?, ?, 'vasyan', ?, ?, 0, ?)").bind('vasyan:' + uid, uid, 'Котик Васян — тебе',
      'Ты в первой десятке людей на Казуал Хабе. В подарок — котик Васян: он будет гулять у тебя внизу экрана, его можно гладить и кормить из миски в левом углу.', now),
    env.DB.prepare('INSERT INTO gift_box (gift_id, user_id, read, claimed, at) VALUES (?1, ?2, 1, 1, ?3) ON CONFLICT(gift_id, user_id) DO UPDATE SET claimed = 1, read = 1').bind('vasyan:' + uid, uid, now),
  ]);
  return { ok: true, st: await shopState(env, uid, now) };
}

// отношения с Васяном: браузер хозяина присылает число, админка показывает его и ступень (названия — как BOND в vasyan.js)
const BOND_NAMES = [[0, 'Сторонится'], [20, 'Привыкает'], [40, 'Доверяет'], [60, 'Любит'], [80, 'Обожает']];
export async function vasyanBondSet(env, uid, bond, now = Date.now()) {
  const v = Math.max(0, Math.min(100, Math.round(+bond)));
  if (!Number.isFinite(v)) return { err: [400, 'Нужно число 0–100.'] };
  await ensureShop(env);
  await env.DB.prepare('INSERT INTO vasyan_bond (user_id, bond, at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET bond = ?2, at = ?3').bind(uid, v, now).run();
  return { ok: true };
}
// всё про Васяна человека для админки: есть ли, где он, какие отношения
export async function vasyanAdminView(env, uid, now = Date.now()) {
  const st = await shopState(env, uid, now);
  const b = await env.DB.prepare('SELECT bond, at FROM vasyan_bond WHERE user_id = ?').bind(uid).first();
  const name = b ? BOND_NAMES.reduce((n, [min, t]) => (b.bond >= min ? t : n), BOND_NAMES[0][1]) : '';
  return { has: !!st.vasyan, gone: !!st.vasyanGone && !st.vasyanGiven, given: !!st.vasyanGiven, mail: await mailWaiting(env, uid, st), bond: b ? +b.bond : null, bondName: name, bondAt: b ? +b.at : 0 };
}

// админ забирает Васяна у человека (без получателя): он уходит насовсем, как при подарке. Вернуть — передать ему же через vasyanGive
export async function vasyanTake(env, uid, now = Date.now()) {
  const st = await shopState(env, uid, now);
  if (!st.vasyan) return { err: [409, 'У этого человека нет Васяна.'] };
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO vasyan_gone (user_id, at) VALUES (?, ?)').bind(uid, now),
    env.DB.prepare("INSERT OR REPLACE INTO vasyan_given (user_id, to_id, at) VALUES (?, '', ?)").bind(uid, now),
    infoLetter(env, `vasyan-left:${uid}:${now}`, uid, LEFT_TITLE, LEFT_BODY, now),
  ]);
  return { ok: true, st: await shopState(env, uid, now) };
}

// ---------- админка ----------
// подарить (delta > 0) или снять (delta < 0) рофланы; снять можно не больше, чем есть
export async function grant(env, uid, delta, { by = null, note = '', now = Date.now() } = {}) {
  const d = Math.trunc(+delta || 0);
  if (!d || Math.abs(d) > 100000) return { err: [400, 'Нужно число рофланов: от −100 000 до 100 000, не ноль.'] };
  const st = await shopState(env, uid);
  const id = `adm:${uid}:${now}:${Math.random().toString(36).slice(2, 8)}`;
  const r = await env.DB.prepare("INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) SELECT ?1, ?2, NULL, ?3, 'admin', ?4, ?5, ?6 "
    + 'WHERE ?3 > 0 OR ?7 + COALESCE((SELECT SUM(delta) FROM shop_log WHERE user_id = ?2), 0) + ?3 >= 0')
    .bind(id, uid, d, String(note || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null, by, now, st.earned.total).run();
  if (!(r.meta && r.meta.changes)) return { err: [409, `Столько снять нельзя: у человека ${Math.max(0, st.balance)}.`] };
  return { ok: true, st: await shopState(env, uid) };
}
// названия для журнала: предмет каталога или то, чего в каталоге нет (вернуть Васяна)
const LOG_TITLES = { 'vasyan.back': 'Вернуть Васяна' };
const logTitle = (id) => (itemOf(id) || {}).title || LOG_TITLES[id] || id;
// журнал: последние операции человека или всего сайта, с именами
export async function shopLog(env, { uid = null, limit = 60 } = {}) {
  await ensureShop(env);
  const lim = Math.max(1, Math.min(200, limit));
  const q = uid
    ? env.DB.prepare('SELECT l.id, l.user_id, l.item, l.delta, l.reason, l.note, l.at, u.uname, a.uname AS by_handle FROM shop_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN users a ON a.id = l.by_id WHERE l.user_id = ? ORDER BY l.at DESC LIMIT ?').bind(uid, lim)
    : env.DB.prepare('SELECT l.id, l.user_id, l.item, l.delta, l.reason, l.note, l.at, u.uname, a.uname AS by_handle FROM shop_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN users a ON a.id = l.by_id ORDER BY l.at DESC LIMIT ?').bind(lim);
  const { results } = await q.all();
  return (results || []).map((r) => ({
    user: r.user_id, handle: r.uname || '', item: r.item || '', title: r.item ? logTitle(r.item) : '',
    delta: +r.delta || 0, reason: r.reason, note: r.note || '', by: r.by_handle || '', at: +r.at || 0,
  }));
}
// сводка для админки: сколько потрачено и что покупают
export async function shopTotals(env) {
  await ensureShop(env);
  const [sum, top] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(-delta), 0) AS spent, COUNT(DISTINCT user_id) AS people FROM shop_log WHERE reason = 'buy'"),
    env.DB.prepare("SELECT item, COUNT(*) AS n FROM shop_log WHERE reason = 'buy' GROUP BY item ORDER BY n DESC LIMIT 8"),
  ]);
  const s = (sum.results || [])[0] || {};
  return {
    buys: +s.n || 0, spent: +s.spent || 0, people: +s.people || 0,
    top: (top.results || []).map((r) => ({ item: r.item, title: logTitle(r.item), n: +r.n || 0 })),
  };
}
