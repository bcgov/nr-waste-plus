package ca.bc.gov.nrs.hrs.service.block;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.dto.base.Role;
import ca.bc.gov.nrs.hrs.dto.block.BlockCommentCreateRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockCommentResponse;
import ca.bc.gov.nrs.hrs.entity.block.BlockCommentEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.repository.block.BlockCommentRepository;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Comment Service")
class BlockCommentServiceTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;

  @Mock private BlockChildAccessSupport accessSupport;
  @Mock private BlockCommentRepository commentRepository;

  @InjectMocks private BlockCommentService service;

  @Test
  @DisplayName("GET filters by context ordered by createdAt ascending")
  void listComments_withContext_returnsFilteredOrderedList() {
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(reportingUnit());
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block());

    BlockCommentEntity first = comment(1L, "SUBMISSION", "First note", Instant.parse("2026-01-01T00:00:00Z"));
    BlockCommentEntity second = comment(2L, "SUBMISSION", "Second note", Instant.parse("2026-01-02T00:00:00Z"));
    when(commentRepository.findByBlockIdAndContextAndDeletedFalseOrderByCreatedAtAscIdAsc(
            BLOCK_ID, "SUBMISSION"))
        .thenReturn(List.of(first, second));

    List<BlockCommentResponse> results =
        service.listComments(null, RU_ID, BLOCK_ID, "submission");

    assertThat(results).hasSize(2);
    assertThat(results.get(0).commentId()).isEqualTo(1L);
    assertThat(results.get(1).commentId()).isEqualTo(2L);
  }

  @Test
  @DisplayName("GET returns 400 when context filter is unsupported")
  void listComments_unsupportedContext_throws400() {
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(reportingUnit());
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block());

    assertThatThrownBy(() -> service.listComments(null, RU_ID, BLOCK_ID, "INVALID"))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex ->
                assertThat(((ResponseStatusException) ex).getStatusCode())
                    .isEqualTo(HttpStatus.BAD_REQUEST));
  }

  @Test
  @DisplayName("POST creates trimmed comment for authorized role")
  void createComment_valid_persistsTrimmedText() {
    ReportingUnitEntity ru = reportingUnit();
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block());
    when(accessSupport.resolveActorRole(null, "00001234")).thenReturn(Role.SUBMITTER);
    when(commentRepository.saveAndFlush(any()))
        .thenAnswer(
            inv -> {
              BlockCommentEntity saved = inv.getArgument(0);
              saved.setId(1L);
              saved.setCreatedBy("BCEID\\user1");
              saved.setCreatedAt(Instant.parse("2026-01-01T00:00:00Z"));
              return saved;
            });

    BlockCommentResponse response =
        service.createComment(
            null, RU_ID, BLOCK_ID, new BlockCommentCreateRequest("submission", "  Hello world  "));

    assertThat(response.commentId()).isEqualTo(1L);
    assertThat(response.context()).isEqualTo("SUBMISSION");
    assertThat(response.text()).isEqualTo("Hello world");
    assertThat(response.author()).isEqualTo("BCEID\\user1");
  }

  @Test
  @DisplayName("POST returns 403 when caller is VIEWER")
  void createComment_viewerRole_throws403() {
    ReportingUnitEntity ru = reportingUnit();
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block());
    when(accessSupport.resolveActorRole(null, "00001234")).thenReturn(Role.VIEWER);

    assertThatThrownBy(
            () ->
                service.createComment(
                    null, RU_ID, BLOCK_ID, new BlockCommentCreateRequest("SUBMISSION", "Hello")))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex ->
                assertThat(((ResponseStatusException) ex).getStatusCode())
                    .isEqualTo(HttpStatus.FORBIDDEN));
  }

  @Test
  @DisplayName("POST returns 400 when comment context is unsupported")
  void createComment_unsupportedContext_throws400() {
    ReportingUnitEntity ru = reportingUnit();
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block());
    when(accessSupport.resolveActorRole(null, "00001234")).thenReturn(Role.SUBMITTER);

    assertThatThrownBy(
            () ->
                service.createComment(
                    null, RU_ID, BLOCK_ID, new BlockCommentCreateRequest("UNKNOWN", "Hello")))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex ->
                assertThat(((ResponseStatusException) ex).getStatusCode())
                    .isEqualTo(HttpStatus.BAD_REQUEST));
  }

  private static ReportingUnitEntity reportingUnit() {
    ReportingUnitEntity ru = new ReportingUnitEntity();
    ru.setId(RU_ID);
    ru.setClientNumber("00001234");
    return ru;
  }

  private static BlockEntity block() {
    BlockEntity block = new BlockEntity();
    block.setId(BLOCK_ID);
    block.setReportingUnitId(RU_ID);
    return block;
  }

  private static BlockCommentEntity comment(
      Long id, String context, String text, Instant createdAt) {
    BlockCommentEntity entity = new BlockCommentEntity();
    entity.setId(id);
    entity.setBlockId(BLOCK_ID);
    entity.setContext(context);
    entity.setComment(text);
    entity.setCreatedBy("BCEID\\user1");
    entity.setCreatedAt(createdAt);
    return entity;
  }
}
