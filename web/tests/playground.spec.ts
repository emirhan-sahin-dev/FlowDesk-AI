import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const demo = pathToFileURL(resolve("demo/index.html")).toString();

test("private trial answers both questions, cites their exact source and leaves no ticket", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.goto(demo + "#try");
  await expect(page.locator(".try-example")).toHaveCount(4);
  const capture = () => page.evaluate(() => JSON.stringify(localStorage));
  const before = await capture();
  await page.getByRole("button", { name: "İade ve geri ödeme" }).click();
  const answers = page.locator(".try-answer");
  await expect(answers).toHaveCount(1);
  const first = answers.first();
  await expect(first.locator(":scope > p")).toContainText("14 gün");
  await expect(first.locator(":scope > p")).toContainText(/3[–-]7 iş gün/);
  const policy = first
    .locator(".try-source")
    .filter({ hasText: "İptal ve iade koşulları" });
  await policy.locator("summary").click();
  await expect(
    policy.locator("blockquote").filter({ hasText: "14 gün" }),
  ).toBeVisible();
  await expect(
    policy.locator("blockquote").filter({ hasText: /3[–-]7 iş gün/ }),
  ).toBeVisible();

  const question = "İade kodunu nasıl alırım?";
  await page.getByRole("button", { name: question }).click();
  const composer = page.locator("#try-form textarea");
  await expect(composer).toHaveValue(question);
  await expect(answers).toHaveCount(1);
  await composer.press("Enter");
  await expect(answers).toHaveCount(2);
  await expect(answers.last()).toContainText("İade talebi ve gönderim kodu");
  await expect(answers.last().locator(":scope > p")).not.toContainText(
    "Merhaba Deniz",
  );
  expect(await capture()).toBe(before);
  await page.getByRole("button", { name: "Yeni sohbet", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Yeni sohbet başlat" })
    .click();
  await expect(answers).toHaveCount(0);
  await expect(page.locator(".try-example")).toHaveCount(4);
  expect(await capture()).toBe(before);
});

test("the demo operator can inspect evidence while a customer sees only confirmed messages", async ({
  page,
  context,
}) => {
  await page.goto(demo);
  await expect(page.locator(".ticket").first()).toBeVisible();
  const customer = await context.newPage();
  await customer.goto(demo + "#customer");
  await customer
    .getByRole("button", { name: "Çift çekim", exact: true })
    .click();
  await expect(customer.locator("#start [name=body]")).toHaveValue(/iki kez/);
  await customer.locator("#start [type=submit]").click();
  const row = page.locator(".ticket").filter({ hasText: "Deniz Kaya" });
  await row.click();
  const inspector = page.locator(".answer-details");
  await expect(inspector.locator(".answer-confidence")).toBeVisible();
  await expect(inspector.locator(".answer-facts")).toBeHidden();
  await inspector.locator("summary").click();
  await expect(inspector).toContainText("Önerilen adım");
  await expect(inspector.locator("blockquote").first()).toBeVisible();
  await inspector
    .getByRole("button", { name: "Mükerrer ödeme ve provizyon" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("kesinleş");
  await page.getByRole("dialog").getByRole("button", { name: "Kapat" }).click();
  await page.getByRole("button", { name: "Taslağı kullan" }).click();
  await expect(page.getByLabel("Yanıt metni")).toHaveValue(/kart numarası/i);
  await expect(customer.locator("#messages [data-from=agent]")).toHaveCount(0);
  await expect(customer.locator("#messages [data-from=assistant]")).toHaveCount(1);
  await expect(customer.locator(".answer-facts,.try-answer")).toHaveCount(0);
  await page.getByRole("button", { name: "Gönder", exact: true }).click();
  await expect(customer.locator('#messages [data-from="agent"]')).toContainText(
    /kart numarası/i,
  );
});

test("phone chat keeps order context across a reference-only follow-up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(demo + "#try");
  await page.getByRole("button", { name: "Gecikme ve iptal" }).click();
  const send = page.locator("#try-form button");
  await expect(send).toBeInViewport();
  const replies = page.locator(".try-answer");
  await expect(replies.first()).toContainText(/iptal/i);
  await page.getByRole("button", { name: "Sipariş numaram NS-4821." }).click();
  await send.click();
  await expect(replies).toHaveCount(2);
  await expect(replies.last().locator(":scope > p")).toContainText(/doğrulan/);
  await expect(replies.last().locator(":scope > p")).not.toContainText(
    /iptal edildi/,
  );
  await expect(send).toBeInViewport();
  const overflow = await page
    .locator(".try-panel")
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("private trial remembers an introduction, computes a shortfall, and does not expose a real order", async ({
  page,
}) => {
  await page.goto(demo + "#try");
  const input = page.locator("#try-form textarea");
  const reply = page.locator(".try-answer > p").last();
  async function ask(text: string) {
    await input.fill(text);
    await input.press("Enter");
    await expect(page.locator(".try-question").last()).toHaveText(text);
  }
  await ask("Merhaba ben Emirhan");
  await expect(reply).toContainText("Emirhan");
  await ask("Kargo ücreti nedir?");
  await expect(reply).toContainText("1.000 TL");
  await ask("Sepetim 850 TL");
  await expect(reply).toContainText("150 TL");
  await ask("Peki ya 1.200 TL?");
  await expect(reply).toContainText("karşılıyor");
  await ask("Benim adım neydi?");
  await expect(reply).toContainText("Emirhan");
  await ask("9 gün önce teslim aldım, iade edebilir miyim?");
  await expect(reply).toContainText("5 gününüz");
  await ask("Adımı unut");
  await ask("Benim adım neydi?");
  await expect(reply).not.toContainText("Emirhan");
  await ask("Sipariş NS-4821 kargoya verildi mi?");
  await expect(reply).not.toContainText(/Luna|Derya|Hazırlanıyor/i);
  await page.reload();
  await expect(page.locator(".try-question")).toHaveCount(0);
});
