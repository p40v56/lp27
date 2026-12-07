// The drawings that come with the site for the programme timeline.
import church from "@/assets/programme/church.webp";
import toast from "@/assets/programme/toast.webp";
import chateau from "@/assets/programme/chateau.webp";
import tiramisu from "@/assets/programme/tiramisu.webp";
import dance from "@/assets/programme/dance.webp";
import type { ProgrammeArt } from "./programme";

export const programmeArtUrls: Record<ProgrammeArt, string> = {
  church,
  toast,
  chateau,
  tiramisu,
  dance,
};

export const programmeArtNames: Record<ProgrammeArt, string> = {
  church: "Église",
  toast: "Coupes",
  chateau: "Château",
  tiramisu: "Tiramisu",
  dance: "Danse",
};

/** The address of a moment's picture: a drawing of the site, or nothing. */
export function artUrl(image: string) {
  const name = image.startsWith("art:") ? image.slice(4) : "";
  return name in programmeArtUrls ? programmeArtUrls[name as ProgrammeArt] : "";
}
