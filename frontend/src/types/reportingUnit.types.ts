import { z } from 'zod';

import { codeDescriptionSchema, type CodeDescriptionDto } from '@/types/search.types';

/**
 * Reporting-unit details response as serialized by
 * `ReportingUnitDetailsDto` (`id` is a `Long`; every field except `id` is
 * `@JsonInclude(NON_NULL)`, so `blockRule`/`isLegacy` keys are absent until
 * the backend ships them). The record carries no creation timestamp.
 *
 * Parsed at the boundary in `ReportingUnitService.getReportingUnit`.
 */
export const reportingUnitSchema = z.looseObject({
  id: z.int(),
  client: codeDescriptionSchema,
  clientStatus: codeDescriptionSchema,
  grade: codeDescriptionSchema,
  sampling: codeDescriptionSchema,
  district: codeDescriptionSchema,
  /**
   * Block-creation rule for this reporting unit, derived server-side from the
   * per-sampling-type configuration. `undefined` (absent) means the backend has
   * not shipped the rule yet — the UI falls back to its temporary client-side
   * rule table; once present, this value replaces all client-side rules. The
   * backend `blockType` is a `String` field, but the #1228 first-release
   * contract only ever produces `DISTRICT_AVERAGE` — the literal is what the
   * block-creation POST requires, and a boundary-parse failure on anything
   * else is the wanted early warning.
   */
  blockRule: z.optional(
    z.object({
      maxBlocks: z.int(),
      blockType: z.literal('DISTRICT_AVERAGE'),
    }),
  ),
  /**
   * Whether this reporting unit only exists in the legacy (Oracle) system.
   * Optional until the backend ships it; the UI falls back to the grade-based
   * heuristic (`!grade?.code`) while absent.
   */
  isLegacy: z.optional(z.boolean()),
});

/** TypeScript representation of a reporting unit, inferred from {@link reportingUnitSchema}. */
export type ReportingUnitDto = z.infer<typeof reportingUnitSchema>;

/**
 * Reporting-unit creation request body (outgoing, form-validated — the
 * 8-digit/3-letter regexes mirror the backend `@Pattern` constraints).
 */
export const reportingUnitCreateRequestSchema = z.object({
  clientNumber: z.string().regex(/^\d{8}$/, 'Client number must be exactly 8 numeric digits'),
  districtCode: z.string().regex(/^[A-Z]{3}$/, 'District code must be exactly 3 uppercase letters'),
  samplingCode: z.string().regex(/^[A-Z]{3}$/, 'Sampling code must be exactly 3 uppercase letters'),
  gradeCode: z.nullable(z.enum(['COASTAL', 'INTERIOR'])),
});

export type ReportingUnitCreateDto = z.infer<typeof reportingUnitCreateRequestSchema>;

/**
 * Block-creation request body (issue #1228).
 *
 * First release supports only District Average blocks, matching the
 * one-block-per-Reporting-Unit domain constraint. `expectedReportingUnitState`
 * is the optimistic precondition required by the #1228 contract: the reporting
 * unit must still be in `SUBMISSION` when the block is created.
 */
export const blockCreateRequestSchema = z.object({
  blockType: z.literal('DISTRICT_AVERAGE'),
  expectedReportingUnitState: z.literal('SUBMISSION'),
});

/** TypeScript representation of a block-creation request. */
export type BlockCreateRequestDto = z.infer<typeof blockCreateRequestSchema>;

/**
 * Block-creation response body (issue #1228 contract).
 *
 * The backend responds with the full block resource: a newly created block
 * starts in the `DRAFT` state. Until the endpoint ships, the service returns
 * a frontend stub shaped by this schema — parsing it at the boundary keeps
 * the stub contract-honest. Loose-object parsing tolerates future backend
 * fields.
 */
export const blockCreateResponseSchema = z.looseObject({
  id: z.int(),
  reportingUnitId: z.int(),
  blockType: z.string(),
  state: z.string(),
  version: z.int(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

/** TypeScript representation of a block-creation response. */
export type BlockCreateResponseDto = z.infer<typeof blockCreateResponseSchema>;

/**
 * Block timber mark details returned with block details payload.
 * Rich payload (OQ-2) mapped from backend `BlockMarkDto`.
 */
export const blockMarkDetailSchema = z.looseObject({
  id: z.nullable(z.int()).optional(),
  blockId: z.nullable(z.int()).optional(),
  markType: z.nullable(z.string()).optional(),
  sequenceNo: z.nullable(z.int()).optional(),
  mark: z.nullable(z.string()).optional(),
  validationStatus: z.nullable(z.string()).optional(),
  forestFileId: z.nullable(z.string()).optional(),
  timberMark: z.nullable(z.string()).optional(),
  cuttingPermitId: z.nullable(z.string()).optional(),
  cutBlockId: z.nullable(z.string()).optional(),
});

/** TypeScript representation of a block timber mark detail. */
export type BlockMarkDetailDto = z.infer<typeof blockMarkDetailSchema>;

/**
 * One mark row in the waste assessment area summary payload
 * (`WasteAssessmentAreaMarkDto`).
 *
 * `timberMarkId` and `netWasteAreaHa` may be null/absent depending on
 * availability; parsed tolerantly at the API boundary.
 */
export const wasteAssessmentAreaMarkSchema = z.looseObject({
  timberMarkId: z.string().nullish(),
  netWasteAreaHa: z.number().nullish(),
});

/** TypeScript representation of a waste assessment area mark row. */
export type WasteAssessmentAreaMarkDto = z.infer<typeof wasteAssessmentAreaMarkSchema>;

/**
 * Waste assessment area summary returned with block details
 * (`WasteAssessmentAreaSummaryDto`).
 *
 * `primary` is the single primary timber mark (or null). `secondary` contains
 * secondary marks only. `totalNetWasteAreaHa` is the backend-precomputed total.
 */
export const wasteAssessmentAreaSummarySchema = z.looseObject({
  primary: wasteAssessmentAreaMarkSchema.nullish(),
  secondary: z.array(wasteAssessmentAreaMarkSchema).optional().default([]),
  totalNetWasteAreaHa: z.number().nullish(),
});

/** TypeScript representation of the waste assessment area summary. */
export type WasteAssessmentAreaSummaryDto = z.infer<typeof wasteAssessmentAreaSummarySchema>;

/**
 * One row in the district average volumes summary payload.
 * All fields are optional/nullish because source data may be incomplete.
 */
export const districtAverageVolumeRowSchema = z.looseObject({
  populationType: z.string().nullish(),
  wasteType: z.string().nullish(),
  harvestMethodCode: z.string().nullish(),
  assessmentMethod: z.string().nullish(),
  wasteLevel: z.string().nullish(),
  netWasteAreaHa: z.number().nullish(),
  totalBillableVolumeM3: z.number().nullish(),
  totalCutControlVolumeM3: z.number().nullish(),
});

export type DistrictAverageVolumeRowDto = z.infer<typeof districtAverageVolumeRowSchema>;

/** Backend-precomputed totals for the district average volumes summary. */
export const districtAverageVolumeTotalsSchema = z.looseObject({
  totalBillableVolumeM3: z.number().nullish(),
  totalCutControlVolumeM3: z.number().nullish(),
});

export type DistrictAverageVolumeTotalsDto = z.infer<typeof districtAverageVolumeTotalsSchema>;

/**
 * District average volumes summary returned with block details (read/load).
 */
export const districtAverageVolumesSummarySchema = z.looseObject({
  rows: z.array(districtAverageVolumeRowSchema).optional().default([]),
  totals: districtAverageVolumeTotalsSchema.nullish(),
});

export type DistrictAverageVolumesSummaryDto = z.infer<typeof districtAverageVolumesSummarySchema>;

/**
 * Block-details response
 * (`GET /api/reporting-units/{reportingUnitId}/{blockId}`, Java
 * `BlockResponseDto`).
 *
 * `blockType`, `plcDate`, and `revision` are nullable because the backend
 * cannot resolve them for every block (`plcDate` is a `LocalDate`).
 * `state` is optional until every backend payload ships it; consumers must
 * treat a missing value as unknown rather than a lifecycle state.
 * `isLegacy` marks blocks served from the legacy system. Timber mark arrays are
 * richer objects loaded from Postgres/legacy coordination. Loose-object parsing
 * tolerates future backend fields.
 *
 * Parsed at the boundary in `ReportingUnitService.getBlockDetails`.
 */
export const blockDetailsSchema = z.looseObject({
  id: z.int(),
  reportingUnitId: z.int(),
  blockType: z.nullable(z.string()),
  /** Block lifecycle state (e.g. `DRAFT`, `REJECTED`, `SUBMITTED`); optional until the backend always ships it. */
  state: z.string().nullish(),
  draft: z.boolean(),
  plcDate: z.iso.date().nullable(),
  revision: z.nullable(z.int()),
  isLegacy: z.boolean(),
  /** Forest licence (file) number from the primary block mark; null when unavailable. */
  licenseNumber: z.string().nullable().optional(),
  /** Cutting permit identifier from the primary block mark; null when unavailable. */
  cuttingPermit: z.string().nullable().optional(),
  /** Timber mark identifier from the primary block mark; null when unavailable. */
  timberMark: z.string().nullable().optional(),
  /** Java `Instant` serialized as an ISO-8601 UTC datetime; null for legacy blocks. */
  updatedAt: z.iso.datetime().nullable().optional(),
  secondaryTimberMarks: z.array(blockMarkDetailSchema).optional().default([]),
  roadPermitTimberMarks: z.array(blockMarkDetailSchema).optional().default([]),
  wasteAssessmentAreaSummary: wasteAssessmentAreaSummarySchema.nullish(),
  districtAverageVolumesSummary: districtAverageVolumesSummarySchema.nullish(),
});

/** TypeScript representation of a block-details response. */
export type BlockDetailsDto = z.infer<typeof blockDetailsSchema>;

/**
 * One row of the reporting-unit blocks list
 * (`GET /api/reporting-units/{reportingUnitId}/blocks`). Typed (not
 * zod-parsed) per the service's getBlocks convention.
 */
export type ReportingUnitBlocksRow = {
  /** Row key required by {@link TableResource}. */
  id: number;
  /** Forest licence number, e.g. `A00123`. */
  licenseNumber: string | null;
  /** Cutting permit number, e.g. `75`. */
  cuttingPermit: string | null;
  /** Cut block identifier, e.g. `101` — labelled "Block ID" in the design. */
  cutBlockId: string;
  /** Timber mark, e.g. `75/1AD`. */
  timberMark: string | null;
  /** Total waste area in hectares, rendered as `x.xx ha`. */
  totalWasteAreaHa: number | null;
  /** Total waste volume in cubic metres, rendered as `x m3`. */
  totalWasteVolumeM3: number | null;
  /** Name of the submitter or sponsor, e.g. `Jane Lumberjack`. */
  submitter: string | null;
  /** Submission status, shown as a {@link ColorTag} using {@link BLOCK_STATUS_COLOR_MAP}. */
  status: CodeDescriptionDto;
  /** ISO date-time of the last update, split into "Last updated" (date) and "Time" columns. */
  lastUpdated: string | null;
  /** Block type (e.g. `DISTRICT_AVERAGE`); null for legacy (Oracle) rows. */
  blockType: string | null;
};
