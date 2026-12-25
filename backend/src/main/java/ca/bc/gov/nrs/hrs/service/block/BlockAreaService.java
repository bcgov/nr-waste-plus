package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResult;
import ca.bc.gov.nrs.hrs.entity.block.BlockAreaSegmentEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockMarkEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.mapper.block.BlockAreaSegmentMapper;
import ca.bc.gov.nrs.hrs.repository.block.BlockAreaSegmentRepository;
import ca.bc.gov.nrs.hrs.repository.block.BlockMarkRepository;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import io.micrometer.observation.annotation.Observed;
import io.micrometer.tracing.annotation.NewSpan;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Manages the area and road segments of a submission block.
 *
 * <p>Reads return the block's stored segments; updates replace the whole list, soft-deleting the
 * rows the request omits, and bump the owning block revision so the returned {@code ETag} tracks
 * the change. Segments only exist for Postgres-backed blocks.
 *
 * <p>FTA resolution and the calculation engine are not wired into this service yet: a requested
 * {@code FTA_PREFILL} source was not resolved by the server, so it is stored as {@code MANUAL} per
 * the documented contract, and the response warnings list stays empty.
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Observed
public class BlockAreaService {

  private static final String SOURCE_MANUAL = "MANUAL";
  private static final String SOURCE_FTA_PREFILL = "FTA_PREFILL";

  private final BlockChildAccessSupport accessSupport;
  private final BlockAreaSegmentRepository segmentRepository;
  private final BlockMarkRepository blockMarkRepository;
  private final BlockAreaSegmentMapper segmentMapper;

  /**
   * Returns the stored area and road segments of a block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return segment payload paired with the block's current revision
   */
  @NewSpan
  @Transactional(readOnly = true)
  public BlockAreaSegmentsResult getAreas(Jwt jwt, Long reportingUnitId, Long blockId) {
    accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlock(reportingUnitId, blockId);

    return new BlockAreaSegmentsResult(readSegments(blockId), block.getRevision());
  }

  /**
   * Replaces the area and road segments of a block.
   *
   * <p>Editability and the {@code If-Match} block revision are checked before any row changes.
   * Every stored segment is soft-deleted, then each requested segment is inserted. A requested
   * {@code FTA_PREFILL} source is stored as {@code MANUAL} because the server did not resolve it.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request complete segment list to store
   * @return stored segment payload paired with the bumped block revision
   * @throws ResponseStatusException with HTTP 422 when a mark does not belong to the block or a
   *     source is not supported
   */
  @NewSpan
  @Transactional
  public BlockAreaSegmentsResult updateAreas(
      HttpServletRequest servletRequest,
      Jwt jwt,
      Long reportingUnitId,
      Long blockId,
      BlockAreaSegmentsRequest request) {

    ReportingUnitEntity reportingUnit =
        accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlockForUpdate(reportingUnitId, blockId);
    accessSupport.requireEditable(jwt, reportingUnit, block);
    ConditionalRequestSupport.requireMatch(servletRequest, block.getRevision());

    List<BlockAreaSegmentEntity> replacements = new ArrayList<>();
    for (BlockAreaSegmentRequest segment : request.segments()) {
      validateBlockMark(blockId, segment.blockMarkId());
      replacements.add(toEntity(blockId, segment));
    }

    softDeleteExisting(blockId);
    List<BlockAreaSegmentEntity> saved =
        replacements.stream().map(segmentRepository::saveAndFlush).toList();

    Long updatedRevision = accessSupport.bumpBlockRevision(block);
    log.info("Replaced area segments of block {} with {} segment(s)", blockId, saved.size());

    List<BlockAreaSegmentDto> segments = saved.stream().map(segmentMapper::toDto).toList();
    return new BlockAreaSegmentsResult(
        new BlockAreaSegmentsResponse(segments, List.of()), updatedRevision);
  }

  private BlockAreaSegmentsResponse readSegments(Long blockId) {
    List<BlockAreaSegmentDto> segments =
        segmentRepository.findByBlockIdAndDeletedFalse(blockId).stream()
            .map(segmentMapper::toDto)
            .toList();
    return new BlockAreaSegmentsResponse(segments, List.of());
  }

  private void validateBlockMark(Long blockId, Long blockMarkId) {
    if (blockMarkId == null) {
      return;
    }
    BlockMarkEntity mark =
        blockMarkRepository
            .findById(blockMarkId)
            .filter(candidate -> !candidate.isDeleted())
            .filter(candidate -> blockId.equals(candidate.getBlockId()))
            .orElseThrow(
                () ->
                    new ResponseStatusException(
                        HttpStatus.UNPROCESSABLE_CONTENT,
                        String.format(
                            "blockMarkId %d does not belong to block %d", blockMarkId, blockId)));
  }

  private void softDeleteExisting(Long blockId) {
    List<BlockAreaSegmentEntity> existing =
        segmentRepository.findByBlockIdAndDeletedFalse(blockId);
    if (existing.isEmpty()) {
      return;
    }
    existing.forEach(segment -> segment.setDeleted(true));
    segmentRepository.saveAllAndFlush(existing);
  }

  private BlockAreaSegmentEntity toEntity(Long blockId, BlockAreaSegmentRequest segment) {
    BlockAreaSegmentEntity entity = new BlockAreaSegmentEntity();
    entity.setBlockId(blockId);
    entity.setSource(resolveSource(segment.source()));
    entity.setBlockMarkId(segment.blockMarkId());
    entity.setStartingAreaHa(segment.startingAreaHa());
    entity.setRoadLengthM(segment.roadLengthM());
    entity.setRoadWidthM(segment.roadWidthM());
    return entity;
  }

  private String resolveSource(String requestedSource) {
    if (requestedSource == null || requestedSource.isBlank()) {
      return SOURCE_MANUAL;
    }
    String normalized = requestedSource.trim().toUpperCase(Locale.ROOT);
    if (!SOURCE_MANUAL.equals(normalized) && !SOURCE_FTA_PREFILL.equals(normalized)) {
      throw new ResponseStatusException(
          HttpStatus.UNPROCESSABLE_CONTENT, "Unsupported source: " + requestedSource);
    }
    // FTA is not consulted yet, so a requested prefill was never resolved by the server.
    return SOURCE_MANUAL;
  }
}
