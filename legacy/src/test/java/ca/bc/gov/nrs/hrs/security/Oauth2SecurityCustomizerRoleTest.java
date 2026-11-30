package ca.bc.gov.nrs.hrs.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

@DisplayName("Unit Test | Oauth2SecurityCustomizer role extraction")
class Oauth2SecurityCustomizerRoleTest {

  @SuppressWarnings("unchecked")
  private Converter<Jwt, AbstractAuthenticationToken> converter() throws Exception {
    Oauth2SecurityCustomizer customizer = new Oauth2SecurityCustomizer();
    Method method = Oauth2SecurityCustomizer.class.getDeclaredMethod("converter");
    method.setAccessible(true);
    return (Converter<Jwt, AbstractAuthenticationToken>) method.invoke(customizer);
  }

  private Jwt jwt(Map<String, Object> claims) {
    return Jwt.withTokenValue("token")
        .header("alg", "none")
        .subject("sub")
        .issuedAt(Instant.now())
        .expiresAt(Instant.now().plusSeconds(300))
        .claims(c -> c.putAll(claims))
        .build();
  }

  @Test
  @DisplayName("reads roles from client_roles claim")
  void readsClientRoles() throws Exception {
    AbstractAuthenticationToken token = converter().convert(jwt(Map.of(
        "identity_provider", "idir",
        "client_roles", List.of("WASTE_PLUS_VIEWER_00001000"))));

    assertThat(token.getAuthorities()).extracting(GrantedAuthority::getAuthority)
        .containsExactly("WASTE_PLUS_VIEWER_00001000");
  }

  @Test
  @DisplayName("falls back to resource_access roles when client_roles empty")
  void fallsBackToResourceAccess() throws Exception {
    AbstractAuthenticationToken token = converter().convert(jwt(Map.of(
        "identity_provider", "idir",
        "azp", "waste-plus",
        "client_roles", List.of(),
        "resource_access", Map.of("waste-plus", Map.of("roles", List.of("WASTE_PLUS_AREA"))))));

    assertThat(token.getAuthorities()).extracting(GrantedAuthority::getAuthority)
        .containsExactly("WASTE_PLUS_AREA");
  }

  @Test
  @DisplayName("returns no authorities for malformed resource_access structures")
  void handlesMalformedResourceAccess() throws Exception {
    Converter<Jwt, AbstractAuthenticationToken> converter = converter();

    assertThat(converter.convert(jwt(Map.of(
        "identity_provider", "idir",
        "resource_access", "bad"))).getAuthorities()).isEmpty();

    assertThat(converter.convert(jwt(Map.of(
        "identity_provider", "idir",
        "azp", "waste-plus",
        "resource_access", Map.of("waste-plus", "bad")))).getAuthorities()).isEmpty();

    assertThat(converter.convert(jwt(Map.of(
        "identity_provider", "idir",
        "azp", "waste-plus",
        "resource_access", Map.of("waste-plus", Map.of("roles", "bad")))))
        .getAuthorities())
        .isEmpty();
  }
}
