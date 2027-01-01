// Drawing, touch, sound and screens. The rules are in logic.js, the art in sprites.js.
import * as L from './logic.js';
import * as Bot from './bot.js';
import { createLobby, pack, tidyName, tidyRoom } from './lobby.js';
import { link } from './net.js';
import { Q, MINI, sprite, paint, rocket, enemy, hole, backdrop } from './sprites.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), cv = $('c'), ctx = cv.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

const KEYS = ['beltSeconds', 'size', 'junkPerBag', 'repairCost', 'skill'];
let tune = { beltSeconds: L.RULES.beltSeconds, size: L.RULES.size, junkPerBag: L.RULES.junkPerBag, repairCost: L.RULES.repairCost, skill: L.RULES.skill, sound: true };
try {
  const saved = JSON.parse(localStorage.getItem('stowaway-tune') || '{}');
  if (!saved.v && saved.repairCost === 6) delete saved.repairCost; // the old default, not a choice
  for (const k in tune) if (k in saved) tune[k] = saved[k];
} catch {}
const keep = () => { // only what was changed, so new defaults still arrive
  const changes = Object.fromEntries(Object.entries(tune).filter(([k, v]) => v !== (k === 'sound' ? true : L.RULES[k])));
  try { localStorage.setItem('stowaway-tune', JSON.stringify({ ...changes, v: 2 })); } catch {}
};

let m, g, foe;             // the match, your ship, theirs
let geo, back, scale = 3, running = false;
let view = new Map();       // crate id -> where it is drawn, as it catches up with the rules
let drag = null, ejecting = false, bits = [], flights = [], words = [], shake = 0, beltShown = 0, ready = [], foeView = new Map();

function begin(saved) { // a match against the bot, or one that is already made up
  const { sound, ...rules } = tune, seed = Date.now() | 0;
  // a hit on them lands as fast as the missile flies: the bot would not use the warning anyway
  m = saved || { me: L.newSide(rules, seed), foe: L.newSide({ ...rules, warning: .7 }, seed ^ 0x5bd1e995), think: 0, over: null };
  g = m.me; foe = m.foe;
  for (const p of [...g.pieces]) L.settle(g, p);
  view = new Map(); foeView = new Map(); bits = []; flights = []; words = []; drag = null; shake = 0; beltShown = g.wait;
  setEject(false); layout(); changed();
}

// ---- layout, in art pixels
function layout() {
  const n = g.rules.size, belt = 52, dock = belt + 18, hold = dock + 2 * Q, chute = hold + n * Q;
  const w = n * Q + 20;
  geo = { w, ship: [Math.round(w * .6 - 45), 11], x: 10, belt, dock, hold, chute, h: chute + Q + 3 };
  back = backdrop(n, geo);
  const k = Math.min(innerWidth / geo.w, innerHeight / geo.h, 5.5);
  stage.style.width = geo.w * k + 'px'; stage.style.height = geo.h * k + 'px';
  document.body.style.setProperty('--horizon', 38 * k + 'px');
  cv.width = Math.round(geo.w * k * Math.min(devicePixelRatio || 1, 3)); cv.height = Math.round(cv.width * geo.h / geo.w);
  scale = cv.width / geo.w;
  Object.assign($('ctl').style, { left: geo.x * k + 'px', width: ((n - 2) * Q - 5) * k + 'px', top: (chute + 3.5) * k + 'px', height: 14 * k + 'px' });
}
addEventListener('resize', layout);

const px = x => geo.x + x * Q, py = y => geo.hold + y * Q;

function changed() {
  ready = L.missiles(g); $('menu').textContent = m.net ? 'Menu' : 'Pause';
  const dmg = ready.reduce((s, m) => s + m.damage, 0);
  $('fire').disabled = !dmg; $('fire').textContent = dmg ? `Launch ${dmg}` : 'Launch';
  bar('me', 'You', g.hull, g.rules.hull); bar('them', m.net ? m.net.name : 'Enemy', foe.hull, foe.rules.hull);
}
function bar(id, name, v, max) { $(id).firstElementChild.textContent = `${name} ${v}`; $(id).querySelector('b').style.width = v / max * 100 + '%'; }

// ---- sound
let ac;
function beep(f, to, t = .08, type = 'square', vol = .05, wait = 0) {
  if (!tune.sound || !ac) return;
  const o = ac.createOscillator(), a = ac.createGain(), s = ac.currentTime + wait;
  o.type = type; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(to, s + t);
  a.gain.setValueAtTime(vol, s); a.gain.exponentialRampToValueAtTime(.0001, s + t);
  o.connect(a).connect(ac.destination); o.start(s); o.stop(s + t);
}
const wake = () => { try { ac ||= new AudioContext(); ac.resume(); } catch {} };
const SFX = {
  step: () => beep(150, 110, .03, 'triangle', .07), turn: () => beep(330, 500, .06), stuck: () => beep(120, 90, .1, 'sawtooth'),
  land: () => beep(110, 55, .12, 'triangle', .16), scrap: () => { beep(500, 90, .18, 'sawtooth'); beep(880, 1320, .08, 'square', .04, .12); },
  fix: () => { beep(260, 260, .05, 'square', .07); beep(390, 390, .05, 'square', .07, .09); beep(620, 620, .12, 'square', .05, .18); },
  link: () => { beep(520, 520, .07); beep(780, 780, .12, 'square', .05, .07); }, launch: () => beep(90, 900, .6, 'sawtooth', .06),
  boom: () => { beep(160, 30, .5, 'sawtooth', .14); beep(70, 25, .6, 'square', .08); },
};

// ---- effects
function puff(x, y, n, cols, v = 30) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, s = Math.random() * v; bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: .3 + Math.random() * .5, c: cols[i % cols.length], r: 1 + Math.random() * 3 | 0 }); }
}
const say = (text, x, y, c = '#fff4dc') => words.push({ text, x, y, c, life: 1.1 });
const middle = p => { const c = L.absCells(p); return [px(c.reduce((s, a) => s + a[0], 0) / c.length + .5), py(c.reduce((s, a) => s + a[1], 0) / c.length + .5)]; };

const blastMiddle = b => [px(b.reduce((s, c) => s + c[0], 0) / b.length + .5), py(b.reduce((s, c) => s + c[1], 0) / b.length + .5)];

// ---- events from the rules
const cellMini = () => MINI.size / foe.rules.size;
const onMini = (x, y) => [geo.ship[0] + MINI.x + x * cellMini(), geo.ship[1] + MINI.y + y * cellMini()];
const centre = cells => [cells.reduce((s, c) => s + c[0], 0) / cells.length + .5, cells.reduce((s, c) => s + c[1], 0) / cells.length + .5];

function arrived(e) {
  if (m.net && (e.blast || e.jam)) m.net.events.push({ n: ++m.net.n, c: e.blast || [], d: e.damage || g.rules.jamDamage, r: e.blast && e.smashed.some(L.isRocket) ? 1 : 0 });
  if (e.blast) {
    const [x, y] = blastMiddle(e.blast);
    if (drag && e.smashed.includes(drag.p)) drag = null;
    shake = 5 + e.blast.length; SFX.boom(); say(`-${e.damage}`, x, y - 2, '#ff8a66'); if (e.smashed.length) say(e.smashed.some(L.isRocket) ? 'Rocket lost!' : 'Smashed!', x, y + 9);
    for (const c of e.blast) puff(px(c[0] + .5), py(c[1] + .5), 16, ['#ff7a2f', '#ffd23f', '#5fb9b6', '#b18f63'], 55);
  } else if (e.jam) {
    if (e.hole) puff(px(e.hole[0] + .5), py(e.hole[1] + .5), 18, ['#5fb9b6', '#6f5873', '#fff4dc'], 40);
    shake = 6; SFX.boom(); say(`Jammed! -${g.rules.jamDamage}`, geo.w / 2, geo.dock + 10, '#ffd23f');
    puff(geo.x + 16, geo.dock + 2, 16, ['#ff7a2f', '#ffd23f', '#6b5c62']);
  } else { view.set(e.piece.id, { x: 0, y: -3.1, spin: 0, path: [[0, -2]], rate: 14 }); SFX.land(); }
  changed(); finish();
}
function theirs(e) { // the same events, over on their ship
  if (e.blast) {
    const [x, y] = onMini(...centre(e.blast));
    shake = 3; SFX.boom(); say(`-${e.damage}`, x, y + 2, '#ffd23f'); if (e.rocket || e.smashed?.some(L.isRocket)) { say('Rocket hit!', x, y + 13, '#ff8a66'); beep(620, 1240, .15, 'square', .05, .1); }
    for (const c of e.blast) puff(...onMini(c[0] + .5, c[1] + .5), 9, ['#ff7a2f', '#ffd23f', '#fff4dc'], 28);
  } else if (e.jam) puff(...onMini(1, 0), 10, ['#ff7a2f', '#6b5c62'], 20);
  changed(); finish();
}
function botTurn(dt) {
  m.think += dt;
  if (m.think < Bot.DELAY[tune.skill]) return;
  m.think = Math.random() * .3; // not quite a metronome
  const did = Bot.act(foe, g, tune.skill);
  if (did.launched) {
    incoming();
  }
}
function incoming() {
  puff(...onMini(foe.rules.size / 2, 1), 14, ['#fff4dc', '#ffd23f'], 30); SFX.launch();
  say('Incoming!', geo.w / 2, geo.dock + 20, '#ff8a66'); beep(700, 700, .09, 'square', .05, .2); beep(700, 700, .09, 'square', .05, .36);
}
function fire() {
  if (!running || !ready.length) return;
  if (drag && ready.some(r => r.ids.includes(drag.p.id))) drag = null;
  const from = ready.map(r => r.ids.map(id => middle(g.pieces.find(p => p.id === id))));
  L.launch(g, foe).forEach((r, i) => {
    if (m.net) m.net.shots.push({ n: ++m.net.n, c: r.shot.cells, d: r.damage });
    const mid = from[i], [tx, ty] = onMini(...centre(r.shot.cells));
    mid.forEach(([x, y]) => puff(x, y, 10, ['#fff4dc', '#c9b9b2', '#ffd23f'], 45));
    flights.push({ x: mid[0][0], y: mid[0][1], x0: mid[0][0], y0: mid[0][1], t: 0, tx, ty, d: r.damage });
  });
  SFX.launch(); changed(); tell();
}
function finish() {
  if (!running || (g.hull && foe.hull)) return;
  m.over = foe.hull ? 'lost' : 'won';
  running = false; drag = null; tell();
  setTimeout(() => {
    const s = g.stats, min = Math.floor(g.t / 60), sec = String(Math.floor(g.t % 60)).padStart(2, '0');
    const net = m.net, head = !g.hull && !foe.hull ? 'You both went down' : m.over === 'won' ? `You sank ${net ? net.name : 'them'}` : net ? `${net.name} sank you` : 'Your hull gave out';
    if (net) { lobby.end(pack(g, net)); net.done = true; }
    $('end').querySelector('h2').textContent = head;
    $('again').textContent = net ? 'Rematch' : 'Play again'; $('tune').textContent = net ? 'Back to the room' : 'Change settings';
    $('end').querySelector('p').textContent = `${min}:${sec} on the clock${net ? '' : ` against skill ${tune.skill}`}. Missiles: you ${s.launched}, them ${foe.stats.launched}. Your biggest hit: ${s.best}. Crates scrapped: ${s.scrapped}. Belt jams: ${s.jams}.`;
    open('end');
  }, 1400);
}

// ---- touch and mouse
function at(e) { const b = cv.getBoundingClientRect(), k = geo.w / b.width; const ax = (e.clientX - b.left) * k, ay = (e.clientY - b.top) * k; return { ax, ay, x: (ax - geo.x) / Q, y: (ay - geo.hold) / Q }; }
function nearest(x, y) { // a thumb is allowed to miss by a bit
  const p = L.pieceAt(g, Math.floor(x), Math.floor(y));
  if (p) return { p, c: [Math.floor(x), Math.floor(y)] };
  let best = null, d = .55;
  for (const q of g.pieces) for (const c of L.absCells(q)) { const e = Math.hypot(Math.max(c[0] - x, 0, x - c[0] - 1), Math.max(c[1] - y, 0, y - c[1] - 1)); if (e < d) { d = e; best = { p: q, c }; } }
  return best;
}
function turnPiece(p, c) {
  const v = look(p), held = drag?.p === p;
  if (L.rotate(g, p, ...c, held)) { v.spin -= Math.PI / 2; v.pivot = c.map(n => n + .5); v.x = p.x; v.y = p.y; v.path = []; SFX.turn(); if (!held) lock(p); changed(); }
  else { v.wob = .25; SFX.stuck(); }
}
function lock(p) { // put down against other parts: they join for good
  const clamps = L.contacts(g, p).map(c => c.port);
  if (!L.bond(g, p)) return;
  for (const [x, y, dx, dy] of clamps) puff(px(x + .5 + dx / 2), py(y + .5 + dy / 2), 10, ['#ffd23f', '#fff4dc'], 35);
  if (L.missiles(g).some(r => r.ids[0] === p.id)) { SFX.link(); beep(1040, 1040, .18, 'square', .05, .16); say('Ready!', ...middle(p), '#ffd23f'); }
  else SFX.link();
}

cv.addEventListener('pointerdown', e => {
  wake(); e.preventDefault();
  if (!running) return;
  if (drag) { if (e.pointerId !== drag.id) turnHeld(); return; } // second finger turns the crate you hold
  const a = at(e);
  if (a.ay > geo.belt - 2 && a.ay < geo.dock && !L.dockBusy(g)) return arrived(L.deliver(g));
  const sq = [Math.floor(a.x), Math.floor(a.y)];
  if (!ejecting && L.isHole(g, ...sq) && !L.pieceAt(g, ...sq)) return patch(sq);
  const hitp = nearest(a.x, a.y);
  if (!hitp) return;
  if (ejecting) { const c = middle(hitp.p); L.eject(g, hitp.p); puff(...c, 24, ['#ff7a2f', '#ffd23f', '#6b5c62'], 50); say(`-${g.rules.ejectDamage} hull`, ...c); shake = 4; SFX.boom(); setEject(false); changed(); finish(); return; }
  if (e.button === 2) return turnPiece(hitp.p, hitp.c);
  cv.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, ...hitp, sx: a.x, sy: a.y, px: hitp.p.x, py: hitp.p.y, cx: e.clientX, cy: e.clientY, moved: false, fx: a.x, fy: a.y };
});
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const a = at(e); drag.fx = a.x; drag.fy = a.y;
  if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 7) return;
  drag.moved = true; follow();
});
function follow() {
  const { p } = drag, n = g.rules.size;
  const tx = drag.px + drag.fx - drag.sx, ty = Math.min(drag.py + drag.fy - drag.sy, n + 1);
  const path = L.slide(g, p, tx, ty);
  if (path.length) { look(p).path.push(...path); look(p).rate = 0; SFX.step(); changed(); }
  drag.lean = [tx - p.x, ty - p.y];
}
function turnHeld() {
  const c = [drag.c[0] + drag.p.x - drag.px, drag.c[1] + drag.p.y - drag.py];
  turnPiece(drag.p, c);
  Object.assign(drag, { c, px: drag.p.x, py: drag.p.y, sx: drag.fx, sy: drag.fy, moved: true, lean: null });
}
function patch(sq) {
  const x = px(sq[0] + .5), y = py(sq[1] + .5);
  if (L.repair(g, ...sq)) { SFX.fix(); puff(x, y, 14, ['#ffd23f', '#fff4dc', '#6f5873'], 35); say('Patched', x, y - 4); changed(); }
  else { SFX.stuck(); say(`Costs ${g.rules.repairCost}`, x, y - 4, '#ffd23f'); }
}
function rest(p) { // put a crate down, on solid floor
  const how = L.settle(g, p), v = look(p);
  if (how === 'moved') { v.path.push([p.x, p.y]); v.rate = 18; SFX.step(); }
  if (how === 'sank') { const m = middle(p); puff(...m, 18, ['#5fb9b6', '#fff4dc'], 40); say('Sank', ...m); SFX.boom(); }
  else lock(p);
  changed();
}
function drop() { if (drag) { const { p } = drag; drag = null; if (g.pieces.includes(p)) rest(p); } }
function letGo(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { p, c, moved } = drag; drag = null;
  if (!moved) { if (e.type === 'pointerup') turnPiece(p, c); return; }
  const m = middle(p), coins = L.dropIntoChute(g, p);
  if (!coins) rest(p);
  else { puff(m[0], geo.chute + 4, 18, ['#b18f63', '#c9c2cf', '#ffd23f'], 45); say(`+${coins}`, m[0], geo.chute - 4, '#ffd23f'); SFX.scrap(); shake = 2; changed(); }
}
cv.addEventListener('pointerup', letGo); cv.addEventListener('pointercancel', letGo);
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { if (drag && Date.now() - (drag.w || 0) > 180) { drag.w = Date.now(); turnHeld(); } }, { passive: true });
addEventListener('keydown', e => {
  if (e.key === 'Escape' && running) { e.preventDefault(); pause(); }
  if (!running || e.repeat) return;
  if (e.key === 'r' && drag) turnHeld();
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); fire(); }
});

// ---- screens
function open(id) { for (const d of document.querySelectorAll('dialog')) if (d.open) d.close(); $(id).showModal(); }
function play() { for (const d of document.querySelectorAll('dialog')) if (d.open) d.close(); running = !m.over; }
function pause() {
  if (m.net && !m.over) { drop(); return open('netmenu'); } // no stopping the clock on a friend
  running = false; drop(); $('resume').hidden = !!m.over; open('pause');
}
function setEject(on) { ejecting = on; $('eject').setAttribute('aria-pressed', on); $('eject').textContent = on ? 'Pick one' : 'Eject'; }
$('start').onclick = () => { wake(); if (m.net) begin(); play(); };
$('resume').onclick = play;
$('menu').onclick = () => running && pause();
$('tune').onclick = () => m.net ? showLobby() : pause();
$('restart').onclick = () => { wake(); begin(); play(); };
$('again').onclick = () => { wake(); if (m.net) { lobby?.ask(m.net.id); showLobby(); } else { begin(); play(); } };
$('back').onclick = play;
$('leave').onclick = () => { m.over = 'left'; running = false; lobby.end(pack(g, m.net)); m.net.done = true; showLobby(); };
$('fire').onclick = fire;
$('eject').onclick = () => running && setEject(!ejecting);
$('sound').onclick = () => { tune.sound = !tune.sound; keep(); labels(); };
for (const d of document.querySelectorAll('dialog')) d.addEventListener('cancel', e => { e.preventDefault(); if ((d.id === 'pause' || d.id === 'netmenu') && !m.over) play(); });
function labels() { $('price').textContent = tune.repairCost; for (const k of KEYS) { $(k).value = tune[k]; document.querySelector(`[for=${k}] span`).textContent = tune[k]; } $('sound').textContent = 'Sound: ' + (tune.sound ? 'on' : 'off'); }
for (const k of KEYS) $(k).oninput = () => { tune[k] = +$(k).value; if (k !== 'size' && !m.net) g.rules[k] = foe.rules[k] = tune[k]; keep(); labels(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && running && !m.net) pause(); });

// ---- playing a person
// My phone runs my ship and reports on it four times a second. Theirs does the same. A missile is aimed
// by whoever fires it, and lands on the clock of whoever it hits.
let lobby = null, note = '';
const ROOM = tidyRoom(location.hash.slice(1).replace(/^room-/, ''));
const remember = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch { return ''; } };

function tell() { if (m.net && !m.net.done) lobby?.state(pack(g, m.net)); }
function runNet(net) { // one step of a match against a person, at the speed of the real clock
  const now = performance.now(); let left = Math.min(30, (now - net.clock) / 1000); net.clock = now;
  while (left > 0 && running) { const dt = Math.min(.05, left); left -= dt; foe.t = g.t; L.tick(g, dt).forEach(arrived); }
}
setInterval(() => { if (!m?.net || m.net.done) return; if (document.hidden && running) runNet(m.net); tell(); }, 250);

function startNet(opp) {
  const foeSide = L.newSide({}, 1); foeSide.pieces = [];
  begin({ me: L.newSide({}, (Math.random() * 1e9) | 0), foe: foeSide, over: null, net: { ...opp, n: 0, shots: [], events: [], shot: 0, event: 0, clock: 0 } });
  const mine = m;
  for (const d of document.querySelectorAll('dialog')) if (d.open) d.close();
  running = false; note = '';
  ['3', '2', '1', 'Go!'].forEach((t, i) => setTimeout(() => {
    if (m !== mine || m.over) return;
    say(t, geo.w / 2, geo.hold + 50, '#ffd23f'); beep(i < 3 ? 440 : 880, i < 3 ? 440 : 880, .15);
    if (i === 3) { m.net.clock = performance.now(); running = true; }
  }, i * 900));
  navigator.wakeLock?.request('screen').catch(() => {});
}
function theirState(s) {
  const net = m.net; if (!net || net.done) return;
  Object.assign(foe, { hull: s.hull, holes: s.holes, pieces: s.pieces, incoming: s.incoming }); foe.stats.launched = s.launched;
  for (const e of s.events) if (e.n > net.event) { net.event = e.n; theirs(e.c.length ? { blast: e.c, damage: e.d, rocket: !!e.r } : { jam: true }); }
  for (const e of s.shots) if (e.n > net.shot) { net.shot = e.n; if (!m.over) { g.incoming.push({ cells: e.c, left: g.rules.warning, damage: Math.min(e.d, 99) }); incoming(); } }
  changed(); finish();
}
function theyLeft(why) {
  if (!m.net || m.over) return;
  m.over = 'left'; m.net.done = true; running = false; drag = null;
  note = why === 'lost' ? `Lost contact with ${m.net.name}.` : `${m.net.name} left the match.`; showLobby();
}

function join(name, room) {
  lobby?.close();
  remember('stowaway-name', name); remember('stowaway-room', room);
  try { history.replaceState(null, '', '#room-' + room); } catch {}
  const id = Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.random() * 36 | 0]).join('');
  lobby = createLobby({ name, id, connect: (me, h) => link(room, me, h), on: {
    change: drawRoom, start: startNet, state: theirState, left: theyLeft,
    refused: (p, busy) => { note = busy ? `${p.name} is in a match.` : `${p.name} can't play right now.`; },
    ask: p => { if (running) { beep(520, 780, .2); return say(`${p.name} wants to play`, geo.w / 2, geo.dock + 12); } beep(520, 780, .2); note = ''; showLobby(); },
  } });
  lobby.room = room; lobby.since = Date.now();
  drawRoom();
}
setInterval(() => lobby?.beat(), 2000);
addEventListener('pagehide', () => lobby?.close());
addEventListener('pageshow', e => { if (e.persisted && lobby) location.reload(); });

function showLobby() { if (!$('lobby').open) open('lobby'); drawRoom(); }
function drawRoom() {
  $('join').hidden = !!lobby; $('inroom').hidden = !lobby;
  if (!lobby) return;
  const all = lobby.people(), slow = !lobby.up && Date.now() - lobby.since > 10000;
  $('roomline').textContent = note || (slow ? "Can't get through. Check your internet, or open rosc0.github.io/stowaway in your browser." : !lobby.up ? 'Connecting...' :
    all.length ? `You're ${tidyName(remember('stowaway-name'))} in room ${lobby.room}. Pick someone:` : `You're in room ${lobby.room}. Nobody else is here yet, so send them the link.`);
  const key = JSON.stringify(all); // leave the buttons alone unless something changed, so taps are not lost
  if ($('people').dataset.key === key) return;
  $('people').dataset.key = key;
  $('people').replaceChildren(...all.map(p => {
    const row = document.createElement('div'), who = document.createElement('span');
    who.textContent = p.name + (p.state === 'busy' ? (p.against ? ` (playing ${p.against})` : ' (playing)') : p.state === 'asks' ? ' wants to play' : '');
    row.append(who);
    const add = (text, go, fn) => { const b = document.createElement('button'); b.textContent = text; if (go) b.className = 'go'; b.onclick = () => { wake(); note = ''; fn(); drawRoom(); }; row.append(b); };
    if (p.state === 'free') add('Play', true, () => lobby.ask(p.id));
    if (p.state === 'asked') add('Asked. Cancel?', false, () => lobby.cancel());
    if (p.state === 'asks') { add('Accept', true, () => lobby.accept(p.id)); add('No', false, () => lobby.refuse(p.id)); }
    return row;
  }));
}
$('friend').onclick = () => { wake(); showLobby(); };
$('join').onsubmit = e => { e.preventDefault(); wake(); const room = tidyRoom($('room').value); if (!room) return $('room').focus(); note = ''; join(tidyName($('who').value), room); };
$('share').onclick = () => { navigator.clipboard?.writeText(location.href).then(() => { $('share').textContent = 'Link copied'; setTimeout(() => { $('share').textContent = 'Copy invite link'; }, 1500); }).catch(() => { note = location.href; drawRoom(); }); };
$('solo').onclick = () => { wake(); lobby?.cancel(); if (m.net || m.over) begin(); play(); };
$('exit').onclick = () => { lobby?.close(); lobby = null; note = ''; drawRoom(); };
$('who').value = remember('stowaway-name');
$('room').value = ROOM || remember('stowaway-room') || Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
if (ROOM) { $('friend').className = 'go'; $('start').className = ''; $('friend').textContent = 'Join the room'; $('friend').after($('start')); }

// ---- drawing
function look(p) { let v = view.get(p.id); if (!v) view.set(p.id, v = { x: p.x, y: p.y, spin: 0, path: [], rate: 0 }); return v; }
function chase(p, v, dt) {
  let go = dt * (v.rate || 34 + v.path.length * 8);
  while (v.path.length && go > 0) {
    const [x, y] = v.path[0], d = Math.hypot(x - v.x, y - v.y);
    if (d <= go) { v.x = x; v.y = y; go -= d; v.path.shift(); } else { v.x += (x - v.x) / d * go; v.y += (y - v.y) / d * go; go = 0; }
  }
  let x = v.x, y = v.y; // the held crate leans after the finger, if there is room that way
  const l = drag?.p === p && !v.path.length && drag.lean;
  const want = [0, 0];
  if (l) { const i = Math.abs(l[0]) > Math.abs(l[1]) ? 0 : 1, s = Math.sign(l[i]), open = L.fits(g, p, p.x + (i ? 0 : s), p.y + (i ? s : 0)); want[i] = s * Math.min(Math.abs(l[i]), open ? .5 : .06); }
  v.lx = (v.lx || 0) + (want[0] - (v.lx || 0)) * Math.min(1, dt * 30); v.ly = (v.ly || 0) + (want[1] - (v.ly || 0)) * Math.min(1, dt * 30);
  v.spin *= Math.exp(-dt * 26); if (Math.abs(v.spin) < .01) v.spin = 0;
  v.wob = Math.max(0, (v.wob || 0) - dt);
  return [x + v.lx, y + v.ly];
}
function crate(p, dt, time) {
  const v = look(p), [x, y] = chase(p, v, dt), held = drag?.p === p && drag.moved;
  ctx.save(); ctx.translate(px(x), py(y));
  const a = v.spin + (v.wob ? Math.sin(v.wob * 60) * v.wob * .5 : 0);
  if (a) { const q = v.pivot && v.spin ? [(v.pivot[0] - p.x) * Q, (v.pivot[1] - p.y) * Q] : [Q / 2, Q / 2]; ctx.translate(...q); ctx.rotate(a); ctx.translate(-q[0], -q[1]); }
  if (held) { ctx.globalAlpha = .35; ctx.filter = 'none'; ctx.fillStyle = '#000'; for (const c of L.cellsOf(p)) ctx.fillRect(c[0] * Q + 2, c[1] * Q + 4, Q, Q); ctx.globalAlpha = 1; ctx.translate(0, -1); }
  paint(ctx, p);
  for (const [a, b, dx, dy] of L.clampsOf({ ...p, x: 0, y: 0 })) { // where its parts are locked together
    const cx = (a + .5 + dx / 2) * Q, cy = (b + .5 + dy / 2) * Q, w = dx ? 4 : 12, h = dx ? 12 : 4;
    box('#2a1f2d', cx - w / 2 - 1, cy - h / 2 - 1, w + 2, h + 2); box('#ffd23f', cx - w / 2, cy - h / 2, w, h); box('#a8702a', cx - w / 2, cy + h / 2 - 1, w, 1);
  }
  const lit = ready.some(m => m.ids.includes(p.id));
  if (lit || held || ejecting) {
    ctx.globalAlpha = lit ? .55 + .45 * Math.sin(time * 9) : .9; ctx.fillStyle = ejecting || (held && L.overHole(g, p)) ? '#ff6a4d' : lit ? '#ffd23f' : '#fff4dc';
    const cs = L.cellsOf(p), has = (a, b) => cs.some(c => c[0] === a && c[1] === b);
    for (const [a, b] of cs) { const X = a * Q, Y = b * Q; if (!has(a - 1, b)) ctx.fillRect(X, Y, 1, Q); if (!has(a + 1, b)) ctx.fillRect(X + Q - 1, Y, 1, Q); if (!has(a, b - 1)) ctx.fillRect(X, Y, Q, 1); if (!has(a, b + 1)) ctx.fillRect(X, Y + Q - 1, Q, 1); }
  }
  ctx.restore();
}
const locks = [];
function power(p) { // how hard it would hit
  const v = look(p), cs = L.cellsOf(p), [a, b] = cs[Math.floor(cs.length / 2)], x = px(v.x + a + .5) + (v.lx || 0) * Q, y = py(v.y + b + .5) + (v.ly || 0) * Q, text = String(L.powerOf(g, p));
  ctx.font = '700 9px "Pixelify Sans",monospace'; ctx.textAlign = 'center';
  box('#2a1f2d', x - 3 - text.length * 3, y - 6, 6 + text.length * 6, 12); ctx.fillStyle = L.portsOf(p).length ? '#fff4dc' : '#ffd23f'; ctx.fillText(text, x, y + 3);
}
function box(c, x, y, w, h) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); }

function enemyShip(dt, time) { // their ship, and their real hold in miniature
  const k = cellMini(), [X, Y] = [geo.ship[0] + MINI.x, geo.ship[1] + MINI.y], S = MINI.size;
  ctx.drawImage(enemy, ...geo.ship);
  ctx.save(); ctx.beginPath(); ctx.rect(X, Y, S, S); ctx.clip();
  for (const [x, y] of foe.holes) { box('#1c1420', X + x * k, Y + y * k, k, k); box('#2b8a8f', X + x * k + .6, Y + y * k + .6, k - 1.2, k - 1.2); }
  const lit = new Set(L.missiles(foe).flatMap(r => r.ids));
  for (const p of foe.pieces) {
    let v = foeView.get(p.id);
    if (!v) foeView.set(p.id, v = { x: p.x, y: p.y - 1 });
    const c = Math.min(1, dt * 12); v.x += (p.x - v.x) * c; v.y += (p.y - v.y) * c;
    ctx.save(); ctx.translate(X + v.x * k, Y + v.y * k); paint(ctx, p, k / Q); ctx.restore();
    if (L.isRocket(p)) for (const [a, b, dx, dy] of L.clampsOf({ ...p, x: 0, y: 0 })) box('#ffd23f', X + (v.x + a + .5 + dx / 2) * k - 1, Y + (v.y + b + .5 + dy / 2) * k - 1, 2, 2);
    if (lit.has(p.id) && time * 6 % 2 < 1) { ctx.globalAlpha = .5; for (const [a, b] of L.cellsOf(p)) box('#ffd23f', X + (v.x + a) * k, Y + (v.y + b) * k, k, k); ctx.globalAlpha = 1; }
  }
  for (const { cells } of foe.incoming) { ctx.globalAlpha = .6; for (const [x, y] of cells) box('#ff3b2f', X + x * k, Y + y * k, k, k); ctx.globalAlpha = 1; }
  ctx.restore();
  for (const id of foeView.keys()) if (!foe.pieces.some(p => p.id === id)) foeView.delete(id);
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0), time = now / 1000; last = now;
  if (running && m.net) runNet(m.net);
  else if (running) {
    L.tick(g, dt).forEach(arrived);
    if (running) L.tick(foe, dt).forEach(theirs);
    if (running) botTurn(dt);
  }
  for (const id of view.keys()) if (!g.pieces.some(p => p.id === id)) view.delete(id);

  const j = calm ? 0 : shake; shake = Math.max(0, shake - dt * 16);
  ctx.setTransform(scale, 0, 0, scale, (Math.random() - .5) * j * scale, (Math.random() - .5) * j * scale);
  ctx.imageSmoothingEnabled = false;
  const W = geo.w;
  box('#8fd3d6', -9, -9, W + 18, 47); box('#14636b', -9, 38, W + 18, geo.h);
  box('#c4ecea', 3, 20, 18, 4); box('#c4ecea', 7, 17, 10, 4);
  enemyShip(dt, time);
  box('#14636b', -9, 45, W + 18, 8);
  for (let i = 0; i < 12; i++) box(i % 2 ? '#2b8a8f' : '#5fb9b6', ((i * 23 + (calm ? 0 : time * (i % 2 ? 4 : 7))) % (W + 12)) - 8, 45 + i % 3 * 2, 8, 1);
  ctx.drawImage(back, 0, 0);
  for (const [x, y] of g.holes) ctx.drawImage(hole, px(x), py(y));

  // belt: crates ride left, and the first one drops into the dock
  const target = g.wait; beltShown += target < beltShown - .3 ? (target - beltShown) * Math.min(1, dt * 14) : target - beltShown;
  ctx.save(); ctx.beginPath(); ctx.rect(5, geo.belt + 2, W - 10, 15); ctx.clip();
  for (let i = -1; i < W / 6; i++) box('#3d3442', 5 + ((i * 6 - beltShown * 32) % (W + 6) + W + 6) % (W + 6), geo.belt + 14, 3, 3);
  g.belt.slice(0, 4).forEach((shape, i) => {
    const s = sprite(shape, 0), k = .34, w = s.img.width * k, h = s.img.height * k, x = 10 + (i + 1 - beltShown) * 32;
    ctx.drawImage(s.img, x, geo.belt + 14 - h, w, h);
  });
  ctx.restore();
  const busy = L.dockBusy(g), hurry = busy && g.wait > .6;
  box(hurry && (calm || time * 6 % 2 < 1) ? '#ffd23f' : busy ? '#e0503c' : '#7ddc8a', 5, geo.belt + 2, 3, 12);
  if (hurry) { ctx.globalAlpha = .25 + (calm ? 0 : .2 * Math.sin(time * 14)); box('#ff5a3c', geo.x, geo.dock, g.rules.size * Q, 2 * Q); ctx.globalAlpha = 1; }

  if (drag?.moved && L.absCells(drag.p).some(c => c[1] === g.rules.size)) { ctx.globalAlpha = .6; box('#ffd23f', px(g.rules.size - 2) - 2, geo.chute + Q, 36, 3); ctx.globalAlpha = 1; }
  const rich = g.coins >= g.rules.repairCost; // what is in the scrap bank, and what it could patch
  ctx.textAlign = 'left'; ctx.font = '700 9px "Pixelify Sans",monospace';
  const cx = px(g.rules.size - 2), cy = geo.chute;
  box('#150f18', cx, cy + 3, 32, 14); box('#a8702a', cx + 2, cy + 6, 7, 7); box('#ffd23f', cx + 3, cy + 6, 5, 6); box('#fff4dc', cx + 4, cy + 7, 1, 3);
  ctx.fillStyle = rich ? '#ffd23f' : '#fff4dc'; ctx.fillText(g.coins, cx + 12, cy + 13, 19);
  if (rich && !drag) for (const [x, y] of g.holes) { ctx.globalAlpha = calm ? 1 : .6 + .4 * Math.sin(time * 5); box('#2a1f2d', px(x) + 4, py(y) + 6, 8, 4); box('#2a1f2d', px(x) + 6, py(y) + 4, 4, 8); box('#ffd23f', px(x) + 5, py(y) + 7, 6, 2); box('#ffd23f', px(x) + 7, py(y) + 5, 2, 6); ctx.globalAlpha = 1; }
  const wet = drag?.moved && L.overHole(g, drag.p), chuting = drag?.moved && L.absCells(drag.p).some(c => c[1] === g.rules.size);
  if (wet && !chuting) { // where it will end up if you let go here
    const spot = L.restSpot(g, drag.p);
    if (spot) { ctx.globalAlpha = .4; for (const [x, y] of L.cellsOf(drag.p)) box('#fff4dc', px(x + spot[0]) + 2, py(y + spot[1]) + 2, Q - 4, Q - 4); ctx.globalAlpha = 1; }
  }
  for (const p of g.pieces) if (drag?.p !== p) crate(p, dt, time);
  for (const p of g.pieces) if (L.isRocket(p) && drag?.p !== p) power(p);
  if (drag?.moved) for (const { port: [x, y, dx, dy] } of L.contacts(g, drag.p)) { // let go here and these will lock
    const a = px(x + .5 + dx / 2), b = py(y + .5 + dy / 2), o = 9 + (calm ? 0 : 2 * Math.sin(time * 14));
    locks.push([a, b, o]);
  }
  if (drag) { crate(drag.p, dt, time); if (L.isRocket(drag.p)) power(drag.p); }
  for (const [a, b, o] of locks.splice(0)) { box('#2a1f2d', a - o - 1, b - 3, 2 * o + 2, 6); box('#2a1f2d', a - 3, b - o - 1, 6, 2 * o + 2); box('#7ddc8a', a - o, b - 2, 2 * o, 4); box('#7ddc8a', a - 2, b - o, 4, 2 * o); }

  for (const { cells, left, damage } of g.incoming) { // where their missiles will land
    const [mx, my] = blastMiddle(cells), has = (a, b) => cells.some(c => c[0] === a && c[1] === b);
    ctx.globalAlpha = calm ? .35 : .25 + .2 * Math.sin(time * (left < 1.5 ? 22 : 10));
    for (const [a, b] of cells) box('#ff3b2f', px(a), py(b), Q, Q);
    ctx.globalAlpha = 1;
    for (const [c, t] of [['#2a1f2d', 3], ['#ff3b2f', 2]]) for (const [a, b] of cells) {
      const x = px(a), y = py(b);
      if (!has(a - 1, b)) box(c, x, y, t, Q); if (!has(a + 1, b)) box(c, x + Q - t, y, t, Q);
      if (!has(a, b - 1)) box(c, x, y, Q, t); if (!has(a, b + 1)) box(c, x, y + Q - t, Q, t);
    }
    box('#2a1f2d', mx - 5, my - 2, 10, 4); box('#2a1f2d', mx - 2, my - 5, 4, 10); box('#ff3b2f', mx - 4, my - 1, 8, 2); box('#ff3b2f', mx - 1, my - 4, 2, 8);
    if (left < .8) {
      const t = 1 - left / .8, [ax, ay] = onMini(foe.rules.size / 2, 2), x = ax + (mx - ax) * t, y = ay + (my - ay) * t * t, k = .4 + .6 * t;
      puff(x, y - 10 * k, 1, ['#fff4dc', '#ffd23f', '#ff7a2f'], 12);
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI - Math.atan2(mx - ax, my - ay)); ctx.scale(k, k); ctx.drawImage(rocket(damage), -8, -10); ctx.restore();
    }
  }

  for (const f of flights) { // straight across to the bot. Against a person: up and away, then down when it lands.
    f.t += dt;
    const lob = m.net ? g.rules.warning + .1 : 0, late = lob - .7;
    let x0 = f.x0, y0 = f.y0, tx = f.tx, ty = f.ty, t = Math.min(1, (f.t - (f.t > late ? late : 0)) / .67);
    if (lob && f.t <= late) { if (f.t > .67) continue; tx = x0 + (tx - x0) * .3; ty = -40; }
    else if (lob) { x0 = tx - 20; y0 = -30; }
    const e = t * t, x = x0 + (tx - x0) * e, y = y0 + (ty - y0) * e, s = lob && f.t > late ? .35 : 1 - .7 * t;
    puff(x, y + (ty > y0 ? -20 : 20) * s, 2, ['#fff4dc', '#ffd23f', '#ff7a2f'], 14);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(tx - x0, y0 - ty)); ctx.scale(s, s); const img = rocket(f.d); ctx.drawImage(img, -8, -img.height / 2); ctx.restore();
    if (f.t >= Math.max(.67, lob)) f.done = true;
  }
  flights = flights.filter(f => !f.done);
  for (const b of bits) { b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= .96; b.vy *= .96; box(b.c, b.x, b.y, b.r, b.r); }
  bits = bits.filter(b => b.life > 0);
  ctx.textAlign = 'center'; ctx.font = '700 9px "Pixelify Sans",monospace'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2a1f2d';
  for (const w of words) { w.life -= dt; w.y -= dt * 9; ctx.globalAlpha = Math.min(1, w.life * 2.5); const x = Math.max(36, Math.min(W - 36, w.x)); ctx.strokeText(w.text, x, w.y); ctx.fillStyle = w.c; ctx.fillText(w.text, x, w.y); }
  ctx.globalAlpha = 1; words = words.filter(w => w.life > 0);
}

// ---- go. A new version of the page picks up the match, paused.
function boot(saved) {
  labels();
  const old = saved?.m?.foe && !saved.m.over && !saved.m.net ? saved.m : null; // matches from before the bot start over
  begin(old);
  requestAnimationFrame(frame);
  if (old) pause(); else open('intro');
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ m }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
window.stowaway = { get m() { return m; }, get g() { return g; }, changed }; // for poking at from the console
