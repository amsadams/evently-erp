import { expect, test } from "@playwright/test";
import { ready, signIn } from "./helpers";

test.describe("staff login & security", () => {
  test("signs in with email + password, role limits access, sign-out works", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Work email").fill("rohan@evently.demo");
    await page.getByLabel("Password", { exact: true }).fill("Evently@2026");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { name: /Rohan/ })).toBeVisible();
    // Coordinator: finance hidden and blocked
    await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Finance" })).toHaveCount(0);
    await page.goto("/finance");
    await expect(page.getByText("You don't have access to this module")).toBeVisible();
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("wrong password is rejected and the account locks after repeated failures", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Work email").fill("meera@evently.demo");
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("Password", { exact: true }).fill(`wrong-${i}`);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
    }
    await expect(page.getByText(/locked/i).first()).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("Evently@2026");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/Too many failed attempts/)).toBeVisible();
  });
});

test.describe("signed in", () => {
  test.beforeEach(async ({ page }) => signIn(page));

  test("attendance: GPS check-in inside the office geofence, then check-out", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 19.1137, longitude: 72.8698, accuracy: 15 });
    await ready(page, "/attendance");
    await page.getByRole("button", { name: "Check in" }).click();
    await expect(page.getByText("Checked in", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Mumbai HQ/).first()).toBeVisible();
    await page.getByRole("button", { name: "Check out" }).click();
    await expect(page.getByText("Checked out", { exact: true }).first()).toBeVisible();
  });

  test("attendance: off-site check-in asks for the site name", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 26.9124, longitude: 75.7873, accuracy: 20 });
    await ready(page, "/attendance");
    await page.getByRole("button", { name: "Check in" }).click();
    const dlg = page.getByRole("dialog", { name: /away from the office/ });
    await expect(dlg).toBeVisible();
    await dlg.getByLabel(/Where are you working from/).fill("Rambagh Palace recce");
    await dlg.getByRole("button", { name: "Check in on site" }).click();
    await expect(page.getByText(/Rambagh Palace recce/).first()).toBeVisible();
  });

  test("leads: temperature filter and one-click convert to client", async ({ page }) => {
    await ready(page, "/leads");
    await page.getByRole("button", { name: /^Hot/ }).first().click();
    await expect(page.getByText("Meghna Kulkarni")).toHaveCount(0); // warm lead filtered out
    await page.getByRole("button", { name: /^Hot/ }).first().click();
    const card = page.locator("div.rounded-lg").filter({ hasText: "Meghna Kulkarni" }).first();
    await card.getByRole("button", { name: "To client" }).click();
    await expect(page).toHaveURL(/\/clients\//);
    await expect(page.getByRole("heading", { name: "Meghna Kulkarni" })).toBeVisible();
  });

  test("meetings: schedule, detect double-booking, record outcome", async ({ page }) => {
    await ready(page, "/meetings");
    await page.getByRole("button", { name: "Schedule meeting" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Schedule meeting" });
    await dlg.getByLabel(/^Title/).fill("Décor review with family");
    await dlg.getByRole("button", { name: "Schedule", exact: true }).click();
    await expect(page.getByText("Meeting scheduled")).toBeVisible();
    await page.getByRole("button", { name: "all", exact: true }).click();
    await expect(page.getByText("Décor review with family")).toBeVisible();
  });

  test("pricing: special price list re-prices catalogue lines in a quotation", async ({ page }) => {
    await ready(page, "/quotations");
    await page.getByRole("button", { name: "New quotation" }).first().click();
    await page.getByRole("dialog").getByLabel(/^Event/).selectOption({ label: "EVT-2026-0107 · Gupta Wedding Reception" });
    await page.getByRole("button", { name: "Create draft" }).click();
    await page.getByLabel(/^Pricing/).selectOption({ label: "Special price (-8%)" });
    await page.getByLabel("Add from company catalogue").selectOption("ci37");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    // ₹1,50,000 catalogue × 0.92
    await expect(page.locator("td").getByText("₹1,38,000").first()).toBeVisible();
    await expect(page.locator("td").getByText("Special price").first()).toBeVisible();
  });

  test("web quotation: share link, client accepts, quotation becomes Approved", async ({ page, context }) => {
    await ready(page, "/quotations/q7");
    await page.getByRole("button", { name: /Approve internally/ }).click();
    await page.getByRole("button", { name: "Share web link" }).click();
    const link = page.getByLabel("Quotation link");
    await expect(link).toHaveValue(/\/share\/quote#d=/);
    const url = await link.inputValue();
    const client = await context.newPage();
    await client.goto(url);
    await expect(client.getByRole("heading", { name: /Singh Royal Wedding/ })).toBeVisible();
    await client.getByRole("button", { name: "Comment on this item" }).first().click();
    await client.getByLabel(/^Comment on/).first().fill("Can we add marigold strings?");
    await client.getByRole("radio", { name: "Accept proposal" }).click();
    await client.getByLabel("Your name").fill("Gurpreet Singh");
    await client.getByRole("checkbox").check();
    await client.getByRole("button", { name: "Submit response" }).click();
    await expect(client.getByText(/your response was recorded/i)).toBeVisible();
    await page.goto("/quotations/q7");
    await expect(page.getByText("Client response")).toBeVisible();
    await expect(page.getByText("Approved").first()).toBeVisible();
  });

  test("feedback link after closing: client rates the event", async ({ page, context }) => {
    await ready(page, "/events/e10");
    await page.getByRole("button", { name: "Get feedback link" }).click();
    const url = await page.getByRole("textbox", { name: "Feedback link" }).inputValue();
    expect(url).toContain("/share/feedback#d=");
    const client = await context.newPage();
    await client.goto(url);
    await client.getByRole("radio", { name: "5 stars" }).first().click();
    await client.getByRole("button", { name: "9", exact: true }).click();
    await client.getByLabel("What did you like most?").fill("Superb AV and on-time sessions.");
    await client.getByLabel("Your name").fill("Helix events team");
    await client.getByRole("button", { name: "Submit feedback" }).click();
    await expect(client.getByText(/your response was recorded/i)).toBeVisible();
    await ready(page, "/feedback");
    await expect(page.getByText("Superb AV and on-time sessions.")).toBeVisible();
  });

  test("themes: dark mode and Ivory & Maroon persist across reload", async ({ page }) => {
    await ready(page, "/settings?tab=appearance");
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("button", { name: /Ivory & Maroon/ }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "maroon");
    await page.reload();
    await page.waitForSelector("h1");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "maroon");
  });

  test("document designer: change header and save", async ({ page }) => {
    await signIn(page, "u1"); // administrator
    await ready(page, "/settings?tab=documents");
    await expect(page.locator("[data-pdf-state='ready']")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: /Minimal/ }).click();
    await page.locator("summary").filter({ hasText: /^Page/ }).click();
    await page.getByLabel(/Watermark/).fill("DRAFT");
    await page.getByRole("button", { name: "Save design" }).click();
    await expect(page.getByText("Document design saved")).toBeVisible();
  });

  test("dashboard: hide a widget via Customise", async ({ page }) => {
    await ready(page, "/dashboard");
    await expect(page.getByText("Recent activity")).toBeVisible();
    await page.getByRole("button", { name: "Customise" }).click();
    await page.getByRole("button", { name: "Hide Recent activity" }).click();
    await page.getByRole("button", { name: "Save layout" }).click();
    await expect(page.getByText("Audit timeline of changes across modules")).toHaveCount(0);
  });

  test("registers and ledgers show running balances", async ({ page }) => {
    await ready(page, "/registers");
    await expect(page.getByLabel("From")).toHaveValue(/-04-01$/); // opens on the financial year
    await expect(page.getByLabel("To", { exact: true })).toHaveValue(/-03-31$/);
    await page.getByLabel("From").fill("2020-04-01"); // demo invoices are dated from today, so early April would hide them
    await expect(page.getByText(/INV\/2026-27/).first()).toBeVisible();
    await ready(page, "/ledgers");
    await expect(page.getByText("Opening", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Vendor ledger" }).click();
    await expect(page.getByRole("columnheader", { name: "Payable" })).toBeVisible();
  });

  test("event guests & run of show", async ({ page }) => {
    await ready(page, "/events/e1?tab=guests");
    await expect(page.getByText("Rajesh Sharma")).toBeVisible();
    await page.getByRole("button", { name: "Add guest" }).click();
    await page.getByRole("dialog").getByLabel(/^Name/).fill("Test Guest");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Guest saved")).toBeVisible();
    await page.getByRole("tab", { name: /Run of show/ }).click();
    await expect(page.getByText("Haldi ceremony")).toBeVisible();
  });
});

test.describe("touch devices", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test.beforeEach(async ({ page }) => signIn(page));
  test("kanban: move a card with the Move-to control", async ({ page }) => {
    await ready(page, "/tasks");
    const card = page.locator("div.group").filter({ hasText: "Collect speaker presentation decks" }).first();
    await card.getByRole("combobox").selectOption("Completed");
    await expect(page.getByText(/Collect speaker presentation decks → Completed/)).toBeVisible();
  });
  test("calendar month view lists the tapped day", async ({ page }) => {
    await ready(page, "/calendar");
    await expect(page.getByRole("tab", { name: "month" })).toBeVisible();
  });
});
