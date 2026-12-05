import { describe, expect, it } from "vitest";

import { albumLabel, cardTitle } from "./display";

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
