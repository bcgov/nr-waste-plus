package ca.bc.gov.nrs.hrs.util;

import ca.bc.gov.nrs.hrs.exception.ConditionalRequestException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

/** Shared support for strong ETag and If-Match conditional request handling. */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class ConditionalRequestSupport {

  private static final String IF_MATCH_HEADER = "If-Match";

  /**
   * Builds a {@code 200 OK} response with a strong {@code ETag} header when {@code revision} is
   * non-null.
   *
   * @param body response body
   * @param revision current resource revision, or {@code null}
   * @param <T> response body type
   * @return {@code 200 OK} {@link ResponseEntity}
   */
  public static <T> ResponseEntity<T> okWithEtag(T body, Long revision) {
    var builder = ResponseEntity.ok();
    if (revision != null) {
      builder.header(HttpHeaders.ETAG, eTagOf(revision));
    }
    return builder.body(body);
  }

  /**
   * Requires an exact strong ETag for the supplied current revision.
   *
   * @param request current HTTP request
   * @param currentRevision current resource revision
   * @throws ConditionalRequestException when the header is absent or not an exact strong match
   */
  public static void requireMatch(HttpServletRequest request, long currentRevision) {
    requireMatch(request.getHeader(IF_MATCH_HEADER), currentRevision);
  }

  /**
   * Requires an exact strong ETag for the supplied current revision.
   *
   * @param ifMatch raw {@code If-Match} header value, or {@code null} if absent
   * @param currentRevision current resource revision
   * @throws ConditionalRequestException when the header is absent or not an exact strong match
   */
  public static void requireMatch(String ifMatch, long currentRevision) {
    String expected = eTagOf(currentRevision);
    if (!expected.equals(ifMatch)) {
      throw new ConditionalRequestException();
    }
  }

  /**
   * Formats a revision as a strong quoted ETag.
   *
   * @param revision resource revision
   * @return the strong ETag, for example {@code "7"}
   */
  // CHECKSTYLE.SUPPRESS: MethodName
  public static String eTagOf(long revision) {
    return String.format("\"%d\"", revision);
  }
}
