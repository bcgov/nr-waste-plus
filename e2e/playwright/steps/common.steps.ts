import nodePath from "node:path";

import { expect, type APIResponse, type Route } from "@playwright/test";

import { baseURL } from "../env.ts";
import { Given, Then, When } from "../fixtures";
import { appReady } from "../fixtures/app-ready.ts";
import { connectionBudget } from "../fixtures/connection-budget.ts";
import {
  armPreferenceLoad,
  waitForPreferenceLoad,
} from "../support/preferences.ts";

Given("I visit {string}", async ({ page }, path: string) => {
  // A document navigation reopens the app's asset burst, which the Silver
  // route rate-limits per client IP (guide §0). SPA route changes do not.
  await connectionBudget.beforePageLoad();
  armPreferenceLoad(page);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await appReady(page);
});

When("I reload the page", async ({ page }) => {
  await connectionBudget.beforePageLoad();
  armPreferenceLoad(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await appReady(page);
  await waitForPreferenceLoad(page);
});

Then(
  "the client filter for {string} should be visible",
  async ({ page }, clientNumber: string) => {
    await expect(page.getByTestId(`dt-clientNumbers-${clientNumber}`)).toBeVisible({
      timeout: 30_000,
    });
  },
);

/**
 * The grade selects the submission-details twin: COASTAL/coast resolves to the
 * coast variant, everything else to the interior variant. Values mirror the
 * frontend's reportingUnitPayload fixture.
 */
Given(
  "the reporting unit API for {string} returns the {string} district average unit",
  async ({ page }, reportingUnitId: string, grade: string) => {
    const isCoast = grade.toLowerCase() === "coast";
    await page.route(`**/api/reporting-units/${reportingUnitId}`, (route) =>
      route.fulfill({
        json: {
          id: Number(reportingUnitId),
          client: {
            code: "00002022",
            description: "Canadian Forest Products Ltd.",
          },
          clientStatus: { code: "ACT", description: "Active" },
          grade: isCoast
            ? { code: "COASTAL", description: "Coast" }
            : { code: "IN", description: "Interior" },
          sampling: { code: "DA", description: "District Average" },
          district: { code: "DKM", description: "Coast Mountains District" },
        },
      }),
    );
  },
);

/** Stubs the block details endpoint by its literal `{ruId}/{blockId}` path. */
Given(
  "the block details API for {string} returns the {string} block",
  async ({ page }, blockPath: string, state: string) => {
    const [ruId, blockId] = blockPath.split("/");
    const isLegacy = state === "legacy";
    await page.route(`**/api/reporting-units/${blockPath}`, (route) =>
      route.fulfill({
        json: {
          id: Number(blockId),
          reportingUnitId: Number(ruId),
          blockType: "DISTRICT_AVERAGE",
          draft: !isLegacy,
          plcDate: isLegacy ? "2024-05-01" : null,
          revision: isLegacy ? 3 : 1,
          isLegacy,
        },
      }),
    );
  },
);

/**
 * A rejected route.fetch renders as an error whose call log lists the outgoing
 * request headers. Reports serialize that error and its cause, so a raw rethrow
 * puts session material into the uploaded HTML, JUnit and JSON output. Keep only
 * the reason line and the URL, and scrub the original before it travels as cause.
 */
async function fetchRoutedRequest(route: Route): Promise<APIResponse> {
  try {
    return await route.fetch();
  } catch (error) {
    const reason = String((error as Error)?.message ?? error).split("\n", 1)[0];
    if (error instanceof Error) {
      error.message = reason;
      error.stack = `Error: ${reason}`;
    }
    throw new Error(`route.fetch failed for ${route.request().url()}: ${reason}`, {
      cause: error,
    });
  }
}

/** Mutates the real response instead of replacing it with a stub. */
Given(
  "the reporting unit API for {string} returns no grade",
  async ({ page }, reportingUnitId: string) => {
    await page.route(`**/api/reporting-units/${reportingUnitId}`, async (route) => {
      const response = await fetchRoutedRequest(route);
      // Leave non-object response bodies untouched, so an error page or an
      // empty body from the backend passes through unchanged.
      if (!(response.headers()["content-type"] ?? "").includes("application/json")) {
        await route.fulfill({ response });
        return;
      }
      const parsed: unknown = await response.json().catch(() => null);
      if (typeof parsed !== "object" || parsed === null) {
        await route.fulfill({ response });
        return;
      }
      const body = parsed as Record<string, unknown>;
      body.grade = { code: null, description: null, areas: [] };
      await route.fulfill({ response, json: body });
    });
  },
);

/**
 * Generic response stub. Fixture paths are relative to the repository root so
 * the same phrase works for any endpoint or feature.
 */
Given(
  "the API for {string} returns the JSON fixture {string}",
  async ({ page }, urlPattern: string, fixture: string) => {
    await page.route(urlPattern, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        path: nodePath.resolve(process.cwd(), "..", fixture),
      }),
    );
  },
);

Then("I should be on {string}", async ({ page }, url: string) => {
  // toHaveURL accepts a string or RegExp, not a URL object.
  await expect(page).toHaveURL(new URL(url, baseURL).toString());
});
