package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResult;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockAreaService;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import io.micrometer.observation.annotation.Observed;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for block area-segment endpoints.
 *
 * <p>Exposes the block's area and road segments under the reporting unit that owns the block.
 * Authorization matches the block details endpoint: {@link ResourceScopeGuard} enforces client
 * scope and role rules for the reporting unit before the service runs, and writes additionally
 * require an editable block lifecycle state and a matching {@code If-Match} revision.
 */
@RestController
@RequestMapping("/api/reporting-units")
@RequiredArgsConstructor
@Observed
public class BlockAreaController {

  private final BlockAreaService areaService;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Lists the area and road segments of a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return {@code 200 OK} with the segments and the current block {@code ETag}
   */
  @GetMapping({
    "/{reportingUnitId}/{blockId}/areas",
    "/{reportingUnitId}/blocks/{blockId}/areas"
  })
  public ResponseEntity<BlockAreaSegmentsResponse> getAreas(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "GET");
    BlockAreaSegmentsResult result = areaService.getAreas(jwt, reportingUnitId, blockId);
    return ConditionalRequestSupport.okWithEtag(result.response(), result.blockRevision());
  }

  /**
   * Replaces the area and road segments of a submission block.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request complete segment list to store
   * @return {@code 200 OK} with the stored segments and the new block {@code ETag}
   */
  @PutMapping({
    "/{reportingUnitId}/{blockId}/areas",
    "/{reportingUnitId}/blocks/{blockId}/areas"
  })
  public ResponseEntity<BlockAreaSegmentsResponse> updateAreas(
      HttpServletRequest servletRequest,
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @Valid @RequestBody BlockAreaSegmentsRequest request) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "PUT");
    BlockAreaSegmentsResult result =
        areaService.updateAreas(servletRequest, jwt, reportingUnitId, blockId, request);
    return ConditionalRequestSupport.okWithEtag(result.response(), result.blockRevision());
  }
}
