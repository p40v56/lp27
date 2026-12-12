import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Globe, ImagePlus, Mail, Save, Trash2 } from "lucide-react";
import { Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "./wedding-fields";
import { saveMailImage, saveSiteDescription, type ManagementData } from "@/lib/wedding.functions";
import {
  mailImageUrl,
  readMailImage,
  readSiteDescription,
  siteDescriptionLimit,
  siteImageTypes,
  siteImageUrl,
  sitePageDefaults,
  sitePages,
  siteTitleLimit,
  type SiteImageType,
  type SitePage,
} from "@/lib/site-description";
import { programmeImageLimit } from "@/lib/programme";

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * How the site presents itself from outside: the title of each page in the
 * browser tab and in link previews, the sentence under it, the thumbnail.
 * Saved by its own button, apart from the private settings: what is written
 * here is seen before any sign-in.
 */
export function SiteDescriptionSettings({ data }: { data: ManagementData }) {
  const save = useServerFn(saveSiteDescription);
  const cache = useQueryClient();
  const saved = readSiteDescription(data.settings);
  const [titles, setTitles] = useState<Partial<Record<SitePage, string>>>(saved.titles);
  const [description, setDescription] = useState(saved.description);
  // The picture waiting to be saved, a wish to remove the current one, or nothing new.
  const [picked, setPicked] = useState<{ file: File; preview: string } | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const shown = picked === "remove" ? "" : picked ? picked.preview : siteImageUrl(saved, origin);
  const changed =
    picked !== null ||
    description.trim() !== saved.description ||
    sitePages.some((page) => (titles[page] ?? "").trim() !== (saved.titles[page] ?? ""));

  function pick(chosen: File | undefined) {
    setProblem("");
    if (!chosen) return;
    if (!(siteImageTypes as readonly string[]).includes(chosen.type)) {
      setProblem("Choisissez une image JPEG, PNG ou WebP.");
      return;
    }
    if (chosen.size > programmeImageLimit) {
      setProblem("Image trop volumineuse : 5 Mo maximum.");
      return;
    }
    setPicked({ file: chosen, preview: URL.createObjectURL(chosen) });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNote("");
    setProblem("");
    try {
      await save({
        data: {
          titles: Object.fromEntries(
            sitePages.map((page) => [page, (titles[page] ?? "").trim()]),
          ) as Record<SitePage, string>,
          description: description.trim(),
          image:
            picked === "remove"
              ? "remove"
              : picked
                ? { type: picked.file.type as SiteImageType, base64: await asBase64(picked.file) }
                : "keep",
        },
      });
      setPicked(null);
      if (file.current) file.current.value = "";
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setNote(
        "Description du site enregistrée. Les titres changent à la prochaine ouverture d’une page ; un aperçu de lien déjà affiché dans une messagerie peut rester l’ancien un certain temps.",
      );
    } catch (error) {
      setProblem(
        error instanceof Error && error.message ? error.message : "Enregistrement impossible.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Description du site"
      icon={Globe}
      note={
        <>
          Le titre de chaque page (onglet du navigateur, aperçu d’un lien partagé), la phrase qui
          l’accompagne et la miniature.{" "}
          <strong>
            Tout ce qui est écrit ici est public : visible, avant toute connexion, par quiconque
            ouvre l’adresse du site ou reçoit un lien.
          </strong>{" "}
          N’y mettez que ce que vous acceptez de montrer à tous.
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-8">
        <fieldset>
          <legend className="text-sm font-medium">Titre de chaque page</legend>
          <p className="mt-1 text-xs text-muted-foreground">
            Laissé vide, une page garde le titre indiqué en gris.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {sitePages.map((page) => (
              <Field key={page} label={sitePageDefaults[page].label}>
                <Input
                  value={titles[page] ?? ""}
                  placeholder={sitePageDefaults[page].title}
                  maxLength={siteTitleLimit}
                  onChange={(e) => setTitles((old) => ({ ...old, [page]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
        </fieldset>
        <Field label="Phrase sous le titre, dans les aperçus de lien (facultatif)">
          <Textarea
            className="min-h-20 max-w-2xl"
            value={description}
            placeholder={sitePageDefaults.home.description}
            maxLength={siteDescriptionLimit}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div role="group" aria-label="Miniature du site" className="grid gap-3">
          <p className="text-sm font-medium">Miniature du site</p>
          <p className="max-w-2xl text-xs text-muted-foreground">
            L’image qui accompagne un lien vers le site dans une messagerie. Format paysage
            conseillé, par exemple 1200 × 630 px ; JPEG, PNG ou WebP, 5 Mo au plus. Sans miniature,
            la page d’accueil montre le jardin et les autres pages n’ont pas d’image.
          </p>
          {shown ? (
            <img
              src={shown}
              alt="Miniature actuelle du site"
              className="aspect-[1200/630] w-full max-w-sm rounded-md border object-cover"
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {picked === "remove"
                ? "La miniature sera retirée à l’enregistrement."
                : "Aucune miniature propre au site."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={file}
              type="file"
              accept={siteImageTypes.join(",")}
              className="sr-only"
              aria-label="Choisir la miniature du site"
              onChange={(e) => pick(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              <ImagePlus />
              {shown ? "Changer la miniature" : "Choisir une miniature"}
            </Button>
            {shown && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setPicked(saved.image ? "remove" : null);
                  if (file.current) file.current.value = "";
                }}
              >
                <Trash2 />
                Retirer la miniature
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy || !changed}>
            <Save />
            Enregistrer la description du site
          </Button>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
        </div>
        {note && (
          <p role="status" className="border-l-2 border-stationery-gold pl-4 text-sm">
            {note}
          </p>
        )}
      </form>
    </Panel>
  );
}

/**
 * The illustration every e-mail shows beside its text, in an arch on a green
 * panel. Saved as soon as it is chosen. A mailbox fetches it without any
 * session, long after the message left: like the thumbnail it is public, and
 * an e-mail already sent shows whichever picture is here when it is opened.
 */
export function MailIllustration({ data }: { data: ManagementData }) {
  const save = useServerFn(saveMailImage);
  const cache = useQueryClient();
  const saved = readMailImage(data.settings);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const shown = mailImageUrl(saved, origin);

  async function send(image: "remove" | { type: SiteImageType; base64: string }, done: string) {
    setBusy(true);
    setNote("");
    setProblem("");
    try {
      await save({ data: { image } });
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setNote(done);
    } catch (error) {
      setProblem(
        error instanceof Error && error.message ? error.message : "Enregistrement impossible.",
      );
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  async function pick(chosen: File | undefined) {
    setProblem("");
    if (!chosen) return;
    if (!(siteImageTypes as readonly string[]).includes(chosen.type)) {
      setProblem("Choisissez une image JPEG, PNG ou WebP.");
      return;
    }
    if (chosen.size > programmeImageLimit) {
      setProblem("Image trop volumineuse : 5 Mo maximum.");
      return;
    }
    await send(
      { type: chosen.type as SiteImageType, base64: await asBase64(chosen) },
      "Illustration enregistrée : les prochains e-mails la montrent.",
    );
  }

  return (
    <Panel
      title="Illustration des e-mails"
      icon={Mail}
      note="L’image montrée dans chaque e-mail, à côté du texte, dans une arche sur fond vert. Sans illustration, l’e-mail ne contient que le texte."
    >
      <div className="grid gap-3">
        <p className="max-w-2xl text-xs text-muted-foreground">
          Format portrait conseillé, par exemple 600 × 900 px ; JPEG, PNG ou WebP, 5 Mo au plus.
          Cette image est publique par nature : une messagerie la charge sans connexion. Certaines
          messageries n’arrondissent pas les images ou les masquent tant que le lecteur ne les
          affiche pas : le texte reste lisible sans elle.
        </p>
        {shown ? (
          <img
            src={shown}
            alt="Illustration actuelle des e-mails"
            className="aspect-[2/3] w-40 rounded-t-full border object-cover"
          />
        ) : (
          <p className="text-sm text-muted-foreground">Aucune illustration pour le moment.</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={file}
            type="file"
            accept={siteImageTypes.join(",")}
            className="sr-only"
            aria-label="Choisir l’illustration des e-mails"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            <ImagePlus />
            {shown ? "Changer l’illustration" : "Choisir une illustration"}
          </Button>
          {shown && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void send(
                  "remove",
                  "Illustration retirée : les e-mails déjà envoyés ne la montrent plus.",
                )
              }
            >
              <Trash2 />
              Retirer l’illustration
            </Button>
          )}
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
        </div>
        {note && (
          <p role="status" className="border-l-2 border-stationery-gold pl-4 text-sm">
            {note}
          </p>
        )}
      </div>
    </Panel>
  );
}
