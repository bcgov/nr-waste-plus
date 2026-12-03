package ca.bc.gov.nrs.hrs.dto.block;

import java.util.List;

/**
 * Response payload for {@code GET/PUT .../additional-requirements}.
 *
 * @param requirements recorded requirement responses
 */
public record BlockAdditionalRequirementsResponse(
    List<BlockRequirementItemResponse> requirements) {}
