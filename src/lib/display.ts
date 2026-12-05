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
