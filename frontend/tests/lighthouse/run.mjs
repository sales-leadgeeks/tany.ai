// Measures the built site with Lighthouse and fails below the limits.
//
//   npm run lighthouse
//
// The public pages are measured on a simulated phone with a slow connection. The
// admin panel is behind a login and used on a computer, so only its accessibility counts.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import { chromium } from "@playwright/test";
import * as chromeLauncher from "chrome-launcher";
import { SignJWT } from "jose";
import lighthouse, { desktopConfig } from "lighthouse";

const PORT = 3100;
const API_PORT = 4100;
const SITE = `http://localhost:${PORT}`;
const OUTPUT = "test-results/lighthouse";

const PUBLIC_LIMITS = { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 };
const ADMIN_PAGES = ["", "/profile", "/skills", "/services", "/projects", "/leads", "/chats", "/integrations", "/ai", "/personalization", "/analytics", "/settings"];
const PAGES = [
  { path: "/", limits: PUBLIC_LIMITS },
  { path: "/en", limits: PUBLIC_LIMITS },
  { path: "/login", limits: { accessibility: 95, "best-practices": 95 } },
  ...ADMIN_PAGES.map((page) => ({ path: `/admin${page}`, limits: { accessibility: 95 }, admin: true })),
];
// Timing differs from run to run. The median of three says more than one number.
const RUNS = 3;

const secret = randomBytes(32).toString("hex");
const env = {
  ...process.env,
  JWT_SECRET: secret,
  MOCK_API_PORT: String(API_PORT),
  NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
  NEXT_PUBLIC_SITE_URL: SITE,
  NODE_ENV: "production",
};

const started = [];
function start(args, extra = {}) {
  const child = spawn(process.execPath, args, { env: { ...env, ...extra }, stdio: ["ignore", "ignore", "inherit"] });
  started.push(child);
}

async function ready(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await fetch(url).then((response) => response.ok, () => false)) return;
    await sleep(500);
  }
  throw new Error(`${url} did not start`);
}

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

let chrome;
try {
  // The address of the API is part of the build.
  if (spawnSync("npm", ["run", "build"], { env, stdio: ["ignore", "ignore", "inherit"] }).status !== 0) throw new Error("the build failed");
  start(["tests/e2e/mock-backend.mjs"]);
  start(["node_modules/next/dist/bin/next", "start", "-p", String(PORT)]);
  await Promise.all([ready(`http://127.0.0.1:${API_PORT}/healthz`), ready(`${SITE}/api/health`)]);
  const token = await new SignJWT({ email: "admin@example.com", roles: ["admin"], ver: 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("11111111-1111-1111-1111-111111111111")
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
  chrome = await chromeLauncher.launch({
    chromePath: process.env.CHROME_PATH ?? chromium.executablePath(),
    chromeFlags: ["--headless=new", "--no-sandbox"],
  });
  await mkdir(OUTPUT, { recursive: true });

  let failed = false;
  for (const { path, limits, admin } of PAGES) {
    const results = [];
    for (let run = 0; run < ("performance" in limits ? RUNS : 1); run += 1) {
      const { lhr, report } = await lighthouse(
        `${SITE}${path}`,
        { port: chrome.port, output: "html", onlyCategories: Object.keys(limits), extraHeaders: admin ? { Cookie: `ta_access=${token}` } : undefined },
        admin ? desktopConfig : undefined,
      );
      if (new URL(lhr.finalDisplayedUrl).pathname !== path) throw new Error(`${path} led to ${lhr.finalDisplayedUrl}`);
      results.push(lhr);
      await writeFile(`${OUTPUT}/${path.replaceAll("/", "_") || "_"}.html`, report);
    }
    const scores = Object.entries(limits).map(([category, limit]) => {
      const score = Math.round(median(results.map((result) => result.categories[category].score ?? 0)) * 100);
      if (score < limit) failed = true;
      return `${category} ${score}${score < limit ? ` (needs ${limit})` : ""}`;
    });
    const { audits } = results.at(-1);
    const timing = "performance" in limits ? `  LCP ${audits["largest-contentful-paint"].displayValue}, TBT ${audits["total-blocking-time"].displayValue}, CLS ${audits["cumulative-layout-shift"].displayValue}` : "";
    console.log(`${path.padEnd(24)}${scores.join(", ")}${timing}`);
    const problems = Object.values(audits).filter(({ score, scoreDisplayMode }) => scoreDisplayMode === "binary" && score === 0);
    for (const { id, title } of problems) console.log(`${"".padEnd(24)}- ${id}: ${title}`);
  }
  if (failed) throw new Error(`below the limits; the reports are in ${OUTPUT}`);
} finally {
  await chrome?.kill();
  started.forEach((child) => child.kill());
}
