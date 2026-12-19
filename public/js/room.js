// The room screen. Connects the three pieces:
//   server state  ->  `state`  ->  YouTube player + buttons
//   button clicks ->  `state` (instantly)  ->  server
import { connect, send, isConnected } from './connection.js';
import { isSynced, toServerTime, toLocalTime } from './clock.js';
import { player, isReady, createPlayer, syncPlayer, resetCorrections } from './player.js';
import { parseVideoId } from './youtube-link.js';

const $ = (id) => document.getElementById(id);

// What the room is playing: { videoId, playing, position, rev, at }
// `position` is in seconds, as of local time `at` (ms, performance.now()).
let state = null;
let lastCommandId = 0;
let dragging = false; // true while the user is holding the seek bar

/** Where the room is right now, in seconds. */
function currentPosition() {
  const elapsed = state.playing ? Math.max(0, performance.now() - state.at) / 1000 : 0;
  return state.position + elapsed;
}

function onServerState(message) {
  $('status').textContent = message.people + (message.people === 1 ? ' listener' : ' listeners');
  $('load').disabled = false;
  $('room-name').textContent = message.name;
  $('room-name').hidden = !message.name;
  document.title = message.name ? message.name + ' · Watch Room' : 'Watch Room';

  // The server hasn't seen our latest click yet. Applying this would undo it.
  if (message.ack < lastCommandId) return;

  if (state?.rev !== message.rev) resetCorrections();
  const { videoId, playing, position, rev } = message;
  // Until the first clock ping returns, assume the message arrived instantly.
  const at = isSynced() ? toLocalTime(message.at) : performance.now() - (message.now - message.at);
  state = { videoId, playing, position, rev, at };
  render();
}

/** Sends a play/pause/seek/load, applying it locally first so it feels instant. */
function command(type, change) {
  if (!isConnected() || !state) return;

  const message = { type, id: ++lastCommandId, ...change };
  if (isSynced()) message.at = toServerTime(performance.now());
  send(message);

  state = { ...state, position: currentPosition(), ...change, at: performance.now() };
  if (type === 'load') Object.assign(state, { playing: true, position: 0 });
  resetCorrections();
  render();
  tick();
}

function render() {
  $('empty').hidden = !!state.videoId;
  if (!isReady()) return;

  $('toggle').disabled = $('seek').disabled = !state.videoId;
  $('toggle').ariaLabel = state.playing ? 'Pause' : 'Play';
  $('toggle').querySelector('use').setAttribute('href', state.playing ? '#pause' : '#play');

  if (state.videoId && syncPlayer(state, currentPosition())) $('notice').textContent = '';
}

const formatTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

/** Runs twice a second: corrects drift and moves the seek bar. */
function tick() {
  if (!isReady() || !state?.videoId) return;
  render();
  const duration = player.getDuration() || 0;
  const position = Math.min(currentPosition(), duration);
  $('seek').max = duration;
  if (!dragging) $('seek').value = position;
  $('time').textContent = formatTime(dragging ? +$('seek').value : position) + ' / ' + formatTime(duration);
}

function setUpControls() {
  $('form').onsubmit = (event) => {
    event.preventDefault();
    const videoId = parseVideoId($('url').value);
    if (!videoId) return alert("That doesn't look like a YouTube link.");
    command('load', { videoId });
    $('url').value = '';
  };

  $('toggle').onclick = () =>
    command(state.playing ? 'pause' : 'play', { playing: !state.playing, position: currentPosition() });

  $('seek').oninput = () => (dragging = true);
  $('seek').onchange = () => {
    dragging = false;
    command('seek', { position: +$('seek').value });
  };

  // Volume and fullscreen are personal, so they never go to the server.
  $('volume').oninput = () => isReady() && player.setVolume($('volume').value);
  $('full').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : $('deck').requestFullscreen?.();

  $('copy').onclick = async () => {
    const label = $('copy').lastElementChild;
    try {
      await navigator.clipboard.writeText(location.href);
      label.textContent = 'Copied!';
    } catch {
      prompt('Copy this link:', location.href);
    }
    setTimeout(() => (label.textContent = 'Copy invite link'), 1500);
  };
}

export function startRoom(roomId, name) {
  setUpControls();
  connect(roomId, name, {
    onOpen: () => {
      state = null;
      lastCommandId = 0;
    },
    onState: onServerState,
    onClose: () => {
      $('load').disabled = true;
      $('status').textContent = 'Disconnected, reconnecting…';
    },
  });
  createPlayer({
    volume: () => $('volume').value,
    onReady: () => {
      if (state) render();
      setInterval(tick, 500);
    },
    onError: (text) => ($('notice').textContent = text),
  });
}
