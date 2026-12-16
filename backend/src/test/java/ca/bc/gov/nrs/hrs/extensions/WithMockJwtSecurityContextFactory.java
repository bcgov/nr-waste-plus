package ca.bc.gov.nrs.hrs.extensions;

import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.test.context.support.WithSecurityContextFactory;

/**
 * Factory for building {@link SecurityContext} instances initialized with mock JWT tokens.
 */
public class WithMockJwtSecurityContextFactory implements WithSecurityContextFactory<WithMockJwt> {

  @Override
  public SecurityContext createSecurityContext(WithMockJwt annotation) {
    Jwt jwt =
        createJwt(
            annotation.value(),
            Arrays.asList(annotation.cognitoGroups()),
            annotation.idp(),
            annotation.displayName(),
            annotation.email());

    List<GrantedAuthority> authorities =
        AuthorityUtils.createAuthorityList(annotation.cognitoGroups());
    JwtAuthenticationToken token = new JwtAuthenticationToken(jwt, authorities);

    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(token);

    return context;
  }

  /**
   * Creates a mock JWT token with given subject, Cognito groups, and IDP claims.
   *
   * @param value subject identifier
   * @param cognitoGroups list of Cognito groups
   * @param idp identity provider name
   * @param displayName user display name
   * @param email user email address
   * @return a mock Jwt instance
   */
  public static Jwt createJwt(
      String value, List<String> cognitoGroups, String idp, String displayName, String email) {
    Instant now = Instant.now();

    return Jwt.withTokenValue("token")
        .header("alg", "none")
        .header("typ", "JWT")
        .subject(value)
        .issuedAt(now)
        .expiresAt(now.plusSeconds(3600))
        .claims(
            jwtClaims ->
                jwtClaims.putAll(createClaims(value, cognitoGroups, idp, displayName, email)))
        .build();
  }

  /**
   * Creates standard claims map for mock authentication.
   *
   * @param value subject identifier
   * @param roles list of role/group names
   * @param idp identity provider name
   * @param displayName user display name
   * @param email user email address
   * @return map of claim keys and values
   */
  public static Map<String, Object> createClaims(
      String value, List<String> roles, String idp, String displayName, String email) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("sub", value);
    claims.put("client_roles", roles);
    claims.put("identity_provider", idp);
    if ("bceidbusiness".equalsIgnoreCase(idp) || "bceid".equalsIgnoreCase(idp)) {
      claims.put("bceid_username", value);
    } else {
      claims.put("idir_username", value);
    }
    claims.put("display_name", displayName);
    claims.put("email", email);
    return claims;
  }
}
