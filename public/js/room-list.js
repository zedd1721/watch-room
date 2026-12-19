// The "Active rooms" list on the home screen. Asks the server every few seconds.

const REFRESH_EVERY = 5000; // ms

const $ = (id) => document.getElementById(id);

function roomItem({ id, name, people, videoId, playing }, onJoin) {
  const picture = document.createElement(videoId ? 'img' : 'span');
  picture.className = 'thumb';
  if (videoId) {
    picture.src = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
    picture.alt = '';
  }

  const title = document.createElement('span');
  title.textContent = name || 'Unnamed room';
  const detail = document.createElement('small');
  const status = !videoId ? 'Waiting for a video' : playing ? 'Playing now' : 'Paused';
  detail.textContent = people + (people === 1 ? ' listener' : ' listeners') + ' · ' + status;
  title.append(detail);

  const button = document.createElement('button');
  button.type = 'button';
  button.append(picture, title);
  button.onclick = () => onJoin(id);

  const item = document.createElement('li');
  item.append(button);
  return item;
}

/** Keeps the list up to date. Returns a function that stops it. */
export function showActiveRooms(onJoin) {
  let timer;
  let stopped = false;
  let shown = ''; // what's on screen, so we only redraw on a change

  async function refresh() {
    try {
      const response = await fetch('/api/rooms');
      const text = await response.text();
      if (!stopped && response.ok && text !== shown) {
        const rooms = JSON.parse(text);
        $('rooms').replaceChildren(...rooms.map((room) => roomItem(room, onJoin)));
        $('active').hidden = rooms.length === 0;
        shown = text;
      }
    } catch {
      // Server unreachable. Keep the old list and try again.
    }
    if (!stopped) timer = setTimeout(refresh, REFRESH_EVERY);
  }

  refresh();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
