import { test, expect, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const demo = pathToFileURL(resolve("demo/index.html")).toString();
const bot = (page: Page) => page.locator('#messages [data-from="assistant"]');
const representative = (page: Page) =>
  page.getByRole("button", { name: "Temsilciye bağlan" });
async function start(page: Page, message?: string) {
  await page.goto(demo + "#customer");
  if (message) await page.locator("#start [name=body]").fill(message);
  await page.locator("#start [type=submit]").click();
}
async function send(page: Page, message: string) {
  const input = page.locator("#reply textarea");
  await input.fill(message);
  await input.press("Enter");
}

test("a customer can resolve a return and reopen it with a follow-up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page);
  await expect(bot(page)).toContainText(/14 gün/);
  await expect(bot(page)).toContainText("AI asistan");
  await expect(representative(page)).toBeInViewport();
  await send(page, "9 gün önce teslim aldım, iade edebilir miyim?");
  await expect(bot(page).last()).toContainText("5 gün");
  await page.getByRole("button", { name: "Sorunum çözüldü" }).click();
  await expect(page.locator("#status")).toContainText("Çözüldü");
  await page.reload();
  await send(page, "İade kodunu nereden alabilirim?");
  await expect(bot(page)).toHaveCount(3);
  await expect(bot(page).last()).toContainText(/sipariş detay/i);
  await expect(representative(page)).toBeVisible();
});

test("a handover keeps the thread but pauses automation before and after a human reply", async ({
  page,
  context,
}) => {
  const desk = await context.newPage();
  await desk.goto(demo);
  await expect(desk.locator(".ticket").first()).toBeVisible();
  await start(page);
  await representative(page).click();
  await expect(page.locator("#status")).toContainText("Temsilci yanıtı");
  await expect(representative(page)).toBeHidden();
  await send(page, "Ürünümle ilgili başka bir sorum var.");
  await expect(bot(page)).toHaveCount(1);
  await desk.locator(".ticket").filter({ hasText: "Deniz Kaya" }).click();
  await expect(desk.locator(".stream")).toContainText(
    "Bir temsilciyle görüşmek istiyorum",
  );
  await desk.getByRole("button", { name: "İç not", exact: true }).click();
  await desk.getByLabel("İç not metni").fill("Sadece ekip için");
  await desk.getByRole("button", { name: "Not ekle" }).click();
  await expect(desk.locator(".stream")).toContainText("Sadece ekip için");
  await expect(page.locator("#messages")).not.toContainText("Sadece ekip için");
  await desk.getByRole("button", { name: "Yanıtla", exact: true }).click();
  await desk
    .getByLabel("Yanıt metni")
    .fill("Buradayım. Sorunuzu yazabilirsiniz.");
  await desk.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(page.locator('#messages [data-from="agent"]')).toContainText(
    "Buradayım",
  );
  await page.reload();
  await send(page, "Kargo ücreti nedir?");
  await expect(desk.locator(".stream")).toContainText("Kargo ücreti nedir?");
  await expect(bot(page)).toHaveCount(1);
});

test("direct requests reach the operator and sensitive details stay out of the ticket", async ({
  page,
}) => {
  await start(page, "Bir temsilciyle görüşmek istiyorum.");
  await expect(page.locator("#status")).toContainText("Temsilci yanıtı");
  await expect(bot(page)).toHaveCount(0);
  await send(page, "Doğrulama kodum 258963");
  await expect(page.getByRole("alert")).toContainText("silip");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "258963",
  );
});

test("a payment question gets help before a confirmed double charge needs review", async ({
  page,
}) => {
  await start(page, "Aynı sipariş için kartımdan iki kez para çekildi.");
  await expect(bot(page)).toContainText(/provizyon|kesinleş/);
  await expect(representative(page)).toBeVisible();
  await send(page, "İkisi de kesinleşti.");
  await expect(page.locator("#status")).toContainText("Temsilci yanıtı");
  await expect(bot(page).last()).not.toContainText(
    /iade ettim|yatırdım|iade edildi/,
  );
});

test("edited internal content is never sent as an automatic answer", async ({
  page,
  context,
}) => {
  await page.goto(demo);
  await page
    .locator(".rail")
    .getByTitle("Bilgi bankası", { exact: true })
    .click();
  await page
    .getByRole("button")
    .filter({ hasText: "İptal ve iade koşulları" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Belgeyi düzenle" }).click();
  await dialog
    .getByLabel("İçerik")
    .fill(
      "Teslim alınan ürünler 73 gün içinde faturası ve orijinal ambalajıyla iade edilebilir. Dahili deneme kodu ALFA.",
    );
  await dialog.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(dialog).toBeHidden();
  const visitor = await context.newPage();
  await start(visitor, "İade süresi kaç gün?");
  await expect(bot(visitor)).toHaveCount(1);
  await expect(bot(visitor)).not.toContainText(/73 gün|14 gün|ALFA/);
  await expect(visitor.locator("#status")).toContainText("Temsilci yanıtı");
});
