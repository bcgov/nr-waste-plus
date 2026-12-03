package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.dto.base.Role;
import ca.bc.gov.nrs.hrs.dto.block.BlockCommentCreateRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockCommentResponse;
import ca.bc.gov.nrs.hrs.entity.block.BlockCommentEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.repository.block.BlockCommentRepository;
import io.micrometer.observation.annotation.Observed;
import io.micrometer.tracing.annotation.NewSpan;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Manages standalone submission and general comments on a submission block. */
@Service
@RequiredArgsConstructor
@Slf4j
@Observed
public class BlockCommentService {

  private static final Set<String> ALLOWED_CONTEXTS = Set.of("SUBMISSION", "GENERAL");

  private final BlockChildAccessSupport accessSupport;
  private final BlockCommentRepository commentRepository;

  /**
   * Lists non-deleted comments for a submission block, optionally filtered by {@code context},
   * ordered by creation timestamp ascending.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param context optional comment context filter (e.g. {@code SUBMISSION})
   * @return comments ordered by {@code createdAt} ascending
   */
  @NewSpan
  @Transactional(readOnly = true)
  public List<BlockCommentResponse> listComments(
      Jwt jwt, Long reportingUnitId, Long blockId, String context) {
    accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    accessSupport.loadBlock(reportingUnitId, blockId);

    List<BlockCommentEntity> entities;
    if (StringUtils.isNotBlank(context)) {
      String normalizedContext = validateAndNormalizeContext(context);
      entities =
          commentRepository.findByBlockIdAndContextAndDeletedFalseOrderByCreatedAtAscIdAsc(
              blockId, normalizedContext);
    } else {
      entities = commentRepository.findByBlockIdAndDeletedFalseOrderByCreatedAtAscIdAsc(blockId);
    }

    return entities.stream().map(BlockCommentService::toResponse).toList();
  }

  /**
   * Creates a new comment on a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request comment payload
   * @return the created comment
   */
  @NewSpan
  @Transactional
  public BlockCommentResponse createComment(
      Jwt jwt, Long reportingUnitId, Long blockId, BlockCommentCreateRequest request) {

    ReportingUnitEntity reportingUnit =
        accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    accessSupport.loadBlock(reportingUnitId, blockId);

    // Comments stay open across block lifecycle states (including submitted/hold) so reviewers
    // and submitters can collaborate; only read-only VIEWER callers are blocked with 403.
    Role role = accessSupport.resolveActorRole(jwt, reportingUnit.getClientNumber());
    if (role == Role.VIEWER) {
      throw new ResponseStatusException(
          HttpStatus.FORBIDDEN, "Caller does not have permission to comment on this block.");
    }

    String normalizedContext = validateAndNormalizeContext(request.context());

    BlockCommentEntity entity = new BlockCommentEntity();
    entity.setBlockId(blockId);
    entity.setContext(normalizedContext);
    entity.setComment(request.text());

    BlockCommentEntity saved = commentRepository.saveAndFlush(entity);
    log.info(
        "Created comment {} (context={}) for block {}",
        saved.getId(),
        normalizedContext,
        blockId);
    return toResponse(saved);
  }

  private static String validateAndNormalizeContext(String context) {
    String normalizedContext = context.trim().toUpperCase(Locale.ROOT);
    if (!ALLOWED_CONTEXTS.contains(normalizedContext)) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          String.format("Unsupported comment context '%s'.", normalizedContext));
    }
    return normalizedContext;
  }

  private static BlockCommentResponse toResponse(BlockCommentEntity entity) {
    return new BlockCommentResponse(
        entity.getId(),
        entity.getContext(),
        entity.getComment(),
        entity.getCreatedBy(),
        entity.getCreatedAt());
  }
}
