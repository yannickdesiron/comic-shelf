import { describe, expect, it } from "vitest";

import { activeFilterCount, parseShelfParams, shelfHref } from "./shelf-url";

describe("parseShelfParams", () => {
  it("defaults to everything, by series, as cards", () => {
    expect(parseShelfParams({})).toEqual({ q: "", view: "grid" });
  });

  it("reads the Dutch parameters", () => {
    expect(
      parseShelfParams({ q: "thorgal", bezit: "no", gelezen: "read", volgorde: "toegevoegd", weergave: "lijst" }),
    ).toEqual({ q: "thorgal", owned: "no", readStatus: "read", sort: "added", view: "list" });
  });

  it("ignores unknown values and repeated parameters", () => {
    expect(parseShelfParams({ bezit: "misschien", gelezen: ["read", "unread"], weergave: "tabel" })).toEqual({
      q: "",
      view: "grid",
    });
  });
});

describe("shelfHref", () => {
  const state = parseShelfParams({ q: "thorgal", bezit: "no", weergave: "lijst" });

  it("keeps the rest of the state when one part changes", () => {
    expect(shelfHref(state, { readStatus: "read" })).toBe("/?q=thorgal&bezit=no&gelezen=read&weergave=lijst");
  });

  it("drops a part that is reset to its default", () => {
    expect(shelfHref(state, { owned: undefined })).toBe("/?q=thorgal&weergave=lijst");
    expect(shelfHref(state, { view: "grid" })).toBe("/?q=thorgal&bezit=no");
  });

  it("returns the bare shelf when nothing is set", () => {
    expect(shelfHref(parseShelfParams({}), {})).toBe("/");
  });
});

describe("activeFilterCount", () => {
  it("counts ownership and read status, not the search, order or view", () => {
    expect(activeFilterCount(parseShelfParams({ q: "x", volgorde: "toegevoegd", weergave: "lijst" }))).toBe(0);
    expect(activeFilterCount(parseShelfParams({ bezit: "yes", gelezen: "unread" }))).toBe(2);
  });
});
