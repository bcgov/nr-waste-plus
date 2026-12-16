package ca.bc.gov.nrs.hrs.util;

import static org.assertj.core.api.AssertionsForInterfaceTypes.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import ca.bc.gov.nrs.hrs.dto.base.IdentityProvider;
import ca.bc.gov.nrs.hrs.dto.base.Role;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Stream;
import org.apache.commons.lang3.StringUtils;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

@DisplayName("Unit Test | JwtPrincipalUtil")
class JwtPrincipalUtilTest {

  @ParameterizedTest(name = "For custom:idp_name {0} → JwtAuthenticationToken: {1}, Jwt: {2}")
  @CsvSource({
      "ca.bc.gov.flnr.fam.dev, CA.BC.GOV.FLNR.FAM.DEV, CA.BC.GOV.FLNR.FAM.DEV",
      "idir, IDIR, IDIR",
      "bceidbusiness, BCEIDBUSINESS, BCEIDBUSINESS",
      "'', '', ''"
  })
  @DisplayName("get provider")
  void shouldGetProvider(String idpName, String expectedTokenValue, String expectedJwtValue) {
    Map<String, Object> claims = Map.of("identity_provider", idpName);

    assertEquals(
        expectedTokenValue,
        JwtPrincipalUtil.getProvider(createJwtAuthenticationToken(claims)));
    assertEquals(expectedJwtValue, JwtPrincipalUtil.getProvider(createJwt(claims)));
  }

  @ParameterizedTest(name = "For username {0} and identity_provider {2} userId is {3}")
  @CsvSource({
      "username, userid, ca.bc.gov.flnr.fam.dev, CA.BC.GOV.FLNR.FAM.DEV\\username",
      "username, userid, idir, IDIR\\username",
      "username, userid, bceidbusiness, BCEIDBUSINESS\\username",
      "'', userid, ca.bc.gov.flnr.fam.dev, CA.BC.GOV.FLNR.FAM.DEV\\USERID",
      "'', userid, idir, IDIR\\USERID",
      "'', userid, bceidbusiness, BCEIDBUSINESS\\USERID",
      "'', '','', ''"
  })
  @DisplayName("get userId returns userId prefixed with provider when userId is not blank")
  void shouldGetUserId(String idpUsername, String idpUserId, String idpName, String expected) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", idpName);
    if ("bceidbusiness".equals(idpName)) {
      claims.put("bceid_username", idpUsername);
      claims.put("bceid_user_guid", idpUserId);
    } else {
      claims.put("idir_username", idpUsername);
      claims.put("idir_user_guid", idpUserId);
    }

    assertEquals(
        expected, JwtPrincipalUtil.getUserId(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getUserId(createJwt(claims)));
  }

  @ParameterizedTest(
      name = "For username {0} and identity_provider {2} idp_username is {3}"
  )
  @CsvSource({
      "username, userid, ca.bc.gov.flnr.fam.dev, username",
      "username, userid, idir, username",
      "username, userid, bceidbusiness, username",
      "'', userid, ca.bc.gov.flnr.fam.dev, ''",
      "'', userid, idir, ''",
      "'', userid, bceidbusiness, ''",
      "'', '','', ''"
  })
  @DisplayName("get idpUserName returns username when present")
  void shouldGetIdpUsername(String idpUsername, String idpUserId, String idpName, String expected) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", idpName);
    if ("bceidbusiness".equals(idpName)) {
      claims.put("bceid_username", idpUsername);
      claims.put("bceid_user_guid", idpUserId);
    } else {
      claims.put("idir_username", idpUsername);
      claims.put("idir_user_guid", idpUserId);
    }

    assertEquals(
        expected,
        JwtPrincipalUtil.getIdpUsername(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getIdpUsername(createJwt(claims)));
  }

  @ParameterizedTest(name = "For identity_provider {2} provider is {3}")
  @CsvSource({
      "username, userid, idir, IDIR",
      "username, userid, bceidbusiness, BUSINESS_BCEID",
      "'', '','', ''"
  })
  @DisplayName("getIdentityProvider resolves SSO identity providers")
  void shouldGetIdentityProvider(String idpUsername, String idpUserId, String idpName,
      String expected) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", idpName);
    if ("bceidbusiness".equals(idpName)) {
      claims.put("bceid_username", idpUsername);
      claims.put("bceid_user_guid", idpUserId);
    } else {
      claims.put("idir_username", idpUsername);
      claims.put("idir_user_guid", idpUserId);
    }

    if (StringUtils.isBlank(expected)) {
      assertThrows(
          NoSuchElementException.class,
          () -> JwtPrincipalUtil.getIdentityProvider(
              createJwtAuthenticationToken(claims)));
      assertThrows(
          NoSuchElementException.class,
          () -> JwtPrincipalUtil.getIdentityProvider(createJwt(claims))
      );
    } else {

      assertEquals(
          IdentityProvider.valueOf(expected),
          JwtPrincipalUtil.getIdentityProvider(createJwtAuthenticationToken(claims)));
      assertEquals(IdentityProvider.valueOf(expected),
          JwtPrincipalUtil.getIdentityProvider(createJwt(claims)));
    }
  }

  @ParameterizedTest(name = "For custom:idp_business_id {0} id is {1}")
  @ValueSource(strings = {"businessId", ""})
  @DisplayName("get businessId")
  void shouldGetBusinessId(String value) {
    Map<String, Object> claims = Map.of("bceid_business_guid", value);

    assertEquals(
        value, JwtPrincipalUtil.getBusinessId(createJwtAuthenticationToken(claims)));
    assertEquals(value, JwtPrincipalUtil.getBusinessId(createJwt(claims)));
  }

  @ParameterizedTest(name = "For custom:idp_business_name {0} name is {1}")
  @ValueSource(strings = {"The Business Name", ""})
  @DisplayName("get businessName")
  void shouldGetBusinessName(String value) {
    Map<String, Object> claims = Map.of("bceid_business_name", value);

    assertEquals(
        value,
        JwtPrincipalUtil.getBusinessName(createJwtAuthenticationToken(claims)));
    assertEquals(value, JwtPrincipalUtil.getBusinessName(createJwt(claims)));
  }

  @ParameterizedTest(name = "For email {0} email is {1}")
  @ValueSource(strings = {"my_email_is@mail.ca", ""})
  @DisplayName("get email")
  void shouldGetEmail(String value) {
    Map<String, Object> claims = Map.of("email", value);

    assertEquals(
        value, JwtPrincipalUtil.getEmail(createJwtAuthenticationToken(claims)));
    assertEquals(value, JwtPrincipalUtil.getEmail(createJwt(claims)));
  }

  @ParameterizedTest(
      name =
          "For given_name {0} family_name {1} custom:idp_display_name {2} custom:idp_name {3}"
          + " fullname is {4}")
  @CsvSource({
      "John, Wick, '',  ca.bc.gov.flnr.fam.dev, John Wick",
      "John, Wick, '',  idir, John Wick",
      "'', '', 'John Wick',  bceidbusiness, John Wick",
      "'', '', 'John Valeus Wick',  bceidbusiness, John Valeus Wick",
      "'', '', 'Wick, John WLRS:EX',  idir, John Wick",
      "'', '', 'da Silva, Anderson WLRS:EX',  idir, Anderson Silva",
      "'', '', 'Wick, John V WLRS:EX',  idir, John Wick",
      "'', '', '',  bceidbusiness, ''",
      "'', '', '', '', ''"
  })
  @DisplayName("get name")
  void shouldGetName(
      String givenName, String familyName, String displayName, String idpName, String expected) {
    Map<String, Object> claims =
        Map.of(
            "given_name", givenName,
            "family_name", familyName,
            "identity_provider", idpName,
            "display_name", displayName);

    assertEquals(
        expected, JwtPrincipalUtil.getName(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getName(createJwt(claims)));
  }

  @ParameterizedTest(
      name =
          "For given_name {0} family_name {1} custom:idp_display_name {2} custom:idp_name {3}"
          + " last name is {4}")
  @CsvSource({
      "John, Wick, '',  ca.bc.gov.flnr.fam.dev, Wick",
      "John, Wick, '',  idir, Wick",
      "'', '', 'John Wick',  bceidbusiness, Wick",
      "'', '', 'John Valeus Wick',  bceidbusiness, Valeus Wick",
      "'', '', 'Wick, John WLRS:EX',  idir, Wick",
      "'', '', 'da Silva, Anderson WLRS:EX',  idir, Silva",
      "'', '', 'Wick, John V WLRS:EX',  idir, Wick",
      "'', '', '',  bceidbusiness, ''",
      "'', '', '', '', ''"
  })
  @DisplayName("get last name")
  void shouldGetLastName(
      String givenName, String familyName, String displayName, String idpName, String expected) {
    Map<String, Object> claims =
        Map.of(
            "given_name", givenName,
            "family_name", familyName,
            "identity_provider", idpName,
            "display_name", displayName);

    assertEquals(
        expected, JwtPrincipalUtil.getLastName(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getLastName(createJwt(claims)));
  }

  @ParameterizedTest(
      name =
          "For given_name {0} family_name {1} custom:idp_display_name {2} custom:idp_name {3}"
          + " first name is {4}")
  @CsvSource({
      "John, Wick, '',  ca.bc.gov.flnr.fam.dev, John",
      "John, Wick, '',  idir, John",
      "'', '', 'John Wick',  bceidbusiness, John",
      "'', '', 'John Valeus Wick',  bceidbusiness, John",
      "'', '', 'Wick, John WLRS:EX',  idir, John",
      "'', '', 'da Silva, Anderson WLRS:EX',  idir, Anderson",
      "'', '', 'Wick, John V WLRS:EX',  idir, John",
      "'', '', '',  bceidbusiness, ''",
      "'', '', '', '', ''"
  })
  @DisplayName("get first name")
  void shouldGetFirstName(
      String givenName, String familyName, String displayName, String idpName, String expected) {
    Map<String, Object> claims =
        Map.of(
            "given_name", givenName,
            "family_name", familyName,
            "identity_provider", idpName,
            "display_name", displayName);

    assertEquals(expected,
        JwtPrincipalUtil.getFirstName(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getFirstName(createJwt(claims)));
  }

  @ParameterizedTest(
      name =
          "For given_name {0} family_name {1} custom:idp_display_name {2} custom:idp_name {3}"
          + " first name is {4}")
  @CsvSource({
      "John, Wick, '',  ca.bc.gov.flnr.fam.dev, ''",
      "John, Wick, '',  idir,  ''",
      "'', '', 'John Wick',  bceidbusiness, John Wick",
      "'', '', 'John Valeus Wick',  bceidbusiness, John Valeus Wick",
      "'', '', 'Wick, John WLRS:EX',  idir, 'Wick, John WLRS:EX'",
      "'', '', 'da Silva, Anderson WLRS:EX',  idir, 'da Silva, Anderson WLRS:EX'",
      "'', '', 'Wick, John V WLRS:EX',  idir, 'Wick, John V WLRS:EX'",
      "'', '', '',  bceidbusiness, ''",
      "'', '', '', '', ''"
  })
  @DisplayName("get display name")
  void shouldGetDisplayName(
      String givenName, String familyName, String displayName, String idpName, String expected) {
    Map<String, Object> claims =
        Map.of(
            "given_name", givenName,
            "family_name", familyName,
            "identity_provider", idpName,
            "display_name", displayName);

    assertEquals(expected,
        JwtPrincipalUtil.getDisplayName(createJwtAuthenticationToken(claims)));
    assertEquals(expected, JwtPrincipalUtil.getDisplayName(createJwt(claims)));
  }

  @Test
  @DisplayName("Parse role")
  void shouldGetRoles() {

    Map<String, Object> claims =
        Map.of(
            "client_roles", List.of(
                "Viewer_00010040",
                "Submitter_00012120",
                "Admin",
                "District"
            )
        );

    Map<Role, List<String>> result = Map.of(
        Role.VIEWER, List.of("00010040"),
        Role.SUBMITTER, List.of("00012120"),
        Role.ADMIN, List.of(),
        Role.DISTRICT, List.of()
    );

    assertEquals(result,
        JwtPrincipalUtil.getRoles(
            createJwtAuthenticationToken(claims)
        )
    );
    assertEquals(result,
        JwtPrincipalUtil.getRoles(
            createJwt(claims)
        )
    );
  }

  @ParameterizedTest
  @MethodSource("clients")
  @DisplayName("Parse client numbers")
  void shouldGetClients(Map<String, Object> claims, List<String> result) {
    if (result.isEmpty()) {
      assertThat(
          JwtPrincipalUtil.getClientFromRoles(createJwtAuthenticationToken(claims))
      ).isEmpty();

      assertThat(JwtPrincipalUtil.getClientFromRoles(createJwt(claims))
      ).isEmpty();
    } else {
      assertThat(
          JwtPrincipalUtil.getClientFromRoles(createJwtAuthenticationToken(claims))
      )
          .isNotNull()
          .isNotEmpty()
          .hasSize(result.size())
          .containsExactlyInAnyOrderElementsOf(result);

      assertThat(JwtPrincipalUtil.getClientFromRoles(createJwt(claims)))
          .isNotNull()
          .isNotEmpty()
          .hasSize(result.size())
          .containsExactlyInAnyOrderElementsOf(result);
    }
  }

  @ParameterizedTest
  @MethodSource("concreteRoles")
  @DisplayName("has concrete role?")
  void shouldCheckConcreteRole(Map<String, Object> claims, Role role, boolean result) {
    assertEquals(result,
        JwtPrincipalUtil.hasConcreteRole(createJwtAuthenticationToken(claims),
            role)
    );

    assertEquals(result, JwtPrincipalUtil.hasConcreteRole(createJwt(claims), role));
  }

  @ParameterizedTest
  @MethodSource("abstractRoles")
  @DisplayName("has abstract role?")
  void shouldCheckAbstractRole(
      Map<String, Object> claims,
      Role role,
      String client,
      boolean result
  ) {
    assertEquals(result,
        JwtPrincipalUtil.hasAbstractRole(
            createJwtAuthenticationToken(claims),
            role,
            client
        )
    );

    assertEquals(result,
        JwtPrincipalUtil.hasAbstractRole(
            createJwt(claims),
            role,
            client
        )
    );
  }

  private JwtAuthenticationToken createJwtAuthenticationToken(
      Map<String, Object> attributes) {
    return new JwtAuthenticationToken(createJwt(attributes), List.of());
  }

  private static Jwt createJwt(Map<String, Object> attributes) {
    return new Jwt(
        "token",
        LocalDateTime.now().minusMinutes(10).toInstant(ZoneOffset.UTC),
        LocalDateTime.now().plusMinutes(90).toInstant(ZoneOffset.UTC),
        Map.of("alg", "HS256", "typ", "JWT"),
        attributes);
  }

  @ParameterizedTest
  @DisplayName("getGroups should return expected group list")
  @MethodSource("provideGroupsTestData")
  void shouldGetGroups(Map<String, Object> tokenAttributes, Set<String> expectedGroups) {
    JwtAuthenticationToken jwtAuthenticationToken =
        tokenAttributes == null
            ? null
            : createJwtAuthenticationToken(tokenAttributes);

    Set<String> actualGroups = JwtPrincipalUtil.getGroups(jwtAuthenticationToken);

    assertEquals(expectedGroups, actualGroups);
  }

  @Test
  @DisplayName("getGroups should filter non-string claims from a Jwt")
  void shouldGetGroupsFromJwt() {
    Map<String, Object> claims = Map.of("client_roles", List.of("Viewer_00001271", 42));

    assertThat(JwtPrincipalUtil.getGroups(createJwt(claims)))
        .containsExactly("Viewer_00001271");
  }

  @Test
  @DisplayName("getGroups should return an empty set for a null Jwt")
  void shouldReturnEmptyGroupsForNullJwt() {
    assertThat(JwtPrincipalUtil.getGroups((Jwt) null)).isEmpty();
  }

  @Test
  @DisplayName("getGroups should handle a Jwt with missing claims")
  void shouldReturnEmptyGroupsForJwtWithNullClaims() {
    Jwt jwt = mock(Jwt.class);
    when(jwt.getClaims()).thenReturn(null);

    assertThat(JwtPrincipalUtil.getGroups(jwt)).isEmpty();
  }

  @Test
  @DisplayName("getGroups should handle a Jwt authentication with missing attributes")
  void shouldReturnEmptyGroupsForAuthenticationWithNullAttributes() {
    JwtAuthenticationToken principal = mock(JwtAuthenticationToken.class);
    when(principal.getTokenAttributes()).thenReturn(null);

    assertThat(JwtPrincipalUtil.getGroups(principal)).isEmpty();
  }

  @Test
  @DisplayName("name parsing handles a comma-formatted name without trailing details")
  void shouldParseCommaFormattedNameWithoutSuffix() {
    Map<String, Object> claims = Map.of(
        "identity_provider", "idir",
        "display_name", "Smith, Alice");

    assertThat(JwtPrincipalUtil.getFirstName(createJwt(claims))).isEqualTo("Alice");
    assertThat(JwtPrincipalUtil.getLastName(createJwt(claims))).isEqualTo("Smith");
  }

  @Test
  @DisplayName("name parsing preserves a supplied first name when family name is absent")
  void shouldPreserveFirstNameWhenFamilyNameIsAbsent() {
    Map<String, Object> claims = Map.of(
        "identity_provider", "idir",
        "given_name", "Jane",
        "family_name", "");

    assertThat(JwtPrincipalUtil.getName(createJwt(claims))).isEqualTo("Jane");
    assertThat(JwtPrincipalUtil.getLastName(createJwt(claims))).isEmpty();
  }

  @Test
  @DisplayName("name parsing preserves a supplied family name when first name is absent")
  void shouldPreserveFamilyNameWhenFirstNameIsAbsent() {
    Map<String, Object> claims = Map.of(
        "identity_provider", "idir",
        "given_name", "",
        "family_name", "Smith");

    assertThat(JwtPrincipalUtil.getFirstName(createJwt(claims))).isEmpty();
    assertThat(JwtPrincipalUtil.getLastName(createJwt(claims))).isEqualTo("Smith");
  }

  private static Stream<Arguments> provideGroupsTestData() {
    return Stream.of(
        Arguments.of(Map.of("client_roles", List.of("CLIENT_ADMIN")), Set.of("CLIENT_ADMIN")),
        Arguments.of(Map.of("client_roles", List.of()), Set.of()),
        Arguments.of(
            new HashMap<>() {
              {
                put("client_roles", null);
              }
            },
            Set.of()),
        Arguments.of(Map.of("otherKey", "someValue"), Set.of()),
        Arguments.of(null, Set.of()));
  }

  private static Stream<Arguments> concreteRoles() {
    return
        Stream.of(
            Arguments.argumentSet(
                "Concrete role I have",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00012120",
                        "Submitter_00012120",
                        "Area",
                        "Admin"
                    )
                ),
                Role.AREA,
                true
            ),
            Arguments.argumentSet(
                "Concrete role I don't have",
                Map.of(
                    "client_roles", List.of(
                        "Submitter_00012120",
                        "Area",
                        "Admin"
                    )
                ),
                Role.DISTRICT,
                false
            ),
            Arguments.argumentSet(
                "Abstract role I have",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00000111",
                        "Submitter_00012120",
                        "Area",
                        "Admin"
                    )
                ),
                Role.VIEWER,
                false
            ),
            Arguments.argumentSet(
                "Abstract role I don't have",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00010040",
                        "District"
                    )
                ),
                Role.SUBMITTER,
                false
            )
        );
  }

  private static Stream<Arguments> abstractRoles() {
    return
        Stream.of(
            Arguments.argumentSet(
                "Concrete role I have for client 00012120",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00012120",
                        "Submitter_00012120",
                        "Approver_00010040",
                        "Admin"
                    )
                ),
                Role.ADMIN,
                "00012120",
                false
            ),
            Arguments.argumentSet(
                "Concrete role I don't have for client 00012120",
                Map.of(
                    "client_roles", List.of(
                        "Submitter_00012120",
                        "District",
                        "Admin"
                    )
                ),
                Role.DISTRICT,
                "00012120",
                false
            ),
            Arguments.argumentSet(
                "Abstract role I have for client 00000111",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00000111",
                        "Submitter_00012120",
                        "Approver_00010040",
                        "Admin"
                    )
                ),
                Role.VIEWER,
                "00000111",
                true
            ),
            Arguments.argumentSet(
                "Abstract role I don't have for client 00000111",
                Map.of(
                    "client_roles", List.of(
                        "Submitter_00012120",
                        "Approver_00010040"
                    )
                ),
                Role.VIEWER,
                "00000111",
                false
            ),
            Arguments.argumentSet(
                "Abstract role I have for client 00000112 that I don't have",
                Map.of(
                    "client_roles", List.of(
                        "Viewer_00000111",
                        "Submitter_00012120",
                        "Approver_00010040",
                        "Admin"
                    )
                ),
                Role.VIEWER,
                "00000112",
                false
            )
        );
  }

  private static Stream<Arguments> clients() {
    return
        Stream.of(
            Arguments.argumentSet(
                "Only concrete roles",
                Map.of(
                    "client_roles", List.of(
                        "District"
                    )
                ),
                List.of()
            ),
            Arguments.argumentSet(
                "Abstract with clients in all",
                Map.of(
                    "client_roles", List.of(
                        "Submitter_00012120",
                        "Viewer_00010040",
                        "Viewer_00000111"
                    )
                ),
                List.of("00010040", "00012120", "00000111")
            ),
            Arguments.argumentSet(
                "Abstract with clients in some",
                Map.of(
                    "client_roles", List.of(
                        "Submitter_00012120",
                        "Viewer",
                        "Submitter_00000111"
                    )
                ),
                List.of("00012120", "00000111")
            )

        );
  }

  // -----------------------------------------------------------------------
  // getClientListFromJwt
  // -----------------------------------------------------------------------

  @Test
  @DisplayName("getClientListFromJwt should return empty list for IDIR users")
  void shouldReturnEmptyList_forIdirUser() {
    // Arrange — IDIR user with a client group
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "idir");
    claims.put("idir_username", "idir_user");
    claims.put("client_roles", List.of("WASTE_PLUS_Submitter_00001271"));

    // Act
    List<String> result = JwtPrincipalUtil.getClientListFromJwt(createJwt(claims));

    // Assert — IDIR users always get unrestricted (empty) list
    assertThat(result).isEmpty();
  }

  @Test
  @DisplayName("getClientListFromJwt should return client list for BCeID users with roles")
  void shouldReturnClientList_forBceidUserWithRoles() {
    // Arrange
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "bceidbusiness");
    claims.put("idir_username", "bceid_user");
    claims.put(
        "client_roles",
        List.of("WASTE_PLUS_Submitter_00001271", "WASTE_PLUS_Viewer_00002222")
    );

    // Act
    List<String> result = JwtPrincipalUtil.getClientListFromJwt(createJwt(claims));

    // Assert
    assertThat(result).containsExactlyInAnyOrder("00001271", "00002222");
  }

  @Test
  @DisplayName("getClientListFromJwt should return NOCLIENT sentinel for BCeID users with no roles")
  void shouldReturnNoClientSentinel_forBceidUserWithNoRoles() {
    // Arrange
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "bceidbusiness");
    claims.put("idir_username", "bceid_user");
    claims.put("client_roles", List.of());

    // Act
    List<String> result = JwtPrincipalUtil.getClientListFromJwt(createJwt(claims));

    // Assert — non-IDIR user with no clients → NOCLIENT sentinel
    assertThat(result).containsExactly("NOCLIENT");
  }

  @Test
  @DisplayName(
      "getClientListFromJwt should return NOCLIENT sentinel for BCeID user "
          + "with no cognito groups claim"
  )
  void shouldReturnNoClientSentinel_forBceidUserWithNoCognitoGroups() {
    // Arrange
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "bceidbusiness");
    claims.put("idir_username", "bceid_user");
    // no role claim present

    // Act
    List<String> result = JwtPrincipalUtil.getClientListFromJwt(createJwt(claims));

    // Assert
    assertThat(result).containsExactly("NOCLIENT");
  }

  @Test
  @DisplayName("hasPrivilegedCreateRole returns true for area, district, and admin roles")
  void shouldDetectPrivilegedCreateRoles() {
    Jwt areaJwt = createJwt(Map.of(
        "identity_provider", "idir",
        "idir_username", "area",
        "client_roles", List.of("WASTE_PLUS_AREA_00001000")));
    Jwt districtJwt = createJwt(Map.of(
        "identity_provider", "idir",
        "idir_username", "district",
        "client_roles", List.of("WASTE_PLUS_DISTRICT_DCC")));
    Jwt adminJwt = createJwt(Map.of(
        "identity_provider", "idir",
        "idir_username", "admin",
        "client_roles", List.of("WASTE_PLUS_ADMIN")));
    Jwt viewerJwt = createJwt(Map.of(
        "identity_provider", "idir",
        "idir_username", "viewer",
        "client_roles", List.of("WASTE_PLUS_VIEWER_00001000")));

    assertThat(JwtPrincipalUtil.hasPrivilegedCreateRole(areaJwt)).isTrue();
    assertThat(JwtPrincipalUtil.hasPrivilegedCreateRole(districtJwt)).isTrue();
    assertThat(JwtPrincipalUtil.hasPrivilegedCreateRole(adminJwt)).isTrue();
    assertThat(JwtPrincipalUtil.hasPrivilegedCreateRole(viewerJwt)).isFalse();
  }

  @Test
  @DisplayName("getRoles handles FAM client scope normalization and invalid scope")
  void shouldNormalizeFamClientScopes() {
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "bceidbusiness");
    claims.put("bceid_username", "bceid_user");
    claims.put("client_roles", List.of(
        "WASTE_PLUS_SUBMITTER_FOREST_CLIENT-00001271",
        "WASTE_PLUS_SUBMITTER_FOREST_CLIENT_00002222",
        "WASTE_PLUS_SUBMITTER_FOREST_CLIENT-abc",
        "WASTE_PLUS_SUBMITTER_FOREST_CLIENT",
        "WASTE_PLUS_VIEWER_00009999"));

    Map<Role, List<String>> roles = JwtPrincipalUtil.getRoles(createJwt(claims));

    assertThat(roles.get(Role.SUBMITTER)).containsExactlyInAnyOrder("00001271", "00002222");
    assertThat(roles.get(Role.VIEWER)).containsExactly("00009999");
  }

  @Test
  @DisplayName("getRoles falls back to resource_access when client_roles missing or empty")
  void shouldReadRolesFromResourceAccess() {
    Map<String, Object> noClientRoles = new HashMap<>();
    noClientRoles.put("identity_provider", "idir");
    noClientRoles.put("idir_username", "idir_user");
    noClientRoles.put("azp", "waste-plus");
    noClientRoles.put("resource_access", Map.of(
        "waste-plus", Map.of("roles", List.of("WASTE_PLUS_VIEWER_00001000"))));

    Map<String, Object> emptyClientRoles = new HashMap<>(noClientRoles);
    emptyClientRoles.put("client_roles", List.of());

    assertThat(JwtPrincipalUtil.getRoles(createJwt(noClientRoles)).get(Role.VIEWER))
        .containsExactly("00001000");
    assertThat(JwtPrincipalUtil.getRoles(createJwt(emptyClientRoles)).get(Role.VIEWER))
        .containsExactly("00001000");
  }

  @Test
  @DisplayName("getRoles returns empty for malformed resource_access structures")
  void shouldHandleMalformedResourceAccess() {
    Map<String, Object> notMap = new HashMap<>();
    notMap.put("identity_provider", "idir");
    notMap.put("idir_username", "idir_user");
    notMap.put("resource_access", "bad");

    Map<String, Object> clientNotMap = new HashMap<>();
    clientNotMap.put("identity_provider", "idir");
    clientNotMap.put("idir_username", "idir_user");
    clientNotMap.put("azp", "waste-plus");
    clientNotMap.put("resource_access", Map.of("waste-plus", "bad"));

    Map<String, Object> rolesNotList = new HashMap<>();
    rolesNotList.put("identity_provider", "idir");
    rolesNotList.put("idir_username", "idir_user");
    rolesNotList.put("azp", "waste-plus");
    rolesNotList.put("resource_access", Map.of("waste-plus", Map.of("roles", "bad")));

    assertThat(JwtPrincipalUtil.getRoles(createJwt(notMap))).isEmpty();
    assertThat(JwtPrincipalUtil.getRoles(createJwt(clientNotMap))).isEmpty();
    assertThat(JwtPrincipalUtil.getRoles(createJwt(rolesNotList))).isEmpty();
  }

  @Test
  @DisplayName("getName uses display_name when given/family names are missing for non-bceid")
  void shouldUseDisplayNameWhenNamesMissing() {
    Map<String, Object> claims = new HashMap<>();
    claims.put("identity_provider", "idir");
    claims.put("idir_username", "idir_user");
    claims.put("given_name", "");
    claims.put("family_name", "");
    claims.put("display_name", "Doe, John");

    assertThat(JwtPrincipalUtil.getName(createJwt(claims))).isEqualTo("John Doe");
  }
}
