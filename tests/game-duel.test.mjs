// «Казуалстоун»: движок games/duel/engine.js — карты и герои, правила, повтор по ходам, боты
import test from 'node:test';
import assert from 'node:assert/strict';
import '../games/duel/engine.js';

const E = globalThis.CasualDuel;
const HEROES = E.HEROES.map((h) => h.id);
const card = (key) => E.BASE.find((c) => c.key === key);
const match = (seed, hero, diff) => {
  const bh = E.botHero(hero, seed);
  return E.init(seed, [hero, bh], [E.buildDeck(hero, seed), E.botDeck(bh, seed)], diff);
};

// пустой стол с полной маной: всё, что нужно проверке, кладётся явно
let uid = 1000;
function table(h0 = 'archon', h1 = 'archon') {
  const s = E.init(1, [h0, h1], [E.botDeck(h0, 1), E.botDeck(h1, 1)], 1);
  for (const p of s.sides) Object.assign(p, { hand: [], board: [], mana: 10, max: 10, used: false, played: 0, armor: 0, mull: false });
  // сценарии считают здоровье от своих чисел: баланс героев их не двигает
  for (const p of s.sides) p.hp = p.maxHp = { dealer: 26, ash: 31, archon: 27, blade: 24 }[p.hero];
  return s;
}
function on(s, side, key, more) {
  const c = card(key);
  const m = {
    ...structuredClone(c), id: ++uid, base: [c.atk, c.hp], maxHp: c.hp, box: c.kw === 'box', stealth: c.kw === 'stealth',
    frozen: false, spent: false, sick: false, attacks: 0, aura: 0, raged: false, ...more,
  };
  s.sides[side].board.push(m);
  return m;
}
const hand = (s, side, key) => s.sides[side].hand.push({ ...structuredClone(card(key)), id: ++uid }) - 1;
function go(s, move) {
  const before = JSON.stringify(s);
  const out = E.apply(s, s.side, move);
  assert.ok(out, 'ход по правилам: ' + JSON.stringify(move));
  assert.equal(JSON.stringify(s), before, 'вход не меняется');
  return out;
}
const no = (s, move, side = s.side) => assert.equal(E.apply(s, side, move), null, 'нельзя: ' + JSON.stringify(move));
const play = (s, key, to) => go(s, { t: 'play', i: hand(s, s.side, key), ...(to === undefined ? {} : { to }) });
const hit = (s, from, to) => go(s, { t: 'attack', from: from.id, to: to.id ?? to });
const at = (s, m) => s.sides[0].board.concat(s.sides[1].board).find((x) => x.id === m.id);
const has = (s, e) => s.events.filter((x) => x.e === e);

test('карты: 30 нейтральных и по 4 у героя, ни одна не повторяет другую и не пустышка', () => {
  const ids = ('dealer_dice dealer_joker dealer_wheel dealer_debtor ash_knight ash_urn ash_weeper ash_return ' +
    'archon_sentry archon_colossus archon_shield archon_hammer blade_shadow blade_twins blade_dash blade_runner ' +
    'imp hound mercenary witch golem raven leech frost bomber bard mimic wyvern titan storm potion dragon ' +
    'monk hook axe snare ambush counter digger map adept spark brute banner oracle ogre').split(' ');
  assert.deepEqual(E.BASE.map((c) => c.key).sort(), ids.sort());
  assert.equal(E.BASE.filter((c) => !c.hero).length, 30);
  for (const h of HEROES) assert.equal(E.BASE.filter((c) => c.hero === h).length, 4, h);
  const uniq = (list, what) => assert.equal(new Set(list).size, list.length, what);
  uniq(E.BASE.map((c) => c.name), 'имена');
  for (const c of E.BASE) assert.ok(c.art === c.key && c.text && (c.kw || c.fx || c.choose || c.over || c.type === 'weapon'), c.key);
  const minions = E.BASE.filter((c) => c.type === 'minion');
  uniq(minions.map((c) => `${c.cost} ${c.atk}/${c.hp}`), 'стоимость и статы');
  uniq(E.BASE.map((c) => `${c.type} ${c.kw || ''} ${c.fx?.on || ''} ${c.fx?.t || ''} ${c.over || ''} ${c.choose ? 'choose' : ''} ${c.type === 'weapon' ? c.atk : ''}`), 'механика');
});

test('герои: четыре разных — здоровье, свойство и сила', () => {
  assert.deepEqual(HEROES, ['dealer', 'ash', 'archon', 'blade']);
  assert.ok(E.HEROES.every((h) => h.hp === 30), 'здоровье у всех поровну, как в ХС');
  for (const f of [(h) => h.name, (h) => h.passive.text, (h) => h.power.text, (h) => h.power.fx.t]) {
    assert.equal(new Set(E.HEROES.map(f)).size, 4);
  }
  for (const h of HEROES) for (let seed = 0; seed < 30; seed++) assert.notEqual(E.botHero(h, seed), h);
});

test('колода: 20 карт, свои по две, нейтральные без повторов', () => {
  const deck = E.buildDeck('ash', 5);
  assert.equal(deck.length, 20);
  assert.equal(deck.filter((c) => c.hero === 'ash').length, 8);
  assert.equal(new Set(deck.filter((c) => !c.hero).map((c) => c.key)).size, 12);
  assert.deepEqual(E.buildDeck('ash', 5), deck);
});

test('старт: руки, здоровье по сложности, лишняя карта на трудных, один seed — одна партия', () => {
  for (let diff = 0; diff < 5; diff++) {
    const s = E.init(7, ['ash', 'archon'], [E.botDeck('ash', 7), E.botDeck('archon', 7)], diff);
    assert.equal(s.sides[0].hand.length, 4, '3 и добор первого хода');
    assert.equal(s.sides[1].hand.length, diff >= 3 ? 6 : 5, 'и монетка');
    assert.equal(s.sides[0].hp, 30);
    assert.equal(s.sides[1].armor, diff ? 5 : 0, 'второму — броня за ход вторым');
    assert.equal(s.sides[1].hp, Math.round(30 * [0.6, 1, 1.2, 1.4, 1.6][diff]));
    assert.deepEqual([s.winner, s.turn, s.side, s.sides[0].mana], [null, 1, 0, 1]);
  }
  assert.deepEqual(match(11, 'blade', 2), match(11, 'blade', 2));
  assert.notDeepEqual(match(11, 'blade', 2), match(12, 'blade', 2));
});

test('нельзя: чужой ход, не по мане, лишние поля, полный стол, конец партии', () => {
  const s = table();
  const i = hand(s, 0, 'golem');
  for (const m of [null, 'end', {}, { t: 'fly' }, { t: 'play', i: 9 }, { t: 'play', i, to: 'h1' }, { t: 'attack', from: 1, to: 'h1' }]) no(s, m);
  no(s, { t: 'end' }, 1);
  s.sides[0].mana = 2;
  no(s, { t: 'play', i });
  s.sides[0].mana = 10;
  for (let n = 0; n < 5; n++) on(s, 0, 'golem');
  no(s, { t: 'play', i });
  s.winner = 0;
  no(s, { t: 'end' });
  assert.deepEqual(E.moves(s, 0), []);
});

test('страж, рывок и натиск', () => {
  const s = table();
  const me = on(s, 0, 'titan'), guard = on(s, 1, 'golem'), other = on(s, 1, 'raven');
  no(s, { t: 'attack', from: me.id, to: 'h1' });
  no(s, { t: 'attack', from: me.id, to: other.id });
  assert.equal(has(hit(s, me, guard), 'attack').length, 1);
  const t = table();
  const foe = on(t, 1, 'raven');
  const rushed = play(t, 'hound').sides[0].board[0];
  const t2 = play(t, 'hound');
  no(t2, { t: 'attack', from: rushed.id, to: 'h1' });
  assert.ok(E.apply(t2, 0, { t: 'attack', from: t2.sides[0].board[0].id, to: foe.id }));
  const c = play(table(), 'blade_runner');
  assert.equal(hit(c, c.sides[0].board[0], 'h1').sides[1].hp, 25);
  const g = play(table(), 'golem');
  no(g, { t: 'attack', from: g.sides[0].board[0].id, to: 'h1' });
});

test('щит, яд, вампиризм, двойной удар, холод, скрытность', () => {
  let s = table();
  const titan = on(s, 1, 'titan'), merc = on(s, 0, 'mercenary');
  s = hit(s, merc, titan);
  assert.equal(at(s, titan).box, false, 'щит принял и яд');
  assert.equal(at(s, titan).hp, 7);

  s = table();
  const big = on(s, 1, 'dragon');
  s = hit(s, on(s, 0, 'mercenary'), big);
  assert.equal(at(s, big), undefined, 'яд убивает');

  s = table();
  s.sides[0].hp = 10;
  s = hit(s, on(s, 0, 'leech'), 'h1');
  assert.equal(s.sides[0].hp, 13);
  assert.equal(has(s, 'heal')[0].n, 3);

  s = table();
  const twins = on(s, 0, 'blade_twins');
  s = hit(hit(s, twins, 'h1'), twins, 'h1');
  no(s, { t: 'attack', from: twins.id, to: 'h1' });

  s = table();
  const victim = on(s, 1, 'golem');
  s = hit(s, on(s, 0, 'frost'), victim);
  s = go(s, { t: 'end' });
  no(s, { t: 'attack', from: victim.id, to: 'h0' });
  s = go(go(s, { t: 'end' }), { t: 'end' });
  assert.ok(E.apply(s, 1, { t: 'attack', from: victim.id, to: s.sides[0].board[0].id }), 'оттаял');

  s = table();
  const hidden = on(s, 1, 'blade_shadow'), a = on(s, 0, 'bard');
  no(s, { t: 'attack', from: a.id, to: hidden.id });
  const i = hand(s, 0, 'blade_dash');
  no(s, { t: 'play', i, to: hidden.id });
  s = go(go(s, { t: 'end' }), { t: 'attack', from: hidden.id, to: 'h0' });
  assert.equal(at(s, hidden).stealth, false);
});

test('напоследок, в конце хода, выход и заклинания', () => {
  let s = table();
  on(s, 0, 'imp');
  s = hit(s, s.sides[0].board[0], on(s, 1, 'golem'));
  assert.equal(s.sides[1].hp, 25, 'бес: 2 урона герою');

  s = table();
  let n = s.sides[0].hand.length;
  s = hit(s, on(s, 0, 'mimic', { hp: 1 }), on(s, 1, 'golem'));
  assert.equal(s.sides[0].hand.length, n + 1);

  s = table();
  const knight = on(s, 0, 'ash_knight'), wall = on(s, 1, 'golem');
  s = hit(s, knight, wall);
  assert.deepEqual([s.sides[0].board[0].key, s.sides[0].board[0].hp, s.sides[0].grave.length], ['ash_knight', 1, 0]);
  s.sides[0].board[0].sick = false;
  s = hit(s, s.sides[0].board[0], wall);
  assert.deepEqual([s.sides[0].board.length, s.sides[0].grave.length], [0, 1], 'второй раз — насовсем');
  s = play(s, 'ash_return');
  assert.deepEqual([s.sides[0].board[0].key, s.sides[0].board[0].hp], ['ash_knight', 2]);
  no(s, { t: 'play', i: hand(s, 0, 'ash_return') });

  s = table();
  const urn = on(s, 1, 'ash_urn', { hp: 1 });
  s = hit(s, on(s, 0, 'golem'), urn);
  assert.deepEqual(s.sides[1].board.map((m) => [m.key, m.atk, m.hp]), [['king', 3, 3]]);

  s = table();
  s.sides[0].hp = 10;
  on(s, 0, 'bard');
  on(s, 0, 'archon_sentry');
  s = go(s, { t: 'end' });
  assert.equal(s.sides[0].hp, 12);
  assert.equal(s.sides[0].armor, 2, 'часовой и стальной строй');

  s = table();
  on(s, 0, 'dealer_debtor');
  s = go(s, { t: 'end' });
  assert.equal(s.sides[0].hp, 26);

  s = table();
  const prey = on(s, 1, 'dragon');
  s = play(s, 'witch', prey.id);
  assert.deepEqual([at(s, prey).key, at(s, prey).atk, at(s, prey).fx], ['toad', 1, null]);
  assert.equal(has(s, 'morph').length, 1);

  s = table();
  const back = on(s, 1, 'golem', { hp: 2 });
  n = s.sides[1].hand.length;
  s = play(s, 'wyvern', back.id);
  assert.equal(at(s, back), undefined);
  assert.deepEqual([s.sides[1].hand.length, s.sides[1].hand.at(-1).hp], [n + 1, 6]);

  s = table();
  const small = on(s, 1, 'raven'), large = on(s, 1, 'titan', { box: false });
  const i = hand(s, 0, 'archon_hammer');
  no(s, { t: 'play', i, to: small.id });
  s = go(s, { t: 'play', i, to: large.id });
  assert.equal(at(s, large), undefined);

  s = table();
  on(s, 0, 'bard');
  on(s, 1, 'bard');
  s = play(s, 'storm');
  assert.equal(s.sides[0].board[0].hp + s.sides[1].board[0].hp, 2);
  s.sides[0].mana = 10;
  s = play(s, 'archon_colossus');
  assert.equal(s.sides[1].board.length, 0);

  s = table();
  on(s, 0, 'bard');
  s = play(s, 'archon_shield');
  assert.deepEqual([s.sides[0].board[0].box, s.sides[0].armor], [true, 2]);
  s = play(s, 'potion', s.sides[0].board[0].id);
  assert.deepEqual([s.sides[0].board[0].atk, s.sides[0].board[0].hp], [3, 6]);
  s.sides[0].mana = 10;
  s = play(s, 'dragon');
  assert.equal(s.sides[1].hp, 22);

  s = table();
  const lamb = on(s, 0, 'imp');
  n = s.sides[0].hand.length;
  s = play(s, 'ash_weeper', lamb.id);
  assert.deepEqual([s.sides[0].hand.length, at(s, lamb), s.sides[1].hp], [n + 2, undefined, 25]);
});

test('в конце хода: герой без здоровья не отлечивается следующим свойством', () => {
  let s = table();
  s.sides[0].hp = 1;
  on(s, 0, 'dealer_debtor');
  on(s, 0, 'bard');
  s = go(s, { t: 'end' });
  assert.deepEqual([s.winner, has(s, 'heal').length], [1, 0]);
});

test('комбо, случайность и свойства героев', () => {
  let s = table('blade');
  s = play(s, 'blade_dash', 'h1');
  assert.equal(s.sides[1].hp, 25, 'первой — 2 урона');
  s = play(s, 'blade_dash', 'h1');
  assert.equal(s.sides[1].hp, 19, 'комбо 4 и разгон 2');
  const n = s.sides[0].hand.length;
  s = play(s, 'blade_shadow');
  assert.equal(s.sides[0].hand.length, n + 1);

  s = table('dealer');
  on(s, 1, 'golem');
  const a = play(s, 'dealer_dice'), b = play(s, 'dealer_dice');
  assert.deepEqual(a.sides[1], b.sides[1], 'кости из seed');
  assert.ok(has(a, 'damage')[0].n >= 3 && has(a, 'damage')[0].n <= 4);
  assert.notEqual(a.rng, s.rng);
  assert.equal(has(play(s, 'dealer_wheel'), 'damage').length, 6);
  const j = play(table(), 'dealer_joker').sides[0].board[0];
  assert.ok(j.atk >= 3 && j.atk <= 4 && j.hp >= 3 && j.hp <= 4);
  const d = go(go(table('dealer'), { t: 'end' }), { t: 'end' });
  assert.equal(d.events.filter((e) => e.e === 'damage' && e.to === 'h1').length, 1, 'счастливая кость');

  s = table('ash');
  s = go(s, { t: 'power' });
  assert.equal(s.sides[0].board[0].key, 'husk');
  no(s, { t: 'power' });
  s = go(go(s, { t: 'end' }), { t: 'end' });
  const wall = on(s, 1, 'golem');
  s = hit(s, s.sides[0].board[0], wall);
  assert.equal(s.sides[1].hp, 26, 'прах к праху');
  s = table('archon');
  s = go(s, { t: 'power' });
  assert.deepEqual([s.sides[0].armor, s.sides[0].mana, has(s, 'power').length], [3, 8, 1]);
  s = table('blade');
  s = go(s, { t: 'power', to: 'h1' });
  assert.equal(s.sides[1].hp, 26);
  s = table('dealer');
  const weak = on(s, 1, 'imp');
  on(s, 1, 'golem');
  assert.equal(has(go(s, { t: 'power' }), 'damage')[0].to, weak.id ?? weak, 'бросок бьёт самого слабого');
});

test('броня, сгорание, усталость, предел ходов', () => {
  let s = table();
  s.sides[1].armor = 4;
  s = hit(s, on(s, 0, 'titan'), 'h1');
  assert.deepEqual([s.sides[1].armor, s.sides[1].hp], [0, 25]);

  s = table();
  for (let i = 0; i < 8; i++) hand(s, 1, 'imp');
  const left = s.sides[1].deck.length;
  s = go(s, { t: 'end' });
  assert.equal(has(s, 'burn').length, 1);
  assert.deepEqual([s.sides[1].hand.length, s.sides[1].deck.length], [8, left - 1]);

  s = table();
  s.sides[1].deck = [];
  s = go(s, { t: 'end' });
  assert.equal(s.sides[1].hp, 26);
  s = go(go(s, { t: 'end' }), { t: 'end' });
  assert.equal(s.sides[1].hp, 24, 'растёт');
  s.sides[0].deck = [];
  s.sides[0].hp = 1;
  s = go(s, { t: 'end' });
  assert.equal(s.winner, 1);

  s = table();
  s.turn = 60;
  s.sides[1].hp = 3;
  assert.equal(go(s, { t: 'end' }).winner, 0);
});

test('повтор по одним ходам игрока даёт ту же партию', () => {
  for (const hero of HEROES) {
    let s = match(42, hero, 2);
    const mine = [];
    while (s.winner === null) {
      const m = E.bot(s, s.side);
      if (s.side === 0) mine.push(m);
      s = E.apply(s, s.side, m);
    }
    let r = match(42, hero, 2), k = 0;
    while (r.winner === null) r = E.apply(r, r.side, r.side === 0 ? JSON.parse(JSON.stringify(mine[k++])) : E.bot(r, 1));
    assert.deepEqual(r, s);
    assert.equal(k, mine.length);
  }
});

test('бот не подглядывает в чужие руку и колоду', () => {
  let s = match(9, 'ash', 4);
  for (let n = 0; n < 60 && s.winner === null; n++) {
    const blind = structuredClone(s);
    const other = blind.sides[1 - s.side];
    other.hand = [];
    other.deck = [];
    blind.sides[s.side].deck.reverse();
    blind.rng = 0;
    assert.deepEqual(E.bot(blind, s.side), E.bot(s, s.side));
    s = E.apply(s, s.side, E.bot(s, s.side));
  }
});

test('боты: партии всегда кончаются, силы героев сравнимы, трудность растёт', () => {
  const N = 150, rate = [];
  for (let diff = 0; diff < 5; diff++) {
    let total = 0;
    for (const hero of HEROES) {
      let wins = 0;
      for (let seed = 0; seed < N; seed++) {
        let s = match(seed, hero, diff), steps = 0;
        while (s.winner === null) {
          s = E.apply(s, s.side, E.bot(s, s.side));
          assert.ok(s && ++steps < 1000, `${hero} ${diff} ${seed}`);
        }
        assert.ok(s.turn <= 60);
        if (s.winner === 0) wins++;
      }
      total += wins;
      if (diff === 1) assert.ok(wins / N > 0.33 && wins / N < 0.85, `${hero}: ${wins / N}`);
      if (diff === 4) assert.ok(wins / N > 0.1, `${hero} на последней: ${wins / N}`);
    }
    rate.push(total / (N * HEROES.length));
  }
  assert.ok(rate[0] > 0.85 && rate[1] > 0.42 && rate[2] > 0.3, rate.join(' '));
  assert.ok(rate[4] > 0.15 && rate[4] < 0.55, rate.join(' '));
  for (let d = 1; d < 5; d++) assert.ok(rate[d] < rate[d - 1], rate.join(' '));
});

// ---------- сервер ----------
test('сервер: партию ведёт сервер, скрытое не уходит, итог засчитывается один раз', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { makeDuelRoutes, V } = await import('../functions/_lib/game-duel.js');
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } } }; // как D1: у каждого запроса пачки есть meta.changes
  const given = [];
  const routes = makeDuelRoutes({ json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => r,
    lvGive: async (e, r, me, id, items) => { given.push(...items.map((x) => x.kind)); return { gained: 30 }; } });
  const call = (path, body, id = 'u1') => routes['POST /games/duel/' + path]({ env, request: body, me: { id } });
  const clean = (s) => {
    assert.ok(!('seed' in s) && !('rng' in s) && !('nextId' in s));
    assert.ok(s.sides.every((p) => p.deck.every((c) => !Object.keys(c).length)));
    assert.ok(s.sides[1].hand.every((c) => c.hidden && !c.key) && s.sides[1].secrets.every((c) => c.hidden && !c.key));
    assert.ok(s.events.every((e) => !(e.side === 1 && (e.e === 'draw' || e.e === 'secret') && !e.card.hidden)));
  };

  // старая страница не присылает версию
  assert.match((await call('start', { diff: 1, hero: 'ash' })).error, /Обнови страницу/);
  const g = await call('start', { diff: 1, hero: 'ash', v: V });
  assert.equal(g.state.sides[0].hero, 'ash');
  assert.ok(g.v === V && !g.seed && !g.deck);
  clean(g.state);
  assert.equal((await call('finish', { run: g.run, v: V })).status, 400);
  assert.equal((await call('move', { run: g.run, v: V - 1, ver: 0, move: { t: 'end' } })).status, 409);
  assert.equal((await call('move', { run: g.run, v: V, ver: 0, move: { t: 'play', i: 99 } })).status, 400);
  assert.equal((await call('move', { run: g.run, v: V, ver: 0, move: { t: 'end' } }, 'u2')).status, 409);

  // игрок играет как жадный бот по тому, что видит
  let s = g.state, ver = 0, n = 0;
  while (s.winner === null) {
    const d = await call('move', { run: g.run, v: V, ver, move: globalThis.CasualDuel.bot(s, 0) });
    assert.ok(d.log && d.ver === ver + 1 && ++n < 500, JSON.stringify(d).slice(0, 200));
    d.log.forEach(clean);
    ver = d.ver;
    s = d.log.at(-1);
    assert.ok(s.side === 0 || s.winner !== null);
  }
  // повтор с прежней версией ход не делает
  const again = await call('move', { run: g.run, v: V, ver: 0, move: { t: 'end' } });
  assert.ok(again.ver === ver && !again.log && again.state.winner === s.winner);

  const done = await call('finish', { run: g.run, v: V });
  assert.deepEqual(done, { saved: true, win: s.winner === 0, diff: 1, xp: 30 });
  assert.deepEqual(given, s.winner === 0 ? ['duel_play', 'duel_win'] : ['duel_play']);
  assert.equal((await call('finish', { run: g.run, v: V })).status, 409);
  assert.equal(db.prepare('SELECT games FROM duel_days').get().games, 1);
});

// ---------- новые механики ----------
const weapon = (s, side, atk, dur) => { s.sides[side].weapon = { key: 'hook', art: 'hook', name: 'Крюк', atk, hp: dur }; };

test('замена карт: только до первого хода, монетка не меняется, колода та же длина', () => {
  let s = E.init(3, ['ash', 'blade'], [E.botDeck('ash', 3), E.botDeck('blade', 3)], 1);
  assert.equal(E.moves(s, 0).length, 16);
  no(s, { t: 'end' });
  const before = s.sides[0].hand.map((c) => c.id), deck = s.sides[0].deck.length;
  s = go(s, { t: 'mulligan', i: 5 });
  assert.equal(s.sides[0].hand.length, 4);
  assert.equal(s.sides[0].deck.length, deck);
  assert.deepEqual([before[1], before[3]], s.sides[0].hand.slice(0, 2).map((c) => c.id));
  assert.ok(!E.moves(s, 0).some((m) => m.t === 'mulligan'));
  s = go(s, { t: 'end' });
  const coin = s.sides[1].hand.findIndex((c) => c.coin);
  assert.ok(E.moves(s, 1).every((m) => !(m.i & (1 << coin))));
  s = go(s, { t: 'mulligan', i: 0 });
  s = go(s, { t: 'play', i: coin });
  assert.equal(s.sides[1].mana, 2);
});

test('немота: свойства и усиления пропадают, в руку боец возвращается целым', () => {
  let s = table();
  const g = on(s, 1, 'golem', { atk: 5, hp: 9, maxHp: 9 });
  s = play(s, 'monk', g.id);
  assert.deepEqual([at(s, g).kw, at(s, g).atk, at(s, g).hp, at(s, g).fx], [null, 2, 6, null]);
  s = play(s, 'wyvern', g.id);
  assert.equal(s.sides[1].hand.at(-1).kw, 'guard');
});

test('оружие: герой бьёт раз в ход, получает ответ, прочность тратится; страж обязателен', () => {
  let s = table();
  s = play(s, 'axe');
  const g = on(s, 1, 'golem');
  no(s, { t: 'attack', from: 'h0', to: 'h1' });
  s = go(s, { t: 'attack', from: 'h0', to: g.id });
  assert.deepEqual([at(s, g).hp, s.sides[0].hp, s.sides[0].weapon.hp], [2, 25, 1]);
  no(s, { t: 'attack', from: 'h0', to: g.id });
  s.sides[0].swung = false;
  s = go(s, { t: 'attack', from: 'h0', to: g.id });
  assert.equal(s.sides[0].weapon, null);
});

test('секреты: капкан, засада и зеркало срабатывают один раз', () => {
  let s = table();
  weapon(s, 0, 2, 2);
  const h = on(s, 0, 'hound');
  s.sides[1].secrets.push({ ...structuredClone(card('snare')), id: ++uid });
  s = go(s, { t: 'attack', from: h.id, to: 'h1' });
  assert.equal(at(s, h), undefined);
  assert.equal(s.sides[1].hp, 27);
  assert.equal(s.sides[1].secrets.length, 0);
  s.sides[1].secrets.push({ ...structuredClone(card('ambush')), id: ++uid }, { ...structuredClone(card('counter')), id: ++uid });
  s = play(s, 'golem');
  assert.equal(s.sides[0].board.at(-1).hp, 2);
  s = play(s, 'spark', 'h1');
  assert.equal(s.sides[1].hp, 27);
  assert.equal(s.sides[0].over, 1);
  s = play(s, 'snare');
  assert.equal(s.sides[0].secrets.length, 1);
  no(s, { t: 'play', i: hand(s, 0, 'snare') });
});

test('раскопка, урон от чар, перегрузка, аура, выбор из двух, исступление', () => {
  let s = table();
  s = play(s, 'map');
  assert.equal(s.sides[0].pending.length, 3);
  assert.deepEqual(E.moves(s, 0).map((m) => m.t), ['pick', 'pick', 'pick']);
  const name = s.sides[0].pending[1].name;
  s = go(s, { t: 'pick', i: 1 });
  assert.equal(s.sides[0].hand.at(-1).name, name);

  s = table();
  on(s, 0, 'adept');
  s = play(s, 'spark', 'h1');
  assert.equal(s.sides[1].hp, 23);
  s = go(s, { t: 'end' });
  s = go(s, { t: 'end' });
  assert.equal(s.sides[0].mana, s.sides[0].max - 1);

  s = table();
  const h = on(s, 0, 'hound');
  s = play(s, 'banner');
  assert.equal(at(s, h).atk, 4);
  s = play(s, 'storm');
  assert.equal(at(s, h), undefined);

  s = table();
  const i = hand(s, 0, 'oracle');
  s = go(s, { t: 'play', i, o: 1 });
  assert.deepEqual([s.sides[0].board[0].atk, s.sides[0].board[0].hp], [4, 4]);

  s = table();
  const o = on(s, 1, 'ogre');
  s = play(s, 'blade_dash', o.id);
  assert.deepEqual([at(s, o).atk, at(s, o).hp], [6, 4]);
});
