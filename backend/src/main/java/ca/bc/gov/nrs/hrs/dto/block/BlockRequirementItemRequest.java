package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Single requirement answer in {@code PUT .../additional-requirements}.
 *
 * <p>The {@code requirementCode} set is intentionally open (not restricted to a closed enum) so new
 * questionnaire codes can be recorded without a schema/enum deployment, while known hold-triggering
 * and document-requiring codes are centralized in {@link BlockRequirementCode}.
 *
 * @param requirementCode stable requirement code (e.g. {@code RATIONALE_REQUIRED})
 * @param answeredYes whether the requirement was answered affirmatively
 * @param linkedAttachmentId optional attachment id belonging to the same block
 */
public record BlockRequirementItemRequest(
    @NotBlank(message = "requirementCode is required")
        @Size(max = 64, message = "requirementCode must not exceed 64 characters")
        String requirementCode,
    @NotNull(message = "answeredYes is required") Boolean answeredYes,
    Long linkedAttachmentId) {}
