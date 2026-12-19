import { test, expect } from "@playwright/test";

test("full collaborative flow on the demo board", async ({ browser }) => {
  const ctx = await browser.newContext();
  const p1 = await ctx.newPage();
  await p1.goto("/sign-in");
  await p1.getByRole("button", { name: /try the demo board/i }).click();
  await expect(p1.getByText("Synced").first()).toBeVisible({ timeout: 30000 });

  await p1.getByText("+ Add a card").first().click();
  const cardTitle = `smoke-${Date.now()}`;
  await p1.locator('input[placeholder="Enter a card title…"]').first().fill(cardTitle);
  await p1.locator('input[placeholder="Enter a card title…"]').first().press("Enter");
  await expect(p1.getByText(cardTitle).first()).toBeVisible({ timeout: 10000 });

  await p1.getByText(cardTitle).first().click();
  const editInput = p1.getByRole("textbox").last();
  await editInput.clear();
  await editInput.fill(`${cardTitle}-updated`);
  await editInput.press("Enter");
  await expect(p1.getByText(`${cardTitle}-updated`).first()).toBeVisible({ timeout: 10000 });

  const p2 = await ctx.newPage();
  await p2.goto("/board/eeeeeeee-9999-9999-9999-999999999999");
  await expect(p2.getByText("Synced").first()).toBeVisible({ timeout: 30000 });
  await expect(p2.getByText(`${cardTitle}-updated`).first()).toBeVisible({ timeout: 20000 });

  await ctx.close();
});
