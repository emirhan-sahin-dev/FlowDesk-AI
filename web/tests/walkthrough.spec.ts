import { test, expect, Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

test("two-role walkthrough checks the source before confirming a reply", async ({
  page,
  context,
}) => {
  let number = 0;
  async function frame(target: Page) {
    if (!process.env.TOUR_FRAMES) return;
    await target.evaluate(() => document.fonts.ready);
    await target.screenshot({
      path: resolve(process.env.TOUR_FRAMES, String(number++) + ".png"),
      animations: "disabled",
    });
  }
  const url = pathToFileURL(resolve("demo/index.html")).toString();
  await page.goto(url);
  await expect(page.locator(".ticket").first()).toContainText("Derya Yılmaz");
  await frame(page);
  const customer = await context.newPage();
  await customer.goto(url + "#customer");
  await expect(customer.locator("#start")).toBeVisible();
  await frame(customer);
  await customer.locator("#start button[type=submit]").click();
  await expect(customer.locator("#messages")).toContainText("iade");
  await frame(customer);
  const row = page.locator(".ticket").first();
  await expect(row).toContainText("Deniz Kaya");
  await row.click();
  await expect(page.locator(".suggestion")).toContainText("14 gün");
  await frame(page);
  await page.locator(".ref-doc").first().click();
  await expect(page.getByRole("dialog")).toContainText("14 gün");
  await frame(page);
  await page.getByRole("dialog").getByRole("button", { name: "Kapat" }).click();
  await page.getByRole("button", { name: "Taslağı kullan" }).click();
  await expect(page.getByLabel("Yanıt metni")).toHaveValue(/14 gün/);
  await frame(page);
  await page.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(customer.locator("#messages")).toContainText("14 gün");
  await frame(customer);
  await page.getByRole("button", { name: "Çöz", exact: true }).click();
  await expect(page.locator(".subject-row")).toContainText("Çözüldü");
  await page.getByTitle("Otomasyonlar", { exact: true }).click();
  await expect(page.locator(".ft-builder")).toBeVisible();
  await frame(page);
  await page.getByTitle("Raporlar", { exact: true }).click();
  await expect(page.locator(".metrics-fd")).toBeVisible();
  await frame(page);
});
