import { expect, type Page, type Response } from "@playwright/test";

const PREFERENCES_PATH = "/api/users/preferences";
const RESPONSE_TIMEOUT = 30_000;

const isPreferencesResponse = (response: Response, method: string): boolean =>
  response.request().method() === method &&
  response.url().includes(PREFERENCES_PATH);

const armedPreferenceLoads = new WeakMap<Page, Promise<Response | undefined>>();

/**
 * Arms the preference hydration wait before a document load. A full page load
 * resets the query cache, so the persisted theme is only known after this GET.
 */
export function armPreferenceLoad(page: Page): void {
  armedPreferenceLoads.set(
    page,
    page
      .waitForResponse((response) => isPreferencesResponse(response, "GET"), {
        timeout: RESPONSE_TIMEOUT,
      })
      .catch(() => undefined),
  );
}

/** Awaits the preference GET armed before the current document load, if any. */
export async function waitForPreferenceLoad(page: Page): Promise<void> {
  const pending = armedPreferenceLoads.get(page);
  if (!pending) return;
  armedPreferenceLoads.delete(page);
  const response = await pending;
  if (!response) throw new Error("GET /api/users/preferences did not respond");
  expect(response.status()).toBeLessThan(400);
}

/**
 * Clicks the theme toggle and awaits the preference PUT issued by the toggle so
 * a subsequent reload cannot race the save.
 */
export async function clickThemeToggle(page: Page): Promise<void> {
  // The toggle's aria-label names the mode it switches TO, so there is no
  // stable accessible name for "theme toggle" to click by.
  // TODO(a11y-name): Carbon HeaderGlobalAction has no "theme toggle" name.
  const toggle = page.getByTestId("theme-toggle");
  await expect(toggle).toBeVisible({ timeout: RESPONSE_TIMEOUT });
  const saveResponse = page.waitForResponse(
    (response) => isPreferencesResponse(response, "PUT"),
    { timeout: RESPONSE_TIMEOUT },
  );
  await toggle.click();
  const response = await saveResponse;
  expect(response.status()).toBeGreaterThanOrEqual(200);
  expect(response.status()).toBeLessThan(300);
}
