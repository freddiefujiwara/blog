import { expect, test } from "@playwright/test";
import { GAS, execUrl } from "./apps.js";

test.skip(!process.env.BLOG_LOCAL_STAGING, "requires the locally served staging bundle");
test.use({
  baseURL: "http://127.0.0.1:4173",
  launchOptions: process.env.BLOG_CHROMIUM_PATH
    ? { executablePath: process.env.BLOG_CHROMIUM_PATH }
    : {},
});

test("the branch preview keeps the sign-in gate and never reads production", async ({ page }) => {
  const requests = [];
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.route("https://script.google.com/**", async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ json: { error: "unauthorized" } });
  });
  const response = await page.goto("/blog/staging/");
  expect(response?.status()).toBe(200);
  await expect(page.getByText("STAGING｜", { exact: true })).toBeVisible();
  await expect(page.locator(".login-gate")).toBeVisible();
  await expect(page.locator(".layout")).toHaveCount(0);
  expect(requests.every((url) => url.startsWith(execUrl(GAS.blog.staging)))).toBe(true);
});

test("an article share is a standalone, read-only page and rechecks on reload", async ({ page }) => {
  const token = "a1." + "f".repeat(64);
  const calls = [];
  let revoked = false;
  await page.route("https://script.google.com/**", async (route) => {
    const req = route.request();
    calls.push({ url: req.url(), method: req.method(), body: req.postDataJSON() });
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: revoked ? { error: "unavailable" } : {
        title: "Fixture draft",
        markdown: "## First\n\n[Other draft](/blog/staging/another)\n\n" +
          "![Fixture image](https://article-share.invalid/image/0)\n\n## Second\n\n## Third",
        images: [{ type: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bFJ8AAAAASUVORK5CYII=" }],
      },
    });
  });

  const response = await page.goto(`/blog/staging/share/#${token}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Fixture draft" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Fixture image" })).toBeVisible();
  await expect.poll(() => page.getByRole("img", { name: "Fixture image" }).evaluate(img => img.naturalWidth)).toBe(1);
  expect(page.url()).not.toContain(token);
  await expect(page.getByRole("link", { name: "Other draft" })).toHaveCount(0);
  await expect(page.getByText("STAGING｜", { exact: true })).toHaveCount(0);
  await expect(page.locator("a").filter({ hasText: "RSS" })).toHaveCount(0);
  await page.getByRole("link", { name: "Second" }).click();
  expect(new URL(page.url()).hash).toMatch(/^#h-/);
  revoked = true;
  await page.reload();
  await expect(page.getByText("この共有リンクは開けません。")).toBeVisible();
  await expect(page.getByText("Fixture draft")).toHaveCount(0);
  expect(calls).toEqual(Array.from({ length: 2 }, () => ({
    url: execUrl(GAS.blog.staging), method: "POST",
    body: { action: "read_article_share", token },
  })));
});

test("a valid site magic link survives an expired owner session", async ({ page }) => {
  const share = "fixture-site-share";
  let rejectedOwnerRead = false;
  let acceptedGuestRead = false;
  await page.addInitScript(() => {
    localStorage.setItem("blog:session:v1:staging", "expired-fixture-session");
  });
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.route(`${execUrl(GAS.blog.staging)}**`, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const headers = { "access-control-allow-origin": "*" };
    if (params.get("o") === "rss") {
      await route.fulfill({ headers, body: "<rss><channel></channel></rss>" });
    } else if (params.get("session_token") === "expired-fixture-session") {
      rejectedOwnerRead = true;
      await route.fulfill({ headers, json: { error: "unauthorized" } });
    } else if (params.get("share_token") === share) {
      acceptedGuestRead = true;
      const id = "fixture-article";
      await route.fulfill({ headers, json: params.has("id")
        ? { id, title: "Guest-visible draft", markdown: "Fixture body" }
        : { ids: [id], titles: { [id]: "Guest-visible draft" }, article_cache: [], tags: {} }
      });
    } else {
      await route.fulfill({ headers, json: { error: "unauthorized" } });
    }
  });

  await page.goto(`/blog/staging/#share=${share}`);
  await expect(page.locator(".layout")).toBeVisible();
  await expect.poll(() => acceptedGuestRead).toBe(true);
  expect(rejectedOwnerRead).toBe(true);
  await expect(page.locator(".login-gate")).toHaveCount(0);
  await expect(page.locator(".share-admin")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "この記事だけ共有" })).toHaveCount(0);
});
