// Stowaway rules. Pure functions on a plain JSON game state: no drawing, no DOM.
// Coordinates: the hold is x 0..size-1, y 0..size-1. The loading dock is y -2..-1.
// The scrap chute is row y === size, under the two right-hand columns.

export const DOCK = 2;
export const CHUTE = 2;

// Shapes face up. cells: squares filled. spine: [x, y, art]. ports: [x, y, dx, dy] joints.
export const SHAPES = {
  noseSlim:   { kind: 'nose',   cells: [[0,0],[0,1]],             spine: [[0,0,'tip'],[0,1,'collar']], ports: [[0,1,0,1]] },
  noseWide:   { kind: 'nose',   cells: [[1,0],[0,1],[1,1],[2,1]], spine: [[1,0,'tip'],[1,1,'collar']], ports: [[1,1,0,1]] },
  bodySlim:   { kind: 'body',   cells: [[0,0],[0,1]],             spine: [[0,0,'tube'],[0,1,'tube']],  ports: [[0,0,0,-1],[0,1,0,1]] },
  bodyTank:   { kind: 'body',   cells: [[0,0],[0,1],[1,1]],       spine: [[0,0,'tube'],[0,1,'tube']],  ports: [[0,0,0,-1],[0,1,0,1]] },
  engineTiny: { kind: 'engine', cells: [[0,0]],                   spine: [[0,0,'bell']],               ports: [[0,0,0,-1]] },
  engineFin:  { kind: 'engine', cells: [[0,0],[0,1],[1,1]],       spine: [[0,0,'tube'],[0,1,'bell']],  ports: [[0,0,0,-1]] },
  engineWide: { kind: 'engine', cells: [[1,0],[0,1],[1,1],[2,1]], spine: [[1,0,'tube'],[1,1,'bell']],  ports: [[1,0,0,-1]] },
  junkBox:    { kind: 'junk', cells: [[0,0],[1,0],[0,1],[1,1]], spine: [], ports: [] },
  junkPlank:  { kind: 'junk', cells: [[0,0],[1,0],[2,0]],       spine: [], ports: [] },
  junkCorner: { kind: 'junk', cells: [[0,0],[0,1],[1,1]],       spine: [], ports: [] },
  junkStep:   { kind: 'junk', cells: [[1,0],[2,0],[0,1],[1,1]], spine: [], ports: [] },
};

// Everything worth fiddling with lives here.
export const RULES = {
  size: 6,            // hold is size x size
  beltSeconds: 7,     // time between crates at the start
  junkPerBag: 2,      // junk crates per bag of nose + body + body + engine
  fastest: 0.55,      // belt never gets quicker than this share of beltSeconds
  rampSeconds: 400,   // higher = gentler speed-up
  hull: 60,
  jamDamage: 6,
  ejectDamage: 4,
  extraBodyBonus: 5,
  warning: 4,         // seconds a marker shows before a missile lands
  blastPer: 4,        // one blast square for this much missile damage...
  growSeconds: 60,    // ...and one more for each of these that has passed
  skill: 3,           // enemy skill, 1 to 5
  coinsPerSquare: 1,  // scrap value
  repairCost: 4,      // coins to patch one hole
};

const turn = ([x, y]) => [-y, x];
export const spun = (v, r) => { for (let i = 0; i < (r & 3); i++) v = turn(v); return v; };
export const cellsOf = (p, r = p.r) => SHAPES[p.shape].cells.map(c => spun(c, r));
export const absCells = p => cellsOf(p).map(([x, y]) => [x + p.x, y + p.y]);
export const portsOf = p => SHAPES[p.shape].ports.map(([x, y, dx, dy]) => {
  const [a, b] = spun([x, y], p.r), [c, d] = spun([dx, dy], p.r);
  return [a + p.x, b + p.y, c, d];
});
export const pieceAt = (g, x, y) => g.pieces.find(p => absCells(p).some(c => c[0] === x && c[1] === y));

const pick = (g, a) => a[Math.floor(rand(g) * a.length)];
function rand(g) { // small seeded generator, so a match can be replayed
  g.seed = (g.seed + 0x6D2B79F5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function refill(g) {
  while (g.belt.length < 4) {
    if (!g.bag.length) {
      const bag = ['nose', 'body', 'body', 'engine', ...Array(g.rules.junkPerBag).fill('junk')];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rand(g) * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      g.bag = bag;
    }
    const kind = g.bag.pop();
    g.belt.push(pick(g, Object.keys(SHAPES).filter(k => SHAPES[k].kind === kind)));
  }
}

// One ship: its hold, belt and hull. A match is two of these, and both follow the same rules.
export function newSide(rules = {}, seed = 1) {
  const r = { ...RULES, ...rules }, n = r.size;
  const g = { rules: r, seed, t: 0, wait: 0, nextId: 1, pieces: [], belt: [], bag: [], holes: [], coins: 0, incoming: [],
    hull: r.hull, stats: { scrapped: 0, jams: 0, launched: 0, best: 0 } };
  add(g, 'junkCorner', 0, n - 2);
  add(g, 'bodyTank', 3, n - 3);
  refill(g);
  return g;
}

export function add(g, shape, x, y, r = 0) {
  const p = { id: g.nextId++, shape, x, y, r };
  g.pieces.push(p);
  return p;
}

const inChute = (g, x, y) => y === g.rules.size && x >= g.rules.size - CHUTE && x < g.rules.size;

export function fits(g, p, x, y, r = p.r, chute = true) {
  const n = g.rules.size;
  const taken = new Set(g.pieces.filter(q => q.id !== p.id).flatMap(absCells).map(c => c.join()));
  return cellsOf(p, r).every(([a, b]) => {
    a += x; b += y;
    const inside = a >= 0 && a < n && b >= -DOCK && b < n;
    return (inside || (chute && inChute(g, a, b))) && !taken.has(a + ',' + b);
  });
}

// Crates can be carried over holes but not left there.
export const overHole = (g, p, x = p.x, y = p.y, r = p.r) => cellsOf(p, r).some(([a, b]) => isHole(g, a + x, b + y));

// The nearest spot a let-go crate can rest, by the squares it would slide through. Null if there is none.
export function restSpot(g, p) {
  const seen = new Set([p.x + ',' + p.y]), queue = [[p.x, p.y]];
  for (const [x, y] of queue) {
    if (!overHole(g, p, x, y) && fits(g, p, x, y, p.r, false)) return [x, y];
    for (const [dx, dy] of [[0,1],[1,0],[-1,0],[0,-1]]) {
      const k = (x + dx) + ',' + (y + dy);
      if (!seen.has(k) && fits(g, p, x + dx, y + dy)) { seen.add(k); queue.push([x + dx, y + dy]); }
    }
  }
  return null;
}

// Let go of a crate: it slides to the nearest solid floor, or sinks if there is none.
export function settle(g, p) {
  const spot = restSpot(g, p);
  if (!spot) { remove(g, p); return 'sank'; }
  const moved = spot[0] !== p.x || spot[1] !== p.y;
  [p.x, p.y] = spot;
  return moved ? 'moved' : 'stayed';
}

export function repair(g, x, y) {
  if (!isHole(g, x, y) || g.coins < g.rules.repairCost) return false;
  g.coins -= g.rules.repairCost;
  g.holes = g.holes.filter(h => !(h[0] === x && h[1] === y));
  return true;
}

// Slide p towards (tx, ty), one square at a time. Returns the squares it went through.
// It rounds small corners by itself, but going the long way round is for the player to lead.
export function slide(g, p, tx, ty) {
  const sx = p.x, sy = p.y, left = (x, y) => Math.abs(x - tx) + Math.abs(y - ty);
  const cost = (x, y, steps) => Math.hypot(x - tx, y - ty) + steps + left(x, y) - left(sx, sy); // distance left + detour
  const key = (x, y) => x + ',' + y;
  const from = new Map([[key(p.x, p.y), null]]);
  const queue = [[sx, sy, 0]];
  let best = [sx, sy], low = cost(sx, sy, 0);
  for (let i = 0; i < queue.length; i++) { // breadth first, so the first best is the shortest way
    const [x, y, steps] = queue[i], c = cost(x, y, steps);
    if (c < low - 1e-9) { low = c; best = [x, y]; }
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const a = x + dx, b = y + dy;
      if (from.has(key(a, b)) || !fits(g, p, a, b)) continue;
      from.set(key(a, b), [x, y]);
      queue.push([a, b, steps + 1]);
    }
  }
  const path = [];
  for (let c = best; c && !(c[0] === p.x && c[1] === p.y); c = from.get(key(...c))) path.unshift(c);
  [p.x, p.y] = best;
  return path;
}

// Quarter turn around the touched square, nudging by one square if that is what it takes.
// Only a crate in the hand may end up over a hole.
export function rotate(g, p, cx, cy, held = false) {
  const [rx, ry] = turn([cx - p.x, cy - p.y]);
  const r = (p.r + 1) & 3;
  for (const [kx, ky] of [[0,0],[0,-1],[-1,0],[1,0],[0,1]]) {
    const x = cx - rx + kx, y = cy - ry + ky;
    if (fits(g, p, x, y, r, false) && (held || !overHole(g, p, x, y, r))) { Object.assign(p, { x, y, r }); return true; }
  }
  return false;
}

export function dropIntoChute(g, p) {
  if (!absCells(p).some(([x, y]) => inChute(g, x, y))) return false;
  remove(g, p);
  const coins = SHAPES[p.shape].cells.length * g.rules.coinsPerSquare;
  g.coins += coins;
  g.stats.scrapped++;
  return coins;
}

function remove(g, p) { g.pieces = g.pieces.filter(q => q.id !== p.id); }

export function eject(g, p) {
  remove(g, p);
  hurt(g, g.rules.ejectDamage);
}

export const isHole = (g, x, y) => g.holes.some(h => h[0] === x && h[1] === y);

function pickHole(g, emptyOnly) {
  const spots = [];
  for (let y = 0; y < g.rules.size; y++) for (let x = 0; x < g.rules.size; x++)
    if (!isHole(g, x, y) && !(emptyOnly && pieceAt(g, x, y))) spots.push([x, y]);
  return spots.length ? pick(g, spots) : null;
}

export const blastSize = (g, damage) => Math.max(1, Math.round(damage / g.rules.blastPer)) + Math.floor(g.t / g.rules.growSeconds);

// A ragged, joined-up patch of solid floor. Smaller than asked for if there is not that much left.
function pickBlast(g, size) {
  const n = g.rules.size, first = pickHole(g) || [Math.floor(rand(g) * n), Math.floor(rand(g) * n)];
  const cells = [first];
  while (cells.length < size) {
    const edge = cells.flatMap(([x, y]) => [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]).filter(([x, y]) =>
      x >= 0 && x < n && y >= 0 && y < n && !isHole(g, x, y) && !cells.some(c => c[0] === x && c[1] === y));
    if (!edge.length) break;
    cells.push(pick(g, edge));
  }
  return cells;
}

// A missile on its way in: the squares it will hit are fixed now, so there is time to react.
export function aim(g, damage) {
  const shot = { cells: pickBlast(g, blastSize(g, damage)), left: g.rules.warning, damage };
  g.incoming.push(shot);
  return shot;
}

// A missile smashes every crate its blast touches and holes each square on its own.
function land(g, { cells, damage }) {
  const smashed = g.pieces.filter(p => absCells(p).some(([x, y]) => cells.some(c => c[0] === x && c[1] === y)));
  for (const p of smashed) remove(g, p);
  for (const [x, y] of cells) if (!isHole(g, x, y)) g.holes.push([x, y]);
  hurt(g, damage);
  return { blast: cells, smashed, damage };
}

function hurt(g, n) { g.hull = Math.max(0, g.hull - n); }

function joined(g, [x, y, dx, dy]) {
  for (const q of g.pieces) for (const port of portsOf(q))
    if (port[0] === x + dx && port[1] === y + dy && port[2] === -dx && port[3] === -dy) return { q, port };
}

export function joints(g) {
  const out = [];
  for (const p of g.pieces) for (const port of portsOf(p)) {
    const j = joined(g, port);
    // two bodies, a nose and a body, or a body and an engine. Nose straight to engine does not count.
    if (j && p.id < j.q.id && (SHAPES[p.shape].kind === 'body' || SHAPES[j.q.shape].kind === 'body')) out.push(port);
  }
  return out;
}

// Follow the joints from a nose or an engine. end: the kind of part at the far end, or 'open'.
export function chainFrom(g, start) {
  const parts = [start];
  let port = portsOf(start)[0];
  for (;;) {
    const j = joined(g, port);
    if (!j || parts.includes(j.q)) return { parts, end: 'open', port };
    parts.push(j.q);
    const kind = SHAPES[j.q.shape].kind;
    if (kind !== 'body') return { parts, end: kind, port: null };
    port = portsOf(j.q).find(o => !(o[0] === j.port[0] && o[1] === j.port[1] && o[2] === j.port[2] && o[3] === j.port[3]));
  }
}

// A missile is a nose, one or more bodies, then an engine, joined in a line on solid floor.
export function missiles(g) {
  return g.pieces.filter(p => SHAPES[p.shape].kind === 'nose').map(p => chainFrom(g, p))
    .filter(c => c.end === 'engine' && c.parts.length > 2 && !c.parts.some(p => overHole(g, p)))
    .map(({ parts }) => ({ ids: parts.map(p => p.id),
      damage: parts.reduce((s, p) => s + SHAPES[p.shape].cells.length, 0) + g.rules.extraBodyBonus * (parts.length - 3) }));
}

// Fire everything that is ready at the other ship.
export function launch(g, target) {
  const ready = missiles(g);
  for (const m of ready) {
    g.pieces = g.pieces.filter(p => !m.ids.includes(p.id));
    g.stats.launched++;
    g.stats.best = Math.max(g.stats.best, m.damage);
    m.shot = aim(target, m.damage);
  }
  return ready;
}

export const beltTime = g => g.rules.beltSeconds * Math.max(g.rules.fastest, 1 - g.t / g.rules.rampSeconds);
export const dockBusy = g => g.pieces.some(p => absCells(p).some(c => c[1] < 0));

// Bring the next crate in now. With the dock blocked it jams, dents your hull and holes an empty square.
export function deliver(g) {
  g.wait = 0;
  if (dockBusy(g)) { g.stats.jams++; hurt(g, g.rules.jamDamage); const hole = pickHole(g, true); if (hole) g.holes.push(hole); return { jam: true, hole }; }
  const piece = add(g, g.belt.shift(), 0, -DOCK);
  refill(g);
  return { piece };
}

// Moves one ship on by dt seconds and returns what happened, in order.
export function tick(g, dt) {
  g.t += dt;
  g.wait += dt / beltTime(g);
  const events = [];
  for (const shot of g.incoming) if ((shot.left -= dt) <= 0) events.push(land(g, shot));
  g.incoming = g.incoming.filter(s => s.left > 0);
  if (g.wait >= 1) events.push(deliver(g));
  return events;
}
