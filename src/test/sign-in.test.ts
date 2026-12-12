import { describe, expect, it } from "vitest";
import {
  adminForNumber,
  codeSpacing,
  codeTooSoon,
  phoneCodeBlock,
  phoneNumber,
  recipientForEmail,
  recipientForNumber,
  signInMethods,
} from "@/lib/sign-in";
import { whatsappComponents } from "@/lib/sending";
import { readSettings } from "@/lib/wedding-settings";

const g = "g1";
const agreed = (destination: string, group_id = g) => ({
  group_id,
  channel: "whatsapp",
  destination,
  consent_at: "2026-01-01T00:00:00Z" as string | null,
  opted_out: false,
});
const guest = (id: string, name: string, whatsapp = "", email = "", group_id = g) => ({
  id,
  group_id,
  name,
  email,
  whatsapp,
});
const recipient = (id: string, name: string, slot: number, group_id = g) => ({
  id,
  group_id,
  name,
  sign_in_email: `${id}@example.com`,
  recipient_slot: slot,
});

describe("The three ways to sign in", () => {
  it("are a code by e-mail, a code by phone and a password", () => {
    expect(signInMethods).toEqual(["email", "phone", "password"]);
  });

  it("reads a phone number in its international form, or not at all", () => {
    expect(phoneNumber("06 12 34 56 78")).toBe("+33612345678");
    expect(phoneNumber(" +961 3 123 456 ")).toBe("+9613123456");
    expect(phoneNumber("12")).toBe("");
    expect(phoneNumber("camille@example.com")).toBe("");
  });
});

describe("Whose space a phone number opens", () => {
  const camille = recipient("camille", "Camille Exemple", 1);
  const alex = recipient("alex", "Alex Exemple", 2);
  const family = [
    guest("p1", "Camille Exemple", "+33611111111"),
    guest("p2", "Alex Exemple", "+33622222222"),
    guest("p3", "Sam Exemple", "+33633333333"),
  ];
  const all = [agreed("+33611111111"), agreed("+33622222222"), agreed("+33633333333")];
  const who = (number: string, extra: Partial<Parameters<typeof recipientForNumber>[0]> = {}) =>
    recipientForNumber({
      number,
      contacts: all,
      guests: family,
      recipients: [alex, camille],
      ...extra,
    })?.id;

  it("signs in the recipient who holds the number", () => {
    expect(who("+33611111111")).toBe("camille");
    expect(who("+33622222222")).toBe("alex");
    // Written with spaces or without "+": the same number.
    expect(who("33 6 22 22 22 22")).toBe("alex");
  });

  it("signs in the group's first recipient for someone who does not sign in themselves", () => {
    expect(who("+33633333333")).toBe("camille");
    // Two people of the group gave the same number: nobody in particular, so the first recipient.
    const shared = [family[0]!, { ...family[1]!, whatsapp: "+33633333333" }, family[2]!];
    expect(who("+33633333333", { guests: shared })).toBe("camille");
  });

  it("opens nothing for a number without agreement, unsubscribed, unknown or given by two groups", () => {
    expect(who("+33699999999")).toBeUndefined();
    expect(who("")).toBeUndefined();
    expect(
      who("+33611111111", { contacts: [{ ...agreed("+33611111111"), consent_at: null }] }),
    ).toBeUndefined();
    expect(
      who("+33611111111", { contacts: [{ ...agreed("+33611111111"), opted_out: true }] }),
    ).toBeUndefined();
    expect(
      who("+33611111111", { contacts: [{ ...agreed("+33611111111"), channel: "email" }] }),
    ).toBeUndefined();
    expect(
      who("+33611111111", { contacts: [agreed("+33611111111"), agreed("+33611111111", "g2")] }),
    ).toBeUndefined();
    // A group whose accesses were all revoked has nobody to sign in.
    expect(who("+33611111111", { recipients: [] })).toBeUndefined();
  });

  it("never crosses groups", () => {
    const other = recipient("dana", "Dana Autre", 1, "g2");
    expect(
      recipientForNumber({
        number: "+33644444444",
        contacts: [...all, agreed("+33644444444", "g2")],
        guests: [...family, guest("q1", "Dana Autre", "+33644444444", "", "g2")],
        recipients: [camille, alex, other],
      })?.id,
    ).toBe("dana");
  });
});

describe("Whose space an e-mail address opens", () => {
  const camille = recipient("camille", "Camille Exemple", 1);
  const dana = recipient("dana", "Dana Autre", 1, "g2");
  const guests = [
    guest("p1", "Camille Exemple", "", "camille@example.com"),
    guest("p2", "Alex Exemple", "", "Alex@Example.com"),
    guest("p3", "Sam Exemple"),
    guest("q1", "Dana Autre", "", "dana@example.com", "g2"),
    guest("q2", "Eli Autre", "", "partage@example.com", "g2"),
    guest("p4", "Noa Exemple", "", "partage@example.com"),
  ];
  const who = (email: string, recipients = [camille, dana]) =>
    recipientForEmail({ email, guests, recipients })?.id;

  it("opens a head of family's own access with their address", () => {
    expect(who("camille@example.com")).toBe("camille");
    expect(who(" DANA@example.com ")).toBe("dana");
  });

  it("opens the group's space, through its head of family, with any other guest's address", () => {
    expect(who("alex@example.com")).toBe("camille");
    // The first access still valid stands for the group.
    const second = recipient("second", "Sam Exemple", 2);
    expect(who("alex@example.com", [second, camille, dana])).toBe("camille");
    expect(who("alex@example.com", [second, dana])).toBe("second");
  });

  it("opens nothing with an unknown address, one shared by two groups, or a group without access", () => {
    expect(who("inconnu@example.com")).toBeUndefined();
    expect(who("")).toBeUndefined();
    expect(who("partage@example.com")).toBeUndefined();
    expect(who("alex@example.com", [dana])).toBeUndefined();
  });
});

describe("Whose administration a phone number opens", () => {
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";
  it("is the one administrator who recorded it", () => {
    const phones = { [a]: "+33611111111", [b]: "+33622222222" };
    expect(adminForNumber("+33 6 11 11 11 11", phones, [a, b])).toBe(a);
    expect(adminForNumber("+33622222222", phones, [a, b])).toBe(b);
    expect(adminForNumber("+33699999999", phones, [a, b])).toBeUndefined();
    expect(adminForNumber("", phones, [a, b])).toBeUndefined();
    // No longer an administrator: the number opens nothing.
    expect(adminForNumber("+33622222222", phones, [a])).toBeUndefined();
    // The same number under two accounts stands for neither.
    expect(
      adminForNumber("+33611111111", { [a]: "+33611111111", [b]: "+33611111111" }, [a, b]),
    ).toBeUndefined();
  });

  it("keeps only real account ids and international numbers from the settings", () => {
    const settings = readSettings({
      admin_phones: { [a]: "+33611111111", [b]: "0612345678", autre: "+33622222222", x: 3 },
      whatsapp_code_template: "lp27_code",
      phone_codes_enabled: true,
    });
    expect(settings.adminPhones).toEqual({ [a]: "+33611111111" });
    expect(settings.codeTemplate).toBe("lp27_code");
    expect(settings.phoneCodes).toBe(true);
    expect(readSettings({ admin_phones: ["+33611111111"] }).adminPhones).toEqual({});
  });
});

describe("When a code may leave by phone", () => {
  it("needs WhatsApp connected, a template for codes, and the switch on", () => {
    const off = readSettings({});
    expect(off.phoneCodes).toBe(false);
    expect(off.codeTemplate).toBe("");
    expect(phoneCodeBlock(off, false)).toMatch(/pas connecté/);
    expect(phoneCodeBlock(off, true)).toMatch(/modèle/);
    // A template that no test code proved yet sends nothing, even switched on.
    expect(phoneCodeBlock(readSettings({ whatsapp_code_template: "lp27_code" }), true)).toMatch(
      /code de test/,
    );
    expect(
      phoneCodeBlock(
        readSettings({ whatsapp_code_template: "lp27_code", phone_codes_enabled: true }),
        true,
      ),
    ).toMatch(/code de test/);
    const proved = { whatsapp_code_template: "lp27_code", whatsapp_code_verified: true };
    expect(phoneCodeBlock(readSettings(proved), true)).toMatch(/pas activé/);
    const on = readSettings({ ...proved, phone_codes_enabled: true });
    expect(on.codeVerified).toBe(true);
    expect(readSettings({ whatsapp_code_verified: "oui" }).codeVerified).toBe(false);
    expect(phoneCodeBlock(on, true)).toBe("");
    // A name WhatsApp would refuse is no template at all.
    expect(readSettings({ whatsapp_code_template: "Mon Modèle" }).codeTemplate).toBe("");
  });

  it("leaves a minute between two codes for the same account", () => {
    const now = Date.parse("2027-01-01T12:00:00Z");
    expect(codeTooSoon("2027-01-01T11:59:30Z", now)).toBe(true);
    expect(codeTooSoon(new Date(now - codeSpacing).toISOString(), now)).toBe(false);
    expect(codeTooSoon("2027-01-01T11:00:00Z", now)).toBe(false);
    // Never sent, or a date that does not read: nothing to wait for.
    expect(codeTooSoon(undefined, now)).toBe(false);
    expect(codeTooSoon(null, now)).toBe(false);
    expect(codeTooSoon("hier", now)).toBe(false);
  });

  it("fills the authentication template with the code, in its text and behind its button", () => {
    expect(whatsappComponents({ code: "123456" })).toEqual([
      { type: "body", parameters: [{ type: "text", text: "123456" }] },
      {
        type: "button",
        sub_type: "url",
        index: "0",
        parameters: [{ type: "text", text: "123456" }],
      },
    ]);
    // A message keeps its two variables: the text, then the link.
    expect(whatsappComponents({ text: "Bonjour", link: "https://site.example/" })).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", text: "Bonjour" },
          { type: "text", text: "https://site.example/" },
        ],
      },
    ]);
  });
});
