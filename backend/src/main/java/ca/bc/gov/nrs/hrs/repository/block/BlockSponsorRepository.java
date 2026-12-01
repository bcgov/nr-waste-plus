package ca.bc.gov.nrs.hrs.repository.block;

import ca.bc.gov.nrs.hrs.entity.block.BlockSponsorEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

/** Repository for block sponsors. */
@Repository
public interface BlockSponsorRepository extends JpaRepository<BlockSponsorEntity, Long> {

  /** Returns all non-deleted sponsors recorded for a block ordered by id ascending. */
  List<BlockSponsorEntity> findByBlockIdAndDeletedFalseOrderByIdAsc(Long blockId);
}
