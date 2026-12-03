package ca.bc.gov.nrs.hrs.dto.block;

/**
 * Single requirement entry in {@code GET/PUT .../additional-requirements} responses.
 *
 * @param requirementCode stable requirement code
 * @param answeredYes whether the requirement was answered affirmatively
 * @param linkedAttachmentId optional linked attachment id
 * @param documentRequired {@code true} when an affirmative answer requires a supporting document
 */
public record BlockRequirementItemResponse(
    String requirementCode,
    Boolean answeredYes,
    Long linkedAttachmentId,
    boolean documentRequired) {}
