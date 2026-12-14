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

// A new staging draft may not have a generated article shell. Exercise the
// actual Pages 404 -> staging index -> restored URL path, not Vite's SPA fallback.
for (const { lang, prefix, title, body } of [
  { lang: "ja", prefix: "", title: "テスト用の下書き", body: "これは日本語の本文です。" },
  { lang: "en", prefix: "en/", title: "Fixture draft in English", body: "This is the English article body." },
]) {
  test(`a staging magic link opens the ${lang} article directly without a shell`, async ({ page }) => {
    const id = "fixture-bilingual-draft";
    const share = "fixture-site-share";
    const path = `/blog/staging/${prefix}${id}`;
    const endpoint = execUrl(GAS.blog.staging);
    const reads = [];
    const unexpectedBackends = [];
    let fallbackServed = false;

    // An explicit English URL must win even with a Japanese browser language.
    await page.addInitScript(() => {
      localStorage.setItem("site:lang:v1:staging", "ja");
    });
    await page.route(/^https:\/\/(accounts\.google\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|www\.googletagmanager\.com|www\.google-analytics\.com)\//, (route) => route.abort());
    await page.route((url) => url.pathname === path, async (route) => {
      if (!route.request().isNavigationRequest()) return route.fulfill({ status: 404 });
      const fallback = await route.fetch({ url: new URL("/blog/staging/404.html", route.request().url()).href });
      expect(fallback.status()).toBe(200);
      fallbackServed = true;
      await route.fulfill({ response: fallback, status: 404 });
    });
    await page.route("https://script.google.com/**", async (route) => {
      const url = new URL(route.request().url());
      if (`${url.origin}${url.pathname}` !== endpoint) {
        unexpectedBackends.push(url.pathname);
        return route.abort();
      }
      const params = url.searchParams;
      const headers = { "access-control-allow-origin": "*" };
      if (params.get("o") === "rss") {
        return route.fulfill({ headers, body: "<rss><channel></channel></rss>" });
      }
      if (params.get("share_token") !== share) {
        return route.fulfill({ headers, json: { error: "unauthorized" } });
      }
      const variant = params.get("lang");
      const variantIsCorrect = variant === (lang === "ja" ? null : lang);
      if (params.has("id")) {
        reads.push({ id: params.get("id"), lang: variant, method: route.request().method() });
        return route.fulfill({ headers, json: variantIsCorrect && params.get("id") === id
          ? { id, title, markdown: body }
          : { error: "wrong article or language" } });
      }
      return route.fulfill({ headers, json: variantIsCorrect
        ? { ids: [id], titles: { [id]: title }, tags: {} }
        : { error: "wrong language" } });
    });

    await page.goto(`${path}#share=${share}`);
    const article = page.locator("article.article-content");
    await expect(article.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expect(article.getByText(body, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`http://127.0.0.1:4173${path}`);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.getByText("STAGING｜", { exact: true })).toBeVisible();
    await expect(page.locator(".login-gate")).toHaveCount(0);
    expect(fallbackServed).toBe(true);
    expect(unexpectedBackends).toEqual([]);
    expect(reads).toContainEqual({ id, lang: lang === "ja" ? null : lang, method: "GET" });
  });
}
