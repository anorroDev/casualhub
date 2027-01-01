// Тесты магазина: node --test tests/shop.test.mjs
// База — настоящий SQLite в памяти (node:sqlite) с тем же видом, что у D1: prepare().bind().first()/all()/run() и batch().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import * as S from '../functions/_lib/shop.js';
import { makeShopRoutes } from '../functions/_lib/shop-api.js';
import { ensureLevels, levelLetter, streakStep } from '../functions/_lib/levels.js';

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const isRead = (sql) => /^\s*(SELECT|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    exec() {
      const p = db.prepare(sql);
      if (isRead(sql)) return { results: p.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(p.run(...args).changes) } };
    },
  });
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, uname TEXT, created_at INTEGER, email_ok INTEGER, banned INTEGER);
    CREATE TABLE friendships (a TEXT, b TEXT, status TEXT, requested_by TEXT, created_at INTEGER, PRIMARY KEY (a, b));
    CREATE TABLE shelves (user_id TEXT PRIMARY KEY, data TEXT, updated_at INTEGER);
    CREATE TABLE photos (key TEXT PRIMARY KEY, user_id TEXT, data TEXT, updated_at INTEGER);
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);`);
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const U = 'a'.repeat(24), V = 'b'.repeat(24);
async function setup(mode = '1') {
  const env = { DB: fakeD1(), LEVELS: mode };
  await ensureLevels(env);
  const db = env.DB.raw;
  db.prepare('INSERT INTO users (id, username, uname, created_at) VALUES (?, ?, ?, ?)').run(U, 'Юзер', 'user1', 1);
  db.prepare('INSERT INTO users (id, username, uname, created_at) VALUES (?, ?, ?, ?)').run(V, 'Вася', 'vasya', 2);
  return { env, db };
}
const setXp = (db, uid, xp, level = 1, freezes = null) => db.prepare('INSERT INTO user_level (user_id, xp, level, updated_at, freezes) VALUES (?, ?, ?, 1, ?) ON CONFLICT(user_id) DO UPDATE SET xp = excluded.xp, level = excluded.level, freezes = excluded.freezes').run(uid, xp, level, freezes ?? 1);

test('заработанное: 1 рофлан за 10 опыта, достижения по ступеням, особые, сезоны', () => {
  assert.deepEqual(S.earnedFrom(0, [], []), { xp: 0, ach: 0, season: 0, total: 0 });
  assert.equal(S.earnedFrom(999, [], []).xp, 99);
  const a = S.earnedFrom(0, [{ code: 'critic', tier: 1 }, { code: 'soul', tier: 2 }, { code: 'chatter', tier: 3 }, { code: 'founder', tier: 1 }, { code: 'nope', tier: 1 }, { code: 'нет такого', tier: 3 }], []);
  assert.equal(a.ach, 15 + 55 + 155 + 30 + 15);
  assert.equal(S.earnedFrom(0, [], ['champion', 'greatest', 'people', '???']).season, 240 + 900); // сезон — три месяца, награда втрое
});

test('баланс: опыт, достижения и итоги сезонов, если таблица есть', async () => {
  const { env, db } = await setup();
  setXp(db, U, 1234);
  db.prepare('INSERT INTO achievements (user_id, code, tier, at) VALUES (?, ?, ?, 1)').run(U, 'critic', 2);
  let st = await S.shopState(env, U);
  assert.equal(st.balance, 123 + 55);
  assert.equal(st.earned.season, 0); // таблицы итогов нет — без ошибки
  // таблицу итогов заводят сезоны (levels.js); если её ещё нет — заводим такую же
  db.exec('CREATE TABLE IF NOT EXISTS season_results (season INTEGER NOT NULL, user_id TEXT NOT NULL, xp INTEGER NOT NULL, rank TEXT NOT NULL, place INTEGER NOT NULL, PRIMARY KEY (season, user_id))');
  db.prepare('INSERT INTO season_results (season, user_id, xp, rank, place) VALUES (1, ?, 1200, ?, 3)').run(U, 'whiner');
  st = await S.shopState(env, U);
  assert.equal(st.earned.season, 150);
  assert.equal(st.balance, 123 + 55 + 150);
});

test('покупка: нет такого, бесплатное, не хватает, куплено, повтор без второго списания', async () => {
  const { env, db } = await setup();
  setXp(db, U, 1000); // 100 рофланов
  assert.equal((await S.buy(env, U, 'site.bg.nope')).err[0], 400);
  assert.ok((await S.buy(env, U, 'site.cursor.default')).free);
  const poor = await S.buy(env, U, 'site.bg.horizon');
  assert.equal(poor.err[0], 409);
  assert.equal(poor.need, 150);
  const r = await S.buy(env, U, 'site.cursor.pixel');
  assert.ok(r.ok && !r.already);
  assert.equal(r.st.balance, 20);
  assert.ok(r.st.owned.has('site.cursor.pixel'));
  const again = await S.buy(env, U, 'site.cursor.pixel');
  assert.ok(again.ok && again.already);
  assert.equal((await S.shopState(env, U)).balance, 20);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM shop_log WHERE reason = 'buy'").get().n, 1);
});

test('одновременные покупки: денег хватает на одну — проходит одна', async () => {
  const { env, db } = await setup();
  setXp(db, U, 1300); // 130 рофланов: «Пиксель» 80 или «Лапка» 120, не обе
  const [a, b] = await Promise.all([S.buy(env, U, 'site.cursor.pixel'), S.buy(env, U, 'site.cursor.paw')]);
  assert.equal([a, b].filter((x) => x.ok).length, 1);
  assert.equal([a, b].filter((x) => x.err).length, 1);
  const st = await S.shopState(env, U);
  assert.ok(st.balance >= 0);
  assert.equal(st.owned.size, 1);
});

test('Васян: окрасы и наряды — только у хозяев (письмо из почты или 25-й уровень)', async () => {
  const { env, db } = await setup();
  setXp(db, U, 5000, 10);
  assert.equal((await S.buy(env, U, 'vasyan.skin.ginger')).err[0], 403);
  db.prepare("INSERT INTO gift_box (gift_id, user_id, read, claimed, at) VALUES (?, ?, 1, 1, 1)").run('vasyan:' + U, U);
  assert.ok((await S.buy(env, U, 'vasyan.skin.ginger')).ok);
  setXp(db, V, 9000, 25);
  assert.ok((await S.buy(env, V, 'vasyan.outfit.crown')).ok);
  const view = S.shopView(await S.shopState(env, V));
  assert.equal(view.vasyan, true);
  assert.ok(view.items.find((x) => x.id === 'vasyan.outfit.crown').owned);
  assert.ok(view.items.find((x) => x.id === 'vasyan.skin.classic').owned); // бесплатное есть у всех
});

test('заморозка серии: нужна серия, не больше двух, повтор того же запроса — без второй', async () => {
  const { env, db } = await setup();
  assert.equal((await S.buy(env, V, 'perk.freeze')).err[0], 409); // строки уровня нет — и рофланов нет
  db.prepare('INSERT INTO achievements (user_id, code, tier, at) VALUES (?, ?, ?, 1)').run(V, 'founder', 1); // 30 рофланов без опыта
  db.prepare('INSERT INTO achievements (user_id, code, tier, at) VALUES (?, ?, ?, 1)').run(V, 'critic', 3); // ещё 155
  assert.match((await S.buy(env, V, 'perk.freeze')).err[1], /Серии ещё нет/);
  setXp(db, U, 2000, 5, 1); // 200 рофланов, одна заморозка
  const one = await S.buy(env, U, 'perk.freeze', { rid: 'abc123' });
  assert.ok(one.ok && !one.already);
  assert.equal(one.st.freezes, 2);
  assert.equal(one.st.balance, 140);
  const retry = await S.buy(env, U, 'perk.freeze', { rid: 'abc123' });
  assert.ok(retry.err || retry.already); // две уже есть: больше не помещается, второй раз не списано
  assert.equal((await S.shopState(env, U)).freezes, 2);
  assert.equal((await S.shopState(env, U)).balance, 140);
  db.prepare('UPDATE user_level SET freezes = 1 WHERE user_id = ?').run(U);
  const same = await S.buy(env, U, 'perk.freeze', { rid: 'abc123' }); // тот же запрос пришёл ещё раз
  assert.ok(same.ok && same.already);
  assert.equal((await S.shopState(env, U)).freezes, 1);
  assert.equal((await S.shopState(env, U)).balance, 140);
});

test('опыт сняли после покупки: баланс ниже нуля, страница видит 0 и долг, купить нельзя', async () => {
  const { env, db } = await setup();
  setXp(db, U, 900);
  assert.ok((await S.buy(env, U, 'site.cursor.pixel')).ok); // 90 − 80 = 10
  setXp(db, U, 300); // удалил оценки: 30 заработано, 80 потрачено
  const v = S.shopView(await S.shopState(env, U));
  assert.equal(v.balance, 0);
  assert.equal(v.debt, 50);
  assert.equal((await S.buy(env, U, 'site.bg.horizon')).err[0], 409);
});

test('админ: подарить и снять, снять больше, чем есть, нельзя', async () => {
  const { env, db } = await setup();
  setXp(db, U, 100); // 10
  assert.equal((await S.grant(env, U, 0)).err[0], 400);
  assert.equal((await S.grant(env, U, 500, { by: V, note: 'за турнир' })).st.balance, 510);
  assert.equal((await S.grant(env, U, -600)).err[0], 409);
  assert.equal((await S.grant(env, U, -500)).st.balance, 10);
  const log = await S.shopLog(env, { uid: U });
  assert.equal(log.length, 2);
  assert.equal(log.find((x) => x.delta === 500).note, 'за турнир');
  assert.equal(log.find((x) => x.delta === 500).by, 'vasya');
  const t = await S.shopTotals(env);
  assert.equal(t.buys, 0);
});

test('адреса: закрыт при LEVELS = "0", при "admins" — только админам, покупка через POST /shop/buy', async () => {
  const mk = (adminOk) => makeShopRoutes({
    json: (d, status = 200) => ({ status, d }),
    fail: (status, error) => ({ status, d: { error } }),
    readBody: async (r) => r.body,
    adminActive: async () => adminOk, isAdmin: async () => adminOk, adminCandidate: () => adminOk, adminLog: async () => {},
  });
  const off = await setup('0');
  assert.equal((await mk(true)['GET /shop/me']({ env: off.env, me: { id: U } })).d.on, false);
  const adm = await setup('admins');
  assert.equal((await mk(false)['GET /shop/me']({ env: adm.env, me: { id: U } })).d.on, false);
  assert.equal((await mk(true)['GET /shop/me']({ env: adm.env, me: { id: U } })).d.on, true);
  const all = await setup('1');
  setXp(all.db, U, 1000);
  const R = mk(false);
  const me = await R['GET /shop/me']({ env: all.env, me: { id: U } });
  assert.equal(me.d.balance, 100);
  assert.ok(me.d.items.length >= 20);
  const ok = await R['POST /shop/buy']({ env: all.env, request: { body: { item: 'site.cursor.pixel' } }, me: { id: U } });
  assert.equal(ok.status, 200);
  assert.equal(ok.d.balance, 20);
  const no = await R['POST /shop/buy']({ env: all.env, request: { body: { item: 'site.bg.horizon' } }, me: { id: U } });
  assert.equal(no.status, 409);
  assert.equal(no.d.need, 230);
  assert.equal((await R['GET /admin/shop']({ env: all.env, request: { url: 'https://x/api/admin/shop' }, me: { id: V } })).status, 404); // не админ
  const A = mk(true);
  const g = await A['POST /admin/shop/grant']({ env: all.env, request: { body: { to: '@user1', delta: 300, note: 'тест' } }, me: { id: V } });
  assert.equal(g.d.balance, 320);
  const look = await A['GET /admin/shop']({ env: all.env, request: { url: 'https://x/api/admin/shop?user=user1' }, me: { id: V } });
  assert.equal(look.d.user.handle, 'user1');
  assert.equal(look.d.log.length, 2);
  const site = await A['GET /admin/shop']({ env: all.env, request: { url: 'https://x/api/admin/shop' }, me: { id: V } });
  assert.equal(site.d.totals.buys, 1);
  assert.equal(site.d.totals.top[0].item, 'site.cursor.pixel');
});

test('рамка одна: магазинная снимает рамку из «Прогресса» — и при покупке, и при надевании', async () => {
  const { env, db } = await setup();
  setXp(db, U, 6000);
  const pick = () => db.prepare('UPDATE user_level SET prefs = ? WHERE user_id = ?').run(JSON.stringify({ frame: 'frame2', color: 'mint' }), U);
  const prefs = () => JSON.parse(db.prepare('SELECT prefs FROM user_level WHERE user_id = ?').get(U).prefs);
  pick();
  await S.buy(env, U, 'shop.frame.fire');
  assert.deepEqual(prefs(), { frame: '', color: 'mint' });
  pick();
  await S.wear(env, U, 'shop.frame.fire');
  assert.equal(prefs().frame, '');
});

test('надеть: только купленное, купленное надевается сразу, бесплатное — снять, другие видят рамку, значок и ник', async () => {
  const { env, db } = await setup();
  setXp(db, U, 6000); // 600 рофланов
  assert.equal((await S.wear(env, U, 'shop.frame.fire')).err[0], 403);
  assert.equal((await S.wear(env, U, 'perk.freeze')).err[0], 400);
  const b = await S.buy(env, U, 'shop.frame.fire');
  assert.equal(S.shopView(b.st).wear.frame, 'shop.frame.fire'); // надето сразу
  await S.buy(env, U, 'shop.badge.potato');
  await S.buy(env, U, 'shop.wheel.neon');
  await S.buy(env, U, 'shop.frame.wood'); // новая рамка сменила старую
  let v = S.shopView(await S.shopState(env, U));
  assert.equal(v.wear.frame, 'shop.frame.wood');
  assert.equal(v.wear.wheel, 'shop.wheel.neon');
  assert.equal(v.wear.nick, 'shop.nick.none'); // не надето — «как у всех»
  assert.ok((await S.wear(env, U, 'shop.frame.fire')).ok); // купленное раньше — снова
  const looks = await S.looksOf(env, [U, V, 'не id']);
  assert.deepEqual(looks, { [U]: { frame: 'shop.frame.fire', badge: 'shop.badge.potato' } }); // колесо другим не видно
  assert.ok((await S.wear(env, U, 'shop.frame.none')).ok);
  v = S.shopView(await S.shopState(env, U));
  assert.equal(v.wear.frame, 'shop.frame.none');
  assert.deepEqual(await S.looksOf(env, [U]), { [U]: { badge: 'shop.badge.potato' } });
});

test('каталог: для всех 20–30 платных товаров в 6 разделах, от дешёвых до дорогих', () => {
  const all = S.ITEMS.filter((x) => x.sec !== 'vasyan' && x.price > 0);
  assert.ok(all.length >= 20 && all.length <= 30, String(all.length));
  assert.deepEqual([...new Set(S.ITEMS.filter((x) => x.sec !== 'vasyan').map((x) => x.sec))].sort(), ['nick', 'perks', 'profile', 'site', 'tier', 'wheel']);
  assert.ok(Math.min(...all.map((x) => x.price)) <= 30);
  assert.ok(Math.max(...all.map((x) => x.price)) >= 700);
  for (const s of S.SLOTS) assert.equal(S.ITEMS.filter((x) => x.slot === s && !x.price).length, 1, 'бесплатное в слоте ' + s);
});

test('каталог: id уникальны, цены целые, у Васяна общие с vasyan.js id', () => {
  const ids = S.ITEMS.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const x of S.ITEMS) assert.ok(Number.isInteger(x.price) && x.price >= 0, x.id);
  const skins = S.ITEMS.filter((x) => x.kind === 'skin').map((x) => x.id.split('.').pop());
  assert.deepEqual(skins.sort(), ['black', 'btabby', 'calico', 'classic', 'ghost', 'ginger', 'siamese', 'tabby', 'white']);
  const outfits = S.ITEMS.filter((x) => x.kind === 'outfit').map((x) => x.id.split('.').pop());
  assert.deepEqual(outfits.sort(), ['bow', 'crown', 'glasses', 'hat', 'headphones', 'none', 'scarf']);
});

// ---------- еда Васяна ----------
const hasVasyan = (db, uid) => db.prepare('INSERT INTO gift_box (gift_id, user_id, read, claimed, at) VALUES (?, ?, 1, 1, 1)').run('vasyan:' + uid, uid);

test('еда: сухой корм у всех, остальная по одной за уровень со 2-го, цены 40–200', () => {
  const foods = S.ITEMS.filter((x) => x.kind === 'food');
  assert.ok(foods.length >= 10 && foods.length <= 14, String(foods.length));
  assert.equal(foods[0].id, 'vasyan.food.kibble');
  assert.equal(foods[0].price, 0);
  foods.slice(1).forEach((f, i) => {
    assert.equal(f.unlock, i + 2, f.id);
    assert.ok(f.price >= 40 && f.price <= 200, f.id);
    assert.equal(f.sec, 'vasyan');
  });
  assert.deepEqual(S.foodsUnlocked(1, 3).map((f) => f.title), ['Рыбка', 'Молоко']);
  assert.deepEqual(S.foodsUnlocked(5, 5), []);
});

test('еда: открытая уровнем — своя без покупки, закрытую можно купить раньше', async () => {
  const { env, db } = await setup();
  setXp(db, U, 3000, 3); // 300 рофланов, 3-й уровень
  hasVasyan(db, U);
  let v = S.shopView(await S.shopState(env, U));
  const it = (id) => v.items.find((x) => x.id === id);
  assert.ok(it('vasyan.food.kibble').owned && !it('vasyan.food.kibble').byLevel);
  assert.ok(it('vasyan.food.fish').owned && it('vasyan.food.fish').byLevel); // 2-й уровень
  assert.ok(it('vasyan.food.milk').owned && it('vasyan.food.milk').byLevel); // 3-й
  assert.ok(!it('vasyan.food.sausage').owned);
  assert.equal(it('vasyan.food.sausage').unlock, 4);
  // открытую уровнем купить нельзя и не нужно: рофланы не списываются
  const free = await S.buy(env, U, 'vasyan.food.fish');
  assert.ok(free.ok && free.already);
  assert.equal(free.st.balance, 300);
  // закрытую — можно, раньше её уровня
  const b = await S.buy(env, U, 'vasyan.food.sushi');
  assert.ok(b.ok && !b.already);
  assert.equal(b.st.balance, 140);
  v = S.shopView(b.st);
  assert.ok(it('vasyan.food.sushi').owned && !it('vasyan.food.sushi').byLevel);
  // уровень вырос — открылась следующая, купленная осталась своей
  setXp(db, U, 3000, 4);
  v = S.shopView(await S.shopState(env, U));
  assert.ok(it('vasyan.food.sausage').owned && it('vasyan.food.sausage').byLevel);
  assert.ok(it('vasyan.food.sushi').owned);
});

test('еда: чужая не своя, без Васяна не купить, насыпает страница, а не сервер', async () => {
  const { env, db } = await setup();
  setXp(db, U, 9000, 14); // всё открыто уровнем
  hasVasyan(db, U);
  setXp(db, V, 3000, 1); // 300 рофланов, 1-й уровень, Васяна нет
  const u = S.shopView(await S.shopState(env, U));
  assert.ok(u.items.filter((x) => x.kind === 'food').every((x) => x.owned));
  const w = S.shopView(await S.shopState(env, V));
  assert.deepEqual(w.items.filter((x) => x.kind === 'food' && x.owned).map((x) => x.id), ['vasyan.food.kibble']);
  assert.equal((await S.buy(env, V, 'vasyan.food.cake')).err[0], 403);
  // выбор еды живёт в браузере (vasyan.js, casualhub.vasyan.v1.food) — сервер её не «надевает»
  assert.equal((await S.wear(env, U, 'vasyan.food.fish')).err[0], 400);
  // страница получает, что своё и с какого уровня откроется остальное
  const R = makeShopRoutes({ json: (d, status = 200) => ({ status, d }), fail: (status, error) => ({ status, d: { error } }), readBody: async (r) => r.body, adminActive: async () => false, isAdmin: async () => false, adminCandidate: () => false, adminLog: async () => {} });
  const me = await R['GET /shop/me']({ env, me: { id: V } });
  const cake = me.d.items.find((x) => x.id === 'vasyan.food.cake');
  assert.deepEqual([cake.owned, cake.unlock, cake.byLevel], [false, 14, false]);
});

test('еда: в письме о новом уровне — новая еда, только тем, у кого есть Васян', async () => {
  const { env, db } = await setup();
  hasVasyan(db, U);
  await levelLetter(env, U, { from: 1, to: 3 }, 1000, 0);
  await levelLetter(env, V, { from: 1, to: 3 }, 1000, 0);
  const body = (uid, lv) => db.prepare('SELECT body FROM gifts WHERE id = ?').get(`lv:${uid}:${lv}`).body;
  assert.match(body(U, 3), /Новая еда для Васяна: Рыбка, Молоко\./);
  assert.doesNotMatch(body(V, 3), /еда/);
  await levelLetter(env, V, { from: 24, to: 25 }, 1000, 0); // на 25-м Васян есть у всех, но новой еды там нет
  assert.doesNotMatch(body(V, 25), /еда/);
  // купил «Васяна в профиле» 12 ноября (look.pet) — Васян есть, как и в магазине
  db.prepare("INSERT INTO shop_owned (user_id, item, price, at) VALUES (?, 'look.pet', 300, 1)").run(V);
  assert.equal((await S.shopState(env, V)).vasyan, true);
  await levelLetter(env, V, { from: 3, to: 5 }, 1000, 0);
  assert.match(body(V, 5), /Новая еда для Васяна: Сосиска, Сыр\./);
});

test('еда: id и названия общие с vasyan.js, в том же порядке', () => {
  const src = readFileSync(new URL('../vasyan.js', import.meta.url), 'utf8');
  const at = src.indexOf('const FOODS = [');
  const block = src.slice(at, src.indexOf('];', at));
  const client = [...block.matchAll(/\{ id: '([a-z]+)', name: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  const server = S.ITEMS.filter((x) => x.kind === 'food').map((x) => [x.id.split('.').pop(), x.title]);
  assert.deepEqual(client, server);
});

// ---------- миски Васяна ----------
const LEVELS_SRC = readFileSync(new URL('../functions/_lib/levels.js', import.meta.url), 'utf8');
const HIDDEN = new Set([...LEVELS_SRC.matchAll(/code: '([a-z0-9]+)'[^\n]*hidden: true/g)].map((m) => m[1]));
const ACH_CODES = new Set([...LEVELS_SRC.matchAll(/\{ code: '([a-z0-9]+)'/g)].map((m) => m[1]));
for (const [kind, list, first] of [['bowl', 'BOWLS', 'steel'], ['box', 'BOXES', 'blue']]) {
  test(`${kind}: id и названия общие с vasyan.js, в том же порядке; первый бесплатный, за достижения — не продаются`, () => {
    const src = readFileSync(new URL('../vasyan.js', import.meta.url), 'utf8');
    const at = src.indexOf(`const ${list} = [`);
    const block = src.slice(at, src.indexOf('];', at));
    // на странице: secret — за тайное достижение, ach — за обычное
    const client = [...block.matchAll(/\{ id: '([a-z]+)', name: '([^']+)'(?:, (secret|ach): true)?/g)].map((m) => [m[1], m[2], m[3] || '']);
    const items = S.ITEMS.filter((x) => x.kind === kind);
    assert.deepEqual(client, items.map((x) => [x.id.split('.').pop(), x.title, x.ach ? (HIDDEN.has(x.ach) ? 'secret' : 'ach') : '']));
    assert.equal(items[0].id, `vasyan.${kind}.${first}`);
    assert.equal(items[0].price, 0);
    for (const x of items.filter((y) => y.ach)) { assert.equal(x.price, 0, x.id); assert.ok(ACH_CODES.has(x.ach), x.id + ' — нет такого достижения'); }
    for (const x of items.filter((y) => y.price)) assert.ok(x.price >= 30 && x.price <= 400 && !x.ach, x.id);
    assert.ok(items.some((x) => x.price) && items.some((x) => x.ach), 'есть и за рофланы, и за достижения');
    assert.equal(new Set(items.filter((x) => x.ach).map((x) => x.ach)).size, items.filter((x) => x.ach).length); // одно достижение — одна вещь
  });
}

test('лоток за обычное достижение: странице — его название, свой только с ним, не продаётся', async () => {
  const { env, db } = await setup();
  setXp(db, U, 5000);
  hasVasyan(db, U);
  const it = async (id) => S.shopView(await S.shopState(env, U)).items.find((x) => x.id === id);
  const retro = await it('vasyan.box.retro');
  assert.equal(retro.owned, false);
  assert.equal(retro.achieve, 'В ритме');
  assert.ok(!retro.secret);
  const no = await S.buy(env, U, 'vasyan.box.retro');
  assert.equal(no.err[0], 403);
  assert.match(no.err[1], /«В ритме»/);
  db.prepare('INSERT INTO achievements (user_id, code, tier, at) VALUES (?, ?, ?, 1)').run(U, 'rhythm', 1);
  assert.equal((await it('vasyan.box.retro')).owned, true);
  assert.ok((await S.buy(env, U, 'vasyan.box.retro')).already);
  // за рофланы — как миски
  const r = await S.buy(env, U, 'vasyan.box.tiger');
  assert.ok(r.ok && !r.already);
  assert.ok(S.shopView(r.st).items.find((x) => x.id === 'vasyan.box.tiger').owned);
  assert.equal((await it('vasyan.box.blue')).owned, true); // синий — у всех
});

test('миски: тайная — своя только с достижением, не продаётся и не выдаёт, какое достижение', async () => {
  const { env, db } = await setup();
  setXp(db, U, 5000); // 500 рофланов
  hasVasyan(db, U);
  const it = async (id) => S.shopView(await S.shopState(env, U)).items.find((x) => x.id === id);
  const moon = await it('vasyan.bowl.moon');
  assert.equal(moon.owned, false);
  assert.equal(moon.secret, true);
  assert.equal(moon.price, 0);
  assert.ok(!('ach' in moon) && !JSON.stringify(moon).includes('night')); // какое достижение — не говорим
  assert.equal((await S.buy(env, U, 'vasyan.bowl.moon')).err[0], 403); // купить нельзя
  const before = S.shopView(await S.shopState(env, U)).balance;
  db.prepare('INSERT INTO achievements (user_id, code, tier, at) VALUES (?, ?, ?, 1)').run(U, 'night', 1);
  assert.equal((await it('vasyan.bowl.moon')).owned, true);
  assert.ok((await S.buy(env, U, 'vasyan.bowl.moon')).already); // своя — «покупка» ничего не списывает
  assert.equal(S.shopView(await S.shopState(env, U)).balance, before + 15); // +15 — за само достижение (бронза)
  assert.equal((await it('vasyan.bowl.ref')).owned, false); // другая тайная — нет
  assert.equal((await it('vasyan.bowl.steel')).owned, true); // стальная — у всех
});

test('миски: обычная продаётся тем, у кого есть Васян', async () => {
  const { env, db } = await setup();
  setXp(db, U, 2000); // 200 рофланов
  setXp(db, V, 2000);
  assert.equal((await S.buy(env, V, 'vasyan.bowl.wood')).err[0], 403); // без Васяна
  hasVasyan(db, U);
  const r = await S.buy(env, U, 'vasyan.bowl.wood');
  assert.ok(r.ok && !r.already);
  const v = S.shopView(r.st);
  assert.equal(v.balance, 200 - 90);
  assert.ok(v.items.find((x) => x.id === 'vasyan.bowl.wood').owned);
  assert.equal((await S.wear(env, U, 'vasyan.bowl.wood')).err[0], 400); // миску ставит vasyan.js, сервер её не «надевает»
});

test('оформление за уровень в магазине не продаётся', () => {
  assert.ok(!S.ITEMS.some((x) => x.id.startsWith('look.')));
  assert.ok(!S.ITEMS.some((x) => x.sec === 'look'));
});

test('скидка кончилась, пока магазин открыт: по старой цене молча не списывает, с новой — покупает', async () => {
  const { env, db } = await setup();
  setXp(db, U, 4000); // 400 рофланов
  const sale = (until) => { db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('shop_sale', ?)").run(JSON.stringify({ id: 's1', pct: 60, sec: 'site', until })); S.forgetSale(); };
  sale(Date.now() + 3600e3);
  const shown = S.shopView(await S.shopState(env, U)).items.find((x) => x.id === 'site.bg.horizon').price;
  assert.equal(shown, 100);
  sale(Date.now() - 1); // кончилась, а страница ещё показывает 100
  const r = await S.buy(env, U, 'site.bg.horizon', { seen: shown });
  assert.equal(r.err && r.err[0], 409);
  assert.match(r.err[1], /250/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM shop_owned WHERE item = 'site.bg.horizon'").get().n, 0, 'ничего не куплено и не списано');
  assert.ok((await S.buy(env, U, 'site.bg.horizon', { seen: 250 })).ok, 'увидел новую цену — покупается');
  assert.ok((await S.buy(env, U, 'site.cursor.pixel')).ok, 'старая вкладка без цены — как раньше');
});

test('скидка: цена со скидкой при покупке и на странице, только в своём разделе, проверка процентов', async () => {
  const { env, db } = await setup();
  setXp(db, U, 1000); // 100 рофланов
  const sale = (pct, sec, until = Date.now() + 3600e3) => { db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('shop_sale', ?)").run(JSON.stringify({ id: 's1', pct, sec, until })); S.forgetSale(); };
  sale(60, 'wheel');
  let v = S.shopView(await S.shopState(env, U));
  assert.equal(v.items.find((x) => x.id === 'site.bg.horizon').price, 250, 'скидка на «Колесо» не трогает «Сайт»');
  sale(60, 'site');
  v = S.shopView(await S.shopState(env, U));
  const it = v.items.find((x) => x.id === 'site.bg.horizon');
  assert.deepEqual({ price: it.price, was: it.was }, { price: 100, was: 250 });
  assert.equal(v.sale.pct, 60);
  const r = await S.buy(env, U, 'site.bg.horizon');
  assert.ok(r.ok && !r.already);
  assert.equal(r.st.balance, 0);
  assert.equal(db.prepare("SELECT price FROM shop_owned WHERE item = 'site.bg.horizon'").get().price, 100);
  sale(60, 'site', Date.now() - 1);
  assert.equal(S.shopView(await S.shopState(env, U)).items.find((x) => x.id === 'site.bg.horizon').price, 250, 'кончилась — цена прежняя');
  const routes = makeShopRoutes({ json: (o, st) => ({ ...o, status: st || 200 }), fail: (st, error) => ({ status: st, error }), readBody: async (rq) => rq.body, adminActive: async () => true, isAdmin: async () => true, adminCandidate: () => true, adminLog: async () => {} });
  const me = { id: U, handle: 'admin' };
  assert.equal((await routes['PUT /admin/shop/sale']({ env, request: { body: { pct: 95, n: 1, unit: 'day' } }, me })).status, 400);
  const ok = await routes['PUT /admin/shop/sale']({ env, request: { body: { pct: 30, sec: 'wheel', n: 2, unit: 'day' } }, me });
  assert.equal(ok.ok, true);
  assert.equal((await S.readSale(env)).pct, 30);
  await routes['DELETE /admin/shop/sale']({ env, request: {}, me });
  assert.equal(await S.readSale(env), null);
});

test('заморозка: недельная видна сразу, а купленная её не съедает', async () => {
  const { env, db } = await setup();
  const NOW = Date.UTC(2026, 10, 25, 12); // среда, неделя с 23 ноября
  setXp(db, U, 2000, 5, 1); // 200 рофланов, одна заморозка
  db.prepare("UPDATE user_level SET freeze_week = '2026-11-16', tz = 'UTC' WHERE user_id = ?").run(U); // недельная за эту неделю ещё не записана
  assert.equal((await S.shopState(env, U, NOW)).freezes, 2, 'своя и недельная');
  const full = await S.buy(env, U, 'perk.freeze', { rid: 'aaa111', now: NOW });
  assert.match(full.err[1], /больше не помещается/);
  assert.equal((await S.shopState(env, U, NOW)).balance, 200, 'ничего не списано');
  // своих не осталось: при покупке сначала записывается недельная, купленная — сверху
  db.prepare('UPDATE user_level SET freezes = 0 WHERE user_id = ?').run(U);
  assert.equal((await S.shopState(env, U, NOW)).freezes, 1);
  const r = await S.buy(env, U, 'perk.freeze', { rid: 'bbb222', now: NOW });
  assert.ok(r.ok && !r.already);
  assert.deepEqual([r.st.freezes, r.st.balance], [2, 140]);
  const row = { ...db.prepare('SELECT freezes, freeze_week, streak_day, streak, best_streak FROM user_level WHERE user_id = ?').get(U) };
  assert.deepEqual([row.freezes, row.freeze_week], [2, '2026-11-23']);
  // первое действие недели второй раз её не прибавит
  assert.equal(streakStep({ ...row, streak: 3, streak_day: '2026-11-24', best_streak: 3 }, '2026-11-25').freezes, 2);
});

test('«Как заработать» сходится с балансом: подарки — всё, что пришло не покупкой', async () => {
  const { env, db } = await setup();
  await S.ensureShop(env);
  setXp(db, U, 1000); // 100 за опыт
  const log = db.prepare('INSERT INTO shop_log (id, user_id, item, delta, reason, note, by_id, at) VALUES (?, ?, NULL, ?, ?, NULL, NULL, 1)');
  log.run('g1', U, 40, 'admin');
  log.run('g2', U, 25, 'top'); // награда за топ недели из письма
  log.run('g3', U, 10, 'other');
  log.run('g4', U, -5, 'admin');
  assert.ok((await S.buy(env, U, 'site.cursor.pixel')).ok); // −80
  const v = S.shopView(await S.shopState(env, U));
  assert.deepEqual([v.gifts, v.spent], [40 + 25 + 10 - 5, 80]);
  assert.equal(v.earned.total + v.gifts - v.spent, v.balance);
});

test('Васян ушёл навсегда (отношения упали до нуля): его нет ни в магазине, ни в «Прогрессе», ни в письмах', async () => {
  const { env, db } = await setup();
  setXp(db, V, 9000, 25);
  assert.equal((await S.shopState(env, V)).vasyan, true);
  const api = makeShopRoutes({ json: (d, s = 200) => ({ status: s, d }), fail: (s, e) => ({ status: s, e }), adminCandidate: () => false, isAdmin: async () => false });
  assert.equal((await api['POST /shop/vasyan/gone']({ env, me: { id: V } })).status, 200);
  assert.equal((await api['POST /shop/vasyan/gone']({ env, me: { id: V } })).status, 200, 'второй раз — не ошибка');
  const st = await S.shopState(env, V);
  assert.equal(st.vasyan, false);
  assert.equal(S.shopView(st).vasyanGone, true);
  assert.equal(S.shopView(await S.shopState(env, U)).vasyanGone, false, 'у других — как было');
});

test('вернуть Васяна: письмо с извинениями и рофланы (VASYAN_BACK) — снова дома, списано один раз', async () => {
  const { env, db } = await setup();
  setXp(db, V, 40000, 25); // 4000 рофланов за опыт — хватит на два возврата
  setXp(db, U, 3000, 25); // 300 — на возврат не хватает
  const api = makeShopRoutes({ json: (d, s = 200) => ({ status: s, d }), fail: (s, e) => ({ status: s, e }), adminCandidate: () => false, isAdmin: async () => false, readBody: async (r) => r });
  const back = (id, letter) => api['POST /shop/vasyan/back']({ env, me: { id }, request: { letter } });
  // не уходил — возвращать некого, рофланы на месте
  assert.equal((await back(V, 'Прости меня, Васян!')).d.already, true);
  assert.equal((await S.shopState(env, V)).balance, 4000);
  await api['POST /shop/vasyan/gone']({ env, me: { id: V } });
  const gone = S.shopView(await S.shopState(env, V));
  assert.deepEqual([gone.vasyan, gone.vasyanGone, gone.vasyanBack, gone.vasyanBackPrice], [false, true, 0, S.VASYAN_BACK]);
  assert.equal((await back(V, 'Прости')).status, 400, 'одного слова мало');
  assert.equal((await back(V, '   ')).status, 400);
  assert.equal((await back(V, 'Возвращайся домой, котик')).status, 400, 'без извинений не считается');
  assert.equal((await back(V, 'x'.repeat(700) + ' прости')).status, 400, 'слишком длинное');
  assert.equal((await S.shopState(env, V)).balance, 4000, 'за отказ ничего не списано');
  const ok = await back(V, 'Васян, прости меня, я больше не буду тебя обливать!');
  assert.equal(ok.status, 200);
  assert.ok(ok.d.back > 0 && ok.d.vasyan && !ok.d.vasyanGone && !ok.d.already);
  assert.deepEqual([ok.d.balance, ok.d.spent, ok.d.vasyanBack], [4000 - S.VASYAN_BACK, S.VASYAN_BACK, ok.d.back]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM vasyan_gone').get().n, 0);
  assert.equal(db.prepare("SELECT delta FROM shop_log WHERE item = 'vasyan.back'").get().delta, -S.VASYAN_BACK);
  // второй раз (двойной клик, соседняя вкладка) — уже дома, второй раз не списывается
  const again = await back(V, 'Васян, прости меня ещё раз');
  assert.equal(again.d.already, true);
  assert.equal(again.d.back, ok.d.back);
  assert.equal((await S.shopState(env, V)).balance, 4000 - S.VASYAN_BACK);
  // по-английски и по-украински извиняться тоже можно
  await api['POST /shop/vasyan/gone']({ env, me: { id: V } });
  assert.equal((await back(V, 'Vasyan, I am so sorry')).status, 200);
  assert.equal((await S.shopState(env, V)).balance, 4000 - 2 * S.VASYAN_BACK);
  // рофланов мало — не вернуть, сколько не хватает — в ответе
  await api['POST /shop/vasyan/gone']({ env, me: { id: U } });
  const poor = await back(U, 'Васяне, пробач мені, будь ласка');
  assert.deepEqual([poor.status, poor.d.need], [409, S.VASYAN_BACK - 300]);
  assert.equal((await S.shopState(env, U)).vasyanGone, true, 'остался ушедшим');
  // в журнале админки — название, а не id
  assert.ok((await S.shopLog(env, { uid: V })).some((r) => r.item === 'vasyan.back' && r.title === 'Вернуть Васяна'));
});

test('строка ухода у того, у кого Васяна не было, ничего не значит: возвращать некого', async () => {
  const { env, db } = await setup();
  setXp(db, U, 9000, 3);
  await S.markVasyanGone(env, U);
  const v = S.shopView(await S.shopState(env, U));
  assert.deepEqual([v.vasyan, v.vasyanGone], [false, false]);
  assert.equal((await S.vasyanBack(env, U, 'Прости меня, пожалуйста')).err[0], 403);
  assert.equal((await S.shopState(env, U)).balance, 900);
});

// ---------- подарить Васяна ----------
test('Васян: подарок другу насовсем, письмо, назад не вернуть; админ забирает и передаёт', async () => {
  const { env, db } = await setup();
  hasVasyan(db, U);
  assert.equal((await S.vasyanGive(env, U, V)).err[0], 403, 'не друг');
  db.prepare("INSERT INTO friendships (a, b, status, created_at) VALUES (?, ?, 'accepted', 1)").run(U, V);
  assert.equal((await S.vasyanGive(env, V, U)).err[0], 403, 'у Васи Васяна нет');
  const r = await S.vasyanGive(env, U, V, 1000);
  assert.ok(r.ok);
  assert.equal(r.st.vasyan, false);
  assert.equal(r.st.vasyanGiven, true);
  assert.equal((await S.shopState(env, V)).vasyan, false, 'у друга — после того, как заберёт письмо');
  const letter = db.prepare("SELECT * FROM gifts WHERE id = ?").get('vasyan:' + V);
  assert.equal(letter.kind, 'vasyan');
  assert.ok(letter.title.includes('Юзер'));
  hasVasyan(db, V); // забрал письмо
  assert.equal((await S.shopState(env, V)).vasyan, true);
  assert.equal((await S.vasyanBack(env, U, 'прости меня, Васян, пожалуйста')).err[0], 403, 'отданного не вернуть за рофланы');
  assert.equal((await S.vasyanGive(env, U, V)).err[0], 403, 'уже не его');
  // тому, у кого Васян есть, дарить нельзя
  db.prepare('INSERT INTO users (id, username, uname, created_at) VALUES (?, ?, ?, ?)').run('c'.repeat(24), 'Третий', 'third', 3);
  db.prepare("INSERT INTO friendships (a, b, status, created_at) VALUES (?, ?, 'accepted', 1)").run(V, 'c'.repeat(24));
  hasVasyan(db, 'c'.repeat(24));
  assert.equal((await S.vasyanGive(env, V, 'c'.repeat(24))).err[0], 409);
  // админ: забрать у Васи, потом передать Юзеру, который отдавал (ему возвращается сразу)
  assert.ok((await S.vasyanTake(env, V)).ok);
  assert.equal((await S.shopState(env, V)).vasyan, false);
  assert.equal((await S.vasyanTake(env, V)).err[0], 409);
  const back = await S.vasyanGive(env, V, U, 2000, true);
  assert.ok(back.ok, 'админ передаёт и отнятого, и не другу');
  assert.equal((await S.shopState(env, U)).vasyan, true, 'Юзер отдавал — Васян вернулся сразу');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM vasyan_given WHERE user_id = ?').get(U).n, 0);
});

test('Васян: письмо не забрано — админ забирает его за человека, и котика можно передать', async () => {
  const { env, db } = await setup();
  for (let i = 0; i < 10; i++) db.prepare('INSERT INTO users (id, username, uname, created_at) VALUES (?, ?, ?, 0)').run('o' + i, 'Старый' + i, 'old' + i); // первые десять — они, а не U и V
  db.prepare("INSERT INTO gifts (id, to_id, kind, title, body, xp, at) VALUES (?, ?, 'vasyan', 'Котик', '', 0, 1)").run('vasyan:' + U, U);
  let st = await S.shopState(env, U);
  assert.equal(st.vasyan, false);
  assert.equal(st.vasyanMail, true);
  assert.equal(S.shopView(st).vasyanMail, true);
  assert.equal((await S.vasyanClaimFor(env, V)).err[0], 409, 'у Васи письма нет');
  const r = await S.vasyanClaimFor(env, U);
  assert.ok(r.ok);
  assert.equal(r.st.vasyan, true);
  assert.equal(r.st.vasyanMail, false);
  assert.ok((await S.vasyanGive(env, U, V, 5, true)).ok);
  assert.equal((await S.shopState(env, U)).vasyanMail, false, 'отданный Васян письмом не считается');
});

test('Васян: админ забрал — прежнему хозяину письмо «ушёл», получателю — «прошлый хозяин плохо относился»', async () => {
  const { env, db } = await setup();
  hasVasyan(db, U);
  const left = () => db.prepare("SELECT title, body, to_id FROM gifts WHERE id LIKE 'vasyan-left:%'").all();
  assert.ok((await S.vasyanGive(env, U, V, 10, true)).ok);
  assert.equal(left().length, 1);
  assert.equal(left()[0].to_id, U);
  assert.ok(left()[0].body.includes('плохо за ним смотрел'));
  const got = db.prepare("SELECT body FROM gifts WHERE id = ?").get('vasyan:' + V);
  assert.ok(got.body.includes('плохо относился'));
  hasVasyan(db, V);
  assert.ok((await S.vasyanTake(env, V, 20)).ok);
  assert.equal(left().length, 2, 'при простом «забрать» — тоже письмо');
});

test('Васян: сбой записи при передаче забранного не возвращает котика тому, у кого его забрали', async () => {
  const { env, db } = await setup();
  hasVasyan(db, U);
  assert.ok((await S.vasyanTake(env, U, 10)).ok);
  assert.equal((await S.shopState(env, U)).vasyan, false);
  const batch = env.DB.batch;
  // падает только пачка передачи (в ней 4 команды; чтения shopState идут другими пачками)
  env.DB.batch = async (list) => { if (list.length === 4) throw new Error('D1: сбой записи'); return batch(list); };
  await assert.rejects(S.vasyanGive(env, U, V, 20, true), /сбой записи/);
  env.DB.batch = batch;
  const st = await S.shopState(env, U);
  assert.equal(st.vasyan, false, 'Васяна у него забрали — неудачная передача его не возвращает');
  assert.equal(st.vasyanGiven, true);
});

test('Васян: первая десятка без письма (не заходит на сайт) — админ выдаёт, отношения видны', async () => {
  const { env, db } = await setup(); // U и V — первые два аккаунта
  const v0 = await S.vasyanAdminView(env, U);
  assert.equal(v0.has, false);
  assert.equal(v0.mail, true, 'письма нет, но Васян положен');
  assert.equal(v0.bond, null);
  assert.ok((await S.vasyanClaimFor(env, U)).ok);
  assert.equal((await S.vasyanAdminView(env, U)).has, true);
  assert.equal(db.prepare("SELECT claimed FROM gift_box WHERE gift_id = ?").get('vasyan:' + U).claimed, 1);
  assert.ok((await S.vasyanBondSet(env, U, 63.4, 100)).ok);
  const v1 = await S.vasyanAdminView(env, U);
  assert.equal(v1.bond, 63);
  assert.equal(v1.bondName, 'Любит');
  assert.equal(v1.bondAt, 100);
  assert.equal((await S.vasyanBondSet(env, U, 500, 200)).ok, true);
  assert.equal((await S.vasyanAdminView(env, U)).bond, 100, 'в пределах 0–100');
});
