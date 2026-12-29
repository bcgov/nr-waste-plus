package ca.bc.gov.nrs.hrs.service.block;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResult;
import ca.bc.gov.nrs.hrs.entity.block.BlockAreaSegmentEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockMarkEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import ca.bc.gov.nrs.hrs.extensions.WithMockJwtSecurityContextFactory;
import ca.bc.gov.nrs.hrs.mapper.block.BlockAreaSegmentMapper;
import ca.bc.gov.nrs.hrs.repository.block.BlockAreaSegmentRepository;
import ca.bc.gov.nrs.hrs.repository.block.BlockMarkRepository;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mapstruct.factory.Mappers;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Area Service")
class BlockAreaServiceTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;
  private static final Long REVISION = 4L;

  @Mock private BlockChildAccessSupport accessSupport;
  @Mock private BlockAreaSegmentRepository segmentRepository;
  @Mock private BlockMarkRepository blockMarkRepository;

  @Spy
  private BlockAreaSegmentMapper segmentMapper = Mappers.getMapper(BlockAreaSegmentMapper.class);

  @InjectMocks private BlockAreaService areaService;

  private ReportingUnitEntity reportingUnit;
  private BlockEntity block;
  private Jwt jwt;
  private HttpServletRequest servletRequest;

  @BeforeEach
  void setUp() {
    reportingUnit = new ReportingUnitEntity();
    reportingUnit.setId(RU_ID);
    reportingUnit.setClientNumber("00012797");

    block = new BlockEntity();
    block.setId(BLOCK_ID);
    block.setReportingUnitId(RU_ID);
    block.setRevision(REVISION);

    jwt =
        WithMockJwtSecurityContextFactory.createJwt(
            "bceid-user",
            List.of("WASTE_PLUS_SUBMITTER_00012797"),
            "bceidbusiness",
            "BCeID User",
            "bceid@example.com");

    servletRequest = mock(HttpServletRequest.class);
  }

  @Test
  @DisplayName("getAreas maps the stored segments and returns the block revision")
  void getAreas_mapsStoredSegmentsAndReturnsRevision() {
    BlockAreaSegmentEntity stored = segment(null);
    stored.setId(1L);
    stored.setNetWasteAreaHa(new BigDecimal("8.000"));

    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block);
    when(segmentRepository.findByBlockIdAndDeletedFalse(BLOCK_ID)).thenReturn(List.of(stored));

    BlockAreaSegmentsResult result = areaService.getAreas(jwt, RU_ID, BLOCK_ID);

    assertThat(result.blockRevision()).isEqualTo(REVISION);
    assertThat(result.response().segments()).hasSize(1);
    assertThat(result.response().segments().getFirst().id()).isEqualTo(1L);
    assertThat(result.response().segments().getFirst().blockId()).isEqualTo(BLOCK_ID);
    assertThat(result.response().segments().getFirst().roadLengthM())
        .isEqualByComparingTo("850.000");
    assertThat(result.response().segments().getFirst().netWasteAreaHa())
        .isEqualByComparingTo("8.000");
    assertThat(result.response().warnings()).isEmpty();
  }

  @Test
  @DisplayName("updateAreas replaces the stored list and stores a requested prefill as manual")
  void updateAreas_replacesSegmentsAndNormalisesPrefillToManual() {
    BlockAreaSegmentEntity existing = segment(null);
    existing.setId(9L);

    BlockMarkEntity mark = new BlockMarkEntity();
    mark.setId(3L);
    mark.setBlockId(BLOCK_ID);

    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(5L);
    when(servletRequest.getHeader("If-Match")).thenReturn("\"4\"");
    when(blockMarkRepository.findById(3L)).thenReturn(Optional.of(mark));
    when(segmentRepository.findByBlockIdAndDeletedFalse(BLOCK_ID)).thenReturn(List.of(existing));
    when(segmentRepository.saveAndFlush(any(BlockAreaSegmentEntity.class)))
        .thenAnswer(invocation -> invocation.getArgument(0));

    BlockAreaSegmentsRequest request =
        new BlockAreaSegmentsRequest(
            List.of(
                new BlockAreaSegmentRequest(
                    3L,
                    "FTA_PREFILL",
                    new BigDecimal("12.400"),
                    null,
                    null),
                new BlockAreaSegmentRequest(
                    null, "MANUAL", null, new BigDecimal("850.000"), new BigDecimal("6.500"))));

    BlockAreaSegmentsResult result = areaService.updateAreas(
        servletRequest, jwt, RU_ID, BLOCK_ID, request);

    assertThat(result.blockRevision()).isEqualTo(5L);
    assertThat(result.response().segments()).hasSize(2);
    assertThat(existing.isDeleted()).isTrue();
    verify(segmentRepository).saveAllAndFlush(List.of(existing));

    ArgumentCaptor<BlockAreaSegmentEntity> captor =
        ArgumentCaptor.forClass(BlockAreaSegmentEntity.class);
    verify(segmentRepository, times(2)).saveAndFlush(captor.capture());
    List<BlockAreaSegmentEntity> saved = captor.getAllValues();
    assertThat(saved.getFirst().getSource()).isEqualTo("MANUAL");
    assertThat(saved.getFirst().getBlockMarkId()).isEqualTo(3L);
    assertThat(saved.getFirst().getStartingAreaHa()).isEqualByComparingTo("12.400");
    assertThat(saved.getLast().getBlockMarkId()).isNull();
    assertThat(saved.getLast().getRoadLengthM()).isEqualByComparingTo("850.000");
    assertThat(saved.getLast().getRoadWidthM()).isEqualByComparingTo("6.500");
  }

  @Test
  @DisplayName("updateAreas with an empty list clears every stored segment")
  void updateAreas_emptyListClearsSegments() {
    BlockAreaSegmentEntity existing = segment(null);
    existing.setId(9L);

    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(5L);
    when(servletRequest.getHeader("If-Match")).thenReturn("\"4\"");
    when(segmentRepository.findByBlockIdAndDeletedFalse(BLOCK_ID)).thenReturn(List.of(existing));

    BlockAreaSegmentsResult result =
        areaService.updateAreas(
            servletRequest, jwt, RU_ID, BLOCK_ID, new BlockAreaSegmentsRequest(List.of()));

    assertThat(existing.isDeleted()).isTrue();
    assertThat(result.response().segments()).isEmpty();
    verify(segmentRepository, never()).saveAndFlush(any(BlockAreaSegmentEntity.class));
  }

  @Test
  @DisplayName("updateAreas rejects a block mark that belongs to another block")
  void updateAreas_foreignBlockMark_throws422() {
    BlockMarkEntity foreign = new BlockMarkEntity();
    foreign.setId(3L);
    foreign.setBlockId(999L);

    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(servletRequest.getHeader("If-Match")).thenReturn("\"4\"");
    when(blockMarkRepository.findById(3L)).thenReturn(Optional.of(foreign));

    BlockAreaSegmentsRequest request =
        new BlockAreaSegmentsRequest(
            List.of(new BlockAreaSegmentRequest(3L, "MANUAL", null, null, null)));

    assertThatThrownBy(
            () -> areaService.updateAreas(servletRequest, jwt, RU_ID, BLOCK_ID, request))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            thrown ->
                assertThat(((ResponseStatusException) thrown).getStatusCode())
                    .isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT))
        .hasMessageContaining("does not belong to block");

    verify(segmentRepository, never()).findByBlockIdAndDeletedFalse(BLOCK_ID);
    verify(segmentRepository, never()).saveAndFlush(any(BlockAreaSegmentEntity.class));
  }

  @Test
  @DisplayName("updateAreas rejects an unsupported source")
  void updateAreas_unsupportedSource_throws422() {
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(servletRequest.getHeader("If-Match")).thenReturn("\"4\"");

    BlockAreaSegmentsRequest request =
        new BlockAreaSegmentsRequest(
            List.of(new BlockAreaSegmentRequest(null, "FTA", null, null, null)));

    assertThatThrownBy(
            () -> areaService.updateAreas(servletRequest, jwt, RU_ID, BLOCK_ID, request))
        .isInstanceOf(ResponseStatusException.class)
        .hasMessageContaining("Unsupported source: FTA");

    verify(segmentRepository, never()).saveAndFlush(any(BlockAreaSegmentEntity.class));
  }

  @Test
  @DisplayName("updateAreas rejects a stale If-Match before changing any segment")
  void updateAreas_staleIfMatch_throws412() {
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(servletRequest.getHeader("If-Match")).thenReturn("\"3\"");

    BlockAreaSegmentsRequest request =
        new BlockAreaSegmentsRequest(
            List.of(new BlockAreaSegmentRequest(null, "MANUAL", null, null, null)));

    assertThatThrownBy(
            () -> areaService.updateAreas(servletRequest, jwt, RU_ID, BLOCK_ID, request))
        .isInstanceOf(ConditionalRequestException.class);

    verify(segmentRepository, never()).saveAndFlush(any(BlockAreaSegmentEntity.class));
  }

  @Test
  @DisplayName("updateAreas propagates the non-editable lifecycle conflict")
  void updateAreas_nonEditableBlock_throws409() {
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(reportingUnit);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    doThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Block is not editable"))
        .when(accessSupport)
        .requireEditable(jwt, reportingUnit, block);

    BlockAreaSegmentsRequest request =
        new BlockAreaSegmentsRequest(
            List.of(new BlockAreaSegmentRequest(null, "MANUAL", null, null, null)));

    assertThatThrownBy(
            () -> areaService.updateAreas(servletRequest, jwt, RU_ID, BLOCK_ID, request))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            thrown ->
                assertThat(((ResponseStatusException) thrown).getStatusCode())
                    .isEqualTo(HttpStatus.CONFLICT));

    verify(segmentRepository, never()).saveAndFlush(any(BlockAreaSegmentEntity.class));
  }

  private BlockAreaSegmentEntity segment(Long blockMarkId) {
    BlockAreaSegmentEntity segment = new BlockAreaSegmentEntity();
    segment.setBlockId(BLOCK_ID);
    segment.setSource("MANUAL");
    segment.setBlockMarkId(blockMarkId);
    segment.setStartingAreaHa(new BigDecimal("12.400"));
    segment.setRoadLengthM(new BigDecimal("850.000"));
    segment.setRoadWidthM(new BigDecimal("6.500"));
    return segment;
  }
}
