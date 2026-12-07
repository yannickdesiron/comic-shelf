import { beforeEach, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/db/client";
import { createAlbum, newAlbumSchema } from "./albums";
import { compressRanges, getSeries, listSeries, missingNumbers } from "./series";

let db: Db;

beforeEach(() => {
  db = createDb(":memory:");
});

const add = (seriesTitle: string, number: string, title: string, owned = true) =>
  createAlbum(db, newAlbumSchema.parse({ seriesTitle, number, title, owned: owned ? "yes" : "no" }));

describe("missingNumbers", () => {
  it("lists the numbers from 1 to the highest one that have no album", () => {
    expect(missingNumbers([5, 1, 2, null, 7])).toEqual([3, 4, 6]);
  });

  it("is empty without numbered albums", () => {
    expect(missingNumbers([null, null])).toEqual([]);
    expect(missingNumbers([])).toEqual([]);
  });

  it("ignores a number 0 and duplicates", () => {
    expect(missingNumbers([0, 2, 2])).toEqual([1]);
  });
});

describe("compressRanges", () => {
  it("joins runs of three or more into a range", () => {
    expect(compressRanges([4, 11, 12, 13, 14, 20])).toBe("4, 11–14, 20");
  });

  it("keeps a pair as two numbers", () => {
    expect(compressRanges([1, 2, 5])).toBe("1, 2, 5");
  });

  it("sorts and deduplicates first", () => {
    expect(compressRanges([3, 1, 2, 2])).toBe("1–3");
  });

  it("is empty for no numbers", () => {
    expect(compressRanges([])).toBe("");
  });
});

describe("getSeries", () => {
  it("returns the albums in number order with the gaps between them", () => {
    add("Thorgal", "3", "Drie grijsaards");
    add("Thorgal", "1", "De ijskoningin");
    add("Thorgal", "5", "Het zwarte galei", false);
    add("Thorgal", "", "Kriss van Valnor");
    add("Asterix", "2", "Ander");
    const detail = getSeries(db, "thorgal");

    expect(detail?.series.title).toBe("Thorgal");
    expect(
      detail?.slots.map((s) => (s.kind === "gap" ? `gat ${s.number}` : `${s.album.number ?? "-"} ${s.album.title}`)),
    ).toEqual(["1 De ijskoningin", "gat 2", "3 Drie grijsaards", "gat 4", "5 Het zwarte galei", "- Kriss van Valnor"]);
    expect(detail).toMatchObject({ owned: 3, wanted: 1, gaps: [2, 4] });
  });

  it("lists what you still need: wanted albums and gaps together", () => {
    add("Thorgal", "1", "A");
    add("Thorgal", "3", "C", false);
    add("Thorgal", "6", "F");
    expect(getSeries(db, "thorgal")?.stillNeeded).toEqual([2, 3, 4, 5]);
  });

  it("returns null for an unknown series", () => {
    expect(getSeries(db, "nope")).toBeNull();
  });
});

describe("listSeries", () => {
  it("lists every series with its counts, sorted ignoring case and accents", () => {
    add("Zéro Absolu", "1", "A");
    add("thorgal", "1", "A");
    add("Thorgal", "4", "D", false);
    add("Écho", "2", "B");

    expect(listSeries(db)).toEqual([
      { slug: "echo", title: "Écho", owned: 1, wanted: 0, highestNumber: 2, gaps: 1 },
      { slug: "thorgal", title: "thorgal", owned: 1, wanted: 1, highestNumber: 4, gaps: 2 },
      { slug: "zero-absolu", title: "Zéro Absolu", owned: 1, wanted: 0, highestNumber: 1, gaps: 0 },
    ]);
  });
});
