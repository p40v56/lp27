import { useState } from "react";
import { GuestAccess } from "./guest-access";
import { LanguageChoice } from "./language-choice";
import { localeDirection, type WeddingLocale } from "@/lib/wedding-copy";
import garden from "@/assets/public-garden.asset.json";
import monogram from "@/assets/monogram.png";

// The public page: the garden, the monogram, the way into the guest space and
// the language choice. Nothing here names a person, a date or a place, and the
// administration is reached by its own address, not from this page.
export function PublicPostcard() {
  const [locale, setLocale] = useState<WeddingLocale>("fr");
  return (
    <main
      className="postcard-page"
      lang={locale === "ar-Latn" ? "ar" : locale}
      dir={localeDirection(locale)}
    >
      <img className="postcard-art" src={garden.url} alt="" fetchPriority="high" />
      <div className="stationery-frame" aria-hidden="true" />
      <div className="postcard-centre">
        <img className="postcard-monogram" src={monogram} alt="L & P" width={760} height={536} />
        <span className="postcard-rule" aria-hidden="true" />
        <GuestAccess locale={locale} />
        <LanguageChoice locale={locale} onChange={setLocale} />
      </div>
    </main>
  );
}
