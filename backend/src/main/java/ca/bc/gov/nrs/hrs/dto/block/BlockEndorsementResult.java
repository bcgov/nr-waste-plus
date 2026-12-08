package ca.bc.gov.nrs.hrs.dto.block;

/**
 * Internal service result pairing an endorsement response with the block's current revision.
 *
 * @param response the endorsement payload
 * @param blockRevision the block revision backing the HTTP {@code ETag} header
 */
public record BlockEndorsementResult(BlockEndorsementResponse response, Long blockRevision) {}
