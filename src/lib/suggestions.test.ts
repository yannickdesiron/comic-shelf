import { beforeEach, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/db/client";
import { createAlbum, newAlbumSchema } from "./albums";
import { formSuggestions } from "./suggestions";

let db: Db;

beforeEach(() => {
  db = createDb(":memory:");
});

describe("formSuggestions", () => {
  it("is empty for an empty collection", () => {
    expect(formSuggestions(db)).toEqual({ series: [], publishers: [], people: [], collections: [] });
  });

  it("lists what is already in the app once each, sorted ignoring case and accents", () => {
    createAlbum(
      db,
      newAlbumSchema.parse({
        seriesTitle: "Thorgal",
        number: "1",
        title: "A",
        publisher: "Le Lombard",
        writers: "Jean Van Hamme",
        artists: "Grzegorz Rosinski",
        collection: "Collectie 500",
      }),
    );
    createAlbum(
      db,
      newAlbumSchema.parse({ seriesTitle: "Écho", number: "1", title: "B", publisher: "Dupuis", writers: "Émile Bravo" }),
    );
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Thorgal", number: "2", title: "C", publisher: "Le Lombard" }));

    expect(formSuggestions(db)).toEqual({
      series: ["Écho", "Thorgal"],
      publishers: ["Dupuis", "Le Lombard"],
      people: ["Émile Bravo", "Grzegorz Rosinski", "Jean Van Hamme"],
      collections: ["Collectie 500"],
    });
  });
});
