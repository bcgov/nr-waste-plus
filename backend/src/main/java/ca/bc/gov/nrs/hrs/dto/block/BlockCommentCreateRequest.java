package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for {@code POST .../comments}.
 *
 * @param context comment context (e.g. {@code SUBMISSION} or {@code GENERAL})
 * @param text comment body text (trimmed, 1 to 2000 characters)
 */
public record BlockCommentCreateRequest(
    @NotBlank(message = "context is required")
        @Size(max = 32, message = "context must not exceed 32 characters")
        String context,
    @NotBlank(message = "text is required")
        @Size(max = MAX_TEXT_LENGTH, message = "text must not exceed 2000 characters")
        String text) {

  /** Maximum comment text length. */
  public static final int MAX_TEXT_LENGTH = 2000;
}
