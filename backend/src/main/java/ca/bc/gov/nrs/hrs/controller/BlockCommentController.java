package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.dto.block.BlockCommentCreateRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockCommentResponse;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.BlockCommentService;
import io.micrometer.observation.annotation.Observed;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.context.support.DefaultMessageSourceResolvable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** REST controller for block comments endpoints. */
@RestController
@RequestMapping("/api/reporting-units")
@RequiredArgsConstructor
@Observed
public class BlockCommentController {

  private final BlockCommentService commentService;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Lists active comments for a submission block, optionally filtered by {@code context}.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param context optional comment context filter (e.g. {@code SUBMISSION})
   * @return {@code 200 OK} with comments ordered by {@code createdAt} ascending
   */
  @GetMapping({
    "/{reportingUnitId}/{blockId}/comments",
    "/{reportingUnitId}/blocks/{blockId}/comments"
  })
  public ResponseEntity<List<BlockCommentResponse>> listComments(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @RequestParam(required = false) String context) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "GET");
    return ResponseEntity.ok(commentService.listComments(jwt, reportingUnitId, blockId, context));
  }

  /**
   * Creates a new comment on a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request comment creation payload
   * @return {@code 201 Created} with the created comment
   */
  @PostMapping({
    "/{reportingUnitId}/{blockId}/comments",
    "/{reportingUnitId}/blocks/{blockId}/comments"
  })
  public ResponseEntity<BlockCommentResponse> createComment(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @Valid @RequestBody BlockCommentCreateRequest request) {
    resourceScopeGuard.verify(jwt, reportingUnitId, "POST");
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(commentService.createComment(jwt, reportingUnitId, blockId, request));
  }

  /**
   * Maps Bean Validation errors on comment requests to {@code 400 Bad Request} per issue #1253.
   *
   * @param ex validation exception
   * @param request current HTTP request
   * @return {@code 400 Bad Request} problem detail
   */
  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<ProblemDetail> handleValidationFailure(
      MethodArgumentNotValidException ex, HttpServletRequest request) {
    String detail =
        ex.getBindingResult().getAllErrors().stream()
            .map(DefaultMessageSourceResolvable::getDefaultMessage)
            .filter(message -> message != null && !message.isBlank())
            .distinct()
            .collect(Collectors.joining("; "));

    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
    problem.setTitle("Bad Request");
    problem.setDetail(detail.isEmpty() ? "Validation failed" : detail);
    problem.setInstance(URI.create(request.getRequestURI()));

    return ResponseEntity.status(HttpStatus.BAD_REQUEST)
        .contentType(MediaType.APPLICATION_PROBLEM_JSON)
        .body(problem);
  }
}
