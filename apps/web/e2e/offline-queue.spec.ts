import { test, expect, type Page } from "@playwright/test";

function countQueuedWrites(page: Page): Promise<number> {
  return page.evaluate(() => {
    let total = 0;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key === "offline-card-queue" || key?.startsWith("offline-card-queue:")) {
        const raw = key ? localStorage.getItem(key) : null;
        const entries: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(entries)) total += entries.length;
      }
    }
    return total;
  });
}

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
    const queued = await countQueuedWrites(page);
    expect(queued, `still queued at tick ${i}`).toBe(1);
  }

  await context.setOffline(false);
  await expect(page.getByText("Synced", { exact: false })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

  const after = await countQueuedWrites(page);
  expect(after).toBe(0);
});
