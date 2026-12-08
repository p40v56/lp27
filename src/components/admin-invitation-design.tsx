import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  LayoutList,
  SlidersHorizontal,
  ImagePlus,
  Minus,
  RotateCcw,
  Save,
  Trash2,
  Type,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Choice } from "./wedding-fields";
import { InvitationCard } from "./private-postcard";
import {
  cardColors,
  cardFonts,
  cardLimits,
  cardTokens,
  cardWords,
  defaultInvitationDesign,
  savedInvitationDesign,
  type CardAlign,
  type CardBlock,
  type CardColor,
  type CardFont,
  type CardValues,
} from "@/lib/invitation-design";
import { programmeImageLimit, type LocalText } from "@/lib/programme";
import { formatWeddingDate, readSettings } from "@/lib/wedding-settings";
import type { WeddingLocale } from "@/lib/wedding-copy";
import {
  uploadInvitationArt,
  type ManagementData,
  type ManageInput,
} from "@/lib/wedding.functions";

const languages: { value: WeddingLocale; label: string }[] = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "ar", label: "لبناني · arabe" },
  { value: "ar-Latn", label: "Lebanese · latin" },
];
const alignments: { value: CardAlign; label: string }[] = [
  { value: "start", label: "À gauche" },
  { value: "center", label: "Centré" },
  { value: "end", label: "À droite" },
];

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

/** How a block is called in the list: its own words for a text, its kind otherwise. */
function blockName(block: CardBlock, all: CardBlock[]) {
  if (block.kind === "image") return "Illustration";
  if (block.kind === "rule") {
    // Several rules look alike: their rank tells them apart, on screen and to a screen reader.
    const rules = all.filter((b) => b.kind === "rule");
    return rules.length > 1 ? `Filet ${rules.indexOf(block) + 1}` : "Filet";
  }
  const words = cardWords(block.text, "fr").replace(/\s+/g, " ").trim();
  if (block.kind === "button") return `Lien de réponse : ${words || "sans texte"}`;
  return words || "Texte vide";
}

/** A whole number typed by hand, kept between its bounds. */
function Amount({
  label,
  value,
  bounds,
  onChange,
}: {
  label: string;
  value: number;
  bounds: readonly [number, number];
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <Input
        type="number"
        inputMode="numeric"
        min={bounds[0]}
        max={bounds[1]}
        value={value}
        onChange={(e) => {
          const typed = Math.round(Number(e.target.value));
          if (Number.isFinite(typed)) onChange(Math.min(bounds[1], Math.max(bounds[0], typed)));
        }}
      />
    </Field>
  );
}

/**
 * The design of the invitation card. On one side the blocks of the card, in
 * order, and the settings of the block that is chosen; on the other the card
 * exactly as a guest sees it, for a group and a language picked here. Nothing
 * changes for guests until the design is saved.
 */
export function InvitationDesignManager({
  data,
  act,
  busy,
}: {
  data: ManagementData;
  act: (input: ManageInput) => Promise<boolean>;
  busy: boolean;
}) {
  const settings = readSettings(data.settings);
  const saved = savedInvitationDesign(data.settings).blocks;
  const [blocks, setBlocks] = useState<CardBlock[]>(saved);
  const [chosen, setChosen] = useState(saved[0]?.id ?? "");
  const [locale, setLocale] = useState<WeddingLocale>(settings.defaultLanguage);
  const [groupId, setGroupId] = useState(data.groups[0]?.id ?? "");
  const [imageUrl, setImageUrl] = useState(data.postcardUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  // Where a reference is inserted: the language field last used, at its cursor.
  const cursor = useRef<{ locale: WeddingLocale; start: number; end: number } | null>(null);
  const upload = useServerFn(uploadInvitationArt);
  const picker = useRef<HTMLInputElement>(null);

  const dirty = JSON.stringify(blocks) !== JSON.stringify(saved);
  const block = blocks.find((b) => b.id === chosen);
  const index = blocks.findIndex((b) => b.id === chosen);

  const change = (id: string, patch: Partial<CardBlock>) =>
    setBlocks((all) => all.map((b) => (b.id === id ? ({ ...b, ...patch } as CardBlock) : b)));
  const move = (id: string, by: number) =>
    setBlocks((all) => {
      const from = all.findIndex((b) => b.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= all.length) return all;
      const next = [...all];
      const [taken] = next.splice(from, 1);
      if (taken) next.splice(to, 0, taken);
      return next;
    });
  function add(kind: "text" | "rule") {
    const id = `${kind}-${crypto.randomUUID().slice(0, 8)}`;
    const common = { id, visible: true, space: 12, align: "center" as const };
    const added: CardBlock =
      kind === "rule"
        ? { ...common, kind, width: 100 }
        : {
            ...common,
            kind,
            text: { fr: "Nouveau texte" },
            font: "display",
            size: 18,
            color: "ink",
            uppercase: false,
            italic: false,
            bold: false,
          };
    // A new block goes just under the chosen one, or at the end.
    setBlocks((all) => {
      const at = all.findIndex((b) => b.id === chosen);
      const next = [...all];
      next.splice(at < 0 ? all.length : at + 1, 0, added);
      return next;
    });
    setChosen(id);
  }
  function remove(id: string) {
    setBlocks((all) => all.filter((b) => b.id !== id));
    setChosen(blocks[Math.max(0, index - 1)]?.id ?? "");
  }
  function setWords(id: string, text: LocalText, language: WeddingLocale, words: string) {
    change(id, { text: { ...text, [language]: words.slice(0, cardLimits.text) } });
  }
  function insert(token: string) {
    if (!block || (block.kind !== "text" && block.kind !== "button")) return;
    const at = cursor.current ?? { locale: "fr" as WeddingLocale, start: -1, end: -1 };
    const words = block.text[at.locale] ?? "";
    const start = at.start < 0 ? words.length : at.start;
    const end = at.end < 0 ? words.length : at.end;
    setWords(block.id, block.text, at.locale, words.slice(0, start) + token + words.slice(end));
    cursor.current = { locale: at.locale, start: start + token.length, end: start + token.length };
  }
  async function replaceArt(file: File | undefined) {
    if (!file) return;
    setMessage("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Choisissez une image JPEG, PNG ou WebP.");
      return;
    }
    if (file.size > programmeImageLimit) {
      setMessage("Image trop volumineuse : 5 Mo maximum.");
      return;
    }
    setUploading(true);
    try {
      const result = await upload({
        data: {
          type: file.type as "image/jpeg" | "image/png" | "image/webp",
          base64: await asBase64(file),
        },
      });
      setImageUrl(result.url);
      setMessage("Illustration remplacée : les invités voient déjà la nouvelle.");
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "Import impossible.");
    } finally {
      setUploading(false);
    }
  }
  async function save() {
    setMessage("");
    if (await act({ kind: "invitationDesign", blocks })) setMessage("Carte enregistrée.");
  }
  function reset() {
    if (!window.confirm("Revenir à la carte d’origine ? Vos réglages actuels seront remplacés."))
      return;
    const original = defaultInvitationDesign().blocks;
    setBlocks(original);
    setChosen(original[0]?.id ?? "");
  }

  // The card is shown for a real group when there is one, with made-up names otherwise.
  const group = data.groups.find((g) => g.id === groupId);
  const people = group
    ? data.guests
        .filter(
          (g) =>
            g.group_id === group.id &&
            (!g.is_plus_one ||
              data.slots.some((s) => s.guest_id === g.id && s.state === "registered")),
        )
        .map((g) => g.name)
    : ["Camille Exemple", "Alex Exemple"];
  const values: CardValues = {
    group: group?.display_name ?? "Famille Exemple",
    people,
    reader: data.recipients.find((r) => r.group_id === group?.id)?.name ?? people[0] ?? "",
    couple: settings.coupleNames,
    date: formatWeddingDate(settings.weddingDate, locale, true),
    venue: settings.weddingVenue,
    deadline: formatWeddingDate(settings.rsvpDeadline, locale).replace(/ /g, " "),
  };

  return (
    <section>
      <PageHead
        title="La carte d’invitation"
        note="La carte est faite d’éléments placés les uns sous les autres. Choisissez un élément pour régler son texte, sa police, sa taille et sa place ; montez-le ou descendez-le avec les flèches. Les invités ne voient vos changements qu’après l’enregistrement."
      />

      <div className="card-editor">
        <div className="admin-panel-stack min-w-0">
          <Panel title="Éléments de la carte" icon={LayoutList}>
            <ol className="card-blocks">
              {blocks.map((b, position) => (
                <li key={b.id} data-chosen={b.id === chosen} data-hidden={!b.visible}>
                  <button
                    type="button"
                    className="card-block-name"
                    aria-pressed={b.id === chosen}
                    onClick={() => {
                      setChosen(b.id);
                      cursor.current = null;
                    }}
                  >
                    {blockName(b, blocks)}
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Monter : ${blockName(b, blocks)}`}
                    disabled={position === 0}
                    onClick={() => move(b.id, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Descendre : ${blockName(b, blocks)}`}
                    disabled={position === blocks.length - 1}
                    onClick={() => move(b.id, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  {b.kind !== "button" && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${b.visible ? "Masquer" : "Afficher"} : ${blockName(b, blocks)}`}
                      onClick={() => change(b.id, { visible: !b.visible })}
                    >
                      {b.visible ? <Eye /> : <EyeOff />}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={blocks.length >= cardLimits.blocks}
                onClick={() => add("text")}
              >
                <Type />
                Ajouter un texte
              </Button>
              <Button
                variant="outline"
                disabled={blocks.length >= cardLimits.blocks}
                onClick={() => add("rule")}
              >
                <Minus />
                Ajouter un filet
              </Button>
            </div>
          </Panel>

          {block && (
            <Panel title={`Réglages : ${blockName(block, blocks)}`} icon={SlidersHorizontal}>
              <div className="grid gap-6">
                {(block.kind === "text" || block.kind === "button") && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {languages.map((language) => (
                        <Field key={language.value} label={`Texte · ${language.label}`}>
                          <Textarea
                            rows={2}
                            dir={language.value === "ar" ? "rtl" : "ltr"}
                            value={block.text[language.value] ?? ""}
                            maxLength={cardLimits.text}
                            onChange={(e) =>
                              setWords(block.id, block.text, language.value, e.target.value)
                            }
                            onSelect={(e) => {
                              cursor.current = {
                                locale: language.value,
                                start: e.currentTarget.selectionStart,
                                end: e.currentTarget.selectionEnd,
                              };
                            }}
                          />
                        </Field>
                      ))}
                    </div>
                    <div>
                      <p className="mb-2 text-sm">
                        Insérer une référence, remplacée pour chaque invité
                      </p>
                      <div className="card-tokens">
                        {cardTokens.map(({ token, meaning }) => (
                          <button
                            key={token}
                            type="button"
                            title={meaning}
                            aria-label={`Insérer ${token} : ${meaning}`}
                            onClick={() => insert(token)}
                          >
                            {token}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        La référence va dans le texte où se trouve le curseur. Une langue laissée
                        vide reprend le texte français. Une ligne dont la référence n’a encore rien
                        à afficher (date non saisie, par exemple) n’apparaît pas sur la carte.
                      </p>
                    </div>
                  </>
                )}

                {block.kind === "text" && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label="Police">
                        <Choice
                          label="Police"
                          value={block.font}
                          onChange={(font) => change(block.id, { font: font as CardFont })}
                          options={Object.entries(cardFonts).map(([value, font]) => ({
                            value,
                            label: font.label,
                          }))}
                        />
                      </Field>
                      <Amount
                        label="Taille (pixels)"
                        value={block.size}
                        bounds={cardLimits.size}
                        onChange={(size) => change(block.id, { size })}
                      />
                      <Field label="Couleur">
                        <Choice
                          label="Couleur"
                          value={block.color}
                          onChange={(color) => change(block.id, { color: color as CardColor })}
                          options={Object.entries(cardColors).map(([value, color]) => ({
                            value,
                            label: color.label,
                          }))}
                        />
                      </Field>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                      {(
                        [
                          ["uppercase", "Majuscules"],
                          ["italic", "Italique"],
                          ["bold", "Gras"],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2">
                          <Checkbox
                            checked={block[key]}
                            onCheckedChange={(v) => change(block.id, { [key]: v === true })}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {block.kind === "image" && (
                  <div className="grid items-end gap-4 sm:grid-cols-[1fr_auto]">
                    <Amount
                      label="Largeur (en % de la carte)"
                      value={block.width}
                      bounds={cardLimits.imageWidth}
                      onChange={(width) => change(block.id, { width })}
                    />
                    <Button
                      variant="outline"
                      disabled={uploading}
                      onClick={() => picker.current?.click()}
                    >
                      <ImagePlus />
                      {uploading ? "Import en cours…" : "Remplacer l’illustration"}
                    </Button>
                    <input
                      ref={picker}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      aria-label="Fichier de l’illustration"
                      onChange={(e) => {
                        void replaceArt(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                )}

                {block.kind === "rule" && (
                  <Amount
                    label="Longueur (pixels)"
                    value={block.width}
                    bounds={cardLimits.ruleWidth}
                    onChange={(width) => change(block.id, { width })}
                  />
                )}

                <div className="grid items-end gap-4 sm:grid-cols-2">
                  <Amount
                    label="Espace au-dessus (pixels)"
                    value={block.space}
                    bounds={cardLimits.space}
                    onChange={(space) => change(block.id, { space })}
                  />
                  <fieldset>
                    <legend className="mb-2 text-sm">Position</legend>
                    <div className="flex gap-2">
                      {alignments.map((side) => (
                        <Button
                          key={side.value}
                          size="sm"
                          variant={block.align === side.value ? "secondary" : "outline"}
                          aria-pressed={block.align === side.value}
                          onClick={() => change(block.id, { align: side.value })}
                        >
                          {side.label}
                        </Button>
                      ))}
                    </div>
                  </fieldset>
                </div>

                {(block.kind === "text" || block.kind === "rule") && (
                  <div>
                    <Button variant="outline" onClick={() => remove(block.id)}>
                      <Trash2 />
                      Retirer cet élément
                    </Button>
                  </div>
                )}
                {block.kind === "button" && (
                  <p className="text-xs text-muted-foreground">
                    Ce lien ouvre l’espace des invités : il peut être déplacé et renommé, pas
                    retiré.
                  </p>
                )}
              </div>
            </Panel>
          )}
        </div>

        <aside className="card-preview" aria-label="Aperçu de la carte">
          <Panel title="Aperçu" icon={Eye}>
            <div className="mb-4 grid gap-3">
              {data.groups.length > 0 && (
                <Field label="Aperçu pour le groupe">
                  <Choice
                    label="Aperçu pour le groupe"
                    value={groupId}
                    onChange={setGroupId}
                    options={data.groups.map((g) => ({ value: g.id, label: g.display_name }))}
                  />
                </Field>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Langue de l’aperçu">
                {languages.map((language) => (
                  <Button
                    key={language.value}
                    size="sm"
                    variant={locale === language.value ? "secondary" : "outline"}
                    aria-pressed={locale === language.value}
                    onClick={() => setLocale(language.value)}
                  >
                    {language.label}
                  </Button>
                ))}
              </div>
            </div>
            <div
              className="card-preview-paper private-postcard"
              dir={locale === "ar" ? "rtl" : "ltr"}
              lang={locale === "ar-Latn" ? "ar" : locale}
            >
              <InvitationCard
                design={{ blocks }}
                values={values}
                locale={locale}
                imageUrl={imageUrl}
              />
            </div>
            {!imageUrl && (
              <p className="mt-3 text-xs text-muted-foreground">
                Aucune illustration pour l’instant : choisissez l’élément « Illustration » pour en
                importer une.
              </p>
            )}
          </Panel>
        </aside>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Button disabled={busy || !dirty} onClick={() => void save()}>
          <Save />
          Enregistrer la carte
        </Button>
        <Button variant="outline" disabled={busy} onClick={reset}>
          <RotateCcw />
          Revenir à la carte d’origine
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {message || (dirty ? "Modifications non enregistrées." : "")}
        </p>
      </div>
    </section>
  );
}
