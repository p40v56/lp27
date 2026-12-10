import { useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field, Choice } from "./wedding-fields";
import { SongPicker } from "./guest-rsvp";
import { guestCopy } from "@/lib/guest-copy";
import { invitationDesignCopy } from "@/lib/invitation-design-copy";
import { guestContactInput, availableCompanionSlots } from "@/lib/guest-contact-input";
import { guestText, normalizeContact, promisesSong } from "@/lib/wedding-rules";
import {
  saveGroupMessage,
  saveGuestContact,
  saveGuestResponse,
  savePlusOne,
  type InvitationData,
} from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

type Guest = InvitationData["guests"][number];
type SavedReply = { version: number; attending: boolean; meal: string; dietary: string };
type Conflict = { eventId: string; saved: SavedReply };
/** What saving one person's row came to. A row nobody touched is skipped, not an error. */
type Outcome = "saved" | "skipped" | "invalid" | "conflict" | "error";
type PersonHandle = { save: () => Promise<Outcome> };

const callingCodes = ["+33", "+44", "+961"];

function isConflict(result: unknown): result is { conflict: true; current: unknown } {
  return (
    !!result &&
    typeof result === "object" &&
    !Array.isArray(result) &&
    Reflect.get(result, "conflict") === true
  );
}

function savedReply(value: unknown): SavedReply {
  const row = value && typeof value === "object" ? value : {};
  return {
    version: Number(Reflect.get(row, "version") ?? 0),
    attending: Reflect.get(row, "attending") === true,
    meal: String(Reflect.get(row, "meal") ?? ""),
    dietary: String(Reflect.get(row, "dietary") ?? ""),
  };
}

/**
 * The group's reply, laid out as one table: a row per person with presence,
 * contact details and dish, and a single button that saves every row touched.
 */
export function GroupRsvp({ data, locale }: { data: InvitationData; locale: WeddingLocale }) {
  const c = invitationDesignCopy[locale];
  const copy = guestCopy[locale];
  const cache = useQueryClient();
  const save = useServerFn(savePlusOne);
  const saveNote = useServerFn(saveGroupMessage);
  // The group's optional note to the couple, saved with the same button as the replies.
  const [note, setNote] = useState(data.groupMessage);
  const [savedNote, setSavedNote] = useState(data.groupMessage);
  // The note is behind one line until it is wanted; a note already written shows at once.
  const [noteOpen, setNoteOpen] = useState(!!data.groupMessage);
  const people = useRef(new Map<string, PersonHandle>());
  const form = useRef<HTMLFormElement>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  // Once everyone asked has answered, the reply is shown as a summary with a button to change it.
  const [editing, setEditing] = useState(false);
  const open = data.settings.rsvpOpen;
  const slots = availableCompanionSlots(data.slots, data.group.plus_one_slots);
  const hasAnswered = (guestId: string) =>
    data.responses.some((r) => r.guest_id === guestId && typeof r.attending === "boolean");
  const active = data.guests
    .filter(
      (g) =>
        !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
    )
    .sort(
      (a, b) =>
        Number(b.name === data.recipient?.name) - Number(a.name === data.recipient?.name) ||
        // Those who have answered come before those still to answer, whose cards are closed.
        Number(hasAnswered(b.id)) - Number(hasAnswered(a.id)) ||
        Number(a.is_plus_one) - Number(b.is_plus_one) ||
        a.name.localeCompare(b.name),
    );

  const eventsOf = (guest: Guest) =>
    data.events.filter((e) =>
      data.eligibility.some((x) => x.event_id === e.id && x.guest_id === guest.id),
    );
  const replyOf = (guest: Guest, eventId: string) =>
    data.responses.find((r) => r.guest_id === guest.id && r.event_id === eventId);
  const asked = active.filter((g) => eventsOf(g).length > 0);
  const answered =
    asked.length > 0 &&
    asked.every((g) => eventsOf(g).every((e) => typeof replyOf(g, e.id)?.attending === "boolean"));
  const showForm = editing || !answered;

  async function saveAll(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const outcomes: Outcome[] = [];
    try {
      for (const guest of active) {
        const outcome = (await people.current.get(guest.id)?.save()) ?? "skipped";
        outcomes.push(outcome);
        // A clash needs this person's decision before anything else is sent.
        if (outcome === "conflict") break;
      }
      if (!outcomes.includes("conflict") && note.trim() !== savedNote.trim()) {
        try {
          await saveNote({ data: { groupId: data.group.id, text: note.trim() } });
          setSavedNote(note.trim());
          outcomes.push("saved");
        } catch {
          outcomes.push("error");
        }
      }
    } finally {
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
      setBusy(false);
    }
    if (outcomes.every((outcome) => outcome === "skipped")) setMessage(c.choose);
    else if (outcomes.every((outcome) => outcome === "saved" || outcome === "skipped")) {
      setMessage(copy.saved);
      setEditing(false);
    } else if (!outcomes.includes("conflict")) setMessage(copy.checkRows);
    // Something is missing in a card: show the first field to fill, rather than leave it to be found.
    if (outcomes.includes("invalid"))
      requestAnimationFrame(() => {
        const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        field?.scrollIntoView?.({ block: "center" });
        field?.focus({ preventScroll: true });
      });
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    const slot = slots[0];
    if (!slot) return;
    setBusy(true);
    setError("");
    try {
      const result = await save({
        data: { id: slot.id, name, declined: false, version: slot.version },
      });
      if (isConflict(result)) throw new Error(copy.conflict);
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
      setAdding(false);
      setName("");
    } catch (e) {
      setError(e instanceof Error ? e.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    setBusy(true);
    setError("");
    try {
      for (const slot of slots) {
        const result = await save({
          data: { id: slot.id, name: "", declined: true, version: slot.version },
        });
        if (isConflict(result)) throw new Error(copy.conflict);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : copy.error);
    } finally {
      // Another recipient may have answered a slot meanwhile: always show the saved state.
      await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
      setBusy(false);
    }
  }

  return (
    <section id="replies" className="wedding-section scroll-mt-24">
      <p className="section-kicker">RSVP · {data.group.display_name}</p>
      <h2 className="font-display text-4xl sm:text-5xl">{c.party}</h2>
      <p className="reply-intro">{copy.partyIntro}</p>
      {!open && (
        <p role="status" className="mt-4 border-l-2 border-stationery-gold pl-4 text-sm">
          {copy.closed}
        </p>
      )}
      {showForm ? (
        <form ref={form} onSubmit={saveAll} noValidate>
          <div className="reply-cards">
            {active.map((g, index) => (
              <PersonReply
                key={g.id}
                guest={g}
                data={data}
                locale={locale}
                first={index === 0}
                ref={(handle) => {
                  if (handle) people.current.set(g.id, handle);
                  else people.current.delete(g.id);
                }}
              />
            ))}
          </div>
          <div className="reply-note">
            <button
              type="button"
              className="reply-fold"
              aria-expanded={noteOpen}
              aria-controls="reply-note-text"
              onClick={() => setNoteOpen((value) => !value)}
            >
              <ChevronRight aria-hidden="true" />
              <span>{copy.leaveNote}</span>
              <em>{copy.optional}</em>
            </button>
            {noteOpen && (
              <Textarea
                id="reply-note-text"
                aria-label={copy.groupMessage}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={copy.groupMessageHint}
                maxLength={1000}
                rows={3}
                disabled={!open}
              />
            )}
          </div>
          <div className="guest-save">
            <Button disabled={busy || !open} className="reply-save">
              {busy ? copy.pending : active.length > 1 ? copy.saveAll : copy.save}
            </Button>
            {message && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}
          </div>
        </form>
      ) : (
        <div className="guest-summary">
          <h3 className="font-display text-2xl">{copy.confirmation}</h3>
          <ul className="guest-summary-list">
            {active.map((g) => {
              const events = eventsOf(g);
              const coming = events.filter((e) => replyOf(g, e.id)?.attending === true);
              const meals = [
                ...new Set(coming.map((e) => replyOf(g, e.id)?.meal ?? "").filter(Boolean)),
              ];
              return (
                <li key={g.id} data-coming={coming.length > 0}>
                  <span className="font-display text-xl">{g.name}</span>
                  <span className="guest-summary-answer">
                    {!events.length ? (
                      copy.soon
                    ) : !coming.length ? (
                      <>
                        <X className="size-4" />
                        {copy.no}
                      </>
                    ) : (
                      <>
                        <Check className="size-4" />
                        {copy.yes}
                        {events.length > 1 &&
                          ` · ${
                            coming.length === events.length
                              ? copy.allProgramme
                              : coming.map((e) => guestText(e.name, locale)).join(", ")
                          }`}
                      </>
                    )}
                  </span>
                  {meals.length > 0 && (
                    <span className="text-sm text-muted-foreground">{meals.join(" · ")}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {savedNote && (
            <blockquote className="guest-summary-note">
              <span className="text-muted-foreground">{copy.groupMessage} : </span>
              {savedNote}
            </blockquote>
          )}
          <div className="guest-save">
            {open && (
              <Button
                type="button"
                variant="outline"
                className="h-12 px-8"
                onClick={() => {
                  setEditing(true);
                  setMessage("");
                }}
              >
                <Pencil />
                {copy.edit}
              </Button>
            )}
            {message && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}
          </div>
        </div>
      )}
      {slots.length > 0 && open && (
        <div className="companion-band">
          <div>
            <p className="font-display text-2xl">{c.extra}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {slots.length} {c.remaining}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="icon"
              aria-label={copy.add}
              title={copy.add}
              onClick={() => setAdding(true)}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              disabled={busy || slots.every((s) => s.state === "declined")}
              onClick={decline}
            >
              {c.unused}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogTitle>{copy.plusOne}</DialogTitle>
          <DialogDescription>
            {c.extra} · {slots.length}
          </DialogDescription>
          <form onSubmit={add} className="space-y-4">
            <Field label={`${c.firstName} ${c.lastName}`}>
              <Input
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button disabled={busy || !name.trim()}>
              <Plus />
              {copy.add}
            </Button>
            {error && <p role="alert">{error}</p>}
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/**
 * One person's card. Answered, or the first of the group, it is open: presence,
 * then for someone coming the moments, the meal and the song, each on its own
 * row, and the contact details behind a fold. Not answered yet, it is one line
 * with a button that opens it.
 */
function PersonReply({
  guest,
  data,
  locale,
  first,
  ref,
}: {
  guest: Guest;
  data: InvitationData;
  locale: WeddingLocale;
  /** The first card of the group starts open even before any answer. */
  first: boolean;
  ref: Ref<PersonHandle>;
}) {
  const c = invitationDesignCopy[locale];
  const copy = guestCopy[locale];
  const cache = useQueryClient();
  const contact = useServerFn(saveGuestContact);
  const save = useServerFn(saveGuestResponse);
  const parts = guest.name.trim().split(/\s+/);
  const [firstName, setFirst] = useState(guest.first_name || parts.shift() || "");
  const [lastName, setLast] = useState(guest.last_name || parts.join(" "));
  const [email, setEmail] = useState(
    guest.email || (data.recipient?.name === guest.name ? data.recipient.sign_in_email : ""),
  );
  const [whatsapp, setWhatsapp] = useState(guest.whatsapp);
  const [code, setCode] = useState(locale === "en" ? "+44" : locale === "fr" ? "+33" : "+961");
  const [consent, setConsent] = useState(!!guest.whatsapp);
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const events = data.events.filter((e) =>
    data.eligibility.some((x) => x.event_id === e.id && x.guest_id === guest.id),
  );
  const reply = (eventId: string) =>
    data.responses.find((r) => r.guest_id === guest.id && r.event_id === eventId);
  // One decision per person: coming or not. Someone coming says whether it is for the
  // whole programme or for a part of it, and then ticks the moments.
  const saved = events.map((e) => reply(e.id)?.attending ?? null);
  const [coming, setComing] = useState<boolean | null>(() =>
    saved.every((v) => v === null) ? null : saved.some((v) => v === true),
  );
  const [partial, setPartial] = useState(
    () => saved.some((v) => v === true) && !saved.every((v) => v === true),
  );
  const [chosen, setChosen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(events.map((e) => [e.id, reply(e.id)?.attending === true])),
  );
  // What is saved for each moment follows from those three choices.
  const answers: Record<string, boolean | null> = Object.fromEntries(
    events.map((e) => [
      e.id,
      coming === null ? null : !coming ? false : partial ? chosen[e.id] === true : true,
    ]),
  );
  const ticked = (eventId: string) => (partial ? chosen[eventId] === true : true);
  // Moments are always shown: unticking one while "the whole programme" is chosen means "a part".
  function tick(eventId: string, value: boolean) {
    const next = Object.fromEntries(
      events.map((e) => [e.id, e.id === eventId ? value : ticked(e.id)]),
    );
    setChosen(next);
    setPartial(true);
  }
  function choosePart() {
    // Starts from what was ticked before, or from everything when nothing was.
    if (!events.some((e) => chosen[e.id] === true))
      setChosen(Object.fromEntries(events.map((e) => [e.id, true])));
    setPartial(true);
  }
  function setAnswer(eventId: string, value: boolean) {
    const next = { ...answers, [eventId]: value };
    const values = events.map((e) => next[e.id] === true);
    setComing(values.some(Boolean));
    setPartial(values.some(Boolean) && !values.every(Boolean));
    setChosen(Object.fromEntries(events.map((e) => [e.id, next[e.id] === true])));
  }
  const [meals, setMeals] = useState<Record<string, string>>(() =>
    Object.fromEntries(events.map((e) => [e.id, reply(e.id)?.meal ?? ""])),
  );
  const [dietary, setDietary] = useState<Record<string, string>>(() =>
    Object.fromEntries(events.map((e) => [e.id, reply(e.id)?.dietary ?? ""])),
  );
  const attending = events.filter((e) => answers[e.id] === true);
  // A moment can ask for a reply without a dish (the ceremony, for instance).
  const withMeal = events.filter((e) => !data.noMealEvents.includes(e.id));
  // Allergies are asked once per person and kept with each meal the person comes to.
  const needs = withMeal.map((e) => dietary[e.id] ?? "").find(Boolean) ?? "";
  const open = data.settings.rsvpOpen;
  const mealOptions = data.settings.mealOptions;
  // What is folded away until it is needed: the card itself, the name, the contact details.
  const [opened, setOpened] = useState(first);
  const shown = events.length > 0 && (opened || coming !== null);
  const [naming, setNaming] = useState(() => !firstName.trim() || !lastName.trim());
  // Who comes gives an address and a number, both theirs to give; an administrator answering
  // for them needs one of the two, as the person may have only that. Who is not coming owes
  // nothing: what they choose to give is only checked.
  const staff = !data.recipient;
  // Set when the database still asks a guest who declines for one way to write to them.
  const [needOne, setNeedOne] = useState(false);
  const rule: "both" | "one" | "none" =
    coming === true ? (staff ? "one" : "both") : needOne ? "one" : "none";
  const valid = (channel: "email" | "whatsapp", value: string) => {
    try {
      return !!normalizeContact(channel, value);
    } catch {
      return false;
    }
  };
  const owed = (other: string) => rule === "both" || (rule === "one" && !other.trim());
  const emailFault = !email.trim()
    ? owed(whatsapp)
      ? "missing"
      : ""
    : valid("email", email)
      ? ""
      : "invalid";
  const phoneFault = !whatsapp.trim()
    ? owed(email)
      ? "missing"
      : ""
    : valid("whatsapp", fullNumber())
      ? ""
      : "invalid";
  const consentFault = !!whatsapp.trim() && !consent;
  // What is missing is marked only once saving was tried, and for as long as it is missing.
  const [flagged, setFlagged] = useState(false);
  // With something still to give, the fold starts open.
  const [contactOpen, setContactOpen] = useState(() => !!emailFault || !!phoneFault);
  /** Coming or not, for every moment at once; who says they come is shown what is still to give. */
  function answerAll(value: boolean) {
    setComing(value);
    const lacking = staff ? !email.trim() && !whatsapp.trim() : !email.trim() || !whatsapp.trim();
    if (value && lacking) setContactOpen(true);
  }
  const conflictEvent = conflict ? events.find((e) => e.id === conflict.eventId) : undefined;

  // A number typed without its country code takes the calling code chosen beside it.
  function fullNumber() {
    const typed = whatsapp.trim();
    if (!typed || typed.startsWith("+") || typed.startsWith("00")) return typed.replace(/^00/, "+");
    return `${code.trim()}${typed.replace(/^0/, "")}`;
  }

  async function submit(): Promise<Outcome> {
    setMessage("");
    if (coming === null || !events.length) return "skipped";
    if (coming && !attending.length) {
      setMessage(copy.choosePart);
      return "invalid";
    }
    if (
      data.settings.songRequired &&
      attending.length &&
      !data.songs.some((song) => song.guest_id === guest.id)
    ) {
      setMessage(copy.songNeeded);
      return "invalid";
    }
    const input = guestContactInput.safeParse({
      guestId: guest.id,
      firstName,
      lastName,
      email,
      whatsapp: fullNumber(),
      consent,
    });
    // Nothing typed by someone who owes nothing: there is nothing to check or to save.
    const typed = !!email.trim() || !!whatsapp.trim();
    if (emailFault || phoneFault || (typed && !input.success)) {
      setMessage(
        emailFault || phoneFault
          ? rule === "both"
            ? copy.contactBoth
            : c.contactRequired
          : consentFault
            ? copy.consentRequired
            : c.contactRequired,
      );
      // What is missing is shown and marked, not left behind a fold.
      setFlagged(true);
      setContactOpen(true);
      if (!firstName.trim() || !lastName.trim()) setNaming(true);
      return "invalid";
    }
    setFlagged(false);
    try {
      if (input.success) await contact({ data: input.data });
      for (const event of events) {
        const coming = answers[event.id] === true;
        const result = await save({
          data: {
            guestId: guest.id,
            eventId: event.id,
            attending: coming,
            meal: coming ? (meals[event.id] ?? "") : "",
            dietary: coming ? (dietary[event.id] ?? "") : "",
            name: "",
            version: reply(event.id)?.version ?? 0,
          },
        });
        if (isConflict(result)) {
          // The other recipient saved this answer first. Refresh, then let this
          // person choose between the two values instead of overwriting.
          await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
          setConflict({ eventId: event.id, saved: savedReply(result.current) });
          return "conflict";
        }
      }
      return "saved";
    } catch (e) {
      // The database of an older set-up still asks whoever declines for one way to write to
      // them: said on the fields, like any other missing detail.
      if (rule === "none" && e instanceof Error && /E-mail ou WhatsApp requis/.test(e.message)) {
        setNeedOne(true);
        setFlagged(true);
        setContactOpen(true);
        setMessage(c.contactRequired);
        return "invalid";
      }
      setMessage(e instanceof Error ? e.message : copy.error);
      return "error";
    }
  }
  useImperativeHandle(ref, () => ({ save: submit }));

  async function keepMine() {
    setConflict(null);
    const outcome = await submit();
    await cache.invalidateQueries({ queryKey: ["guest-invitation"] });
    if (outcome === "saved") setMessage(copy.saved);
  }
  function keepSaved() {
    if (!conflict) return;
    const { eventId, saved } = conflict;
    setAnswer(eventId, saved.attending);
    setMeals((a) => ({ ...a, [eventId]: saved.meal }));
    setDietary((a) => ({ ...a, [eventId]: saved.dietary }));
    setConflict(null);
  }

  return (
    <div className="reply-card" data-open={shown}>
      <div className="reply-card-head">
        <h3 className="reply-card-name">
          <UserRound aria-hidden="true" />
          {guest.name}
        </h3>
        {shown && (
          <button
            type="button"
            className="reply-link"
            aria-expanded={naming}
            aria-label={`${copy.editName} — ${guest.name}`}
            onClick={() => setNaming((value) => !value)}
          >
            {copy.editName}
          </button>
        )}
        {!events.length && <p className="text-sm text-muted-foreground">{copy.soon}</p>}
        {events.length > 0 && !shown && (
          <>
            <span className="reply-badge">{copy.toAnswer}</span>
            {open && (
              <Button
                type="button"
                className="reply-card-answer"
                aria-label={`${copy.answer} — ${guest.name}`}
                onClick={() => setOpened(true)}
              >
                {copy.answer}
              </Button>
            )}
          </>
        )}
      </div>
      {shown && (
        <div className="reply-card-body">
          {naming && (
            <div className="reply-name">
              <Input
                aria-label={`${c.firstName} — ${guest.name}`}
                placeholder={c.firstName}
                value={firstName}
                onChange={(e) => setFirst(e.target.value)}
                maxLength={100}
              />
              <Input
                aria-label={`${c.lastName} — ${guest.name}`}
                placeholder={c.lastName}
                value={lastName}
                onChange={(e) => setLast(e.target.value)}
                maxLength={100}
              />
            </div>
          )}
          <div className="reply-seg" role="group" aria-label={guest.name}>
            <button
              type="button"
              disabled={!open}
              aria-label={`${copy.attending} — ${guest.name}`}
              aria-pressed={coming === true}
              onClick={() => answerAll(true)}
            >
              {coming === true && <Check aria-hidden="true" />}
              {copy.attending}
            </button>
            <button
              type="button"
              disabled={!open}
              aria-label={`${copy.absent} — ${guest.name}`}
              aria-pressed={coming === false}
              onClick={() => answerAll(false)}
            >
              {coming === false && <X aria-hidden="true" />}
              {copy.absent}
            </button>
          </div>
          {coming && events.length > 1 && (
            <div
              className="reply-row"
              role="group"
              aria-label={`${copy.itinerary} — ${guest.name}`}
            >
              <p className="reply-row-label">{copy.whichMoments}</p>
              <div className="reply-row-body">
                <div className="reply-seg">
                  <button
                    type="button"
                    disabled={!open}
                    aria-pressed={!partial}
                    aria-label={`${copy.allProgramme} — ${guest.name}`}
                    onClick={() => setPartial(false)}
                  >
                    {copy.allProgramme}
                  </button>
                  <button
                    type="button"
                    disabled={!open}
                    aria-pressed={partial}
                    aria-label={`${copy.partProgramme} — ${guest.name}`}
                    onClick={choosePart}
                  >
                    {copy.partProgramme}
                  </button>
                </div>
                {/* One line in both cases, so nothing below moves when the choice changes:
                    the whole programme names its moments, a part of it lets them be ticked. */}
                <div className="reply-moments">
                  {partial ? (
                    events.map((e) => (
                      <label key={e.id}>
                        <Checkbox
                          disabled={!open}
                          checked={ticked(e.id)}
                          aria-label={`${guestText(e.name, locale)} — ${guest.name}`}
                          onCheckedChange={(v) => tick(e.id, v === true)}
                        />
                        {guestText(e.name, locale)}
                      </label>
                    ))
                  ) : (
                    <p>
                      {events.map((e, index) => (
                        <span key={e.id}>
                          {index > 0 && <span aria-hidden="true"> · </span>}
                          {guestText(e.name, locale)}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
          {coming && withMeal.length > 0 && (
            <div className="reply-row">
              <p className="reply-row-label">{copy.yourMeal}</p>
              <div className="reply-row-body">
                {withMeal.map((e) => {
                  // The dish opens once the person comes to that meal.
                  const coming = answers[e.id] === true;
                  const label =
                    withMeal.length > 1 ? `${copy.meal} — ${guestText(e.name, locale)}` : copy.meal;
                  return (
                    <div key={e.id} className="reply-field">
                      <span aria-hidden="true">{label}</span>
                      {mealOptions.length ? (
                        <Choice
                          label={`${label} — ${guest.name}`}
                          placeholder={copy.pickDish}
                          disabled={!coming || !open}
                          value={coming ? (meals[e.id] ?? "") : ""}
                          onChange={(v) => setMeals((a) => ({ ...a, [e.id]: v }))}
                          options={[...new Set([...mealOptions, meals[e.id] ?? ""])]
                            .filter(Boolean)
                            .map((meal) => ({ value: meal, label: meal }))}
                        />
                      ) : (
                        <Input
                          aria-label={`${label} — ${guest.name}`}
                          disabled={!coming || !open}
                          value={coming ? (meals[e.id] ?? "") : ""}
                          onChange={(v) => setMeals((a) => ({ ...a, [e.id]: v.target.value }))}
                          maxLength={200}
                        />
                      )}
                    </div>
                  );
                })}
                <div className="reply-field">
                  <span aria-hidden="true">{copy.dietary}</span>
                  <Input
                    aria-label={`${copy.dietary} — ${guest.name}`}
                    disabled={!open}
                    value={needs}
                    onChange={(v) =>
                      setDietary((all) => ({
                        ...all,
                        ...Object.fromEntries(withMeal.map((e) => [e.id, v.target.value])),
                      }))
                    }
                    maxLength={1000}
                  />
                </div>
              </div>
            </div>
          )}
          {promisesSong(
            attending.map((e) => e.id),
            data.songEvents,
          ) && (
            <div className="reply-row">
              <p className="reply-row-label">{copy.songRow}</p>
              <div className="reply-row-body">
                <SongPicker guestId={guest.id} data={data} locale={locale} />
              </div>
            </div>
          )}
          <div className="reply-contact">
            <button
              type="button"
              className="reply-fold"
              aria-expanded={contactOpen}
              aria-label={`${copy.contactRow} — ${guest.name}`}
              onClick={() => setContactOpen((value) => !value)}
            >
              <ChevronDown aria-hidden="true" />
              <span>
                {copy.contactRow}
                {rule === "both" && <em> · {copy.contactNeeded}</em>}
              </span>
            </button>
            {contactOpen && (
              <div className="reply-contact-body">
                <div className="reply-contact-grid">
                  <div className="reply-field" data-fault={flagged && !!emailFault}>
                    <Input
                      type="email"
                      dir="ltr"
                      aria-label={`${copy.email} — ${guest.name}`}
                      aria-invalid={flagged && !!emailFault}
                      aria-describedby={
                        flagged && emailFault ? `email-fault-${guest.id}` : undefined
                      }
                      placeholder={copy.email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={254}
                    />
                    {flagged && emailFault && (
                      <p id={`email-fault-${guest.id}`} className="reply-fault">
                        {emailFault === "missing" ? copy.missingEmail : copy.invalidEmail}
                      </p>
                    )}
                  </div>
                  <div className="reply-field" data-fault={flagged && !!phoneFault}>
                    <div className="flex gap-2" dir="ltr">
                      <Input
                        className="w-20 shrink-0"
                        aria-label={`${copy.callingCode} — ${guest.name}`}
                        list={`calling-codes-${guest.id}`}
                        inputMode="tel"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        maxLength={5}
                      />
                      <datalist id={`calling-codes-${guest.id}`}>
                        {callingCodes.map((value) => (
                          <option key={value} value={value} />
                        ))}
                      </datalist>
                      <Input
                        type="tel"
                        className="min-w-0 flex-1"
                        aria-label={`${copy.whatsapp} — ${guest.name}`}
                        aria-invalid={flagged && !!phoneFault}
                        aria-describedby={
                          flagged && phoneFault ? `phone-fault-${guest.id}` : undefined
                        }
                        placeholder={copy.whatsapp}
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        maxLength={40}
                      />
                    </div>
                    {flagged && phoneFault && (
                      <p id={`phone-fault-${guest.id}`} className="reply-fault">
                        {phoneFault === "missing" ? copy.missingPhone : copy.invalidPhone}
                      </p>
                    )}
                  </div>
                </div>
                {whatsapp && (
                  <label
                    className="reply-consent flex items-start gap-3 text-sm"
                    data-fault={flagged && consentFault}
                  >
                    <Checkbox
                      checked={consent}
                      aria-invalid={flagged && consentFault}
                      onCheckedChange={(v) => setConsent(v === true)}
                    />
                    <span>
                      {copy.consent}
                      {flagged && consentFault && (
                        <span className="reply-fault block">{copy.consentRequired}</span>
                      )}
                    </span>
                  </label>
                )}
                <p className="text-xs leading-5 text-muted-foreground">{copy.notice}</p>
              </div>
            )}
          </div>
          {/* A complaint about the contact details goes away with what it was about. */}
          {message && (!flagged || !!emailFault || !!phoneFault || consentFault) && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
        </div>
      )}
      <Dialog open={!!conflict} onOpenChange={(v) => !v && setConflict(null)}>
        <DialogContent>
          <DialogTitle>{copy.conflict}</DialogTitle>
          <DialogDescription>
            {guest.name}
            {conflictEvent ? ` · ${guestText(conflictEvent.name, locale)}` : ""}
          </DialogDescription>
          {conflict && (
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <h4 className="font-medium">{copy.current}</h4>
                <p>{conflict.saved.attending ? copy.yes : copy.no}</p>
                <p>{conflict.saved.meal}</p>
                <p>{conflict.saved.dietary}</p>
              </div>
              <div>
                <h4 className="font-medium">{copy.mine}</h4>
                <p>{answers[conflict.eventId] ? copy.yes : copy.no}</p>
                <p>{answers[conflict.eventId] ? meals[conflict.eventId] : ""}</p>
                <p>{answers[conflict.eventId] ? dietary[conflict.eventId] : ""}</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={() => void keepMine()}>
              {copy.keepMine}
            </Button>
            <Button type="button" variant="outline" onClick={keepSaved}>
              {copy.keepCurrent}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
