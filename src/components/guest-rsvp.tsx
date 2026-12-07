import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, Music2, Pause, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guestCopy } from "@/lib/guest-copy";
import { invitationDesignCopy } from "@/lib/invitation-design-copy";
import { updateGuestDetails, type InvitationData } from "@/lib/wedding.functions";
import { spotifyTrackSearch } from "@/lib/spotify.functions";
import type { SpotifyTrack } from "@/lib/spotify-search";
import type { WeddingLocale } from "@/lib/wedding-copy";
import { loadSpotifyApi, TrackPlayer, type PlayerState } from "./spotify-player";

/**
 * "And I promise to dance if you play this song…": one guest's song promises.
 * The catalogue is searched as the guest types; a typed title and artist always
 * work, so a search outage never blocks a reply.
 */
export function SongPicker({
  guestId,
  data,
  locale,
}: {
  guestId: string;
  data: InvitationData;
  locale: WeddingLocale;
}) {
  const copy = guestCopy[locale];
  const design = invitationDesignCopy[locale];
  const update = useServerFn(updateGuestDetails);
  const search = useServerFn(spotifyTrackSearch);
  const cache = useQueryClient();
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The track being listened to, and how its playing is going.
  const [preview, setPreview] = useState("");
  const [playback, setPlayback] = useState<PlayerState>("loading");
  function listen(id: string) {
    setPlayback("loading");
    setPreview((current) => (current === id ? "" : id));
  }
  function onPlayback(state: PlayerState) {
    // A track that reached its end gives the play button back.
    if (state === "ended") setPreview("");
    else setPlayback(state);
  }
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpotifyTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState("");
  const [manual, setManual] = useState(false);
  const latest = useRef(0);
  const songs = data.songs.filter((song) => song.guest_id === guestId);
  const cutoff = Date.parse(data.settings.songCutoff);
  const closed = !Number.isNaN(cutoff) && Date.now() > cutoff;

  // Search as the guest types, after a short pause; only the newest answer is shown.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setResults([]);
      setNote("");
      setSearching(false);
      return;
    }
    const run = ++latest.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await search({ data: { query: text } });
        if (run !== latest.current) return;
        setResults(found.results);
        setNote(
          !found.available ? design.unavailable : found.results.length ? "" : design.noResults,
        );
        if (!found.available) setManual(true);
      } catch {
        if (run !== latest.current) return;
        setResults([]);
        setNote(design.unavailable);
        setManual(true);
      } finally {
        if (run === latest.current) setSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query, search, design.unavailable, design.noResults]);

  // Spotify's player is fetched as soon as there is something to listen to, so the
  // first press on "play" starts the music without a wait.
  const listenable = results.length > 0 || data.songs.some((song) => song.guest_id === guestId);
  useEffect(() => {
    if (listenable) loadSpotifyApi().catch(() => {});
  }, [listenable]);

  async function add(track?: SpotifyTrack) {
    const name = (track?.title ?? title).trim();
    if (!name) return;
    setBusy(true);
    setError("");
    try {
      await update({
        data: {
          kind: "song",
          groupId: data.group.id,
          guestId,
          title: name,
          artist: track?.artist ?? artist,
          ...(track ? { trackUrl: track.url, trackId: track.id } : {}),
          ...(track?.cover ? { coverUrl: track.cover } : {}),
        },
      });
      setTitle("");
      setArtist("");
      if (track) {
        setQuery("");
        setPreview("");
      }
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await update({ data: { kind: "removeSong", groupId: data.group.id, id } });
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : copy.error);
    }
  }

  return (
    <div className="song-promise">
      <p className="font-display text-xl">{copy.song}</p>
      {!closed && (
        <>
          <Input
            type="search"
            maxLength={100}
            placeholder={design.searchPlaceholder}
            aria-label={`${design.searchPlaceholder} — ${copy.song}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          {searching && (
            <p role="status" className="text-sm text-muted-foreground">
              {design.searching}
            </p>
          )}
          {!searching && note && (
            <p role="status" className="text-sm text-muted-foreground">
              {note}
            </p>
          )}
          {!!results.length && (
            <ul className="space-y-2" aria-label={design.results}>
              {results.map((track) => (
                <li key={track.id} className="song-result">
                  <Cover url={track.cover} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block truncate">{track.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[track.artist, track.album].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Preview ${track.title}`}
                    aria-pressed={preview === track.id}
                    onClick={() => listen(track.id)}
                  >
                    <PlayIcon active={preview === track.id} state={playback} />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    aria-label={`${design.addTrack} — ${track.title}`}
                    title={design.addTrack}
                    disabled={busy || songs.some((song) => song.track_id === track.id)}
                    onClick={() => void add(track)}
                  >
                    <Plus />
                  </Button>
                  {preview === track.id && <TrackPlayer id={track.id} onState={onPlayback} />}
                </li>
              ))}
            </ul>
          )}
          {manual ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                maxLength={200}
                placeholder={copy.title}
                aria-label={copy.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void add();
                  }
                }}
              />
              <Input
                maxLength={200}
                placeholder={copy.artist}
                aria-label={copy.artist}
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void add();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!title.trim() || busy}
                onClick={() => void add()}
              >
                <Plus />
                {copy.add}
              </Button>
            </div>
          ) : (
            <Button type="button" variant="link" className="px-0" onClick={() => setManual(true)}>
              {design.manual}
            </Button>
          )}
        </>
      )}
      {songs.map((song) => {
        const id = song.track_id ?? trackIdFromUrl(song.track_url);
        const label = [song.title, song.artist].filter(Boolean).join(" · ");
        return (
          <div key={song.id} className="song-result">
            <Cover url={song.cover_url ?? ""} />
            <span className="min-w-0 flex-1 truncate text-sm">
              {song.track_url ? (
                <a
                  href={song.track_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4"
                >
                  {label}
                </a>
              ) : (
                label
              )}
            </span>
            {id && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Preview ${song.title}`}
                aria-pressed={preview === id}
                onClick={() => listen(id)}
              >
                <PlayIcon active={preview === id} state={playback} />
              </Button>
            )}
            {!closed && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${copy.remove} ${song.title}`}
                title={copy.remove}
                onClick={() => void remove(song.id)}
              >
                <Trash2 />
              </Button>
            )}
            {id && preview === id && <TrackPlayer id={id} onState={onPlayback} />}
          </div>
        );
      })}
      {!songs.length && closed && <p className="text-sm text-muted-foreground">{copy.noSongs}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Cover({ url }: { url: string }) {
  return url ? (
    <img src={url} alt="" loading="lazy" className="song-cover" />
  ) : (
    <span className="song-cover song-cover-empty" aria-hidden="true">
      <Music2 className="size-4" />
    </span>
  );
}

function trackIdFromUrl(url?: string | null) {
  return url?.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/)?.[1] ?? "";
}

function PlayIcon({ active, state }: { active: boolean; state: PlayerState }) {
  if (!active) return <Play />;
  return state === "loading" ? <LoaderCircle className="animate-spin" /> : <Pause />;
}
