import { createServerFn } from "@tanstack/react-start";
import {
  defaultSite,
  publicSite,
  readPublicPicture,
  readSiteDescription,
  type SiteInfo,
} from "./site-description";

// Read on every page, signed in or not: kept for half a minute so that a visit
// does not cost a question to the database each time.
let kept: { at: number; origin: string; site: SiteInfo } | undefined;
export const forgetSiteInfo = () => {
  kept = undefined;
};

/**
 * The titles, the sentence, the thumbnail and the icon of the site: the only part of the
 * settings anyone may read without signing in. Whatever goes wrong, the site
 * keeps its usual titles.
 */
export const siteInfo = createServerFn({ method: "GET" }).handler(async (): Promise<SiteInfo> => {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = new URL(getRequest().url).origin;
    if (kept && kept.origin === origin && Date.now() - kept.at < 30_000) return kept.site;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("wedding_settings")
      .select("values")
      .maybeSingle();
    if (error) return defaultSite;
    const site = publicSite(
      readSiteDescription(data?.values),
      origin,
      readPublicPicture(data?.values, "icon"),
    );
    kept = { at: Date.now(), origin, site };
    return site;
  } catch {
    return defaultSite;
  }
});

// In the browser the answer is asked once per visit and shared by every page.
let asked: Promise<SiteInfo> | undefined;
export function siteInfoOnce(): Promise<SiteInfo> {
  if (typeof window === "undefined") return siteInfo().catch(() => defaultSite);
  asked ??= siteInfo().catch(() => defaultSite);
  return asked;
}
