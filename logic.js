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
  myHull: 20,
  theirHull: 60,
  jamDamage: 3,
  ejectDamage: 2,
  extraBodyBonus: 5,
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

export function newGame(rules = {}, seed = 1) {
  const r = { ...RULES, ...rules }, n = r.size;
  const g = { rules: r, seed, t: 0, wait: 0, nextId: 1, pieces: [], belt: [], bag: [],
    mine: r.myHull, theirs: r.theirHull, over: null, stats: { scrapped: 0, jams: 0, launched: 0, best: 0 } };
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
  const taken = new Set(g.pieces.filter(q => q.id !== p.id).flatMap(q => absCells(q).map(c => c.join())));
  return cellsOf(p, r).every(([a, b]) => {
    a += x; b += y;
    const inside = a >= 0 && a < n && b >= -DOCK && b < n;
    return (inside || (chute && inChute(g, a, b))) && !taken.has(a + ',' + b);
  });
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
export function rotate(g, p, cx, cy) {
  const [rx, ry] = turn([cx - p.x, cy - p.y]);
  const r = (p.r + 1) & 3;
  for (const [kx, ky] of [[0,0],[0,-1],[-1,0],[1,0],[0,1]]) {
    const x = cx - rx + kx, y = cy - ry + ky;
    if (fits(g, p, x, y, r, false)) { Object.assign(p, { x, y, r }); return true; }
  }
  return false;
}

export function dropIntoChute(g, p) {
  if (!absCells(p).some(([x, y]) => inChute(g, x, y))) return false;
  remove(g, p);
  g.stats.scrapped++;
  return true;
}

function remove(g, p) { g.pieces = g.pieces.filter(q => q.id !== p.id); }

export function eject(g, p) {
  remove(g, p);
  hurt(g, g.rules.ejectDamage);
}

function hurt(g, n) {
  g.mine = Math.max(0, g.mine - n);
  if (!g.mine) g.over = 'lost';
}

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

// A missile is a nose, one or more bodies, then an engine, joined in a line.
export function missiles(g) {
  const out = [];
  for (const nose of g.pieces.filter(p => SHAPES[p.shape].kind === 'nose')) {
    const chain = [nose];
    let port = portsOf(nose)[0];
    for (;;) {
      const j = joined(g, port);
      if (!j || chain.includes(j.q)) break;
      chain.push(j.q);
      const kind = SHAPES[j.q.shape].kind;
      if (kind === 'engine') {
        const bodies = chain.length - 2;
        if (bodies > 0) out.push({ ids: chain.map(p => p.id),
          damage: chain.reduce((s, p) => s + SHAPES[p.shape].cells.length, 0) + g.rules.extraBodyBonus * (bodies - 1) });
        break;
      }
      if (kind !== 'body') break;
      port = portsOf(j.q).find(o => !(o[0] === j.port[0] && o[1] === j.port[1] && o[2] === j.port[2] && o[3] === j.port[3]));
    }
  }
  return out;
}

export function launch(g) {
  const ready = missiles(g);
  for (const m of ready) {
    g.pieces = g.pieces.filter(p => !m.ids.includes(p.id));
    g.theirs = Math.max(0, g.theirs - m.damage);
    g.stats.launched++;
    g.stats.best = Math.max(g.stats.best, m.damage);
  }
  if (!g.theirs) g.over = 'won';
  return ready;
}

export const beltTime = g => g.rules.beltSeconds * Math.max(g.rules.fastest, 1 - g.t / g.rules.rampSeconds);
export const dockBusy = g => g.pieces.some(p => absCells(p).some(c => c[1] < 0));

// Bring the next crate in now. With the dock blocked it jams and dents your hull.
export function deliver(g) {
  g.wait = 0;
  if (dockBusy(g)) { g.stats.jams++; hurt(g, g.rules.jamDamage); return { jam: true }; }
  const piece = add(g, g.belt.shift(), 0, -DOCK);
  refill(g);
  return { piece };
}

export function tick(g, dt) {
  if (g.over) return null;
  g.t += dt;
  g.wait += dt / beltTime(g);
  return g.wait >= 1 ? deliver(g) : null;
}
