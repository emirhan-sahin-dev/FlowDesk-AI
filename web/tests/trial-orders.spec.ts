import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const file = resolve("demo/index.html");
const demo = pathToFileURL(file).toString() + "#try";
test("sample return needs confirmation, survives switching cards and resets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(demo);
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  const say = async (text: string) => {
    await page.locator("#try-form textarea").fill(text);
    await page.locator("#try-form textarea").press("Enter");
  };
  const reply = page.locator(".try-answer > p").last();
  await page.getByText("Örnek siparişlerim", { exact: true }).click();
  await page.getByRole("button", { name: /Lina keten/ }).click();
  await expect(reply).toContainText("5 gün");
  await say("İade etmek istiyorum");
  await expect(reply).toContainText("oluşturayım mı");
  await say("vazgeçtim");
  await expect(reply).toContainText("hiçbir değişiklik");
  await say("iade kodu oluştur");
  await page.getByRole("button", { name: "Evet, oluştur" }).click();
  await expect(reply).toContainText("DEMO-I-103");
  await page
    .getByRole("button", { name: "Örnek siparişler", exact: true })
    .click();
  await page.getByRole("button", { name: /Mira masa/ }).click();
  await say("iptal etmek istiyorum");
  await say("evet");
  await expect(reply).toContainText("onay bekliyor");
  await page
    .getByRole("button", { name: "Örnek siparişler", exact: true })
    .click();
  await page.getByRole("button", { name: /Ada duvar/ }).click();
  await say("bugün gelir mi");
  await expect(reply).toContainText("09.40");
  await page
    .getByRole("button", { name: "Örnek siparişler", exact: true })
    .click();
  await page.getByRole("button", { name: /Lina keten/ }).click();
  await expect(reply).toContainText("DEMO-I-103");
  await expect(
    page.getByRole("button", { name: "Gönder", exact: true }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Yeni sohbet", exact: true }).click();
  await page
    .getByRole("button", { name: "Yeni sohbet başlat", exact: true })
    .click();
  await expect(page.locator("body")).not.toContainText("DEMO-I-103");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(saved);
});
test("hybrid chat restricts remote input and falls back to the local engine", async ({
  page,
}) => {
  const calls: string[][] = [];
  const base = "https://flowdesk-test.invalid/";
  await page.route(base, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: readFileSync(file, "utf8").replace(
        "<title>",
        '<meta name="flowdesk-mode" content="hybrid"><title>',
      ),
    }),
  );
  await page.route(base + "api/support", (route) => {
    calls.push(route.request().postDataJSON().questions);
    if (calls.length === 1)
      return route.fulfill({
        json: {
          draft: "Onaylanan tutar aynı ödeme yöntemine döner.",
          model: "gpt-6-luna",
          sources: ["d1"],
          handoff: false,
        },
      });
    return route.fulfill({ status: 429, json: { local: "limit" } });
  });
  await page.goto(base + "#try");
  const reply = page.locator(".try-answer > p").last();
  const send = async (text: string) => {
    const n = await page.locator(".try-answer").count();
    const area = page.locator("#try-form textarea");
    await area.fill(text);
    await area.press("Enter");
    await expect(page.locator(".try-answer > p")).toHaveCount(n + 1);
  };
  await send("Merhaba ben Emirhan");
  await send(
    "Sepetim 850 TL. Ücretsiz kargo için ne kadar daha alışveriş yapmam lazım?",
  );
  await expect(reply).toContainText("150,01");
  expect(calls.length).toBe(0);
  await send("İadeye verdim ama geri ödeme onaylanınca hangi karta geçer?");
  await expect(reply).toContainText("aynı ödeme yöntemine");
  expect(calls).toHaveLength(1);
  expect(JSON.stringify(calls)).not.toContain("Emirhan");
  await send(
    "Kartımdan iki kez para çekilmiş ama biri provizyonda ne yapmam gerekiyor?",
  );
  await expect(reply).toContainText(/provizyon/i);
  expect(calls).toHaveLength(2);
  await page.getByRole("checkbox").uncheck();
  await send("Kargom teslim edildi görünüyor ama almadım");
  expect(calls).toHaveLength(2);
  await send("Şifremi unuttum nasıl yenilerim?");
  await expect(reply).toContainText(/unuttum/i);
});
