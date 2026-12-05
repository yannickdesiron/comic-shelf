import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Domain model, kept deliberately small:
 *
 *   series  1 ─── n  albums  1 ─── n  editions  1 ─── n  copies
 *
 * - A *series* is a comic series ("Suske en Wiske", "Blake en Mortimer").
 * - An *album* is a story in that series, usually numbered.
 * - An *edition* is one specific printing of an album (publisher, year, ISBN, cover).
 * - A *copy* is the thing you actually own: a physical book or a digital file.
 *   An album without copies is one you want but do not have yet.
 *
 * Alongside that chain, an album links to *people* (as writer or artist, in
 * order) and to *genres*. Both belong to the story, not to a printing. A
 * publisher's numbered collection ("Collectie 500") belongs to the edition.
 */

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
};

export const series = sqliteTable(
  "series",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    ...timestamps,
  },
  (t) => [index("series_title_idx").on(t.title)],
);

export const albums = sqliteTable(
  "albums",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seriesId: integer("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    number: integer("number"),
    slug: text("slug").notNull().unique(),
    /** Whether you have read this story. Independent of owning a copy. */
    readStatus: text("read_status", { enum: ["unread", "reading", "read"] })
      .notNull()
      .default("unread"),
    ...timestamps,
  },
  (t) => [index("albums_series_idx").on(t.seriesId), index("albums_title_idx").on(t.title)],
);

export const editions = sqliteTable(
  "editions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    albumId: integer("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    publisher: text("publisher"),
    year: integer("year"),
    isbn: text("isbn"),
    language: text("language", { enum: ["nl", "fr", "en"] }).notNull().default("nl"),
    format: text("format", { enum: ["softcover", "hardcover", "digital"] })
      .notNull()
      .default("softcover"),
    coverFile: text("cover_file"),
    /** A publisher's numbered collection this printing belongs to, e.g. "Collectie 500". */
    collection: text("collection"),
    collectionNumber: integer("collection_number"),
    ...timestamps,
  },
  (t) => [index("editions_album_idx").on(t.albumId), index("editions_isbn_idx").on(t.isbn)],
);

export const copies = sqliteTable(
  "copies",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    editionId: integer("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["physical", "digital"] }).notNull().default("physical"),
    location: text("location"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("copies_edition_idx").on(t.editionId)],
);

export const people = sqliteTable("people", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ...timestamps,
});

/** Who made an album. One person can be both writer and artist of the same album. */
export const albumPeople = sqliteTable(
  "album_people",
  {
    albumId: integer("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["writer", "artist"] }).notNull(),
    /** Order in which the names are shown, per role. */
    position: integer("position").notNull(),
  },
  (t) => [
    uniqueIndex("album_people_unique").on(t.albumId, t.personId, t.role),
    index("album_people_person_idx").on(t.personId),
  ],
);

export const genres = sqliteTable("genres", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ...timestamps,
});

export const albumGenres = sqliteTable(
  "album_genres",
  {
    albumId: integer("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    genreId: integer("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("album_genres_unique").on(t.albumId, t.genreId), index("album_genres_genre_idx").on(t.genreId)],
);

export type Series = typeof series.$inferSelect;
export type Album = typeof albums.$inferSelect;
export type Edition = typeof editions.$inferSelect;
export type Copy = typeof copies.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Genre = typeof genres.$inferSelect;
