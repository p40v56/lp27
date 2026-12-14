/**
 * The two initials of the couple, for the small crest of the guest pages:
 * "Camille et Alex" gives C and A. Null when the names are not two names
 * joined by "et", "and", "&", "+" or "و".
 */
export function monogram(names: string): [string, string] | null {
  const parts = names
    .split(/\s+(?:et|and|و)\s+|\s*[&+]\s*/iu)
    .map((part) => part.trim())
    .filter(Boolean);
  const [first, second] = parts;
  if (parts.length !== 2 || !first || !second) return null;
  const initial = (name: string) => ([...name][0] ?? "").toLocaleUpperCase();
  return [initial(first), initial(second)];
}
