import { describe, expect, it } from "vitest";
import { groupReferent, reminderPlan, type ReminderInput } from "@/lib/reminders";
import { writeAwaiting } from "@/lib/mail";

const g = "g1";
const guest = (id: string, name: string, email = "", whatsapp = "") => ({
  id,
  group_id: g,
  name,
  email,
  whatsapp,
});
const agreed = (destination: string) => ({
  group_id: g,
  channel: "whatsapp",
  destination,
  consent_at: "2026-01-01T00:00:00Z",
  opted_out: false,
});
const owner = {
  group_id: g,
  name: "Camille Exemple",
  sign_in_email: "camille@example.com",
  recipient_slot: 1,
};
const both: ReminderInput["channels"] = ["email", "whatsapp"];
/** What each address or number would be told, as the administrators read it. */
const told = (input: ReminderInput) =>
  Object.fromEntries(
    reminderPlan(input).map((row) => [row.destination, writeAwaiting(row.awaiting).slice(9)]),
  );

describe("Who a reminder is written to", () => {
  const family = [
    guest("p1", "Camille Exemple"),
    guest("p2", "Alex Exemple", "alex@example.com"),
    guest("p3", "Sam Exemple", "", "+33611111111"),
    guest("p4", "Noa Exemple"),
    guest("p5", "Lou Exemple"),
  ];
  const base = (guestIds: string[], extra: Partial<ReminderInput> = {}): ReminderInput => ({
    channels: both,
    recipients: [owner],
    guests: family,
    missing: [{ groupId: g, guestIds, places: 0 }],
    contacts: [agreed("+33611111111")],
    ...extra,
  });

  it("writes to each person who owes a reply at what that person gave", () => {
    expect(told(base(["p2", "p3"]))).toEqual({
      "alex@example.com": "sa réponse [écrit à Alex Exemple]",
      "+33611111111": "sa réponse [écrit à Sam Exemple]",
    });
  });

  it("tells the group's first recipient about those who gave nothing", () => {
    // The first recipient has answered: thanked, then told who is missing.
    expect(told(base(["p4", "p5"]))).toEqual({
      "camille@example.com":
        "Noa Exemple, Lou Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
    });
    // The first recipient owes a reply too: both are said in one message.
    expect(told(base(["p1", "p4", "p5"]))).toEqual({
      "camille@example.com":
        "sa réponse, Noa Exemple, Lou Exemple [sans coordonnées] [écrit à Camille Exemple]",
    });
    // Only the first recipient is missing: nothing about anyone else.
    expect(told(base(["p1"]))).toEqual({
      "camille@example.com": "sa réponse [écrit à Camille Exemple]",
    });
  });

  it("never writes to someone whose reply is in and who has nobody to answer for", () => {
    expect(told(base(["p2"]))).toEqual({
      "alex@example.com": "sa réponse [écrit à Alex Exemple]",
    });
  });

  it("counts additional places still to confirm for the first recipient", () => {
    expect(told(base([], { missing: [{ groupId: g, guestIds: [], places: 2 }] }))).toEqual({
      "camille@example.com": "2 place(s) supplémentaire(s) [écrit à Camille Exemple]",
    });
  });

  it("falls back on the first recipient when a number has no agreement or was unsubscribed", () => {
    for (const contact of [
      { ...agreed("+33611111111"), consent_at: null },
      { ...agreed("+33611111111"), opted_out: true },
    ])
      expect(told(base(["p3"], { contacts: [contact] }))).toEqual({
        "camille@example.com":
          "Sam Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
      });
    // An address that asked to receive nothing more is not written to either.
    expect(
      told(
        base(["p2"], {
          contacts: [
            {
              group_id: g,
              channel: "email",
              destination: "alex@example.com",
              consent_at: null,
              opted_out: true,
            },
          ],
        }),
      ),
    ).toEqual({
      "camille@example.com":
        "Alex Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
    });
  });

  it("only uses the channels asked for", () => {
    // By e-mail only, Sam's number does not count: the first recipient is told.
    expect(told(base(["p2", "p3"], { channels: ["email"] }))).toEqual({
      "alex@example.com": "sa réponse [écrit à Alex Exemple]",
      "camille@example.com": "Sam Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
    });
    // By WhatsApp only, the first recipient has no number: only Sam can be written to.
    expect(told(base(["p2", "p3"], { channels: ["whatsapp"] }))).toEqual({
      "+33611111111": "sa réponse [écrit à Sam Exemple]",
    });
  });

  it("writes once to an address shared by two people, naming both", () => {
    const shared = [
      guest("p1", "Camille Exemple"),
      guest("p2", "Alex Exemple", "foyer@example.com"),
      guest("p3", "Sam Exemple", "Foyer@Example.com"),
    ];
    expect(told(base(["p2", "p3"], { guests: shared }))).toEqual({
      "foyer@example.com": "Alex Exemple, Sam Exemple",
    });
  });

  it("recognises the first recipient among the guests by address, then by name", () => {
    // By address, whatever the names: the reader of that address is that guest.
    const byAddress = [guest("p1", "Cam", "CAMILLE@example.com"), guest("p2", "Alex Exemple")];
    expect(told(base(["p1", "p2"], { guests: byAddress }))).toEqual({
      "camille@example.com": "sa réponse, Alex Exemple [sans coordonnées] [écrit à Cam]",
    });
    // By name, without minding capitals, accents or spaces.
    const byName = [guest("p1", "  camille   EXEMPLÉ "), guest("p2", "Alex Exemple")];
    expect(told(base(["p2"], { guests: byName }))).toEqual({
      "camille@example.com":
        "Alex Exemple [a répondu] [sans coordonnées] [écrit à camille EXEMPLÉ]",
    });
    // Not among the guests at all: told who is missing, without a word about a reply of their own.
    const absent = [guest("p2", "Alex Exemple")];
    expect(told(base(["p2"], { guests: absent }))).toEqual({
      "camille@example.com": "Alex Exemple [sans coordonnées]",
    });
  });

  it("writes to a second recipient for their own reply, and keeps the first for the others", () => {
    const second = {
      group_id: g,
      name: "Alex Exemple",
      sign_in_email: "alex.signin@example.com",
      recipient_slot: 2,
    };
    const recipients = [second, owner];
    expect(groupReferent(recipients, g)).toBe(owner);
    expect(groupReferent(recipients, "ailleurs")).toBeUndefined();
    expect(told(base(["p2", "p4"], { recipients }))).toEqual({
      "alex.signin@example.com": "sa réponse [écrit à Alex Exemple]",
      "camille@example.com": "Noa Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
    });
  });

  it("keeps groups apart and leaves a group without recipient to those who can be reached", () => {
    const other = { ...guest("q1", "Dana Autre", "dana@example.com"), group_id: "g2" };
    const lost = { ...guest("q2", "Eli Autre"), group_id: "g2" };
    expect(
      told({
        channels: both,
        recipients: [owner],
        guests: [...family, other, lost],
        missing: [
          { groupId: g, guestIds: ["p4"], places: 0 },
          { groupId: "g2", guestIds: ["q1", "q2"], places: 1 },
        ],
        contacts: [],
      }),
    ).toEqual({
      "camille@example.com": "Noa Exemple [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
      "dana@example.com": "sa réponse [écrit à Dana Autre]",
    });
  });
});
