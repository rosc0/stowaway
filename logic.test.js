import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const empty = (rules) => { const g = L.newSide(rules, 7); g.pieces = []; return g; };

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
  const g = empty(), p = L.add(g, 'bodyCorner', 2, 2), before = JSON.stringify(p);
  for (let i = 0; i < 4; i++) assert.ok(L.rotate(g, p, 2, 2));
  assert.equal(JSON.stringify(p), before);
  const h = empty({ size: 5 }), q = L.add(h, 'junkPlank', 0, 0);
  for (let y = -2; y < 5; y++) for (let x = 0; x < 5; x++) if (!(y === 0 && x < 3)) L.add(h, 'engineTiny', x, y);
  assert.equal(L.rotate(h, q, 1, 0), false);
});

// Put parts down in order, locking each one.
const build = (g, parts) => { let p; for (const a of parts) { p = L.add(g, ...a); L.bond(g, p); } return p; };

test('a nose and an engine are enough, in all four directions', () => {
  for (let r = 0; r < 4; r++) {
    const g = empty(), at = (x, y) => { const v = L.spun([x, y], r); return [v[0] + (r === 1 || r === 2 ? 5 : 0), v[1] + (r >= 2 ? 5 : 0)]; };
    build(g, [['noseSlim', ...at(0, 0), r], ['bodySlim', ...at(0, 2), r]]);
    assert.equal(L.missiles(g).length, 0);
    build(g, [['engineTiny', ...at(0, 4), r]]);
    assert.equal(g.pieces.length, 1);
    assert.equal(L.clampsOf(g.pieces[0]).length, 2);
    const them = empty(), [m] = L.launch(g, them);
    assert.equal(m.damage, 8);
    L.tick(them, 5);
    assert.equal(them.hull, 52);
    assert.equal(g.pieces.length, 0);
  }
  const g = empty();
  build(g, [['noseShort', 0, 0], ['engineTiny', 0, 1]]);
  assert.equal(L.missiles(g)[0].damage, 2);
});

test('a snake round a corner is one rocket that moves and turns as one', () => {
  const g = empty();
  const p = build(g, [['noseShort', 1, 1], ['bodyShort', 1, 2], ['bodyCorner', 1, 3], ['engineSlim', 3, 4, 3]]);
  assert.equal(g.pieces.length, 1);
  assert.equal(L.cellsOf(p).length, 7);
  assert.equal(L.missiles(g).length, 1);
  const before = L.absCells(p).map(String).sort();
  L.slide(g, p, p.x - 1, p.y);
  assert.deepEqual(L.absCells(p).map(([x, y]) => `${x + 1},${y}`).sort(), before);
  L.slide(g, p, p.x + 1, p.y);
  for (let i = 0; i < 4; i++) assert.ok(L.rotate(g, p, 1, 3, true));
  assert.equal(new Set(L.absCells(p).map(String)).size, 7);
  assert.equal(L.clampsOf(p).length, 3);
  assert.equal(L.portsOf(p).length, 0);
});

test('joining two half-built rockets in any turn keeps every square where it was', () => {
  for (let r = 0; r < 4; r++) {
    const g = empty();
    const a = L.add(g, 'bodySlim', 2, 2), b = L.add(g, 'noseSlim', 2, 0);
    for (let i = 0; i < r; i++) { const [c] = L.absCells(a); if (i % 2) L.rotate(g, a, ...c, true); }
    Object.assign(a, { x: 2, y: 2 + (a.r ? 1 : 0) }); // a middle is the same either way up
    const cells = [...L.absCells(a), ...L.absCells(b)].map(String).sort();
    if (L.bond(g, a)) assert.deepEqual(L.absCells(a).map(String).sort(), cells);
  }
  const g = empty();
  const e = L.add(g, 'engineLong', 2, 5, 3), n = L.add(g, 'noseLong', 2, 2, 3);
  const cells = [...L.absCells(e), ...L.absCells(n)].map(String).sort();
  assert.equal(L.bond(g, n), 1);
  assert.deepEqual(L.absCells(n).map(String).sort(), cells);
});

test('two noses or two engines never share a rocket', () => {
  const g = empty();
  build(g, [['noseSlim', 0, 0], ['bodySlim', 0, 2], ['noseShort', 0, 4, 2]]);
  assert.equal(g.pieces.length, 2);
  assert.equal(L.missiles(g).length, 0);
});

test('parts lock when put down, not while sliding past', () => {
  const g = empty(), n = L.add(g, 'noseSlim', 0, 0), b = L.add(g, 'bodySlim', 2, 2);
  L.slide(g, b, 0, 2);
  assert.equal(L.contacts(g, b).length, 1);
  assert.equal(g.pieces.length, 2);
  L.settle(g, b); L.bond(g, b);
  assert.equal(g.pieces.length, 1);
  assert.ok(!g.pieces.includes(n));
});

test('longer is always stronger, and more so each time', () => {
  const g = empty(), hit = n => L.powerOf(g, { shape: 'rocket', x: 0, y: 0, r: 0, parts: Array(n).fill({ shape: 'bodyShort', x: 0, y: 0, r: 0 }) });
  for (let n = 3; n < 25; n++) { assert.ok(hit(n) > hit(n - 1)); assert.ok(hit(n + 2) - hit(n) >= hit(n) - hit(n - 2)); }
  assert.ok(hit(12) < L.RULES.hull && hit(13) >= L.RULES.hull);
});

test('one hit loses the whole rocket, and missiles often go for rockets', () => {
  let hits = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const g = L.newSide({ beltSeconds: 1e6 }, seed); g.pieces = [];
    build(g, [['noseShort', 2, 1], ['bodySlim', 2, 2], ['bodyShort', 2, 4]]);
    L.add(g, 'junkBox', 4, 0);
    L.aim(g, 3); const [e] = L.tick(g, 5);
    if (e.smashed.some(L.isRocket)) { hits++; assert.equal(g.pieces.filter(L.isRocket).length, 0); }
  }
  assert.ok(hits > 70 && hits < 135, `${hits} of 200`);
});

test('a blocked dock dents the hull, and enough jams sink you', () => {
  const g = empty();
  assert.ok(L.deliver(g).piece);
  assert.ok(L.deliver(g).jam);
  assert.equal(g.hull, 54);
  for (let i = 0; i < 9; i++) L.deliver(g);
  assert.equal(g.hull, 0);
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
  build(g, [['noseSlim', 0, 0], ['bodySlim', 0, 2], ['engineTiny', 0, 4]]);
  assert.equal(L.missiles(g).length, 1);
  g.holes = [[0, 4]];
  assert.equal(L.missiles(g).length, 0);
});

test('a missile warns first, then smashes every crate it touches and holes each square', () => {
  const g = empty({ beltSeconds: 1e6 });
  const { cells } = L.aim(g, 8);
  assert.equal(cells.length, 3);
  for (const c of cells) L.add(g, 'engineTiny', ...c);
  assert.equal(L.tick(g, 3.5).length, 0);
  const [e] = L.tick(g, 1);
  assert.equal(e.smashed.length, 3);
  assert.deepEqual(g.holes, cells);
  assert.equal(g.pieces.length, 0);
  assert.equal(g.hull, 52);
  g.coins = 50;
  L.repair(g, ...cells[0]);
  assert.deepEqual(g.holes, cells.slice(1)); // one patch, one square
});

test('blasts are joined up, on solid floor, and grow with damage and time', () => {
  const g = empty();
  assert.ok(L.blastSize(g, 16) > L.blastSize(g, 5));
  const early = L.blastSize(g, 8); g.t = L.RULES.growSeconds;
  assert.equal(L.blastSize(g, 8), early * 2);
  for (let seed = 1; seed <= 40; seed++) {
    const s = L.newSide({}, seed);
    for (let i = 0; i < 6; i++) {
      const holes = s.holes.map(String), { cells } = L.aim(s, 12);
      cells.forEach(([x, y], n) => {
        assert.ok(x >= 0 && x < 6 && y >= 0 && y < 6 && !holes.includes(x + ',' + y));
        if (n) assert.ok(cells.slice(0, n).some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1));
      });
      s.holes.push(...cells);
    }
  }
});
