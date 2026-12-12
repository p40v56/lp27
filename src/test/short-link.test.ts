import { describe, expect, it } from "vitest";
import {
  groupSlug,
  groupSlugPattern,
  linkPath,
  linkTries,
  shortCode,
  shortCodeAlphabet,
  shortCodePattern,
  sortTries,
  tryName,
} from "@/lib/short-link";

const token = "9f".repeat(32);

describe("the short form of a personal link", () => {
  it("writes a group's name for an address", () => {
    expect(groupSlug("Famille Dupont-Éloi")).toBe("famille-dupont-eloi");
    expect(groupSlug("  Les  O’Neil & Cie ")).toBe("les-o-neil-cie");
    expect(groupSlug("عيلة سمير")).toBe("invitation");
    expect(groupSlug("x".repeat(80) + " y")).toHaveLength(60);
    for (const name of ["Famille Dupont-Éloi", "A", "عيلة", "- -"])
      expect(groupSlug(name)).toMatch(groupSlugPattern);
  });

  it("gives four characters, always the same for the same link", () => {
    const code = shortCode(token);
    expect(code).toMatch(shortCodePattern);
    expect(code).toHaveLength(4);
    expect(shortCode(token)).toBe(code);
    expect([...code].every((c) => shortCodeAlphabet.includes(c))).toBe(true);
    expect(shortCode("00".repeat(32))).toBe("aaaa");
    expect(shortCode("not a link")).toBe("");
  });

  it("changes with the link", () => {
    const codes = new Set(
      Array.from({ length: 200 }, (_, i) => shortCode(i.toString(16).padStart(4, "0").repeat(16))),
    );
    expect(codes.size).toBeGreaterThan(190);
  });

  it("accepts every character of its alphabet and no other", () => {
    for (const c of shortCodeAlphabet) expect(`${c}${c}${c}${c}`).toMatch(shortCodePattern);
    for (const c of "01ilo-A") expect(`${c}abc`).not.toMatch(shortCodePattern);
  });

  it("builds the short path, or the long one when short links are off", () => {
    expect(linkPath({ token, groupName: "Famille Test", short: true })).toBe(
      `invite/famille-test/${shortCode(token)}`,
    );
    expect(linkPath({ token, groupName: "Famille Test", short: false })).toBe(`lien/${token}`);
  });

  it("counts the wrong tries of the last hour only", () => {
    const now = 1_800_000_000_000;
    const recent = tryName(now - 1000, "ab");
    const old = tryName(now - linkTries.window - 1, "cd");
    const sorted = sortTries([recent, old, "nonsense"], now);
    expect(sorted.counted).toEqual([recent]);
    expect(sorted.expired).toEqual([old, "nonsense"]);
  });
});
