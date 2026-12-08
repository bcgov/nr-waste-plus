package ca.bc.gov.nrs.hrs.service.block;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResult;
import ca.bc.gov.nrs.hrs.dto.block.BlockRequirementItemRequest;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockRequirementEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import ca.bc.gov.nrs.hrs.repository.block.BlockRequirementRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Requirement Service")
class BlockRequirementServiceTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;

  @Mock private BlockChildAccessSupport accessSupport;
  @Mock private BlockRequirementRepository requirementRepository;
  @Mock private AttachmentService attachmentService;

  @InjectMocks private BlockRequirementService service;

  @Test
  @DisplayName("GET computes documentRequired=true for RATIONALE_REQUIRED answered yes")
  void getRequirements_computesDocumentRequired() {
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(reportingUnit());
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block(2L));
    BlockRequirementEntity rationale = requirement("RATIONALE_REQUIRED", true, null);
    BlockRequirementEntity burntPiles = requirement("BURNT_PILES", false, null);
    when(requirementRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of(rationale, burntPiles));

    BlockAdditionalRequirementsResult result = service.getRequirements(null, RU_ID, BLOCK_ID);

    assertThat(result.blockRevision()).isEqualTo(2L);
    assertThat(result.response().requirements()).hasSize(2);
    assertThat(result.response().requirements().get(0).documentRequired()).isTrue();
    assertThat(result.response().requirements().get(1).documentRequired()).isFalse();
  }

  @Test
  @DisplayName("PUT soft-deletes prior live row and inserts new live row on re-answer")
  void updateRequirements_reAnswer_softDeletesPriorAndInsertsNew() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(2L);

    BlockRequirementEntity prior = requirement("RATIONALE_REQUIRED", false, null);
    when(requirementRepository.findByBlockIdAndRequirementCodeIgnoreCaseAndDeletedFalse(
            BLOCK_ID, "RATIONALE_REQUIRED"))
        .thenReturn(Optional.of(prior));
    when(requirementRepository.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));
    BlockRequirementEntity savedNew = requirement("RATIONALE_REQUIRED", true, 501L);
    when(requirementRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of(savedNew));

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    BlockAdditionalRequirementsRequest payload =
        new BlockAdditionalRequirementsRequest(
            List.of(new BlockRequirementItemRequest("rationale_required", true, 501L)));

    BlockAdditionalRequirementsResult result =
        service.updateRequirements(req, null, RU_ID, BLOCK_ID, payload);

    assertThat(prior.isDeleted()).isTrue();
    verify(requirementRepository).saveAndFlush(prior);
    verify(attachmentService).validateBelongsToBlock(BLOCK_ID, 501L);
    assertThat(result.blockRevision()).isEqualTo(2L);
    assertThat(result.response().requirements().get(0).documentRequired()).isTrue();
  }

  @Test
  @DisplayName("PUT propagates 404 when linkedAttachmentId belongs to another block")
  void updateRequirements_foreignAttachment_throws404() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    doThrow(
            new ResponseStatusException(
                HttpStatus.NOT_FOUND, "linkedAttachmentId does not belong to this block"))
        .when(attachmentService)
        .validateBelongsToBlock(BLOCK_ID, 999L);

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    BlockAdditionalRequirementsRequest payload =
        new BlockAdditionalRequirementsRequest(
            List.of(new BlockRequirementItemRequest("RATIONALE_REQUIRED", true, 999L)));

    assertThatThrownBy(() -> service.updateRequirements(req, null, RU_ID, BLOCK_ID, payload))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex -> {
              ResponseStatusException rse = (ResponseStatusException) ex;
              assertThat(rse.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
              assertThat(rse.getReason()).isEqualTo("linkedAttachmentId does not belong to this block");
            });
  }

  @Test
  @DisplayName("GET -> delete -> stale PUT rejects pre-delete ETag with 412")
  void updateRequirements_afterAttachmentDeleteBumpedRevision_throws412() {
    ReportingUnitEntity ru = reportingUnit();
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block(3L));
    when(requirementRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of(requirement("RATIONALE_REQUIRED", true, 501L)));

    BlockAdditionalRequirementsResult getResult = service.getRequirements(null, RU_ID, BLOCK_ID);
    assertThat(getResult.blockRevision()).isEqualTo(3L);

    // Simulate AttachmentService.delete advancing block revision from 3 to 4
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block(4L));

    MockHttpServletRequest staleReq = new MockHttpServletRequest();
    staleReq.addHeader("If-Match", "\"3\"");

    BlockAdditionalRequirementsRequest payload =
        new BlockAdditionalRequirementsRequest(
            List.of(new BlockRequirementItemRequest("RATIONALE_REQUIRED", false, null)));

    assertThatThrownBy(() -> service.updateRequirements(staleReq, null, RU_ID, BLOCK_ID, payload))
        .isInstanceOf(ConditionalRequestException.class);
  }

  private static ReportingUnitEntity reportingUnit() {
    ReportingUnitEntity ru = new ReportingUnitEntity();
    ru.setId(RU_ID);
    ru.setClientNumber("00001234");
    return ru;
  }

  private static BlockEntity block(Long revision) {
    BlockEntity block = new BlockEntity();
    block.setId(BLOCK_ID);
    block.setReportingUnitId(RU_ID);
    block.setRevision(revision);
    return block;
  }

  private static BlockRequirementEntity requirement(
      String code, Boolean answeredYes, Long linkedAttachmentId) {
    BlockRequirementEntity entity = new BlockRequirementEntity();
    entity.setBlockId(BLOCK_ID);
    entity.setRequirementCode(code);
    entity.setAnsweredYes(answeredYes);
    entity.setLinkedAttachmentId(linkedAttachmentId);
    return entity;
  }
}
