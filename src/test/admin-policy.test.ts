import { describe, expect, it } from "vitest";
import { adminCodeSenders, rescueSender } from "@/lib/admin-policy";
import { readSettings } from "@/lib/wedding-settings";

describe("Administrator code sender", () => {
  it("uses the sending address once a test proved it", () => {
    expect(
      adminCodeSenders({ sender_email: "wedding@example.com", sender_verified: true })[0],
    ).toBe("wedding@example.com");
  });

  it("falls back on the last proven address when the sending address was just changed", () => {
    expect(
      adminCodeSenders({
        sender_email: "nouvelle@example.com",
        sender_verified: false,
        proven_sender_email: "wedding@example.com",
      }),
    ).toEqual(["wedding@example.com", rescueSender]);
  });

  it("never leaves an administrator without a way to ask for a code", () => {
    // Nothing set up, guest codes switched off, sending switched off: a code can still be asked for.
    expect(adminCodeSenders({})).toEqual([rescueSender]);
    expect(
      adminCodeSenders({
        access_email_enabled: false,
        sending_enabled: false,
        sender_email: "wedding@example.com",
        sender_verified: true,
        proven_sender_email: "wedding@example.com",
      }),
    ).toEqual(["wedding@example.com", rescueSender]);
  });
});

describe("Second sign-in step for administrators", () => {
  it("is required unless it was switched off on purpose", () => {
    expect(readSettings({}).adminTwoStep).toBe(true);
    expect(readSettings({ admin_two_step: "false" }).adminTwoStep).toBe(true);
    expect(readSettings({ admin_two_step: true }).adminTwoStep).toBe(true);
    expect(readSettings({ admin_two_step: false }).adminTwoStep).toBe(false);
  });
});
