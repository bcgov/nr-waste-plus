package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.configuration.FeatureFlagsConfiguration;
import ca.bc.gov.nrs.hrs.dto.base.FeatureFlag;
import ca.bc.gov.nrs.hrs.dto.block.BlockCalculationDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockCreateRequestDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockListItemDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockPatchRequestDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockResponseDto;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.exception.NotFoundGenericException;
import ca.bc.gov.nrs.hrs.mapper.block.BlockMapper;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.ReportingUnitBlockService;
import ca.bc.gov.nrs.hrs.service.block.BlockCalculationService;
import ca.bc.gov.nrs.hrs.service.block.BlockService;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import io.micrometer.observation.annotation.Observed;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * REST controller exposing block endpoints nested under a reporting unit.
 *
 * <p>Provides HTTP endpoints for creating a new block under a reporting unit, retrieving a single
 * block's details, listing the blocks of a reporting unit, and reading the latest calculation
 * snapshot for a block. Block details are resolved from postgres when the reporting unit lives
 * there and fall back to the legacy API otherwise, mirroring the reporting-unit details behaviour.
 *
 * <p>The details endpoint is gated behind {@link FeatureFlag#REPORTING_UNIT_BLOCK_DETAILS_ENABLED}.
 * When the flag is disabled the controller responds with HTTP 404 so the feature remains invisible
 * to callers. The block creation, block-list, and calculation endpoints are not flag-gated.
 */
@RestController
@RequestMapping("/api/reporting-units")
@RequiredArgsConstructor
@Slf4j
@Observed
public class BlockController {

  private final BlockService blockService;
  private final ReportingUnitBlockService reportingUnitBlockService;
  private final BlockCalculationService blockCalculationService;
  private final FeatureFlagsConfiguration featureFlagsConfiguration;
  private final BlockMapper blockMapper;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Creates a new submission block under the specified reporting unit.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId target reporting unit identifier
   * @param request creation payload specifying block subtype
   * @return 201 Created with the created block details, Location header, and strong ETag header
   */
  @PostMapping("/{reportingUnitId}/blocks")
  public ResponseEntity<BlockResponseDto> create(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @RequestBody BlockCreateRequestDto request) {
    resourceScopeGuard.verify(jwt, reportingUnitId);

    if (request == null || request.blockType() == null) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Block type is required");
    }

    log.info("Creating block under reporting unit {}", reportingUnitId);

    BlockEntity created =
        blockService.create(
            jwt, reportingUnitId, request.blockType(), request.expectedReportingUnitState());
    URI location =
        URI.create(
            String.format("/api/reporting-units/%d/blocks/%d", reportingUnitId, created.getId()));

    var responseBuilder = ResponseEntity.created(location);
    if (created.getRevision() != null) {
      responseBuilder.header(
          HttpHeaders.ETAG, ConditionalRequestSupport.eTagOf(created.getRevision()));
    }

    return responseBuilder.body(blockMapper.toResponseDto(created));
  }

  /**
   * Partially updates a Postgres-backed submission block's details.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId target block identifier
   * @param request HTTP request (used to extract {@code If-Match} header)
   * @param body partial update payload ({@code plcDate} in scope)
   * @return {@code 200 OK} with the updated block details and ETag header (bumped if changed,
   *     unchanged if no-op)
   */
  @PatchMapping("/{reportingUnitId}/blocks/{blockId}")
  public ResponseEntity<BlockResponseDto> patchBlock(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      HttpServletRequest request,
      @Valid @RequestBody BlockPatchRequestDto body) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "PATCH");

    log.info("Patching block {} of reporting unit {}", blockId, reportingUnitId);

    BlockResponseDto updated = blockService.patchBlock(jwt, reportingUnitId, blockId, request, body);
    return ConditionalRequestSupport.okWithEtag(updated, updated.revision());
  }

  /**
   * Retrieve the details of a block owned by a reporting unit.
   *
   * <p>Delegates to {@link BlockService} to resolve the block from postgres or the legacy API. The
   * response carries an {@code isLegacy} marker identifying the store of origin.
   *
   * <p>Returns HTTP 404 when {@link FeatureFlag#REPORTING_UNIT_BLOCK_DETAILS_ENABLED} is disabled,
   * when the reporting unit does not exist in the owning store, or when the block does not belong
   * to the reporting unit.
   *
   * <p>Validates that the authenticated user has permission to access the block's reporting unit.
   * For BCeID business users, validates that the owning client number matches one of the user's
   * authorized client numbers. IDIR and BCSC users bypass the client-level check.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting-unit identifier
   * @param blockId the block identifier
   * @return a {@link BlockResponseDto} containing the block's details and source marker
   * @throws NotFoundGenericException when the feature flag is disabled or the block cannot be found
   */
  @GetMapping({
    "/{reportingUnitId}/{blockId}",
    "/{reportingUnitId}/blocks/{blockId}"
  })
  public BlockResponseDto getBlockDetails(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId) {

    if (!featureFlagsConfiguration.isEnabled(FeatureFlag.REPORTING_UNIT_BLOCK_DETAILS_ENABLED)) {
      throw new NotFoundGenericException("reporting-unit-block-details");
    }

    resourceScopeGuard.verify(jwt, reportingUnitId);

    log.info("Fetching details for block {} of RU {}", blockId, reportingUnitId);

    return blockService.getBlockDetails(reportingUnitId, blockId, jwt);
  }

  /**
   * Retrieve the block list for a reporting unit.
   *
   * <p>Returns a single page of block rows assembled either from the postgres block tables or from
   * the legacy API, depending on where the reporting unit lives. Unlike the details endpoint this
   * endpoint is not gated behind {@link FeatureFlag#REPORTING_UNIT_BLOCK_DETAILS_ENABLED}.
   *
   * <p>Validates that the authenticated user has permission to access the reporting unit's blocks.
   * For BCeID business users, validates that the owning client number matches one of the user's
   * authorized client numbers. IDIR and BCSC users bypass the client-level check.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the unique identifier of the reporting unit
   * @return a single page of block rows; never null
   * @throws ResponseStatusException with HTTP 403 if a BCeID caller is scoped to a different
   *     client than the reporting unit's owner
   */
  @GetMapping("/{reportingUnitId}/blocks")
  public Page<BlockListItemDto> getReportingUnitBlocks(
      @AuthenticationPrincipal Jwt jwt, @PathVariable Long reportingUnitId) {
    resourceScopeGuard.verify(jwt, reportingUnitId);

    log.info("Fetching blocks for reporting unit {}", reportingUnitId);

    return reportingUnitBlockService.getBlockList(reportingUnitId, jwt);
  }

  /**
   * Returns the latest calculation snapshot for the given block.
   *
   * <p>Mapped under both URLs: the original {@code /{reportingUnitId}/blocks/{blockId}/calculation}
   * path served by the pre-consolidation {@code BlockCalculationController} (kept so existing
   * callers do not 404), and the reporting-unit-scoped {@code /{reportingUnitId}/{blockId}/
   * calculation} path that mirrors the block details endpoint.
   *
   * @param blockId the block identifier
   * @param reportingUnitId the parent reporting-unit identifier
   * @param jwt the authenticated caller's token
   * @return 200 with the latest snapshot, or 404 if no snapshot exists
   */
  @GetMapping({
    "/{reportingUnitId}/blocks/{blockId}/calculation",
    "/{reportingUnitId}/{blockId}/calculation"
  })
  public ResponseEntity<BlockCalculationDto> getLatest(
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @AuthenticationPrincipal Jwt jwt) {
    resourceScopeGuard.verify(jwt, reportingUnitId);

    return blockCalculationService
        .findLatest(reportingUnitId, blockId, jwt)
        .map(ResponseEntity::ok)
        .orElse(ResponseEntity.notFound().build());
  }
}
