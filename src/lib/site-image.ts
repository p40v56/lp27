import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readSiteDescription } from "./site-description";

type Access = () => Promise<SupabaseClient<Database>>;

const missing = () => new Response("Not found", { status: 404 });

/**
 * Serves the picture chosen as the site's thumbnail, and nothing else: its place
 * is read from the settings, never from the request. A day in caches: its address
 * changes when the picture does.
 */
export async function handleSiteImage(access: Access) {
  try {
    const client = await access();
    const { data } = await client.from("wedding_settings").select("values").maybeSingle();
    const { image, imageType } = readSiteDescription(data?.values);
    if (!image || !imageType) return missing();
    const file = await client.storage.from("wedding-private").download(image);
    if (file.error || !file.data) return missing();
    return new Response(await file.data.arrayBuffer(), {
      headers: {
        "Content-Type": imageType,
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return missing();
  }
}
