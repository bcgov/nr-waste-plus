package ca.bc.gov.nrs.hrs.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResult;
import ca.bc.gov.nrs.hrs.dto.block.EndorsementPersonDto;
import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import ca.bc.gov.nrs.hrs.exception.GlobalExceptionHandler;
import ca.bc.gov.nrs.hrs.exception.ValidationProblemDetailsExceptionHandler;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockEndorsementService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Endorsement Controller")
class BlockEndorsementControllerTest {

  private MockMvc mockMvc;

  @Mock private BlockEndorsementService endorsementService;
  @Mock private ResourceScopeGuard resourceScopeGuard;
  @InjectMocks private BlockEndorsementController controller;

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
  @DisplayName("GET /endorsement returns 200 with ETag and endorsementLetterRequired")
  void getEndorsement_returnsOkWithEtag() throws Exception {
    EndorsementPersonDto submitter =
        new EndorsementPersonDto("Jane", "Doe", "RPF", "1234", "jane@example.ca", "250-555-0100");
    when(endorsementService.getEndorsement(nullable(Jwt.class), eq(10L), eq(100L)))
        .thenReturn(
            new BlockEndorsementResult(
                new BlockEndorsementResponse(submitter, List.of(), false), 3L));

    mockMvc
        .perform(get("/api/reporting-units/10/100/endorsement"))
        .andExpect(status().isOk())
        .andExpect(header().string(HttpHeaders.ETAG, "\"3\""))
        .andExpect(jsonPath("$.submitter.firstName").value("Jane"))
        .andExpect(jsonPath("$.endorsementLetterRequired").value(false));

    verify(resourceScopeGuard).verify(nullable(Jwt.class), eq(10L), eq("GET"));
  }

  @Test
  @DisplayName("PUT /endorsement returns 422 on invalid email")
  void updateEndorsement_invalidEmail_returns422() throws Exception {
    String body =
        """
        {
          "submitter": {
            "firstName": "Jane",
            "lastName": "Doe",
            "email": "not-an-email"
          },
          "sponsors": []
        }
        """;

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/endorsement")
                .header(HttpHeaders.IF_MATCH, "\"1\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  @DisplayName("PUT /endorsement returns 412 when If-Match is stale")
  void updateEndorsement_staleIfMatch_returns412() throws Exception {
    when(endorsementService.updateEndorsement(any(), nullable(Jwt.class), eq(10L), eq(100L), any()))
        .thenThrow(new ConditionalRequestException());

    String body =
        """
        {
          "submitter": {
            "firstName": "Jane",
            "lastName": "Doe",
            "email": "jane@example.ca"
          },
          "sponsors": []
        }
        """;

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/endorsement")
                .header(HttpHeaders.IF_MATCH, "\"99\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isPreconditionFailed());
  }
}
