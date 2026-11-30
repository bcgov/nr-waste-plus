package ca.bc.gov.nrs.hrs.dto.block;

/**
 * Internal service result pairing the attachment list response with the block's revision
 * captured in the same read-only transaction.
 */
public record BlockAttachmentListResult(
    BlockAttachmentListResponse response, Long blockRevision) {}
