// Защита от злоупотреблений: потолок сокетов в комнатах, объём фото, предел тела запроса и попытки 2FA.
// node --test tests/security-caps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.WebSocketRequestResponsePair ||= class {};
globalThis.WebSocketPair ||= class { constructor() { const s = () => { let a; return { send() {}, close() {}, serializeAttachment(v) { a = v; }, deserializeAttachment: () => a }; }; this[0] = s(); this[1] = s(); } };
const { LotRoomDO, PresenceDO } = await import('../rt/worker.js');

const ctx = () => {
  const socks = [];
  return { setWebSocketAutoResponse() {}, acceptWebSocket(ws, tags) { socks.push({ ws, tags }); }, getWebSockets: (tag) => socks.filter((x) => !tag || x.tags.includes(tag)).map((x) => x.ws), getTags: (ws) => socks.find((x) => x.ws === ws).tags, storage: { get: async () => undefined, put: async () => {}, getAlarm: async () => null, setAlarm: async () => {} } };
};
const req = (h) => ({ url: 'https://rt/ws', headers: new Headers({ upgrade: 'websocket', ...h }) });
// в Node нет ответа 101: удачное подключение видно по принятому сокету
const open = async (room, h, path) => { try { return (await room.fetch({ ...req(h), ...(path ? { url: 'https://rt' + path } : {}) })).status; } catch (e) { if (e instanceof RangeError) return 101; throw e; } };

test('комната чата: не больше 500 сокетов с одной сети, другим сетям место есть', async () => {
  const room = new LotRoomDO(ctx(), {});
  for (let i = 0; i < 500; i++) assert.equal(await open(room, { 'x-rt-ip': `2001:db8:1:2::${i + 1}` }, '/chat/ws'), 101);
  assert.equal(await open(room, { 'x-rt-ip': '2001:db8:1:2::9999' }, '/chat/ws'), 429);
  assert.equal(await open(room, { 'x-rt-ip': '203.0.113.5' }, '/chat/ws'), 101);
});

test('присутствие: гости одной сети ограничены и не пишутся в базу при подключении, вошедший проходит', async () => {
  let writes = 0;
  const stmt = { bind() { return this; }, async run() { writes++; }, async first() { return null; }, async all() { return { results: [] }; } };
  const room = new PresenceDO(ctx(), { DB: { prepare: () => stmt, batch: async (q) => q.map(() => ({ results: [{ n: 0 }] })) } });
  const guest = (i) => open(room, { 'x-rt-ip': '203.0.113.7', 'x-rt-guest': 'guest0000000' + i });
  for (let i = 0; i < 40; i++) assert.equal(await guest(i), 101);
  assert.equal(await guest(40), 429);
  assert.equal(writes, 0);
  assert.equal(await open(room, { 'x-rt-ip': '203.0.113.8', 'x-rt-guest': 'guest0000000z' }), 101);
  assert.equal(await open(room, { 'x-rt-ip': '203.0.113.7', 'x-rt-uid': 'a'.repeat(24) }), 101);
});

test('тело запроса читается с пределом, а не целиком', () => {
  assert.match(readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8'), /readCapped\(request, MAX_BODY\)/);
});
