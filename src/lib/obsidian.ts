import { parse } from "yaml";

import type { NewAlbumInput } from "@/lib/albums";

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
  const text = value.trim().replace(/^["']|["']$/g, "").trim();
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
