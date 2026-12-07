import { useEffect, useRef, useState } from "react";

// Spotify's own player, driven from the page so that one press on "play" starts
// the music. It uses Spotify's iFrame API: the small player is created out of
// sight and told to play. Some browsers refuse sound that the visitor did not
// start inside the player itself; when nothing plays after a moment, the player
// is shown so that its own button can be pressed.

type PlaybackEvent = {
  data: { isPaused: boolean; isBuffering: boolean; duration: number; position: number };
};
type Controller = {
  play: () => void;
  destroy: () => void;
  addListener: (event: string, handler: (event: PlaybackEvent) => void) => void;
};
type IFrameApi = {
  createController: (
    element: HTMLElement,
    options: { uri: string; width: string; height: number },
    callback: (controller: Controller) => void,
  ) => void;
};
type ApiWindow = Window & { onSpotifyIframeApiReady?: (api: IFrameApi) => void };

let api: Promise<IFrameApi> | null = null;

/** Loads Spotify's player script once for the page. */
export function loadSpotifyApi(): Promise<IFrameApi> {
  api ??= new Promise<IFrameApi>((resolve, reject) => {
    (window as ApiWindow).onSpotifyIframeApiReady = resolve;
    const script = document.createElement("script");
    script.src = "https://open.spotify.com/embed/iframe-api/v1";
    script.async = true;
    script.onerror = () => {
      api = null;
      script.remove();
      reject(new Error("Spotify player unavailable"));
    };
    document.body.appendChild(script);
  });
  return api;
}

export type PlayerState = "loading" | "playing" | "manual" | "ended";

/**
 * Plays one track as soon as it is mounted, and reports what happens:
 * "playing" once sound started, "ended" when it stops, and "manual" when the
 * browser left the start to the visitor (Spotify's player is then visible).
 */
export function TrackPlayer({
  id,
  onState,
}: {
  id: string;
  onState: (state: PlayerState) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const report = useRef(onState);
  report.current = onState;
  const [manual, setManual] = useState(false);
  const [plain, setPlain] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let started = false;
    let shown = false;
    let controller: Controller | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const host = document.createElement("div");
    holder.current?.appendChild(host);
    const showPlayer = () => {
      if (cancelled || started) return;
      shown = true;
      setManual(true);
      report.current("manual");
    };
    loadSpotifyApi()
      .then((spotify) => {
        if (cancelled) return;
        spotify.createController(
          host,
          { uri: `spotify:track:${id}`, width: "100%", height: 80 },
          (created) => {
            if (cancelled) {
              created.destroy();
              return;
            }
            controller = created;
            created.addListener("playback_update", (event) => {
              const { isPaused, duration, position } = event.data;
              setProgress(duration ? Math.min(1, position / duration) : 0);
              if (!isPaused) {
                started = true;
                report.current(shown ? "manual" : "playing");
              } else if (started && !shown) report.current("ended");
            });
            let asked = false;
            const play = () => {
              if (asked || cancelled) return;
              asked = true;
              created.play();
            };
            created.addListener("ready", play);
            // Should the player be ready before it could say so.
            timers.push(setTimeout(play, 1500));
            timers.push(setTimeout(showPlayer, 4000));
          },
        );
      })
      .catch(() => {
        // Without Spotify's script, its plain player is shown instead.
        if (cancelled) return;
        setPlain(true);
        report.current("manual");
      });
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      controller?.destroy();
      host.remove();
    };
  }, [id]);

  return (
    <>
      {!manual && !plain && (
        <span className="song-progress" aria-hidden="true">
          <span style={{ width: `${Math.round(progress * 100)}%` }} />
        </span>
      )}
      <div
        ref={holder}
        className="song-player"
        data-visible={manual}
        aria-hidden={!manual}
        hidden={plain}
      />
      {plain && (
        <iframe
          title="Spotify"
          className="w-full basis-full rounded-xl"
          height={80}
          src={`https://open.spotify.com/embed/track/${encodeURIComponent(id)}`}
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
        />
      )}
    </>
  );
}
