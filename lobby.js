// Who is in the room, who wants to play whom, and the messages of a match.
// There is no server: every phone says hello every two seconds and keeps its own list.
// Each player's phone is in charge of that player's own ship, and tells the other what happened to it.
import { SHAPES, RULES, partsOf } from './logic.js';

const NAMES = Object.keys(SHAPES);
const GONE = 7000, DROPPED = 12000, ASK_LASTS = 6000;

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const list = (v, max, ok) => Array.isArray(v) && v.length <= max && v.every(ok);
const cell = c => list(c, 2, n => int(n, 0, RULES.size - 1)) && c.length === 2;
const hit = s => s && int(s.n, 1, 1e6) && list(s.c, 49, cell) && int(s.d, 0, 999);

const part = q => list(q, 4, Number.isInteger) && q.length === 4 && int(q[0], 0, NAMES.length - 1) && int(q[1], -12, 12) && int(q[2], -12, 12) && int(q[3], 0, 3);
const crate = p => list(p, 5, () => true) && p.length === 5 && int(p[0], 0, 1e7) && int(p[1], -12, 18) && int(p[2], -12, 18) && int(p[3], 0, 3) && list(p[4], 30, part) && p[4].length > 0;

// Ship state, squeezed for sending, and checked on arrival: strangers can write to a public broker.
export const pack = (g, net) => ({ h: g.hull, l: g.stats.launched, o: g.holes, s: net.shots.slice(-8), e: net.events.slice(-8),
  i: g.incoming.map(s => s.cells), p: g.pieces.map(p => [p.id, p.x, p.y, p.r, partsOf(p).map(q => [NAMES.indexOf(q.shape), q.x, q.y, q.r])]) });
export function unpack(s) {
  if (!s || !int(s.h, 0, RULES.hull) || !int(s.l, 0, 1e5) || !list(s.o, 49, cell) || !list(s.i, 30, c => list(c, 49, cell)) ||
      !list(s.s, 8, hit) || !list(s.e, 8, hit) ||
      !list(s.p, 60, crate)) return null;
  return { hull: s.h, launched: s.l, holes: s.o, incoming: s.i.map(cells => ({ cells, left: 1 })), shots: s.s, events: s.e,
    pieces: s.p.map(([id, x, y, r, parts]) => {
      const q = parts.map(([k, x, y, r]) => ({ shape: NAMES[k], x, y, r }));
      return q.length > 1 ? { id, shape: 'rocket', x, y, r, parts: q } : { id, shape: q[0].shape, x, y, r };
    }) };
}

export const tidyName = s => String(s ?? '').replace(/[^\p{L}\p{N} '\-]/gu, '').trim().slice(0, 12) || 'Player';
export const tidyRoom = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);

export function createLobby({ name, id, connect, now = Date.now, on }) {
  const peers = new Map(), asks = new Map(), heard = new Set();
  let asking = null, match = null, n = now(), wire = null, up = false;

  const send = (to, msg) => wire.send(to, JSON.stringify({ ...msg, from: id, name, n: ++n }));
  const hello = () => send(null, { t: 'hello', with: match?.opp ?? null });
  const start = (opp, mid, mine) => {
    match = { mid, opp, seen: now(), got: false, mine, top: 0 };
    asking = null; asks.clear(); hello();
    on.start({ id: opp, name: peers.get(opp)?.name || 'Player' });
    on.change();
  };

  function receive(text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m.from !== 'string' || !/^[a-z0-9]{6,20}$/.test(m.from) || m.from === id || !Number.isFinite(m.n)) return;
    const key = m.from + m.n; // the same message arrives once from each broker
    if (heard.has(key)) return;
    heard.add(key); if (heard.size > 3000) for (const k of [...heard].slice(0, 1500)) heard.delete(k);

    const from = m.from, live = match && match.opp === from && m.mid === match.mid;
    if (m.t === 'bye') { peers.delete(from); asks.delete(from); if (asking?.to === from) asking = null; if (match?.opp === from) drop('left'); return on.change(); }
    if (!peers.has(from) && peers.size > 40) return;
    const p = peers.get(from) || { id: from }, fresh = !peers.has(from);
    p.name = tidyName(m.name); p.seen = now();
    if (m.t === 'hello') p.with = typeof m.with === 'string' ? m.with : null;
    peers.set(from, p);
    if (fresh) hello();
    if (match?.opp === from) match.seen = now();

    if (m.t === 'ask' && typeof m.mid === 'string') {
      if (match) { if (match.mid !== m.mid) send(from, { t: 'no', mid: m.mid, busy: true }); }
      else if (asking?.to === from) { if (id < from) accept(from, m.mid); } // both asked: one of the two says yes
      else { const first = !asks.has(from); asks.set(from, { mid: m.mid, at: now() }); if (first) on.ask(p); }
    }
    if (m.t === 'yes' && asking?.to === from && asking.mid === m.mid) start(from, m.mid, true);
    if (m.t === 'no' && asking?.to === from && asking.mid === m.mid) { asking = null; on.refused(p, !!m.busy); }
    if (m.t === 'cancel') asks.delete(from);
    if (live && (m.t === 'state' || m.t === 'end')) {
      match.got = true;
      const s = unpack(m.s);
      if (s && m.n > match.top) { match.top = m.n; on.state(s); }
      if (m.t === 'end' && match) drop('left');
    }
    on.change();
  }
  function drop(why) { match = null; hello(); on.left(why); }
  function accept(to, mid = asks.get(to)?.mid) { if (!mid || match) return; send(to, { t: 'yes', mid }); start(to, mid, false); }

  function beat() {
    const t = now();
    for (const [k, p] of peers) if (t - p.seen > GONE && match?.opp !== k) { peers.delete(k); asks.delete(k); if (asking?.to === k) { asking = null; on.refused(p, false); } }
    for (const [k, a] of asks) if (t - a.at > ASK_LASTS) asks.delete(k);
    if (asking) send(asking.to, { t: 'ask', mid: asking.mid });
    if (match && !match.mine && !match.got) send(match.opp, { t: 'yes', mid: match.mid });
    if (match && t - match.seen > DROPPED) drop('lost');
    hello();
    on.change();
  }

  wire = connect(id, { onText: receive, onUp: u => { up = u; if (u) hello(); on.change(); } });
  return {
    beat, accept, id,
    get up() { return up; }, get playing() { return !!match; },
    people: () => [...peers.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)).map(p => ({ id: p.id, name: p.name,
      state: asks.has(p.id) ? 'asks' : asking?.to === p.id ? 'asked' : p.with ? 'busy' : 'free',
      against: p.with ? (p.with === id ? name : peers.get(p.with)?.name) : null })),
    ask(to) { if (match) return; if (asks.has(to)) return accept(to); if (asking) send(asking.to, { t: 'cancel' }); asking = { to, mid: Math.random().toString(36).slice(2, 12) }; send(to, { t: 'ask', mid: asking.mid }); on.change(); },
    cancel() { if (asking) send(asking.to, { t: 'cancel' }); asking = null; on.change(); },
    refuse(to) { const a = asks.get(to); if (a) send(to, { t: 'no', mid: a.mid }); asks.delete(to); on.change(); },
    state(s) { if (match) send(match.opp, { t: 'state', mid: match.mid, s }); },
    end(s) { if (match) { send(match.opp, { t: 'end', mid: match.mid, s }); match = null; hello(); on.change(); } },
    close() { send(null, { t: 'bye' }); wire.close(); },
  };
}
