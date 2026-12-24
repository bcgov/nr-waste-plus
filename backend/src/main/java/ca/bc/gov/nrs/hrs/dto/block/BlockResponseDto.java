package ca.bc.gov.nrs.hrs.dto.block;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Representation of a block resource returned upon creation and item lookup.
 *
 * <p>{@code blockType} is null when {@code isLegacy} is true: the legacy (Oracle) block payload
 * carries no block subtype, so the envelope reports the subtype as unknown. Postgres-backed blocks
 * always carry a concrete {@code blockType}.
 *
 * @param id the block identifier
 * @param reportingUnitId the owning reporting unit
 * @param blockType the block subtype (e.g. {@code DISTRICT_AVERAGE}); null for legacy blocks
 * @param state the lifecycle state (e.g. {@code DRAFT}); derived from status for legacy blocks
 * @param draft whether the block is a draft
 * @param plcDate the planned completion date, null when unavailable
 * @param version the optimistic-lock version, null for legacy blocks
 * @param revision the revision backing the ETag header, null for legacy blocks
 * @param isLegacy true when the block is served from the legacy (Oracle) system
 * @param createdAt the creation timestamp, null for legacy blocks
 * @param updatedAt the last update timestamp, null for legacy blocks
 * @param secondaryTimberMarks secondary timber marks associated with the block
 * @param roadPermitTimberMarks road permit timber marks associated with the block
 * @param wasteAssessmentAreaSummary precomputed waste assessment area summary for the block
 * @param districtAverageVolumesSummary precomputed district average volumes summary for the block
 * @param licenseNumber forest licence (file) number from the primary block mark; null when no
 *     primary mark carries one
 * @param cuttingPermit cutting permit identifier from the primary block mark; null when
 *     unavailable
 * @param timberMark timber mark identifier from the primary block mark; null when unavailable
 */
public record BlockResponseDto(
    Long id,
    Long reportingUnitId,
    String blockType,
    String state,
    boolean draft,
    LocalDate plcDate,
    Long version,
    Long revision,
    boolean isLegacy,
    Instant createdAt,
    Instant updatedAt,
    List<BlockMarkDto> secondaryTimberMarks,
    List<BlockMarkDto> roadPermitTimberMarks,
    WasteAssessmentAreaSummaryDto wasteAssessmentAreaSummary,
    DistrictAverageVolumesSummaryDto districtAverageVolumesSummary,
    String licenseNumber,
    String cuttingPermit,
    String timberMark) {

  /** Returns a copy of this DTO with an updated lifecycle state. */
  public BlockResponseDto withState(String newState) {
    return new BlockResponseDto(
        id,
        reportingUnitId,
        blockType,
        newState,
        draft,
        plcDate,
        version,
        revision,
        isLegacy,
        createdAt,
        updatedAt,
        secondaryTimberMarks,
        roadPermitTimberMarks,
        wasteAssessmentAreaSummary,
        districtAverageVolumesSummary,
        licenseNumber,
        cuttingPermit,
        timberMark);
  }

  /** Canonical constructor ensuring mark lists are never null. */
  public BlockResponseDto {
    secondaryTimberMarks =
        secondaryTimberMarks == null ? List.of() : List.copyOf(secondaryTimberMarks);
    roadPermitTimberMarks =
        roadPermitTimberMarks == null ? List.of() : List.copyOf(roadPermitTimberMarks);
  }

  /** Backward-compatible constructor without the primary-mark identity fields. */
  public BlockResponseDto(
      Long id,
      Long reportingUnitId,
      String blockType,
      String state,
      boolean draft,
      LocalDate plcDate,
      Long version,
      Long revision,
      boolean isLegacy,
      Instant createdAt,
      Instant updatedAt,
      List<BlockMarkDto> secondaryTimberMarks,
      List<BlockMarkDto> roadPermitTimberMarks,
      WasteAssessmentAreaSummaryDto wasteAssessmentAreaSummary,
      DistrictAverageVolumesSummaryDto districtAverageVolumesSummary) {
    this(
        id,
        reportingUnitId,
        blockType,
        state,
        draft,
        plcDate,
        version,
        revision,
        isLegacy,
        createdAt,
        updatedAt,
        secondaryTimberMarks,
        roadPermitTimberMarks,
        wasteAssessmentAreaSummary,
        districtAverageVolumesSummary,
        null,
        null,
        null);
  }

  /** Backward-compatible constructor without timber mark payload or summaries. */
  public BlockResponseDto(
      Long id,
      Long reportingUnitId,
      String blockType,
      String state,
      boolean draft,
      LocalDate plcDate,
      Long version,
      Long revision,
      boolean isLegacy,
      Instant createdAt,
      Instant updatedAt) {
    this(
        id,
        reportingUnitId,
        blockType,
        state,
        draft,
        plcDate,
        version,
        revision,
        isLegacy,
        createdAt,
        updatedAt,
        List.of(),
        List.of(),
        null,
        null);
  }

  /** Backward-compatible constructor without summaries. */
  public BlockResponseDto(
      Long id,
      Long reportingUnitId,
      String blockType,
      String state,
      boolean draft,
      LocalDate plcDate,
      Long version,
      Long revision,
      boolean isLegacy,
      Instant createdAt,
      Instant updatedAt,
      List<BlockMarkDto> secondaryTimberMarks,
      List<BlockMarkDto> roadPermitTimberMarks) {
    this(
        id,
        reportingUnitId,
        blockType,
        state,
        draft,
        plcDate,
        version,
        revision,
        isLegacy,
        createdAt,
        updatedAt,
        secondaryTimberMarks,
        roadPermitTimberMarks,
        null,
        null);
  }

  /** Backward-compatible constructor without district average volumes summary. */
  public BlockResponseDto(
      Long id,
      Long reportingUnitId,
      String blockType,
      String state,
      boolean draft,
      LocalDate plcDate,
      Long version,
      Long revision,
      boolean isLegacy,
      Instant createdAt,
      Instant updatedAt,
      List<BlockMarkDto> secondaryTimberMarks,
      List<BlockMarkDto> roadPermitTimberMarks,
      WasteAssessmentAreaSummaryDto wasteAssessmentAreaSummary) {
    this(
        id,
        reportingUnitId,
        blockType,
        state,
        draft,
        plcDate,
        version,
        revision,
        isLegacy,
        createdAt,
        updatedAt,
        secondaryTimberMarks,
        roadPermitTimberMarks,
        wasteAssessmentAreaSummary,
        null);
  }
}
