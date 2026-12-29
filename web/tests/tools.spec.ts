import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

function button(scope: Locator | Page, name: string) {
  return scope.getByRole("button", { name, exact: true });
}

async function go(page: Page, name: string) {
  await expect(page.locator(".desk")).toBeVisible();
  const menu = button(page, "Menü");
  if (await menu.isVisible()) await menu.click();
  await page.locator(".rail").getByTitle(name, { exact: true }).click();
  await expect(page.locator(".fd-tools")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("a team member can find, read and edit a new knowledge article", async ({
  page,
}) => {
  const title = "Teslimat " + randomUUID().slice(0, 8);
  const text = "Kırılabilir ürünler çift kutuyla gönderilir.";
  await go(page, "Bilgi bankası");
  await button(page, "Yeni belge").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Belge başlığı").fill(title);
  await dialog.getByLabel("İçerik").fill(text);
  await button(dialog, "Kaydet").click();
  await expect(dialog).toBeHidden();
  await page.getByLabel("Belgelerde ara").fill("çift kutu");
  const row = page.getByRole("button").filter({ hasText: title });
  await row.click();
  await expect(dialog.getByText(text)).toBeVisible();
  await button(dialog, "Belgeyi düzenle").click();
  await dialog.getByLabel("İçerik").fill("Ürünler özel ambalajla gönderilir.");
  await button(dialog, "Kaydet").click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Belgelerde ara").fill(title);
  await expect(row).toContainText("özel ambalaj");
  await row.click();
  await button(dialog, "Belgeyi düzenle").click();
  await button(dialog, "Sil").click();
  await button(dialog, "Kalıcı olarak sil").click();
  await expect(page.getByText("Eşleşen belge yok")).toBeVisible();
});

test("upload dialog rejects unsupported formats and accepts UTF-8 text", async ({
  page,
}) => {
  const name = "notes-" + randomUUID().slice(0, 8);
  const payload = Buffer.from("Ödemeler kredi kartıyla yapılır.");
  await go(page, "Bilgi bankası");
  await button(page, "Dosya yükle").click();
  const dialog = page.getByRole("dialog");
  const file = dialog.locator("input[type=file]");
  await file.setInputFiles({
    name: name + ".bin",
    mimeType: "application/octet-stream",
    buffer: payload,
  });
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(button(dialog, "Bilgi bankasına ekle")).toBeDisabled();
  await file.setInputFiles({
    name: name + ".txt",
    mimeType: "text/plain",
    buffer: payload,
  });
  await button(dialog, "Bilgi bankasına ekle").click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("button").filter({ hasText: name });
  await expect(row).toContainText("kredi kartıyla");
  await row.click();
  await button(dialog, "Belgeyi düzenle").click();
  await button(dialog, "Sil").click();
  await button(dialog, "Kalıcı olarak sil").click();
  await expect(row).toHaveCount(0);
});

test("an assistant configuration preserves its department, tone and enabled state", async ({
  page,
}) => {
  const name = "Asistan " + randomUUID().slice(0, 8);
  await go(page, "AI asistanları");
  await button(page, "Yeni asistan").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Asistan adı").fill(name);
  await dialog.getByLabel("Yanıt üslubu").selectOption("concise");
  await dialog.getByLabel("Departman").selectOption("Tümü");
  await dialog
    .getByLabel("Özel talimatlar")
    .fill("Yalnızca belgelenmiş süreleri kullan.");
  const active = dialog.getByRole("switch");
  if ((await active.getAttribute("aria-checked")) === "true")
    await active.click();
  await button(dialog, "Kaydet").click();
  await expect(dialog).toBeHidden();
  const card = page.getByRole("article").filter({ hasText: name });
  await expect(card).toContainText("Kısa ve net");
  await expect(card.getByRole("switch")).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await button(card, "Asistanı düzenle").click();
  await expect(dialog.getByLabel("Departman")).toHaveValue("Tümü");
  await expect(dialog.getByLabel("Özel talimatlar")).toHaveValue(
    "Yalnızca belgelenmiş süreleri kullan.",
  );
  await button(dialog, "Sil").click();
  await button(dialog, "Kalıcı olarak sil").click();
  await expect(card).toHaveCount(0);
});

test("a disabled automation can be saved, loaded and removed", async ({
  page,
}) => {
  const name = "Son kontrol " + randomUUID().slice(0, 8);
  await go(page, "Otomasyonlar");
  await button(page, "Yeni kural").click();
  await page.getByLabel("Kural adı").fill(name);
  await page.getByLabel("Tetikleyici", { exact: true }).selectOption("idle");
  await page.getByLabel("İşlem", { exact: true }).selectOption("task");
  await page.getByLabel("Görev başlığı").fill("Talebi gözden geçir");
  await page.getByRole("switch", { name: "Kural etkin" }).click();
  await button(page, "Kuralı kaydet").click();
  const row = page.getByRole("button").filter({ hasText: name });
  await expect(row).toHaveAttribute("aria-current", "true");
  await page.reload();
  await go(page, "Otomasyonlar");
  await row.click();
  await expect(
    page.getByRole("switch", { name: "Kural etkin" }),
  ).toHaveAttribute("aria-checked", "false");
  await expect(page.getByLabel("Görev başlığı")).toHaveValue(
    "Talebi gözden geçir",
  );
  await button(page, "Sil").click();
  await button(page.getByRole("dialog"), "Kalıcı olarak sil").click();
  await expect(row).toHaveCount(0);
});

test("admin can create and remove a scoped agent login and inspect the webhook schema", async ({
  page,
}) => {
  const nonce = randomUUID().slice(0, 8);
  const name = "Test " + nonce;
  await go(page, "Ayarlar");
  await button(page, "Üye ekle").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Ad soyad").fill(name);
  await dialog.getByLabel("E-posta").fill("team-" + nonce + "@example.test");
  const password = dialog.getByLabel("Parola", { exact: true });
  if (await password.count()) await password.fill(randomUUID());
  await button(dialog, "Üye ekle").click();
  await expect(dialog).toBeHidden();
  await button(page, name + " üyesini düzenle").click();
  await expect(dialog.getByLabel("Rol", { exact: true })).toHaveValue("agent");
  await button(dialog, "Sil").click();
  await button(dialog, "Kalıcı olarak sil").click();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await button(page, "Entegrasyonlar").click();
  await expect(page.locator(".ft-code pre")).toContainText('"eventId"');
});

test("tools fit a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const key of [
    "Ayarlar",
    "Otomasyonlar",
    "Bilgi bankası",
    "AI asistanları",
  ]) {
    await go(page, key);
    await expect(page.locator(".fd-tools")).toBeInViewport();
    const overflow = await page
      .locator(".fd-tools")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow, key).toBeLessThanOrEqual(1);
  }
});
