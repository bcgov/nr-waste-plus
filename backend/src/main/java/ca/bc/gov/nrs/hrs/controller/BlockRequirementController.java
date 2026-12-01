package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResult;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockRequirementService;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import io.micrometer.observation.annotation.Observed;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** REST controller for block additional-requirements endpoints. */
@RestController
@RequestMapping("/api/reporting-units")
@RequiredArgsConstructor
@Observed
public class BlockRequirementController {

  private final BlockRequirementService requirementService;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Lists the active requirement answers for a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return {@code 200 OK} with requirement answers and current block {@code ETag}
   */
  @GetMapping({
    "/{reportingUnitId}/{blockId}/additional-requirements",
    "/{reportingUnitId}/blocks/{blockId}/additional-requirements"
  })
  public ResponseEntity<BlockAdditionalRequirementsResponse> getRequirements(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "GET");
    BlockAdditionalRequirementsResult result =
        requirementService.getRequirements(jwt, reportingUnitId, blockId);
    return withEtag(result);
  }

  /**
   * Records or updates requirement answers for a submission block.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request requirement answers payload
   * @return {@code 200 OK} with updated requirement answers and new block {@code ETag}
   */
  @PutMapping({
    "/{reportingUnitId}/{blockId}/additional-requirements",
    "/{reportingUnitId}/blocks/{blockId}/additional-requirements"
  })
  public ResponseEntity<BlockAdditionalRequirementsResponse> updateRequirements(
      HttpServletRequest servletRequest,
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @Valid @RequestBody BlockAdditionalRequirementsRequest request) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "PUT");
    BlockAdditionalRequirementsResult result =
        requirementService.updateRequirements(
            servletRequest, jwt, reportingUnitId, blockId, request);
    return withEtag(result);
  }

  private static ResponseEntity<BlockAdditionalRequirementsResponse> withEtag(
      BlockAdditionalRequirementsResult result) {
    var builder = ResponseEntity.ok();
    if (result.blockRevision() != null) {
      builder.header(HttpHeaders.ETAG, ConditionalRequestSupport.eTagOf(result.blockRevision()));
    }
    return builder.body(result.response());
  }
}
