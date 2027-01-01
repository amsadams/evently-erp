import { expect, test } from "@playwright/test";
import { ready, signIn } from "./helpers";

test("a manager can't touch administrator accounts or hand out the administrator role", async ({ page }) => {
  await signIn(page, "u2");
  await ready(page, "/settings?tab=staff");
  const admin = page.getByRole("row").filter({ hasText: "aarav@evently.demo" });
  await expect(admin.getByText("Managed by administrators")).toBeVisible();
  await expect(admin.getByRole("button")).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: "rohan@evently.demo" }).getByRole("button", { name: "Edit" }).click();
  const role = page.getByRole("dialog").getByLabel(/^Role/);
  await expect(role.locator("option", { hasText: "Finance" })).toHaveCount(1);
  await expect(role.locator("option", { hasText: "Administrator" })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("row").filter({ hasText: "priya@evently.demo" }).getByRole("button", { name: "Edit" }).click();
  await expect(role.locator("option")).toHaveText(["Manager"]);
});

test("an advance and a credit note lower what the client owes", async ({ page }) => {
  await signIn(page, "u2");
  // e1 holds ₹5,00,000 paid on a proforma that no tax invoice has used.
  await ready(page, "/events/e1?tab=finance");
  await expect(page.getByText(/₹5,00,000 advance not applied/)).toBeVisible();
  await page.getByRole("button", { name: "Create invoice" }).click();
  const dialog = page.getByRole("dialog");
  const use = dialog.getByLabel(/Adjust the advance already received/);
  await expect(use).not.toBeChecked(); // billing a milestone leaves the advance alone
  await dialog.getByLabel("Bill for").selectOption({ label: "Custom amount…" });
  await expect(use).toBeChecked();
  await dialog.getByLabel("Amount").fill("1000000");
  await expect(dialog.getByText("₹6,80,000")).toBeVisible(); // 11,80,000 less 5,00,000
  await dialog.getByRole("button", { name: "Issue document" }).click();
  const row = page.getByRole("row").filter({ hasText: "₹5,00,000 advance" });
  await expect(row.getByText("₹6,80,000")).toBeVisible();
  await expect(page.getByText(/advance not applied/)).toHaveCount(0);

  await row.getByRole("button", { name: "Credit note" }).click();
  await page.getByLabel(/Credit amount/).fill("1180001");
  await page.getByLabel(/Reason/).fill("Reduced scope");
  await page.getByRole("button", { name: "Issue credit note" }).click();
  await expect(page.getByText("More than is left to credit")).toBeVisible();
  await page.getByLabel(/Credit amount/).fill("118000");
  await page.getByRole("button", { name: "Issue credit note" }).click();
  await expect(row.getByText("₹5,62,000")).toBeVisible();
  await expect(row.getByText("₹1,18,000 credited")).toBeVisible();
});

test("an advance can be applied to an invoice that is already issued", async ({ page }) => {
  await signIn(page, "u2");
  await ready(page, "/events/e1?tab=finance");
  await page.getByRole("button", { name: "Create invoice" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Issue document" }).click();
  await page.getByRole("button", { name: "Apply advance" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Apply advance" }).click();
  await expect(page.getByText("₹5,00,000 advance", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply advance" })).toHaveCount(0);
});
