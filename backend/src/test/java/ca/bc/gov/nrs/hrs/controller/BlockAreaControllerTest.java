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

import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentDto;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAreaSegmentsResult;
import ca.bc.gov.nrs.hrs.exception.BlockNotFoundException;
import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import ca.bc.gov.nrs.hrs.exception.GlobalExceptionHandler;
import ca.bc.gov.nrs.hrs.exception.ValidationProblemDetailsExceptionHandler;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockAreaService;
import java.math.BigDecimal;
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
@DisplayName("Unit Test | Block Area Controller")
class BlockAreaControllerTest {

  private static final Long RU_ID = 10L;
  private static final Long BLOCK_ID = 100L;

  private static final BlockAreaSegmentsResponse SEGMENTS =
      new BlockAreaSegmentsResponse(
          List.of(
              new BlockAreaSegmentDto(
                  1L,
                  BLOCK_ID,
                  "MANUAL",
                  new BigDecimal("10.000"),
                  new BigDecimal("850.000"),
                  new BigDecimal("6.500"),
                  3L,
                  new BigDecimal("12.400"),
                  new BigDecimal("8.000"))),
          List.of());

  private MockMvc mockMvc;

  @Mock private BlockAreaService areaService;
  @Mock private ResourceScopeGuard resourceScopeGuard;
  @InjectMocks private BlockAreaController controller;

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
  @DisplayName("GET /areas returns 200 with the segments and block ETag")
  void getAreas_returnsOkWithEtagAndSegments() throws Exception {
    when(areaService.getAreas(nullable(Jwt.class), eq(RU_ID), eq(BLOCK_ID)))
        .thenReturn(new BlockAreaSegmentsResult(SEGMENTS, 4L));

    mockMvc
        .perform(get("/api/reporting-units/10/100/areas"))
        .andExpect(status().isOk())
        .andExpect(header().string(HttpHeaders.ETAG, "\"4\""))
        .andExpect(jsonPath("$.segments[0].blockMarkId").value(3))
        .andExpect(jsonPath("$.segments[0].source").value("MANUAL"))
        .andExpect(jsonPath("$.segments[0].startingAreaHa").value(12.4))
        .andExpect(jsonPath("$.segments[0].roadLengthM").value(850.0))
        .andExpect(jsonPath("$.segments[0].roadWidthM").value(6.5))
        .andExpect(jsonPath("$.segments[0].netWasteAreaHa").value(8.0))
        .andExpect(jsonPath("$.warnings").isEmpty());
  }

  @Test
  @DisplayName("GET /areas returns 404 when the block does not exist")
  void getAreas_whenBlockNotFound_returns404() throws Exception {
    when(areaService.getAreas(nullable(Jwt.class), eq(RU_ID), eq(BLOCK_ID)))
        .thenThrow(new BlockNotFoundException(BLOCK_ID, RU_ID));

    mockMvc
        .perform(get("/api/reporting-units/10/100/areas"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.detail").value("Block 100 not found for reporting unit 10"));
  }

  @Test
  @DisplayName("PUT /areas returns 200 with the stored segments and new block ETag")
  void updateAreas_returnsOkWithEtag() throws Exception {
    when(areaService.updateAreas(any(), nullable(Jwt.class), eq(RU_ID), eq(BLOCK_ID), any()))
        .thenReturn(new BlockAreaSegmentsResult(SEGMENTS, 5L));

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/areas")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "segments": [
                        {
                          "blockMarkId": 3,
                          "source": "FTA_PREFILL",
                          "startingAreaHa": 12.4,
                          "roadLengthM": 850,
                          "roadWidthM": 6.5
                        }
                      ]
                    }
                    """))
        .andExpect(status().isOk())
        .andExpect(header().string(HttpHeaders.ETAG, "\"5\""))
        .andExpect(jsonPath("$.segments[0].id").value(1))
        .andExpect(jsonPath("$.segments[0].source").value("MANUAL"));
  }

  @Test
  @DisplayName("PUT /areas returns 422 when segments is missing")
  void updateAreas_missingSegments_returns422() throws Exception {
    mockMvc
        .perform(
            put("/api/reporting-units/10/100/areas")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value("segments is required"));
  }

  @Test
  @DisplayName("PUT /areas returns 422 when a segment carries a negative area")
  void updateAreas_negativeArea_returns422() throws Exception {
    mockMvc
        .perform(
            put("/api/reporting-units/10/100/areas")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {
                      "segments": [
                        { "source": "MANUAL", "startingAreaHa": -1.5 }
                      ]
                    }
                    """))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.detail").value("startingAreaHa must not be negative"));
  }

  @Test
  @DisplayName("PUT /areas returns 403 when the caller cannot edit the block")
  void updateAreas_forbidden_returns403() throws Exception {
    when(areaService.updateAreas(any(), nullable(Jwt.class), eq(RU_ID), eq(BLOCK_ID), any()))
        .thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Viewer role is read-only"));

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/areas")
                .header(HttpHeaders.IF_MATCH, "\"4\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{ \"segments\": [] }"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.detail").value("Viewer role is read-only"));
  }

  @Test
  @DisplayName("PUT /areas returns 412 when the If-Match revision is stale")
  void updateAreas_staleIfMatch_returns412() throws Exception {
    when(areaService.updateAreas(any(), nullable(Jwt.class), eq(RU_ID), eq(BLOCK_ID), any()))
        .thenThrow(new ConditionalRequestException());

    mockMvc
        .perform(
            put("/api/reporting-units/10/100/areas")
                .header(HttpHeaders.IF_MATCH, "\"3\"")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{ \"segments\": [] }"))
        .andExpect(status().isPreconditionFailed());
  }
}
