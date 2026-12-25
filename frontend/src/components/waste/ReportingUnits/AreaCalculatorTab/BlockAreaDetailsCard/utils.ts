import { AREA_VALUE_PATTERN, MAX_AREA_DECIMALS, MIN_AREA_HA } from './constants';

import type { StartingAreaType } from '../types';

/**
 * Validates an area value in numeric-text form without changing it.
 *
 * Empty text means "not entered" and is never invalid. `0` is a real value,
 * not empty. Values must be non-negative numbers with at most three decimals,
 * and a non-zero value below {@link MIN_AREA_HA} is invalid. The value itself
 * is never clamped or truncated - the caller only flags it.
 *
 * @param value - Area value exactly as typed.
 * @returns Invalid text when the value is invalid; `undefined` when valid or empty.
 */
export const getAreaInvalidText = (value: string): string | undefined => {
  const trimmed = value.trim();

  if (trimmed === '') {
    return undefined;
  }

  if (!AREA_VALUE_PATTERN.test(trimmed)) {
    return 'Enter a number.';
  }

  const [, decimals = ''] = trimmed.split('.');

  if (decimals.length > MAX_AREA_DECIMALS) {
    return 'Use at most three decimals.';
  }

  const numeric = Number(trimmed);

  if (numeric !== 0 && numeric < MIN_AREA_HA) {
    return 'Enter at least 0.01.';
  }

  return undefined;
};

/**
 * Narrows a dropdown value to a starting area basis.
 *
 * @param value - Raw option value from the Net/Gross option menu.
 * @returns The matching basis, or `''` when the placeholder is selected.
 */
export const toStartingAreaType = (value: string): StartingAreaType | '' =>
  value === 'NET' || value === 'GROSS' ? value : '';

/**
 * Maps a starting area basis to the text shown inside the combo box.
 *
 * @param value - Stored basis, or `''` when none was chosen.
 * @returns `Net`/`Gross`, or `undefined` so the caller renders its placeholder.
 */
export const toStartingAreaTypeLabel = (value: StartingAreaType | ''): string | undefined =>
  value === 'NET' ? 'Net' : value === 'GROSS' ? 'Gross' : undefined;
