package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Single requirement answer in {@code PUT .../additional-requirements}.
 *
 * @param requirementCode stable requirement code (e.g. {@code RATIONALE_REQUIRED})
 * @param answeredYes whether the requirement was answered affirmatively
 * @param linkedAttachmentId optional attachment id belonging to the same block
 */
public record BlockRequirementItemRequest(
    @NotBlank(message = "requirementCode is required")
        @Size(max = 64, message = "requirementCode must not exceed 64 characters")
        String requirementCode,
    Boolean answeredYes,
    Long linkedAttachmentId) {}
