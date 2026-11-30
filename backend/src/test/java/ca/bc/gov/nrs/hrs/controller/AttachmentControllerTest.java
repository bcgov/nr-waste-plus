package ca.bc.gov.nrs.hrs.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ca.bc.gov.nrs.hrs.dto.block.AttachmentDownloadResponse;
import ca.bc.gov.nrs.hrs.dto.block.AttachmentFinalizeResponse;
import ca.bc.gov.nrs.hrs.dto.block.AttachmentIntentResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAttachmentListItemDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockAttachmentListResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAttachmentListResult;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.exception.AttachmentConflictException;
import ca.bc.gov.nrs.hrs.exception.AttachmentNotFoundException;
import ca.bc.gov.nrs.hrs.exception.GlobalExceptionHandler;
import ca.bc.gov.nrs.hrs.exception.ReportingUnitNotFoundException;
import ca.bc.gov.nrs.hrs.extensions.WithMockJwtSecurityContextFactory;
import ca.bc.gov.nrs.hrs.provider.legacy.LegacyApiProvider;
import ca.bc.gov.nrs.hrs.repository.block.ReportingUnitRepository;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.AttachmentService;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Attachment Controller")
class AttachmentControllerTest {

  private MockMvc mockMvc;
  private JsonMapper objectMapper;

  @Mock
  private AttachmentService attachmentService;

  @Mock
  private ResourceScopeGuard resourceScopeGuard;

  @InjectMocks
  private AttachmentController attachmentController;

  @BeforeEach
  void setUp() {
    this.objectMapper =
        JsonMapper.builder()
            .findAndAddModules()
            .configure(SerializationFeature.FAIL_ON_EMPTY_BEANS, false)
            .build();

    this.mockMvc =
        MockMvcBuilders.standaloneSetup(attachmentController)
            .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
            .setMessageConverters(new JacksonJsonHttpMessageConverter(objectMapper))
            .build();
  }

  @Test
  @DisplayName("POST /attempt returns 201 with presigned upload URL")
  void createAttempt_returnsCreatedWithPresignedUrl() throws Exception {
    Instant expiresAt = Instant.parse("2026-01-01T00:05:00Z");
    when(attachmentService.createAttempt(nullable(Jwt.class), eq(1L), eq(2L), any()))
        .thenReturn(
            new AttachmentIntentResponse(
                501L,
                "hrs/staging/block/2/attachment/501/final-map.pdf",
                "https://s3.example.com/hrs/staging/block/2/attachment/501/final-map.pdf?signature=xyz",
                expiresAt));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"final map.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.attachmentId").value(501))
        .andExpect(jsonPath("$.objectKey").value("hrs/staging/block/2/attachment/501/final-map.pdf"))
        .andExpect(
            jsonPath("$.uploadUrl")
                .value(
                    "https://s3.example.com/hrs/staging/block/2/attachment/501/final-map.pdf?signature=xyz"))
        .andExpect(jsonPath("$.expiresAt").value("2026-01-01T00:05:00Z"));
  }

  @Test
  @DisplayName("POST /attempt returns 413 when declared size exceeds maximum")
  void createAttempt_whenOversized_returns413() throws Exception {
    when(attachmentService.createAttempt(nullable(Jwt.class), eq(1L), eq(2L), any()))
        .thenThrow(
            new ResponseStatusException(
                HttpStatus.CONTENT_TOO_LARGE, "Declared size exceeds maximum"));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"huge.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":999999999}"))
        .andExpect(status().isContentTooLarge());
  }

  @Test
  @DisplayName("POST /attempt returns 400 when documentType is invalid")
  void createAttempt_whenInvalidDocumentType_returns400() throws Exception {
    when(attachmentService.createAttempt(nullable(Jwt.class), eq(1L), eq(2L), any()))
        .thenThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid documentType"));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"INVALID_TYPE\",\"fileName\":\"map.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /attempt returns 400 when required fields are missing")
  void createAttempt_whenMissingRequiredField_returns400() throws Exception {
    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /{attachmentId}/finalize returns 200 with checksum")
  void finalizeAttachment_returnsOkWithChecksum() throws Exception {
    when(attachmentService.finalizeAttachment(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenReturn(
            new AttachmentFinalizeResponse(
                501L,
                "hrs/block/2/attachment/501/final-map.pdf",
                "FINALIZED",
                "d41d8cd98f00b204e9800998ecf8427e"));

    mockMvc
        .perform(post("/api/reporting-units/1/2/attachments/501/finalize"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.attachmentId").value(501))
        .andExpect(jsonPath("$.status").value("FINALIZED"))
        .andExpect(jsonPath("$.checksum").value("d41d8cd98f00b204e9800998ecf8427e"));
  }

  @Test
  @DisplayName("POST /{attachmentId}/finalize returns 409 on object missing or checksum mismatch")
  void finalizeAttachment_whenConflict_returns409() throws Exception {
    when(attachmentService.finalizeAttachment(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Checksum mismatch"));

    mockMvc
        .perform(post("/api/reporting-units/1/2/attachments/501/finalize"))
        .andExpect(status().isConflict());
  }

  @Test
  @DisplayName("GET /{attachmentId}/download returns 200 with presigned download URL")
  void getDownloadUrl_whenClean_returnsOkWithPresignedUrl() throws Exception {
    Instant expiresAt = Instant.parse("2026-01-01T00:05:00Z");
    when(attachmentService.getDownloadUrl(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenReturn(
            new AttachmentDownloadResponse(
                501L,
                "final-map.pdf",
                "application/pdf",
                1024L,
                "https://s3.example.com/download?sig=abc",
                expiresAt));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments/501/download"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.attachmentId").value(501))
        .andExpect(jsonPath("$.fileName").value("final-map.pdf"))
        .andExpect(jsonPath("$.contentType").value("application/pdf"))
        .andExpect(jsonPath("$.fileSizeBytes").value(1024))
        .andExpect(jsonPath("$.downloadUrl").value("https://s3.example.com/download?sig=abc"))
        .andExpect(jsonPath("$.expiresAt").value("2026-01-01T00:05:00Z"));
  }

  @Test
  @DisplayName("GET /{attachmentId}/download returns 409 when attachment is quarantined")
  void getDownloadUrl_whenQuarantined_returns409() throws Exception {
    when(attachmentService.getDownloadUrl(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenThrow(AttachmentConflictException.quarantined(501L));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments/501/download"))
        .andExpect(status().isConflict());
  }

  @Test
  @DisplayName("GET /{attachmentId}/download returns 409 when scan is pending")
  void getDownloadUrl_whenPending_returns409() throws Exception {
    when(attachmentService.getDownloadUrl(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenThrow(AttachmentConflictException.scanPending(501L));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments/501/download"))
        .andExpect(status().isConflict());
  }

  @Test
  @DisplayName("GET /{attachmentId}/download returns 404 when attachment not found")
  void getDownloadUrl_whenNotFound_returns404() throws Exception {
    when(attachmentService.getDownloadUrl(nullable(Jwt.class), eq(1L), eq(2L), eq(999L)))
        .thenThrow(new AttachmentNotFoundException(999L));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments/999/download"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("POST /attempt returns 403 when role is VIEWER (in scope)")
  void createAttempt_whenViewerInScope_returns403() throws Exception {
    doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Viewer role is read-only"))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"map.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isForbidden());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("POST /attempt returns 404 when RU is out of scope (no existence disclosure)")
  void createAttempt_whenViewerOutOfScope_returns404() throws Exception {
    doThrow(new ReportingUnitNotFoundException(1L))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"map.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isNotFound());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("POST /attempt succeeds when caller has write permission (SUBMITTER in scope)")
  void createAttempt_whenSubmitterInScope_succeeds() throws Exception {
    Instant expiresAt = Instant.parse("2026-01-01T00:05:00Z");
    when(attachmentService.createAttempt(nullable(Jwt.class), eq(1L), eq(2L), any()))
        .thenReturn(
            new AttachmentIntentResponse(
                501L,
                "hrs/staging/block/2/attachment/501/final-map.pdf",
                "https://s3.example.com/hrs/staging/block/2/attachment/501/final-map.pdf?signature=xyz",
                expiresAt));

    mockMvc
        .perform(
            post("/api/reporting-units/1/2/attachments/attempt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"documentType\":\"FINAL_MAP\",\"fileName\":\"map.pdf\","
                        + "\"mimeType\":\"application/pdf\",\"declaredSizeBytes\":1024}"))
        .andExpect(status().isCreated());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("POST /{attachmentId}/finalize returns 403 when role is VIEWER (in scope)")
  void finalizeAttachment_whenViewerInScope_returns403() throws Exception {
    doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Viewer role is read-only"))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(post("/api/reporting-units/1/2/attachments/501/finalize"))
        .andExpect(status().isForbidden());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("POST /{attachmentId}/finalize returns 404 when RU is out of scope")
  void finalizeAttachment_whenViewerOutOfScope_returns404() throws Exception {
    doThrow(new ReportingUnitNotFoundException(1L))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(post("/api/reporting-units/1/2/attachments/501/finalize"))
        .andExpect(status().isNotFound());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("POST /{attachmentId}/finalize succeeds when caller is SUBMITTER in scope")
  void finalizeAttachment_whenSubmitterInScope_succeeds() throws Exception {
    when(attachmentService.finalizeAttachment(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenReturn(
            new AttachmentFinalizeResponse(
                501L,
                "hrs/permanent/block/2/attachment/501/final-map.pdf",
                "FINALIZED",
                "abc123hash"));

    mockMvc
        .perform(post("/api/reporting-units/1/2/attachments/501/finalize"))
        .andExpect(status().isOk());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("GET /{attachmentId}/download delegates to resourceScopeGuard")
  void getDownloadUrl_verifiesResourceScope() throws Exception {
    when(attachmentService.getDownloadUrl(nullable(Jwt.class), eq(1L), eq(2L), eq(501L)))
        .thenReturn(
            new AttachmentDownloadResponse(
                501L,
                "final-map.pdf",
                "application/pdf",
                1024L,
                "https://s3.example.com/download?sig=xyz",
                Instant.now().plusSeconds(300)));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments/501/download"))
        .andExpect(status().isOk());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("GET /attachments returns 200 with attachment list and ETag header")
  void listAttachments_returnsOkWithETag() throws Exception {
    Instant uploadedAt = Instant.parse("2026-08-24T12:00:00Z");
    when(attachmentService.listWithRevision(nullable(Jwt.class), eq(1L), eq(2L)))
        .thenReturn(
            new BlockAttachmentListResult(
                new BlockAttachmentListResponse(
                    List.of(
                        new BlockAttachmentListItemDto(
                            501L,
                            "FINAL_MAP",
                            "final-map.pdf",
                            "application/pdf",
                            482331L,
                            "FINALIZED",
                            "CLEAN",
                            true,
                            null,
                            "idir\\jdoe",
                            uploadedAt))),
                3L));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"3\""))
        .andExpect(jsonPath("$.attachments[0].attachmentId").value(501))
        .andExpect(jsonPath("$.attachments[0].documentType").value("FINAL_MAP"))
        .andExpect(jsonPath("$.attachments[0].valid").value(true))
        .andExpect(jsonPath("$.attachments[0].uploadedBy").value("idir\\jdoe"));

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
  }

  @Test
  @DisplayName("GET /attachments returns 404 when RU is out of scope")
  void listAttachments_whenOutOfScope_returns404() throws Exception {
    doThrow(new ReportingUnitNotFoundException(1L))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(get("/api/reporting-units/1/2/attachments"))
        .andExpect(status().isNotFound());
  }

  @Test
  @DisplayName("DELETE /{attachmentId} returns 204 when attachment is deleted")
  void deleteAttachment_returnsNoContent() throws Exception {
    mockMvc
        .perform(
            delete("/api/reporting-units/1/2/attachments/501")
                .header("If-Match", "\"3\""))
        .andExpect(status().isNoContent());

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(1L));
    verify(attachmentService)
        .delete(any(), nullable(Jwt.class), eq(1L), eq(2L), eq(501L));
  }

  @Test
  @DisplayName("DELETE /{attachmentId} returns 403 when viewer role is rejected")
  void deleteAttachment_whenViewer_returns403() throws Exception {
    doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Viewer role is read-only"))
        .when(resourceScopeGuard)
        .verify(nullable(Jwt.class), eq(1L));

    mockMvc
        .perform(
            delete("/api/reporting-units/1/2/attachments/501")
                .header("If-Match", "\"3\""))
        .andExpect(status().isForbidden());
  }

  @Test
  @DisplayName(
      "DELETE /{attachmentId} with real ResourceScopeGuard returns 403 with EDIT_NOT_ALLOWED"
          + " for in-scope viewer")
  void deleteAttachment_withRealGuard_whenInScopeViewer_returns403WithEditNotAllowed()
      throws Exception {
    ReportingUnitRepository ruRepo = Mockito.mock(ReportingUnitRepository.class);
    LegacyApiProvider legacyApi = Mockito.mock(LegacyApiProvider.class);
    ReportingUnitEntity ru = new ReportingUnitEntity();
    ru.setId(1L);
    ru.setClientNumber("00012797");
    when(ruRepo.findByIdAndDeletedFalse(1L)).thenReturn(Optional.of(ru));

    ResourceScopeGuard realGuard = new ResourceScopeGuard(ruRepo, legacyApi, null);
    AttachmentController controllerWithRealGuard =
        new AttachmentController(attachmentService, realGuard);
    MockMvc mvc =
        MockMvcBuilders.standaloneSetup(controllerWithRealGuard)
            .setControllerAdvice(new GlobalExceptionHandler())
            .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
            .build();

    Jwt viewerJwt =
        WithMockJwtSecurityContextFactory.createJwt(
            "bceid-viewer",
            List.of("WASTE_PLUS_VIEWER_00012797"),
            "bceidbusiness",
            "Viewer User",
            "viewer@example.com");

    SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(viewerJwt));
    try {
      mvc.perform(
              delete("/api/reporting-units/1/2/attachments/501")
                  .header("If-Match", "\"3\""))
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.code").value("EDIT_NOT_ALLOWED"));
    } finally {
      SecurityContextHolder.clearContext();
    }
  }
}
