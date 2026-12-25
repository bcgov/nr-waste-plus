package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * Request payload for {@code PUT .../areas}.
 *
 * <p>The list replaces the stored segment set as a whole: rows omitted from the request are
 * soft-deleted, and an empty list clears every segment of the block.
 *
 * @param segments complete list of area and road segments to store
 */
public record BlockAreaSegmentsRequest(
    @NotNull(message = "segments is required")
        List<@NotNull(message = "segment entry must not be null") @Valid BlockAreaSegmentRequest>
            segments) {}
