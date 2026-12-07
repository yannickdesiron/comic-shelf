import crypto from "node:crypto";

import { and, asc, desc, eq, exists, isNull, like, not, notExists, or, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { z } from "zod";

import type { Db } from "@/db/client";
import {
  albumGenres,
  albumPeople,
  albums,
  copies,
  editions,
  genres,
  people,
  series,
  type Album,
  type Copy,
  type Edition,
  type Series,
} from "@/db/schema";
import { parseIsbn } from "@/lib/isbn";
import { foldText, isbnFragment, likePattern } from "@/lib/search";
import { slugify } from "@/lib/slug";

/** Form fields arrive as strings (or not at all); empty means "not set". */
const optionalText = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim() ?? "";
    return t.length === 0 ? null : t;
  });

const optionalInt = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim() ?? "";
    return t.length === 0 ? null : Number(t);
  });

/**
 * An optional whole number, with Dutch messages naming the field. `max` is a
 * function so a bound like "next year" is computed when validating, not once
 * when the server starts.
 */
const wholeNumber = (label: string, { min = 0, max }: { min?: number; max?: () => number } = {}) => {
  const notWhole = `${label} moet een geheel getal zijn`;
  const n = z
    .number({ error: notWhole })
    .int({ error: notWhole })
    .superRefine((value, ctx) => {
      const upper = max?.();
      if (value >= min && (upper === undefined || value <= upper)) return;
      const message =
        upper !== undefined
          ? `${label} moet tussen ${min} en ${upper} liggen`
          : min === 0
            ? `${label} kan niet negatief zijn`
            : `${label} moet minstens ${min} zijn`;
      ctx.addIssue({ code: "custom", message });
    });
  return optionalInt.pipe(n.nullable());
};

/**
 * A list of names: a comma-separated string from the form, or an array from
 * the importers. Trimmed, empties dropped, duplicates (ignoring case and
 * accents) dropped, first spelling and order kept.
 */
const nameList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => {
    const parts = typeof v === "string" ? v.split(",") : (v ?? []);
    const seen = new Set<string>();
    const names: string[] = [];
    for (const part of parts) {
      const name = part.trim();
      const key = foldText(name);
      if (name === "" || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    return names;
  });

export const READ_STATUSES = ["unread", "reading", "read"] as const;
export type ReadStatus = (typeof READ_STATUSES)[number];

/** Validated shape of the "add album" form. */
export const newAlbumSchema = z
  .object({
    seriesTitle: z.string().trim().min(1, "Reeks is verplicht"),
    /** Empty means "no title": the album is known by series and number. */
    title: z
      .string()
      .optional()
      .transform((v) => v?.trim() ?? ""),
    number: wholeNumber("Nummer"),
    publisher: optionalText,
    year: wholeNumber("Jaar", { min: 1900, max: () => new Date().getFullYear() + 1 }),
    isbn: z
      .string()
      .optional()
      .transform((v, ctx) => {
        const t = v?.trim() ?? "";
        if (t.length === 0) return null;
        const parsed = parseIsbn(t);
        if (!parsed) {
          ctx.addIssue({ code: "custom", message: "Ongeldig ISBN" });
          return z.NEVER;
        }
        return parsed;
      }),
    language: z.enum(["nl", "fr", "en"]).default("nl"),
    format: z.enum(["softcover", "hardcover", "digital"]).default("softcover"),
    readStatus: z.enum(READ_STATUSES).default("unread"),
    /** "yes" creates a copy; "no" records the album as wanted. */
    owned: z.enum(["yes", "no"]).default("yes"),
    kind: z.enum(["physical", "digital"]).default("physical"),
    location: optionalText,
    notes: optionalText,
    coverFile: z.string().nullable().optional().default(null),
    writers: nameList,
    artists: nameList,
    genres: nameList,
    collection: optionalText,
    collectionNumber: wholeNumber("Collectienummer"),
  })
  .superRefine((album, ctx) => {
    if (album.title === "" && album.number === null) {
      ctx.addIssue({ code: "custom", path: ["title"], message: "Titel of nummer is verplicht" });
    }
  });

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type NewAlbumInput = z.input<typeof newAlbumSchema>;
export type NewAlbum = z.output<typeof newAlbumSchema>;

/**
 * Creates the series (when it does not exist yet), the album, one edition
 * and, when owned, one copy, in a single transaction. Returns the album slug.
 */
export function createAlbum(db: Db, input: NewAlbum): { albumId: number; slug: string } {
  return db.transaction((tx) => {
    const seriesRow = findOrCreateSeries(tx, input.seriesTitle);
    // Series, number and title can all slugify to nothing ("???", "!!!").
    // Such an album gets a temporary slug and then one built from its id.
    const slugBase = albumSlugBase(seriesRow.slug, input.number, input.title);
    let albumSlug = slugBase === "" ? `tmp-${crypto.randomUUID()}` : uniqueAlbumSlug(tx, slugBase);
    const albumRow = tx
      .insert(albums)
      .values({
        seriesId: seriesRow.id,
        title: input.title,
        number: input.number,
        slug: albumSlug,
        readStatus: input.readStatus,
      })
      .returning()
      .get();
    if (slugBase === "") {
      albumSlug = uniqueAlbumSlug(tx, `album-${albumRow.id}`);
      tx.update(albums).set({ slug: albumSlug }).where(eq(albums.id, albumRow.id)).run();
    }

    const editionRow = tx
      .insert(editions)
      .values({
        albumId: albumRow.id,
        publisher: input.publisher,
        year: input.year,
        isbn: input.isbn,
        language: input.language,
        format: input.format,
        coverFile: input.coverFile,
        collection: input.collection,
        collectionNumber: input.collectionNumber,
      })
      .returning()
      .get();

    replaceMakers(tx, albumRow.id, input);

    if (input.owned === "yes") {
      tx.insert(copies)
        .values({ editionId: editionRow.id, kind: input.kind, location: input.location, notes: input.notes })
        .run();
    }

    return { albumId: albumRow.id, slug: albumSlug };
  });
}

/** Replaces the album's writers, artists and genres with the given lists. */
function replaceMakers(db: Tx, albumId: number, input: Pick<NewAlbum, "writers" | "artists" | "genres">) {
  db.delete(albumPeople).where(eq(albumPeople.albumId, albumId)).run();
  db.delete(albumGenres).where(eq(albumGenres.albumId, albumId)).run();
  for (const role of ["writer", "artist"] as const) {
    const names = role === "writer" ? input.writers : input.artists;
    names.forEach((name, position) => {
      const personId = findOrCreateByName(db, people, name);
      db.insert(albumPeople).values({ albumId, personId, role, position }).onConflictDoNothing().run();
    });
  }
  for (const name of input.genres) {
    const genreId = findOrCreateByName(db, genres, name);
    db.insert(albumGenres).values({ albumId, genreId }).onConflictDoNothing().run();
  }
}

/** Finds a person or genre by slug, or creates it with this spelling. */
function findOrCreateByName(db: Tx, table: typeof people | typeof genres, name: string): number {
  const slug = slugify(name);
  const found = db.select({ id: table.id }).from(table).where(eq(table.slug, slug)).get();
  return found?.id ?? db.insert(table).values({ name, slug }).returning({ id: table.id }).get().id;
}

/** Removes people and genres that no album refers to any more. */
function deleteUnusedPeopleAndGenres(db: Tx) {
  db.delete(people)
    .where(notExists(db.select({ id: albumPeople.personId }).from(albumPeople).where(eq(albumPeople.personId, people.id))))
    .run();
  db.delete(genres)
    .where(notExists(db.select({ id: albumGenres.genreId }).from(albumGenres).where(eq(albumGenres.genreId, genres.id))))
    .run();
}

function findOrCreateSeries(db: Tx, title: string): Series {
  const slug = slugify(title);
  return (
    db.select().from(series).where(eq(series.slug, slug)).get() ??
    db.insert(series).values({ title, slug }).returning().get()
  );
}

function albumSlugBase(seriesSlug: string, number: number | null, title: string): string {
  return [seriesSlug, number !== null ? String(number) : null, slugify(title)].filter(Boolean).join("-");
}

function uniqueAlbumSlug(db: Tx, base: string) {
  let candidate = base;
  for (let i = 2; db.select({ id: albums.id }).from(albums).where(eq(albums.slug, candidate)).get(); i++) {
    candidate = `${base}-${i}`;
  }
  return candidate;
}

export type ShelfAlbum = {
  id: number;
  slug: string;
  title: string;
  number: number | null;
  seriesTitle: string;
  seriesSlug: string;
  publisher: string | null;
  year: number | null;
  coverFile: string | null;
  readStatus: ReadStatus;
  owned: boolean;
  createdAt: Date;
};

export type ShelfFilters = {
  /** Text query across series, title, publisher, ISBN, writers and artists. */
  q?: string;
  owned?: "yes" | "no";
  readStatus?: ReadStatus;
  /** "series" (default): as on the bookcase. "added": most recently added first. */
  sort?: ShelfSort;
  /** Only the albums of this series. */
  seriesId?: number;
};

export const SHELF_SORTS = ["series", "added"] as const;
export type ShelfSort = (typeof SHELF_SORTS)[number];

/** Lists albums for the shelf, narrowed by the given filters and sorted as asked. */
export function listAlbums(db: Db, filters: ShelfFilters | string = {}): ShelfAlbum[] {
  const f = typeof filters === "string" ? { q: filters } : filters;
  const q = f.q?.trim() ?? "";
  const pattern = likePattern(q);

  /** Compares a column to the query with both sides folded, wildcards escaped. */
  const matches = (column: SQLiteColumn) => sql`unaccent(${column}) like ${pattern} escape '\\'`;

  // An ISBN is stored without separators; the one printed on the album has them.
  const isbn = isbnFragment(q);

  const hasCopy = exists(db.select({ id: copies.id }).from(copies).where(eq(copies.editionId, editions.id)));

  const conditions = [
    q.length > 0
      ? or(
          matches(series.title),
          matches(albums.title),
          matches(editions.publisher),
          matches(editions.isbn),
          isbn ? like(editions.isbn, `%${isbn}%`) : undefined,
          exists(
            db
              .select({ id: albumPeople.personId })
              .from(albumPeople)
              .innerJoin(people, eq(people.id, albumPeople.personId))
              .where(and(eq(albumPeople.albumId, albums.id), matches(people.name))),
          ),
        )
      : undefined,
    f.owned === "yes" ? hasCopy : f.owned === "no" ? not(hasCopy) : undefined,
    f.readStatus ? eq(albums.readStatus, f.readStatus) : undefined,
    f.seriesId !== undefined ? eq(albums.seriesId, f.seriesId) : undefined,
  ].filter((c) => c !== undefined);

  return db
    .select({
      id: albums.id,
      slug: albums.slug,
      title: albums.title,
      number: albums.number,
      seriesTitle: series.title,
      seriesSlug: series.slug,
      publisher: editions.publisher,
      year: editions.year,
      coverFile: editions.coverFile,
      readStatus: albums.readStatus,
      owned: sql<number>`${hasCopy}`.mapWith(Boolean),
      createdAt: albums.createdAt,
    })
    .from(albums)
    .innerJoin(series, eq(series.id, albums.seriesId))
    .innerJoin(editions, eq(editions.albumId, albums.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(albums.id)
    .orderBy(
      ...(f.sort === "added"
        ? [desc(albums.createdAt), desc(albums.id)]
        : [
            sql`unaccent(${series.title})`,
            sql`${albums.number} is null`,
            asc(albums.number),
            sql`unaccent(${albums.title})`,
            asc(albums.id),
          ]),
    )
    .all();
}

export type AlbumDetail = {
  album: Album;
  series: Series;
  edition: Edition;
  /** null when the album is wanted rather than owned. */
  copy: Copy | null;
  writers: string[];
  artists: string[];
  /** Sorted by name. */
  genres: string[];
};

/** Full record for one album by slug, or null when it does not exist. */
export function getAlbum(db: Db, slug: string): AlbumDetail | null {
  const row = db
    .select({ album: albums, series, edition: editions, copy: copies })
    .from(albums)
    .innerJoin(series, eq(series.id, albums.seriesId))
    .innerJoin(editions, eq(editions.albumId, albums.id))
    .leftJoin(copies, eq(copies.editionId, editions.id))
    .where(eq(albums.slug, slug))
    .orderBy(copies.id)
    .get();
  if (!row) return null;

  const makers = db
    .select({ name: people.name, role: albumPeople.role })
    .from(albumPeople)
    .innerJoin(people, eq(people.id, albumPeople.personId))
    .where(eq(albumPeople.albumId, row.album.id))
    .orderBy(asc(albumPeople.position))
    .all();
  const genreNames = db
    .select({ name: genres.name })
    .from(albumGenres)
    .innerJoin(genres, eq(genres.id, albumGenres.genreId))
    .where(eq(albumGenres.albumId, row.album.id))
    .orderBy(asc(genres.name))
    .all();

  return {
    ...row,
    writers: makers.filter((m) => m.role === "writer").map((m) => m.name),
    artists: makers.filter((m) => m.role === "artist").map((m) => m.name),
    genres: genreNames.map((g) => g.name),
  };
}

/**
 * Updates an existing album, its edition and its copy. Moving the album to a
 * different series creates that series when needed and removes the old one
 * when it is left empty. Switching `owned` creates or removes the copy. The
 * slug stays stable so links keep working. Returns the previous cover file
 * when the cover changed, so the caller can delete it from disk.
 */
export function updateAlbum(db: Db, albumId: number, input: NewAlbum): { previousCover: string | null } {
  return db.transaction((tx) => {
    const current = tx.select().from(albums).where(eq(albums.id, albumId)).get();
    if (!current) throw new Error(`Album ${albumId} not found`);

    const seriesRow = findOrCreateSeries(tx, input.seriesTitle);
    tx.update(albums)
      .set({ seriesId: seriesRow.id, title: input.title, number: input.number, readStatus: input.readStatus })
      .where(eq(albums.id, albumId))
      .run();
    if (seriesRow.id !== current.seriesId) deleteSeriesIfEmpty(tx, current.seriesId);

    const edition = tx.select().from(editions).where(eq(editions.albumId, albumId)).get();
    if (!edition) throw new Error(`Album ${albumId} has no edition`);

    const coverChanged = input.coverFile !== null && input.coverFile !== edition.coverFile;
    tx.update(editions)
      .set({
        publisher: input.publisher,
        year: input.year,
        isbn: input.isbn,
        language: input.language,
        format: input.format,
        coverFile: coverChanged ? input.coverFile : edition.coverFile,
        collection: input.collection,
        collectionNumber: input.collectionNumber,
      })
      .where(eq(editions.id, edition.id))
      .run();

    const copy = tx.select().from(copies).where(eq(copies.editionId, edition.id)).get();
    if (input.owned === "no") {
      if (copy) tx.delete(copies).where(eq(copies.editionId, edition.id)).run();
    } else {
      const copyValues = { kind: input.kind, location: input.location, notes: input.notes };
      if (copy) tx.update(copies).set(copyValues).where(eq(copies.id, copy.id)).run();
      else tx.insert(copies).values({ editionId: edition.id, ...copyValues }).run();
    }

    replaceMakers(tx, albumId, input);
    deleteUnusedPeopleAndGenres(tx);

    return { previousCover: coverChanged ? edition.coverFile : null };
  });
}

/** Marks the story as unread, reading or read. */
export function setReadStatus(db: Db, albumId: number, readStatus: ReadStatus): void {
  db.update(albums).set({ readStatus }).where(eq(albums.id, albumId)).run();
}

/** Turns a wanted album into an owned one (creates a copy) or back (removes copies). */
export function setOwned(db: Db, albumId: number, owned: boolean): void {
  db.transaction((tx) => {
    const edition = tx.select({ id: editions.id }).from(editions).where(eq(editions.albumId, albumId)).get();
    if (!edition) throw new Error(`Album ${albumId} has no edition`);
    const copy = tx.select({ id: copies.id }).from(copies).where(eq(copies.editionId, edition.id)).get();
    if (owned && !copy) tx.insert(copies).values({ editionId: edition.id }).run();
    if (!owned && copy) tx.delete(copies).where(eq(copies.editionId, edition.id)).run();
  });
}

/**
 * Deletes an album. Editions and copies go with it through cascading foreign
 * keys; an emptied series is removed too. Returns the cover files that are
 * now orphaned so the caller can delete them from disk.
 */
export function deleteAlbum(db: Db, albumId: number): { coverFiles: string[] } {
  return db.transaction((tx) => {
    const current = tx.select().from(albums).where(eq(albums.id, albumId)).get();
    if (!current) return { coverFiles: [] };

    const coverFiles = tx
      .select({ coverFile: editions.coverFile })
      .from(editions)
      .where(and(eq(editions.albumId, albumId), not(isNull(editions.coverFile))))
      .all()
      .map((e) => e.coverFile as string);

    tx.delete(albums).where(eq(albums.id, albumId)).run();
    deleteSeriesIfEmpty(tx, current.seriesId);
    deleteUnusedPeopleAndGenres(tx);

    return { coverFiles };
  });
}

function deleteSeriesIfEmpty(db: Tx, seriesId: number) {
  const remaining = db.select({ id: albums.id }).from(albums).where(eq(albums.seriesId, seriesId)).get();
  if (!remaining) db.delete(series).where(eq(series.id, seriesId)).run();
}
