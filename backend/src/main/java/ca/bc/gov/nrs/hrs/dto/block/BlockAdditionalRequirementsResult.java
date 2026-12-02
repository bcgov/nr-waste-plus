package ca.bc.gov.nrs.hrs.dto.block;

/**
 * Internal service result pairing an additional-requirements response with the block's current
 * revision.
 *
 * @param response the requirements payload
 * @param blockRevision the block revision backing the HTTP {@code ETag} header
 */
public record BlockAdditionalRequirementsResult(
    BlockAdditionalRequirementsResponse response, Long blockRevision) {}
