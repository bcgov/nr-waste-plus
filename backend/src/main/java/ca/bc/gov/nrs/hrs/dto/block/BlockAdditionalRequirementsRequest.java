package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Request payload for {@code PUT .../additional-requirements}.
 *
 * @param requirements list of requirement answers to record (capped at 50 entries)
 */
public record BlockAdditionalRequirementsRequest(
    @NotNull(message = "requirements is required")
        @Size(max = 50, message = "requirements must not exceed 50 entries")
        List<@NotNull(message = "requirement entry must not be null") @Valid
                BlockRequirementItemRequest>
            requirements) {}
