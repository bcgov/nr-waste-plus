import { expect } from "@playwright/test";

import { credentials, envValue, requireValue } from "../env.ts";
import { Then } from "../fixtures";

Then(
  "I am presented with a sign-in challenge or an unauthorized error",
  async ({ page }) => {
    await expect(
      page.getByText(/Unauthorized|Log in with IDIR|Business BCeID/).first(),
    ).toBeVisible({ timeout: 30_000 });
  },
);

/**
 * Asserts the configured test account, not a personal session left over from
 * another browser profile. The email is read from env at run time.
 */
Then(
  "the profile email should match the configured {string}",
  async ({ page }, key: string) => {
    const configured =
      key === "idir_username"
        ? credentials().idir.username
        : key === "bceid_username"
          ? credentials().bceid.username
          : envValue(key);
    const expected = requireValue(configured, key);
    const panel = page.getByTestId("header-panel");
    // Poll a boolean so neither the configured account nor the rendered panel
    // text reaches the assertion report; artifacts are uploaded even when the
    // CI secret scan fails. The comparison ignores case: Entra treats the UPN
    // case-insensitively and the profile renders the email as issued.
    await expect
      .poll(
        async () =>
          (await panel.textContent().catch(() => null))
            ?.toLowerCase()
            .includes(`email: ${expected.toLowerCase()}`) ?? false,
        {
          timeout: 30_000,
          message: "profile email does not match the configured account",
        },
      )
      .toBe(true);
  },
);
