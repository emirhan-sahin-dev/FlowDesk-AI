import { test, expect } from "@playwright/test";
import { resolve } from "node:path";

// Optional product photography from the disposable test database, never customer data.
test("desktop and mobile layouts keep all primary actions accessible", async ({
  page,
}) => {
  const record = process.env.GALLERY === "1";
  const shoot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    if (record)
      await page.screenshot({
        path: resolve("../docs", name + ".png"),
        animations: "disabled",
      });
  };
  await page.goto("/");
  await expect(page.getByText("Canlı bağlantı")).toBeVisible();
  await expect(page.locator(".channel").first()).toBeVisible();
  await shoot("inbox");
  for (const [nav, filename] of [
    ["Otomasyonlar", "automations"],
    ["Bilgi bankası", "knowledge"],
    ["Raporlar", "reports"],
  ]) {
    await page.locator(".rail").getByTitle(nav, { exact: true }).click();
    await expect(page.locator(".section-head h1")).toHaveText(nav);
    await shoot(filename);
  }
  await page.locator(".rail").getByTitle("Gelen kutusu").click();
  for (const width of [1366, 1280, 1152, 1024, 768, 712, 390]) {
    await page.setViewportSize({ width, height: width < 720 ? 844 : 768 });
    if (width === 712) await page.locator(".ticket").first().click();
    const row = page.locator(".thread-head");
    await expect(row).toBeVisible();
    expect(
      await row.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await expect(
      page.getByRole("button", { name: "Gönder", exact: true }),
    ).toBeInViewport();
  }
  await shoot("mobile");
  await page.goto("/customer");
  await expect(page.locator("#start")).toBeVisible();
  await shoot("customer");
});

test("both demo roles are legible and operable on the same desktop", async ({
  page,
  context,
}) => {
  const url = (await import("node:url"))
    .pathToFileURL(resolve("demo/index.html"))
    .toString();
  await page.goto(url);
  await expect(page.locator(".demo-foot")).toBeVisible();
  const customerPromise = context.waitForEvent("page");
  await page.locator(".customer-link").click();
  const customer = await customerPromise;
  await expect(customer.locator("#start")).toBeVisible();
  if (process.env.GALLERY === "1")
    await customer.screenshot({ path: resolve("../docs", "visitor.png") });
  await customer.locator("#start [type=submit]").click();
  await expect(customer.locator("#messages")).toContainText(/iade/);
  await expect(page.locator(".ticket").first()).toContainText("Deniz Kaya");
});
