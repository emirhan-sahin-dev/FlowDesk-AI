import { expect, test, Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const demoURL = pathToFileURL(resolve("demo/index.html")).toString();
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const selectTicket = (p: Page, name: string) =>
  p.locator(".ticket").filter({ hasText: name }).click();
const subject = "İade koşulları hakkında";
const question = "Ürünümü kaç gün içinde iade edebilirim?";
async function newTicket(page: Page) {
  await page.locator(".list-head .create-fd").click();
  const form = page.getByRole("dialog");
  await form.locator("[name=subject]").fill(subject);
  await form.locator("[name=body]").fill(question);
  await btn(page, "Talep oluştur").click();
  await expect(page.locator(".subject-row")).toContainText(subject);
  await expect(page.locator(".suggestion>p")).toContainText("14 gün");
}
test("draft stays private, reply transitions to pending, customer follow-up reopens", async ({
  page,
}) => {
  await page.goto("/");
  await newTicket(page);
  await page.locator(".ref-doc").first().click();
  await expect(page.getByRole("dialog")).toContainText("14 gün");
  await btn(page, "Kapat").first().click();
  await btn(page, "Taslağı kullan").click();
  await expect(page.getByLabel("Yanıt metni")).toHaveValue(/14 gün/);
  await expect(page.locator(".stream .agent")).toHaveCount(0);
  await btn(page, "Gönder").click();
  await expect(page.locator(".subject-row")).toContainText("Beklemede");
  await expect(page.locator(".stream .agent")).toContainText("14 gün");
  await btn(page, "Çöz").click();
  await expect(page.locator(".subject-row")).toContainText("Çözüldü");
  await btn(page, "Müşteri mesajı").click();
  await page
    .locator("dialog textarea")
    .fill("Ödeme sırasında hata aldım, yardımcı olur musunuz?");
  await btn(page, "Mesajı ekle").click();
  await expect(page.locator(".subject-row")).toContainText("Açık");
  await expect(page.locator(".analysis")).toContainText("Olumsuz");
  await expect(page.getByLabel("Öncelik")).toHaveValue("high");
});
test("scoped tasks, assignments and workspace selection survive refresh", async ({
  page,
}) => {
  await page.goto("/");
  await selectTicket(page, "Derya Yılmaz");
  await page.getByLabel("Atanan").selectOption("m2");
  await expect(page.getByLabel("Atanan")).toHaveValue("m2");
  await page
    .locator(".details-fd>button")
    .filter({ hasText: "Görevler" })
    .click();
  const item = "Depo müdürü ile görüş";
  await page.getByPlaceholder("Görev adı").fill(item);
  await page.getByPlaceholder("Görev adı").press("Enter");
  await expect(page.getByText(item)).toBeVisible();
  await page.getByTitle("Görevler", { exact: true }).click();
  await page.getByLabel(item).click();
  // Controlled checkboxes reflect the committed server state.
  await expect(page.getByLabel(item)).toBeChecked();
  await page.reload();
  await page.getByTitle("Görevler", { exact: true }).click();
  await expect(page.getByLabel(item)).toBeChecked();
  await page.getByText(item).click();
  await expect(page.getByLabel("Atanan")).toHaveValue("m2");
  await page.locator(".work").click();
  await page.locator(".dropdown").getByText("Atlas").click();
  await expect(page.locator(".no-ticket")).toBeVisible();
  await page.reload();
  await expect(page.locator(".ticket")).toHaveCount(0);
  await page.locator(".work").click();
  await page.locator(".dropdown").getByText("Nova Studio").click();
  await expect(page.locator(".ticket").first()).toBeVisible();
});
test("customer and operator exchange messages without exposing internal notes", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByText("Canlı bağlantı")).toBeVisible();
  const visitor = await context.newPage();
  await visitor.goto("/customer");
  const start = visitor.locator("#start");
  for (const [name, value] of Object.entries({
    name: "Deneme Müşteri",
    email: "support@example.test",
    subject,
    body: question,
  })) {
    await start.locator("[name=" + name + "]").fill(value);
  }
  await start.getByRole("button", { name: "Görüşmeyi başlat" }).click();
  await expect(visitor.locator("#messages")).toContainText(question);
  await selectTicket(page, "Deneme Müşteri");
  await btn(page, "İç not").click();
  await page.getByLabel("İç not metni").fill("İç kontrol kaydı");
  await btn(page, "Not ekle").click();
  await expect(page.locator(".stream")).toContainText("İç kontrol kaydı");
  await btn(page, "Taslağı kullan").click();
  await btn(page, "Gönder").click();
  await expect(visitor.locator("#messages")).toContainText("14 gün");
  await expect(visitor.locator("#messages")).not.toContainText(
    "İç kontrol kaydı",
  );
  await visitor.locator("#reply textarea").fill("Teşekkürler!");
  await visitor.locator("#reply button").click();
  await expect(page.locator(".stream")).toContainText("Teşekkürler!");
});
test("mobile inbox and inspector on the portable demo", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(demoURL);
  await selectTicket(page, "Derya Yılmaz");
  await btn(page, "AI asistan").click();
  await btn(page, "Taslağı kullan").click();
  await expect(page.getByLabel("Yanıt metni")).toHaveValue(/Derya/);
  await btn(page, "Gönder").click();
  await expect(page.locator(".subject-row")).toContainText("Beklemede");
  await btn(page, "Gelen kutusuna dön").click();
  await page.reload();
  await selectTicket(page, "Derya Yılmaz");
  await expect(page.locator(".subject-row")).toContainText("Beklemede");
  expect(
    await page
      .locator(".conversation")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
});
test("portable demo runs without a network and filters across states", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.goto(demoURL);
  await newTicket(page);
  await page.getByPlaceholder("Taleplerde ara").fill("Derya");
  await expect(page.locator(".ticket")).toHaveCount(1);
  await btn(page, "Çözülen").click();
  await expect(page.locator(".ticket")).toHaveCount(0);
  await page.getByPlaceholder("Taleplerde ara").fill("");
  await expect(page.locator(".ticket")).toHaveCount(2);
});
test("portable demo syncs its customer view between two browser tabs", async ({
  page,
  context,
}) => {
  await page.goto(demoURL);
  await expect(page.locator(".ticket").first()).toBeVisible();
  const customer = await context.newPage();
  await customer.goto(demoURL + "#customer");
  await customer.locator("#start [name=name]").fill("Alp Deniz");
  await customer.locator("#start [name=body]").fill(question);
  await customer.locator("#start [name=subject]").fill(subject);
  await customer.locator("#start [name=email]").fill("alp@example.test");
  await customer.getByRole("button", { name: /Görüşmeyi başlat/ }).click();
  await selectTicket(page, "Alp Deniz");
  await btn(page, "Taslağı kullan").click();
  await btn(page, "Gönder").click();
  await expect(customer.locator("#messages")).toContainText("14 gün");
});
test("demo sign out, incorrect password and re-authentication", async ({
  page,
}) => {
  await page.goto("/");
  await btn(page, "Hesabım").click();
  await btn(page, "Çıkış yap").click();
  await expect(btn(page, "Giriş yap")).toBeVisible();
  await page.reload();
  await page.getByLabel("E-posta").fill("demo@flowdesk.local");
  await page.getByLabel("Parola").fill("not-the-demo-password");
  await btn(page, "Giriş yap").click();
  await expect(page.locator("form").getByRole("alert")).toContainText("hatalı");
  await page.getByLabel("Parola").fill("Flowdesk!2026");
  await btn(page, "Giriş yap").click();
  await expect(page.getByText("Canlı bağlantı")).toBeVisible();
});
test("an unsent note stays with the right ticket when navigating", async ({
  page,
}) => {
  await page.goto("/");
  await selectTicket(page, "Derya Yılmaz");
  await btn(page, "İç not").click();
  await page.getByLabel("İç not metni").fill("Taslak iç not");
  await selectTicket(page, "İrem Aksoy");
  await expect(page.getByLabel("Yanıt metni")).toHaveValue("");
  await selectTicket(page, "Derya Yılmaz");
  await btn(page, "İç not").click();
  await expect(page.getByLabel("İç not metni")).toHaveValue("Taslak iç not");
  await btn(page, "Yanıtla").click();
  await expect(page.getByLabel("Yanıt metni")).toHaveValue("");
});
