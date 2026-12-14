import { describe, expect, it } from "vitest";
import { securityHeaders, withSecurityHeaders } from "@/lib/security-headers";

describe("The headers every answer carries", () => {
  it("keeps a page's address to the site, refuses frames from elsewhere, and keeps search engines away", () => {
    const headers = securityHeaders("lp27.example");
    expect(headers["Referrer-Policy"]).toBe("same-origin");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Strict-Transport-Security"]).toBe("max-age=31536000");
    expect(headers["X-Robots-Tag"]).toBe("noindex, nofollow, noarchive");
    expect(headers["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(headers["Content-Security-Policy"]).toBe(
      "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    );
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Permissions-Policy"]).toContain("geolocation=()");
  });

  it("lets the editor show the site in a frame on its preview addresses only", () => {
    for (const host of [
      "id-preview--abc.lovable.app",
      "localhost:8080",
      "abc.lovableproject.com",
    ]) {
      const headers = securityHeaders(host);
      expect(headers["X-Frame-Options"]).toBeUndefined();
      expect(headers["Content-Security-Policy"]).not.toContain("frame-ancestors");
      expect(headers["Referrer-Policy"]).toBe("same-origin");
    }
    // A name that only looks like a preview address is the site's own.
    expect(securityHeaders("lovable.app.example.com")["X-Frame-Options"]).toBe("SAMEORIGIN");
  });

  it("adds them to an answer without touching its body, its status or a header it already has", async () => {
    const answer = withSecurityHeaders(
      new Response("bonjour", {
        status: 404,
        headers: { "content-type": "text/plain", "X-Robots-Tag": "all" },
      }),
      new Request("https://lp27.example/invite/famille-test/k7wm"),
    );
    expect(answer.status).toBe(404);
    expect(await answer.text()).toBe("bonjour");
    expect(answer.headers.get("content-type")).toBe("text/plain");
    expect(answer.headers.get("X-Robots-Tag")).toBe("all");
    expect(answer.headers.get("Referrer-Policy")).toBe("same-origin");
    expect(answer.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    // An answer without a body keeps none.
    const empty = withSecurityHeaders(
      new Response(null, { status: 204 }),
      new Request("https://lp27.example/"),
    );
    expect(empty.status).toBe(204);
    expect(empty.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
