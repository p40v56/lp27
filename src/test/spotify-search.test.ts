import {describe,it,expect} from 'vitest';
import {spotifySearchQuery,mapSpotifyTracks,isSpotifyTrackUrl,isSpotifyImageUrl} from '@/lib/spotify-search';

describe('Spotify catalogue search helpers',()=>{
 it('collapses the typed query and rejects an empty one',()=>{
  expect(spotifySearchQuery('  am   ira  ')).toBe('am ira');
  expect(()=>spotifySearchQuery('   ')).toThrow();
 });
 it('only accepts a direct Spotify track link',()=>{
  expect(isSpotifyTrackUrl('https://open.spotify.com/track/12345')).toBe(true);
  expect(isSpotifyTrackUrl('https://open.spotify.com/playlist/12345')).toBe(false);
  expect(isSpotifyTrackUrl('http://open.spotify.com/track/12345')).toBe(false);
 });
 it('maps a search response into title, artist, album and link',()=>{
  const tracks=mapSpotifyTracks({tracks:{items:[
   {id:'a',name:'Song',artists:[{name:'One'},{name:'Two'}],album:{name:'LP',images:[{url:'https://i.scdn.co/image/large'},{url:'https://i.scdn.co/image/medium'},{url:'https://evil.example/x.png'}]},external_urls:{spotify:'https://open.spotify.com/track/a'}},
   {id:'b',name:'Skipped',artists:[],external_urls:{spotify:'https://open.spotify.com/album/b'}},
   {id:'c',name:'No link',artists:[{name:'Three'}]},
  ]}});
  expect(tracks).toEqual([{id:'a',title:'Song',artist:'One, Two',album:'LP',url:'https://open.spotify.com/track/a',cover:'https://i.scdn.co/image/medium'}]);
 });
 it('only loads cover art from Spotify image hosts',()=>{
  expect(isSpotifyImageUrl('https://i.scdn.co/image/abc')).toBe(true);
  expect(isSpotifyImageUrl('https://image-cdn-ak.spotifycdn.com/image/abc')).toBe(true);
  expect(isSpotifyImageUrl('http://i.scdn.co/image/abc')).toBe(false);
  expect(isSpotifyImageUrl('https://scdn.co.evil.example/image')).toBe(false);
  expect(isSpotifyImageUrl('not a url')).toBe(false);
 });
 it('returns nothing for a malformed response',()=>{
  expect(mapSpotifyTracks(null)).toEqual([]);
  expect(mapSpotifyTracks({tracks:{items:'nope'}})).toEqual([]);
 });
});
