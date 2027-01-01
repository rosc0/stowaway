// Two players meet, start a match and swap ships over each real broker. Needs the internet: node online-check.js
import * as L from './logic.js';
import { createLobby, pack } from './lobby.js';
import { link, BROKERS } from './net.js';

const until = async (ok, ms) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await new Promise(r => setTimeout(r, 20)); return ok(); };
const rnd = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
let good = 0;
for (const url of BROKERS) {
  const room = 'check-' + rnd(), got = { a: [], b: [] }, started = {}, t0 = Date.now();
  const player = k => createLobby({ name: 'Check ' + k, id: rnd(), connect: (id, h) => link(room, id, h, [url]),
    on: { change() {}, ask: p => both[k].accept(p.id), start: () => { started[k] = true; }, state: s => got[k].push(s), left() {}, refused() {} } });
  const both = {}; both.a = player('a'); both.b = player('b');
  const beat = setInterval(() => { both.a.beat(); both.b.beat(); }, 2000);
  const step = async (what, ok) => { const t = Date.now(), y = await until(ok, 15000); console.log(`  ${y ? 'ok  ' : 'FAIL'} ${what} (${Date.now() - t} ms)`); return y; };
  console.log(url);
  let ok = await step('connected', () => both.a.up && both.b.up) && await step('see each other', () => both.a.people().length && both.b.people().length);
  if (ok) { both.a.ask(both.b.id); ok = await step('match started', () => started.a && started.b); }
  if (ok) { const ship = pack(L.newSide({}, 4), { shots: [], events: [] }); both.a.state(ship); both.b.state(ship); ok = await step('ships arrive both ways', () => got.a.length && got.b.length); }
  if (ok) good++;
  clearInterval(beat); both.a.close(); both.b.close();
}
console.log(`${good} of ${BROKERS.length} brokers work`);
process.exit(good ? 0 : 1);
