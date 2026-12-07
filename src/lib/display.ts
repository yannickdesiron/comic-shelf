import { foldText } from "./search";

/**
 * How an album is named on screen. An album without a title is known by its
 * series and number ("De Blauwbloezen 32"); on a shelf card, where the series
 * is already shown above it, by its number alone.
 */

export function albumLabel(a: { title: string; number: number | null; seriesTitle: string }): string {
  return a.title !== "" ? a.title : `${a.seriesTitle} ${a.number}`;
}

export function cardTitle(a: { title: string; number: number | null }): string {
  return a.title !== "" ? a.title : `Nummer ${a.number}`;
}

/**
 * A fixed hue (0–359) per series, so placeholders without a cover still tell
 * Asterix from Thorgal. Hashes the folded title (FNV-1a), so case and accents
 * do not change the colour.
 */
export function seriesHue(seriesTitle: string): number {
  let hash = 0x811c9dc5;
  for (const char of foldText(seriesTitle)) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 360;
}
