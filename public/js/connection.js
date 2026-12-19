// The WebSocket to the server. Reconnects by itself if the connection drops.
import { startClockSync, stopClockSync, handleTimeReply } from './clock.js';

let socket;

export const isConnected = () => socket?.readyState === WebSocket.OPEN;

export function send(message) {
  if (isConnected()) socket.send(JSON.stringify(message));
}

export function connect(roomId, name, { onOpen, onState, onClose }) {
  const protocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
  // Only the room's creator has a name to send. Sending it again on reconnect
  // restores it if the server has restarted.
  const query = name ? '?name=' + encodeURIComponent(name) : '';
  socket = new WebSocket(`${protocol}${location.host}/ws/${roomId}${query}`);

  socket.onopen = () => {
    onOpen();
    startClockSync(send);
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'time') handleTimeReply(message);
    else onState(message);
  };
  socket.onclose = () => {
    stopClockSync();
    onClose();
    setTimeout(() => connect(roomId, name, { onOpen, onState, onClose }), 2000);
  };
}
