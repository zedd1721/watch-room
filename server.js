// Entry point: serves the web page and accepts WebSocket connections.
// Everything about what a room *does* lives in server/rooms.js.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { joinRoom } from './server/rooms.js';

const PORT = process.env.PORT || 3000;

// The only files the browser is allowed to download.
const FILES = {
  '/': ['index.html', 'text/html'],
  '/css/style.css': ['css/style.css', 'text/css'],
  '/js/main.js': ['js/main.js', 'text/javascript'],
  '/js/room.js': ['js/room.js', 'text/javascript'],
  '/js/connection.js': ['js/connection.js', 'text/javascript'],
  '/js/clock.js': ['js/clock.js', 'text/javascript'],
  '/js/player.js': ['js/player.js', 'text/javascript'],
  '/js/youtube-link.js': ['js/youtube-link.js', 'text/javascript'],
};

const server = http.createServer(async (req, res) => {
  // Every room URL shows the same page. The page reads the room ID from the URL.
  const path = /^\/room\/[\w-]{1,64}$/.test(req.url) ? '/' : req.url;
  if (!Object.hasOwn(FILES, path)) return res.writeHead(404).end('Not found');

  const [file, type] = FILES[path];
  res.writeHead(200, { 'content-type': `${type}; charset=utf-8` });
  res.end(await readFile(new URL(`./public/${file}`, import.meta.url)));
});

const wss = new WebSocketServer({ server, maxPayload: 1024 });

wss.on('connection', (socket, req) => {
  const roomId = req.url.match(/^\/ws\/([\w-]{1,64})$/)?.[1];
  if (!roomId) return socket.close();

  socket.isAlive = true;
  socket.on('pong', () => (socket.isAlive = true));
  socket.on('error', () => {});
  joinRoom(roomId, socket);
});

// A closed laptop or lost wifi doesn't always close the socket, so ping
// everyone and drop whoever didn't answer the previous ping.
setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) { socket.terminate(); continue; }
    socket.isAlive = false;
    socket.ping();
  }
}, 30_000);

server.listen(PORT, () => console.log(`Watch room running at http://localhost:${PORT}`));
