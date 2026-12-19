// The server's side of a room: who is in it and what it is playing.
//
// We never run a timer for playback. A room stores "the video was at
// `position` seconds at time `at`", and the current position is calculated
// from that whenever it's needed.

const EMPTY_ROOM_LIFETIME = 5 * 60_000; // ms. Long enough to survive a refresh.
const MAX_CLICK_AGE = 2000; // ms. How far back we trust a client's click time.
const MAX_LISTED_ROOMS = 30;
const MAX_NAME_LENGTH = 40; // characters

const rooms = new Map(); // roomId -> room

function cleanName(name) {
  return [...name.replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME_LENGTH).join('').trim();
}

// The name only counts when the room is created, so people joining can't change it.
function getOrCreateRoom(id, name) {
  if (!rooms.has(id)) {
    rooms.set(id, {
      name: cleanName(name),
      clients: new Set(),
      videoId: null,
      playing: false,
      position: 0, // seconds into the video...
      at: Date.now(), // ...as of this server time (ms)
      rev: 0, // goes up by one on every playback change
      expiry: null,
    });
  }
  return rooms.get(id);
}

function currentPosition(room) {
  const elapsed = room.playing ? (Date.now() - room.at) / 1000 : 0;
  return room.position + elapsed;
}

function broadcast(room) {
  for (const socket of room.clients) {
    if (socket.readyState !== 1) continue; // 1 = open
    socket.send(JSON.stringify({
      name: room.name,
      videoId: room.videoId,
      playing: room.playing,
      position: room.position,
      at: room.at,
      rev: room.rev,
      people: room.clients.size,
      now: Date.now(),
      // The last command we got from *this* client, so it knows
      // whether this state already includes its own clicks.
      ack: socket.ack,
    }));
  }
}

// When did the user click? Using that instead of "now" means the time the
// message spent travelling to us doesn't become delay for everyone.
function clickTime(message, room) {
  const now = Date.now();
  if (!Number.isFinite(message.at)) return now;
  return Math.min(now, Math.max(message.at, now - MAX_CLICK_AGE, room.at));
}

// Applies a play/pause/seek/load to the room. Returns false if it was invalid.
function applyCommand(room, message) {
  const { type, videoId, position } = message;
  const hasPosition = Number.isFinite(position) && position >= 0;
  const at = clickTime(message, room);

  if (type === 'load' && typeof videoId === 'string' && /^[\w-]{11}$/.test(videoId)) {
    Object.assign(room, { videoId, playing: true, position: 0 });
  } else if ((type === 'play' || type === 'pause') && room.videoId) {
    room.position = hasPosition ? position : currentPosition(room);
    room.playing = type === 'play';
  } else if (type === 'seek' && room.videoId && hasPosition) {
    room.position = position;
  } else {
    return false;
  }

  room.at = at;
  room.rev++;
  return true;
}

function handleMessage(room, socket, raw) {
  let message;
  try { message = JSON.parse(raw); } catch { return; }
  if (!message) return;

  if (message.type === 'time') {
    return socket.send(JSON.stringify({ type: 'time', t0: message.t0, now: Date.now() }));
  }

  if (Number.isSafeInteger(message.id)) socket.ack = message.id;
  if (applyCommand(room, message)) broadcast(room);
}

/** The rooms someone is in right now, busiest first, for the home page. */
export function listActiveRooms() {
  return [...rooms]
    .filter(([, room]) => room.clients.size > 0)
    .map(([id, { name, clients, videoId, playing }]) => ({ id, name, people: clients.size, videoId, playing }))
    .sort((a, b) => b.people - a.people)
    .slice(0, MAX_LISTED_ROOMS);
}

export function joinRoom(id, socket, name = '') {
  const room = getOrCreateRoom(id, name);
  clearTimeout(room.expiry);
  room.clients.add(socket);
  socket.ack = 0;
  broadcast(room); // tells the newcomer what's playing, and everyone the new count

  socket.on('message', (raw) => handleMessage(room, socket, raw));
  socket.on('close', () => {
    room.clients.delete(socket);
    if (room.clients.size > 0) return broadcast(room);
    room.expiry = setTimeout(() => rooms.delete(id), EMPTY_ROOM_LIFETIME);
  });
}
