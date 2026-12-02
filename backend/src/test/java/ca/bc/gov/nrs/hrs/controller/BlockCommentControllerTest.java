package ca.bc.gov.nrs.hrs.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ca.bc.gov.nrs.hrs.dto.block.BlockCommentResponse;
import ca.bc.gov.nrs.hrs.exception.GlobalExceptionHandler;
import ca.bc.gov.nrs.hrs.exception.ValidationProblemDetailsExceptionHandler;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockCommentService;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
@DisplayName("Unit Test | Block Comment Controller")
class BlockCommentControllerTest {

  private MockMvc mockMvc;

  @Mock private BlockCommentService commentService;
  @Mock private ResourceScopeGuard resourceScopeGuard;
  @InjectMocks private BlockCommentController controller;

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
  @DisplayName("GET /comments?context=SUBMISSION returns 200 with ordered list")
  void listComments_returnsOk() throws Exception {
    when(commentService.listComments(nullable(Jwt.class), eq(10L), eq(100L), eq("SUBMISSION")))
        .thenReturn(
            List.of(
                new BlockCommentResponse(
                    1L,
                    "SUBMISSION",
                    "Ready for review",
                    "BCEID\\user1",
                    Instant.parse("2026-01-01T00:00:00Z"))));

    mockMvc
        .perform(get("/api/reporting-units/10/100/comments").param("context", "SUBMISSION"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].commentId").value(1L))
        .andExpect(jsonPath("$[0].context").value("SUBMISSION"))
        .andExpect(jsonPath("$[0].text").value("Ready for review"));
  }

  @Test
  @DisplayName("POST /comments returns 201 Created")
  void createComment_returnsCreated() throws Exception {
    when(commentService.createComment(nullable(Jwt.class), eq(10L), eq(100L), any()))
        .thenReturn(
            new BlockCommentResponse(
                1L,
                "SUBMISSION",
                "Submitted",
                "BCEID\\user1",
                Instant.parse("2026-01-01T00:00:00Z")));

    String body =
        """
        {
          "context": "SUBMISSION",
          "text": "Submitted"
        }
        """;

    mockMvc
        .perform(
            post("/api/reporting-units/10/100/comments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.commentId").value(1L))
        .andExpect(jsonPath("$.author").value("BCEID\\user1"));
  }

  @Test
  @DisplayName("POST /comments returns 400 when text is blank")
  void createComment_blankText_returns400() throws Exception {
    String body =
        """
        {
          "context": "SUBMISSION",
          "text": "   "
        }
        """;

    mockMvc
        .perform(
            post("/api/reporting-units/10/100/comments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /comments returns 400 when text is missing")
  void createComment_missingText_returns400() throws Exception {
    String body =
        """
        {
          "context": "SUBMISSION"
        }
        """;

    mockMvc
        .perform(
            post("/api/reporting-units/10/100/comments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /comments returns 400 when trimmed text exceeds 2000 characters")
  void createComment_overlongText_returns400() throws Exception {
    String body =
        String.format(
            """
            {
              "context": "SUBMISSION",
              "text": "%s"
            }
            """,
            "a".repeat(2001));

    mockMvc
        .perform(
            post("/api/reporting-units/10/100/comments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  @Test
  @DisplayName("POST /comments returns 201 when 2000 characters are padded with spaces")
  void createComment_2000CharsWithSpaces_returns201() throws Exception {
    String exact2000 = "a".repeat(2000);
    when(commentService.createComment(nullable(Jwt.class), eq(10L), eq(100L), any()))
        .thenReturn(
            new BlockCommentResponse(
                2L,
                "SUBMISSION",
                exact2000,
                "BCEID\\user1",
                Instant.parse("2026-01-01T00:00:00Z")));

    String body =
        String.format(
            """
            {
              "context": "SUBMISSION",
              "text": "   %s   "
            }
            """,
            exact2000);

    mockMvc
        .perform(
            post("/api/reporting-units/10/100/comments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.commentId").value(2L));
  }
}
