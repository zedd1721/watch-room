const isVideoId = (text) => /^[\w-]{11}$/.test(text);

/** Returns the video ID from a YouTube link (or a bare ID), or null. */
export function parseVideoId(text) {
  text = text.trim();
  if (isVideoId(text)) return text;

  let url;
  try {
    url = new URL(/^https?:/.test(text) ? text : 'https://' + text);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (host === 'youtube.com') {
    id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
  }
  return isVideoId(id) ? id : null;
}
