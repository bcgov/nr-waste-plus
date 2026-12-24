import { expect, type Locator, type Page } from "@playwright/test";

import { exactTextPattern, textPattern } from "./text.ts";

/**
 * Icon-only Carbon controls can compute an empty accessible name when the
 * tooltip supplies the name through `aria-labelledby` (Carbon's `label`
 * prop) or the description through `aria-describedby` (Carbon's `description`
 * prop). Trace those back through the tooltip's id.
 *
 * @returns The control the tooltip describes, or `null` while no tooltip
 *   matches.
 */
async function tooltipLabelledControl(
  page: Page,
  name: string,
): Promise<Locator | null> {
  const tooltip = page
    .locator(".cds--tooltip-content")
    .filter({ hasText: name })
    .first();
  if ((await tooltip.count()) === 0) return null;
  const id = await tooltip.evaluate(
    (element) => element.closest("[id]")?.getAttribute("id") ?? null,
  );
  if (!id) return null;
  const quotedId = JSON.stringify(id);
  const trigger = page.locator(
    `button[aria-labelledby=${quotedId}], a[aria-labelledby=${quotedId}], ` +
      `button[aria-describedby=${quotedId}], a[aria-describedby=${quotedId}]`,
  );
  if ((await trigger.count()) === 0) return null;
  return trigger.first();
}

/**
 * Button lookup probes in this order: data-testid, exact button name, exact
 * link name, submit input value, substring button name, substring link name,
 * then the tooltip trigger fallback below. An exact name outranks a substring
 * match, so an exactly labelled link wins over a partly matching button.
 * Accessible names come from `getByRole`, which folds in `aria-label`, so
 * there is no separate attribute probe. Playwright's `.or()` merges matches and
 * then picks DOM order, so an ordered `count()` probe preserves this precedence.
 */
export async function button(page: Page, name: string): Promise<Locator> {
  const candidates: ReadonlyArray<{ reason: string; locator: Locator }> = [
    { reason: "data-testid", locator: page.getByTestId(name) },
    {
      reason: "button role (exact name)",
      locator: page.getByRole("button", { name: exactTextPattern(name) }),
    },
    {
      reason: "link role (exact name)",
      locator: page.getByRole("link", { name: exactTextPattern(name) }),
    },
    {
      reason: "submit input value",
      locator: page.locator(`input[type="submit"][value=${JSON.stringify(name)}]`),
    },
    {
      // The step text is a case-sensitive substring match, so the regex form
      // keeps that behaviour (a string name would be case-insensitive).
      reason: "button name (substring)",
      locator: page.getByRole("button", { name: textPattern(name) }),
    },
    {
      reason: "link name (substring)",
      locator: page.getByRole("link", { name: textPattern(name) }),
    },
  ];

  // The whole lookup, tooltip fallback included, fits one bounded 20 s poll.
  // The header mounts only after the lazy route chunk resolves, so the probe
  // must wait for any candidate, tooltip included, before deciding that the
  // name is absent.
  await expect
    .poll(
      async () => {
        for (const candidate of candidates) {
          if ((await candidate.locator.count()) > 0) return true;
        }
        return (await tooltipLabelledControl(page, name)) !== null;
      },
      { timeout: 20_000, message: `No button or link named "${name}" appeared` },
    )
    .toBe(true);

  for (const candidate of candidates) {
    if ((await candidate.locator.count()) > 0) return candidate.locator.first();
  }

  const tooltip = await tooltipLabelledControl(page, name);
  if (tooltip) return tooltip;

  throw new Error(`No button or link named "${name}" was found.`);
}

/**
 * Anchor-only counterpart of `button()`: a link assertion must not silently
 * inspect a same-labelled button, because the old anchor lookup matched only
 * anchors. Mirrors `button()`'s exact-then-substring precedence and
 * its bounded poll for late-mounted headers.
 */
export async function link(page: Page, name: string): Promise<Locator> {
  const candidates: ReadonlyArray<Locator> = [
    page.getByRole("link", { name: exactTextPattern(name) }),
    page.getByRole("link", { name: textPattern(name) }),
  ];

  await expect
    .poll(
      async () => {
        for (const candidate of candidates) {
          if ((await candidate.count()) > 0) return true;
        }
        return false;
      },
      { timeout: 20_000, message: `No link named "${name}" appeared` },
    )
    .toBe(true);

  for (const candidate of candidates) {
    if ((await candidate.count()) > 0) return candidate.first();
  }

  throw new Error(`No link named "${name}" was found.`);
}

export async function clickButton(page: Page, name: string): Promise<void> {
  await (await button(page, name)).click();
}

/**
 * The main search field is pinned to its id: Carbon's `<Search label>` does not
 * expose a conventional `<label for>`, and the generic label walk raced the
 * debounce.
 */
export function inputByLabel(page: Page, label: string): Locator {
  if (label === "Search") {
    // TODO(a11y-name): Carbon Search has no <label for>; pin #main-search.
    return page.locator("#main-search");
  }
  return page.getByLabel(label);
}

/** Carbon filterable multiselect combobox, with the documented class fallback. */
export function dropdown(page: Page, label: string): Locator {
  const byRole = page.getByRole("combobox", { name: label });
  // TODO(a11y-name): the multiselect can lose its combobox name; the
  // placeholder is the only stable handle in that state.
  const byPlaceholder = page.getByPlaceholder(label);
  const byCarbonClass = page
    .locator(".cds--list-box")
    .filter({ has: byPlaceholder })
    .locator("input");
  return byRole.or(byPlaceholder).or(byCarbonClass).first();
}

/** Carbon listbox option, with the class fallback used only when role is absent. */
export function autocompleteOption(page: Page, text: string): Locator {
  const byRole = page.getByRole("option", { name: text, exact: false });
  // TODO(a11y-name): Carbon list items may not expose role=option.
  const byCarbonClass = page
    .locator('.cds--list-box ul[role="listbox"] li')
    .filter({ hasText: text });
  return byRole.or(byCarbonClass).first();
}
