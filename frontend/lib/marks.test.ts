import { describe, expect, it } from "vitest";

import { createMarker, lineAnchor, linesOf, namedLines, type Line } from "./marks";

const lines: Line[] = [
  { kind: "service", id: "1", name: "Website Development" },
  { kind: "project", id: "2", name: "Toko (Batik)" },
  { kind: "skill", id: "1", name: "Website" },
  { kind: "skill", id: "2", name: "Go" },
];
const mark = createMarker(lines);
const named = (text: string) => namedLines(text, mark).map(lineAnchor);

describe("createMarker", () => {
  it("splits a text at the names, without changing the text", () => {
    const text = "Untuk website development, lihat Toko (Batik).";
    const parts = mark(text);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.filter(({ line }) => line).map((part) => part.text)).toEqual(["website development", "Toko (Batik)"]);
  });

  it("prefers the longest name and only takes whole words", () => {
    expect(named("Website Development mulai IDR 5.000.000")).toEqual(["service-1"]);
    expect(named("Websitenya cepat")).toEqual([]);
    expect(named("Website-nya cepat")).toEqual(["skill-1"]);
  });

  it("takes a short name only as it is written, because it can be a word", () => {
    expect(named("Ditulis dengan Go.")).toEqual(["skill-2"]);
    expect(named("ready to go")).toEqual([]);
    expect(named("GO")).toEqual([]);
  });

  it("leaves a text alone when the page lists nothing", () => {
    expect(createMarker([])("Website")).toEqual([{ text: "Website" }]);
    expect(mark("")).toEqual([{ text: "" }]);
  });
});

describe("namedLines", () => {
  it("returns each line once, in the order of the text", () => {
    expect(named("Go, Toko (Batik), Go dan Website Development")).toEqual(["skill-2", "project-2", "service-1"]);
  });
});

describe("linesOf", () => {
  it("names everything on the page and skips what has no usable name", () => {
    const result = linesOf({
      services: [{ id: "a", name: "Audit", order: 0 }],
      projects: [{ id: "b", title: "X", techStack: [], isFeatured: false, order: 0 }],
      skills: [{ name: "Go" }] as never,
    });
    expect(result).toEqual([
      { kind: "service", id: "a", name: "Audit" },
      { kind: "skill", id: "1", name: "Go" },
    ]);
  });
});
