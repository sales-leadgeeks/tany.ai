import { expect, test } from "./fixtures";

test("streams an answer that lists every active service", async ({ page }) => {
  await page.goto("/");
  const input = page.getByRole("textbox");
  await input.fill("Apa saja layanan Anda?");
  await input.press("Enter");

  const chat = page.locator("#chat");
  await expect(chat.getByText("Layanan aktif")).toBeVisible();
  await expect(chat.getByText("AI Discovery Workshop").last()).toBeVisible();
  await expect(chat.getByText("Chatbot Optimization").last()).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue("");
});

test("offers a retry when the stream fails", async ({ page, mockState, consoleErrors }) => {
  await mockState({ chatMode: "error" });
  await page.goto("/");
  const input = page.getByRole("textbox");
  await input.fill("Harga layanan?");
  await input.press("Enter");
  await expect(page.getByText(/terjadi kendala/i)).toBeVisible();

  await mockState({ chatMode: "ok" });
  await page.getByRole("button", { name: /retry|coba lagi/i }).click();
  await expect(page.locator("#chat").getByText("Layanan aktif")).toBeVisible();
  // The browser logs the failed request itself.
  consoleErrors.splice(0);
});
