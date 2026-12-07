import { useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { invitationDesignCopy } from "@/lib/invitation-design-copy";
import { guestCopy } from "@/lib/guest-copy";
import { allowedPhoto } from "@/lib/wedding-rules";
import { shareMemoryNote, uploadWeddingPhoto, type InvitationData } from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

type Memory = InvitationData["photos"][number];
const isNote = (memory: Memory) => memory.storage_path.startsWith("notes/");

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * "A memory together": a group writes an anecdote, adds one or several photos,
 * or both. What it shares is shown back to that group only; the two
 * administrators see every group's memories in their own area.
 */
export function Memories({ data, locale }: { data: InvitationData; locale: WeddingLocale }) {
  const copy = guestCopy[locale];
  const design = invitationDesignCopy[locale];
  const upload = useServerFn(uploadWeddingPhoto);
  const note = useServerFn(shareMemoryNote);
  const cache = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<Memory | null>(null);
  const notes = data.photos.filter(isNote);
  const photos = data.photos.filter((memory) => !isNote(memory));

  function choose(list: FileList | null) {
    const chosen = [...(list ?? [])];
    setMessage(chosen.some((file) => !allowedPhoto(file.type, file.size)) ? copy.photoError : "");
    setFiles((current) => [
      ...current,
      ...chosen.filter((file) => allowedPhoto(file.type, file.size)),
    ]);
  }

  async function share(e: FormEvent) {
    e.preventDefault();
    const words = text.trim();
    if (!words && !files.length) return;
    setMessage("");
    try {
      if (words) {
        setProgress(design.sending);
        await note({ data: { groupId: data.group.id, text: words } });
        setText("");
      }
      // One file at a time: each is saved as soon as it arrives, so a dropped
      // connection loses only the files not yet sent, which stay in the list.
      const waiting = [...files];
      for (const [index, file] of waiting.entries()) {
        setProgress(`${design.sending} ${index + 1}/${waiting.length}`);
        await upload({
          data: {
            groupId: data.group.id,
            type: file.type as "image/jpeg" | "image/png" | "image/webp",
            base64: await asBase64(file),
            caption: "",
          },
        });
        setFiles((current) => current.filter((item) => item !== file));
      }
      setMessage(design.shared);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : copy.error);
    } finally {
      setProgress("");
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
    }
  }

  return (
    <section id="photos" className="wedding-section memories-section scroll-mt-24">
      <p className="section-kicker">❧</p>
      <h2 className="font-display text-4xl sm:text-5xl">{design.memories}</h2>
      <p className="mt-3 text-muted-foreground">{design.memoriesIntro}</p>
      <form onSubmit={share} className="mt-8 space-y-4">
        <Textarea
          className="min-h-32"
          aria-label={design.anecdote}
          placeholder={design.anecdote}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
        />
        <input
          ref={picker}
          className="hidden"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            choose(e.target.files);
            e.target.value = "";
          }}
        />
        {!!files.length && (
          <ul className="flex flex-wrap gap-2" aria-label={design.addFiles}>
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="memory-file">
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  aria-label={`${copy.remove} ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={!!progress}
            onClick={() => picker.current?.click()}
          >
            <ImagePlus />
            {design.addFiles}
          </Button>
          <Button disabled={!!progress || (!text.trim() && !files.length)}>
            {progress || design.share}
          </Button>
          {message && (
            <p role="status" className="text-sm">
              {message}
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{design.onlyYou}</p>
      </form>
      {!!notes.length && (
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {notes.map((memory) => (
            <blockquote key={memory.id} className="memory-note">
              {memory.caption}
            </blockquote>
          ))}
        </div>
      )}
      {!!photos.length && (
        <div className="memories-grid mt-10">
          {photos.map((photo) => (
            <figure key={photo.id} className="memory-photo">
              <Button
                variant="ghost"
                className="memory-open"
                aria-label={photo.caption || copy.photos}
                onClick={() => setSelected(photo)}
              >
                <img src={photo.url} alt={photo.caption} loading="lazy" />
              </Button>
              {photo.caption && (
                <figcaption className="px-2 pb-3 pt-4 text-sm">{photo.caption}</figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      <Dialog open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="max-w-4xl">
          <DialogTitle>{selected?.caption || design.memories}</DialogTitle>
          <DialogDescription>{design.onlyYou}</DialogDescription>
          {selected && (
            <img
              src={selected.url}
              alt={selected.caption}
              className="max-h-[70svh] w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
