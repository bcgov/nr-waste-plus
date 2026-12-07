package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.PastOrPresent;
import java.time.LocalDate;

/**
 * Request payload for partially updating a submission block's details.
 *
 * <p>Only {@code plcDate} is in scope. When {@code plcDate} is {@code null} (either omitted or
 * explicitly {@code null}), the existing {@code plcDate} on the block is left unchanged.
 *
 * @param plcDate planned completion date for the block (past or present), or {@code null} to
 *     leave unchanged
 */
public record BlockPatchRequestDto(@PastOrPresent LocalDate plcDate) {}
