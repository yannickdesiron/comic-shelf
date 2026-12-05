import { describe, expect, it } from "vitest";

import { parseStripNote, unwrapLink } from "./obsidian";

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
  it("passes plain text through, trimmed", () => {
    expect(unwrapLink("  Hachette ")).toBe("Hachette");
  });
});
