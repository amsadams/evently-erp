import { expect, test, type Page } from "@playwright/test";
import { ready, signIn } from "./helpers";

const inside = async (page: Page, sel: ReturnType<Page["locator"]>) => {
  const b = (await sel.boundingBox())!; const w = page.viewportSize()!.width;
  expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w); return b;
};
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.use({ actionTimeout: 12_000 });

test.describe("reported problems stay fixed", () => {
  for (const width of [320, 390, 820, 1366]) test(`search is fully visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page); await ready(page, "/clients");
    expect((await inside(page, page.getByLabel("Search table"))).width).toBeGreaterThan(200);
    await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder("Search anything…");
    await input.fill("Sharma");
    expect((await inside(page, input)).width).toBeGreaterThan(180);
    const b = await inside(page, page.getByRole("dialog")); expect(b.y).toBeGreaterThanOrEqual(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("a dragged card stays under the pointer", async ({ page }) => {
    await signIn(page); await ready(page, "/tasks");
    const card = page.locator("#main div.cursor-grab").first();
    await card.scrollIntoViewIfNeeded();
    const b = (await card.boundingBox())!; const grab = { x: b.x + 60, y: b.y + 20 };
    await page.mouse.move(grab.x, grab.y); await page.mouse.down(); await page.mouse.move(grab.x + 30, grab.y + 20, { steps: 4 }); await page.mouse.move(grab.x + 220, grab.y + 90, { steps: 8 });
    const o = (await page.getByTestId("drag-overlay").boundingBox())!;
    expect(Math.abs(o.x - (b.x + 220))).toBeLessThan(12); expect(Math.abs(o.y - (b.y + 90))).toBeLessThan(12);
    await page.keyboard.press("Escape"); await page.mouse.up();
    // Letting go never opens the card; a plain click on the title does.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await card.getByRole("button").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("two open windows settle instead of rewriting each other", async ({ page, context }) => {
    await signIn(page); await ready(page, "/dashboard");
    const other = await context.newPage(); await signIn(other, "u3"); await ready(other, "/tasks");
    await page.waitForTimeout(1500);
    const watch = (p: Page) => p.evaluate(async () => { let n = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k: string, v: string) { if (k.startsWith("evently-erp")) n++; set.call(this, k, v); }; await new Promise((r) => setTimeout(r, 2500)); return n; });
    const [a, b] = await Promise.all([watch(page), watch(other)]);
    expect(a + b).toBeLessThanOrEqual(2);
  });

  test("PDF preview draws on a phone without a built-in PDF viewer", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page); await ready(page, "/quotations/q1");
    await page.getByRole("button", { name: /Preview|PDF/ }).first().click();
    await expect(page.locator("[data-pdf-state='ready'] canvas").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("dialog").locator("iframe")).toHaveCount(0);
  });
});

test("task shows its vendor", async ({ page }) => {
  await signIn(page); await ready(page, "/tasks");
  await page.getByText("Vendor confirmation call: Spice Route").first().click();
  await expect(page.getByRole("dialog").getByText("Spice Route", { exact: false }).nth(1)).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("link", { name: /^Call / })).toBeVisible();
});

test("meeting minutes: actions become tasks and the PDF opens", async ({ page }) => {
  await signIn(page); await ready(page, "/meetings");
  await page.getByRole("button", { name: "all", exact: true }).click();
  await page.getByRole("button", { name: /^Minutes:/ }).first().click();
  const dlg = page.getByRole("dialog", { name: "Meeting minutes" });
  await dlg.getByRole("button", { name: "Add action" }).click();
  await dlg.getByLabel("Action 2", { exact: true }).fill("Book the drone operator");
  await dlg.getByRole("button", { name: "Save minutes" }).click();
  await expect(page.getByText("Minutes saved")).toBeVisible();
  await page.getByRole("button", { name: /^Minutes:/ }).first().click();
  await page.getByRole("button", { name: "PDF" }).click();
  await expect(page.locator("[data-pdf-state='ready'] canvas").first()).toBeVisible({ timeout: 20_000 });
  await ready(page, "/tasks");
  await expect(page.getByText("Book the drone operator").first()).toBeVisible();
});

test("reminder appears before a lead follow-up while the app is open", async ({ page }) => {
  const day = new Date(); day.setDate(day.getDate() + 1); day.setHours(9, 30, 0, 0);
  await page.clock.install({ time: day });
  await signIn(page); await page.goto("/leads");
  await page.clock.runFor(2000);
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("evently-erp"))!; const s = JSON.parse(localStorage.getItem(k)!); const d = new Date(); const l = s.state.leads.find((x: { stage: string }) => !["Won", "Lost"].includes(x.stage)); l.name = "Reminder Test Lead"; l.followUpAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; l.followUpTime = "10:35"; localStorage.setItem(k, JSON.stringify(s)); });
  await page.reload(); await page.clock.runFor(2000);
  await expect(page.getByText(/^Follow up .*Reminder Test Lead/)).toHaveCount(0);
  await page.clock.fastForward(6 * 60_000); await page.clock.runFor(31_000);
  await page.getByRole("button", { name: /^Notifications/ }).first().click(); await page.clock.runFor(1000);
  await expect(page.getByText(/^Follow up in .*Reminder Test Lead/).first()).toBeVisible();
});

test("each document keeps its own design", async ({ page }) => {
  await signIn(page, "u1"); await ready(page, "/settings?tab=documents");
  await page.getByRole("button", { name: "Cue sheet" }).click();
  await page.getByRole("button", { name: "Call sheet" }).click();
  await page.locator("summary").filter({ hasText: /^Page/ }).click();
  await page.getByLabel("Orientation").selectOption("landscape");
  await expect.poll(async () => { const b = await page.locator("[data-pdf-state='ready'] canvas").first().boundingBox(); return b ? b.width > b.height : false; }, { timeout: 20_000 }).toBe(true);
  await page.getByRole("button", { name: "Save design" }).click();
  await expect(page.getByText("Document design saved")).toBeVisible();
  await page.waitForTimeout(400); await page.reload();
  await page.getByRole("button", { name: "Invoice", exact: true }).click();
  await page.locator("summary").filter({ hasText: /^Page/ }).click();
  await expect(page.getByLabel("Orientation")).toHaveValue("portrait");
  await page.getByRole("button", { name: /^Cue sheet/ }).click();
  await expect(page.getByLabel("Orientation")).toHaveValue("landscape");
});

test("rental store: a visitor on another device books, staff confirm, availability can be hidden", async ({ page, browser }) => {
  await signIn(page, "u1"); await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const link = async () => { await ready(page, "/inventory?tab=store"); await page.getByRole("button", { name: "Copy store link" }).click(); await expect(page.getByText("Store link copied")).toBeVisible(); return page.evaluate(() => navigator.clipboard.readText()); };
  const url = await link();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  const v = await phone.newPage(); await v.goto(url);
  await v.getByRole("button", { name: "Furniture", exact: true }).click();
  await expect(v.getByText("Generator 62 kVA")).toHaveCount(0);
  await v.getByRole("button", { name: "Add Lounge sofa set" }).click();
  await v.getByRole("button", { name: "Review request" }).click();
  await v.getByRole("button", { name: "Request booking" }).click();
  await expect(v.getByText("Enter a valid phone number")).toBeVisible();
  await v.getByLabel(/^Company name/).fill("Harbour Hotels"); await v.getByLabel(/^Phone number/).fill("+91 98200 55555");
  await v.getByRole("button", { name: "Request booking" }).click();
  const reply = await v.getByLabel("Response link").inputValue();
  expect(await overflow(v)).toBeLessThanOrEqual(0);
  expect(await v.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("evently-erp")))).toEqual([]); // no workspace left on a visitor's phone

  await page.goto(reply); await page.getByRole("button", { name: "Record this response" }).click();
  await expect(page.getByText("Response recorded")).toBeVisible();
  await ready(page, "/inventory?tab=bookings"); await page.getByText("Harbour Hotels").first().click();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("dialog").getByText("Confirmed", { exact: true })).toBeVisible();

  await ready(page, "/settings?tab=store"); await page.getByLabel("Show availability").uncheck(); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Store settings saved")).toBeVisible();
  await v.goto("about:blank"); await v.goto(await link());
  await expect(v.getByRole("button", { name: "Add Lounge sofa set" })).toBeVisible();
  await expect(v.getByText(/\d+ free$/)).toHaveCount(0);
  await v.goto("about:blank"); await v.goto("/store"); await expect(v.getByText("Open the full store link")).toBeVisible();
  await phone.close();
});

test("reports: every report opens for an administrator", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, "u1"); await ready(page, "/reports");
  const items = page.getByRole("navigation", { name: "Reports" }).getByRole("button");
  const n = await items.count(); expect(n).toBeGreaterThan(20);
  for (let i = 0; i < n; i++) { const t = await items.nth(i).innerText(); await items.nth(i).click(); await expect(page.getByRole("heading", { level: 2, name: t })).toBeVisible(); }
  await page.getByRole("button", { name: "PDF" }).click();
  await expect(page.locator("[data-pdf-state='ready'] canvas").first()).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("reports a role can't see are not reachable by address", async ({ page }) => {
  await signIn(page, "u5"); await ready(page, "/reports?r=attendance"); // finance: no attendance access
  await expect(page.getByRole("heading", { level: 2, name: "Attendance" })).toHaveCount(0);
  await signIn(page, "u3"); await page.goto("/reports?r=profit");
  await expect(page.getByText("You don't have access to this module")).toBeVisible();
});
