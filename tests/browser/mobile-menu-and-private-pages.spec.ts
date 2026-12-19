import { test, expect } from "@playwright/test";
import { auditAccount } from "./audit-ui-fixtures";

// Site audit M1: on dashboard pages the mobile menu opened underneath the workspace navigation.
test("the mobile menu on a dashboard page opens above the workspace navigation", async ({ page, baseURL }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await auditAccount(page.request, baseURL!);
  for (const route of ["/account", "/account/settings"]) {
    await page.goto(route);
    await expect(page.locator(".reference-workspace-bar nav")).toBeVisible({ timeout: 45000 });
    const open = page.getByRole("button", { name: /Open menu$/ });
    await expect(open).toBeEnabled({ timeout: 45000 });
    await open.click();
    const menu = page.getByRole("navigation", { name: "Mobile navigation" });
    const links = menu.getByRole("link");
    await expect(links.first()).toBeVisible();
    // Every menu link is the topmost element at its own centre, so none is covered.
    for (const link of await links.all()) {
      expect(
        await link.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return !!top && (element === top || element.contains(top));
        }),
        `${route}: ${await link.textContent()}`,
      ).toBe(true);
    }
    await page.getByRole("button", { name: "Close menu" }).click();
  }
});

// Site audit M2: these private pages showed contradictory signed-out states instead of sign-in.
for (const route of ["/notifications", "/payments/history", "/staff", "/staff/listings", "/staff/tutors"])
  test(`a signed-out visitor to ${route} is sent to sign-in`, async ({ page }) => {
    await page.goto(route);
    // ADR0024: sign-in remembers the page to return to.
    await expect(page).toHaveURL((url) => url.pathname === "/auth/signin" && url.searchParams.get("next") === route, { timeout: 45000 });
    await expect(page.getByText("Loading notification preferences")).toHaveCount(0);
    await expect(page.getByText("No platform purchases yet")).toHaveCount(0);
  });
