// «Казуалстоун» 1×1 с другом: functions/_lib/game-duel-pvp.js (SQLite в памяти, тот же вид, что у D1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDuelPvpRoutes, TURN_TTL } from '../functions/_lib/game-duel-pvp.js';

const D = globalThis.CasualDuel;

async function setup() {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    sql,
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => (/^\s*SELECT/i.test(sql) ? { results: db.prepare(sql).all(...args), meta: {} }
      : { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
  db.exec('CREATE TABLE users (id TEXT, username TEXT, uname TEXT)');
  db.exec('CREATE TABLE friendships (a TEXT, b TEXT, status TEXT)');
  for (const [id, name] of [['u1', 'Аня'], ['u2', 'Боря'], ['u3', 'Чужой']]) db.prepare('INSERT INTO users VALUES (?, ?, ?)').run(id, name, id);
  db.prepare("INSERT INTO friendships VALUES ('u1', 'u2', 'accepted')").run();
  const given = [], poked = [];
  const routes = makeDuelPvpRoutes({
    json: (o) => o, fail: (status, error) => ({ status, error }), readBody: async (r) => r.body,
    link: async (e, x, y) => { const [a, b] = x < y ? [x, y] : [y, x]; return db.prepare('SELECT status FROM friendships WHERE a = ? AND b = ?').get(a, b) ?? null; },
    lvGive: async (e, r, me, uid, items) => { given.push([uid, ...items.map((x) => x.kind)]); },
    poke: async (e, uid) => { poked.push(uid); },
  });
  const post = (id, path, body) => routes['POST /games/duel/pvp/' + path]({ env, request: { body }, me: { id } });
  const list = (id) => routes['GET /games/duel/pvp']({ env, me: { id } });
  const state = (id, game, ver = 0) => routes['GET /games/duel/pvp/state']({ env, request: { url: `https://x/api?id=${game}&ver=${ver}` }, me: { id } });
  return { db, given, poked, post, list, state };
}

async function started() {
  const t = await setup();
  const { id } = await t.post('u1', 'new', { friend: 'u2', hero: 'ash' });
  await t.post('u2', 'join', { id, hero: 'blade' });
  const r = t.db.prepare('SELECT first FROM duel_pvp WHERE id = ?').get(id);
  const first = r.first, second = first === 'u1' ? 'u2' : 'u1';
  await t.post(first, 'move', { id, ver: 1, move: { t: 'mulligan', i: 0 } });
  return { ...t, id, first, second };
}

test('вызвать можно только друга; вызов виден обоим, принять может лишь тот, кого звали', async () => {
  const t = await setup();
  assert.equal((await t.post('u1', 'new', { friend: 'u3' })).status, 403);
  assert.equal((await t.post('u1', 'new', { friend: 'u1' })).status, 403);
  const { id } = await t.post('u1', 'new', { friend: 'u2', hero: 'ash' });
  assert.deepEqual(t.poked, ['u2']);
  assert.equal((await t.list('u1')).list[0].mine, true);
  assert.equal((await t.list('u2')).list[0].mine, false);
  assert.equal((await t.post('u1', 'join', { id })).status, 409);
  assert.equal((await t.post('u3', 'join', { id })).status, 409);
  assert.equal((await t.state('u3', id)).status, 404);
  const d = await t.post('u2', 'join', { id, hero: 'blade' });
  assert.equal(d.status, 'play');
  assert.equal(d.state.sides[0].hero, 'blade'); // свой герой — всегда первым
  assert.equal(d.state.sides[1].hero, 'ash');
  assert.deepEqual(t.poked, ['u2', 'u1']);
  assert.equal((await t.post('u2', 'join', { id })).status, 409);
});

test('чужая рука, порядок колод и зерно наружу не уходят', async () => {
  const t = await started();
  for (const uid of ['u1', 'u2']) {
    const d = await t.state(uid, t.id);
    const [me, foe] = d.state.sides;
    assert.ok(me.hand.every((c) => c.name));
    assert.ok(foe.hand.every((c) => c.hidden && !c.name));
    assert.ok([...me.deck, ...foe.deck].every((c) => !c.name && !c.key));
    assert.equal(d.state.rng, undefined);
    assert.equal(d.state.seed, undefined);
  }
});

test('ходят по очереди, сервер проверяет ход; второй видит его зеркально и без взятой карты', async () => {
  const t = await started();
  const a = await t.state(t.first, t.id), b = await t.state(t.second, t.id);
  assert.equal(a.state.side, 0);
  assert.equal(b.state.side, 1);
  assert.equal(D.moves(b.state, 0).length, 0);
  assert.equal((await t.post(t.second, 'move', { id: t.id, ver: b.ver, move: { t: 'end' } })).status, 400);
  assert.equal((await t.post(t.first, 'move', { id: t.id, ver: a.ver, move: { t: 'attack', from: 999, to: 'h1' } })).status, 400);
  const pokes = t.poked.length;
  const after = await t.post(t.first, 'move', { id: t.id, ver: a.ver, move: { t: 'end' } });
  assert.deepEqual(t.poked.slice(pokes), [t.second]); // сопернику — сразу «я сходил»
  assert.equal(after.ver, a.ver + 1);
  assert.equal(after.state.side, 1);
  const seen = await t.state(t.second, t.id, b.ver);
  assert.equal(seen.state.side, 0);
  assert.equal(seen.log.length, 1);
  const mine = await t.state(t.first, t.id, a.ver);
  const draw = mine.log[0].state.events.find((e) => e.e === 'draw');
  assert.equal(draw.side, 1);
  assert.equal(draw.card.name, undefined);
  assert.equal((await t.state(t.second, t.id, seen.ver)).same, true);
  // ход с устаревшей версией не применяется
  assert.equal((await t.post(t.first, 'move', { id: t.id, ver: a.ver, move: { t: 'end' } })).ver, a.ver + 1);
});

test('партию можно доиграть: цель «h1» у второго игрока — герой первого; обоим только «сыграл»', async () => {
  const t = await started();
  let ver = 2, hits = 0;
  for (let n = 0; n < 1500; n++) {
    const uid = (await t.state(t.first, t.id)).state.side === 0 ? t.first : t.second;
    const d = await t.state(uid, t.id);
    if (d.status === 'done') break;
    const move = D.bot(d.state, 0); // жадный игрок ходит по тому, что видит
    if (move.to === 'h1') hits++;
    const next = await t.post(uid, 'move', { id: t.id, ver, move });
    assert.ok(next.ver > ver, JSON.stringify(move) + ' ' + next.error);
    ver = next.ver;
  }
  const a = await t.state(t.first, t.id), b = await t.state(t.second, t.id);
  assert.equal(a.status, 'done');
  assert.equal(a.state.winner, 1 - b.state.winner);
  assert.ok(hits > 0);
  assert.deepEqual(t.given.map((x) => x[0]).sort(), ['u1', 'u2']);
  assert.ok(t.given.every((x) => x.includes('duel_play') && !x.includes('duel_win')));
  assert.equal(t.db.prepare('SELECT SUM(rated_best) AS n FROM duel_days').get().n, 0);
});

test('сдача, отмена вызова и вышедшее время', async () => {
  const t = await started();
  await t.post(t.first, 'leave', { id: t.id });
  assert.equal((await t.state(t.second, t.id)).state.winner, 0);
  assert.equal(t.given.length, 0); // сдались на первом ходу — это не бой

  const u = await started();
  u.db.prepare('UPDATE duel_pvp SET at = ?').run(Date.now() - TURN_TTL - 1000);
  const late = await u.state(u.second, u.id);
  assert.equal(late.status, 'done');
  assert.equal(late.state.winner, 0); // молчал тот, чей ход

  const v = await setup();
  const { id } = await v.post('u1', 'new', { friend: 'u2' });
  await v.post('u2', 'leave', { id });
  assert.equal((await v.post('u2', 'join', { id })).status, 409);
  assert.equal((await v.list('u1')).list.length, 0);
});

test('бой с другом своими колодами: негодную не берут, годная идёт в партию', async () => {
  const t = await setup(), E = globalThis.CasualDuel;
  const cards = E.pool('ash').flatMap((c) => [c.key, c.key]).slice(0, E.DECK);
  assert.equal((await t.post('u1', 'new', { friend: 'u2', hero: 'ash', cards: cards.slice(1) })).status, 400);
  const { id } = await t.post('u1', 'new', { friend: 'u2', hero: 'ash', cards });
  assert.equal((await t.post('u2', 'join', { id, hero: 'blade', cards: ['imp'] })).status, 400);
  await t.post('u2', 'join', { id, hero: 'blade' });
  const r = t.db.prepare('SELECT first, state FROM duel_pvp WHERE id = ?').get(id);
  const side = JSON.parse(r.state).sides[r.first === 'u1' ? 0 : 1];
  assert.ok(side.deck.concat(side.hand.filter((c) => !c.coin)).every((c) => cards.includes(c.key)));
});
