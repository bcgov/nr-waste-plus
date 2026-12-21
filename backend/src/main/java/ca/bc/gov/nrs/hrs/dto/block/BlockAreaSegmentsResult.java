package ca.bc.gov.nrs.hrs.dto.block;

/**
 * Internal service result pairing an area-segment response with the block's current revision.
 *
 * @param response the area-segment payload
 * @param blockRevision the block revision backing the HTTP {@code ETag} header
 */
public record BlockAreaSegmentsResult(BlockAreaSegmentsResponse response, Long blockRevision) {}
