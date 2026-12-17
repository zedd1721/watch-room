// Makes the YouTube player match the room: right video, playing or paused,
// and close enough to the right second.

const PLAYING_TOLERANCE = 0.4; // seconds off before we seek, while playing
const PAUSED_TOLERANCE = 0.5; // seconds off before we seek, while paused
const FIRST_RETRY = 2000; // ms between corrections while playing...
const MAX_RETRY = 15_000; // ...doubling up to this if seeking isn't helping
const BUFFER_WAIT = 5000; // ms to leave a player alone when it isn't playing yet

export let player = null;
let ready = false;
let loadedVideoId = null;
let lastSeek = -Infinity;
let misses = 0; // corrections in a row that didn't get us within tolerance

export const isReady = () => ready;

/** Loads YouTube's script and creates the player inside #player. */
export function createPlayer({ volume, onReady, onError }) {
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      // Native controls are off: all input goes through our own buttons.
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
      events: {
        onReady: () => {
          player.setVolume(volume());
          ready = true;
          onReady();
        },
        onError: () => onError("This video can't be played here (private, removed or embedding disabled). Try another link."),
      },
    });
  };

  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => onError('Could not reach YouTube. Check your connection and reload.');
  document.head.append(script);
}

/** Call when the room state changes, so the next correction isn't held back. */
export function resetCorrections() {
  lastSeek = -Infinity;
  misses = 0;
}

/** Seeks, unless we already seeked less than `wait` ms ago. Returns true if it did. */
function seekTo(seconds, wait) {
  if (performance.now() - lastSeek < wait) return false;
  lastSeek = performance.now();
  player.seekTo(seconds, true);
  return true;
}

/**
 * Brings the player in line with the room. Safe to call as often as you like.
 * `position` is where the room is right now, in seconds.
 * Returns true if it loaded a new video.
 */
export function syncPlayer({ videoId, playing }, position) {
  if (loadedVideoId !== videoId) {
    loadedVideoId = videoId;
    lastSeek = performance.now();
    const options = { videoId, startSeconds: position };
    playing ? player.loadVideoById(options) : player.cueVideoById(options);
    return true;
  }

  const duration = player.getDuration();
  const target = duration ? Math.min(position, duration) : position;
  if (playing) keepPlaying(target, duration);
  else keepPaused(target);
  return false;
}

function keepPlaying(target, duration) {
  const status = player.getPlayerState();
  const { ENDED, PLAYING, BUFFERING } = YT.PlayerState;
  if (status === ENDED && duration && target > duration - 1) return;

  const drift = Math.abs(player.getCurrentTime() - target);
  if (drift <= PLAYING_TOLERANCE) {
    if (status === PLAYING) misses = 0;
  } else if (status !== BUFFERING) {
    // Seeking makes YouTube buffer. If it keeps not helping (slow internet),
    // wait longer each time, otherwise the video would stutter forever.
    const backoff = Math.min(FIRST_RETRY * 2 ** Math.max(0, misses - 1), MAX_RETRY);
    if (seekTo(target, status === PLAYING ? backoff : BUFFER_WAIT)) misses++;
  }

  if (status !== PLAYING && status !== BUFFERING) player.playVideo();
}

function keepPaused(target) {
  const status = player.getPlayerState();
  const { PLAYING, BUFFERING, CUED } = YT.PlayerState;
  if (status === PLAYING || status === BUFFERING) player.pauseVideo();
  if (status !== CUED && Math.abs(player.getCurrentTime() - target) > PAUSED_TOLERANCE) {
    seekTo(target, BUFFER_WAIT);
  }
}
