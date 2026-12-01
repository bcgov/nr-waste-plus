package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResult;
import ca.bc.gov.nrs.hrs.dto.block.BlockRequirementItemRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockRequirementItemResponse;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockRequirementEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.repository.block.BlockRequirementRepository;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import io.micrometer.observation.annotation.Observed;
import io.micrometer.tracing.annotation.NewSpan;
import jakarta.servlet.http.HttpServletRequest;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Manages block additional-requirement answers and optional evidence attachment links, preserving
 * answer history by soft-deleting prior live rows on re-answer.
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Observed
public class BlockRequirementService {

  private static final Set<String> DOCUMENT_REQUIRED_CODES =
      Set.of("RATIONALE_REQUIRED", "BURNT_PILES");

  private final BlockChildAccessSupport accessSupport;
  private final BlockRequirementRepository requirementRepository;
  private final AttachmentService attachmentService;

  /**
   * Lists all active requirement answers for a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return requirement answers paired with the block's current revision
   */
  @NewSpan
  @Transactional(readOnly = true)
  public BlockAdditionalRequirementsResult getRequirements(
      Jwt jwt, Long reportingUnitId, Long blockId) {
    accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlock(reportingUnitId, blockId);

    List<BlockRequirementItemResponse> items =
        requirementRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(blockId).stream()
            .map(BlockRequirementService::toItemResponse)
            .toList();

    return new BlockAdditionalRequirementsResult(
        new BlockAdditionalRequirementsResponse(items), block.getRevision());
  }

  /**
   * Records or updates requirement answers for a submission block. Re-answering an existing
   * requirement code soft-deletes the previous live row before inserting the new one.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request requirement answers to record
   * @return updated requirement answers paired with the bumped block revision
   */
  @NewSpan
  @Transactional
  public BlockAdditionalRequirementsResult updateRequirements(
      HttpServletRequest servletRequest,
      Jwt jwt,
      Long reportingUnitId,
      Long blockId,
      BlockAdditionalRequirementsRequest request) {

    ReportingUnitEntity reportingUnit =
        accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlockForUpdate(reportingUnitId, blockId);
    accessSupport.requireEditable(jwt, reportingUnit, block);
    ConditionalRequestSupport.requireMatch(servletRequest, block.getRevision());

    Set<String> seenCodes = new HashSet<>();
    for (BlockRequirementItemRequest item : request.requirements()) {
      String normalizedCode = normalizeCode(item.requirementCode());
      if (!seenCodes.add(normalizedCode)) {
        throw new ResponseStatusException(
            HttpStatus.UNPROCESSABLE_CONTENT,
            String.format("Duplicate requirementCode '%s' in request.", normalizedCode));
      }
      attachmentService.validateBelongsToBlock(blockId, item.linkedAttachmentId());
    }

    for (BlockRequirementItemRequest item : request.requirements()) {
      String normalizedCode = normalizeCode(item.requirementCode());
      requirementRepository
          .findByBlockIdAndRequirementCodeIgnoreCaseAndDeletedFalse(blockId, normalizedCode)
          .ifPresent(
              existing -> {
                existing.setDeleted(true);
                // Flush soft-delete before insert so uq_block_requirement_live is satisfied.
                requirementRepository.saveAndFlush(existing);
              });

      BlockRequirementEntity entity = new BlockRequirementEntity();
      entity.setBlockId(blockId);
      entity.setRequirementCode(normalizedCode);
      entity.setAnsweredYes(item.answeredYes());
      entity.setLinkedAttachmentId(item.linkedAttachmentId());
      requirementRepository.saveAndFlush(entity);
    }

    Long updatedRevision = accessSupport.bumpBlockRevision(block);

    List<BlockRequirementItemResponse> items =
        requirementRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(blockId).stream()
            .map(BlockRequirementService::toItemResponse)
            .toList();

    log.info("Updated {} requirement(s) for block {}", request.requirements().size(), blockId);

    return new BlockAdditionalRequirementsResult(
        new BlockAdditionalRequirementsResponse(items), updatedRevision);
  }

  private static String normalizeCode(String code) {
    return code.trim().toUpperCase(Locale.ROOT);
  }

  private static BlockRequirementItemResponse toItemResponse(BlockRequirementEntity entity) {
    boolean documentRequired =
        Boolean.TRUE.equals(entity.getAnsweredYes())
            && entity.getRequirementCode() != null
            && DOCUMENT_REQUIRED_CODES.contains(
                entity.getRequirementCode().trim().toUpperCase(Locale.ROOT));
    return new BlockRequirementItemResponse(
        entity.getRequirementCode(),
        entity.getAnsweredYes(),
        entity.getLinkedAttachmentId(),
        documentRequired);
  }
}
