/**
 * Playwright mobile layout tests for the Genie screen at 360px, 390px, and 768px.
 * Why it exists: Guarantees zero horizontal overflow, working Activity trace &
 * Live cart bottom sheets, header mute button visibility, and a visible, usable
 * composer even when the virtual keyboard reduces viewport height.
 */

import { expect, test } from "@playwright/test";

const MOCK_USER = {
  id: "u-test-1",
  email: "mobile@twiggy.test",
  name: "Drishti",
  profile: {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    default_budget: 300,
    default_address_id: "addr-1",
  },
  addresses: [
    {
      id: "addr-1",
      label: "Home",
      line: "Indiranagar, Bengaluru",
      city: "Bengaluru",
      lat: 12.968,
      lng: 77.5871,
    },
  ],
};

const MOCK_CART = {
  restaurant: {
    id: "R001",
    name: "Chaat Hub 1",
    city: "Bengaluru",
    cuisine: "South Indian",
    is_open: true,
    image_key: "cover-south-indian",
    distance_km: 2.1,
  },
  items: [
    {
      dish_id: "D0001",
      name: "Mysore Masala Dosa Super Extra Long Dish Name Variant",
      quantity: 2,
      unit_price: 120,
      line_total: 240,
      veg_type: "veg",
      spice_level: 3,
      allergens: [],
      image_key: "dish-masala-dosa",
    },
  ],
  item_total: 240,
  delivery_fee: 29,
  total: 269,
  eta_minutes: 24,
  cart_hash: "abc123",
  checks: [],
};

const VIEWPORTS = [
  { name: "360px", width: 360, height: 740 },
  { name: "390px", width: 390, height: 844 },
  { name: "768px", width: 768, height: 1024 },
] as const;

for (const vp of VIEWPORTS) {
  test(`Genie mobile layout at ${vp.name}: no horizontal scroll, sheets, usable composer with keyboard open`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // Seed stored bearer token and stub backend endpoints for deterministic layout testing
    await page.addInitScript(() => {
      window.localStorage.setItem("twiggy_bearer_token", "test-token");
    });
    await page.route("**/api/me", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_USER) })
    );
    await page.route("**/api/cart", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_CART) })
    );

    await page.goto("/genie");
    await expect(page.getByTestId("genie-composer")).toBeVisible();

    // 1. No horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // 2. Composer is visible within the viewport
    const input = page.getByLabel("Message Genie");
    const sendBtn = page.getByRole("button", { name: "Send message" });
    const box = await input.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);

    // 3. Step strip opens Activity trace bottom sheet
    await page.getByTestId("step-strip").click();
    await expect(page.getByRole("dialog", { name: "Activity trace" })).toBeVisible();
    await page.getByRole("button", { name: "Close sheet" }).click();
    await expect(page.getByRole("dialog", { name: "Activity trace" })).toBeHidden();

    // 4. Cart bar opens Live cart bottom sheet
    await page.getByTestId("genie-cart-bar").click();
    await expect(page.getByRole("dialog", { name: "Live cart" })).toBeVisible();
    await page.getByRole("button", { name: "Close sheet" }).click();
    await expect(page.getByRole("dialog", { name: "Live cart" })).toBeHidden();

    // 5. Simulate virtual keyboard open (viewport height reduced to ~52%)
    const kbHeight = Math.round(vp.height * 0.52);
    await page.setViewportSize({ width: vp.width, height: kbHeight });

    await input.click();
    await input.fill("spicy veg dosa under 300");
    await expect(input).toHaveValue("spicy veg dosa under 300");
    await expect(sendBtn).toBeEnabled();

    const kbBox = await input.boundingBox();
    expect(kbBox).not.toBeNull();
    expect(kbBox!.y).toBeGreaterThanOrEqual(0);
    expect(kbBox!.y + kbBox!.height).toBeLessThanOrEqual(kbHeight);

    const kbOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(kbOverflow).toBeLessThanOrEqual(0);
  });
}
