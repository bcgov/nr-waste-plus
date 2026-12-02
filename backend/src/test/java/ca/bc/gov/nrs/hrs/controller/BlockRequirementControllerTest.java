package ca.bc.gov.nrs.hrs.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAdditionalRequirementsResult;
import ca.bc.gov.nrs.hrs.dto.block.BlockRequirementItemResponse;
import ca.bc.gov.nrs.hrs.exception.GlobalExceptionHandler;
import ca.bc.gov.nrs.hrs.exception.ValidationProblemDetailsExceptionHandler;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockRequirementService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Requirement Controller")
class BlockRequirementControllerTest {

  private MockMvc mockMvc;

  @Mock private BlockRequirementService requirementService;
  @Mock private ResourceScopeGuard resourceScopeGuard;
  @InjectMocks private BlockRequirementController controller;

  @BeforeEach
  void setUp() {
    JsonMapper objectMapper =
        JsonMapper.builder()
            .findAndAddModules()
            .configure(SerializationFeature.FAIL_ON_EMPTY_BEANS, false)
            .build();

    this.mockMvc =
        MockMvcBuilders.standaloneSetup(controller)
            .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
            .setControllerAdvice(
                new ValidationProblemDetailsExceptionHandler(), new GlobalExceptionHandler())
            .setMessageConverters(new JacksonJsonHttpMessageConverter(objectMapper))
            .build();
  }

  @Test
  @DisplayName("GET /additional-requirements returns 200 with ETag and documentRequired")
  void getRequirements_returnsOkWithEtag() throws Exception {
    when(requirementService.getRequirements(nullable(Jwt.class), eq(10L), eq(100L)))
        .thenReturn(
            new BlockAdditionalRequirementsResult(
                new BlockAdditionalRequirementsResponse(
                    List.of(
                        new BlockRequirementItemResponse(
                            "RATIONALE_REQUIRED", true, 501L, true))),
                4L));

    mockMvc
        .perform(get("/api/reporting-units/10/100/additional-requirements"))
        .andExpect(status().isOk())
        .andExpect(header().string(HttpHeaders.ETAG, "\"4\""))
        .andExpect(jsonPath("$.requirements[0].requirementCode").value("RATIONALE_REQUIRED"))
        .andExpect(jsonPath("$.requirements[0].documentRequired").value(true));
  }

  @Test
  @DisplayName("PUT /additional-requirements returns 404 when linkedAttachmentId belongs to another block")
  void updateRequirements_foreignAttachment_returns404() throws Exception {
    when(requirementService.updateRequirements(
            any(), nullable(Jwt.class), eq(10L), eq(100L), any()))
        .thenThrow(
            new ResponseStatusException(
                HttpStatus.NOT_FOUND, "linkedAttachmentId does not belong to this block"));

    String body =
        """
        {
          "requirements": [
            { "requirementCode": "RATIONALE_REQUIRED", "answeredYes": true, "linkedAttachmentId": 999 }
          ]
        }
        """;

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/additional-requirements")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("linkedAttachmentId does not belong to this block"));
  }

  @Test
  @DisplayName("PUT /additional-requirements returns 422 when answeredYes is missing")
  void updateRequirements_missingAnsweredYes_returns422() throws Exception {
    String body =
        """
        {
          "requirements": [
            { "requirementCode": "RATIONALE_REQUIRED" }
          ]
        }
        """;

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/additional-requirements")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isUnprocessableContent());
  }
}
