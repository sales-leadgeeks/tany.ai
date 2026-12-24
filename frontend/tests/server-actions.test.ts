import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

function sources(directory: string): string[] {
  return readdirSync(path.join(root, directory), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => path.join(directory, file));
}

// Next.js turns every export of a "use server" file into an endpoint that any
// browser can call. Helpers that handle tokens once ended up in such a file.
describe("Server Actions", () => {
  const files = ["app", "components", "lib"]
    .flatMap(sources)
    .map((file) => ({ file, code: readFileSync(path.join(root, file), "utf8") }))
    .filter(({ code }) => /^\s*["']use server["']/m.test(code));

  it("are found by this test", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files)("$file only exports functions that are meant to be called from the browser", ({ file, code }) => {
    expect(file).toMatch(/^app\/.*action/);
    const exported = [...code.matchAll(/^export (?:async function|const|function) (\w+)/gm)].map((match) => match[1]);
    expect(exported.length).toBeGreaterThan(0);
    expect(exported.filter((name) => !name.endsWith("Action"))).toEqual([]);
  });
});
