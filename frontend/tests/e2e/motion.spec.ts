import { answer, expect, test } from "./fixtures";

test("selected rows get their own actions, and nothing below them moves", async ({ adminPage: page }) => {
  await page.goto("/admin/leads");
  const bar = page.getByRole("toolbar");
  const rows = page.getByRole("main").getByRole("heading", { level: 2 });
  const last = page.getByRole("checkbox", { name: "Pilih Calon Klien 2", exact: true });
  await expect(bar).toHaveCount(0);
  const before = await rows.first().evaluate((row) => row.getBoundingClientRect().top + window.scrollY);

  await page.getByRole("checkbox", { name: "Pilih Calon Klien 1", exact: true }).press("Space");
  await last.press("Space");
  await expect(bar).toContainText("2 dipilih");
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  expect(await rows.first().evaluate((row) => row.getBoundingClientRect().top + window.scrollY)).toBe(before);

  await bar.getByRole("button", { name: "Hapus yang dipilih" }).click();
  await expect(page.getByRole("dialog", { name: "Hapus 2 lead?" })).toContainText("Calon Klien 1 dan Calon Klien 2");
  await answer(page, "Batal");
  await expect(rows.first()).toHaveText("Calon Klien 1");
  await bar.getByRole("button", { name: "Hapus yang dipilih" }).click();
  await answer(page, "Hapus");

  // The bar is gone, and the keyboard is still where it was.
  await expect(bar).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("searchbox")).toBeFocused();

  // The message names them, and stays as long as someone is reading.
  await page.getByRole("button", { name: /2 lead dihapus/ }).click();
  await expect(page.getByRole("status").getByText("Calon Klien 2", { exact: true })).toBeVisible();
  await expect(rows.first()).toHaveText("Calon Klien 3");
});

test("the player of the pictures is loaded only when there is one to show", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (/\.js(\?|$)/.test(response.url())) scripts.push(await response.text().catch(() => ""));
  });
  // A name that only the player itself uses.
  const players = () => scripts.filter((script) => script.includes("__lottie_element_")).length;
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(scripts.length).toBeGreaterThan(3);
  expect(players()).toBe(0);

  const contact = page.locator("#contact");
  await contact.getByLabel("Nama").fill("Sari");
  await contact.getByLabel("Email").fill("sari@example.com");
  await contact.getByLabel("Pesan").fill("Saya butuh chatbot untuk toko.");
  await contact.getByRole("button", { name: "Kirim pesan" }).click();
  await expect(contact.getByText("Pesan Anda sudah kami terima")).toBeVisible();
  await expect(contact.locator("svg path").first()).toBeAttached();
  await expect.poll(players).toBe(1);

  await contact.getByRole("button", { name: "Tulis pesan lain" }).click();
  await expect(contact.getByLabel("Pesan")).toHaveValue("");
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`the desk ${reducedMotion === "reduce" ? "stays as it is with reduced motion" : "gathers while the page scrolls"}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    // The window of a small laptop. The picture has to fit there too.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    const things = page.locator("#chat .desk").filter({ visible: true });
    await expect(things).toBeVisible();
    const poses = () => things.evaluate((desk) => [...desk.querySelectorAll("*")].map((thing) => getComputedStyle(thing).transform + getComputedStyle(thing).translate).join());
    const loose = await poses();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    if (reducedMotion === "reduce") expect(await poses()).toBe(loose);
    else expect(await poses()).not.toBe(loose);
  });
}
