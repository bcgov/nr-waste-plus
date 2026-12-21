package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import java.math.BigDecimal;

/**
 * One area or road segment in a {@code PUT .../areas} request.
 *
 * <p>Server-owned fields are not accepted: the segment identifier, its parent block, the segment
 * area and the net waste area are assigned by the backend. {@code source} is normalised by the
 * server, which stores {@code MANUAL} for every value it did not resolve itself.
 *
 * <p>The field names mirror the stored {@link BlockAreaSegmentDto} projection: {@code blockMarkId}
 * identifies the cutting authority and {@code roadLengthM}/{@code roadWidthM} are the road section
 * length and average width.
 *
 * @param blockMarkId optional block mark this segment is attributed to; must belong to the block
 * @param source requested derivation source ({@code MANUAL} or {@code FTA_PREFILL}); {@code null}
 *     means manual
 * @param startingAreaHa starting area in hectares
 * @param roadLengthM road section length in metres
 * @param roadWidthM road section average width in metres
 */
public record BlockAreaSegmentRequest(
    Long blockMarkId,
    String source,
    @DecimalMin(value = "0.0", message = "startingAreaHa must not be negative")
        @Digits(integer = 9, fraction = 3, message = "startingAreaHa must have at most 3 decimals")
        BigDecimal startingAreaHa,
    @DecimalMin(value = "0.0", message = "roadLengthM must not be negative")
        @Digits(integer = 9, fraction = 3, message = "roadLengthM must have at most 3 decimals")
        BigDecimal roadLengthM,
    @DecimalMin(value = "0.0", message = "roadWidthM must not be negative")
        @Digits(integer = 9, fraction = 3, message = "roadWidthM must have at most 3 decimals")
        BigDecimal roadWidthM) {}
