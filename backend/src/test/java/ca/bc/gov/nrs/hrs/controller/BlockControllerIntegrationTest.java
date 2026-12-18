package ca.bc.gov.nrs.hrs.controller;

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.notFound;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.serviceUnavailable;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig;
import static org.mockito.Mockito.doReturn;
import static org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint.SYSTEM_OUT;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ca.bc.gov.nrs.hrs.configuration.FeatureFlagsConfiguration;
import ca.bc.gov.nrs.hrs.dto.base.FeatureFlag;
import ca.bc.gov.nrs.hrs.entity.block.BlockCalculationSnapshotEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.entity.block.StatusEventEntity;
import ca.bc.gov.nrs.hrs.extensions.AbstractTestContainerIntegrationTest;
import ca.bc.gov.nrs.hrs.extensions.WiremockLogNotifier;
import ca.bc.gov.nrs.hrs.extensions.WithMockJwt;
import ca.bc.gov.nrs.hrs.repository.block.BlockCalculationSnapshotRepository;
import ca.bc.gov.nrs.hrs.repository.block.BlockRepository;
import ca.bc.gov.nrs.hrs.repository.block.ReportingUnitRepository;
import ca.bc.gov.nrs.hrs.repository.block.StatusEventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.retry.RetryConfig;
import io.github.resilience4j.retry.RetryRegistry;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Month;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

@AutoConfigureMockMvc(print = SYSTEM_OUT)
@DisplayName("Integrated Test | Block Controller")
class BlockControllerIntegrationTest extends AbstractTestContainerIntegrationTest {

  private static final String ACTOR = "ctrl-test";
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private static final String LEGACY_BLOCK_LIST =
      """
      [
        {
          "id": 777,
          "licenseNumber": "FILE-LEG",
          "cuttingPermit": "CP-LEG",
          "cutBlockId": "CUT-LEG",
          "timberMark": "TM-LEG",
          "totalWasteAreaHa": 1.5,
          "totalWasteVolumeM3": null,
          "submitter": "Legacy Submitter",
          "status": {"code": "DFT", "description": "Draft"},
          "lastUpdated": null
        }
      ]""";

  private static final String LEGACY_BLOCK_LIST_NULL_ID =
      """
      [
        {
          "id": null,
          "licenseNumber": "FILE-NULL",
          "status": {"code": "DFT", "description": "Draft"}
        }
      ]""";

  private static final String LEGACY_BLOCK_LIST_NO_STATUS =
      """
      [
        {
          "id": 777,
          "licenseNumber": "FILE-NOSTATUS",
          "status": null
        }
      ]""";

  private static final String LEGACY_BLOCK_LIST_FINAL_STATUS =
      """
      [
        {
          "id": 777,
          "licenseNumber": "FILE-APPR",
          "status": {"code": "APPR", "description": "Approved"}
        }
      ]""";

  private static final String LEGACY_RU_DETAILS =
      """
      {
        "clientNumber": "00012797",
        "clientLocnCode": "00",
        "sampling": {"code": "AVG", "description": "Average"},
        "district": {"code": "DND", "description": "Nadina Natural Resource District"}
      }""";

  private static final String LEGACY_EXPANDED_EMPTY =
      """
      {
        "id": 777,
        "licenseNo": null,
        "cuttingPermit": null,
        "timberMark": null,
        "exempted": false,
        "multiMark": false,
        "status": null,
        "secondaryMarks": [],
        "netArea": 0.0,
        "markArea": 0.0,
        "submitter": null,
        "attachment": null,
        "comments": null,
        "totalBlocks": 0,
        "totalChildren": 0
      }""";

  @RegisterExtension
  static WireMockExtension legacyApiStub =
      WireMockExtension.newInstance()
          .options(
              wireMockConfig()
                  .port(10001)
                  .notifier(new WiremockLogNotifier())
                  .asynchronousResponseEnabled(true)
                  .stubRequestLoggingDisabled(false))
          .configureStaticDsl(true)
          .build();

  @Autowired
  private MockMvc mockMvc;
  @Autowired
  private ReportingUnitRepository reportingUnitRepository;
  @Autowired
  private BlockRepository blockRepository;
  @Autowired
  private StatusEventRepository statusEventRepository;
  @Autowired
  private BlockCalculationSnapshotRepository snapshotRepository;
  @Autowired
  private JdbcTemplate jdbcTemplate;
  @Autowired
  private CircuitBreakerRegistry circuitBreakerRegistry;
  @Autowired
  private RetryRegistry retryRegistry;

  @MockitoSpyBean
  private FeatureFlagsConfiguration featureFlagsConfiguration;

  private Long blockId;
  private Long reportingUnitId;
  private Long otherReportingUnitId;
  private Long foreignBlockId;
  private Long foreignReportingUnitId;
  private Long districtVolumeId;

  @BeforeEach
  void setUp() {
    legacyApiStub.resetAll();

    CircuitBreaker breaker = circuitBreakerRegistry.circuitBreaker("breaker");
    breaker.reset();
    RetryConfig retry = retryRegistry.retry("apiRetry").getRetryConfig();
    retryRegistry.remove("apiRetry");
    retryRegistry.retry("apiRetry", retry);

    String unique = UUID.randomUUID().toString().substring(0, 8);

    ReportingUnitEntity ru = new ReportingUnitEntity();
    ru.setClientNumber("00000000");
    ru.setClientLocnCode("CTRL-" + unique);
    ru.setGeographicCode("DKM");
    ru.setGradeCode("COASTAL");
    audit(ru);
    ReportingUnitEntity savedRu = reportingUnitRepository.saveAndFlush(ru);
    reportingUnitId = savedRu.getId();

    ReportingUnitEntity otherRu = new ReportingUnitEntity();
    otherRu.setClientNumber("00000000");
    otherRu.setClientLocnCode("OTHER-" + unique);
    otherRu.setGeographicCode("DKM");
    otherRu.setGradeCode("COASTAL");
    audit(otherRu);
    otherReportingUnitId = reportingUnitRepository.saveAndFlush(otherRu).getId();

    BlockEntity block = new BlockEntity();
    block.setReportingUnitId(savedRu.getId());
    block.setBlockType("DISTRICT_AVERAGE");
    block.setDraft(true);
    block.setPlcDate(LocalDate.of(2026, Month.JANUARY, 15));
    block.setRevision(0L);
    audit(block);
    BlockEntity savedBlock = blockRepository.saveAndFlush(block);
    blockId = savedBlock.getId();

    ReportingUnitEntity foreignRu = new ReportingUnitEntity();
    foreignRu.setClientNumber("99999999");
    foreignRu.setClientLocnCode("FOREIGN-" + unique);
    foreignRu.setGeographicCode("DKM");
    foreignRu.setGradeCode("COASTAL");
    audit(foreignRu);
    ReportingUnitEntity savedForeignRu = reportingUnitRepository.saveAndFlush(foreignRu);
    foreignReportingUnitId = savedForeignRu.getId();

    BlockEntity foreignBlock = new BlockEntity();
    foreignBlock.setReportingUnitId(foreignReportingUnitId);
    foreignBlock.setBlockType("DISTRICT_AVERAGE");
    foreignBlock.setDraft(false);
    foreignBlock.setPlcDate(LocalDate.of(2025, Month.JUNE, 1));
    audit(foreignBlock);
    foreignBlockId = blockRepository.saveAndFlush(foreignBlock).getId();

    districtVolumeId =
        jdbcTemplate.queryForObject(
            "SELECT district_volume_id FROM wasteplus.district_volume ORDER BY district_volume_id LIMIT"
                + " 1",
            Long.class);
  }

  @AfterEach
  void cleanUpSnapshots() {
    jdbcTemplate.update("DELETE FROM wasteplus.block_calculation_snapshot WHERE block_id = ?", blockId);
    jdbcTemplate.update(
        "DELETE FROM wasteplus.block_calculation_snapshot WHERE block_id = ?", foreignBlockId);
    jdbcTemplate.update(
        "DELETE FROM wasteplus.status_event WHERE reporting_unit_id IN (?, ?)",
        reportingUnitId, otherReportingUnitId);
  }

  // ---------------------------------------------------------------------
  // GET /{reportingUnitId}/{blockId} — block details
  // ---------------------------------------------------------------------

  @Test
  @DisplayName("Returns 404 when block details feature flag is disabled")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenBlockDetailsFlagDisabled() throws Exception {
    doReturn(false)
        .when(featureFlagsConfiguration)
        .isEnabled(FeatureFlag.REPORTING_UNIT_BLOCK_DETAILS_ENABLED);

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns postgres block details with isLegacy false")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returnsPostgresBlockDetailsWithIsLegacyFalse() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(blockId))
        .andExpect(jsonPath("$.reportingUnitId").value(reportingUnitId))
        .andExpect(jsonPath("$.blockType").value("DISTRICT_AVERAGE"))
        .andExpect(jsonPath("$.draft").value(true))
        .andExpect(jsonPath("$.plcDate").value("2026-01-15"))
        .andExpect(jsonPath("$.revision").value(0))
        .andExpect(jsonPath("$.isLegacy").value(false))
        // No PRIMARY block mark is seeded for this block, so the identity
        // fields stay empty while the audit timestamp is always present.
        .andExpect(jsonPath("$.licenseNumber").isEmpty())
        .andExpect(jsonPath("$.cuttingPermit").isEmpty())
        .andExpect(jsonPath("$.timberMark").isEmpty())
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());
  }

  @Test
  @DisplayName("Returns legacy block details with isLegacy true and unknown blockType")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returnsLegacyBlockDetailsWithIsLegacyTrue() throws Exception {
    long legacyReportingUnitId = 555L;
    long legacyBlockId = 777L;

    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId))
            .willReturn(okJson(LEGACY_RU_DETAILS)));
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId + "/blocks"))
            .willReturn(okJson(LEGACY_BLOCK_LIST)));
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/search/reporting-units/ex/" + legacyReportingUnitId + "/" + legacyBlockId))
            .willReturn(okJson(LEGACY_EXPANDED_EMPTY)));

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, legacyBlockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(legacyBlockId))
        .andExpect(jsonPath("$.reportingUnitId").value(legacyReportingUnitId))
        .andExpect(jsonPath("$.blockType").isEmpty())
        .andExpect(jsonPath("$.draft").value(true))
        .andExpect(jsonPath("$.plcDate").value(LocalDate.now().minusDays(1).toString()))
        .andExpect(jsonPath("$.revision").isEmpty())
        .andExpect(jsonPath("$.isLegacy").value(true))
        // Identity values come from the legacy block-list row; a legacy block
        // has no audit update timestamp.
        .andExpect(jsonPath("$.licenseNumber").value("FILE-LEG"))
        .andExpect(jsonPath("$.cuttingPermit").value("CP-LEG"))
        .andExpect(jsonPath("$.timberMark").value("TM-LEG"))
        .andExpect(jsonPath("$.updatedAt").isEmpty());
  }

  @Test
  @DisplayName("Returns 404 when the legacy block list has no row matching the block id")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenLegacyBlockListHasNoMatchingId() throws Exception {
    long legacyReportingUnitId = 556L;

    stubLegacyReportingUnit(legacyReportingUnitId, LEGACY_BLOCK_LIST);

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, 888L)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns 404 when every legacy block row has a null id")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenLegacyBlockRowsHaveNullId() throws Exception {
    long legacyReportingUnitId = 557L;

    stubLegacyReportingUnit(legacyReportingUnitId, LEGACY_BLOCK_LIST_NULL_ID);

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, 777L)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Maps a legacy block with a missing status to draft false")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void mapsLegacyBlockWithNullStatusToDraftFalse() throws Exception {
    long legacyReportingUnitId = 558L;

    stubLegacyReportingUnit(legacyReportingUnitId, LEGACY_BLOCK_LIST_NO_STATUS);

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, 777L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(777))
        .andExpect(jsonPath("$.draft").value(false))
        .andExpect(jsonPath("$.isLegacy").value(true));
  }

  @Test
  @DisplayName("Maps a legacy block with a non-draft status to draft false")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void mapsLegacyBlockWithNonDraftStatusToDraftFalse() throws Exception {
    long legacyReportingUnitId = 559L;

    stubLegacyReportingUnit(legacyReportingUnitId, LEGACY_BLOCK_LIST_FINAL_STATUS);

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, 777L)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(777))
        .andExpect(jsonPath("$.draft").value(false))
        .andExpect(jsonPath("$.isLegacy").value(true));
  }

  @Test
  @DisplayName("Returns 503 when the legacy block list call fails")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns503WhenLegacyBlockListFails() throws Exception {
    long legacyReportingUnitId = 561L;

    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId))
            .willReturn(okJson(LEGACY_RU_DETAILS)));
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId + "/blocks"))
            .willReturn(serviceUnavailable()));

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(legacyReportingUnitId, 777L)))
        .andExpect(status().isServiceUnavailable());
  }

  @Test
  @DisplayName("Returns 404 when block is not found in postgres")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenBlockNotFoundInPostgres() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, 999999L)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns 404 when reporting unit is not found")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenReportingUnitNotFound() throws Exception {
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/999999999")).willReturn(notFound()));

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(999999999L, 1L)))
        .andExpect(status().isNotFound());

    legacyApiStub.verify(
        0, getRequestedFor(urlPathEqualTo("/api/reporting-units/999999999/blocks")));
  }

  @Test
  @DisplayName("Denies a BCeID caller reading another client's block details with 404")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void deniesBceidCrossClientBlockDetails() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(foreignReportingUnitId, foreignBlockId)))
        .andExpect(status().isNotFound())
        .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("DISTRICT_AVERAGE"))));
  }

  @Test
  @DisplayName("Returns 404 for BCeID caller requesting own block under another client's reporting unit (wrong parent)")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void returns404ForCrossClientWrongParentBlockDetails() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(foreignReportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns 404 for BCeID caller requesting own block under foreign RU on alias path")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void returns404ForCrossClientWrongParentBlockDetailsOnAliasPath() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get(
                "/api/reporting-units/" + foreignReportingUnitId + "/blocks/" + blockId))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Allows a BCeID caller with the matching client role")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void allowsBceidSameClientBlockDetails() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(blockId))
        .andExpect(jsonPath("$.isLegacy").value(false));
  }

  @Test
  @DisplayName("Allows a BCeID caller holding only the SUBMITTER role for the owning client")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void allowsBceidSubmitterBlockDetails() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(blockId))
        .andExpect(jsonPath("$.isLegacy").value(false));
  }

  @Test
  @DisplayName("Keeps IDIR unrestricted on block details for a foreign reporting unit")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void allowsIdirBlockDetailsForForeignReportingUnit() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(foreignReportingUnitId, foreignBlockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(foreignBlockId))
        .andExpect(jsonPath("$.reportingUnitId").value(foreignReportingUnitId));
  }

  @Test
  @DisplayName("Returns 401 for unauthenticated block details request")
  void returns401ForUnauthenticatedDetails() throws Exception {
    mockMvc.perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId))).andExpect(status().isUnauthorized());
  }

  // ---------------------------------------------------------------------
  // GET /{reportingUnitId}/blocks — moved list endpoint (literal wins)
  // ---------------------------------------------------------------------

  @Test
  @DisplayName("Routes the literal /blocks path to the list handler, not the details handler")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void routesBlocksLiteralToListHandler() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/reporting-units/{id}/blocks", reportingUnitId)
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content").isArray())
        .andExpect(jsonPath("$.page").exists())
        .andExpect(jsonPath("$.page.size").value(10));

    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(blockId))
        .andExpect(jsonPath("$.content").doesNotExist());
  }

  @Test
  @DisplayName("Denies a BCeID caller listing another client's blocks with 404")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void deniesBceidCrossClientBlockList() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get(
                 "/api/reporting-units/{id}/blocks", foreignReportingUnitId))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Allows a BCeID caller with the matching client role to list blocks")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void allowsBceidSameClientBlockList() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/reporting-units/{id}/blocks", reportingUnitId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content").isArray())
        .andExpect(jsonPath("$.content[0].id").value(blockId));
  }

  @Test
  @DisplayName("Keeps IDIR unrestricted on the block list for a foreign reporting unit")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void allowsIdirBlockListForForeignReportingUnit() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get(
                "/api/reporting-units/{id}/blocks", foreignReportingUnitId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.content").isArray());
  }

  // ---------------------------------------------------------------------
  // GET /{reportingUnitId}/{blockId}/calculation — moved into BlockController
  // ---------------------------------------------------------------------

  @Test
  @DisplayName("Returns 200 with latest snapshot when one exists")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returnsOkWithLatestSnapshot() throws Exception {
    Instant t1 = Instant.parse("2025-07-01T08:00:00Z");
    Instant t2 = Instant.parse("2025-07-01T12:00:00Z");

    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            blockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{\"da.x\":1}"),
            MAPPER.readTree("{\"da.mature.volume\":10.500,\"da.total\":20.000}"),
            t1,
            "HALF_UP",
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            t1,
            t1));

    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            blockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{\"da.x\":2}"),
            MAPPER.readTree("{\"da.mature.volume\":15.750,\"da.total\":30.000}"),
            t2,
            "HALF_UP",
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            t2,
            t2));

    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.blockId").value(blockId))
        .andExpect(jsonPath("$.districtVolumeId").value(districtVolumeId))
        .andExpect(jsonPath("$.roundingPolicy").value("HALF_UP"))
        .andExpect(
            jsonPath("$.outputs.grandTotalM3").value(new BigDecimal("45.750").doubleValue()))
        .andExpect(jsonPath("$.outputs.perMark").isArray())
        .andExpect(jsonPath("$.outputs.perMark").isEmpty())
        .andExpect(jsonPath("$.warnings").isArray())
        .andExpect(jsonPath("$.warnings").isEmpty());
  }

  @Test
  @DisplayName("Returns 404 when no snapshot exists for block")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404WhenNoSnapshot() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(reportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns 404 for non-existent block id")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returns404ForNonExistentBlock() throws Exception {
    mockMvc.perform(MockMvcRequestBuilders.get(calculationUrl(reportingUnitId, 999999L))).andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns the snapshot through the reporting-unit-scoped calculation URL")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void returnsSnapshotThroughReportingUnitScopedUrl() throws Exception {
    String marker = "SAME_SCOPE_CALCULATION";
    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            blockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{}"),
            MAPPER.readTree("{\"marker\":1}"),
            Instant.parse("2025-07-01T12:00:00Z"),
            marker,
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            Instant.parse("2025-07-01T12:00:00Z"),
            Instant.parse("2025-07-01T12:00:00Z")));

    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(reportingUnitId, blockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.roundingPolicy").value(marker));
  }

  @Test
  @DisplayName("Returns the snapshot through the original blocks-scoped calculation URL")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returnsSnapshotThroughOriginalBlocksScopedUrl() throws Exception {
    String marker = "ORIGINAL_BLOCKS_CALC_URL";
    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            blockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{}"),
            MAPPER.readTree("{\"marker\":1}"),
            Instant.parse("2025-07-01T12:00:00Z"),
            marker,
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            Instant.parse("2025-07-01T12:00:00Z"),
            Instant.parse("2025-07-01T12:00:00Z")));

    mockMvc
        .perform(
            MockMvcRequestBuilders.get(
                "/api/reporting-units/"
                    + reportingUnitId
                    + "/blocks/"
                    + blockId
                    + "/calculation"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.roundingPolicy").value(marker));
  }

  @Test
  @DisplayName("Denies a BCeID caller reading another client's calculation snapshot")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void deniesCrossClientCalculationSnapshotWithoutForeignMarker() throws Exception {
    String marker = "FOREIGN_CLIENT_CALCULATION";
    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            foreignBlockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{}"),
            MAPPER.readTree("{\"marker\":1}"),
            Instant.parse("2025-07-01T12:00:00Z"),
            marker,
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            Instant.parse("2025-07-01T12:00:00Z"),
            Instant.parse("2025-07-01T12:00:00Z")));

    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(foreignReportingUnitId, foreignBlockId)))
        .andExpect(status().isNotFound())
        .andExpect(
            content()
                .string(
                    org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(marker))));
  }

  @Test
  @DisplayName("Keeps IDIR unrestricted on the reporting-unit-scoped calculation URL")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void allowsIdirCalculationSnapshotRead() throws Exception {
    snapshotRepository.save(
        new BlockCalculationSnapshotEntity(
            foreignBlockId,
            districtVolumeId,
            null,
            null,
            MAPPER.readTree("{}"),
            MAPPER.readTree("{\"marker\":1}"),
            Instant.parse("2025-07-01T12:00:00Z"),
            "IDIR_CONTROL",
            MAPPER.createArrayNode(),
            ACTOR,
            ACTOR,
            Instant.parse("2025-07-01T12:00:00Z"),
            Instant.parse("2025-07-01T12:00:00Z")));

    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(foreignReportingUnitId, foreignBlockId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.roundingPolicy").value("IDIR_CONTROL"));
  }

  @Test
  @DisplayName("Rejects a calculation request with the wrong parent reporting unit")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void rejectsWrongParentReportingUnit() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(otherReportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Denies a foreign parent reporting unit with 404 before probing the block")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void forbidsForeignParentBeforeBlockProbe() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(foreignReportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Returns 401 for unauthenticated calculation request")
  void returns401ForUnauthenticatedCalculation() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(calculationUrl(reportingUnitId, blockId)))
        .andExpect(status().isUnauthorized());
  }

  private String detailsUrl(Long parentReportingUnitId, Long childBlockId) {
    return "/api/reporting-units/" + parentReportingUnitId + "/" + childBlockId;
  }

  private void stubLegacyReportingUnit(Long legacyReportingUnitId, String blockListJson) {
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId))
            .willReturn(okJson(LEGACY_RU_DETAILS)));
    legacyApiStub.stubFor(
        get(urlPathEqualTo("/api/reporting-units/" + legacyReportingUnitId + "/blocks"))
            .willReturn(okJson(blockListJson)));
    legacyApiStub.stubFor(
        get(com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching(
                "/api/search/reporting-units/ex/" + legacyReportingUnitId + "/.*"))
            .willReturn(okJson(LEGACY_EXPANDED_EMPTY)));
  }

  private String calculationUrl(Long parentReportingUnitId, Long childBlockId) {
    return "/api/reporting-units/" + parentReportingUnitId + "/" + childBlockId + "/calculation";
  }

  private void audit(ReportingUnitEntity entity) {
    entity.setCreatedBy(ACTOR);
    entity.setUpdatedBy(ACTOR);
    entity.setCreatedAt(Instant.parse("2025-07-01T00:00:00Z"));
    entity.setUpdatedAt(Instant.parse("2025-07-01T00:00:00Z"));
  }

  private void audit(BlockEntity entity) {
    entity.setCreatedBy(ACTOR);
    entity.setUpdatedBy(ACTOR);
    entity.setCreatedAt(Instant.parse("2025-07-01T00:00:00Z"));
    entity.setUpdatedAt(Instant.parse("2025-07-01T00:00:00Z"));
  }

  private void audit(StatusEventEntity entity) {
    entity.setCreatedBy(ACTOR);
    entity.setUpdatedBy(ACTOR);
    entity.setCreatedAt(Instant.parse("2025-07-01T00:00:00Z"));
    entity.setUpdatedAt(Instant.parse("2025-07-01T00:00:00Z"));
  }
  // ---------------------------------------------------------------------
  // POST /{reportingUnitId}/blocks — block creation
  // ---------------------------------------------------------------------

  @Test
  @DisplayName("POST /blocks returns 401 when unauthenticated")
  void create_whenUnauthenticated_returns401() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  @DisplayName("POST /blocks returns 403 when role is VIEWER on in-scope RU")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_VIEWER_DKM"})
  void create_whenViewer_returns403() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @DisplayName("POST /blocks returns 403 when BCeID user has SUBMITTER on another client but only VIEWER on target")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_99999999", "WASTE_PLUS_VIEWER_00000000"},
      idp = "bceidbusiness")
  void create_whenBceidUserHasSubmitterOnOtherClientButViewerOnTarget_returns403() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @DisplayName("POST /blocks successfully creates DA block and returns 201 with Location and ETag")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenValid_returns201() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\",\"expectedReportingUnitState\":\"SUBMISSION\"}"))
        .andExpect(status().isCreated())
        .andExpect(header().exists("Location"))
        .andExpect(header().exists("ETag"))
        .andExpect(jsonPath("$.id").isNumber())
        .andExpect(jsonPath("$.reportingUnitId").value(otherReportingUnitId))
        .andExpect(jsonPath("$.blockType").value("DISTRICT_AVERAGE"))
        .andExpect(jsonPath("$.state").value("DRAFT"))
        .andExpect(jsonPath("$.draft").value(true));
  }

  @Test
  @DisplayName("POST /blocks returns 400 Bad Request when blockType is null or missing")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenBlockTypeMissing_returns400() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /blocks returns 400 Bad Request when blockType is invalid enum value")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenBlockTypeInvalid_returns400() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"INVALID\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /blocks returns 409 Conflict when expectedReportingUnitState does not match")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenExpectedReportingUnitStateMismatch_returns409Conflict() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"blockType\":\"DISTRICT_AVERAGE\",\"expectedReportingUnitState\":\"APPROVED\"}"))
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.detail")
                .value("Reporting unit state conflict: expected 'APPROVED' but was 'SUBMISSION'"));
  }

  @Test
  @DisplayName("POST /blocks returns 409 Conflict when RU has persisted status event differing from expected")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenPersistedStatusDiffersFromExpected_returns409Conflict() throws Exception {
    StatusEventEntity event = new StatusEventEntity();
    event.setReportingUnitId(otherReportingUnitId);
    event.setStatus("HOLD");
    event.setEventType("STATUS_CHANGE");
    audit(event);
    statusEventRepository.save(event);

    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"blockType\":\"DISTRICT_AVERAGE\",\"expectedReportingUnitState\":\"SUBMISSION\"}"))
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.detail")
                .value("Reporting unit state conflict: expected 'SUBMISSION' but was 'HOLD'"));
  }

  @Test
  @DisplayName("POST /blocks returns 409 Conflict when duplicate DA block exists")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_whenDuplicateDaBlock_returns409() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").value("A District Average block already exists for this Reporting Unit"));
  }

  @Test
  @DisplayName("POST /blocks returns 404 for unauthorized BCeID user from different client")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_99999999"},
      idp = "bceidbusiness")
  void create_whenOtherClientBceid_returns404() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("POST /blocks returns 404 for VIEWER on out-of-scope RU")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_VIEWER_99999999"},
      idp = "bceidbusiness")
  void create_whenOutOfScopeViewer_returns404() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("POST /blocks returns 404 for IDIR VIEWER on out-of-district RU")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_VIEWER_DCC"},
      idp = "idir")
  void create_whenOutOfDistrictIdirViewer_returns404() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/{reportingUnitId}/blocks", reportingUnitId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"blockType\":\"DISTRICT_AVERAGE\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("GET /blocks returns 404 for IDIR DISTRICT user on other-district unit")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_DISTRICT_DCC"})
  void getBlocks_whenDistrictUserOnOtherDistrictUnit_returns404() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get(detailsUrl(reportingUnitId, blockId)))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("GET /blocks/{blockId} returns block details via alias path")
  @WithMockJwt(cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void returnsBlockDetailsViaBlocksAliasPath() throws Exception {
    mockMvc
        .perform(MockMvcRequestBuilders.get("/api/reporting-units/" + reportingUnitId + "/blocks/" + blockId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(blockId))
        .andExpect(jsonPath("$.reportingUnitId").value(reportingUnitId))
        .andExpect(jsonPath("$.state").value("DRAFT"))
        .andExpect(jsonPath("$.draft").value(true))
        .andExpect(jsonPath("$.version").isNumber())
        .andExpect(jsonPath("$.revision").isNumber())
        .andExpect(jsonPath("$.isLegacy").value(false))
        .andExpect(jsonPath("$.createdAt").isNotEmpty())
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());
  }

  @Test
  @DisplayName("Following POST response Location returns block resource envelope with state, version, and timestamps")
  @WithMockJwt(
      cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"},
      idp = "bceidbusiness")
  void create_thenFollowLocation_returnsResourceEnvelope() throws Exception {
    var result =
        mockMvc
            .perform(
                post("/api/reporting-units/{reportingUnitId}/blocks", otherReportingUnitId)
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"blockType\":\"DISTRICT_AVERAGE\",\"expectedReportingUnitState\":\"SUBMISSION\"}"))
            .andExpect(status().isCreated())
            .andExpect(header().exists("Location"))
            .andReturn();

    String location = result.getResponse().getHeader("Location");

    mockMvc
        .perform(MockMvcRequestBuilders.get(location))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.reportingUnitId").value(otherReportingUnitId))
        .andExpect(jsonPath("$.blockType").value("DISTRICT_AVERAGE"))
        .andExpect(jsonPath("$.state").value("DRAFT"))
        .andExpect(jsonPath("$.draft").value(true))
        .andExpect(jsonPath("$.version").value(0))
        .andExpect(jsonPath("$.revision").value(0))
        .andExpect(jsonPath("$.isLegacy").value(false))
        .andExpect(jsonPath("$.createdAt").isNotEmpty())
        .andExpect(jsonPath("$.updatedAt").isNotEmpty());
  }

  @Test
  @DisplayName("Denies a BCeID caller reading another client's block details via alias path with 404")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void deniesBceidCrossClientBlockDetailsViaAliasPath() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.get(
                "/api/reporting-units/" + foreignReportingUnitId + "/blocks/" + foreignBlockId))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Denies foreign-client BCeID writes on endorsement, requirements, and comments with 404")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void deniesForeignClientChildWritesWith404() throws Exception {
    String endorsementBody =
        """
        {
          "submitter": { "firstName": "Jane", "lastName": "Doe", "email": "jane@example.ca" },
          "sponsors": []
        }
        """;
    String requirementsBody =
        """
        {
          "requirements": [
            { "requirementCode": "RATIONALE_REQUIRED", "answeredYes": false }
          ]
        }
        """;
    String commentBody =
        """
        {
          "context": "SUBMISSION",
          "text": "Foreign write"
        }
        """;

    mockMvc
        .perform(
            MockMvcRequestBuilders.put(
                    "/api/reporting-units/{ruId}/{blockId}/endorsement",
                    foreignReportingUnitId,
                    foreignBlockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(endorsementBody))
        .andExpect(status().isNotFound());

    mockMvc
        .perform(
            MockMvcRequestBuilders.put(
                    "/api/reporting-units/{ruId}/{blockId}/additional-requirements",
                    foreignReportingUnitId,
                    foreignBlockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(requirementsBody))
        .andExpect(status().isNotFound());

    mockMvc
        .perform(
            post(
                    "/api/reporting-units/{ruId}/{blockId}/comments",
                    foreignReportingUnitId,
                    foreignBlockId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(commentBody))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("Denies VIEWER writes on endorsement, requirements, and comments with 403")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void deniesViewerChildWritesWith403() throws Exception {
    String endorsementBody =
        """
        {
          "submitter": { "firstName": "Jane", "lastName": "Doe", "email": "jane@example.ca" },
          "sponsors": []
        }
        """;
    String requirementsBody =
        """
        {
          "requirements": [
            { "requirementCode": "RATIONALE_REQUIRED", "answeredYes": false }
          ]
        }
        """;
    String commentBody =
        """
        {
          "context": "SUBMISSION",
          "text": "Viewer write"
        }
        """;

    mockMvc
        .perform(
            MockMvcRequestBuilders.put(
                    "/api/reporting-units/{ruId}/{blockId}/endorsement", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(endorsementBody))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            MockMvcRequestBuilders.put(
                    "/api/reporting-units/{ruId}/{blockId}/additional-requirements",
                    reportingUnitId,
                    blockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(requirementsBody))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            post("/api/reporting-units/{ruId}/{blockId}/comments", reportingUnitId, blockId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(commentBody))
        .andExpect(status().isForbidden());
  }

  @Test
  @DisplayName("Allows authorized SUBMITTER writes on endorsement, requirements, and comments")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void allowsSubmitterChildWrites() throws Exception {
    String endorsementEtag =
        mockMvc
            .perform(
                MockMvcRequestBuilders.get(
                    "/api/reporting-units/{ruId}/{blockId}/endorsement",
                    reportingUnitId,
                    blockId))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getHeader("ETag");

    String endorsementBody =
        """
        {
          "submitter": { "firstName": "Jane", "lastName": "Doe", "email": "jane@example.ca" },
          "sponsors": []
        }
        """;
    String requirementsEtag =
        mockMvc
            .perform(
                MockMvcRequestBuilders.put(
                        "/api/reporting-units/{ruId}/{blockId}/endorsement",
                        reportingUnitId,
                        blockId)
                    .with(csrf())
                    .header("If-Match", endorsementEtag)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(endorsementBody))
            .andExpect(status().isOk())
            .andExpect(header().exists("ETag"))
            .andReturn()
            .getResponse()
            .getHeader("ETag");

    String requirementsBody =
        """
        {
          "requirements": [
            { "requirementCode": "RATIONALE_REQUIRED", "answeredYes": true }
          ]
        }
        """;
    mockMvc
        .perform(
            MockMvcRequestBuilders.put(
                    "/api/reporting-units/{ruId}/{blockId}/additional-requirements",
                    reportingUnitId,
                    blockId)
                .with(csrf())
                .header("If-Match", requirementsEtag)
                .contentType(MediaType.APPLICATION_JSON)
                .content(requirementsBody))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.requirements[0].requirementCode").value("RATIONALE_REQUIRED"))
        .andExpect(jsonPath("$.requirements[0].documentRequired").value(true));

    String commentBody =
        """
        {
          "context": "SUBMISSION",
          "text": "Ready for review"
        }
        """;
    mockMvc
        .perform(
            post("/api/reporting-units/{ruId}/{blockId}/comments", reportingUnitId, blockId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(commentBody))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.context").value("SUBMISSION"))
        .andExpect(jsonPath("$.text").value("Ready for review"));
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} updates plcDate on DRAFT block and bumps ETag")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_draftBlock_updatesPlcDateAndBumpsEtag() throws Exception {
    BlockEntity before = blockRepository.findById(blockId).orElseThrow();
    String etag = "\"" + before.getRevision() + "\"";

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"" + (before.getRevision() + 1) + "\""))
        .andExpect(jsonPath("$.plcDate").value("2026-06-15"))
        .andExpect(jsonPath("$.revision").value(before.getRevision() + 1));

    // Second sequential PATCH with the same If-Match must fail with 412
    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-07-01\"}"))
        .andExpect(status().isPreconditionFailed());

    // Third PATCH with the bumped ETag must succeed and bump ETag again
    String bumpedEtag = "\"" + (before.getRevision() + 1) + "\"";
    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", bumpedEtag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-07-15\"}"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"" + (before.getRevision() + 2) + "\""))
        .andExpect(jsonPath("$.plcDate").value("2026-07-15"))
        .andExpect(jsonPath("$.revision").value(before.getRevision() + 2));
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} updates plcDate on REJECTED block")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_rejectedBlock_updatesPlcDate() throws Exception {
    BlockEntity block = blockRepository.findById(blockId).orElseThrow();
    block.setDraft(false);
    block = blockRepository.saveAndFlush(block);

    StatusEventEntity rejected = new StatusEventEntity();
    rejected.setBlockId(blockId);
    rejected.setStatus("REJECTED");
    rejected.setEventType("STATUS_CHANGE");
    audit(rejected);
    statusEventRepository.save(rejected);

    String etag = "\"" + block.getRevision() + "\"";

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-08-20\"}"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"" + (block.getRevision() + 1) + "\""))
        .andExpect(jsonPath("$.state").value("REJECTED"))
        .andExpect(jsonPath("$.plcDate").value("2026-08-20"));
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 412 for missing or stale If-Match without modifying block")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_missingOrStaleIfMatch_returnsPreconditionFailed() throws Exception {
    BlockEntity before = blockRepository.findById(blockId).orElseThrow();

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isPreconditionFailed());

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", "\"9999\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isPreconditionFailed());

    BlockEntity after = blockRepository.findById(blockId).orElseThrow();
    org.assertj.core.api.Assertions.assertThat(after.getRevision()).isEqualTo(before.getRevision());
    org.assertj.core.api.Assertions.assertThat(after.getPlcDate()).isEqualTo(before.getPlcDate());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 409 before 412 on non-editable block with stale If-Match")
  @WithMockJwt(idp = "idir", cognitoGroups = {"WASTE_PLUS_ADMIN"})
  void patchBlock_nonEditableStateWithStaleIfMatch_returnsConflict() throws Exception {
    BlockEntity block = blockRepository.findById(blockId).orElseThrow();
    block.setDraft(false);
    blockRepository.saveAndFlush(block);

    StatusEventEntity approved = new StatusEventEntity();
    approved.setBlockId(blockId);
    approved.setStatus("APPROVED");
    approved.setEventType("STATUS_CHANGE");
    audit(approved);
    statusEventRepository.save(approved);

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", "\"9999\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isConflict());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 400 for malformed date JSON")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_malformedDate_returnsBadRequest() throws Exception {
    BlockEntity before = blockRepository.findById(blockId).orElseThrow();
    String etag = "\"" + before.getRevision() + "\"";

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-99-99\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 403 for VIEWER role")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_VIEWER_00000000"})
  void patchBlock_viewerRole_returnsForbidden() throws Exception {
    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 404 for non-existent block")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_nonExistentBlock_returnsNotFound() throws Exception {
    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, 999999L)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 422 when plcDate is in the future")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_futurePlcDate_returnsUnprocessableContent() throws Exception {
    BlockEntity before = blockRepository.findById(blockId).orElseThrow();
    String etag = "\"" + before.getRevision() + "\"";
    String futureDate = LocalDate.now().plusDays(1).toString();

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"" + futureDate + "\"}"))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  @DisplayName("PATCH /blocks/{blockId} returns 404 for BCeID caller from another client")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_99999999"})
  void patchBlock_otherClientBceid_returnsNotFound() throws Exception {
    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("If-Match", "\"0\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("CORS preflight and PATCH allow If-Match and expose ETag from application.yml")
  @WithMockJwt(idp = "bceidbusiness", cognitoGroups = {"WASTE_PLUS_SUBMITTER_00000000"})
  void patchBlock_corsPreflight_allowsIfMatchAndExposesEtag() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.options(
                    "/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .header("Origin", "http://localhost:3000")
                .header("Access-Control-Request-Method", "PATCH")
                .header("Access-Control-Request-Headers", "If-Match, Content-Type"))
        .andExpect(status().isOk())
        .andExpect(
            header()
                .string(
                    "Access-Control-Allow-Methods",
                    org.hamcrest.Matchers.containsString("PATCH")))
        .andExpect(
            header()
                .string(
                    "Access-Control-Allow-Headers",
                    org.hamcrest.Matchers.containsString("If-Match")));

    BlockEntity before = blockRepository.findById(blockId).orElseThrow();
    String etag = "\"" + before.getRevision() + "\"";

    mockMvc
        .perform(
            patch("/api/reporting-units/{ruId}/blocks/{blockId}", reportingUnitId, blockId)
                .with(csrf())
                .header("Origin", "http://localhost:3000")
                .header("If-Match", etag)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"plcDate\":\"2026-06-15\"}"))
        .andExpect(status().isOk())
        .andExpect(
            header()
                .string(
                    "Access-Control-Expose-Headers",
                    org.hamcrest.Matchers.containsString("ETag")));
  }
}
