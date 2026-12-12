import { describe, expect, it } from "vitest";
import {
  audienceKind,
  audiencePeople,
  audienceReach,
  audienceSummary,
  composedRow,
  destinationLocale,
  everyone,
  messageLocales,
  readAudience,
  readStoredMessage,
  sendText,
  seriesDates,
  seriesDays,
  textFor,
  writeStoredMessage,
  writtenLocales,
  type Audience,
  type AudienceData,
} from "@/lib/message-spec";
import {
  concernsLine,
  kindPage,
  mailFrame,
  readAwaiting,
  readSendKind,
  writeAwaiting,
  writeSendKind,
} from "@/lib/mail";
import { reminderPlan, reminderReach } from "@/lib/reminders";
import { goalNames, goalStarts, messageGoals } from "@/lib/message-templates";

// Two families and someone alone. Camille and Alex have answered everything (Alex is not
// coming to the party), Sam has answered nothing, Noa only the dinner, Lou has declined all.
const data: AudienceData = {
  groups: [
    { id: "g1", preferred_language: "fr" },
    { id: "g2", preferred_language: "en" },
    { id: "g3", preferred_language: "fr" },
  ],
  guests: [
    { id: "camille", group_id: "g1" },
    { id: "alex", group_id: "g1" },
    { id: "sam", group_id: "g2" },
    { id: "noa", group_id: "g2" },
    { id: "lou", group_id: "g3" },
    // The guest of an additional place that was then declined: nobody.
    { id: "ghost", group_id: "g3" },
  ],
  events: [{ id: "dinner" }, { id: "party" }],
  eligibility: [
    ...["camille", "alex", "sam", "noa", "lou"].flatMap((guest_id) => [
      { guest_id, event_id: "dinner" },
      { guest_id, event_id: "party" },
    ]),
    // A moment that is not published asks for nothing.
    { guest_id: "camille", event_id: "brunch" },
    { guest_id: "ghost", event_id: "dinner" },
  ],
  responses: [
    { guest_id: "camille", event_id: "dinner", attending: true },
    { guest_id: "camille", event_id: "party", attending: true },
    { guest_id: "alex", event_id: "dinner", attending: true },
    { guest_id: "alex", event_id: "party", attending: false },
    { guest_id: "noa", event_id: "dinner", attending: true },
    // Opened and left without an answer: still missing.
    { guest_id: "noa", event_id: "party", attending: null },
    { guest_id: "lou", event_id: "dinner", attending: false },
    { guest_id: "lou", event_id: "party", attending: false },
  ],
  slots: [
    { group_id: "g2", state: "unanswered", guest_id: null },
    { group_id: "g3", state: "declined", guest_id: "ghost" },
  ],
};
const who = (audience: Partial<Audience>) =>
  audiencePeople({ ...everyone, ...audience }, data).map((group) => [
    group.groupId,
    group.guestIds,
    group.places,
  ]);

describe("Who a message is meant for", () => {
  it("means everyone by default, without the guest of a declined place", () => {
    expect(who({})).toEqual([
      ["g1", ["camille", "alex"], 0],
      ["g2", ["sam", "noa"], 0],
      ["g3", ["lou"], 0],
    ]);
  });

  it("filters on the reply: missing, complete, coming, not coming", () => {
    // Missing: no answer at all, or one moment left open; with the group's place to confirm.
    expect(who({ reply: "missing" })).toEqual([["g2", ["sam", "noa"], 1]]);
    expect(who({ reply: "answered" })).toEqual([
      ["g1", ["camille", "alex"], 0],
      ["g3", ["lou"], 0],
    ]);
    // Coming: yes to at least one moment, even with another one still open.
    expect(who({ reply: "coming" })).toEqual([
      ["g1", ["camille", "alex"], 0],
      ["g2", ["noa"], 0],
    ]);
    expect(who({ reply: "notComing" })).toEqual([["g3", ["lou"], 0]]);
  });

  it("filters on one moment: those who said yes to it, or everyone invited to it", () => {
    expect(who({ event: "party" })).toEqual([["g1", ["camille"], 0]]);
    expect(who({ event: "dinner" })).toEqual([
      ["g1", ["camille", "alex"], 0],
      ["g2", ["noa"], 0],
    ]);
    expect(who({ event: "party", eventMode: "invited" })).toEqual([
      ["g1", ["camille", "alex"], 0],
      ["g2", ["sam", "noa"], 0],
      ["g3", ["lou"], 0],
    ]);
    // Filters add up; with a moment chosen, the unnamed places are left out.
    expect(who({ event: "party", eventMode: "invited", reply: "missing" })).toEqual([
      ["g2", ["sam", "noa"], 0],
    ]);
  });

  it("keeps to the groups, the people or the language chosen", () => {
    expect(who({ scope: "groups", groups: ["g2"] })).toEqual([["g2", ["sam", "noa"], 0]]);
    expect(who({ scope: "guests", guests: ["alex", "noa"] })).toEqual([
      ["g1", ["alex"], 0],
      ["g2", ["noa"], 0],
    ]);
    // People picked one by one: the unnamed place of their group is not theirs.
    expect(who({ scope: "guests", guests: ["noa"], reply: "missing" })).toEqual([
      ["g2", ["noa"], 0],
    ]);
    expect(who({ language: "en" })).toEqual([["g2", ["sam", "noa"], 0]]);
    expect(who({ scope: "groups", groups: [] })).toEqual([]);
  });

  it("is a reminder exactly when it is meant for missing replies", () => {
    expect(audienceKind({ ...everyone, reply: "missing" })).toBe("reminder");
    for (const reply of ["any", "answered", "coming", "notComing"] as const)
      expect(audienceKind({ ...everyone, reply })).toBe("announcement");
  });

  it("reads an audience from anything, falling back to everyone", () => {
    expect(readAudience(null)).toEqual(everyone);
    expect(readAudience({ scope: "nobody", reply: "maybe", language: "de", eventMode: 3 })).toEqual(
      everyone,
    );
    expect(
      readAudience({
        scope: "guests",
        guests: ["a", 3, "b"],
        groups: "g1",
        reply: "coming",
        event: "e1",
        eventMode: "invited",
        language: "ar",
      }),
    ).toEqual({
      scope: "guests",
      groups: [],
      guests: ["a", "b"],
      reply: "coming",
      event: "e1",
      eventMode: "invited",
      language: "ar",
    });
  });

  it("says an audience in a few words", () => {
    const name = (id: string) => (id === "party" ? "Soirée" : "");
    expect(audienceSummary(everyone, name)).toBe("Tous les invités");
    expect(
      audienceSummary(
        { ...everyone, reply: "missing", event: "party", eventMode: "invited", language: "en" },
        name,
      ),
    ).toBe("Tous les invités · réponse manquante · invités à : Soirée · groupes en anglais");
    expect(audienceSummary({ ...everyone, scope: "groups", groups: ["a", "b"] }, name)).toBe(
      "2 groupe(s) choisi(s)",
    );
    expect(audienceSummary({ ...everyone, scope: "guests", guests: ["a"], event: "x" }, name)).toBe(
      "1 personne(s) choisie(s) · présents à : un moment",
    );
  });
});

describe("How each person is reached", () => {
  const input = {
    channels: ["email", "whatsapp"] as ("email" | "whatsapp")[],
    recipients: [
      { group_id: "g1", name: "Camille", sign_in_email: "camille@example.com", recipient_slot: 1 },
      { group_id: "g2", name: "Sam", sign_in_email: "sam@example.com", recipient_slot: 1 },
    ],
    guests: [
      { id: "camille", group_id: "g1", name: "Camille", email: "", whatsapp: "" },
      { id: "alex", group_id: "g1", name: "Alex", email: "", whatsapp: "+33611111111" },
      { id: "sam", group_id: "g2", name: "Sam", email: "", whatsapp: "" },
      { id: "noa", group_id: "g2", name: "Noa", email: "", whatsapp: "" },
      // A group nobody signs in for.
      { id: "lou", group_id: "g3", name: "Lou", email: "", whatsapp: "" },
    ],
    contacts: [
      {
        group_id: "g1",
        channel: "whatsapp",
        destination: "+33611111111",
        consent_at: "2026-01-01T00:00:00Z",
        opted_out: false,
      },
    ],
  };

  it("writes directly to who can be, names the others to their group's first recipient", () => {
    const reach = audienceReach(audiencePeople(everyone, data), input);
    expect(reach.people).toBe(5);
    expect(reach.direct).toEqual(["camille", "alex", "sam"]);
    expect(reach.relayed).toEqual(["noa"]);
    expect(reach.unreachable).toEqual(["lou"]);
    expect(
      reach.rows.map((row) => [row.destination, writeAwaiting(row.awaiting, "message")]),
    ).toEqual([
      ["camille@example.com", "Pour : cette personne [écrit à Camille]"],
      ["+33611111111", "Pour : cette personne [écrit à Alex]"],
      // Sam is meant too, and receives the message for Noa as well.
      ["sam@example.com", "Pour : cette personne, Noa [sans coordonnées] [écrit à Sam]"],
    ]);
  });

  it("names to the first recipient people he is not among", () => {
    const reach = audienceReach(
      audiencePeople({ ...everyone, scope: "guests", guests: ["noa"] }, data),
      input,
    );
    expect(reach.relayed).toEqual(["noa"]);
    expect(reach.rows.map((row) => [row.destination, row.awaiting])).toEqual([
      [
        "sam@example.com",
        { self: false, reader: "Sam", answered: true, names: ["Noa"], noContact: true, places: 0 },
      ],
    ]);
  });

  it("counts as out of reach whoever has no way through the channels ticked", () => {
    const reach = audienceReach(audiencePeople(everyone, data), {
      ...input,
      channels: ["whatsapp"],
    });
    expect(reach.direct).toEqual(["alex"]);
    expect(reach.relayed).toEqual([]);
    expect(reach.unreachable).toEqual(["camille", "sam", "noa", "lou"]);
    // The plan of a reminder is the same rows, as before.
    const missing = audiencePeople({ ...everyone, reply: "missing" }, data);
    expect(reminderPlan({ ...input, missing })).toEqual(reminderReach({ ...input, missing }).rows);
  });

  it("gives a destination the language of who signs in there, else of its group", () => {
    const places = {
      recipients: [
        { group_id: "g1", sign_in_email: "Camille@example.com", preferred_language: "en" },
        { group_id: "g2", sign_in_email: "sam@example.com", preferred_language: null },
      ],
      contacts: [{ group_id: "g2", channel: "whatsapp", destination: "+33622222222" }],
      guests: [{ group_id: "g2", email: "noa@example.com", whatsapp: "" }],
      groups: [
        { id: "g1", preferred_language: "fr" },
        { id: "g2", preferred_language: "ar" },
      ],
    };
    expect(destinationLocale("email", "camille@example.com", places, "fr")).toBe("en");
    expect(destinationLocale("email", "sam@example.com", places, "fr")).toBe("ar");
    expect(destinationLocale("whatsapp", "+33622222222", places, "fr")).toBe("ar");
    expect(destinationLocale("email", "noa@example.com", places, "fr")).toBe("ar");
    expect(destinationLocale("email", "inconnu@example.com", places, "en")).toBe("en");
    // An e-mail address is never looked up among the numbers.
    expect(destinationLocale("whatsapp", "camille@example.com", places, "fr")).toBe("fr");
  });
});

describe("The words of a message, language by language", () => {
  const texts = {
    fr: { subject: "Nouvelles", body: "Bonjour" },
    en: { subject: "", body: "Hello" },
    ar: { subject: "عنوان", body: "   " },
  };

  it("gives each reader the text of their language, else the main one, else the first written", () => {
    expect(writtenLocales(texts)).toEqual(["fr", "en"]);
    expect(textFor(texts, "fr", "fr")).toEqual({ subject: "Nouvelles", body: "Bonjour" });
    // English has no subject of its own: it takes the main one.
    expect(textFor(texts, "en", "fr")).toEqual({ subject: "Nouvelles", body: "Hello" });
    // Arabic has no text: it reads the main language.
    expect(textFor(texts, "ar", "fr")).toEqual({ subject: "Nouvelles", body: "Bonjour" });
    expect(textFor(texts, "ar", "en")).toEqual({ subject: "Nouvelles", body: "Hello" });
    // A language that is no longer one of the site's reads as "none".
    expect(readAudience({ language: "ar-Latn" }).language).toBe("");
    expect(textFor({ en: { subject: "News", body: "Hello" } }, "fr", "fr")).toEqual({
      subject: "News",
      body: "Hello",
    });
    expect(textFor({}, "fr", "fr")).toEqual({ subject: "", body: "" });
  });

  it("keeps every text and the audience in a send's body, and reads them back", () => {
    const audience: Audience = { ...everyone, reply: "coming", event: "party" };
    const body = writeStoredMessage(texts, audience);
    expect(body.startsWith('{"v":2,')).toBe(true);
    expect(readStoredMessage(body)).toEqual({
      texts: { fr: { subject: "Nouvelles", body: "Bonjour" }, en: { subject: "", body: "Hello" } },
      audience,
    });
    expect(sendText({ subject: "Nouvelles", body }, "en", "fr")).toEqual({
      subject: "Nouvelles",
      body: "Hello",
    });
  });

  it("reads a message written before as it is: one text, whatever it looks like", () => {
    expect(readStoredMessage("Bonjour,\n\nle programme est en ligne.")).toBeNull();
    expect(readStoredMessage('{"v":2,"texts":{}}')).toBeNull();
    expect(readStoredMessage('{"v":2, oups')).toBeNull();
    expect(readStoredMessage('{"bonjour":"tous"}')).toBeNull();
    // Even a text that happens to look like one, without the mark that opens a kept message.
    expect(readStoredMessage('{"texts":{"fr":{"subject":"a","body":"b"}}}')).toBeNull();
    const before = { subject: "Infos", body: "Bonjour à tous" };
    expect(sendText(before, "en", "fr")).toBe(before);
  });

  it("starts each goal from a text in every language, with no name, date or place", () => {
    for (const goal of messageGoals) {
      expect(goalNames[goal].title).toBeTruthy();
      const start = goalStarts[goal];
      const written = writtenLocales(start.texts);
      // "Informer" starts empty; the others are written in all four languages.
      expect(written).toEqual(goal === "inform" ? [] : [...messageLocales]);
      for (const locale of written) expect(start.texts[locale]?.subject).toBeTruthy();
      expect(JSON.stringify(start.texts)).not.toMatch(/Nainville|Philippe|L[ée]a\b|2027|lp27/);
    }
    expect(goalStarts.remind).toMatchObject({ page: "replies", reply: "missing" });
    expect(goalStarts.invite).toMatchObject({ page: "card", reply: "any" });
    expect(goalStarts.thank.reply).toBe("coming");
  });
});

describe("What is written down for a message", () => {
  const news = {
    audience: everyone,
    texts: { fr: { subject: "Nouvelles", body: "Bonjour" }, en: undefined },
    channels: ["email", "whatsapp"] as ("email" | "whatsapp")[],
    page: "travel" as const,
  };

  it("keeps the subject of the main language, every text with the audience, and the page with the kind", () => {
    const { texts, row } = composedRow(
      { ...news, texts: { ...news.texts, en: { subject: "News", body: "Hello" } } },
      "en",
    );
    expect(Object.keys(texts)).toEqual(["fr", "en"]);
    expect(row).toEqual({
      subject: "News",
      body: writeStoredMessage(texts, everyone),
      kind: "announcement@travel",
      channels: ["email", "whatsapp"],
    });
    // A reminder to the page of the reply needs no page written; to another page it does.
    const missing = { ...everyone, reply: "missing" as const };
    expect(composedRow({ ...news, audience: missing, page: "replies" }, "fr").row.kind).toBe(
      "reminder",
    );
    expect(composedRow({ ...news, audience: missing }, "fr").row.kind).toBe("reminder@travel");
    expect(composedRow({ ...news, page: "card" }, "fr").row.kind).toBe("announcement");
  });

  it("refuses a message with no text, no subject for an e-mail, or nobody chosen", () => {
    expect(() => composedRow({ ...news, texts: {} }, "fr")).toThrow(
      "Écrivez le message dans au moins une langue.",
    );
    expect(() =>
      composedRow({ ...news, texts: { fr: { subject: "Nouvelles", body: "  " } } }, "fr"),
    ).toThrow("Écrivez le message dans au moins une langue.");
    const bare = { fr: { subject: " ", body: "Bonjour à tous, voici des nouvelles." } };
    expect(() => composedRow({ ...news, texts: bare }, "fr")).toThrow(
      "Indiquez l’objet de l’e-mail.",
    );
    // WhatsApp alone has no subject: the history shows the start of the text.
    expect(composedRow({ ...news, texts: bare, channels: ["whatsapp"] }, "fr").row.subject).toBe(
      "Bonjour à tous, voici des nouvelles.",
    );
    expect(() =>
      composedRow({ ...news, audience: { ...everyone, scope: "groups" } }, "fr"),
    ).toThrow("Choisissez au moins un groupe.");
    expect(() =>
      composedRow({ ...news, audience: { ...everyone, scope: "guests" } }, "fr"),
    ).toThrow("Choisissez au moins une personne.");
    expect(
      composedRow({ ...news, audience: { ...everyone, scope: "guests", guests: ["p1"] } }, "fr").row
        .kind,
    ).toBe("announcement@travel");
  });
});

describe("What the site adds around a message", () => {
  const none = { self: false, answered: false, names: [], noContact: false, places: 0 };

  it("tells who stands for others that the message is for them too", () => {
    // For its reader alone: nothing to add.
    expect(concernsLine("fr", { ...none, self: true, reader: "Camille" })).toBe("");
    expect(
      concernsLine("fr", { ...none, self: true, names: ["Alex", "Sam"], noContact: true }),
    ).toBe(
      "Ce message s’adresse à vous ainsi qu’à Alex et Sam. Nous n’avons pas de coordonnées pour leur écrire directement : merci de le leur transmettre.",
    );
    expect(concernsLine("fr", { ...none, names: ["Noa"], noContact: true })).toBe(
      "Ce message s’adresse à Noa. Nous n’avons pas de coordonnées pour leur écrire directement : merci de le leur transmettre.",
    );
    expect(concernsLine("en", { ...none, self: true, names: ["Alex"] })).toBe(
      "This message is for you and for Alex.",
    );
    for (const locale of messageLocales)
      for (const self of [true, false]) {
        const line = concernsLine(locale, { ...none, self, names: ["Alex $& B", "Sam"] });
        expect(line).toContain("Alex $& B");
        expect(line).toContain("Sam");
      }
  });

  it("keeps who a message is for as one readable line, apart from a reminder's", () => {
    const one = { ...none, self: true, reader: "Sam", names: ["Noa"], noContact: true };
    const line = writeAwaiting(one, "message");
    expect(line).toBe("Pour : cette personne, Noa [sans coordonnées] [écrit à Sam]");
    expect(readAwaiting(`WhatsApp : envoi à la main · ${line}`, "message")).toEqual(one);
    // Each kind of note is read only as what it is.
    expect(readAwaiting(line)).toBeNull();
    expect(readAwaiting(writeAwaiting(one), "message")).toBeNull();
    expect(readAwaiting(writeAwaiting(one))).toEqual(one);
  });

  it("keeps the page chosen for any kind of message, and its own page otherwise", () => {
    expect(kindPage("reminder")).toBe("replies");
    expect(writeSendKind("reminder", "replies")).toBe("reminder");
    expect(writeSendKind("reminder", "dresscode")).toBe("reminder@dresscode");
    expect(writeSendKind("announcement", "card")).toBe("announcement");
    expect(writeSendKind("announcement", "seating")).toBe("announcement@seating");
    expect(readSendKind("reminder@dresscode")).toEqual({ kind: "reminder", page: "dresscode" });
    expect(readSendKind("reminder")).toEqual({ kind: "reminder", page: "replies" });
    expect(readSendKind("reminder@ailleurs")).toEqual({ kind: "reminder", page: "replies" });
    expect(readSendKind("seating")).toEqual({ kind: "seating", page: "seating" });
    expect(readSendKind("invitation")).toEqual({ kind: "invitation", page: "card" });
  });

  it("names the page on the button of a link that signs in, the guest space otherwise", () => {
    expect(mailFrame("fr", "card", true).button).toBe("Ouvrir l’invitation");
    expect(mailFrame("fr", "card", false).button).toBe("Ouvrir l’espace invités");
    expect(mailFrame("fr", "dresscode", false).button).toBe("Dress code");
    expect(mailFrame("en", "seating", true)).toMatchObject({
      button: "Find my table",
      note: "Your link is personal. Please do not share it.",
      kicker: "Wedding invitation",
      signOff: "See you very soon,",
    });
    expect(mailFrame("en", "seating", false).note).toBe(
      "Sign in with the e-mail address this message was sent to.",
    );
  });
});

describe("A series of reminders before the deadline", () => {
  it("reads the days typed: whole, each once, the furthest first, six at most", () => {
    expect(seriesDays("30, 14, 7")).toEqual([30, 14, 7]);
    expect(seriesDays("7 ; 30 / 7 et 14 jours")).toEqual([30, 14, 7]);
    expect(seriesDays("0, 400, 3")).toEqual([3, 0]);
    expect(seriesDays("")).toEqual([]);
    expect(seriesDays("1 2 3 4 5 6 7 8")).toEqual([8, 7, 6, 5, 4, 3]);
  });

  it("places each reminder so many days before the deadline, and leaves past dates out", () => {
    const now = new Date(2027, 2, 20, 12, 0);
    const { dates, past } = seriesDates("2027-04-01", [30, 14, 7, 0], "10:30", now);
    expect(past).toBe(2);
    expect(dates.map((date) => [date.days, date.at.toString()])).toEqual([
      [7, new Date(2027, 2, 25, 10, 30).toString()],
      [0, new Date(2027, 3, 1, 10, 30).toString()],
    ]);
    // Today, an hour ago: past. In less than a minute: past too.
    expect(seriesDates("2027-03-20", [0], "11:00", now)).toEqual({ dates: [], past: 1 });
    expect(seriesDates("2027-03-20", [0], "12:00", now).past).toBe(1);
    expect(seriesDates("2027-03-20", [0], "12:01", now).dates).toHaveLength(1);
    // No deadline, or a time that is not one: nothing.
    expect(seriesDates("", [7], "10:00", now)).toEqual({ dates: [], past: 0 });
    expect(seriesDates("2027-04-01", [7], "matin", now)).toEqual({ dates: [], past: 0 });
  });
});
