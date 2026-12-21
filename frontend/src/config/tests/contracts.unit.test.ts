import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { pageableResponseSchema } from '@/types/pagination.types';
import { blockDetailsSchema } from '@/types/reportingUnit.types';

const contractsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..',
  'shared/contracts',
);

// [file relative to shared/contracts/, schema]
// Grows alongside backend golden tests: a new golden file without a registry
// entry (or the reverse) fails the completeness test below.
const registry: ReadonlyArray<readonly [string, z.ZodType<unknown>]> = [
  ['pagination/paged-model.json', pageableResponseSchema(z.unknown())],
  ['reporting-units/block-details.json', blockDetailsSchema],
];

describe('shared/contracts golden files', () => {
  it('every golden file is registered and every registry entry exists on disk', () => {
    const onDisk = listGoldenFiles(contractsDir).sort();
    const registered = registry.map(([file]) => file).sort();

    const unregistered = onDisk.filter((file) => !registered.includes(file));
    const missing = registered.filter((file) => !onDisk.includes(file));

    expect(unregistered, 'golden files missing a registry entry').toEqual([]);
    expect(missing, 'registry entries missing on disk').toEqual([]);
  });

  it.each(registry)('%s matches its schema', (file, schema) => {
    const json = JSON.parse(readFileSync(path.join(contractsDir, file), 'utf8'));
    const result = schema.safeParse(json);
    // Print the issues so the failure says WHICH field drifted:
    if (!result.success) {
      throw new Error(`Contract drift in ${file}:\n${z.prettifyError(result.error)}`);
    }
    expect(result.success).toBe(true);
  });
});

describe('blockDetailsSchema lifecycle fields', () => {
  const baseBlockDetails = {
    id: 1,
    reportingUnitId: 2,
    blockType: 'DISTRICT_AVERAGE',
    draft: true,
    plcDate: null,
    revision: 0,
    isLegacy: false,
  };

  // `state` is optional until every backend payload ships it: both shapes must
  // parse, so consumers can rely on the schema while the field rolls out.
  it.each([
    ['without state', {}],
    ['with a state', { state: 'SUBMITTED' }],
  ] as const)('parses a block details payload %s', (_label, extra) => {
    expect(blockDetailsSchema.safeParse({ ...baseBlockDetails, ...extra }).success).toBe(true);
  });
});

/** Recursively lists `*.json` files under the contracts directory. */
function listGoldenFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      // POSIX separators everywhere: path.join would emit backslashes on
      // Windows while the registry below is hardcoded with forward slashes.
      out.push(...listGoldenFiles(full).map((p) => `${entry}/${p}`));
    } else if (entry.endsWith('.json')) {
      out.push(entry);
    }
  }
  return out;
}
