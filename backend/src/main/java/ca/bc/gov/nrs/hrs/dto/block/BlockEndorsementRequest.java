package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * Request payload for {@code PUT .../endorsement}.
 *
 * @param submitter required submitter details
 * @param sponsors optional list of sponsor details
 */
public record BlockEndorsementRequest(
    @NotNull(message = "submitter is required") @Valid EndorsementPersonDto submitter,
    List<@NotNull(message = "sponsor entry must not be null") @Valid EndorsementPersonDto>
        sponsors) {}
