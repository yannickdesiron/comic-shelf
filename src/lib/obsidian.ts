import { eq } from "drizzle-orm";
import { parse } from "yaml";

import type { Db } from "@/db/client";
import { albums, genres, people, series } from "@/db/schema";
import { createAlbum, newAlbumSchema, type NewAlbum, type NewAlbumInput } from "@/lib/albums";
import { slugify } from "@/lib/slug";

/**
 * One-off import from the Obsidian vault that held the collection before
 * this app. Each strip is a Markdown note with YAML frontmatter; see
 * docs/superpowers/specs/2026-12-05-obsidian-import-design.md for the
 * mapping and why each field goes where it goes.
 */

export type ParsedNote = { ok: true; input: NewAlbumInput; ignored: string[] } | { ok: false; reason: string };

/** Frontmatter keys we map or knowingly drop; anything else filled in is reported as ignored. */
const KNOWN_KEYS = new Set([
  "type",
  "reeks",
  "nummer",
  "titel",
  "auteurs",
  "tekenaars",
  "genres",
  "taal",
  "uitgever",
  "collectie",
  "collectienummer",
  "bezit",
  "gelezen",
  "wishlist", // not kept: everything not owned becomes "wanted" (decided in the design)
]);

const LANGUAGES: Record<string, string> = { nederlands: "nl", frans: "fr", engels: "en" };

/**
 * `"[[Genres/Humor|Grappig]]"` → `"Grappig"`, `"[[Genres/Humor]]"` → `"Humor"`.
 * Plain text passes through, trimmed.
 */
export function unwrapLink(value: string): string {
  const trimmed = value.trim();
  // Only a matching pair around the whole value is quoting; "'t Is feest" keeps its apostrophe.
  const quoted = /^(["'])([\s\S]*)\1$/.exec(trimmed);
  const text = (quoted ? quoted[2] : trimmed).trim();
  const link = /^\[\[(.*)\]\]$/.exec(text);
  if (!link) return text;
  const [target, alias] = link[1].split("|");
  if (alias !== undefined) return alias.trim();
  return target.split("/").pop()!.trim();
}

/**
 * Turns a YAML value into text. An unquoted `[[Asterix]]` parses as a nested
 * array, so arrays are unwrapped back to their first string.
 */
function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.length === 0 ? "" : text(value.flat(Infinity)[0]);
  return unwrapLink(String(value));
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return text(value) === "" ? [] : [text(value)];
  return value.map(text).filter((name) => name !== "");
}

const isFilled = (value: unknown) =>
  value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0);

export function parseStripNote(note: string): ParsedNote {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(note);
  if (!match) return { ok: false, reason: "Geen frontmatter" };

  const data = (parse(match[1]) ?? {}) as Record<string, unknown>;
  if (data.type !== "strip") return { ok: false, reason: `Geen strip (type: ${text(data.type)})` };

  const number = text(data.nummer);
  const rawTitle = text(data.titel);
  const title = rawTitle === `Album ${number}` ? "" : rawTitle;
  const language = text(data.taal);

  const ignored = Object.keys(data).filter((key) => !KNOWN_KEYS.has(key) && isFilled(data[key]));
  const body = match[2]
    .split(/\r?\n/)
    .filter((line) => !/^# /.test(line) && line.trim() !== "## Notities")
    .join("")
    .trim();
  if (body !== "") ignored.push("notities");

  return {
    ok: true,
    ignored,
    input: {
      seriesTitle: text(data.reeks),
      number,
      title,
      writers: list(data.auteurs),
      artists: list(data.tekenaars),
      genres: list(data.genres),
      publisher: text(data.uitgever),
      collection: text(data.collectie),
      collectionNumber: text(data.collectienummer),
      language: language === "" ? undefined : ((LANGUAGES[language.toLowerCase()] ?? language) as NewAlbumInput["language"]),
      owned: data.bezit === true ? "yes" : "no",
      readStatus: data.gelezen === true ? "read" : "unread",
    },
  };
}

/**
 * How the import recognises an album that is already in the app: series and
 * number, or series and title when there is no number. Not the title when
 * there is a number, so filling in a title later does not create a duplicate.
 */
export function vaultKey(seriesTitle: string, number: number | null, title: string): string {
  return number !== null ? `${slugify(seriesTitle)}|#${number}` : `${slugify(seriesTitle)}|t:${slugify(title)}`;
}

export type VaultPlan = {
  create: { file: string; data: NewAlbum }[];
  /** Files whose album is already in the app. */
  existing: string[];
  errors: { file: string; messages: string[] }[];
  /** Notes that are not strips (no frontmatter, another type): reported, not imported, not blocking. */
  skipped: { file: string; reason: string }[];
  ignored: { file: string; fields: string[] }[];
  /** Names not yet in the app, deduplicated by slug, in order of appearance. */
  newSeries: string[];
  newPeople: string[];
  newGenres: string[];
};

const FIELD_LABELS: Record<string, string> = {
  seriesTitle: "Reeks",
  number: "Nummer",
  title: "Titel",
  publisher: "Uitgever",
  language: "Taal",
  collection: "Collectie",
  collectionNumber: "Collectienummer",
  writers: "Auteurs",
  artists: "Tekenaars",
  genres: "Genres",
};

/** Compares the vault with the database. Writes nothing. */
export function planVaultImport(db: Db, notes: { file: string; text: string }[]): VaultPlan {
  const plan: VaultPlan = { create: [], existing: [], errors: [], skipped: [], ignored: [], newSeries: [], newPeople: [], newGenres: [] };

  const inApp = new Set(
    db
      .select({ seriesTitle: series.title, number: albums.number, title: albums.title })
      .from(albums)
      .innerJoin(series, eq(series.id, albums.seriesId))
      .all()
      .map((a) => vaultKey(a.seriesTitle, a.number, a.title)),
  );
  const slugsOf = (rows: { slug: string }[]) => new Set(rows.map((r) => r.slug));
  const known = {
    series: slugsOf(db.select({ slug: series.slug }).from(series).all()),
    people: slugsOf(db.select({ slug: people.slug }).from(people).all()),
    genres: slugsOf(db.select({ slug: genres.slug }).from(genres).all()),
  };
  const addNew = (names: string[], seen: Set<string>, into: string[]) => {
    for (const name of names) {
      const slug = slugify(name);
      if (seen.has(slug)) continue;
      seen.add(slug);
      into.push(name);
    }
  };

  const valid: { file: string; key: string; data: NewAlbum }[] = [];
  for (const { file, text: note } of notes) {
    const parsed = parseStripNote(note);
    if (!parsed.ok) {
      plan.skipped.push({ file, reason: parsed.reason });
      continue;
    }
    if (parsed.ignored.length > 0) plan.ignored.push({ file, fields: parsed.ignored });
    const result = newAlbumSchema.safeParse(parsed.input);
    if (!result.success) {
      plan.errors.push({
        file,
        messages: result.error.issues.map((i) => {
          const field = String(i.path[0] ?? "");
          return `${FIELD_LABELS[field] ?? field}: ${i.message}`;
        }),
      });
      continue;
    }
    valid.push({ file, key: vaultKey(result.data.seriesTitle, result.data.number, result.data.title), data: result.data });
  }

  // Two notes for the same album: report both, import neither.
  const byKey = new Map<string, string[]>();
  for (const v of valid) byKey.set(v.key, [...(byKey.get(v.key) ?? []), v.file]);

  for (const v of valid) {
    const twins = byKey.get(v.key)!.filter((f) => f !== v.file);
    if (twins.length > 0) {
      plan.errors.push({ file: v.file, messages: twins.map((f) => `Dubbel in de vault met ${f}`) });
    } else if (inApp.has(v.key)) {
      plan.existing.push(v.file);
    } else {
      plan.create.push({ file: v.file, data: v.data });
      addNew([v.data.seriesTitle], known.series, plan.newSeries);
      addNew([...v.data.writers, ...v.data.artists], known.people, plan.newPeople);
      addNew(v.data.genres, known.genres, plan.newGenres);
    }
  }
  return plan;
}

/** Writes every planned album in one transaction: all or nothing. */
export function writeVaultImport(db: Db, plan: VaultPlan): { created: number } {
  if (plan.errors.length > 0) throw new Error("Het plan bevat fouten");
  return db.transaction((tx) => {
    // Same cast as importAlbums in src/lib/import.ts; task 869f3hy01 removes it.
    for (const { data } of plan.create) createAlbum(tx as unknown as Db, data);
    return { created: plan.create.length };
  });
}
