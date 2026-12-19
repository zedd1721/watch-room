// Entry point for the page: the home screen (create or join a room).
// Once the user is in a room, room.js takes over.
import { startRoom } from './room.js';
import { showActiveRooms } from './room-list.js';

const $ = (id) => document.getElementById(id);
const roomIdFromUrl = location.pathname.split('/')[2];

$('help').onclick = () => $('guide').showModal();
$('home').hidden = !!roomIdFromUrl;
$('gate').hidden = !roomIdFromUrl; // opened an invite link

let stopRoomList;

function enterRoom(id, name) {
  stopRoomList?.();
  if (!roomIdFromUrl) {
    history.pushState(null, '', '/room/' + id);
    window.onpopstate = () => location.reload();
  }
  $('welcome').hidden = true;
  $('room').hidden = false;
  startRoom(id, name);
}

function randomRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Accepts a full invite link or just the room code. */
function parseRoomId(text) {
  return text.trim().match(/^(?:.*\/room\/)?([\w-]{1,64})\/?(?:[?#].*)?$/)?.[1];
}

if (!roomIdFromUrl) stopRoomList = showActiveRooms(enterRoom);

// Joining takes a click even with an invite link, because browsers block sound until one.
$('join').onclick = () => enterRoom(roomIdFromUrl);
$('new-room').onsubmit = (event) => {
  event.preventDefault();
  enterRoom(randomRoomId(), $('name').value.trim());
};

$('address').oninput = () => $('address').setCustomValidity('');
$('invite').onsubmit = (event) => {
  event.preventDefault();
  const id = parseRoomId($('address').value);
  if (id) return enterRoom(id);
  $('address').setCustomValidity('Enter a room link or code.');
  $('address').reportValidity();
};
