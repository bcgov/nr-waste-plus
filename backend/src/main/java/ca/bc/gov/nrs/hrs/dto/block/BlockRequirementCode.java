package ca.bc.gov.nrs.hrs.dto.block;

import java.util.Arrays;
import java.util.Optional;

/**
 * Well-known block additional-requirement codes that carry server-side document or lifecycle hold
 * semantics.
 */
public enum BlockRequirementCode {
  RATIONALE_REQUIRED(true, true),
  BURNT_PILES(true, true);

  private final boolean documentRequiredWhenYes;
  private final boolean holdTriggerWhenYes;

  BlockRequirementCode(boolean documentRequiredWhenYes, boolean holdTriggerWhenYes) {
    this.documentRequiredWhenYes = documentRequiredWhenYes;
    this.holdTriggerWhenYes = holdTriggerWhenYes;
  }

  /**
   * Resolves a requirement code string (trimmed, case-insensitive) to a known enum constant.
   *
   * @param code raw requirement code
   * @return matching {@link BlockRequirementCode}, or empty for open/custom codes
   */
  public static Optional<BlockRequirementCode> fromCode(String code) {
    if (code == null || code.isBlank()) {
      return Optional.empty();
    }
    String normalized = code.trim();
    return Arrays.stream(values()).filter(v -> v.name().equalsIgnoreCase(normalized)).findFirst();
  }

  /**
   * Returns {@code true} when an affirmative answer for {@code code} requires a supporting
   * document.
   *
   * @param code requirement code
   * @param answeredYes recorded answer
   * @return {@code true} when a supporting document is required
   */
  public static boolean isDocumentRequired(String code, Boolean answeredYes) {
    return Boolean.TRUE.equals(answeredYes)
        && fromCode(code).map(c -> c.documentRequiredWhenYes).orElse(false);
  }

  /**
   * Returns {@code true} when an affirmative answer for {@code code} triggers a lifecycle hold.
   *
   * @param code requirement code
   * @param answeredYes recorded answer
   * @return {@code true} when a lifecycle hold is triggered
   */
  public static boolean triggersHold(String code, Boolean answeredYes) {
    return Boolean.TRUE.equals(answeredYes)
        && fromCode(code).map(c -> c.holdTriggerWhenYes).orElse(false);
  }
}
