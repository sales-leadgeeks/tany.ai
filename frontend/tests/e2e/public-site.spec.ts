import { readFile } from "node:fs/promises";

import { expect, login, test } from "./fixtures";

test("a contact request reaches the admin and can be exported", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Kontak" }).click();
  const form = page.locator("#contact form");
  await form.getByRole("button", { name: "Kirim pesan" }).click();
  await expect(form.getByText("Wajib diisi")).toHaveCount(3);

  await form.getByLabel("Nama").fill("Sari Pembeli");
  await form.getByLabel("Email").fill("sari@example.com");
  await form.getByLabel("Pesan").fill("Saya ingin membuat chatbot untuk toko.");
  await form.getByRole("button", { name: "Kirim pesan" }).click();
  await expect(form.getByText("Pesan Anda sudah kami terima")).toBeVisible();

  await login(page);
  await page.goto("/admin/leads");
  await expect(page.getByRole("heading", { name: "Sari Pembeli" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Cari lead" }).fill("sari@");
  await expect(page).toHaveURL(/q=sari/);
  await expect(page.locator("main h2")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: /CSV/ }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toContain("Saya ingin membuat chatbot untuk toko.");
  expect(csv).not.toContain("klien1@example.com");
});

test("search engines get metadata, structured data, a sitemap and a share image", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Tanya Admin – Lead AI Consultant");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /knowledge base/);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "id_ID");
  const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "");
  expect(jsonLd["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["Person", "ProfessionalService"]);

  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  const response = await request.get(new URL(image!).pathname);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");

  expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \/admin[\s\S]*Sitemap: http/);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap.match(/<loc>http[^<]*<\/loc>/g)).toHaveLength(2);
  expect(sitemap).toMatch(/hreflang="en" href="http[^"]*\/en"/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the whole page is readable", async ({ page }) => {
    await page.goto("/");
    // The cards land without a script. Only then can the browser say where they are.
    await expect(page.locator("#services .land")).toHaveCSS("transform", "none");
    for (const id of ["services", "portfolio", "contact"]) {
      const heading = page.locator(`#${id} h2`);
      await heading.scrollIntoViewIfNeeded();
      await expect(heading).toBeVisible();
    }
    const card = page.locator("#services li").first();
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveCSS("opacity", "1");
  });
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("nothing waits for scrolling to appear, and a question does not travel", async ({ page }) => {
    await page.goto("/");
    const opacities = await page.locator(":is(h1, h2, h3, main li)").evaluateAll((elements) => elements.map((el) => getComputedStyle(el).opacity));
    expect(opacities.length).toBeGreaterThan(8);
    expect(new Set(opacities)).toEqual(new Set(["1"]));

    // Every movement goes through one of these, so none may start.
    await page.evaluate(() => {
      const moved: string[] = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        moved.push(this.textContent ?? "");
        return animate.apply(this, args);
      };
      document.addEventListener("transitionstart", (event) => {
        if (/transform|translate|background-size/.test(event.propertyName) && event.elapsedTime >= 0) moved.push(event.propertyName);
      });
      Object.assign(window, { moved });
    });
    await page.getByRole("button", { name: "Berapa harga layanannya?" }).click();
    await expect(page.locator("#services [data-marked]").first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
  });
});

// Every visitor downloads this, many of them on a phone. A heavy library that slips
// into the public page shows up here.
test("the public page stays small", async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  const urls = new Map<string, string>();
  let scripts = 0;
  session.on("Network.responseReceived", ({ requestId, response }) => urls.set(requestId, response.url));
  session.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    if (/\/_next\/static\/.*\.js$/.test(urls.get(requestId) ?? "")) scripts += encodedDataLength;
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(scripts, "bytes of compressed JavaScript").toBeGreaterThan(100 * 1024);
  expect(scripts, "bytes of compressed JavaScript").toBeLessThan(185 * 1024);
});
