// Passing messages between phones. A very small MQTT client (publish and subscribe, nothing else),
// talking to two free public brokers at once so that either can fail. Anyone can read a public broker,
// so nothing private goes through here: names, room codes and the state of the game.
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder();

const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export function packet(type, body) {
  const len = [];
  let n = body.length;
  do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; len.push(b); } while (n);
  return new Uint8Array([type, ...len, ...body]);
}
export const connectPacket = id => packet(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str(id)]);
export const subscribePacket = topics => packet(0x82, [0, 1, ...topics.flatMap(t => [...str(t), 0])]);
export const publishPacket = (topic, text) => packet(0x30, [...str(topic), ...enc.encode(text)]);

// Feed it bytes as they come; it calls back with each whole packet.
export function reader(onPacket) {
  let buf = new Uint8Array(0);
  return bytes => {
    const all = new Uint8Array(buf.length + bytes.length); all.set(buf); all.set(bytes, buf.length); buf = all;
    for (;;) {
      let len = 0, i = 1, more = true;
      for (let m = 1; more; m *= 128, i++) { if (i >= buf.length || i > 4) return; len += (buf[i] & 127) * m; more = buf[i] > 127; }
      if (buf.length < i + len) return;
      onPacket(buf[0] >> 4, buf.slice(i, i + len));
      buf = buf.slice(i + len);
    }
  };
}

function broker(url, topics, onText, onUp) {
  let ws, up = false, ping, retry, closed = false, wait = 1000;
  const open = () => {
    try { ws = new WebSocket(url, 'mqtt'); } catch { return; }
    ws.binaryType = 'arraybuffer';
    const read = reader((type, body) => {
      if (type === 2 && body[1] === 0) { up = true; wait = 1000; ws.send(subscribePacket(topics)); }
      if (type === 9) onUp(true);
      if (type === 3) { const n = body[0] * 256 + body[1]; onText(dec.decode(body.slice(2 + n))); }
    });
    ws.onopen = () => { ws.send(connectPacket('stow' + Math.random().toString(36).slice(2, 14))); ping = setInterval(() => up && ws.send(packet(0xC0, [])), 20000); };
    ws.onmessage = e => read(new Uint8Array(e.data));
    ws.onclose = () => { const was = up; up = false; clearInterval(ping); if (was) onUp(false); if (!closed) { retry = setTimeout(open, wait); wait = Math.min(wait * 2, 15000); } };
  };
  open();
  return { send(topic, text) { if (up && ws.readyState === 1) ws.send(publishPacket(topic, text)); }, close() { closed = true; clearTimeout(retry); ws?.close(); }, get up() { return up; } };
}

// link(room, id, { onText, onUp }): send(to, text) goes to one player, or to everyone in the room with no "to".
export function link(room, id, { onText, onUp }, brokers = BROKERS) {
  const base = `rosc0-stowaway/3/${room}/`, lines = [];
  for (const url of brokers) lines.push(broker(url, [base + 'all', base + id], onText, () => onUp(lines.some(l => l.up))));
  return { send: (to, text) => lines.forEach(l => l.send(base + (to || 'all'), text)), close: () => lines.forEach(l => l.close()) };
}
