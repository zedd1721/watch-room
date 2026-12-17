import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT || 3000;
const page = new URL('./public/index.html', import.meta.url);

const server = http.createServer(async (req, res) => {
  if (req.url === '/' || /^\/room\/[\w-]{1,64}$/.test(req.url)) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(await readFile(page));
  }
  res.writeHead(404).end('Not found');
});

// roomId -> { clients, videoId, playing, position, at, rev }
const rooms = new Map();

const positionNow = (r) => r.position + (r.playing ? (Date.now() - r.at) / 1000 : 0);

function broadcast(room) {
  const now = Date.now();
  const state = {
    videoId: room.videoId,
    playing: room.playing,
    position: room.position,
    at: room.at,
    rev: room.rev,
    people: room.clients.size,
  };
  // ack tells each client which of its own commands this state already includes
  for (const c of room.clients) if (c.readyState === 1) c.send(JSON.stringify({ ...state, now, ack: c.ack }));
}

const wss = new WebSocketServer({ server, maxPayload: 1024 });

wss.on('connection', (ws, req) => {
  const id = req.url.match(/^\/ws\/([\w-]{1,64})$/)?.[1];
  if (!id) return ws.close();

  if (!rooms.has(id)) rooms.set(id, { clients: new Set(), videoId: null, playing: false, position: 0, at: Date.now(), rev: 0 });
  const room = rooms.get(id);
  clearTimeout(room.expiry);
  room.clients.add(ws);
  ws.ack = 0;
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  broadcast(room);

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    if (m.type === 'time') return ws.send(JSON.stringify({ type: 'time', t0: m.t0, now: Date.now() }));
    if (Number.isSafeInteger(m.id)) ws.ack = m.id;
    // when the user clicked, in server time, so the trip here doesn't count as delay
    const now = Date.now();
    const at = Number.isFinite(m.at) ? Math.min(now, Math.max(m.at, now - 2000, room.at)) : now;
    const validPos = Number.isFinite(m.position) && m.position >= 0;
    if (m.type === 'load' && typeof m.videoId === 'string' && /^[\w-]{11}$/.test(m.videoId)) {
      Object.assign(room, { videoId: m.videoId, playing: true, position: 0 });
    } else if (m.type === 'play' && room.videoId) {
      Object.assign(room, { position: validPos ? m.position : positionNow(room), playing: true });
    } else if (m.type === 'pause' && room.videoId) {
      Object.assign(room, { position: validPos ? m.position : positionNow(room), playing: false });
    } else if (m.type === 'seek' && room.videoId && validPos) {
      room.position = m.position;
    } else return;
    room.at = at;
    room.rev++;
    broadcast(room);
  });

  ws.on('close', () => {
    room.clients.delete(ws);
    if (room.clients.size) return broadcast(room);
    // keep an empty room for 10 min so a refresh doesn't lose the video
    room.expiry = setTimeout(() => rooms.delete(id), 10 * 60_000);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 30_000);

server.listen(PORT, () => console.log(`Watch room running at http://localhost:${PORT}`));
