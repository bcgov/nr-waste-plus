package ca.bc.gov.nrs.hrs.dto.block;

import java.util.List;

/**
 * Response payload for {@code GET/PUT .../endorsement}.
 *
 * @param submitter recorded submitter details, or {@code null} if not yet set
 * @param sponsors recorded sponsor details
 * @param endorsementLetterRequired {@code true} when any sponsor differs from the submitter
 */
public record BlockEndorsementResponse(
    EndorsementPersonDto submitter,
    List<EndorsementPersonDto> sponsors,
    boolean endorsementLetterRequired) {}
