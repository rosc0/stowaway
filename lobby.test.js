import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import { createLobby, pack, unpack, tidyName, tidyRoom } from './lobby.js';
import { reader, publishPacket, connectPacket } from './net.js';

// A pretend room: every message is delivered twice, as it is with two brokers.
function room(names) {
  const wires = new Map(), log = {}; let clock = 1000;
  const r = { players: {}, log, wires, pass(ms) { for (let t = 0; t < ms; t += 2000) { clock += 2000; for (const k in r.players) if (!r.asleep?.includes(k)) r.players[k].beat(); } } };
  for (const name of names) {
    const id = name.toLowerCase().padEnd(6, '0'), l = log[name] = { start: [], ask: [], left: [], refused: [], state: [] };
    r.players[name] = createLobby({ name, id, now: () => clock,
      connect(id, h) { wires.set(id, h); return { send(to, text) { for (const copy of [1, 2]) for (const [k, w] of wires) if (!to || k === to) if (!r.asleep?.some(a => a.toLowerCase().padEnd(6, '0') === k)) w.onText(text); }, close() { wires.delete(id); } }; },
      on: { change() {}, start: o => l.start.push(o.name), ask: p => l.ask.push(p.name), left: w => l.left.push(w), refused: (p, b) => l.refused.push([p.name, b]), state: s => l.state.push(s) } });
  }
  for (const h of wires.values()) h.onUp(true);
  return r;
}
const id = n => n.toLowerCase().padEnd(6, '0');
const five = ['Ana', 'Ben', 'Cat', 'Dan', 'Eve'];

test('five people see each other, and two pairs can play at once', () => {
  const r = room(five), p = r.players;
  for (const n of five) assert.deepEqual(p[n].people().map(x => x.name), five.filter(x => x !== n));
  p.Ana.ask(id('Ben')); p.Cat.ask(id('Dan'));
  assert.deepEqual(r.log.Ben.ask, ['Ana']);
  p.Ben.accept(id('Ana')); p.Dan.accept(id('Cat'));
  assert.deepEqual([r.log.Ana.start, r.log.Ben.start, r.log.Cat.start, r.log.Dan.start], [['Ben'], ['Ana'], ['Dan'], ['Cat']]);
  assert.deepEqual(p.Eve.people().map(x => x.state), ['busy', 'busy', 'busy', 'busy']);
  p.Eve.ask(id('Ana'));
  assert.deepEqual(r.log.Eve.refused, [['Ana', true]]);
  const g = L.newSide({}, 3), net = { shots: [{ n: 1, c: [[0, 0]], d: 5 }], events: [] };
  p.Ana.state(pack(g, net));
  assert.equal(r.log.Ben.state.length, 1); assert.equal(r.log.Dan.state.length, 0);
  assert.deepEqual(r.log.Ben.state[0].pieces, g.pieces);
});

test('asking each other at the same moment starts one match', () => {
  const r = room(['Ana', 'Ben']), { Ana, Ben } = r.players, held = [], ben = r.wires.get(id('Ben')), real = ben.onText;
  ben.onText = t => held.push(t);
  Ana.ask(id('Ben')); ben.onText = real; Ben.ask(id('Ana')); held.forEach(real);
  r.pass(4000);
  assert.deepEqual([r.log.Ana.start, r.log.Ben.start], [['Ben'], ['Ana']]);
});

test('saying no, changing your mind and leaving', () => {
  const r = room(['Ana', 'Ben']), { Ana, Ben } = r.players;
  Ana.ask(id('Ben')); Ben.refuse(id('Ana'));
  assert.deepEqual(r.log.Ana.refused, [['Ben', false]]);
  Ana.ask(id('Ben')); Ana.cancel();
  assert.equal(Ben.people()[0].state, 'free');
  Ana.ask(id('Ben')); Ben.accept(id('Ana'));
  Ben.close();
  assert.deepEqual(r.log.Ana.left, ['left']);
  assert.equal(Ana.playing, false);
});

test('a phone that goes quiet drops out of the match and the list', () => {
  const r = room(['Ana', 'Ben', 'Cat']), { Ana, Ben } = r.players;
  Ana.ask(id('Ben')); Ben.accept(id('Ana'));
  r.asleep = ['Ben']; r.pass(16000);
  assert.deepEqual(r.log.Ana.left, ['lost']);
  r.pass(10000);
  assert.deepEqual(r.players.Cat.people().map(p => p.name), ['Ana']);
});

test('rubbish from strangers is ignored', () => {
  const r = room(['Ana', 'Ben']), w = r.wires.get(id('Ana'));
  r.players.Ana.ask(id('Ben')); r.players.Ben.accept(id('Ana'));
  for (const t of ['', 'null', '[]', '{"from":3}', '{"from":"ben000","n":"x"}', '{"from":"ben000","n":1e15,"t":"state","mid":"wrong","s":{}}']) w.onText(t);
  assert.equal(r.log.Ana.state.length, 0);
  const good = pack(L.newSide({}, 1), { shots: [], events: [] });
  assert.ok(unpack(good));
  const g = L.newSide({}, 1); g.pieces = [];
  for (const a of [['noseShort', 0, 0], ['bodyCorner', 0, 1], ['engineTiny', 2, 2, 3]]) L.bond(g, L.add(g, ...a));
  const sent = unpack(JSON.parse(JSON.stringify(pack(g, { shots: [], events: [] })))); // a whole rocket survives the trip
  assert.deepEqual(sent.pieces, g.pieces); assert.equal(L.missiles({ ...g, pieces: sent.pieces }).length, 1);
  for (const bad of [{ h: 1e9 }, { p: [[1, 0, 0, 0, [[99, 0, 0, 0]]]] }, { p: [[1, 0, 0, 0, []]] }, { p: [[1, 0, 0, 0, 'x']] }, { o: [[9, 9]] }, { s: [{ n: 1, c: 'x', d: 1 }] }, { p: Array(99).fill([1, 1, 1, 1, 1]) }]) assert.equal(unpack({ ...good, ...bad }), null);
  assert.equal(tidyName('<b>Zoë</b> O\'Neil-Smythe'), 'bZoëb O\'Neil');
  assert.equal(tidyRoom(' Ross\'s House! '), 'ross-s-house');
});

test('messages survive being split and joined on the wire', () => {
  const got = [], read = reader((type, body) => got.push([type, body.length]));
  const long = publishPacket('a/b', 'x'.repeat(500)), all = new Uint8Array([...connectPacket('me'), ...long, ...long]);
  for (let i = 0; i < all.length; i += 7) read(all.slice(i, i + 7));
  assert.deepEqual(got.map(g => g[0]), [1, 3, 3]);
  assert.equal(got[1][1], 505);
});
