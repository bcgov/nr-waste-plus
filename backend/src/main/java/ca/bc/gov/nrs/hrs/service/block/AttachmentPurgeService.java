package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.dto.block.AttachmentStatus;
import ca.bc.gov.nrs.hrs.entity.block.BlockAttachmentEntity;
import ca.bc.gov.nrs.hrs.provider.objectstorage.ObjectStorageProvider;
import ca.bc.gov.nrs.hrs.repository.block.BlockAttachmentRepository;
import io.micrometer.observation.annotation.Observed;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Service to execute a single batch purge of abandoned attachment upload intents.
 *
 * <p>Each batch execution runs within its own independent transaction so database locks
 * and transactions are not held across multiple batches during scheduled cleanup.
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Observed
public class AttachmentPurgeService {

  private final BlockAttachmentRepository attachmentRepository;
  private final ObjectStorageProvider objectStorage;

  /**
   * Purges a single batch of stale attachments within its own discrete transaction.
   *
   * @param cutoff the timestamp cutoff
   * @param batchSize the maximum number of items to purge in this batch
   * @return count of successfully purged attachments in this batch
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public int purgeBatch(Instant cutoff, int batchSize) {
    List<BlockAttachmentEntity> stale =
        attachmentRepository
            .findByStatusAndDeletedFalseAndCreatedAtBeforeOrderByCreatedAtAsc(
                AttachmentStatus.UPLOADING.name(), cutoff, PageRequest.of(0, batchSize));

    if (stale.isEmpty()) {
      return 0;
    }

    return deleteFromStorageAndRepository(stale).purgedCount();
  }

  /**
   * Result of purging a single batch of attachments, including how many rows were fetched and which
   * attachment IDs failed storage deletion so callers can skip them in subsequent pages of the same
   * run.
   */
  public record PurgeBatchResult(int purgedCount, int fetchedCount, List<Long> failedIds) {}

  /**
   * Purges a single batch of soft-deleted attachments from object storage and removes their
   * metadata rows once object removal succeeds. Retains rows when storage deletion fails so
   * cleanup can retry.
   *
   * @param batchSize the maximum number of items to purge in this batch
   * @param excludedIds attachment IDs that already failed in this run and should be skipped
   * @return batch summary with purged count, fetched count, and failed attachment IDs
   */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public PurgeBatchResult purgeSoftDeletedBatch(int batchSize, Set<Long> excludedIds) {
    List<BlockAttachmentEntity> deleted =
        (excludedIds == null || excludedIds.isEmpty())
            ? attachmentRepository.findByDeletedTrueOrderByUpdatedAtAsc(
                PageRequest.of(0, batchSize))
            : attachmentRepository.findByDeletedTrueAndIdNotInOrderByUpdatedAtAsc(
                excludedIds, PageRequest.of(0, batchSize));

    if (deleted.isEmpty()) {
      return new PurgeBatchResult(0, 0, List.of());
    }

    return deleteFromStorageAndRepository(deleted);
  }

  private PurgeBatchResult deleteFromStorageAndRepository(List<BlockAttachmentEntity> entities) {
    int count = 0;
    List<Long> failedIds = new ArrayList<>();
    for (BlockAttachmentEntity entity : entities) {
      try {
        objectStorage.deleteObject(entity.getObjectKey());
        attachmentRepository.delete(entity);
        count++;
      } catch (Exception e) {
        failedIds.add(entity.getId());
        log.warn(
            "Failed to delete object from storage at key {} for attachment id={}: {}. "
                + "Retaining row for next run.",
            entity.getObjectKey(),
            entity.getId(),
            e.getMessage());
      }
    }
    return new PurgeBatchResult(count, entities.size(), List.copyOf(failedIds));
  }
}
