// Removes generated route types so `tsc` never reads entries for deleted
// routes. `next typegen` (or build/dev) writes them again.
import { rmSync } from "node:fs";

for (const dir of [".next/types", ".next/dev/types"]) {
  rmSync(new URL(`../${dir}`, import.meta.url), { recursive: true, force: true });
}
