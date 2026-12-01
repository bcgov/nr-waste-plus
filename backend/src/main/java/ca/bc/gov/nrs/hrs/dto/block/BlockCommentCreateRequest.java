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

  /** Maximum allowed length for a trimmed comment body. */
  public static final int MAX_TEXT_LENGTH = 2000;

  /** Trims {@code context} and {@code text} prior to Bean Validation. */
  public BlockCommentCreateRequest {
    context = context != null ? context.trim() : null;
    text = text != null ? text.trim() : null;
  }
}
