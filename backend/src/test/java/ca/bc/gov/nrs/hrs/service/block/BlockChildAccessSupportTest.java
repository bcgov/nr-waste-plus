package ca.bc.gov.nrs.hrs.service.block;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.dto.base.IdentityProvider;
import ca.bc.gov.nrs.hrs.dto.base.Role;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.entity.block.StatusEventEntity;
import ca.bc.gov.nrs.hrs.exception.BlockNotFoundException;
import ca.bc.gov.nrs.hrs.exception.ReportingUnitNotFoundException;
import ca.bc.gov.nrs.hrs.extensions.WithMockJwtSecurityContextFactory;
import ca.bc.gov.nrs.hrs.repository.block.BlockRepository;
import ca.bc.gov.nrs.hrs.repository.block.ReportingUnitRepository;
import ca.bc.gov.nrs.hrs.repository.block.StatusEventRepository;
import ca.bc.gov.nrs.hrs.service.lifecycle.TransitionEvaluationResult;
import ca.bc.gov.nrs.hrs.service.lifecycle.TransitionPolicyService;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Child Access Support")
class BlockChildAccessSupportTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;
  private static final String CLIENT_NUMBER = "00012797";

  @Mock private ReportingUnitRepository reportingUnitRepository;
  @Mock private BlockRepository blockRepository;
  @Mock private StatusEventRepository statusEventRepository;
  @Mock private TransitionPolicyService transitionPolicyService;

  @InjectMocks private BlockChildAccessSupport support;

  @Test
  @DisplayName("loadAuthorizedReportingUnit returns RU when jwt is null")
  void loadAuthorizedReportingUnit_nullJwt_returnsRu() {
    ReportingUnitEntity ru = reportingUnit();
    when(reportingUnitRepository.findByIdAndDeletedFalse(RU_ID)).thenReturn(Optional.of(ru));

    assertThat(support.loadAuthorizedReportingUnit(null, RU_ID)).isSameAs(ru);
  }

  @Test
  @DisplayName("loadAuthorizedReportingUnit returns RU for matching BCeID client")
  void loadAuthorizedReportingUnit_matchingBceid_returnsRu() {
    ReportingUnitEntity ru = reportingUnit();
    when(reportingUnitRepository.findByIdAndDeletedFalse(RU_ID)).thenReturn(Optional.of(ru));

    Jwt jwt = jwt("bceid-user", List.of("WASTE_PLUS_SUBMITTER_" + CLIENT_NUMBER), "bceidbusiness");
    assertThat(support.loadAuthorizedReportingUnit(jwt, RU_ID)).isSameAs(ru);
  }

  @Test
  @DisplayName("loadAuthorizedReportingUnit returns RU for IDIR caller regardless of client")
  void loadAuthorizedReportingUnit_idirCaller_returnsRu() {
    ReportingUnitEntity ru = reportingUnit();
    when(reportingUnitRepository.findByIdAndDeletedFalse(RU_ID)).thenReturn(Optional.of(ru));

    Jwt jwt = jwt("idir-user", List.of("WASTE_PLUS_AREA"), "idir");
    assertThat(support.loadAuthorizedReportingUnit(jwt, RU_ID)).isSameAs(ru);
  }

  @Test
  @DisplayName("loadAuthorizedReportingUnit throws 404 when RU is missing")
  void loadAuthorizedReportingUnit_missing_throwsNotFound() {
    when(reportingUnitRepository.findByIdAndDeletedFalse(RU_ID)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> support.loadAuthorizedReportingUnit(null, RU_ID))
        .isInstanceOf(ReportingUnitNotFoundException.class);
  }

  @Test
  @DisplayName("loadAuthorizedReportingUnit throws 404 for BCeID caller with different client")
  void loadAuthorizedReportingUnit_wrongBceidClient_throwsNotFound() {
    ReportingUnitEntity ru = reportingUnit();
    when(reportingUnitRepository.findByIdAndDeletedFalse(RU_ID)).thenReturn(Optional.of(ru));

    Jwt jwt = jwt("bceid-other", List.of("WASTE_PLUS_SUBMITTER_99999999"), "bceidbusiness");
    assertThatThrownBy(() -> support.loadAuthorizedReportingUnit(jwt, RU_ID))
        .isInstanceOf(ReportingUnitNotFoundException.class);
  }

  @Test
  @DisplayName("loadBlock returns block when found and throws 404 when missing")
  void loadBlock_foundAndMissing() {
    BlockEntity block = block(true, 1L);
    when(blockRepository.findByIdAndReportingUnitIdAndDeletedFalse(BLOCK_ID, RU_ID))
        .thenReturn(Optional.of(block));

    assertThat(support.loadBlock(RU_ID, BLOCK_ID)).isSameAs(block);

    when(blockRepository.findByIdAndReportingUnitIdAndDeletedFalse(999L, RU_ID))
        .thenReturn(Optional.empty());
    assertThatThrownBy(() -> support.loadBlock(RU_ID, 999L))
        .isInstanceOf(BlockNotFoundException.class);
  }

  @Test
  @DisplayName("loadBlockForUpdate returns block when found and throws 404 when missing")
  void loadBlockForUpdate_foundAndMissing() {
    BlockEntity block = block(true, 1L);
    when(blockRepository.findByIdAndReportingUnitIdAndDeletedFalseForUpdate(BLOCK_ID, RU_ID))
        .thenReturn(Optional.of(block));

    assertThat(support.loadBlockForUpdate(RU_ID, BLOCK_ID)).isSameAs(block);

    when(blockRepository.findByIdAndReportingUnitIdAndDeletedFalseForUpdate(999L, RU_ID))
        .thenReturn(Optional.empty());
    assertThatThrownBy(() -> support.loadBlockForUpdate(RU_ID, 999L))
        .isInstanceOf(BlockNotFoundException.class);
  }

  @Test
  @DisplayName("requireEditable succeeds when transition policy allows editing")
  void requireEditable_allowed_succeeds() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(true, 1L);
    Jwt jwt = jwt("bceid-user", List.of("WASTE_PLUS_SUBMITTER_" + CLIENT_NUMBER), "bceidbusiness");
    when(statusEventRepository.findFirstByBlockIdOrderByCreatedAtDescIdDesc(BLOCK_ID))
        .thenReturn(Optional.empty());
    when(transitionPolicyService.canEdit(
            TransitionPolicyService.STATE_DRAFT, Role.SUBMITTER, IdentityProvider.BUSINESS_BCEID))
        .thenReturn(TransitionEvaluationResult.editAllowed());

    support.requireEditable(jwt, ru, block);

    verify(transitionPolicyService)
        .canEdit(
            TransitionPolicyService.STATE_DRAFT, Role.SUBMITTER, IdentityProvider.BUSINESS_BCEID);
  }

  @Test
  @DisplayName("requireEditable throws 403 when role is not allowed")
  void requireEditable_roleNotAllowed_throwsForbidden() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(true, 1L);
    when(statusEventRepository.findFirstByBlockIdOrderByCreatedAtDescIdDesc(BLOCK_ID))
        .thenReturn(Optional.empty());
    when(transitionPolicyService.canEdit(TransitionPolicyService.STATE_DRAFT, Role.VIEWER, null))
        .thenReturn(TransitionEvaluationResult.forbidden("Viewer role is read-only."));

    assertThatThrownBy(() -> support.requireEditable(null, ru, block))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex -> {
              ResponseStatusException rse = (ResponseStatusException) ex;
              assertThat(rse.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
              assertThat(rse.getBody().getProperties())
                  .containsEntry("code", "EDIT_NOT_ALLOWED")
                  .containsEntry("state", TransitionPolicyService.STATE_DRAFT)
                  .containsEntry("blockState", TransitionPolicyService.STATE_DRAFT);
            });
  }

  @Test
  @DisplayName("requireEditable throws 409 when state is not editable")
  void requireEditable_stateNotEditable_throwsConflict() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(false, 1L);
    StatusEventEntity event = new StatusEventEntity();
    event.setStatus("APP");
    Jwt jwt = jwt("bceid-user", List.of("WASTE_PLUS_SUBMITTER_" + CLIENT_NUMBER), "bceidbusiness");
    when(statusEventRepository.findFirstByBlockIdOrderByCreatedAtDescIdDesc(BLOCK_ID))
        .thenReturn(Optional.of(event));
    when(transitionPolicyService.canEdit("APP", Role.SUBMITTER, IdentityProvider.BUSINESS_BCEID))
        .thenReturn(TransitionEvaluationResult.stateNotEditable("Cannot edit in APP."));

    assertThatThrownBy(() -> support.requireEditable(jwt, ru, block))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex -> {
              ResponseStatusException rse = (ResponseStatusException) ex;
              assertThat(rse.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
              assertThat(rse.getBody().getProperties())
                  .containsEntry("code", "EDIT_NOT_ALLOWED")
                  .containsEntry("state", "APP")
                  .containsEntry("blockState", "APP");
            });
  }

  @Test
  @DisplayName("resolveActorRole resolves ADMIN, AREA, DISTRICT, SUBMITTER, and VIEWER")
  void resolveActorRole_allRoleBranches() {
    assertThat(support.resolveActorRole(null, CLIENT_NUMBER)).isEqualTo(Role.VIEWER);
    assertThat(
            support.resolveActorRole(jwt("u", List.of("WASTE_PLUS_ADMIN"), "idir"), CLIENT_NUMBER))
        .isEqualTo(Role.ADMIN);
    assertThat(
            support.resolveActorRole(jwt("u", List.of("WASTE_PLUS_AREA"), "idir"), CLIENT_NUMBER))
        .isEqualTo(Role.AREA);
    assertThat(
            support.resolveActorRole(
                jwt("u", List.of("WASTE_PLUS_DISTRICT"), "idir"), CLIENT_NUMBER))
        .isEqualTo(Role.DISTRICT);
    assertThat(
            support.resolveActorRole(
                jwt("u", List.of("WASTE_PLUS_SUBMITTER_" + CLIENT_NUMBER), "bceidbusiness"),
                CLIENT_NUMBER))
        .isEqualTo(Role.SUBMITTER);
    assertThat(
            support.resolveActorRole(
                jwt("u", List.of("WASTE_PLUS_SUBMITTER_" + CLIENT_NUMBER), "bceidbusiness"), null))
        .isEqualTo(Role.VIEWER);
    assertThat(
            support.resolveActorRole(
                jwt("u", List.of("WASTE_PLUS_SUBMITTER_99999999"), "bceidbusiness"), CLIENT_NUMBER))
        .isEqualTo(Role.VIEWER);
    assertThat(support.resolveActorRole(jwt("u", List.of(), "idir"), CLIENT_NUMBER))
        .isEqualTo(Role.VIEWER);
  }

  @Test
  @DisplayName("resolveBlockState uses latest status event or falls back to isDraft")
  void resolveBlockState_eventAndFallbacks() {
    StatusEventEntity event = new StatusEventEntity();
    event.setStatus("HOLD");
    when(statusEventRepository.findFirstByBlockIdOrderByCreatedAtDescIdDesc(BLOCK_ID))
        .thenReturn(Optional.of(event));
    assertThat(BlockChildAccessSupport.resolveBlockState(statusEventRepository, BLOCK_ID, true))
        .isEqualTo("HOLD");

    when(statusEventRepository.findFirstByBlockIdOrderByCreatedAtDescIdDesc(BLOCK_ID))
        .thenReturn(Optional.empty());
    assertThat(BlockChildAccessSupport.resolveBlockState(statusEventRepository, BLOCK_ID, true))
        .isEqualTo(TransitionPolicyService.STATE_DRAFT);
    assertThat(BlockChildAccessSupport.resolveBlockState(statusEventRepository, BLOCK_ID, false))
        .isEqualTo(TransitionPolicyService.STATE_SUBMITTED);
  }

  @Test
  @DisplayName("bumpBlockRevision touches updatedAt and returns flushed revision")
  void bumpBlockRevision_savesAndReturnsUpdatedRevision() {
    BlockEntity block = block(true, 1L);
    when(blockRepository.saveAndFlush(any(BlockEntity.class)))
        .thenAnswer(
            inv -> {
              BlockEntity saved = inv.getArgument(0);
              saved.setRevision(2L);
              return saved;
            });

    Long updated = support.bumpBlockRevision(block);

    assertThat(updated).isEqualTo(2L);
    assertThat(block.getUpdatedAt()).isNotNull();
    verify(blockRepository).saveAndFlush(block);
  }

  private static ReportingUnitEntity reportingUnit() {
    ReportingUnitEntity ru = new ReportingUnitEntity();
    ru.setId(RU_ID);
    ru.setClientNumber(CLIENT_NUMBER);
    return ru;
  }

  private static BlockEntity block(boolean draft, Long revision) {
    BlockEntity block = new BlockEntity();
    block.setId(BLOCK_ID);
    block.setReportingUnitId(RU_ID);
    block.setDraft(draft);
    block.setRevision(revision);
    return block;
  }

  private static Jwt jwt(String username, List<String> groups, String provider) {
    return WithMockJwtSecurityContextFactory.createJwt(
        username, groups, provider, "Test User", "test@example.com");
  }
}
