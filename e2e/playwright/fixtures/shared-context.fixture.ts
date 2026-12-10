import type { BrowserContext, Page } from "@playwright/test";
import { test as base } from "playwright-bdd";

import { baseURL } from "../env.ts";
import {
  hasAuthState,
  readSession,
  statePath,
  type AuthKind,
} from "../auth/session.ts";
import { connectionBudget } from "./connection-budget.ts";

export type ContextKind = "anonymous" | AuthKind;

type SharedContextFixtures = {
  context: BrowserContext;
};

type SharedContextWorkerFixtures = {
  sharedContexts: SharedContexts;
};

export interface SharedContexts {
  get(kind: ContextKind): Promise<BrowserContext>;
  /** Marks a context unusable (e.g. after logout); the next get recreates it. */
  invalidate(kind: ContextKind): void;
}

export function kindFromTags(tags: readonly string[]): ContextKind {
  if (tags.includes("@loginAsIDIR")) return "idir";
  if (tags.includes("@loginAsBCeID")) return "bceid";
  return "anonymous";
}

const appOrigin = new URL(baseURL).origin;

async function seedLatestSessionOnNewPages(
  context: BrowserContext,
  kind: AuthKind,
  origin: string,
): Promise<void> {
  const seedPage = async (page: Page): Promise<void> => {
    const snapshot = readSession(kind);
    if (!snapshot || Object.keys(snapshot.session).length === 0) return;
    await page.addInitScript(
      ({
        appOrigin,
        entries,
      }: {
        appOrigin: string;
        entries: Record<string, string>;
      }) => {
        if (window.location.origin !== appOrigin) return;
        try {
          for (const key of Object.keys(window.sessionStorage)) {
            if (key.startsWith("oidc.user:")) return;
          }
          for (const [key, value] of Object.entries(entries)) {
            window.sessionStorage.setItem(key, value);
          }
        } catch {
          // Storage is unavailable on opaque origins; nothing to seed.
        }
      },
      { appOrigin: origin, entries: snapshot.session },
    );
  };

  context.on("page", (page) => {
    void seedPage(page);
  });
  await Promise.all(context.pages().map((page) => seedPage(page)));
}

export const test = base.extend<
  SharedContextFixtures,
  SharedContextWorkerFixtures
>({
  sharedContexts: [
    async ({ browser }, use) => {
      const contexts = new Map<ContextKind, BrowserContext>();
      const stale = new Set<ContextKind>();

      await use({
        async get(kind) {
          if (stale.has(kind)) {
            const invalid = contexts.get(kind);
            if (invalid) await invalid.close();
            contexts.delete(kind);
            stale.delete(kind);
          }

          const existing = contexts.get(kind);
          if (existing) return existing;

          if (kind !== "anonymous" && !hasAuthState(kind)) {
            throw new Error(`Auth state for ${kind} not found; run the setup project`);
          }

          await connectionBudget.beforeNewContext();
          const context = await browser.newContext(
            kind === "anonymous" ? {} : { storageState: statePath(kind) },
          );

          if (kind === "anonymous") {
            await context.addInitScript(() => {
              try {
                // The marker must be a literal: Playwright serializes this
                // function, so module-scope constants are not in its closure.
                // A new page has no marker yet, so it clears the shared
                // context's localStorage before the app boots; reloads do not.
                if (window.sessionStorage.getItem("__s1bStorageReset") === null) {
                  window.localStorage.clear();
                  window.sessionStorage.setItem("__s1bStorageReset", "1");
                }
              } catch {
                // Storage is unavailable on opaque origins; nothing to reset.
              }
            });
          } else {
            await seedLatestSessionOnNewPages(context, kind, appOrigin);
          }

          contexts.set(kind, context);
          return context;
        },
        invalidate(kind) {
          stale.add(kind);
        },
      });

      await Promise.all([...contexts.values()].map((context) => context.close()));
    },
    { scope: "worker" },
  ],

  context: async ({ sharedContexts, $tags }, use) => {
    await connectionBudget.beforePageLoad();
    const kind = kindFromTags($tags);
    const context = await sharedContexts.get(kind);
    if (kind === "anonymous") {
      // An authenticated context must keep the cookies captured by setup.
      await context.clearCookies();
      await context.clearPermissions();
      await context.unrouteAll({ behavior: "ignoreErrors" });
    }
    const existingPages = new Set(context.pages());
    try {
      await use(context);
    } finally {
      await Promise.all(
        context
          .pages()
          .filter((page) => !existingPages.has(page))
          .map((page) => page.close().catch(() => undefined)),
      );
    }
  },
});
