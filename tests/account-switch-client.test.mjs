import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, from, to) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));

function owners(store) {
  const code = cut(src('friends.js'), "  const CATS_AT_KEY = 'ocenshik.catsAt.v1'", '  function saveLocalRatingsQuiet()');
  const ls = (k) => (k in store ? store[k] : null);
  const put = (k, v) => { if (v == null) delete store[k]; else store[k] = v; };
  const readJSON = (k, d) => JSON.parse(ls(k) || 'null') || d;
  const ctx = {
    lsGet: ls, lsSet: put, readJSON, F: { me: null }, STARTERS: [{ id: 'start', name: 'start', criteria: [] }],
    PUSHED_KEY: 'pushed', DELETED_KEY: 'del', MAX_CATS: 40, MAX_CRIT: 10, keyOf: (v) => String(v).toLowerCase(),
    state: { user: { id: 'pb' }, cats: JSON.parse(ls('ocenshik.cats.v2') || '[]') }, form: {}, renderForm() {}, renderBoard() {},
    parseCats: (d) => d.items, serializeCats: () => ctx.state.cats,
    saveLocalCats: () => put('ocenshik.cats.v2', JSON.stringify(ctx.state.cats)),
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, to: (id) => ctx.switchOwner(id), get: (k) => readJSON(k, null), run: (js) => vm.runInContext(js, ctx) };
}

test('categories and deletion marks stay with their account', () => {
  const o = owners({ 'ocenshik.catsAt.v1': '{"A":5}', 'ocenshik.cats.v2': '[{"id":"a"}]', del: '[{"id":"r1"}]', 'ocenshik.catsDeleted.v1': '[{"id":"c1"}]' });
  o.to('B');
  assert.deepEqual(o.get('ocenshik.cats.v2').map((c) => c.id), ['start']);
  assert.deepEqual(o.get('del'), []);
  assert.deepEqual(o.get('ocenshik.catsDeleted.v1'), []);
  o.to('A');
  assert.deepEqual(o.get('ocenshik.cats.v2'), [{ id: 'a' }]);
  assert.deepEqual(o.get('del'), [{ id: 'r1' }]);
  assert.deepEqual(o.get('ocenshik.catsDeleted.v1'), [{ id: 'c1' }]);
});

test('marks shared by several accounts are set aside, not sent and not dropped', () => {
  const o = owners({ 'ocenshik.catsAt.v1': '{"A":5,"B":9}', del: '[{"id":"r1"}]' });
  o.to('B');
  assert.deepEqual(o.get('del'), []);
  assert.deepEqual(o.get('casualhub.dataStash.v1').unknown.deleted, [{ id: 'r1' }]);
});

test('a starter list is never stamped or pushed over the account categories', () => {
  // A edited categories last, B synced last before A: the owner is whoever pushed last
  const o = owners({ 'ocenshik.catsAt.v1': '{"A":9,"B":5}', pushed: '{"A":10,"B":3}', 'ocenshik.cats.v2': '[{"id":"a","name":"a","criteria":[]}]' });
  o.to('B');
  o.ctx.F.me = { id: 'B' };
  // unifyCats rebuilds B's category from a rating (one criterion of two), then the delayed save stamps it
  o.ctx.state.cats.push({ id: 'k1', name: 'Mine', criteria: [{ id: '1', name: '1' }] });
  o.run('setCatsAt(Date.now())');
  assert.equal(o.run('catsPayload()'), undefined);
  assert.equal(o.run('catsAt()'), 0);
  const server = [{ id: 'k1', name: 'Mine', criteria: [{ id: '1', name: '1' }, { id: '2', name: '2' }] }, { id: 'k2', name: 'Other', criteria: [] }];
  o.ctx.pullCats({ at: 7, items: server, deleted: [] });
  assert.equal(JSON.stringify(o.ctx.state.cats), JSON.stringify(server));
  assert.equal(o.run('catsAt()'), 7);
});

test('a deletion made before the login was confirmed moves to its account', () => {
  const o = owners({ 'ocenshik.catsAt.v1': '{"A":5}', del: '[{"id":"ra","by":"pa"},{"id":"rb","by":"pb"}]' });
  o.to('B');
  assert.deepEqual(o.get('del').map((d) => d.id), ['rb']);
  assert.deepEqual(o.get('casualhub.dataStash.v1').A.deleted.map((d) => d.id), ['ra']);
});

test('ratings of another account are not duplicates and cannot be removed', () => {
  const s = src('opinion/app.js');
  const ctx = {
    state: { mode: 'local', user: { id: 'B' }, ratings: [{ id: '1', nameKey: 'x', cat: 'c', author: { id: 'A' } }] },
    form: { name: 'x', cat: 'c', editingId: null }, keyOf: (v) => v, formFullName: () => 'x',
  };
  vm.createContext(ctx);
  vm.runInContext(cut(s, 'function findDup()', '/* ---------- Focus keeping') + cut(s, 'function foreignRating(r)', 'const VIS_LABEL'), ctx);
  assert.equal(ctx.findDup(), null);
  assert.equal(ctx.foreignRating(ctx.state.ratings[0]), true);
  ctx.state.user = { id: 'A' };
  assert.equal(ctx.findDup().id, '1');
});

test('wheel plans: a late response for the previous account is dropped', async () => {
  const code = cut(src('wheel/app.js'), '  let plansPulling = null', '  // ', 0);
  const store = { u: { id: 'A', serverId: 'sa' }, t: { A: 'ta', B: 'tb' } };
  const waiting = [];
  const ctx = {
    PLAN_USER_KEY: 'u', PLAN_TOKENS_KEY: 't', readLS: (k) => store[k], renderPlans() {}, Date, Promise,
    fetch: () => new Promise((res) => waiting.push((ratings) => res({ ok: true, json: async () => ({ ratings }) }))),
  };
  vm.createContext(ctx);
  vm.runInContext('let plansRemote = null, planSid = "";\n' + code, ctx);
  const flush = () => new Promise((r) => setTimeout(r, 0));
  ctx.pullPlans();
  await flush();
  store.u = { id: 'B', serverId: 'sb' };
  ctx.pullPlans();
  await flush();
  waiting[1]([{ id: 'b' }]);
  await flush();
  waiting[0]([{ id: 'a' }]);
  await flush();
  assert.equal(vm.runInContext('plansRemote.ratings[0].id', ctx), 'b');
});
