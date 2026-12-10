# Obsidian Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Yannick's 352 strips from his Obsidian vault into Comic Shelf without losing writers, artists, genres or publisher collections, and fix the three bugs that bite while entering data.

**Architecture:** Additive schema change (people, genres, two link tables, two edition columns). Domain logic in `src/lib/albums.ts` grows writers/artists/genres; the UI shows and edits them. A pure parser (`src/lib/obsidian.ts`) turns one vault note into a `NewAlbumInput`; a planner compares the vault with the database; a CLI script prints the report and writes in one transaction with `--write`.

**Tech Stack:** Next.js 16 (App Router, Server Actions), SQLite via better-sqlite3 + Drizzle, Zod 4, Vitest, tsx. New dependency: `yaml` (npm) for frontmatter.

**Spec:** `docs/superpowers/specs/2026-12-05-obsidian-import-design.md` (in Dutch). Read it before starting.

## Global Constraints

- Work agreement in `AGENTS.md` applies: branch `feature/CU-<taskid>-...` or `fix/CU-<taskid>-...`, every commit message starts with `CU-<taskid>: `, PR description contains `CU-<taskid>`, merge commits (no squash).
- Before each PR: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` all pass. `README.md` updated when behaviour or the domain model changes.
- `AGENTS.md` warns this Next.js differs from training data: read `node_modules/next/dist/docs/` before touching routing or server-action APIs.
- All user-facing text is Dutch.
- Never run the script with `--write` against the real database (`~/ComicShelf/data/comic-shelf.db`, path in `.env`) without Yannick's explicit go-ahead in chat, and only after `npm run db:backup`.
- Task IDs:
  - PR A, `1an4v5x0znt`: writers, artists, genres, collection in model and app (Tasks 1–5)
  - PR B, `869f3hxpt`: Dutch validation messages (Task 6)
  - PR C, `869f3hxqw`: year bound computed per validation (Task 7)
  - PR D, `869f3hxp9`: empty slug falls back to the id (Task 8)
  - PR E, `1an4v5x0znu`: Obsidian import script (Tasks 9–11)
- Order: A, then B, C, D (each from fresh `main`), then E. Each PR is merged before the next branch is cut, so later tasks see earlier code.

**Deviation from the spec, decided here:** the spec says a missing title becomes `null`. The plan stores it as the empty string `""` and keeps `albums.title NOT NULL`. Reason: making the column nullable needs a table rebuild, and Drizzle runs migrations inside a transaction where `PRAGMA foreign_keys=OFF` has no effect, so `DROP TABLE albums` would cascade-delete every edition and copy. With `""` the migration stays purely additive. Behaviour for the user is identical. All code treats `""` as "no title".

## Review Focus

1. **A vault note whose title is "Album N" with N different from its number** (e.g. "Album 3" on nummer 32): keep the title as written; only exact `Album <nummer>` is a placeholder. Test in Task 9.
2. **Editing an album and clearing all writers/genres**: the link rows go and orphaned people/genres are removed, not left behind. Test in Task 3.
3. **The same person as writer and artist** (e.g. Hergé): one `people` row, two `album_people` rows. Test in Task 3.
4. **Two notes in the vault mapping to the same series + number**: reported as an error for both files, nothing written. Test in Task 10.
5. **Comma-text with stray spaces, trailing commas and duplicates** ("Goscinny, , goscinny ,Uderzo,"): becomes `["Goscinny", "Uderzo"]`, first spelling wins. Test in Task 2.

---

## PR A — `feature/CU-1an4v5x0znt-people-genres-collection`

Start: `git checkout main && git pull && git checkout -b feature/CU-1an4v5x0znt-people-genres-collection`. The spec and this plan are untracked in the working tree; commit them in Task 1.

### Task 1: Schema and migration

**Files:**
- Modify: `src/db/schema.ts`
- Create: `drizzle/0002_*.sql` (generated) and `drizzle/meta/*` (generated)
- Create: `src/db/schema.test.ts`

**Interfaces:**
- Produces tables (Drizzle exports): `people` {id, name, slug unique, createdAt}; `albumPeople` {albumId → albums.id cascade, personId → people.id cascade, role `"writer" | "artist"`, position integer not null}, unique (albumId, personId, role); `genres` {id, name, slug unique, createdAt}; `albumGenres` {albumId → albums.id cascade, genreId → genres.id cascade}, unique (albumId, genreId). Columns on `editions`: `collection` text null, `collectionNumber` integer null (`collection_number`). Types `Person`, `Genre`.
- Update the model comment at the top of `schema.ts`.

- [ ] **Step 1: Write the failing test** in `src/db/schema.test.ts`

```ts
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
```

- [ ] **Step 2:** `npx vitest run src/db/schema.test.ts` → FAIL (`people` not exported).
- [ ] **Step 3:** Add the tables and columns to `schema.ts`, then `npm run db:generate -- --name people-genres-collection`. Open the generated SQL: it must contain only `CREATE TABLE`, `CREATE INDEX` and `ALTER TABLE editions ADD`. No `DROP TABLE`, no `__new_` table copy. If it does, the schema change was not additive: fix the schema, delete the generated files, regenerate.
- [ ] **Step 4:** `npm test` → all pass (52 existing + 1).
- [ ] **Step 5: Commit**

```bash
git add src/db drizzle docs/superpowers
git commit -m "CU-1an4v5x0znt: add people, genres and edition collection to the schema"
```

### Task 2: Validation, display title and slugs

**Files:**
- Modify: `src/lib/albums.ts` (schema at lines 13–62)
- Create: `src/lib/display.ts`, `src/lib/display.test.ts`
- Test: `src/lib/albums.test.ts`

**Interfaces:**
- Produces in `albums.ts`: `newAlbumSchema` gains `writers`, `artists`, `genres` (input: comma string or `string[]`, output `string[]`), `collection` (`string | null`, via `optionalText`), `collectionNumber` (`number | null`, same rules as `number`: integer ≥ 0). `title` becomes optional: output is the trimmed string or `""`. A schema-level check adds the issue `{ path: ["title"], message: "Titel of nummer is verplicht" }` when title is `""` and number is `null`.
- Exported helper `nameList` (the Zod schema for the three lists) is internal; behaviour: split strings on `,`, trim, drop empties, drop case-insensitive duplicates (compare with `foldText` from `@/lib/search`), keep first spelling and order.
- Produces in `display.ts`:
  - `albumLabel(a: { title: string; number: number | null; seriesTitle: string }): string` → title when non-empty, else `` `${seriesTitle} ${number}` ``.
  - `cardTitle(a: { title: string; number: number | null }): string` → title when non-empty, else `` `Nummer ${number}` ``.
- Slugs: `uniqueAlbumSlug` already drops empty parts, so an untitled album gets `<series>-<number>`. No code change; pin it with a test.

- [ ] **Step 1: Write the failing tests**

```ts
// albums.test.ts
it("accepts an album with a number but no title", () => {
  const p = newAlbumSchema.parse({ seriesTitle: "De Blauwbloezen", number: "32" });
  expect(p.title).toBe("");
  expect(p.writers).toEqual([]);
});
it("requires a title or a number", () => {
  const r = newAlbumSchema.safeParse({ seriesTitle: "X", title: "", number: "" });
  expect(r.success).toBe(false);
  if (!r.success) expect(r.error.issues).toContainEqual(expect.objectContaining({ path: ["title"], message: "Titel of nummer is verplicht" }));
});
it("cleans comma lists", () => {
  const p = newAlbumSchema.parse({ seriesTitle: "A", title: "B", writers: "Goscinny, , goscinny ,Uderzo," });
  expect(p.writers).toEqual(["Goscinny", "Uderzo"]);
});
it("accepts lists as arrays", () => {
  expect(newAlbumSchema.parse({ seriesTitle: "A", title: "B", genres: ["Humor", " Avontuur "] }).genres).toEqual(["Humor", "Avontuur"]);
});
it("parses collection and collection number", () => {
  const p = newAlbumSchema.parse({ seriesTitle: "A", title: "B", collection: " Collectie 500 ", collectionNumber: "18" });
  expect([p.collection, p.collectionNumber]).toEqual(["Collectie 500", 18]);
});
it("slugs an untitled album from series and number", () => {
  const { slug } = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "De Blauwbloezen", number: "32" }));
  expect(slug).toBe("de-blauwbloezen-32");
});

// display.test.ts
expect(albumLabel({ title: "", number: 32, seriesTitle: "De Blauwbloezen" })).toBe("De Blauwbloezen 32");
expect(albumLabel({ title: "De Intrigant", number: 15, seriesTitle: "Asterix" })).toBe("De Intrigant");
expect(cardTitle({ title: "", number: 32 })).toBe("Nummer 32");
```

- [ ] **Step 2:** `npx vitest run src/lib` → FAIL.
- [ ] **Step 3:** Implement as described in Interfaces. `NewAlbum` and `NewAlbumInput` types follow from the schema.
- [ ] **Step 4:** `npm test` → pass. `npm run typecheck` will now fail in `seed.ts`/components only if they relied on `title` being required at input; fix by leaving them as they are (title still accepted).
- [ ] **Step 5: Commit** `CU-1an4v5x0znt: optional title, people and genre lists in album validation`

### Task 3: Persist and read writers, artists, genres

**Files:**
- Modify: `src/lib/albums.ts` (`createAlbum`, `getAlbum`, `updateAlbum`, `deleteAlbum`, `deleteSeriesIfEmpty` neighbourhood)
- Test: `src/lib/albums.test.ts`

**Interfaces:**
- Consumes: tables from Task 1, `NewAlbum` from Task 2.
- Produces: `AlbumDetail` gains `writers: string[]`, `artists: string[]`, `genres: string[]` (ordered by `position` for people, by name for genres). `createAlbum` and `updateAlbum` store `collection`, `collectionNumber` on the edition and replace the album's people and genre links. People and genres are found or created by `slugify(name)` (same pattern as `findOrCreateSeries`; the first spelling stays). After `updateAlbum` and `deleteAlbum`, a private `deleteUnusedPeopleAndGenres(tx)` removes every person without `album_people` rows and every genre without `album_genres` rows.

- [ ] **Step 1: Write the failing tests**

```ts
const asterix = newAlbumSchema.parse({ seriesTitle: "Asterix", number: "15", title: "De Intrigant",
  writers: "René Goscinny", artists: "Albert Uderzo", genres: "Humor, Avontuur", publisher: "Hachette" });

it("stores and reads people and genres", () => {
  const { slug } = createAlbum(db, asterix);
  const d = getAlbum(db, slug)!;
  expect([d.writers, d.artists, d.genres]).toEqual([["René Goscinny"], ["Albert Uderzo"], ["Avontuur", "Humor"]]);
});
it("uses one person row for writer and artist", () => {
  createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Kuifje", title: "De Blauwe Lotus", writers: "Hergé", artists: "Hergé" }));
  expect(db.select().from(people).all()).toHaveLength(1);
});
it("reuses people across albums regardless of accents and case", () => {
  createAlbum(db, asterix);
  createAlbum(db, newAlbumSchema.parse({ ...asterix, number: "16", title: "Asterix in Helvetia", writers: "rene goscinny" }));
  expect(db.select().from(people).all().map((p) => p.name)).toContain("René Goscinny");
  expect(db.select().from(people).all()).toHaveLength(2);
});
it("removes orphaned people and genres when an edit clears them", () => {
  const { albumId } = createAlbum(db, asterix);
  updateAlbum(db, albumId, { ...asterix, writers: [], artists: [], genres: [] });
  expect(db.select().from(people).all()).toEqual([]);
  expect(db.select().from(genres).all()).toEqual([]);
});
it("removes orphaned people and genres on delete", () => {
  const { albumId } = createAlbum(db, asterix);
  deleteAlbum(db, albumId);
  expect(db.select().from(people).all()).toEqual([]);
});
it("stores the collection on the edition", () => {
  const { slug } = createAlbum(db, { ...asterix, collection: "Collectie 500", collectionNumber: 18 });
  expect(getAlbum(db, slug)!.edition).toMatchObject({ collection: "Collectie 500", collectionNumber: 18 });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/albums.test.ts` → FAIL.
- [ ] **Step 3:** Implement. `getAlbum` does its current query, then two small queries for people and genres by album id.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5: Commit** `CU-1an4v5x0znt: store writers, artists, genres and collection`

### Task 4: Search on writers and artists

**Files:**
- Modify: `src/lib/albums.ts` (`listAlbums`, around line 167)
- Test: `src/lib/albums.test.ts`

**Interfaces:**
- Consumes: `albumPeople`, `people`.
- Produces: `listAlbums` text query also matches when any linked person's name matches (folded, wildcards escaped, same `matches` helper), via an `exists(...)` subquery so the album appears once. `ShelfAlbum` is unchanged except `title` may be `""`.

- [ ] **Step 1: Failing tests**

```ts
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
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `npm test` → pass.
- [ ] **Step 5: Commit** `CU-1an4v5x0znt: search the shelf on writers and artists`

### Task 5: UI, spreadsheet import and README

**Files:**
- Modify: `src/app/albums/album-form.tsx`, `src/app/albums/[slug]/page.tsx`, `src/app/albums/[slug]/edit/page.tsx`, `src/app/page.tsx`, `src/components/cover.tsx`, `src/app/import/actions.ts`, `src/lib/import.ts`, `README.md`
- Test: `src/lib/import.test.ts`

**Interfaces:**
- Consumes: `albumLabel`, `cardTitle` (Task 2), `AlbumDetail.writers/artists/genres` (Task 3).
- Form fields (names must match the schema): `writers` "Auteurs", `artists` "Tekenaars", `genres` "Genres" (hint for all three: "Meerdere namen scheiden met een komma"), `collection` "Collectie", `collectionNumber` "Collectienummer" (type number, min 0). Titel loses `required`; its hint: "Mag leeg als er een nummer is". `toValues` joins the lists with `", "`.
- Detail page: a section "Makers" with Facts rows "Auteurs", "Tekenaars" (names joined with ", "), and "Genres"; the Editie section gets "Collectie" shown as `` `${collection} ${collectionNumber}` `` (or just the collection when the number is null). `<h1>`, metadata title, edit-page back link and `DeleteButton` use `albumLabel`. `Cover` alt and placeholder use `cardTitle` (change its `title` prop to accept `""`).
- Shelf card: the bold line uses `cardTitle`.
- Spreadsheet import: in `previewImportAction`, the required-columns check becomes "De kolom Reeks is verplicht" (only `seriesTitle`); rows without title and number get the schema error.
- README: "What it does today" mentions writers, artists, genres and collections, and search on writers and artists; the domain-model section adds `people` and `genres` linked to albums, and the collection on editions.

- [ ] **Step 1: Failing test** (`import.test.ts`)

```ts
it("accepts a row with a number but no title", () => {
  const [row] = validateRows([{ row: 2, values: { seriesTitle: "De Blauwbloezen", number: "32", title: "" } }]);
  expect(row.ok).toBe(true);
});
```

- [ ] **Step 2:** run → FAIL (or PASS already after Task 2; then keep it as a guard and move on).
- [ ] **Step 3:** Implement the UI and import changes.
- [ ] **Step 4:** `npm test && npm run lint && npm run typecheck && npm run build` → all pass.
- [ ] **Step 5:** Manual check with the dev server on a scratch database (`DATABASE_PATH=/tmp/cs-check.db npm run dev`): add "De Blauwbloezen" nr 32 without title, with writers "Raoul Cauvin" and artists "Willy Lambil"; the shelf shows "Nummer 32", the detail page shows "De Blauwbloezen 32" and both makers; editing and clearing the artist removes it; search "lambil" finds nothing after that.
- [ ] **Step 6: Commit** `CU-1an4v5x0znt: show and edit writers, artists, genres and collection`
- [ ] **Step 7:** Push and open the PR to `main` with `CU-1an4v5x0znt` in the description, using `.github/pull_request_template.md`. Wait for CI and Yannick's merge.

---

## PR B — `fix/CU-869f3hxpt-dutch-validation-messages`

### Task 6: Dutch messages for number and year

**Files:** Modify `src/lib/albums.ts` (`optionalInt` and the `number`, `year`, `collectionNumber` rules); Test `src/lib/albums.test.ts`.

**Interfaces:** Exact messages:
- number, not an integer (including "abc", "1.5"): `"Nummer moet een geheel getal zijn"`; below 0: `"Nummer kan niet negatief zijn"`.
- collectionNumber: same texts with "Collectienummer".
- year, not an integer: `"Jaar moet een geheel getal zijn"`; outside the range: `` `Jaar moet tussen 1900 en ${maxYear} liggen` `` where `maxYear` is the current year + 1.

- [ ] **Step 1: Failing tests**

```ts
const msg = (input: object, field: string) => {
  const r = newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", ...input });
  return r.success ? null : r.error.issues.find((i) => i.path[0] === field)?.message;
};
expect(msg({ number: "abc" }, "number")).toBe("Nummer moet een geheel getal zijn");
expect(msg({ number: "-1" }, "number")).toBe("Nummer kan niet negatief zijn");
expect(msg({ year: "abc" }, "year")).toBe("Jaar moet een geheel getal zijn");
expect(msg({ year: "1890" }, "year")).toBe(`Jaar moet tussen 1900 en ${new Date().getFullYear() + 1} liggen`);
expect(msg({ collectionNumber: "x" }, "collectionNumber")).toBe("Collectienummer moet een geheel getal zijn");
```

Also in `import.test.ts`: a row with `year: "1890"` produces an error whose message is the Dutch text (the import shows `Jaar: <message>`).

- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** four checks pass.
- [ ] **Step 5:** commit `CU-869f3hxpt: Dutch messages for number and year`, push, PR with `CU-869f3hxpt`.

## PR C — `fix/CU-869f3hxqw-year-bound`

### Task 7: Compute the year bound per validation

**Files:** Modify `src/lib/albums.ts` (remove the module-level `currentYear`); Test `src/lib/albums.test.ts`.

- [ ] **Step 1: Failing test**

```ts
it("accepts next year's albums after the new year, without a restart", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-02"));
  expect(newAlbumSchema.safeParse({ seriesTitle: "A", title: "B", year: "2028" }).success).toBe(true);
  vi.useRealTimers();
});
```

- [ ] **Step 2:** run → FAIL (bound frozen at module load). **Step 3:** compute `new Date().getFullYear() + 1` inside the refinement, also in the message from Task 6. **Step 4:** four checks pass.
- [ ] **Step 5:** commit `CU-869f3hxqw: compute the year bound when validating`, push, PR with `CU-869f3hxqw`.

## PR D — `fix/CU-869f3hxp9-empty-slug`

### Task 8: Fall back to the id when the slug would be empty

**Files:** Modify `src/lib/albums.ts` (`createAlbum`, `uniqueAlbumSlug`); Test `src/lib/albums.test.ts`.

**Interfaces:** When series, number and title together slugify to `""`, the album is inserted with a temporary unique slug (`crypto.randomUUID()`) and then updated to `` `album-${albumId}` `` in the same transaction. `createAlbum` returns the final slug.

- [ ] **Step 1: Failing test**

```ts
it("gives an album without slug-able text a reachable slug", () => {
  const { slug, albumId } = createAlbum(db, newAlbumSchema.parse({ seriesTitle: "???", title: "!!!" }));
  expect(slug).toBe(`album-${albumId}`);
  expect(getAlbum(db, slug)?.album.id).toBe(albumId);
});
```

- [ ] **Step 2:** run → FAIL (slug `""`). **Step 3:** implement. **Step 4:** four checks pass.
- [ ] **Step 5:** commit `CU-869f3hxp9: fall back to the album id for an empty slug`, push, PR with `CU-869f3hxp9`.

---

## PR E — `feature/CU-1an4v5x0znu-obsidian-import`

### Task 9: Parse one vault note

**Files:** Create `src/lib/obsidian.ts`, `src/lib/obsidian.test.ts`; Modify `package.json` (`npm install yaml`).

**Interfaces:**
- `unwrapLink(value: string): string`: removes surrounding `[[`/`]]` and quotes; with `|alias` returns the alias; otherwise returns the last `/`-segment (`"[[Genres/Humor]]"` → `"Humor"`). Plain text passes through trimmed.
- `type ParsedNote = { ok: true; input: NewAlbumInput; ignored: string[] } | { ok: false; reason: string }`
- `parseStripNote(text: string): ParsedNote`
  - No frontmatter → `{ ok: false, reason: "Geen frontmatter" }`; `type` not `strip` → `{ ok: false, reason: "Geen strip (type: <value>)" }`.
  - Mapping per the spec table: `reeks`→`seriesTitle`, `nummer`→`number` (string), `titel`→`title` (`""` when empty or exactly `Album <nummer>`), `auteurs`→`writers`, `tekenaars`→`artists`, `genres`→`genres`, `uitgever`→`publisher`, `collectie`→`collection`, `collectienummer`→`collectionNumber` (string), `taal`→`language` (`Nederlands`→`nl`, `Frans`→`fr`, `Engels`→`en`, case-insensitive; anything else is passed through so the schema rejects it), `bezit: true`→`owned: "yes"` else `"no"`, `gelezen: true`→`readStatus: "read"` else `"unread"`. `wishlist` is read and dropped silently (decided in the spec).
  - `ignored` lists, by Dutch field name, every non-empty frontmatter key not in the mapping (e.g. `score`), plus `"notities"` when the body has text other than the `# ` heading and an empty `## Notities` section.

- [ ] **Step 1: Failing tests** (use the Asterix 15 note from the spec as a fixture string)

```ts
const asterix = `---\ntype: strip\nreeks: "[[Asterix]]"\nnummer: 15\ntitel: "De Intrigant"\nauteurs:\n  - "[[René Goscinny]]"\ntekenaars:\n  - "[[Albert Uderzo]]"\ngenres:\n  - "[[Genres/Humor]]"\n  - "[[Avontuur]]"\ntaal: Nederlands\nuitgever: "[[Hachette]]"\nbezit: true\ngelezen: false\nwishlist: false\nscore:\n---\n\n# Asterix 15 - De Intrigant\n`;

it("maps a full note", () => {
  const r = parseStripNote(asterix);
  expect(r).toEqual({ ok: true, ignored: [], input: expect.objectContaining({
    seriesTitle: "Asterix", number: "15", title: "De Intrigant", writers: ["René Goscinny"], artists: ["Albert Uderzo"],
    genres: ["Humor", "Avontuur"], publisher: "Hachette", language: "nl", owned: "yes", readStatus: "unread" }) });
});
it("treats 'Album <nummer>' as no title, but keeps other 'Album N' titles", () => {
  expect(parseStripNote(asterix.replace('"De Intrigant"', '"Album 15"'))).toMatchObject({ input: { title: "" } });
  expect(parseStripNote(asterix.replace('"De Intrigant"', '"Album 3"'))).toMatchObject({ input: { title: "Album 3" } });
});
it("reads collection fields and a not-owned note", () => {
  const r = parseStripNote(asterix.replace("bezit: true", 'bezit: false\ncollectie: "[[Collectie 500]]"\ncollectienummer: 18'));
  expect(r).toMatchObject({ input: { owned: "no", collection: "Collectie 500", collectionNumber: "18" } });
});
it("reports a filled score and notes as ignored", () => {
  const r = parseStripNote(asterix.replace("score:", "score: 8") + "\n## Notities\nGekocht op de beurs\n");
  expect(r).toMatchObject({ ok: true, ignored: ["score", "notities"] });
});
it("rejects notes that are not strips", () => {
  expect(parseStripNote("# geen frontmatter")).toEqual({ ok: false, reason: "Geen frontmatter" });
  expect(parseStripNote("---\ntype: reeks\n---\n")).toEqual({ ok: false, reason: "Geen strip (type: reeks)" });
});
it("unwraps links", () => {
  expect(unwrapLink('"[[Genres/Humor|Grappig]]"')).toBe("Grappig");
});
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement with `yaml`'s `parse`. **Step 4:** pass.
- [ ] **Step 5: Commit** `CU-1an4v5x0znu: parse Obsidian strip notes`

### Task 10: Plan and write the import

**Files:** Modify `src/lib/obsidian.ts`, `src/lib/obsidian.test.ts`.

**Interfaces:**
- Consumes: `parseStripNote`, `newAlbumSchema`, `createAlbum`, `slugify`.
- `vaultKey(seriesTitle: string, number: number | null, title: string): string` → `` `${slugify(seriesTitle)}|#${number}` `` when number is not null, else `` `${slugify(seriesTitle)}|t:${slugify(title)}` ``.
- `type VaultPlan = { create: { file: string; data: NewAlbum }[]; existing: string[]; errors: { file: string; messages: string[] }[]; ignored: { file: string; fields: string[] }[]; newSeries: string[]; newPeople: string[]; newGenres: string[] }` (file names; `new*` are names not yet in the database, deduplicated by slug).
- `planVaultImport(db: Db, notes: { file: string; text: string }[]): VaultPlan`: parse, validate with `newAlbumSchema.safeParse` (error messages prefixed with the field label as in the spreadsheet import), compare `vaultKey` with the keys of all albums in the database (`existing`), and report two notes with the same key as an error on both: `` `Dubbel in de vault met ${otherFile}` ``.
- `writeVaultImport(db: Db, plan: VaultPlan): { created: number }`: throws `Error("Het plan bevat fouten")` when `plan.errors` is not empty; otherwise creates every `plan.create` entry in one `db.transaction`, calling `createAlbum(tx as unknown as Db, data)` the way `importAlbums` does today (task 869f3hy01 removes that cast later).

- [ ] **Step 1: Failing tests**

```ts
it("plans new albums and counts new series, people and genres", () => {
  const plan = planVaultImport(db, [{ file: "Asterix 15 - De Intrigant.md", text: asterix }]);
  expect(plan.create).toHaveLength(1);
  expect([plan.newSeries, plan.newPeople, plan.newGenres]).toEqual([["Asterix"], ["René Goscinny", "Albert Uderzo"], ["Humor", "Avontuur"]]);
});
it("skips albums already in the app by series and number, even when the title differs", () => {
  createAlbum(db, newAlbumSchema.parse({ seriesTitle: "Asterix", number: "15" }));
  expect(planVaultImport(db, [{ file: "a.md", text: asterix }]).existing).toEqual(["a.md"]);
});
it("reports two notes with the same series and number", () => {
  const plan = planVaultImport(db, [{ file: "a.md", text: asterix }, { file: "b.md", text: asterix }]);
  expect(plan.errors.map((e) => e.file)).toEqual(["a.md", "b.md"]);
  expect(() => writeVaultImport(db, plan)).toThrow("Het plan bevat fouten");
});
it("writes everything and a second run creates nothing", () => {
  const notes = [{ file: "a.md", text: asterix }];
  expect(writeVaultImport(db, planVaultImport(db, notes))).toEqual({ created: 1 });
  expect(planVaultImport(db, notes).create).toEqual([]);
});
it("writes nothing when one album fails", () => {
  // two valid plans, the second forced to fail inside the transaction
  const plan = planVaultImport(db, [{ file: "a.md", text: asterix }]);
  plan.create.push({ file: "bad.md", data: { ...plan.create[0].data, seriesTitle: undefined as unknown as string } });
  expect(() => writeVaultImport(db, plan)).toThrow();
  expect(listAlbums(db)).toEqual([]);
});
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** pass.
- [ ] **Step 5: Commit** `CU-1an4v5x0znu: plan and write a vault import`

### Task 11: CLI script, README, dry run on the real vault

**Files:** Create `scripts/import-obsidian.ts`; Modify `package.json` (script `"import:obsidian": "tsx --env-file-if-exists=.env scripts/import-obsidian.ts"`), `README.md`.

**Interfaces:**
- `npm run import:obsidian -- "<map>" [--write]`. Reads every `*.md` directly in `<map>` (not recursive), runs `planVaultImport` against `getDb()`-equivalent `createDb(process.env.DATABASE_PATH ?? "./data/comic-shelf.db")`, prints the report, and:
  - without `--write`: ends with `Proefdraai: er is niets weggeschreven. Draai opnieuw met --write om <n> albums toe te voegen.`
  - with `--write` and errors: prints `Niets weggeschreven: los eerst de fouten op.` and exits with code 1.
  - with `--write` and no errors: writes, prints `<n> albums toegevoegd.`
- Report content (layout is the implementer's call, readable in a terminal): counts for new albums, already in the app, errors, new series/people/genres, owned vs wanted and read among the new albums; then per file each error and each ignored field.
- README: a section "Overzetten uit Obsidian" (in English, like the rest of the README, titled "Importing from Obsidian"): what is read, the mapping in brief, run the dry run first, run `npm run db:backup` before `--write`.

- [ ] **Step 1:** Implement the script and the npm entry.
- [ ] **Step 2: Verify on a scratch database**: `DATABASE_PATH=/tmp/cs-vault.db npm run import:obsidian -- "$HOME/Second Brain/Strips"`. Expected: 352 new, 0 already present, 0 errors; among the new: 243 owned, 109 wanted, 78 read; 54 series. Any error means a mapping bug: fix it in Task 9/10 code with a test, not in the vault.
- [ ] **Step 3:** `DATABASE_PATH=/tmp/cs-vault.db npm run import:obsidian -- "$HOME/Second Brain/Strips" --write` → `352 albums toegevoegd.` Run it again → 0 new, 352 already present. Start the dev server against `/tmp/cs-vault.db`, open Asterix 15: writer René Goscinny, artist Albert Uderzo, genres Avontuur and Humor, publisher Hachette; search "uderzo" lists the Asterix albums.
- [ ] **Step 4:** four checks pass. Commit `CU-1an4v5x0znu: add the Obsidian import script`, push, PR with `CU-1an4v5x0znu`.
- [ ] **Step 5:** After the merge, ask Yannick in chat for the go-ahead to import into the real database. On his yes: `npm run db:backup`, then the dry run against the real `.env`, then `--write`, then report the counts.
