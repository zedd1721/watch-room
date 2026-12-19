# Watch Room

Listen to music and watch YouTube videos together, in sync.

Create a room (or pick an active one), send the link to your friends and paste a YouTube link. It plays for everyone at the same time, and anyone in the room can play, pause or seek.

## Features

- No login or signup
- Name your room when you create it
- Active rooms are listed on the home page, so anyone can join them
- Synced play, pause and seek
- Everyone in the room can control playback
- People who join late start at the current point in the video
- Automatic correction when someone's player falls behind
- Live count of people in the room
- Volume is per person, so changing yours doesn't affect anyone else

## Getting started

You need [Node.js](https://nodejs.org) (tested on v24) and an internet connection.

```bash
npm install
npm start
```

Open http://localhost:3000.

To use a different port:

```bash
PORT=4000 npm start
```

## How to use it

1. Type a room name if you like, then click **Create a room**. You get a URL like `/room/3f9a1c7e2b4d8a06`.
2. Click **Join room**. This click is needed because browsers block sound until you interact with the page.
3. Click **Copy invite link** and send it to your friends.
4. Paste a YouTube link and click **Play for everyone**.

These link formats work:

- `https://www.youtube.com/watch?v=VIDEO_ID`
- `https://youtu.be/VIDEO_ID`
- `https://music.youtube.com/watch?v=VIDEO_ID`
- `https://www.youtube.com/shorts/VIDEO_ID`
- `https://www.youtube.com/live/VIDEO_ID`
- `https://www.youtube.com/embed/VIDEO_ID`
- `VIDEO_ID` on its own

## How it works

The video itself never passes through this server. Each person's browser streams it directly from YouTube. The server only keeps track of **what** should be playing and **where** it should be.

```
   Browser A                 Server                  Browser B
       |                       |                         |
       |------- pause -------->|                         |
       |                       |  update room state      |
       |<--- paused at 42s ----|---- paused at 42s ----->|
       |                       |                         |
   pause player                                     pause player
```

### Room state

For each room the server stores its name and four playback values:

| Field      | Meaning                                    |
| ---------- | ------------------------------------------ |
| `videoId`  | The YouTube video being played             |
| `playing`  | Whether it is playing or paused            |
| `position` | Playback position (seconds) at time `at`   |
| `at`       | Server timestamp of the last change        |

The server doesn't run a timer for each room. When it needs the current position, it calculates it:

```
current position = position + (now - at)   if playing
current position = position                if paused
```

### Active rooms

The home page fetches `GET /api/rooms` every 5 seconds. It returns up to 30 rooms that have at least one person in them, busiest first:

```json
[{ "id": "3f9a1c7e2b4d8a06", "name": "Friday night", "people": 2, "videoId": "aqz-KE-bpKQ", "playing": true }]
```

### Messages

Browsers connect over a WebSocket at `/ws/<roomId>` (the creator adds `?name=...`, used only when the room is created, up to 40 characters) and send JSON:

| Message                                              | Effect                             |
| ---------------------------------------------------- | ---------------------------------- |
| `{ "type": "load", "videoId": "..." }`               | Play a new video from the start    |
| `{ "type": "play", "position": 42 }`                 | Resume from 42 seconds             |
| `{ "type": "pause", "position": 42 }`                | Pause at 42 seconds                |
| `{ "type": "seek", "position": 42 }`                 | Jump to 42 seconds                 |
| `{ "type": "time", "t0": 1234 }`                     | Ask for the server's clock         |

Playback commands also carry `id` (a per-client counter) and `at` (when the user clicked, in server time).

After every change, and whenever someone joins or leaves, the server sends the room state to everyone in that room:

```json
{ "name": "Friday night", "videoId": "aqz-KE-bpKQ", "playing": true, "position": 42.3, "at": 1797500000000, "now": 1797500000050, "rev": 7, "people": 3, "ack": 2 }
```

`rev` increases with every playback change, and `ack` is the last command `id` the server received from that client.

### Staying in sync

- **Clock sync.** Each browser pings the server a few times on connect and every 30s, and uses the fastest reply to estimate the server's clock. This lets it account for network delay when working out the current position.
- **Instant controls.** A click is applied locally right away and then sent to the server. Until the server acknowledges it, the browser ignores older room state so its player doesn't flip back.
- **Drift correction.** Every 500ms each browser compares its player with the room state. While playing, it seeks if it is more than **0.4s** off, at most every 2s, backing off up to 15s if seeking isn't closing the gap. While paused, it seeks if it is more than **0.5s** off.

YouTube's own controls are disabled and the page uses its own buttons. This way only real user actions are sent to the server, and a player reacting to a sync doesn't trigger another sync.

## Project structure

```
watch-room/
├── server.js               # Web server + WebSocket setup. Start reading here
├── server/
│   └── rooms.js            # Room state: who is in it, what it's playing
├── public/                 # Everything that runs in the browser
│   ├── index.html          # Page markup
│   ├── css/
│   │   └── style.css       # All styling
│   └── js/
│       ├── main.js         # Home screen: create or join a room
│       ├── room-list.js    # The list of active rooms on the home screen
│       ├── room.js         # Room screen: connects buttons, server and player
│       ├── connection.js   # WebSocket, with automatic reconnect
│       ├── clock.js        # Estimates the server's clock
│       ├── player.js       # YouTube player and drift correction
│       └── youtube-link.js # Gets the video ID out of a YouTube link
├── package.json
└── README.md
```

To follow what happens when someone presses **Pause**, read in this order:

1. `public/js/room.js` → `command()` pauses locally and sends the command
2. `server/rooms.js` → `applyCommand()` updates the room and broadcasts it
3. `public/js/room.js` → `onServerState()` receives it in everyone else's browser
4. `public/js/player.js` → `syncPlayer()` pauses their YouTube player

If you add a new file under `public/`, also add it to `FILES` in `server.js`.

The only dependency is [`ws`](https://www.npmjs.com/package/ws). There is no framework and no build step.

## Deployment

It needs a host that runs a long-running Node process and supports WebSockets. [Render](https://render.com) has a free plan that works:

1. Push the project to GitHub (with `node_modules` in `.gitignore`).
2. On Render, click **New → Web Service** and select the repo.
3. Set the build command to `npm install` and the start command to `npm start`.
4. Choose the free instance type and deploy.

The server reads the `PORT` environment variable, so no code changes are needed.

Run a **single instance**. Rooms are stored in memory, so with several instances people in the same room could land on different servers and not see each other.

## Known limitations

- Videos with embedding disabled by the uploader won't play. This is common with official music videos.
- Rooms are lost when the server restarts.
- A room that stays empty for 5 minutes is closed.
- There are no private rooms or passwords. Every active room is listed publicly, and anyone can join and control playback.
- There is no rate limiting or cap on the number of rooms.
- Each player can be up to about 0.4s off before a correction happens, and more while it is buffering.

## Troubleshooting

| Problem | Try this |
| --- | --- |
| "This video can't be played here" | The video is private, removed or not embeddable. Use another upload. |
| "Disconnected, reconnecting…" | Check that the server is running. On a host, check that WebSockets are supported. |
| `EADDRINUSE` on start | Port 3000 is taken. Run `PORT=4000 npm start`. |
| Friends can't open the link | A `localhost` link only works on your computer. Deploy the app first. |
| Site takes a minute to open | Free hosts like Render sleep when idle. Wait for it to wake up. |
