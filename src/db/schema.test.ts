import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { createDb } from "./client";
import { albumGenres, albumPeople, albums, editions, genres, people, series } from "./schema";

describe("schema", () => {
  it("links people and genres to an album and cascades on delete", () => {
    const db = createDb(":memory:");
    const s = db.insert(series).values({ title: "Asterix", slug: "asterix" }).returning().get();
    const a = db.insert(albums).values({ seriesId: s.id, title: "", number: 15, slug: "asterix-15" }).returning().get();
    const p = db.insert(people).values({ name: "René Goscinny", slug: "rene-goscinny" }).returning().get();
    const g = db.insert(genres).values({ name: "Humor", slug: "humor" }).returning().get();
    db.insert(albumPeople).values({ albumId: a.id, personId: p.id, role: "writer", position: 0 }).run();
    db.insert(albumGenres).values({ albumId: a.id, genreId: g.id }).run();
    db.insert(editions).values({ albumId: a.id, collection: "Collectie 500", collectionNumber: 18 }).run();

    db.delete(albums).where(eq(albums.id, a.id)).run();
    expect(db.select().from(albumPeople).all()).toEqual([]);
    expect(db.select().from(albumGenres).all()).toEqual([]);
  });

  it("allows the same person as writer and artist, but not twice in one role", () => {
    const db = createDb(":memory:");
    const s = db.insert(series).values({ title: "Kuifje", slug: "kuifje" }).returning().get();
    const a = db.insert(albums).values({ seriesId: s.id, title: "De Blauwe Lotus", slug: "kuifje-lotus" }).returning().get();
    const p = db.insert(people).values({ name: "Hergé", slug: "herge" }).returning().get();
    db.insert(albumPeople).values({ albumId: a.id, personId: p.id, role: "writer", position: 0 }).run();
    db.insert(albumPeople).values({ albumId: a.id, personId: p.id, role: "artist", position: 0 }).run();
    expect(() =>
      db.insert(albumPeople).values({ albumId: a.id, personId: p.id, role: "writer", position: 1 }).run(),
    ).toThrow();
  });
});
