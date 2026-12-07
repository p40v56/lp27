import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { diagnoseSpotify, searchSpotifyTracks } from './spotify.server';

// Only signed-in guests may use the catalogue search; the credentials stay server-side.
export const spotifyTrackSearch = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ query: z.string().max(120) }).parse(input))
  .handler(async ({ data }) => {
    try {
      return await searchSpotifyTracks(data.query);
    } catch (error) {
      console.error(error);
      return { available: false, results: [], error: 'unavailable' };
    }
  });

// For the administrators: tries the catalogue for real and reports what Spotify answers.
export const checkSpotify = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error } = await context.supabase.rpc('wedding_is_admin');
    if (error || !allowed) throw new Error('Cet accès n’est pas administrateur.');
    return diagnoseSpotify();
  });
