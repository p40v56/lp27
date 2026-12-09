// Who a reminder is written to. One person at a time: whoever still owes a
// reply is written to directly when the group gave a way to reach them; the
// others are named to the group's first recipient, the one person of a group
// whose e-mail address is always known.
import type { Awaiting } from "./mail";

type Channel = "email" | "whatsapp";

export type ReminderInput = {
  channels: Channel[];
  /** The people who sign in for each group, revoked ones left out. */
  recipients: { group_id: string; name: string; sign_in_email: string; recipient_slot: number }[];
  /** The people who count in each group, with what they gave to be reached. */
  guests: { id: string; group_id: string; name: string; email: string; whatsapp: string }[];
  /** For each group that still owes something: who, and how many additional places. */
  missing: { groupId: string; guestIds: string[]; places: number }[];
  /** The addresses and numbers each group gave, with the agreement that goes with them. */
  contacts: {
    group_id: string;
    channel: string;
    destination: string;
    consent_at: string | null;
    opted_out: boolean;
  }[];
};

export type ReminderRow = {
  groupId: string;
  channel: Channel;
  destination: string;
  consent_at: string | null;
  opted_out: boolean;
  awaiting: Awaiting;
};

// Fields that are empty in the database arrive as "" and, from older rows, sometimes not at all.
const low = (value: string | null | undefined) => (value ?? "").toLowerCase();
const plain = (value: string | null | undefined) =>
  low(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The first recipient of a group stands for it: the lowest slot still active.
 * Their e-mail address is required to create the invitation, so it always exists.
 */
export function groupReferent<T extends { group_id: string; recipient_slot: number }>(
  recipients: T[],
  groupId: string,
): T | undefined {
  return recipients
    .filter((r) => r.group_id === groupId)
    .sort((a, b) => a.recipient_slot - b.recipient_slot)[0];
}

/**
 * Which guest each recipient of a group is: the one with their address, else the
 * one with their name. Keyed by sign-in address; a recipient who is not among the
 * guests has no entry.
 */
export function recipientGuests<
  R extends { name: string; sign_in_email: string },
  G extends { id: string; name: string; email: string },
>(signIns: R[], members: G[]): Map<string, G> {
  const taken = new Set<string>();
  const guestOf = new Map<string, G>();
  for (const r of signIns) {
    const match =
      members.find((g) => !taken.has(g.id) && !!g.email && low(g.email) === low(r.sign_in_email)) ??
      members.find((g) => !taken.has(g.id) && plain(g.name) === plain(r.name));
    if (match) {
      taken.add(match.id);
      guestOf.set(r.sign_in_email, match);
    }
  }
  return guestOf;
}

export function reminderPlan(input: ReminderInput): ReminderRow[] {
  return reminderReach(input).rows;
}

/**
 * The same plan, with how each person meant is reached: written to at an
 * address or number of their own (direct), said by name to the first recipient
 * of their group (relayed), or out of reach because the group has nobody to
 * write to through the channels asked for (unreachable). People are given by
 * their id.
 */
export function reminderReach(input: ReminderInput): {
  rows: ReminderRow[];
  direct: string[];
  relayed: string[];
  unreachable: string[];
} {
  const rows: ReminderRow[] = [];
  const direct: string[] = [];
  const relayed: string[] = [];
  const lost: string[] = [];
  const wants = (channel: Channel) => input.channels.includes(channel);
  for (const { groupId, guestIds, places } of input.missing) {
    const members = input.guests.filter((g) => g.group_id === groupId);
    const signIns = input.recipients
      .filter((r) => r.group_id === groupId)
      .sort((a, b) => a.recipient_slot - b.recipient_slot);
    const contacts = input.contacts.filter((c) => c.group_id === groupId);
    const contact = (channel: Channel, destination: string) =>
      contacts.find((c) => c.channel === channel && low(c.destination) === low(destination));
    const guestOf = recipientGuests(signIns, members);
    const recipientOf = (guestId: string) =>
      signIns.find((r) => guestOf.get(r.sign_in_email)?.id === guestId);

    // Every way to write to each person who still owes a reply, among the channels asked for.
    type Place = Omit<ReminderRow, "awaiting"> & { readers: string[]; signIn: boolean };
    const reachedAt = new Map<string, Place>();
    const reach = (place: Omit<Place, "readers">, guestId: string) => {
      const key = `${place.channel}:${low(place.destination)}`;
      const known = reachedAt.get(key);
      if (known) known.readers.push(guestId);
      else reachedAt.set(key, { ...place, readers: [guestId] });
    };
    const unreachable: string[] = [];
    for (const guestId of guestIds) {
      const guest = members.find((g) => g.id === guestId);
      if (!guest) continue;
      let reached = false;
      const signIn = recipientOf(guestId);
      if (wants("email")) {
        if (signIn) {
          reach(
            {
              groupId,
              channel: "email",
              destination: signIn.sign_in_email,
              consent_at: null,
              opted_out: false,
              signIn: true,
            },
            guestId,
          );
          reached = true;
        } else if (guest.email && !contact("email", guest.email)?.opted_out) {
          reach(
            {
              groupId,
              channel: "email",
              destination: guest.email,
              consent_at: null,
              opted_out: false,
              signIn: signIns.some((r) => low(r.sign_in_email) === low(guest.email)),
            },
            guestId,
          );
          reached = true;
        }
      }
      const number =
        wants("whatsapp") && guest.whatsapp ? contact("whatsapp", guest.whatsapp) : undefined;
      if (number?.consent_at && !number.opted_out) {
        reach(
          {
            groupId,
            channel: "whatsapp",
            destination: number.destination,
            consent_at: number.consent_at,
            opted_out: false,
            signIn: false,
          },
          guestId,
        );
        reached = true;
      }
      if (reached) direct.push(guestId);
      else unreachable.push(guestId);
    }

    const tidy = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();
    const name = (guestId: string) => tidy(members.find((g) => g.id === guestId)?.name);
    const written = new Map<string, ReminderRow>();
    for (const [key, { readers, signIn, ...place }] of reachedAt) {
      // At a sign-in address the reader is that recipient; elsewhere, whoever gave the address.
      const reader = signIn
        ? guestOf.get(
            signIns.find((r) => low(r.sign_in_email) === low(place.destination))?.sign_in_email ??
              "",
          )?.id
        : readers.length === 1
          ? readers[0]
          : undefined;
      const names = readers
        .filter((id) => id !== reader)
        .map(name)
        .filter(Boolean);
      written.set(key, {
        ...place,
        awaiting: {
          self: !!reader && readers.includes(reader),
          ...(reader && name(reader) ? { reader: name(reader) } : {}),
          // Said only to someone whose own reply is in, and who is told about others.
          answered: !!reader && !guestIds.includes(reader) && names.length > 0,
          names,
          noContact: false,
          places: 0,
        },
      });
    }

    // Whoever cannot be written to, and the additional places, go to the group's first recipient.
    const referent = signIns[0];
    if (referent && (unreachable.length || places)) {
      const self = guestOf.get(referent.sign_in_email);
      const owed = !!self && guestIds.includes(self.id);
      const number =
        wants("whatsapp") && self?.whatsapp ? contact("whatsapp", self.whatsapp) : undefined;
      const ways: Omit<ReminderRow, "awaiting">[] = [
        ...(wants("email")
          ? [
              {
                groupId,
                channel: "email" as const,
                destination: referent.sign_in_email,
                consent_at: null,
                opted_out: false,
              },
            ]
          : []),
        ...(number?.consent_at && !number.opted_out
          ? [
              {
                groupId,
                channel: "whatsapp" as const,
                destination: number.destination,
                consent_at: number.consent_at,
                opted_out: false,
              },
            ]
          : []),
      ];
      (ways.length ? relayed : lost).push(...unreachable);
      // The referent's own name never appears in their own message.
      const others = unreachable
        .filter((id) => id !== self?.id)
        .map(name)
        .filter(Boolean);
      for (const way of ways) {
        const key = `${way.channel}:${low(way.destination)}`;
        const before = written.get(key)?.awaiting;
        const names = [...new Set([...(before?.names ?? []), ...others])];
        written.set(key, {
          ...way,
          awaiting: {
            self: before?.self ?? false,
            ...(before?.reader || tidy(self?.name)
              ? { reader: before?.reader || tidy(self?.name) }
              : {}),
            answered: !!self && !owed && names.length > 0,
            names,
            noContact: others.length > 0,
            places,
          },
        });
      }
    } else lost.push(...unreachable);
    rows.push(...written.values());
  }
  return { rows, direct, relayed, unreachable: lost };
}
