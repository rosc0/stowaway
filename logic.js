// Stowaway rules. Pure functions on a plain JSON game state: no drawing, no DOM.
// Coordinates: the hold is x 0..size-1, y 0..size-1. The loading dock is y -2..-1.
// The scrap chute is row y === size, under the two right-hand columns.

export const DOCK = 2;
export const CHUTE = 2;

// cells: squares filled. spine: [x, y, art, quarter turns]. ports: [x, y, dx, dy], where it joins.
// Every rocket part is one square wide, and comes in lengths of 1, 2 and 3. Longer is stronger.
// The 3s lie on their side so that they fit in the dock.
export const SHAPES = {
  noseShort:   { kind: 'nose',   cells: [[0,0]],             spine: [[0,0,'cap']],                                    ports: [[0,0,0,1]] },
  noseSlim:    { kind: 'nose',   cells: [[0,0],[0,1]],       spine: [[0,0,'tip'],[0,1,'collar']],                     ports: [[0,1,0,1]] },
  noseLong:    { kind: 'nose',   cells: [[0,0],[1,0],[2,0]], spine: [[2,0,'tip',1],[1,0,'red',1],[0,0,'collar',1]],   ports: [[0,0,-1,0]] },
  bodyShort:   { kind: 'body',   cells: [[0,0]],             spine: [[0,0,'tube']],                                   ports: [[0,0,0,-1],[0,0,0,1]] },
  bodySlim:    { kind: 'body',   cells: [[0,0],[0,1]],       spine: [[0,0,'tube'],[0,1,'tube']],                      ports: [[0,0,0,-1],[0,1,0,1]] },
  bodyLong:    { kind: 'body',   cells: [[0,0],[1,0],[2,0]], spine: [[0,0,'tube',1],[1,0,'tube',1],[2,0,'tube',1]],   ports: [[0,0,-1,0],[2,0,1,0]] },
  bodyCorner:  { kind: 'body',   cells: [[0,0],[0,1],[1,1]], spine: [[0,0,'tube'],[0,1,'elbow'],[1,1,'tube',1]],      ports: [[0,0,0,-1],[1,1,1,0]] },
  engineTiny:  { kind: 'engine', cells: [[0,0]],             spine: [[0,0,'bell']],                                   ports: [[0,0,0,-1]] },
  engineSlim:  { kind: 'engine', cells: [[0,0],[0,1]],       spine: [[0,0,'tank'],[0,1,'bell']],                      ports: [[0,0,0,-1]] },
  engineLong:  { kind: 'engine', cells: [[0,0],[1,0],[2,0]], spine: [[0,0,'bell',1],[1,0,'tank',1],[2,0,'tank',1]],   ports: [[2,0,1,0]] },
  junkBox:    { kind: 'junk', cells: [[0,0],[1,0],[0,1],[1,1]], spine: [], ports: [] },
  junkPlank:  { kind: 'junk', cells: [[0,0],[1,0],[2,0]],       spine: [], ports: [] },
  junkCorner: { kind: 'junk', cells: [[0,0],[0,1],[1,1]],       spine: [], ports: [] },
  junkStep:   { kind: 'junk', cells: [[1,0],[2,0],[0,1],[1,1]], spine: [], ports: [] },
};

// Everything worth fiddling with lives here.
export const RULES = {
  size: 6,            // hold is size x size
  beltSeconds: 7,     // time between crates at the start
  junkPerBag: 3,      // junk crates per bag of 2 noses, 2 engines and 4 middles
  fastest: 0.55,      // belt never gets quicker than this share of beltSeconds
  rampSeconds: 400,   // higher = gentler speed-up
  hull: 60,
  jamDamage: 6,
  ejectDamage: 4,
// The next four were tuned together in simulated matches between players who favour short, middling
  // and very long rockets, so that each of those is worth trying. Change one and the others may need to move.
  powerCurve: 40,     // damage is length + length cubed / this, so lower means long rockets hit harder
  warning: 4,         // seconds a marker shows before a missile lands
  blastScale: 1.1,    // blast squares are this times the square root of damage, so small ones punch above their weight
  growSeconds: 180,   // ...and blasts are twice the size after this long
  homing: 0.4,        // how often a missile goes for a rocket being built, not a random square
  skill: 3,           // enemy skill, 1 to 5
  coinsPerSquare: 1,  // scrap value
  repairCost: 4,      // coins to patch one hole
};

const turn = ([x, y]) => [-y, x];
export const spun = (v, r) => { for (let i = 0; i < (r & 3); i++) v = turn(v); return v; };

// A crate is one part. A rocket is several, locked together: { parts: [{ shape, x, y, r }] }, placed as one.
export const partsOf = p => p.parts || [{ shape: p.shape, x: 0, y: 0, r: 0 }];
export const cellsOf = (p, r = p.r) => partsOf(p).flatMap(q => SHAPES[q.shape].cells.map(c => { const [x, y] = spun(c, q.r); return spun([x + q.x, y + q.y], r); }));
export const absCells = p => cellsOf(p).map(([x, y]) => [x + p.x, y + p.y]);
const allPorts = p => partsOf(p).flatMap(q => SHAPES[q.shape].ports.map(([x, y, dx, dy]) => {
  const [a, b] = spun([x, y], q.r), [c, d] = spun([a + q.x, b + q.y], p.r), [e, f] = spun([dx, dy], q.r + p.r);
  return [c + p.x, d + p.y, e, f];
}));
const meets = (a, b) => a[0] + a[2] === b[0] && a[1] + a[3] === b[1] && a[2] === -b[2] && a[3] === -b[3];
export const portsOf = p => { const all = allPorts(p); return all.filter(a => !all.some(b => meets(a, b))); }; // the open ones
export const clampsOf = p => { const all = allPorts(p); return all.filter((a, i) => all.some((b, j) => j > i && meets(a, b))); };
export const isRocket = p => !!p.parts;
export const has = (p, kind) => partsOf(p).some(q => SHAPES[q.shape].kind === kind);
export const powerOf = (g, p) => { const n = cellsOf(p).length; return Math.round(n + n ** 3 / g.rules.powerCurve); };

export const pieceAt = (g, x, y) => g.pieces.find(p => absCells(p).some(c => c[0] === x && c[1] === y));

const pick = (g, a) => a[Math.floor(rand(g) * a.length)];
export function rand(g) { // small seeded generator, so a match can be replayed
  g.seed = (g.seed + 0x6D2B79F5) | 0;
  let t = Math.imul(g.seed ^ (g.seed >>> 15), 1 | g.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function refill(g) {
  while (g.belt.length < 4) {
    if (!g.bag.length) {
      const bag = ['nose', 'nose', 'engine', 'engine', ...Object.keys(SHAPES).filter(k => SHAPES[k].kind === 'body'), ...Array(g.rules.junkPerBag).fill('junk')];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rand(g) * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      g.bag = bag;
    }
    const kind = g.bag.pop();
    g.belt.push(SHAPES[kind] ? kind : pick(g, Object.keys(SHAPES).filter(k => SHAPES[k].kind === kind)));
  }
}

// One ship: its hold, belt and hull. A match is two of these, and both follow the same rules.
export function newSide(rules = {}, seed = 1) {
  const r = { ...RULES, ...rules }, n = r.size;
  const g = { rules: r, seed, t: 0, wait: 0, nextId: 1, pieces: [], belt: [], bag: [], holes: [], coins: 0, incoming: [],
    hull: r.hull, stats: { scrapped: 0, jams: 0, launched: 0, best: 0 } };
  add(g, 'junkCorner', 0, n - 2);
  add(g, 'bodyCorner', 3, n - 3);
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
  const coins = cellsOf(p).length * g.rules.coinsPerSquare;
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

export const blastSize = (g, damage) => Math.max(1, Math.round(g.rules.blastScale * Math.sqrt(damage) * (1 + g.t / g.rules.growSeconds)));

// Where a missile comes down. Often on a rocket being built, if there is one.
function pickTarget(g) {
  const built = g.pieces.filter(p => isRocket(p)).flatMap(absCells).filter(([x, y]) => y >= 0 && y < g.rules.size && !isHole(g, x, y));
  if (built.length && rand(g) < g.rules.homing) return pick(g, built);
  return pickHole(g) || [Math.floor(rand(g) * g.rules.size), Math.floor(rand(g) * g.rules.size)];
}

// A ragged, joined-up patch of solid floor. Smaller than asked for if there is not that much left.
function pickBlast(g, size) {
  const n = g.rules.size, cells = [pickTarget(g)];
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

// A missile smashes every crate and whole rocket its blast touches and holes each square on its own.
function land(g, { cells, damage }) {
  const smashed = g.pieces.filter(p => absCells(p).some(([x, y]) => cells.some(c => c[0] === x && c[1] === y)));
  for (const p of smashed) remove(g, p);
  for (const [x, y] of cells) if (!isHole(g, x, y)) g.holes.push([x, y]);
  hurt(g, damage);
  return { blast: cells, smashed, damage };
}

function hurt(g, n) { g.hull = Math.max(0, g.hull - n); }

// What p would lock on to where it is now. One rocket can't have two noses or two engines.
export function contacts(g, p) {
  const out = [];
  for (const port of portsOf(p)) for (const q of g.pieces) {
    if (q.id === p.id || (has(p, 'nose') && has(q, 'nose')) || (has(p, 'engine') && has(q, 'engine'))) continue;
    if (portsOf(q).some(b => meets(port, b))) out.push({ q, port });
  }
  return out;
}

// Lock p to every part it touches, for good. Called when a crate is put down or turned, never as it slides past.
export function bond(g, p) {
  let n = 0;
  for (let c; (c = contacts(g, p)[0]); n++) {
    const { q } = c, back = 4 - p.r;
    const moved = partsOf(q).map(a => {
      const [x, y] = spun([a.x, a.y], q.r), [u, v] = spun([x + q.x - p.x, y + q.y - p.y], back);
      return { shape: a.shape, x: u, y: v, r: (a.r + q.r + back) & 3 };
    });
    p.parts = [...partsOf(p), ...moved];
    p.shape = 'rocket';
    remove(g, q);
  }
  return n;
}

// A rocket with a nose and an engine is ready to go, once it is on solid floor.
export function missiles(g) {
  return g.pieces.filter(p => isRocket(p) && has(p, 'nose') && has(p, 'engine') && !overHole(g, p))
    .map(p => ({ ids: [p.id], damage: powerOf(g, p) }));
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
