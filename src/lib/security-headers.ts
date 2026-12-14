// The headers every answer of the site carries, whatever the page: they tell
// the browser what the site allows itself, so that a mistake elsewhere costs less.

/** The hosts the site is built and previewed on: there, the editor shows it inside a frame. */
const previewHost = /(^localhost$|^127\.|\.lovable\.app$|\.lovable\.dev$|\.lovableproject\.com$)/;

/**
 * What is added to an answer served on the given host:
 *  - the address of a page (a personal link) is never passed on to another site;
 *  - the browser never guesses a file's type, and keeps to HTTPS for a year;
 *  - search engines keep away: the site is by invitation;
 *  - the camera, the microphone, the position and payments are refused to every page and frame;
 *  - plug-ins are refused, forms only post to the site, a page cannot be rebased;
 *  - on its own address, the site cannot be shown inside another site's frame.
 */
export function securityHeaders(host: string): Record<string, string> {
  const name = host.replace(/:\d+$/, "").toLowerCase();
  const framed = previewHost.test(name);
  return {
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Content-Security-Policy": [
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      ...(framed ? [] : ["frame-ancestors 'self'"]),
    ].join("; "),
    ...(framed ? {} : { "X-Frame-Options": "SAMEORIGIN" }),
  };
}

/** The same answer, with these headers; one it already carries is left as it is. */
export function withSecurityHeaders(response: Response, request: Request): Response {
  // An answer that switches protocol has no headers to add to.
  if (response.status === 101) return response;
  let host = "";
  try {
    host = new URL(request.url).host;
  } catch {
    host = "";
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders(host)))
    if (!headers.has(name)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
