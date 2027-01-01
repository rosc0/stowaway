import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const empty = (rules) => { const g = L.newGame(rules, 7); g.pieces = []; return g; };

test('crates slide round others, never through them', () => {
  const g = empty();
  for (const x of [0, 3]) L.add(g, 'junkPlank', x, 2); // wall right across the hold
  const p = L.add(g, 'engineTiny', 0, 0);
  L.slide(g, p, 0, 5);
  assert.deepEqual([p.x, p.y], [0, 1]);
  g.pieces.splice(1, 1);                              // open the right half
  L.slide(g, p, 0, 5);
  assert.deepEqual([p.x, p.y], [0, 1], 'no darting the long way round');
  const path = [[4, 1], [4, 3], [0, 5]].flatMap(t => L.slide(g, p, ...t)); // led round
  assert.deepEqual([p.x, p.y], [0, 5]);
  let [x, y] = [0, 1];
  for (const [a, b] of path) { assert.equal(Math.abs(a - x) + Math.abs(b - y), 1); [x, y] = [a, b]; }
});

test('walls hold, and only the chute opens below', () => {
  const g = empty(), p = L.add(g, 'engineTiny', 2, 2);
  L.slide(g, p, -5, 2); assert.equal(p.x, 0);
  L.slide(g, p, 0, 9);  assert.equal(p.y === 6 ? p.x >= 4 : p.y === 5, true);
  L.slide(g, p, 5, 9);  assert.deepEqual([p.x, p.y], [5, 6]);
  assert.equal(L.dropIntoChute(g, p), 1); // one coin per square
  assert.equal(g.pieces.length, 0);
});

test('every shape fits the dock and can be turned to fit the chute', () => {
  for (const shape of Object.keys(L.SHAPES)) {
    const g = empty(), p = L.add(g, shape, 0, -2);
    assert.ok(L.fits(g, p, 0, -2), shape + ' dock');
    L.slide(g, p, 2, 2);
    let ok = false;
    for (let i = 0; i < 4 && !ok; i++) {
      L.slide(g, p, 4, 8); L.slide(g, p, 5, 8);
      ok = L.dropIntoChute(g, p);
      if (!ok) { L.slide(g, p, 2, 2); const c = L.absCells(p)[0]; assert.ok(L.rotate(g, p, ...c)); }
    }
    assert.ok(ok, shape + ' chute');
  }
});

test('four turns bring a crate home; a boxed-in crate will not turn', () => {
  const g = empty(), p = L.add(g, 'bodyTank', 2, 2), before = JSON.stringify(p);
  for (let i = 0; i < 4; i++) assert.ok(L.rotate(g, p, 2, 2));
  assert.equal(JSON.stringify(p), before);
  const h = empty({ size: 5 }), q = L.add(h, 'junkPlank', 0, 0);
  for (let y = -2; y < 5; y++) for (let x = 0; x < 5; x++) if (!(y === 0 && x < 3)) L.add(h, 'engineTiny', x, y);
  assert.equal(L.rotate(h, q, 1, 0), false);
});

test('missiles work in all four directions and need a body', () => {
  for (let r = 0; r < 4; r++) {
    const g = empty(), at = (x, y) => { const v = L.spun([x, y], r); return [v[0] + (r === 1 || r === 2 ? 5 : 0), v[1] + (r >= 2 ? 5 : 0)]; };
    L.add(g, 'noseSlim', ...at(0, 0), r);
    L.add(g, 'engineTiny', ...at(0, 2), r);
    assert.equal(L.missiles(g).length, 0);
    g.pieces.pop();
    L.add(g, 'bodySlim', ...at(0, 2), r);
    L.add(g, 'engineTiny', ...at(0, 4), r);
    assert.equal(L.joints(g).length, 2);
    assert.equal(L.launch(g)[0].damage, 5);
    assert.equal(g.theirs, 55);
    assert.equal(g.pieces.length, 0);
  }
});

test('a body works upside down', () => {
  const g = empty();
  L.add(g, 'noseSlim', 2, 0); L.add(g, 'bodySlim', 2, 3, 2); L.add(g, 'engineTiny', 2, 4);
  assert.equal(L.missiles(g).length, 1);
});

test('a blocked dock dents the hull, and enough jams lose the match', () => {
  const g = empty();
  assert.ok(L.deliver(g).piece);
  assert.ok(L.deliver(g).jam);
  assert.equal(g.mine, 17);
  for (let i = 0; i < 9; i++) L.deliver(g);
  assert.equal(g.over, 'lost');
});

test('the belt speeds up but has a floor', () => {
  const g = empty(), a = L.beltTime(g);
  g.t = 1e5;
  assert.ok(L.beltTime(g) < a && L.beltTime(g) >= a * 0.55 - 1e-9);
});

test('crates pass over holes but come to rest on solid floor', () => {
  const g = empty(), p = L.add(g, 'bodySlim', 0, 0);
  g.holes = [[2, 0], [3, 0], [3, 1]];
  const path = L.slide(g, p, 5, 0);
  assert.deepEqual(path, [[1,0],[2,0],[3,0],[4,0],[5,0]]);
  L.slide(g, p, 3, 0);
  assert.equal(L.overHole(g, p), true);
  assert.equal(L.settle(g, p), 'moved');
  assert.equal(L.overHole(g, p), false);
  assert.equal(L.settle(g, p), 'stayed');
});

test('crates still block crates, even out over the holes', () => {
  const g = empty(), p = L.add(g, 'engineTiny', 0, 0);
  for (let y = 0; y < 6; y++) { g.holes.push([1, y]); L.add(g, 'engineTiny', 2, y); }
  L.slide(g, p, 2, 0);
  assert.deepEqual([p.x, p.y], [1, 0]);
});

test('a resting crate will not turn onto a hole, a held one will', () => {
  const g = empty(), p = L.add(g, 'bodySlim', 2, 2);
  for (let y = 0; y < 6; y++) for (const x of [0, 1, 3, 4]) g.holes.push([x, y]);
  assert.equal(L.rotate(g, p, 2, 2), false);
  assert.equal(L.rotate(g, p, 2, 2, true), true);
});

test('with no floor left a crate can still reach the chute, and with nowhere to rest it sinks', () => {
  const g = empty(), p = L.add(g, 'junkBox', 0, -2);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) g.holes.push([x, y]);
  L.slide(g, p, 4, 5);
  assert.equal(L.dropIntoChute(g, p), 4);
  assert.equal(g.coins, 4);
  const q = L.add(g, 'engineTiny', 3, 3);
  for (const [x, y] of [[2,3],[4,3],[3,2],[3,4]]) L.add(g, 'engineTiny', x, y);
  assert.equal(L.settle(g, q), 'sank');
});

test('repairs cost coins', () => {
  const g = empty();
  g.holes = [[1, 1]]; g.coins = L.RULES.repairCost - 1;
  assert.equal(L.repair(g, 1, 1), false);
  g.coins = L.RULES.repairCost + 2;
  assert.equal(L.repair(g, 1, 1), true);
  assert.deepEqual([g.coins, g.holes.length], [2, 0]);
});

test('coins have no ceiling', () => {
  const g = empty();
  for (let i = 0; i < 30; i++) { const p = L.add(g, 'junkBox', 4, 4); L.slide(g, p, 4, 5); L.dropIntoChute(g, p); }
  assert.equal(g.coins, 120);
});

test('a missile held out over a hole is not ready', () => {
  const g = empty();
  L.add(g, 'noseSlim', 0, 0); L.add(g, 'bodySlim', 0, 2); L.add(g, 'engineTiny', 0, 4);
  assert.equal(L.missiles(g).length, 1);
  g.holes = [[0, 4]];
  assert.equal(L.missiles(g).length, 0);
});

test('a shell warns first, then smashes every crate it touches and holes each square', () => {
  const g = empty({ beltSeconds: 1e6 });
  let e = [];
  while (!e.length) e = L.tick(g, .1);
  const cells = e[0].aimed;
  assert.equal(cells.length, 2);
  for (const c of cells) L.add(g, 'engineTiny', ...c);
  e = L.tick(g, 3.5); assert.equal(e.length, 0);
  e = L.tick(g, 1);
  assert.equal(e[0].smashed.length, 2);
  assert.deepEqual(g.holes, cells);
  assert.equal(g.pieces.length, 0);
  assert.equal(g.mine, 19);
  g.coins = 50;
  L.repair(g, ...cells[0]);
  assert.deepEqual(g.holes, [cells[1]]); // one patch, one square
});

test('blasts grow by the minute, stay joined up and only target solid floor', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = L.newGame({ beltSeconds: 1e6, myHull: 1e6 }, seed), sizes = [];
    while (g.t < 190) for (const e of L.tick(g, .1)) if (e.aimed) {
      const holes = g.holes.map(String);
      if (holes.length < 20) sizes.push([g.t, e.aimed.length]);
      e.aimed.forEach(([x, y], i) => {
        assert.ok(x >= 0 && x < 6 && y >= 0 && y < 6);
        if (holes.length < 36) assert.ok(!holes.includes(x + ',' + y));
        if (i) assert.ok(e.aimed.slice(0, i).some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1));
      });
    }
    assert.ok(sizes.every(([t, n]) => n <= Math.min(4, 2 + Math.floor(t / 60))));
    assert.equal(sizes[0][1], 2);
  }
});

test('shells can be turned off', () => {
  const g = empty({ shellSeconds: 0, beltSeconds: 1e6 });
  for (let i = 0; i < 1000; i++) L.tick(g, 1);
  assert.equal(g.holes.length, 0);
});
