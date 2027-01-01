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
  assert.equal(L.dropIntoChute(g, p), true);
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
