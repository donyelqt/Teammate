import { test, expect } from "@playwright/test";

// End-to-end collaborative flow on the seeded demo board. The demo shortcut
// signs in as a seeded user, so no OTP/mail interception is required (the
// OTP magic-link flow needs a mail catcher and is covered separately, if at
// all). Two clients on one board verify the realtime path.
test("full collaborative flow on the demo board", async ({ browser }) => {
  const ctx = await browser.newContext();
  const p1 = await ctx.newPage();
  await p1.goto("/sign-in");
  await p1.getByRole("button", { name: /try the demo board/i }).click();
  await expect(p1.getByText("Synced").first()).toBeVisible({ timeout: 30000 });

  // Create a card in client 1.
  await p1.getByText("+ Add a card").first().click();
  const cardTitle = `smoke-${Date.now()}`;
  await p1.locator('input[placeholder="Enter a card title…"]').first().fill(cardTitle);
  await p1.locator('input[placeholder="Enter a card title…"]').first().press("Enter");
  await expect(p1.getByText(cardTitle).first()).toBeVisible({ timeout: 10000 });

  // Edit the card in client 1.
  await p1.getByText(cardTitle).first().click();
  const editInput = p1.getByRole("textbox").last();
  await editInput.clear();
  await editInput.fill(`${cardTitle}-updated`);
  await editInput.press("Enter");
  await expect(p1.getByText(`${cardTitle}-updated`).first()).toBeVisible({ timeout: 10000 });

  // Client 2 opens the same board and sees the edit via realtime.
  const p2 = await ctx.newPage();
  await p2.goto("/board/eeeeeeee-9999-9999-9999-999999999999");
  await expect(p2.getByText("Synced").first()).toBeVisible({ timeout: 30000 });
  await expect(p2.getByText(`${cardTitle}-updated`).first()).toBeVisible({ timeout: 20000 });

  await ctx.close();
});
