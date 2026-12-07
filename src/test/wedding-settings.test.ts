import { describe, expect, it } from "vitest";
import {
  formatWeddingDate,
  instantToZonedTime,
  isWeddingDay,
  readSettings,
  zonedTimeToInstant,
} from "@/lib/wedding-settings";
import { missingReplies, tablePositions } from "@/lib/wedding-rules";

describe("Private wedding settings", () => {
  it("fills every setting from an empty row", () => {
    const settings = readSettings({});
    expect(settings.coupleNames).toBe("");
    expect(settings.mealOptions).toEqual([]);
    expect(settings.rsvpOpen).toBe(true);
    expect(settings.weddingDayMode).toBe("auto");
    expect(settings.weddingTimeZone).toBe("Europe/Paris");
    expect(settings.defaultLanguage).toBe("fr");
  });
  it("rejects malformed dates and time zones instead of passing them on", () => {
    const settings = readSettings({
      wedding_date: "next June",
      rsvp_deadline: "2030-02-30",
      wedding_time_zone: "Mars/Olympus",
    });
    expect(settings.weddingDate).toBe("");
    expect(settings.rsvpDeadline).toBe("");
    expect(settings.weddingTimeZone).toBe("Europe/Paris");
  });
  it("keeps honouring the older manual wedding-day switch", () => {
    expect(readSettings({ wedding_day: true }).weddingDayMode).toBe("on");
    expect(readSettings({ wedding_day: true, wedding_day_mode: "off" }).weddingDayMode).toBe("off");
  });
});

describe("Wedding-day mode", () => {
  const day = {
    weddingDayMode: "auto",
    weddingDate: "2030-05-18",
    weddingTimeZone: "Europe/Paris",
  } as const;
  it("starts at midnight in the venue's time zone, not in UTC", () => {
    // 22:30 UTC on the 17th is already 00:30 on the 18th in Paris.
    expect(isWeddingDay(day, new Date("2030-05-17T22:30:00Z"))).toBe(true);
    expect(isWeddingDay(day, new Date("2030-05-17T21:30:00Z"))).toBe(false);
  });
  it("ends when the venue's day ends", () => {
    expect(isWeddingDay(day, new Date("2030-05-18T21:59:00Z"))).toBe(true);
    expect(isWeddingDay(day, new Date("2030-05-18T22:01:00Z"))).toBe(false);
  });
  it("can be forced on or off by hand", () => {
    const other = new Date("2029-01-01T12:00:00Z");
    expect(isWeddingDay({ ...day, weddingDayMode: "on" }, other)).toBe(true);
    expect(isWeddingDay({ ...day, weddingDayMode: "off" }, new Date("2030-05-18T10:00:00Z"))).toBe(
      false,
    );
  });
  it("stays off while no date is set", () => {
    expect(isWeddingDay({ ...day, weddingDate: "" })).toBe(false);
  });
});

describe("Dates as each language reads them", () => {
  it("writes the stored date in French, English and both Lebanese scripts", () => {
    expect(formatWeddingDate("2030-06-24", "fr", true)).toBe("Lundi 24 Juin 2030");
    expect(formatWeddingDate("2030-06-24", "en", true)).toBe("Monday, 24 June 2030");
    expect(formatWeddingDate("2030-06-24", "ar-Latn", true)).toBe("el Tanein 24 7zayran 2030");
    expect(formatWeddingDate("2030-06-24", "fr")).toBe("24 juin 2030");
    expect(formatWeddingDate("2030-06-24", "en")).toBe("24 June 2030");
    expect(formatWeddingDate("2030-06-24", "ar")).toBe("٢٤ حزيران ٢٠٣٠");
    expect(formatWeddingDate("2030-12-15", "ar-Latn")).toBe("15 kanoun el awal 2030");
  });
  it("shows nothing for a missing date", () => {
    expect(formatWeddingDate("", "fr")).toBe("");
  });
});

describe("Event times typed on the venue's clock", () => {
  it("converts a summer and a winter time in Paris to the exact instant", () => {
    expect(zonedTimeToInstant("2030-06-24T16:00", "Europe/Paris")).toBe("2030-06-24T14:00:00.000Z");
    expect(zonedTimeToInstant("2030-12-15T16:00", "Europe/Paris")).toBe("2030-12-15T15:00:00.000Z");
  });
  it("handles Beirut and refuses an unknown zone", () => {
    expect(zonedTimeToInstant("2030-06-24T19:30", "Asia/Beirut")).toBe("2030-06-24T16:30:00.000Z");
    expect(zonedTimeToInstant("2030-06-24T19:30", "Nowhere/Land")).toBeNull();
  });
  it("round-trips back to the wall-clock time", () => {
    expect(instantToZonedTime("2030-06-24T14:00:00.000Z", "Europe/Paris")).toBe("2030-06-24T16:00");
    expect(instantToZonedTime(null, "Europe/Paris")).toBe("");
  });
});

describe("What a group still owes", () => {
  const eligible = [
    { guest_id: "camille", event_id: "dinner" },
    { guest_id: "camille", event_id: "wedding" },
    { guest_id: "alex", event_id: "wedding" },
  ];
  it("lists each unanswered guest and event and counts open additional places", () => {
    const open = missingReplies(
      eligible,
      [{ guest_id: "camille", event_id: "wedding", attending: true }],
      [{ state: "unanswered" }, { state: "declined" }],
    );
    expect(open.unanswered).toEqual([
      { guest_id: "camille", event_id: "dinner" },
      { guest_id: "alex", event_id: "wedding" },
    ]);
    expect(open.openSlots).toBe(1);
  });
});

describe("Floor plan positions", () => {
  it("keeps tables the administrators placed", () => {
    const placed = tablePositions([
      { id: "a", x: 20, y: 30 },
      { id: "b", x: 70, y: 60 },
    ]);
    expect(placed).toEqual([
      { id: "a", x: 20, y: 30 },
      { id: "b", x: 70, y: 60 },
    ]);
  });
  it("spreads tables that were never positioned so none overlap", () => {
    const spread = tablePositions([
      { id: "a", x: 50, y: 50 },
      { id: "b", x: 50, y: 50 },
      { id: "c", x: 50, y: 50 },
      { id: "d", x: 10, y: 12 },
    ]);
    const spots = new Set(spread.map((t) => `${t.x}:${t.y}`));
    expect(spots.size).toBe(4);
    // A table too close to an edge is brought in, so the places around it stay on the plan.
    expect(spread.find((t) => t.id === "d")).toEqual({ id: "d", x: 10, y: 14 });
  });
});
