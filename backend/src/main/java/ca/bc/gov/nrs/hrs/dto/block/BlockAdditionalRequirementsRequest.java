package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * Request payload for {@code PUT .../additional-requirements}.
 *
 * @param requirements list of requirement answers to record
 */
public record BlockAdditionalRequirementsRequest(
    @NotNull(message = "requirements is required")
        List<@NotNull(message = "requirement entry must not be null") @Valid
                BlockRequirementItemRequest>
            requirements) {}
