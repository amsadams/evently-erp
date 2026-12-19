import type { Page } from "@playwright/test";

/** Starts every navigation with a signed-in device session (the login flow itself is covered in auth.spec.ts). */
export async function signIn(page: Page, userId = "u2") {
  await page.addInitScript((uid) => {
    if (sessionStorage.getItem("e2e-signed-out")) return;
    const now = Date.now();
    localStorage.setItem("evently-session", JSON.stringify({ userId: uid, issuedAt: now, lastActive: now, remember: true, id: "e2e" }));
  }, userId);
}

export async function ready(page: Page, url: string) {
  await page.goto(url);
  await page.waitForSelector("h1");
}
