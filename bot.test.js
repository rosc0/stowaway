import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';
import * as Bot from './bot.js';

const legal = g => {
  const n = g.rules.size, seen = new Set();
  for (const p of g.pieces) {
    assert.equal(L.overHole(g, p), false, 'nothing rests on a hole');
    for (const [x, y] of L.absCells(p)) {
      assert.ok(x >= 0 && x < n && y >= -L.DOCK && y < n, 'inside the ship');
      assert.ok(!seen.has(x + ',' + y), 'no overlaps');
      seen.add(x + ',' + y);
    }
  }
};
function play(a, b, seed, limit = 600) {
  const sides = [L.newSide({}, seed), L.newSide({}, seed + 1000)], skill = [a, b], wait = [0, 0];
  for (let t = 0; t < limit && sides[0].hull && sides[1].hull; t += .1) for (const i of [0, 1]) {
    L.tick(sides[i], .1);
    if ((wait[i] += .1) >= Bot.DELAY[skill[i]]) { wait[i] = 0; Bot.act(sides[i], sides[1 - i], skill[i]); legal(sides[i]); }
  }
  return sides;
}

test('the bot only makes legal moves, and matches end', () => {
  for (let seed = 1; seed <= 8; seed++) assert.ok(play(3, 4, seed).some(s => !s.hull));
});

test('scrapping always gets rid of the crate, even a bent rocket', () => {
  for (let seed = 1; seed <= 25; seed++) play(2, 5, seed); // legal() checks that nothing is left outside the ship
});

test('the bot builds missiles at every skill, in every hold size', () => {
  for (const size of [5, 6, 7]) for (let skill = 1; skill <= 5; skill++) {
    let fired = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const g = L.newSide({ size }, seed), them = L.newSide({ size }, 9);
      for (let t = 0; t < 180; t += Bot.DELAY[skill]) { L.tick(g, Bot.DELAY[skill]); Bot.act(g, them, skill); legal(g); }
      fired += g.stats.launched;
    }
    assert.ok(fired > 0, `size ${size} skill ${skill}`);
  }
});

test('a much better bot nearly always wins', () => {
  let wins = 0;
  for (let seed = 1; seed <= 30; seed++) if (!play(1, 5, seed)[0].hull) wins++;
  assert.ok(wins >= 24, `${wins} of 30`); // a long rocket can still get lucky
});
