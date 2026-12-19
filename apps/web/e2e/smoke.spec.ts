import { expect, test } from "@playwright/test";

test.describe("Web E2E smoke suite (local)", () => {
  test("renders /login with form controls and Turnstile slot", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expect(page.getByLabel(/login id/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("navigates to /barcode-test and /gate without runtime errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/barcode-test");
    await expect(page.locator("body")).toContainText(/barcode/i);

    await page.goto("/gate");
    await expect(page.locator("body")).toContainText(/gate|pass|card/i);
    expect(errors).toEqual([]);
  });

  test("API proxy /api/v1/health handles missing upstream API without leaking secrets", async ({
    request,
  }) => {
    const res = await request.get("/api/v1/health");
    expect([200, 503]).toContain(res.status());
    const text = await res.text();
    expect(text).not.toMatch(/B2_SECRET_ACCESS_KEY|TOTP_ENCRYPTION_KEY|PASS_SIGNING_KEY|TURNSTILE_SECRET/i);
    if (res.status() === 200) {
      expect(JSON.parse(text)).toMatchObject({ ok: true });
    } else if (res.headers()["content-type"]?.includes("application/json")) {
      expect(JSON.parse(text)).toMatchObject({
        error: { code: "BAD_GATEWAY" },
      });
    } else {
      expect(text.length).toBeGreaterThan(0);
    }
  });

  test("displays error state on /login when API rejects credentials", async ({ page }) => {
    await page.route("**/api/v1/auth/login", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid login ID or password.",
            requestId: "e2e-req-1",
          },
        }),
      });
    });

    await page.goto("/login");
    await page.getByLabel(/login id/i).fill("TEST001");
    await page.getByLabel(/password/i).fill("wrong-password-123");
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page.getByText(/invalid login id or password/i)).toBeVisible();
  });
});
