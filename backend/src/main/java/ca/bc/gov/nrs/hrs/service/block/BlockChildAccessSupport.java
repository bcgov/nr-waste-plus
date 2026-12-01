package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.dto.base.IdentityProvider;
import ca.bc.gov.nrs.hrs.dto.base.Role;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.entity.block.StatusEventEntity;
import ca.bc.gov.nrs.hrs.exception.BlockNotFoundException;
import ca.bc.gov.nrs.hrs.exception.ReportingUnitNotFoundException;
import ca.bc.gov.nrs.hrs.repository.block.BlockRepository;
import ca.bc.gov.nrs.hrs.repository.block.ReportingUnitRepository;
import ca.bc.gov.nrs.hrs.repository.block.StatusEventRepository;
import ca.bc.gov.nrs.hrs.service.lifecycle.TransitionEvaluationResult;
import ca.bc.gov.nrs.hrs.service.lifecycle.TransitionPolicyService;
import ca.bc.gov.nrs.hrs.util.JwtPrincipalUtil;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Shared access, state-resolution, editability, and optimistic-revision helpers for block child
 * resource services.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class BlockChildAccessSupport {

  private final ReportingUnitRepository reportingUnitRepository;
  private final BlockRepository blockRepository;
  private final StatusEventRepository statusEventRepository;
  private final TransitionPolicyService transitionPolicyService;

  /**
   * Loads a non-deleted reporting unit and enforces BCeID client-number isolation.
   *
   * @param jwt caller JWT principal, if present
   * @param reportingUnitId reporting unit identifier
   * @return the active reporting unit entity
   */
  public ReportingUnitEntity loadAuthorizedReportingUnit(Jwt jwt, Long reportingUnitId) {
    ReportingUnitEntity reportingUnit =
        reportingUnitRepository
            .findByIdAndDeletedFalse(reportingUnitId)
            .orElseThrow(() -> new ReportingUnitNotFoundException(reportingUnitId));
    validateClientAccess(jwt, reportingUnit);
    return reportingUnit;
  }

  /**
   * Loads a non-deleted block belonging to the given reporting unit.
   *
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId block identifier
   * @return the active block entity
   */
  public BlockEntity loadBlock(Long reportingUnitId, Long blockId) {
    return blockRepository
        .findByIdAndReportingUnitIdAndDeletedFalse(blockId, reportingUnitId)
        .orElseThrow(() -> new BlockNotFoundException(blockId, reportingUnitId));
  }

  /**
   * Loads a non-deleted block with a pessimistic write lock for update operations.
   *
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId block identifier
   * @return the locked block entity
   */
  public BlockEntity loadBlockForUpdate(Long reportingUnitId, Long blockId) {
    return blockRepository
        .findByIdAndReportingUnitIdAndDeletedFalseForUpdate(blockId, reportingUnitId)
        .orElseThrow(() -> new BlockNotFoundException(blockId, reportingUnitId));
  }

  /**
   * Verifies that the caller's role is permitted to edit the block in its current lifecycle state.
   *
   * @param jwt caller JWT principal
   * @param reportingUnit owning reporting unit
   * @param block target block
   */
  public void requireEditable(Jwt jwt, ReportingUnitEntity reportingUnit, BlockEntity block) {
    String currentState = resolveBlockState(statusEventRepository, block.getId(), block.isDraft());
    Role role = resolveActorRole(jwt, reportingUnit.getClientNumber());
    IdentityProvider provider = jwt != null ? JwtPrincipalUtil.getIdentityProvider(jwt) : null;
    TransitionEvaluationResult decision =
        transitionPolicyService.canEdit(currentState, role, provider);
    if (!decision.allowed()) {
      HttpStatus status =
          decision.denialReason() == TransitionEvaluationResult.DenialReason.ROLE_NOT_ALLOWED
              ? HttpStatus.FORBIDDEN
              : HttpStatus.CONFLICT;
      ResponseStatusException ex = new ResponseStatusException(status, decision.reason());
      ex.getBody().setProperty("code", "EDIT_NOT_ALLOWED");
      ex.getBody().setProperty("state", currentState);
      ex.getBody().setProperty("blockState", currentState);
      throw ex;
    }
  }

  /**
   * Resolves the caller's effective role for the given client number.
   *
   * @param jwt caller JWT principal
   * @param clientNumber reporting unit client number
   * @return effective {@link Role}
   */
  public Role resolveActorRole(Jwt jwt, String clientNumber) {
    return resolveRole(jwt, clientNumber);
  }

  /**
   * Resolves the caller's effective role for the given client number.
   *
   * @param jwt caller JWT principal
   * @param clientNumber reporting unit client number
   * @return effective {@link Role}
   */
  public static Role resolveRole(Jwt jwt, String clientNumber) {
    if (jwt == null) {
      return Role.VIEWER;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.ADMIN)) {
      return Role.ADMIN;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.AREA)) {
      return Role.AREA;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.DISTRICT)) {
      return Role.DISTRICT;
    }
    if (clientNumber != null
        && JwtPrincipalUtil.hasAbstractRole(jwt, Role.SUBMITTER, clientNumber)) {
      return Role.SUBMITTER;
    }
    return Role.VIEWER;
  }

  /**
   * Resolves the current lifecycle state of a block from its latest status event, falling back to
   * {@code DRAFT} or {@code SUBMITTED} based on {@code isDraft}.
   *
   * @param statusEventRepository repository for block status events
   * @param blockId block identifier
   * @param isDraft whether the block is marked as draft
   * @return resolved lifecycle state code
   */
  public static String resolveBlockState(
      StatusEventRepository statusEventRepository, Long blockId, boolean isDraft) {
    return statusEventRepository
        .findFirstByBlockIdOrderByCreatedAtDescIdDesc(blockId)
        .map(StatusEventEntity::getStatus)
        .orElse(
            isDraft
                ? TransitionPolicyService.STATE_DRAFT
                : TransitionPolicyService.STATE_SUBMITTED);
  }

  /**
   * Touches and flushes the block entity so JPA increments its optimistic {@code revision} counter.
   *
   * @param block locked block entity
   * @return the updated revision
   */
  public Long bumpBlockRevision(BlockEntity block) {
    block.setUpdatedAt(Instant.now());
    return blockRepository.saveAndFlush(block).getRevision();
  }

  private void validateClientAccess(Jwt jwt, ReportingUnitEntity reportingUnit) {
    if (jwt == null) {
      return;
    }
    IdentityProvider idp =
        IdentityProvider.fromClaim(JwtPrincipalUtil.getProvider(jwt)).orElse(null);
    if (IdentityProvider.BUSINESS_BCEID == idp) {
      List<String> userClientNumbers = JwtPrincipalUtil.getClientFromRoles(jwt);
      if (!userClientNumbers.contains(reportingUnit.getClientNumber())) {
        log.warn(
            "SECURITY: BCeID user {} attempted unauthorized access to reporting unit {}",
            JwtPrincipalUtil.getUserId(jwt),
            reportingUnit.getId());
        throw new ReportingUnitNotFoundException(reportingUnit.getId());
      }
    }
  }
}
