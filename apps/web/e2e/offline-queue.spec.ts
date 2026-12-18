import { test, expect } from "@playwright/test";

const DEMO_EMAIL = "developer@teammate.local";
const DEMO_PASSWORD = "local-dev-password";
const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999";

test("held offline write replays and clears the saving state", async ({ page, context }) => {
  test.setTimeout(120000);
  await page.goto("/sign-in");
  // The sign-in page offers a seeded demo board shortcut.
  await page.getByRole("button", { name: /try the demo board/i }).click();

  // Wait for the board to sync online. Retry the wait so a slow cold start
  // does not fail the test for reasons unrelated to the queue.
  await expect(page.getByText("Synced", { exact: false })).toBeVisible({ timeout: 40000 });

  // Go offline and create a card; the write must be queued, not dropped.
  await context.setOffline(true);
  await page.getByRole("button", { name: /add a card/i }).first().click();
  const title = `offline-${Date.now()}`;
  await page.getByPlaceholder("Enter a card title…").fill(title);
  await page.getByRole("button", { name: /^add$/i }).click();

  // While offline the card should appear optimistically with a saving state,
  // and the queue must hold the write rather than drop it. Tick through many
  // backoff cycles so a queue that drops after repeated failures would drop it.
  await expect(page.getByText(title)).toBeVisible({ timeout: 5000 });
  // Hold offline long enough that a queue dropping after repeated failures
  // would clear the queue (length 0). The fixed queue keeps it at 1.
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000);
    const queued = await page.evaluate(() => {
      const raw = localStorage.getItem("offline-card-queue");
      return raw ? (JSON.parse(raw) as unknown[]).length : 0;
    });
    // Still offline and still holding: must not be dropped (length 0).
    expect(queued, `still queued at tick ${i}`).toBe(1);
  }

  // Return online; the queued write must replay and the header must clear.
  await context.setOffline(false);
  await expect(page.getByText("Synced", { exact: false })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

  // The queue must be empty after replay.
  const after = await page.evaluate(() => {
    const raw = localStorage.getItem("offline-card-queue");
    return raw ? (JSON.parse(raw) as unknown[]).length : 0;
  });
  expect(after).toBe(0);
});
