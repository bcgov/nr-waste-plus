package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResult;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockEndorsementService;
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

/** REST controller for block endorsement (submitter and sponsors) endpoints. */
@RestController
@RequestMapping("/api/reporting-units")
@RequiredArgsConstructor
@Observed
public class BlockEndorsementController {

  private final BlockEndorsementService endorsementService;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Retrieves the endorsement details for a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return {@code 200 OK} with endorsement details and current block {@code ETag}
   */
  @GetMapping({
    "/{reportingUnitId}/{blockId}/endorsement",
    "/{reportingUnitId}/blocks/{blockId}/endorsement"
  })
  public ResponseEntity<BlockEndorsementResponse> getEndorsement(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "GET");
    BlockEndorsementResult result =
        endorsementService.getEndorsement(jwt, reportingUnitId, blockId);
    return withEtag(result);
  }

  /**
   * Updates the submitter and sponsor endorsement details for a submission block.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request endorsement payload
   * @return {@code 200 OK} with updated endorsement details and new block {@code ETag}
   */
  @PutMapping({
    "/{reportingUnitId}/{blockId}/endorsement",
    "/{reportingUnitId}/blocks/{blockId}/endorsement"
  })
  public ResponseEntity<BlockEndorsementResponse> updateEndorsement(
      HttpServletRequest servletRequest,
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @Valid @RequestBody BlockEndorsementRequest request) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "PUT");
    BlockEndorsementResult result =
        endorsementService.updateEndorsement(
            servletRequest, jwt, reportingUnitId, blockId, request);
    return withEtag(result);
  }

  private static ResponseEntity<BlockEndorsementResponse> withEtag(BlockEndorsementResult result) {
    var builder = ResponseEntity.ok();
    if (result.blockRevision() != null) {
      builder.header(HttpHeaders.ETAG, ConditionalRequestSupport.eTagOf(result.blockRevision()));
    }
    return builder.body(result.response());
  }
}
