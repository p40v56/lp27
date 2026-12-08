import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Music, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkSpotify } from "@/lib/spotify.functions";

/**
 * Tries the song catalogue for real, from the server, and shows what Spotify
 * answered: the search works, or the reason it does not. Until it works,
 * guests still add songs by typing the title and the artist.
 */
export function SpotifyCheck() {
  const check = useServerFn(checkSpotify);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ state: string; detail: string } | null>(null);
  async function run() {
    setBusy(true);
    setResult(null);
    try {
      setResult(await check());
    } catch (error) {
      setResult({
        state: "refused",
        detail: error instanceof Error && error.message ? error.message : "Test impossible.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium">Recherche de chansons Spotify</h3>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Les invités voient la recherche dans « Vos chansons » une fois qu’ils ont répondu qu’ils
        viennent danser. Ce test interroge Spotify depuis le site et affiche sa réponse.
      </p>
      <Button
        type="button"
        className="mt-4"
        variant="outline"
        disabled={busy}
        onClick={() => void run()}
      >
        <Music />
        {busy ? "Test en cours…" : "Tester la recherche Spotify"}
      </Button>
      {result && (
        <p role="status" className="mt-4 flex max-w-2xl items-start gap-2 text-sm leading-6">
          {result.state === "ok" ? (
            <Check className="mt-1 size-4 shrink-0 text-primary" />
          ) : (
            <TriangleAlert className="mt-1 size-4 shrink-0 text-stationery-gold" />
          )}
          {result.detail}
        </p>
      )}
    </div>
  );
}
