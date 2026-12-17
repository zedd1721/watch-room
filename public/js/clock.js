// Estimates the server's clock.
//
// Everyone's device clock is a bit different, so "the video was at 42s at
// 10:30:05" only works if we all agree what time it is. We ping the server,
// assume its reply was written halfway through the round trip, and keep the
// answer from the fastest ping, since that one has the least room for error.

let offset = null; // server time = performance.now() + offset
let bestRoundTrip = Infinity;
let timers = [];

export function startClockSync(send) {
  stopClockSync();
  bestRoundTrip = Infinity;
  const ping = () => send({ type: 'time', t0: performance.now() });
  timers = [0, 300, 600, 900, 1200].map((ms) => setTimeout(ping, ms));
  timers.push(setTimeout(() => startClockSync(send), 30_000));
}

export function stopClockSync() {
  timers.forEach(clearTimeout);
  timers = [];
}

export function handleTimeReply({ t0, now }) {
  const t1 = performance.now();
  if (t1 - t0 < bestRoundTrip) {
    bestRoundTrip = t1 - t0;
    offset = now - (t0 + t1) / 2;
  }
}

export const isSynced = () => offset !== null;
export const toServerTime = (localTime) => localTime + offset;
export const toLocalTime = (serverTime) => serverTime - offset;
