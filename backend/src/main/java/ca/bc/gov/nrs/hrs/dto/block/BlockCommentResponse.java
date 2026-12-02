package ca.bc.gov.nrs.hrs.dto.block;

import java.time.Instant;

/**
 * Response payload for {@code GET/POST .../comments}.
 *
 * @param commentId comment identifier
 * @param context comment context
 * @param text comment body text
 * @param author audit actor who created the comment
 * @param createdAt creation timestamp
 */
public record BlockCommentResponse(
    Long commentId, String context, String text, String author, Instant createdAt) {}
