package ca.bc.gov.nrs.hrs.service.block;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.configuration.BlockRulesProperties;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResult;
import ca.bc.gov.nrs.hrs.dto.block.EndorsementPersonDto;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockSponsorEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockSubmitterEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import ca.bc.gov.nrs.hrs.repository.block.BlockSponsorRepository;
import ca.bc.gov.nrs.hrs.repository.block.BlockSubmitterRepository;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Endorsement Service")
class BlockEndorsementServiceTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;

  @Mock private BlockChildAccessSupport accessSupport;
  @Mock private BlockSubmitterRepository submitterRepository;
  @Mock private BlockSponsorRepository sponsorRepository;

  private BlockRulesProperties blockRulesProperties;
  private BlockEndorsementService service;

  @BeforeEach
  void setUp() {
    blockRulesProperties = new BlockRulesProperties(Map.of(), 2);
    service =
        new BlockEndorsementService(
            accessSupport, submitterRepository, sponsorRepository, blockRulesProperties);
  }

  @Test
  @DisplayName("GET returns endorsementLetterRequired=true when sponsor differs from submitter")
  void getEndorsement_sponsorDiffers_requiresLetter() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(3L);
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlock(RU_ID, BLOCK_ID)).thenReturn(block);
    when(submitterRepository.findFirstByBlockIdAndDeletedFalseOrderById(BLOCK_ID))
        .thenReturn(Optional.of(submitter("Jane", "Doe", "1234", "jane@example.ca")));
    when(sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of(sponsor("John", "Smith", "5678", "john@example.ca")));

    BlockEndorsementResult result = service.getEndorsement(null, RU_ID, BLOCK_ID);

    assertThat(result.blockRevision()).isEqualTo(3L);
    assertThat(result.response().endorsementLetterRequired()).isTrue();
    assertThat(result.response().submitter().firstName()).isEqualTo("Jane");
    assertThat(result.response().sponsors()).hasSize(1);
  }

  @Test
  @DisplayName("PUT returns endorsementLetterRequired=false when sponsor matches submitter")
  void updateEndorsement_sponsorSameAsSubmitter_noLetterRequired() {
    Jwt jwt = Jwt.withTokenValue("token").header("alg", "none").subject("sub-1").build();
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(2L);
    when(submitterRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(submitterRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
    when(sponsorRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    BlockEndorsementRequest payload =
        new BlockEndorsementRequest(
            new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", "250-555-0100"),
            List.of(
                new EndorsementPersonDto(
                    "  jane ", " DOE ", "RPF", " 1234 ", "JANE@EXAMPLE.CA", "250-555-0100")));

    BlockEndorsementResult result =
        service.updateEndorsement(req, jwt, RU_ID, BLOCK_ID, payload);

    assertThat(result.blockRevision()).isEqualTo(2L);
    assertThat(result.response().endorsementLetterRequired()).isFalse();
  }

  @Test
  @DisplayName("PUT returns 422 when sponsors exceed maxSponsors")
  void updateEndorsement_tooManySponsors_throws422() {
    Jwt jwt = Jwt.withTokenValue("token").header("alg", "none").subject("sub-1").build();
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    EndorsementPersonDto person =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", null);
    BlockEndorsementRequest payload =
        new BlockEndorsementRequest(person, List.of(person, person, person));

    assertThatThrownBy(() -> service.updateEndorsement(req, jwt, RU_ID, BLOCK_ID, payload))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex ->
                assertThat(((ResponseStatusException) ex).getStatusCode())
                    .isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
  }

  @Test
  @DisplayName("PUT throws 412 when If-Match header is stale")
  void updateEndorsement_staleIfMatch_throws412() {
    Jwt jwt = Jwt.withTokenValue("token").header("alg", "none").subject("sub-1").build();
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(5L);
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"4\"");

    EndorsementPersonDto person =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", null);
    BlockEndorsementRequest payload = new BlockEndorsementRequest(person, List.of());

    assertThatThrownBy(() -> service.updateEndorsement(req, jwt, RU_ID, BLOCK_ID, payload))
        .isInstanceOf(ConditionalRequestException.class);
    verify(accessSupport).requireEditable(jwt, ru, block);
  }

  @Test
  @DisplayName("PUT throws 401 when JWT principal is null")
  void updateEndorsement_nullJwt_throws401() {
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(null, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    EndorsementPersonDto person =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", null);

    assertThatThrownBy(
            () ->
                service.updateEndorsement(
                    req, null, RU_ID, BLOCK_ID, new BlockEndorsementRequest(person, List.of())))
        .isInstanceOf(ResponseStatusException.class)
        .satisfies(
            ex ->
                assertThat(((ResponseStatusException) ex).getStatusCode())
                    .isEqualTo(HttpStatus.UNAUTHORIZED));
  }

  @Test
  @DisplayName("PUT generates distinct sponsorId when sponsor has no licenceNo or email")
  void updateEndorsement_sponsorWithoutKeys_doesNotReuseSubmitterId() {
    Jwt jwt = Jwt.withTokenValue("token").header("alg", "none").subject("cognito-sub-123").build();
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(2L);
    when(submitterRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(submitterRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
    when(sponsorRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    EndorsementPersonDto submitter =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", null);
    EndorsementPersonDto sponsor =
        new EndorsementPersonDto("John", "Smith", null, null, null, null);
    service.updateEndorsement(
        req, jwt, RU_ID, BLOCK_ID, new BlockEndorsementRequest(submitter, List.of(sponsor)));

    ArgumentCaptor<BlockSponsorEntity> sponsorCaptor =
        ArgumentCaptor.forClass(BlockSponsorEntity.class);
    verify(sponsorRepository).save(sponsorCaptor.capture());
    assertThat(sponsorCaptor.getValue().getSponsorId())
        .isNotBlank()
        .isNotEqualTo("cognito-sub-123");
  }

  @Test
  @DisplayName("PUT falls back to JWT sub claim when custom:idp_username and idp_user_id are absent")
  void updateEndorsement_jwtWithoutIdpClaims_fallsBackToSub() {
    Jwt jwt = Jwt.withTokenValue("token").header("alg", "none").subject("cognito-sub-123").build();
    ReportingUnitEntity ru = reportingUnit();
    BlockEntity block = block(1L);
    when(accessSupport.loadAuthorizedReportingUnit(jwt, RU_ID)).thenReturn(ru);
    when(accessSupport.loadBlockForUpdate(RU_ID, BLOCK_ID)).thenReturn(block);
    when(accessSupport.bumpBlockRevision(block)).thenReturn(2L);
    when(submitterRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(BLOCK_ID))
        .thenReturn(List.of());
    when(submitterRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("If-Match", "\"1\"");

    EndorsementPersonDto person =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", null);
    service.updateEndorsement(req, jwt, RU_ID, BLOCK_ID, new BlockEndorsementRequest(person, List.of()));

    ArgumentCaptor<BlockSubmitterEntity> captor = ArgumentCaptor.forClass(BlockSubmitterEntity.class);
    verify(submitterRepository).save(captor.capture());
    assertThat(captor.getValue().getSubmitterId()).isEqualTo("cognito-sub-123");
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

  private static BlockSubmitterEntity submitter(
      String first, String last, String licence, String email) {
    BlockSubmitterEntity entity = new BlockSubmitterEntity();
    entity.setBlockId(BLOCK_ID);
    entity.setFirstName(first);
    entity.setLastName(last);
    entity.setLicenceNo(licence);
    entity.setEmail(email);
    return entity;
  }

  private static BlockSponsorEntity sponsor(
      String first, String last, String licence, String email) {
    BlockSponsorEntity entity = new BlockSponsorEntity();
    entity.setBlockId(BLOCK_ID);
    entity.setFirstName(first);
    entity.setLastName(last);
    entity.setLicenceNo(licence);
    entity.setEmail(email);
    return entity;
  }
}
