import { describe, expect, it } from "vitest";
import { localeDirection } from "@/lib/wedding-copy";

describe("Lebanese script direction", () => {
  it("reads Arabic script from right to left", () => { expect(localeDirection("ar")).toBe("rtl"); });
  it("reads Latin Lebanese from left to right", () => { expect(localeDirection("ar-Latn")).toBe("ltr"); });
});