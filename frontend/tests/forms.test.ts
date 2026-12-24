import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

// Until React has taken over a page, the browser submits forms itself. Without a
// method it puts every value, passwords included, into the address.
it("no form can send its values in the address", () => {
  const forms = ["app", "components"].flatMap((directory) =>
    readdirSync(path.join(root, directory), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file))
      .flatMap((file) => {
        const code = readFileSync(path.join(root, directory, file), "utf8");
        return [...code.matchAll(/<form\b[\s\S]*?>/g)].map((match) => ({ file, tag: match[0] }));
      }),
  );
  expect(forms.length).toBeGreaterThan(3);
  expect(forms.filter(({ tag }) => !/method="post"|action=\{/.test(tag))).toEqual([]);
});
