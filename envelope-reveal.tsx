import { useEffect, useRef, useState } from "react";
import monogram from "@/assets/monogram.png";
import { guestCopy } from "@/lib/guest-copy";
import { envelopeDuration } from "@/lib/envelope";
import { localeDirection, type WeddingLocale } from "@/lib/wedding-copy";

// The edge of the wax: a circle that is not quite one, the same at every visit.
const wax = Array.from({ length: 72 }, (_, step) => {
  const angle = (step / 72) * Math.PI * 2;
  const radius = 45.5 + 2.1 * Math.sin(angle * 3 + 0.6) + 1.3 * Math.sin(angle * 7 + 1.9);
  return `${(50 + radius * Math.cos(angle)).toFixed(2)} ${(50 + radius * Math.sin(angle)).toFixed(2)}`;
}).join("L");

/**
 * A sealed envelope over the whole screen, the site's monogram pressed in its
 * wax. A touch (or Enter) breaks the seal: the flap lifts, the envelope slides
 * away and the page behind it is discovered. For a reader who asked for less
 * motion, the envelope simply fades.
 */
export function EnvelopeReveal({
  locale,
  onOpened,
}: {
  locale: WeddingLocale;
  onOpened: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const copy = guestCopy[locale];

  useEffect(() => {
    // The keyboard starts on the envelope itself: Enter or the space bar opens it.
    frame.current?.focus({ preventScroll: true });
    // The page behind does not scroll while the envelope is closed.
    document.documentElement.classList.add("envelope-shown");
    return () => {
      document.documentElement.classList.remove("envelope-shown");
      window.clearTimeout(timer.current);
    };
  }, []);

  function open() {
    if (opening) return;
    setOpening(true);
    const still =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = window.setTimeout(onOpened, still ? 350 : envelopeDuration);
  }

  return (
    <div
      className="envelope"
      data-opening={opening}
      role="dialog"
      aria-modal="true"
      aria-label={copy.envelopeOpen}
      lang={locale}
      dir={localeDirection(locale)}
      ref={frame}
      tabIndex={-1}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        open();
      }}
    >
      <div className="envelope-body">
        <div className="envelope-inside" />
        <div className="envelope-flap envelope-flap-left" />
        <div className="envelope-flap envelope-flap-right" />
        <div className="envelope-lower">
          <div className="envelope-flap envelope-flap-bottom" />
        </div>
        <div className="envelope-top">
          <div className="envelope-flap envelope-flap-top" />
        </div>
      </div>
      <button type="button" className="envelope-seal" aria-label={copy.envelopeOpen}>
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="envelope-wax" cx="38%" cy="32%" r="78%">
              <stop offset="0" stopColor="#f6ecd6" />
              <stop offset="0.55" stopColor="#e6d7b4" />
              <stop offset="1" stopColor="#c9b487" />
            </radialGradient>
          </defs>
          <path d={`M${wax}Z`} fill="url(#envelope-wax)" />
          <circle cx="50" cy="50" r="35" fill="none" stroke="#b9a273" strokeOpacity="0.55" />
          <circle cx="50" cy="50.8" r="35" fill="none" stroke="#fffaf0" strokeOpacity="0.6" />
        </svg>
        <span
          className="envelope-seal-mark"
          style={{
            maskImage: `url(${monogram})`,
            WebkitMaskImage: `url(${monogram})`,
          }}
        />
      </button>
      <p className="envelope-hint" aria-hidden="true">
        {copy.envelopeHint}
      </p>
    </div>
  );
}
