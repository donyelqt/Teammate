import { test, expect } from "@playwright/test";

const DEMO_EMAIL = "developer@teammate.local";
const DEMO_PASSWORD = "local-dev-password";
const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999";

test("held offline write replays and clears the saving state", async ({ page, context }) => {
  test.setTimeout(120000);
  await page.goto("/sign-in");
  await page.getByRole("button", { name: /try the demo board/i }).click();

  await expect(page.getByText("Synced", { exact: false })).toBeVisible({ timeout: 40000 });

  await context.setOffline(true);
  await page.getByRole("button", { name: /add a card/i }).first().click();
  const title = `offline-${Date.now()}`;
  await page.getByPlaceholder("Enter a card title…").fill(title);
  await page.getByRole("button", { name: /^add$/i }).click();

  await expect(page.getByText(title)).toBeVisible({ timeout: 5000 });
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000);
    const queued = await page.evaluate(() => {
      const raw = localStorage.getItem("offline-card-queue");
      return raw ? (JSON.parse(raw) as unknown[]).length : 0;
    });
    expect(queued, `still queued at tick ${i}`).toBe(1);
  }

  await context.setOffline(false);
  await expect(page.getByText("Synced", { exact: false })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

  const after = await page.evaluate(() => {
    const raw = localStorage.getItem("offline-card-queue");
    return raw ? (JSON.parse(raw) as unknown[]).length : 0;
  });
  expect(after).toBe(0);
});
