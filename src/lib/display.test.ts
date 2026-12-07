import { describe, expect, it } from "vitest";

import { albumLabel, cardTitle, seriesHue } from "./display";

describe("albumLabel", () => {
  it("falls back to series and number without a title", () => {
    expect(albumLabel({ title: "", number: 32, seriesTitle: "De Blauwbloezen" })).toBe("De Blauwbloezen 32");
  });
  it("uses the title when there is one", () => {
    expect(albumLabel({ title: "De Intrigant", number: 15, seriesTitle: "Asterix" })).toBe("De Intrigant");
  });
});

describe("cardTitle", () => {
  it("falls back to the number without a title", () => {
    expect(cardTitle({ title: "", number: 32 })).toBe("Nummer 32");
  });
  it("uses the title when there is one", () => {
    expect(cardTitle({ title: "De Intrigant", number: 15 })).toBe("De Intrigant");
  });
});

describe("seriesHue", () => {
  it("gives a series the same hue every time, between 0 and 359", () => {
    const hue = seriesHue("Thorgal");
    expect(hue).toBe(seriesHue("Thorgal"));
    expect(Number.isInteger(hue)).toBe(true);
    expect(hue).toBeGreaterThanOrEqual(0);
    expect(hue).toBeLessThan(360);
  });

  it("ignores case and accents, like the search", () => {
    expect(seriesHue("zéro absolu")).toBe(seriesHue("Zéro Absolu"));
    expect(seriesHue("Écho")).toBe(seriesHue("echo"));
  });

  it("spreads series over the colour wheel", () => {
    const names = ["Asterix", "Thorgal", "Amoras", "De Blauwbloezen", "Lucky Luke", "Kiekeboe", "Suske en Wiske", "Wolvin"];
    const hues = new Set(names.map((n) => Math.floor(seriesHue(n) / 30)));
    expect(hues.size).toBeGreaterThanOrEqual(5);
  });
});
