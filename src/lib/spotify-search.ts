// Browser-safe helpers shared by the Spotify search server code and its tests.
export type SpotifyTrack = { id: string; title: string; artist: string; album: string; url: string; cover: string };

export function spotifySearchQuery(value: string): string {
  const query = value.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!query) throw new Error('Indiquez un titre ou un artiste à chercher.');
  return query;
}

export function isSpotifyTrackUrl(value: string) {
  return /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+(?:\?[^\s]*)?$/.test(value);
}

/** Cover art is only ever loaded from Spotify's own image hosts. */
export function isSpotifyImageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(url.hostname);
  } catch {
    return false;
  }
}

export function isSpotifyTrackId(value: string) {
  return /^[A-Za-z0-9]{1,40}$/.test(value);
}

function text(value: unknown) { return typeof value === 'string' ? value : ''; }

// Spotify lists album images largest first; the middle one suits a small thumbnail.
function albumCover(album: unknown) {
  const images = album && typeof album === 'object' ? Reflect.get(album, 'images') : null;
  if (!Array.isArray(images)) return '';
  const urls = images.map(i => (i && typeof i === 'object' ? text(Reflect.get(i, 'url')) : '')).filter(isSpotifyImageUrl);
  return urls[1] ?? urls[0] ?? '';
}

function artistNames(value: unknown) {
  if (!Array.isArray(value)) return '';
  return value.map(a => (a && typeof a === 'object' ? text(Reflect.get(a, 'name')) : '')).filter(Boolean).join(', ');
}

export function mapSpotifyTracks(payload: unknown): SpotifyTrack[] {
  const container = payload && typeof payload === 'object' ? Reflect.get(payload, 'tracks') : null;
  const items = container && typeof container === 'object' ? Reflect.get(container, 'items') : null;
  if (!Array.isArray(items)) return [];
  return items.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const id = text(Reflect.get(item, 'id'));
    const title = text(Reflect.get(item, 'name'));
    const external = Reflect.get(item, 'external_urls');
    const url = external && typeof external === 'object' ? text(Reflect.get(external, 'spotify')) : '';
    if (!id || !title || !isSpotifyTrackUrl(url)) return [];
    const album = Reflect.get(item, 'album');
    return [{ id, title, artist: artistNames(Reflect.get(item, 'artists')), album: album && typeof album === 'object' ? text(Reflect.get(album, 'name')) : '', url, cover: albumCover(album) }];
  }).slice(0, 10);
}
