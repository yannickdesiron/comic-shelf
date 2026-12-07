import { eq, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { albums, copies, editions, series, type Series } from "@/db/schema";

import { listAlbums, type ShelfAlbum } from "./albums";

/** Numbers from 1 to the highest one present that have no album at all. */
export function missingNumbers(numbers: (number | null)[]): number[] {
  const present = new Set(numbers.filter((n): n is number => n !== null && n > 0));
  const highest = Math.max(0, ...present);
  const gaps: number[] = [];
  for (let n = 1; n <= highest; n++) if (!present.has(n)) gaps.push(n);
  return gaps;
}

/** "4, 11–14, 20": runs of three or more become a range, the rest stay single. */
export function compressRanges(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    if (j - i >= 2) parts.push(`${sorted[i]}–${sorted[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(sorted[k]));
    i = j + 1;
  }
  return parts.join(", ");
}

export type SeriesSlot = { kind: "album"; album: ShelfAlbum } | { kind: "gap"; number: number };

export type SeriesDetail = {
  series: Series;
  /** Albums in number order with a gap slot for every missing number; unnumbered albums last. */
  slots: SeriesSlot[];
  owned: number;
  wanted: number;
  /** Numbers up to the highest one with no album in the app. */
  gaps: number[];
  /** Numbers you do not own yet: the wanted albums and the gaps together. */
  stillNeeded: number[];
};

export function getSeries(db: Db, slug: string): SeriesDetail | null {
  const found = db.select().from(series).where(eq(series.slug, slug)).get();
  if (!found) return null;

  const list = listAlbums(db, { seriesId: found.id });
  const gaps = missingNumbers(list.map((a) => a.number));

  const slots: SeriesSlot[] = [
    ...list.filter((a) => a.number !== null).map((album) => ({ kind: "album" as const, album })),
    ...gaps.map((number) => ({ kind: "gap" as const, number })),
  ].sort((a, b) => slotNumber(a) - slotNumber(b));
  slots.push(...list.filter((a) => a.number === null).map((album) => ({ kind: "album" as const, album })));

  const wantedNumbers = list.filter((a) => !a.owned && a.number !== null).map((a) => a.number as number);
  return {
    series: found,
    slots,
    owned: list.filter((a) => a.owned).length,
    wanted: list.filter((a) => !a.owned).length,
    gaps,
    stillNeeded: [...new Set([...wantedNumbers, ...gaps])].sort((a, b) => a - b),
  };
}

function slotNumber(slot: SeriesSlot): number {
  return slot.kind === "gap" ? slot.number : (slot.album.number as number);
}

export type SeriesSummary = {
  slug: string;
  title: string;
  owned: number;
  wanted: number;
  highestNumber: number | null;
  /** How many numbers up to the highest one have no album in the app. */
  gaps: number;
};

/** Every series with its counts, for the series overview. */
export function listSeries(db: Db): SeriesSummary[] {
  const owned = sql<number>`exists (select 1 from ${copies} where ${copies.editionId} = ${editions.id})`;
  const rows = db
    .select({
      slug: series.slug,
      title: series.title,
      number: albums.number,
      owned: owned.mapWith(Boolean),
    })
    .from(series)
    .innerJoin(albums, eq(albums.seriesId, series.id))
    .innerJoin(editions, eq(editions.albumId, albums.id))
    .groupBy(albums.id)
    .orderBy(sql`unaccent(${series.title})`, series.id)
    .all();

  const bySlug = new Map<string, { title: string; owned: number; wanted: number; numbers: (number | null)[] }>();
  for (const row of rows) {
    const entry = bySlug.get(row.slug) ?? { title: row.title, owned: 0, wanted: 0, numbers: [] };
    if (row.owned) entry.owned++;
    else entry.wanted++;
    entry.numbers.push(row.number);
    bySlug.set(row.slug, entry);
  }

  return [...bySlug].map(([slug, e]) => {
    const numbered = e.numbers.filter((n): n is number => n !== null);
    return {
      slug,
      title: e.title,
      owned: e.owned,
      wanted: e.wanted,
      highestNumber: numbered.length > 0 ? Math.max(...numbered) : null,
      gaps: missingNumbers(e.numbers).length,
    };
  });
}
