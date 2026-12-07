import type { WeddingLocale } from "@/lib/wedding-copy";

const languages = [
  ["fr", "Français"],
  ["en", "English"],
  ["ar", "عربي"],
  ["ar-Latn", "3arabi"],
] as const;

/** The language row shared by the landing page and the private invitation. */
export function LanguageChoice({
  locale,
  onChange,
}: {
  locale: WeddingLocale;
  onChange: (locale: WeddingLocale) => void;
}) {
  return (
    // The row keeps one order in every language so a choice never jumps under the finger.
    <nav aria-label="Langue" className="postcard-languages" dir="ltr">
      {languages.map(([value, label]) => (
        <button
          key={value}
          type="button"
          lang={value === "ar-Latn" ? "ar" : value}
          className="language-choice"
          aria-pressed={locale === value}
          onClick={() => onChange(value)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
