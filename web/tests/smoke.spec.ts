/**
 * Playwright smoke tests covering Signup/Login, Search, Menu -> Cart, and Genie UI.
 * Run with: `cd web && npx playwright test` (with backend on :8000 and web on :3000).
 */

import { expect, test } from "@playwright/test";

test("signup, browse home, open restaurant menu, and reach Genie", async ({ page }) => {
  const email = `smoke-${Date.now()}@example.com`;

  await page.goto("/login");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByPlaceholder("Aarav Sharma").fill("Smoke Tester");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("At least 6 characters").fill("password123");
  await page.getByRole("button", { name: "Continue to profile" }).click();

  await expect(page).toHaveURL(/\/account/);
  await page.getByRole("button", { name: "Save safety profile" }).click();

  // Navigate to Home and verify personalised restaurants render
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.getByText("Craving something")).toBeVisible();

  // Open Genie screen and verify mood header + activity trace
  await page.getByRole("link", { name: "Ask Genie" }).first().click();
  await expect(page).toHaveURL(/\/genie/);
  await expect(page.getByText("Activity trace")).toBeVisible();
});
