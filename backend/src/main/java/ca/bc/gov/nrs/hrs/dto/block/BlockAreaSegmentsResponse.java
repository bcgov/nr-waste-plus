package ca.bc.gov.nrs.hrs.dto.block;

import java.util.List;

/**
 * Response payload for {@code GET/PUT .../areas}.
 *
 * @param segments stored area and road segments of the block
 * @param warnings non-blocking data warnings raised while resolving or calculating segments;
 *     empty until FTA resolution and the calculation engine are wired into the endpoint
 */
public record BlockAreaSegmentsResponse(
    List<BlockAreaSegmentDto> segments, List<String> warnings) {

  /** Canonical constructor ensuring both lists are never null. */
  public BlockAreaSegmentsResponse {
    segments = segments == null ? List.of() : List.copyOf(segments);
    warnings = warnings == null ? List.of() : List.copyOf(warnings);
  }
}
