import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type Db } from "@/db/client";
import { createAlbum, deleteAlbum, getAlbum, listAlbums, newAlbumSchema, setOwned, setReadStatus, updateAlbum } from "./albums";
import { copies, genres, people, series } from "@/db/schema";

let db: Db;

beforeEach(() => {
  db = createDb(":memory:");
});

const rawTexasrakkers = {
  seriesTitle: "Suske en Wiske",
  title: "De Texasrakkers",
  number: "67",
  publisher: "Standaard Uitgeverij",
  year: "1995",
  isbn: "978-90-02-25466-6",
};
const texasrakkers = newAlbumSchema.parse(rawTexasrakkers);

describe("newAlbumSchema", () => {
  it("normalises empty optional fields to null", () => {
    const parsed = newAlbumSchema.parse({ seriesTitle: "A", title: "B", number: "", year: "", isbn: "" });
    expect(parsed.number).toBeNull();
    expect(parsed.year).toBeNull();
    expect(parsed.isbn).toBeNull();
    expect(parsed.language).toBe("nl");
  });

  it("rejects an invalid ISBN with a readable message", () => {
    const result = newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", number: "", year: "", isbn: "123" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["isbn"]);
      expect(result.error.issues[0].message).toBe("Ongeldig ISBN");
    }
  });
});

describe("createAlbum", () => {
  it("creates series, album, edition and copy", () => {
    const { slug } = createAlbum(db, texasrakkers);
    expect(slug).toBe("suske-en-wiske-67-de-texasrakkers");

    const shelf = listAlbums(db);
    expect(shelf).toHaveLength(1);
    expect(shelf[0]).toMatchObject({
      title: "De Texasrakkers",
      number: 67,
      seriesTitle: "Suske en Wiske",
      publisher: "Standaard Uitgeverij",
      year: 1995,
      readStatus: "unread",
    });
  });

  it("reuses an existing series", () => {
    createAlbum(db, texasrakkers);
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "suske en wiske", title: "De Zwarte Madam", number: "1" }));

    const shelf = listAlbums(db);
    expect(shelf).toHaveLength(2);
    expect(new Set(shelf.map((a) => a.seriesTitle))).toEqual(new Set(["Suske en Wiske"]));
  });

  it("makes slugs unique when the same album is added twice", () => {
    const first = createAlbum(db, texasrakkers);
    const second = createAlbum(db, texasrakkers);
    expect(first.slug).toBe("suske-en-wiske-67-de-texasrakkers");
    expect(second.slug).toBe("suske-en-wiske-67-de-texasrakkers-2");
  });
});

describe("listAlbums", () => {
  beforeEach(() => {
    createAlbum(db, texasrakkers);
    createAlbum(
      db,
      newAlbumSchema.parse({
        seriesTitle: "Blake en Mortimer",
        title: "Het Gele Teken",
        number: "6",
        publisher: "Blake en Mortimer Uitgeverij",
      }),
    );
  });

  it("returns everything when the query is empty", () => {
    expect(listAlbums(db, "")).toHaveLength(2);
  });

  it("searches across series, title, publisher and isbn", () => {
    expect(listAlbums(db, "wiske").map((a) => a.title)).toEqual(["De Texasrakkers"]);
    expect(listAlbums(db, "gele").map((a) => a.title)).toEqual(["Het Gele Teken"]);
    expect(listAlbums(db, "standaard").map((a) => a.title)).toEqual(["De Texasrakkers"]);
    expect(listAlbums(db, "9789002254666").map((a) => a.title)).toEqual(["De Texasrakkers"]);
    expect(listAlbums(db, "kuifje")).toHaveLength(0);
  });
});

describe("listAlbums sort order", () => {
  const add = (seriesTitle: string, number: string, title: string) =>
    createAlbum(db, newAlbumSchema.parse({ seriesTitle, number, title }));
  const label = (a: { seriesTitle: string; number: number | null; title: string }) =>
    `${a.seriesTitle} ${a.number ?? "-"} ${a.title}`;

  beforeEach(() => {
    add("Thorgal", "10", "Het verraad van Arachnea");
    add("Zéro Absolu", "1", "Eerste bedrijf");
    add("Thorgal", "", "Kriss van Valnor");
    add("Thorgal", "2", "Het eiland van de bevroren zeeën");
    add("Écho", "1", "Begin");
    add("asterix", "1", "Asterix de Galliër");
  });

  it("sorts by series ignoring case and accents, then by number, unnumbered last", () => {
    expect(listAlbums(db).map(label)).toEqual([
      "asterix 1 Asterix de Galliër",
      "Écho 1 Begin",
      "Thorgal 2 Het eiland van de bevroren zeeën",
      "Thorgal 10 Het verraad van Arachnea",
      "Thorgal - Kriss van Valnor",
      "Zéro Absolu 1 Eerste bedrijf",
    ]);
  });

  it("can list the most recently added first", () => {
    expect(listAlbums(db, { sort: "added" }).map(label).slice(0, 2)).toEqual([
      "asterix 1 Asterix de Galliër",
      "Écho 1 Begin",
    ]);
  });
});

describe("getAlbum", () => {
  it("returns album, series, edition and copy by slug", () => {
    const { slug } = createAlbum(db, texasrakkers);
    const detail = getAlbum(db, slug);
    expect(detail?.series.title).toBe("Suske en Wiske");
    expect(detail?.album.number).toBe(67);
    expect(detail?.edition.isbn).toBe("9789002254666");
    expect(detail?.album.readStatus).toBe("unread");
    expect(detail?.copy).not.toBeNull();
  });

  it("returns null for an unknown slug", () => {
    expect(getAlbum(db, "nope")).toBeNull();
  });
});

describe("updateAlbum", () => {
  it("updates all layers and keeps the slug stable", () => {
    const { albumId, slug } = createAlbum(db, texasrakkers);
    updateAlbum(
      db,
      albumId,
      newAlbumSchema.parse({
        seriesTitle: "Suske en Wiske",
        title: "De Texasrakkers (herdruk)",
        number: "67",
        publisher: "WPG",
        year: "2010",
        isbn: "",
        format: "hardcover",
        readStatus: "read",
        location: "Plank 3",
      }),
    );
    const detail = getAlbum(db, slug);
    expect(detail?.album).toMatchObject({ title: "De Texasrakkers (herdruk)", readStatus: "read" });
    expect(detail?.edition).toMatchObject({ publisher: "WPG", year: 2010, isbn: null, format: "hardcover" });
    expect(detail?.copy).toMatchObject({ location: "Plank 3" });
  });

  it("moves the album to a new series and removes the emptied one", () => {
    const { albumId, slug } = createAlbum(db, texasrakkers);
    updateAlbum(db, albumId, newAlbumSchema.parse({ ...rawTexasrakkers, seriesTitle: "Jommeke" }));
    expect(getAlbum(db, slug)?.series.title).toBe("Jommeke");
    expect(db.select().from(series).all().map((s) => s.title)).toEqual(["Jommeke"]);
  });

  it("keeps the existing cover when none is supplied, and reports the old one when replaced", () => {
    const { albumId, slug } = createAlbum(db, { ...texasrakkers, coverFile: "old.png" });
    expect(updateAlbum(db, albumId, texasrakkers).previousCover).toBeNull();
    expect(getAlbum(db, slug)?.edition.coverFile).toBe("old.png");

    expect(updateAlbum(db, albumId, { ...texasrakkers, coverFile: "new.png" }).previousCover).toBe("old.png");
    expect(getAlbum(db, slug)?.edition.coverFile).toBe("new.png");
  });
});

describe("deleteAlbum", () => {
  it("removes the album with its edition and copy, returns orphaned covers", () => {
    const { albumId, slug } = createAlbum(db, { ...texasrakkers, coverFile: "c.png" });
    expect(deleteAlbum(db, albumId)).toEqual({ coverFiles: ["c.png"] });
    expect(getAlbum(db, slug)).toBeNull();
    expect(listAlbums(db)).toHaveLength(0);
  });

  it("removes the series when it has no albums left, keeps it otherwise", () => {
    const first = createAlbum(db, texasrakkers);
    createAlbum(db, newAlbumSchema.parse({ ...rawTexasrakkers, title: "De Zwarte Madam", number: "1" }));
    deleteAlbum(db, first.albumId);
    expect(db.select().from(series).all()).toHaveLength(1);
    deleteAlbum(db, 2);
    expect(db.select().from(series).all()).toHaveLength(0);
  });

  it("is a no-op for an unknown id", () => {
    expect(deleteAlbum(db, 999)).toEqual({ coverFiles: [] });
  });
});

describe("ownership", () => {
  it("creates no copy for a wanted album, and reports it on the shelf", () => {
    const { slug } = createAlbum(db, newAlbumSchema.parse({ ...rawTexasrakkers, owned: "no" }));
    expect(getAlbum(db, slug)?.copy).toBeNull();
    expect(listAlbums(db)[0].owned).toBe(false);
  });

  it("switches between owned and wanted through updateAlbum", () => {
    const { albumId, slug } = createAlbum(db, texasrakkers);
    updateAlbum(db, albumId, { ...texasrakkers, owned: "no" });
    expect(getAlbum(db, slug)?.copy).toBeNull();
    updateAlbum(db, albumId, { ...texasrakkers, location: "Plank 9" });
    expect(getAlbum(db, slug)?.copy).toMatchObject({ location: "Plank 9" });
  });

  it("setOwned creates or removes the copy and is idempotent", () => {
    const { albumId, slug } = createAlbum(db, newAlbumSchema.parse({ ...rawTexasrakkers, owned: "no" }));
    setOwned(db, albumId, true);
    setOwned(db, albumId, true);
    expect(getAlbum(db, slug)?.copy).not.toBeNull();
    expect(db.select().from(copies).all()).toHaveLength(1);
    setOwned(db, albumId, false);
    expect(getAlbum(db, slug)?.copy).toBeNull();
  });

  it("setReadStatus updates the album", () => {
    const { albumId, slug } = createAlbum(db, texasrakkers);
    setReadStatus(db, albumId, "reading");
    expect(getAlbum(db, slug)?.album.readStatus).toBe("reading");
    expect(listAlbums(db)[0].readStatus).toBe("reading");
  });
});

describe("listAlbums filters", () => {
  beforeEach(() => {
    createAlbum(db, newAlbumSchema.parse({ ...rawTexasrakkers, readStatus: "read" }));
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Suske en Wiske", title: "De Zwarte Madam", number: "140", owned: "no" }));
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Kuifje", title: "De Blauwe Lotus", readStatus: "reading" }));
  });

  it("filters on owned", () => {
    expect(listAlbums(db, { owned: "yes" }).map((a) => a.title).sort()).toEqual(["De Blauwe Lotus", "De Texasrakkers"]);
    expect(listAlbums(db, { owned: "no" }).map((a) => a.title)).toEqual(["De Zwarte Madam"]);
  });

  it("filters on read status", () => {
    expect(listAlbums(db, { readStatus: "read" }).map((a) => a.title)).toEqual(["De Texasrakkers"]);
    expect(listAlbums(db, { readStatus: "unread" }).map((a) => a.title)).toEqual(["De Zwarte Madam"]);
  });

  it("combines filters with the text query", () => {
    expect(listAlbums(db, { q: "wiske", owned: "yes" }).map((a) => a.title)).toEqual(["De Texasrakkers"]);
    expect(listAlbums(db, { q: "wiske", readStatus: "reading" })).toHaveLength(0);
  });
});

describe("optional title and maker lists", () => {
  it("accepts an album with a number but no title", () => {
    const p = newAlbumSchema.parse({ seriesTitle: "De Blauwbloezen", number: "32" });
    expect(p.title).toBe("");
    expect(p.writers).toEqual([]);
  });

  it("requires a title or a number", () => {
    const r = newAlbumSchema.safeParse({ seriesTitle: "X", title: "", number: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues).toContainEqual(
        expect.objectContaining({ path: ["title"], message: "Titel of nummer is verplicht" }),
      );
    }
  });

  it("cleans comma lists", () => {
    const p = newAlbumSchema.parse({ seriesTitle: "A", title: "B", writers: "Goscinny, , goscinny ,Uderzo," });
    expect(p.writers).toEqual(["Goscinny", "Uderzo"]);
  });

  it("accepts lists as arrays", () => {
    expect(newAlbumSchema.parse({ seriesTitle: "A", title: "B", genres: ["Humor", " Avontuur "] }).genres).toEqual([
      "Humor",
      "Avontuur",
    ]);
  });

  it("parses collection and collection number", () => {
    const p = newAlbumSchema.parse({ seriesTitle: "A", title: "B", collection: " Collectie 500 ", collectionNumber: "18" });
    expect([p.collection, p.collectionNumber]).toEqual(["Collectie 500", 18]);
  });

  it("slugs an untitled album from series and number", () => {
    const { slug } = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "De Blauwbloezen", number: "32" }));
    expect(slug).toBe("de-blauwbloezen-32");
  });
});

describe("writers, artists and genres", () => {
  const asterix = newAlbumSchema.parse({
    seriesTitle: "Asterix",
    number: "15",
    title: "De Intrigant",
    writers: "René Goscinny",
    artists: "Albert Uderzo",
    genres: "Humor, Avontuur",
    publisher: "Hachette",
  });

  it("stores and reads people and genres", () => {
    const { slug } = createAlbum(db, asterix);
    const d = getAlbum(db, slug)!;
    expect([d.writers, d.artists, d.genres]).toEqual([["René Goscinny"], ["Albert Uderzo"], ["Avontuur", "Humor"]]);
  });

  it("keeps the order of several writers", () => {
    const { slug } = createAlbum(db, { ...asterix, writers: ["Yann", "Didier Tarquin", "Arleston"] });
    expect(getAlbum(db, slug)!.writers).toEqual(["Yann", "Didier Tarquin", "Arleston"]);
  });

  it("uses one person row for writer and artist", () => {
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Kuifje", title: "De Blauwe Lotus", writers: "Hergé", artists: "Hergé" }));
    expect(db.select().from(people).all()).toHaveLength(1);
  });

  it("reuses people across albums regardless of accents and case", () => {
    createAlbum(db, asterix);
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Asterix", number: "16", title: "Asterix in Helvetia", writers: "rene goscinny" }));
    // René Goscinny (both albums) and Albert Uderzo (artist on both).
    expect(db.select().from(people).all().map((p) => p.name).sort()).toEqual(["Albert Uderzo", "René Goscinny"]);
  });

  it("removes orphaned people and genres when an edit clears them", () => {
    const { albumId } = createAlbum(db, asterix);
    updateAlbum(db, albumId, { ...asterix, writers: [], artists: [], genres: [] });
    expect(db.select().from(people).all()).toEqual([]);
    expect(db.select().from(genres).all()).toEqual([]);
  });

  it("replaces the makers on edit", () => {
    const { albumId, slug } = createAlbum(db, asterix);
    updateAlbum(db, albumId, { ...asterix, artists: ["Didier Conrad"] });
    expect(getAlbum(db, slug)!.artists).toEqual(["Didier Conrad"]);
    expect(db.select().from(people).all().map((p) => p.name).sort()).toEqual(["Didier Conrad", "René Goscinny"]);
  });

  it("removes orphaned people and genres on delete", () => {
    const { albumId } = createAlbum(db, asterix);
    deleteAlbum(db, albumId);
    expect(db.select().from(people).all()).toEqual([]);
    expect(db.select().from(genres).all()).toEqual([]);
  });

  it("stores the collection on the edition", () => {
    const { slug } = createAlbum(db, { ...asterix, collection: "Collectie 500", collectionNumber: 18 });
    expect(getAlbum(db, slug)!.edition).toMatchObject({ collection: "Collectie 500", collectionNumber: 18 });
  });

  it("updates the collection on the edition", () => {
    const { albumId, slug } = createAlbum(db, asterix);
    updateAlbum(db, albumId, { ...asterix, collection: "Collectie 500", collectionNumber: 3 });
    expect(getAlbum(db, slug)!.edition).toMatchObject({ collection: "Collectie 500", collectionNumber: 3 });
  });
});

describe("search on makers", () => {
  const asterix = newAlbumSchema.parse({
    seriesTitle: "Asterix",
    number: "15",
    title: "De Intrigant",
    writers: "René Goscinny",
    artists: "Albert Uderzo",
  });

  it("finds albums by writer or artist, ignoring accents", () => {
    createAlbum(db, asterix);
    expect(listAlbums(db, "uderzo").map((a) => a.title)).toEqual(["De Intrigant"]);
    expect(listAlbums(db, "rene goscinny")).toHaveLength(1);
  });

  it("does not match people of other albums", () => {
    createAlbum(db, asterix);
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Kuifje", title: "De Blauwe Lotus", writers: "Hergé" }));
    expect(listAlbums(db, "herge").map((a) => a.title)).toEqual(["De Blauwe Lotus"]);
  });

  it("lists an album once when several makers match", () => {
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Kuifje", title: "De Blauwe Lotus", writers: "Hergé", artists: "Hergé" }));
    expect(listAlbums(db, "herge")).toHaveLength(1);
  });
});

describe("Dutch validation messages", () => {
  const msg = (input: object, field: string) => {
    const r = newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", ...input });
    return r.success ? null : r.error.issues.find((i) => i.path[0] === field)?.message;
  };

  it("explains a number that is not a whole number", () => {
    expect(msg({ number: "abc" }, "number")).toBe("Nummer moet een geheel getal zijn");
    expect(msg({ number: "1.5" }, "number")).toBe("Nummer moet een geheel getal zijn");
  });
  it("explains a negative number", () => {
    expect(msg({ number: "-1" }, "number")).toBe("Nummer kan niet negatief zijn");
  });
  it("explains a year that is not a whole number", () => {
    expect(msg({ year: "abc" }, "year")).toBe("Jaar moet een geheel getal zijn");
  });
  it("explains a year out of range", () => {
    expect(msg({ year: "1890" }, "year")).toBe(`Jaar moet tussen 1900 en ${new Date().getFullYear() + 1} liggen`);
  });
  it("explains a collection number that is not a whole number", () => {
    expect(msg({ collectionNumber: "x" }, "collectionNumber")).toBe("Collectienummer moet een geheel getal zijn");
  });
});

describe("year bound", () => {
  afterEach(() => vi.useRealTimers());

  it("accepts next year's albums after the new year, without a restart", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-02"));
    expect(newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", year: "2028" }).success).toBe(true);
  });

  it("names the moving bound in the message", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-02"));
    const r = newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", year: "2029" });
    expect(r.success ? null : r.error.issues[0].message).toBe("Jaar moet tussen 1900 en 2028 liggen");
  });
});

describe("empty slug", () => {
  it("gives an album without slug-able text a reachable slug", () => {
    const { slug, albumId } = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "???", title: "!!!" }));
    expect(slug).toBe(`album-${albumId}`);
    expect(getAlbum(db, slug)?.album.id).toBe(albumId);
  });

  it("gives a second such album its own slug", () => {
    const first = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "???", title: "!!!" }));
    const second = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "???", title: "!!!" }));
    expect(second.slug).not.toBe(first.slug);
    expect(getAlbum(db, second.slug)?.album.id).toBe(second.albumId);
  });
});
