// Server-only: Spotify client-credentials token plus catalogue search. Never import from client code.
import { mapSpotifyTracks, spotifySearchQuery, type SpotifyTrack } from './spotify-search';

let cached: { token: string; until: number } | null = null;

async function accessToken(): Promise<string | null> {
  const id = process.env['SPOTIFY_CLIENT_ID'];
  const secret = process.env['SPOTIFY_CLIENT_SECRET'];
  if (!id || !secret) return null;
  const now = Date.now();
  if (cached && cached.until > now + 30_000) return cached.token;
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    redirect: 'manual',
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Spotify token request failed [${response.status}]: ${body}`);
    throw new Error('Spotify refused the connection.');
  }
  const payload: unknown = await response.json();
  const token = payload && typeof payload === 'object' ? (Reflect.get(payload, 'access_token') ?? '') : '';
  if (typeof token !== 'string' || !token) throw new Error('Spotify returned no access token.');
  const raw = payload && typeof payload === 'object' ? Reflect.get(payload, 'expires_in') : null;
  const expiresIn = typeof raw === 'number' && raw > 60 ? raw : 3600;
  cached = { token, until: now + expiresIn * 1000 };
  return token;
}

export type SpotifySearchResult = { available: boolean; results: SpotifyTrack[]; error: string };

export async function searchSpotifyTracks(value: string): Promise<SpotifySearchResult> {
  const query = spotifySearchQuery(value);
  const token = await accessToken();
  if (!token) return { available: false, results: [], error: '' };
  const response = await fetch(`https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(query)}`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'manual',
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Spotify search failed [${response.status}]: ${body}`);
    return { available: true, results: [], error: 'unavailable' };
  }
  return { available: true, results: mapSpotifyTracks(await response.json()), error: '' };
}
