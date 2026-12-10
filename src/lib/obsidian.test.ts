import { beforeEach, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/db/client";
import { createAlbum, listAlbums, newAlbumSchema } from "./albums";
import { parseStripNote, planVaultImport, unwrapLink, writeVaultImport } from "./obsidian";

const asterix = `---
type: strip
reeks: "[[Asterix]]"
nummer: 15
titel: "De Intrigant"
auteurs:
  - "[[René Goscinny]]"
tekenaars:
  - "[[Albert Uderzo]]"
genres:
  - "[[Genres/Humor]]"
  - "[[Avontuur]]"
taal: Nederlands
uitgever: "[[Hachette]]"
bezit: true
gelezen: false
wishlist: false
score:
---

# Asterix 15 - De Intrigant
`;

describe("parseStripNote", () => {
  it("maps a full note", () => {
    expect(parseStripNote(asterix)).toEqual({
      ok: true,
      ignored: [],
      input: expect.objectContaining({
        seriesTitle: "Asterix",
        number: "15",
        title: "De Intrigant",
        writers: ["René Goscinny"],
        artists: ["Albert Uderzo"],
        genres: ["Humor", "Avontuur"],
        publisher: "Hachette",
        language: "nl",
        owned: "yes",
        readStatus: "unread",
      }),
    });
  });

  it("treats 'Album <nummer>' as no title, but keeps other 'Album N' titles", () => {
    expect(parseStripNote(asterix.replace('"De Intrigant"', '"Album 15"'))).toMatchObject({ input: { title: "" } });
    expect(parseStripNote(asterix.replace('"De Intrigant"', '"Album 3"'))).toMatchObject({ input: { title: "Album 3" } });
  });

  it("treats a missing title as no title", () => {
    expect(parseStripNote(asterix.replace('titel: "De Intrigant"\n', ""))).toMatchObject({ input: { title: "" } });
  });

  it("reads collection fields and a not-owned, read note", () => {
    const r = parseStripNote(
      asterix
        .replace("bezit: true", 'bezit: false\ncollectie: "[[Collectie 500]]"\ncollectienummer: 18')
        .replace("gelezen: false", "gelezen: true"),
    );
    expect(r).toMatchObject({ input: { owned: "no", readStatus: "read", collection: "Collectie 500", collectionNumber: "18" } });
  });

  it("maps the other languages and passes unknown ones through", () => {
    expect(parseStripNote(asterix.replace("taal: Nederlands", "taal: frans"))).toMatchObject({ input: { language: "fr" } });
    expect(parseStripNote(asterix.replace("taal: Nederlands", "taal: Duits"))).toMatchObject({ input: { language: "Duits" } });
  });

  it("leaves the language to the default when the note has none", () => {
    const r = parseStripNote(asterix.replace("taal: Nederlands\n", ""));
    expect(r.ok && r.input.language).toBeUndefined();
  });

  it("reports a filled score and notes as ignored", () => {
    const r = parseStripNote(asterix.replace("score:", "score: 8") + "\n## Notities\nGekocht op de beurs\n");
    expect(r).toMatchObject({ ok: true, ignored: ["score", "notities"] });
  });

  it("does not report an empty notes section", () => {
    expect(parseStripNote(asterix + "\n## Notities\n\n")).toMatchObject({ ok: true, ignored: [] });
  });

  it("rejects notes that are not strips", () => {
    expect(parseStripNote("# geen frontmatter")).toEqual({ ok: false, reason: "Geen frontmatter" });
    expect(parseStripNote("---\ntype: reeks\n---\n")).toEqual({ ok: false, reason: "Geen strip (type: reeks)" });
  });
});

describe("unwrapLink", () => {
  it("returns the alias of a link", () => {
    expect(unwrapLink('"[[Genres/Humor|Grappig]]"')).toBe("Grappig");
  });
  it("returns the last path segment", () => {
    expect(unwrapLink("[[Genres/Humor]]")).toBe("Humor");
  });
  it("keeps an apostrophe that belongs to the text", () => {
    expect(unwrapLink("'t Is feest")).toBe("'t Is feest");
    expect(unwrapLink("Kuifje en de Picaro's")).toBe("Kuifje en de Picaro's");
  });
  it("strips a matching pair of quotes around the whole value", () => {
    expect(unwrapLink('"[[Asterix]]"')).toBe("Asterix");
    expect(unwrapLink("'Hachette'")).toBe("Hachette");
  });
  it("passes plain text through, trimmed", () => {
    expect(unwrapLink("  Hachette ")).toBe("Hachette");
  });
});

describe("planVaultImport and writeVaultImport", () => {
  let db: Db;
  beforeEach(() => {
    db = createDb(":memory:");
  });

  it("plans new albums and lists new series, people and genres", () => {
    const plan = planVaultImport(db, [{ file: "Asterix 15 - De Intrigant.md", text: asterix }]);
    expect(plan.create).toHaveLength(1);
    expect([plan.newSeries, plan.newPeople, plan.newGenres]).toEqual([
      ["Asterix"],
      ["René Goscinny", "Albert Uderzo"],
      ["Humor", "Avontuur"],
    ]);
  });

  it("does not list people already in the app as new", () => {
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Asterix", number: "1", title: "De Galliër", writers: "Rene Goscinny" }));
    expect(planVaultImport(db, [{ file: "a.md", text: asterix }]).newPeople).toEqual(["Albert Uderzo"]);
  });

  it("skips albums already in the app by series and number, even when the title differs", () => {
    createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Asterix", number: "15" }));
    expect(planVaultImport(db, [{ file: "a.md", text: asterix }]).existing).toEqual(["a.md"]);
  });

  it("reports two notes with the same series and number", () => {
    const plan = planVaultImport(db, [
      { file: "a.md", text: asterix },
      { file: "b.md", text: asterix },
    ]);
    expect(plan.errors.map((e) => e.file)).toEqual(["a.md", "b.md"]);
    expect(plan.errors[0].messages).toEqual(["Dubbel in de vault met b.md"]);
    expect(() => writeVaultImport(db, plan)).toThrow("Het plan bevat fouten");
  });

  it("reports validation errors with the field label", () => {
    const plan = planVaultImport(db, [{ file: "a.md", text: asterix.replace("nummer: 15", "nummer: abc") }]);
    expect(plan.errors).toEqual([{ file: "a.md", messages: [expect.stringMatching(/^Nummer: /)] }]);
  });

  it("skips and reports notes that are not strips, without blocking the write", () => {
    const plan = planVaultImport(db, [
      { file: "x.md", text: "# los" },
      { file: "a.md", text: asterix },
    ]);
    expect(plan.skipped).toEqual([{ file: "x.md", reason: "Geen frontmatter" }]);
    expect(plan.errors).toEqual([]);
    expect(writeVaultImport(db, plan)).toEqual({ created: 1 });
  });

  it("collects ignored fields per file", () => {
    const plan = planVaultImport(db, [{ file: "a.md", text: asterix.replace("score:", "score: 8") }]);
    expect(plan.ignored).toEqual([{ file: "a.md", fields: ["score"] }]);
  });

  it("writes everything and a second run creates nothing", () => {
    const notes = [{ file: "a.md", text: asterix }];
    expect(writeVaultImport(db, planVaultImport(db, notes))).toEqual({ created: 1 });
    const again = planVaultImport(db, notes);
    expect([again.create, again.existing]).toEqual([[], ["a.md"]]);
  });

  it("writes nothing when one album fails", () => {
    const plan = planVaultImport(db, [{ file: "a.md", text: asterix }]);
    plan.create.push({ file: "bad.md", data: { ...plan.create[0].data, seriesTitle: undefined as unknown as string } });
    expect(() => writeVaultImport(db, plan)).toThrow();
    expect(listAlbums(db)).toEqual([]);
  });
});
