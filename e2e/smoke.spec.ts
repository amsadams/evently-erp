import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const ROUTES = [
  "/dashboard", "/clients", "/clients/c1", "/leads", "/meetings", "/events", "/events/new", "/events/e1", "/events/e1?tab=vendors", "/events/e1?tab=finance", "/events/e1?tab=inventory",
  "/events/e1?tab=departments", "/events/e1?tab=guests", "/events/e1?tab=runofshow", "/events/e5",
  "/calendar", "/tasks", "/departments", "/inventory", "/vendors", "/vendors/v1", "/procurement", "/quotations", "/quotations/q1", "/quotations/q4", "/invoices", "/finance", "/reports",
  "/attendance", "/incentives", "/masters", "/masters/venues", "/registers", "/ledgers", "/feedback", "/responses", "/account",
  "/documents", "/notifications", "/settings", "/settings?tab=appearance", "/settings?tab=staff", "/settings?tab=users", "/settings?tab=documents", "/settings?tab=pricing",
  "/settings?tab=catalogue", "/settings?tab=numbering", "/settings?tab=workflow", "/settings?tab=audit", "/settings?tab=data", "/settings?tab=app", "/offline",
];

test.describe("every route renders without console errors", () => {
  test.beforeEach(async ({ page }) => signIn(page));
  for (const route of ROUTES) {
    test(route, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
      const res = await page.goto(route);
      expect(res?.status() ?? 200).toBeLessThan(400);
      await page.waitForSelector("h1", { timeout: 15_000 });
      await page.waitForTimeout(400);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/finance");
  await expect(page).toHaveURL(/\/login\?next=%2Ffinance/);
  await expect(page.getByRole("heading", { name: /Sign in to/ })).toBeVisible();
});

for (const vp of [{ name: "phone", width: 390, height: 820 }, { name: "tablet", width: 820, height: 1100 }]) {
  test(`${vp.name}: no horizontal page scroll on key screens`, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const r of ["/dashboard", "/events", "/events/e1", "/events/e1?tab=guests", "/quotations/q4", "/tasks", "/leads", "/calendar", "/meetings", "/attendance", "/registers", "/ledgers", "/settings?tab=documents", "/invoices"]) {
      await page.goto(r);
      await page.waitForSelector("h1");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${r} overflows by ${overflow}px at ${vp.width}px`).toBeLessThanOrEqual(1);
    }
  });
}

test("phone: search opens from the top bar icon", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/dashboard");
  await page.waitForSelector("h1");
  const btn = page.getByRole("button", { name: "Search", exact: true });
  await expect(btn).toBeVisible();
  const box = await page.locator("header").boundingBox();
  expect(box!.width).toBeLessThanOrEqual(360);
  await btn.click();
  await page.getByRole("textbox", { name: "Global search" }).fill("Sharma");
  await expect(page.getByRole("option").first()).toBeVisible();
});
