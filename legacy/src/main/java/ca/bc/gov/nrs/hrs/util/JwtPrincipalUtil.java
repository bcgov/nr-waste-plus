package ca.bc.gov.nrs.hrs.util;

import ca.bc.gov.nrs.hrs.LegacyConstants;
import ca.bc.gov.nrs.hrs.dto.base.IdentityProvider;
import ca.bc.gov.nrs.hrs.dto.base.Role;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.NoArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Triple;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
   * Utility helpers for extracting well-known attributes from JWT principals.
 *
 * <p>This class centralizes claim and attribute access for both {@link Jwt} and
 * {@link JwtAuthenticationToken} principals used across the application. It exposes safe,
 * null-tolerant accessors for common identity information (provider, user id, display/full name,
 * email, business id/name) and methods to parse Cognito-style role/group values into a structured
 * {@link java.util.Map} of {@link Role} to client identifiers.</p>
 *
 * <p>All methods are static and the class is not instantiable.</p>
 *
 * <p><strong>Keycloak migration note (epic #1506):</strong> identity claims are read
 * <em>Keycloak-first</em> with a Cognito-claims fallback: {@code identity_provider} replaces
 * {@code custom:idp_name}, {@code idir_username} / {@code idir_user_guid} replace {@code
 * custom:idp_username} / {@code custom:idp_user_id}. Every IDIR alias ({@code idir}, {@code
 * azureidir}, any case) normalizes to the audit string {@code IDIR}. The GUID is case-folded to
 * uppercase wherever it is used as the identity slot ({@code getUserId}); usernames keep the exact
 * case the identity provider issued. The Cognito fallback branches are removed in the S3 sweep of
 * the migration.</p>
 */
@NoArgsConstructor(access = lombok.AccessLevel.PRIVATE)
public class JwtPrincipalUtil {

  private static final String FIRST_NAME = "firstName";

  /** Claim naming the identity provider in Keycloak tokens (replaces {@code custom:idp_name}). */
  private static final String CLAIM_IDENTITY_PROVIDER = "identity_provider";

  /** Claim carrying the IDIR username as issued by the identity provider (Keycloak). */
  private static final String CLAIM_IDIR_USERNAME = "idir_username";

  /** Claim carrying the IDIR user GUID (Keycloak); uppercased when used as the identity slot. */
  private static final String CLAIM_IDIR_USER_GUID = "idir_user_guid";

  /** Claim carrying the BCeID username (Keycloak/CSS standard realm). */
  private static final String CLAIM_BCEID_USERNAME = "bceid_username";

  /** Claim carrying the BCeID user GUID (Keycloak); uppercased when used as the identity slot. */
  private static final String CLAIM_BCEID_USER_GUID = "bceid_user_guid";

  /** Claim carrying the BCeID business name (Keycloak/CSS standard realm). */
  private static final String CLAIM_BCEID_BUSINESS_NAME = "bceid_business_name";

  /** Claim carrying the BCeID business GUID (Keycloak/CSS standard realm). */
  private static final String CLAIM_BCEID_BUSINESS_GUID = "bceid_business_guid";

  /** Claim naming the identity provider in Cognito tokens. */
  private static final String CLAIM_CUSTOM_IDP_NAME = "custom:idp_name";

  /** Claim carrying the IDP username in Cognito tokens. */
  private static final String CLAIM_CUSTOM_IDP_USERNAME = "custom:idp_username";

  /** Claim carrying the IDP user id in Cognito tokens. */
  private static final String CLAIM_CUSTOM_IDP_USER_ID = "custom:idp_user_id";

  /** Claim carrying the CSS-era FAM client roles (primary source of roles). */
  private static final String CLAIM_CLIENT_ROLES = "client_roles";

  /** Claim carrying stock-Keycloak per-client role maps (fallback source of roles). */
  private static final String CLAIM_RESOURCE_ACCESS = "resource_access";

  /** Claim naming the authorized party that selects the {@code resource_access} client map. */
  private static final String CLAIM_AZP = "azp";

  /** Prefix of FAM expiry-bookkeeping entries that never represent an application role. */
  private static final String FAM_EXPIRY_PREFIX = "FAM:";

  /**
   * Prefix of a FAM client scope, e.g. {@code FOREST_CLIENT-00001271} in {@code
   * WASTE_PLUS_SUBMITTER_FOREST_CLIENT-00001271}. The scope carries the client number after the
   * prefix and delimiter; the legacy shape {@code WASTE_PLUS_SUBMITTER_00001271} has no prefix.
   */
  private static final String FAM_CLIENT_PREFIX = "FOREST_CLIENT";

  /** Cognito BCSC broker prefix that normalizes to the {@code BCSC} audit string. */
  private static final String BCSC_BROKER_PREFIX = "ca.bc.gov.flnr.fam.";

  /**
   * Retrieves the provider of the JWT token from the given JwtAuthenticationToken principal. The
   * provider is extracted from the token attributes under the key "custom:idp_name". If the
   * provider starts with "ca.bc.gov.flnr.fam.", it is replaced with "BCSC". If the provider is not
   * blank, it is returned in uppercase. If the provider is blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the provider is to be extracted.
   * @return The provider of the JWT token in uppercase, or an empty string if the provider is
   *        blank.
   */
  public static String getProvider(JwtAuthenticationToken principal) {
    return getProviderValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the identity provider from the given Jwt token. It extracts the value under the
   * "custom:idp_name" claim.
   *
   * @param principal the Jwt token containing the claims
   * @return the identity provider as a string, or an empty string if the claim is missing or not a
   *        string
   */
  public static String getProvider(Jwt principal) {
    return getProviderValue(principal.getClaims());
  }

  /**
   * Retrieves the user ID from the given JwtAuthenticationToken principal. The user ID is extracted
   * from the token attributes under the key "custom:idp_username". If the user ID is blank, the
   * value under the key "custom:idp_user_id" is used. If both values are blank, an empty string is
   * returned. If the user ID is not blank, it is prefixed with the provider in uppercase and a
   * backslash.
   *
   * @param principal JwtAuthenticationToken object from which the user ID is to be extracted.
   * @return The user ID prefixed with the provider in uppercase and a backslash, or an empty string
   *        if the user ID is blank.
   */
  public static String getUserId(JwtAuthenticationToken principal) {
    return getUserIdValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the user ID from the given Jwt principal. The user ID is extracted from the token
   * attributes under the key "custom:idp_username". If the user ID is blank, the value under the
   * key "custom:idp_user_id" is used. If both values are blank, an empty string is returned. If the
   * user ID is not blank, it is prefixed with the provider in uppercase and a backslash.
   *
   * @param principal Jwt object from which the user ID is to be extracted.
   * @return The user ID prefixed with the provider in uppercase and a backslash, or an empty string
   *        if the user ID is blank.
   */
  public static String getUserId(Jwt principal) {
    return getUserIdValue(principal.getClaims());
  }

  /**
   * Retrieves the business ID from the given JwtAuthenticationToken principal. The business ID is
   * extracted from the token attributes under the key "custom:idp_business_id". If the business ID
   * is blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the business ID is to be extracted.
   * @return The business ID, or an empty string if the business ID is blank.
   */
  public static String getBusinessId(JwtAuthenticationToken principal) {
    return getBusinessIdValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the business ID from the given Jwt principal. The business ID is extracted from the
   * token attributes under the key "custom:idp_business_id". If the business ID is blank, an empty
   * string is returned.
   *
   * @param principal Jwt object from which the business ID is to be extracted.
   * @return The business ID, or an empty string if the business ID is blank.
   */
  public static String getBusinessId(Jwt principal) {
    return getBusinessIdValue(principal.getClaims());
  }

  /**
   * Retrieves the business name from the given JwtAuthenticationToken principal. The business name
   * is extracted from the token attributes under the key "custom:idp_business_name". If the
   * business name is blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the business name is to be
   *                  extracted.
   * @return The business name, or an empty string if the business name is blank.
   */
  public static String getBusinessName(JwtAuthenticationToken principal) {
    return getBusinessNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the business name from the given Jwt principal. The business name is extracted from
   * the token attributes under the key "custom:idp_business_name". If the business name is blank,
   * an empty string is returned.
   *
   * @param principal Jwt object from which the business name is to be extracted.
   * @return The business name, or an empty string if the business name is blank.
   */
  public static String getBusinessName(Jwt principal) {
    return getBusinessNameValue(principal.getClaims());
  }

  /**
   * Retrieves the business name from the given JwtAuthenticationToken principal. The business name
   * is extracted from the token attributes under the key "custom:idp_business_name". If the
   * business name is blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the business name is to be
   *                  extracted.
   * @return The business name, or an empty string if the business name is blank.
   */
  public static String getEmail(JwtAuthenticationToken principal) {
    return getEmailValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the business name from the given Jwt principal. The business name is extracted from
   * the token attributes under the key "custom:idp_business_name". If the business name is blank,
   * an empty string is returned.
   *
   * @param principal Jwt object from which the business name is to be extracted.
   * @return The business name, or an empty string if the business name is blank.
   */
  public static String getEmail(Jwt principal) {
    return getEmailValue(principal.getClaims());
  }

  /**
   * Retrieves the display name from the given JwtAuthenticationToken principal. The display name is
   * extracted from the token attributes under the key "custom:idp_display_name". If the display
   * name is blank, the first and last names are extracted and concatenated. If both the first and
   * last names are blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the display name is to be extracted.
   * @return The display name, or the concatenated first and last names, or an empty string if both
   *        the display name and the first and last names are blank.
   */
  public static String getName(JwtAuthenticationToken principal) {
    return getNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the display name from the given Jwt principal. The display name is extracted from the
   * token attributes under the key "custom:idp_display_name". If the display name is blank, the
   * first and last names are extracted and concatenated. If both the first and last names are
   * blank, an empty string is returned.
   *
   * @param principal Jwt object from which the display name is to be extracted.
   * @return The display name, or the concatenated first and last names, or an empty string if both
   *        the display name and the first and last names are blank.
   */
  public static String getName(Jwt principal) {
    return getNameValue(principal.getClaims());
  }

  /**
   * Retrieves the first name from the given JwtAuthenticationToken principal. The first name is
   * extracted from the token attributes under the key "given_name". If the first name is blank, an
   * empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the first name is to be extracted.
   * @return The first name or an empty string if the first name is blank.
   */
  public static String getFirstName(JwtAuthenticationToken principal) {
    return getFirstNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the first name from the given Jwt principal. The first name is extracted from the
   * token attributes under the key "given_name". If the first name is blank, an empty string is
   * returned.
   *
   * @param principal Jwt object from which the first name is to be extracted.
   * @return The first name or an empty string if the first name is blank.
   */
  public static String getFirstName(Jwt principal) {
    return getFirstNameValue(principal.getClaims());
  }

  /**
   * Retrieves the last name from the given JwtAuthenticationToken principal. The last name is
   * extracted from the token attributes under the key "family_name". If the last name is blank, an
   * empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the last name is to be extracted.
   * @return The last name or an empty string if the last name is blank.
   */
  public static String getLastName(JwtAuthenticationToken principal) {
    return getLastNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the last name from the given Jwt principal. The last name is extracted from the token
   * attributes under the key "family_name". If the last name is blank, an empty string is
   * returned.
   *
   * @param principal Jwt object from which the last name is to be extracted.
   * @return The last name or an empty string if the last name is blank.
   */
  public static String getLastName(Jwt principal) {
    return getLastNameValue(principal.getClaims());
  }

  /**
   * Retrieves the display name from the given JwtAuthenticationToken principal. The display name is
   * extracted from the token attributes under the key "custom:idp_display_name". If the display
   * name is blank, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the display name is to be extracted.
   * @return The display name or an empty string if the display name is blank.
   */
  public static String getDisplayName(JwtAuthenticationToken principal) {
    return getDisplayNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the display name from the given Jwt principal. The display name is extracted from the
   * token attributes under the key "custom:idp_display_name". If the display name is blank, an
   * empty string is returned.
   *
   * @param principal Jwt object from which the display name is to be extracted.
   * @return The display name or an empty string if the display name is blank.
   */
  public static String getDisplayName(Jwt principal) {
    return getDisplayNameValue(principal.getClaims());
  }

  /**
   * Retrieves the IDP username from the given JwtAuthenticationToken principal. The username is read
   * Keycloak-first from {@code idir_username}, then {@code bceid_username}, falling back to the
   * Cognito claims {@code custom:idp_username} and {@code custom:idp_user_id}.
   *
   * @param principal JwtAuthenticationToken object from which the IDP username is to be extracted.
   * @return The IDP username or an empty string if all claims are absent.
   */
  public static String getIdpUsername(JwtAuthenticationToken principal) {
    return getIdpUsernameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the IDP username from the given Jwt principal. The username is read Keycloak-first
   * from {@code idir_username}, then {@code bceid_username}, falling back to the Cognito claims
   * {@code custom:idp_username} and {@code custom:idp_user_id}.
   *
   * @param principal Jwt object from which the IDP username is to be extracted.
   * @return The IDP username or an empty string if all claims are absent.
   */
  public static String getIdpUsername(Jwt principal) {
    return getIdpUsernameValue(principal.getClaims());
  }

  /**
   * Retrieves the role/group names from the given JwtPrincipal. Roles are resolved Keycloak-first
   * from {@code client_roles}, then {@code resource_access.<azp>.roles}. FAM expiry-bookkeeping
   * entries are ignored.
   *
   * @param jwtPrincipal The {@link JwtAuthenticationToken} carrying the token attributes. When no
   *                     role claim is present, an empty set is returned.
   * @return the distinct role/group names, or an empty set when no role claim is present
   */
  public static Set<String> getGroups(JwtAuthenticationToken jwtPrincipal) {
    if (jwtPrincipal == null || jwtPrincipal.getTokenAttributes() == null) {
      return Collections.emptySet();
    }
    return getClaimGroups(jwtPrincipal.getTokenAttributes());
  }

  /**
   * Retrieves the role/group names from the given JwtPrincipal. Roles are resolved Keycloak-first
   * from {@code client_roles}, then {@code resource_access.<azp>.roles}. FAM expiry-bookkeeping
   * entries are ignored.
   *
   * @param jwtPrincipal The {@link Jwt} carrying the claims. When no role claim is present, an
   *                     empty set is returned.
   * @return the distinct role/group names, or an empty set when no role claim is present
   */
  public static Set<String> getGroups(Jwt jwtPrincipal) {
    if (jwtPrincipal == null || jwtPrincipal.getClaims() == null) {
      return Collections.emptySet();
    }
    return getClaimGroups(jwtPrincipal.getClaims());
  }

  /**
   * Produce a mapping of {@link Role} to the list of client IDs the principal has for that role.
   *
   * <p>The role names come from {@code client_roles}, then {@code resource_access.<azp>.roles}.
   *
   * @param jwtPrincipal the JWT containing the role claims
   * @return a map where the key is the role and the value is a list of client ids for that role
   */
  public static Map<Role, List<String>> getRoles(Jwt jwtPrincipal) {
    return getClaimGroups(getGroups(jwtPrincipal));
  }

  /**
   * Produce a mapping of {@link Role} to the list of client IDs the principal has for that role.
   *
   * <p>The role names come from {@code client_roles}, then {@code resource_access.<azp>.roles}.
   *
   * @param jwtPrincipal the authentication token containing the role claims
   * @return a map where the key is the role and the value is a list of client ids for that role
   */
  public static Map<Role, List<String>> getRoles(JwtAuthenticationToken jwtPrincipal) {
    return getClaimGroups(getGroups(jwtPrincipal));
  }

  /**
   * Retrieves a list of client identifiers from the roles present in the given Jwt.
   *
   * @param jwtPrincipal The {@link Jwt} containing the token attributes.
   * @return A list of distinct client identifiers associated with the roles in the JWT.
   */
  public static List<String> getClientFromRoles(Jwt jwtPrincipal) {
    return getRoles(jwtPrincipal)
        .values()
        .stream()
        .flatMap(List::stream)
        .distinct()
        .filter(StringUtils::isNotBlank)
        .toList();
  }

  /**
   * Retrieves a list of client identifiers from the roles present in the given token.
   *
   * @param jwtPrincipal The {@link JwtAuthenticationToken} containing the token attributes.
   * @return A list of distinct client identifiers associated with the roles in the JWT.
   */
  public static List<String> getClientFromRoles(JwtAuthenticationToken jwtPrincipal) {
    return getRoles(jwtPrincipal)
        .values()
        .stream()
        .flatMap(List::stream)
        .distinct()
        .filter(StringUtils::isNotBlank)
        .toList();
  }

  /**
   * Determines if the given JwtPrincipal has the specified concrete role.
   *
   * @param jwtPrincipal The {@link Jwt} containing the token attributes.
   * @param role The concrete {@link Role} to check for.
   * @return True if the JwtPrincipal has the specified concrete role, false otherwise.
   */
  public static boolean hasConcreteRole(Jwt jwtPrincipal, Role role) {
    if (!role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).containsKey(role);
  }

  /**
   * Determines if the given JwtPrincipal has the specified concrete role.
   *
   * @param jwtPrincipal The {@link JwtAuthenticationToken} containing the token attributes.
   * @param role The concrete {@link Role} to check for.
   * @return True if the JwtPrincipal has the specified concrete role, false otherwise.
   */
  public static boolean hasConcreteRole(JwtAuthenticationToken jwtPrincipal, Role role) {
    if (!role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).containsKey(role);
  }

  /**
   * Determines if the given JwtPrincipal has the specified abstract role for the given client ID.
   *
   * @param jwtPrincipal The {@link Jwt} containing the token attributes.
   * @param role The abstract {@link Role} to check for.
   * @param clientId The client identifier to check against.
   * @return True if the JwtPrincipal has the specified abstract role for the given client ID, false
   */
  public static boolean hasAbstractRole(Jwt jwtPrincipal, Role role, String clientId) {
    if (role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).getOrDefault(role, List.of()).contains(clientId);
  }

  /**
   * Determines if the given JwtPrincipal has the specified abstract role for the given client ID.
   *
   * @param jwtPrincipal The {@link JwtAuthenticationToken} containing the token attributes.
   * @param role The abstract {@link Role} to check for.
   * @param clientId The client identifier to check against.
   * @return True if the JwtPrincipal has the specified abstract role for the given client ID, false
   */
  public static boolean hasAbstractRole(JwtAuthenticationToken jwtPrincipal, Role role,
      String clientId) {
    if (role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).getOrDefault(role, List.of()).contains(clientId);
  }

  /**
   * Retrieves the identity provider from the given JwtAuthenticationToken principal.
   * It extracts the value under the "custom:idp_name" claim.
   *
   * @param jwtPrincipal the JwtAuthenticationToken containing the claims
   * @return the identity provider as an IdentityProvider enum
   */
  public static IdentityProvider getIdentityProvider(JwtAuthenticationToken jwtPrincipal) {
    return IdentityProvider.fromClaim(getProvider(jwtPrincipal)).orElseThrow();
  }

  /**
   * Retrieves the identity provider from the given Jwt principal.
   * It extracts the value under the "custom:idp_name" claim.
   *
   * @param jwtPrincipal the Jwt containing the claims
   * @return the identity provider as an IdentityProvider enum
   */
  public static IdentityProvider getIdentityProvider(Jwt jwtPrincipal) {
    return IdentityProvider.fromClaim(getProvider(jwtPrincipal)).orElseThrow();
  }

  /**
   * Resolves the role names carried by a token using the Keycloak-first sources: {@code
   * client_roles}, then {@code resource_access.<azp>.roles}. FAM expiry-bookkeeping entries are
   * ignored.
   *
   * @param tokenAttributes the JWT claims
   * @return the distinct role names from the first non-empty source, or an empty set
   */
  private static Set<String> getClaimGroups(Map<String, Object> tokenAttributes) {
    return new HashSet<>(readClaimRoles(tokenAttributes));
  }

  private static Map<Role, List<String>> getClaimGroups(Set<String> groups) {
    if (groups == null || groups.isEmpty()) {
      return Collections.emptyMap();
    }

    return groups.stream()
        // Removing prefix
        .map(roleStr -> roleStr.replace("WASTE_PLUS_", StringUtils.EMPTY))
        .map(
            roleStr -> {
              String[] parts = roleStr.split("_", 2);
              Role r = Role.fromValue(parts[0]);
              if (r == null) {
                return null;
              }
              String client = parts.length > 1 ? normalizeClientSuffix(parts[1]) : null;
              return new java.util.AbstractMap.SimpleEntry<>(r, client);
            })
        .filter(Objects::nonNull)
        .collect(
            Collectors.groupingBy(
                java.util.AbstractMap.SimpleEntry::getKey,
                Collectors.mapping(
                    java.util.AbstractMap.SimpleEntry::getValue,
                    Collectors.filtering(Objects::nonNull, Collectors.toList()))));
  }

  /**
   * Reduces a FAM client scope to its bare client number while leaving legacy role suffixes alone.
   *
   * <p>{@code FOREST_CLIENT-00001271} and {@code FOREST_CLIENT_00001271} both become {@code
   * 00001271}; {@code 00001271} and district codes such as {@code DKM} are returned unchanged. A
   * FAM scope with a missing or non-numeric client yields no client so authorization never invents
   * one from a malformed role name.
   *
   * @param suffix the role-name portion after the role prefix
   * @return the client number, or {@code null} when a FAM scope has no usable client
   */
  private static String normalizeClientSuffix(String suffix) {
    if (suffix == null || StringUtils.equalsIgnoreCase(suffix, FAM_CLIENT_PREFIX)) {
      return null;
    }
    for (String delimiter : List.of("-", "_")) {
      String famPrefix = FAM_CLIENT_PREFIX + delimiter;
      if (StringUtils.startsWithIgnoreCase(suffix, famPrefix)) {
        String clientNumber = suffix.substring(famPrefix.length());
        return StringUtils.isNumeric(clientNumber) ? clientNumber : null;
      }
    }
    return suffix;
  }

  private static List<String> readClaimRoles(Map<String, Object> claims) {
    List<String> clientRoles = readStringList(claims.get(CLAIM_CLIENT_ROLES));
    if (!clientRoles.isEmpty()) {
      return clientRoles;
    }
    return readResourceAccessRoles(claims);
  }

  private static List<String> readResourceAccessRoles(Map<String, Object> claims) {
    if (!(claims.get(CLAIM_RESOURCE_ACCESS) instanceof Map<?, ?> resourceAccess)) {
      return List.of();
    }
    String azp = Objects.toString(claims.get(CLAIM_AZP), null);
    if (!(resourceAccess.get(azp) instanceof Map<?, ?> client)) {
      return List.of();
    }
    return readStringList(client.get("roles"));
  }

  private static List<String> readStringList(Object claim) {
    if (!(claim instanceof List<?> entries)) {
      return List.of();
    }
    return entries.stream()
        .filter(String.class::isInstance)
        .map(String.class::cast)
        .filter(role -> !role.startsWith(FAM_EXPIRY_PREFIX))
        .toList();
  }

  /**
   * Retrieves the value of a specified claim from the claims map. If the claim is not present,
   * returns an empty string.
   *
   * @param claims    The map containing the JWT claims.
   * @param claimName The name of the claim to retrieve.
   * @return The value of the specified claim as a String, or an empty string if the claim is not
   *        present.
   */
  private static String getClaimValue(Map<String, Object> claims, String claimName) {
    return Objects.toString(claims.get(claimName), StringUtils.EMPTY);
  }

  /**
   * Retrieves the provider value from the JWT claims. The provider is identified Keycloak-first by
   * the key "identity_provider" with a fallback to the Cognito key "custom:idp_name". If the
   * provider's name starts with "ca.bc.gov.flnr.fam.", it is replaced with "BCSC"; every IDIR alias
   * ("idir", "azureidir", any case) is normalized to "IDIR". Otherwise, the provider's name is
   * returned in uppercase. If the provider is not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The provider's name in uppercase (or "IDIR"/"BCSC" when normalized), or an empty string
   *        if the provider is not specified.
   */
  private static String getProviderValue(Map<String, Object> claims) {
    String provider = Stream.of(
            getClaimValue(claims, CLAIM_IDENTITY_PROVIDER),
            getClaimValue(claims, CLAIM_CUSTOM_IDP_NAME))
        .filter(StringUtils::isNotBlank)
        .findFirst()
        .orElse(StringUtils.EMPTY);

    if (StringUtils.isNotBlank(provider)) {
      if (IdentityProvider.fromClaim(provider).orElse(null) == IdentityProvider.IDIR) {
        return IdentityProvider.IDIR.getClaimName().toUpperCase(Locale.ROOT);
      }
      return provider.startsWith(BCSC_BROKER_PREFIX)
          ? "BCSC"
          : provider.toUpperCase(Locale.ROOT);
    }
    return StringUtils.EMPTY;
  }

  /**
   * Retrieves the business name value from the JWT claims. The business name is read Keycloak-first
   * from {@code bceid_business_name}, falling back to the Cognito claim {@code
   * custom:idp_business_name}. If the business name is not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The business name or an empty string if the business name is not specified.
   */
  private static String getBusinessNameValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_BCEID_BUSINESS_NAME),
            getClaimValue(claims, "custom:idp_business_name"))
        .filter(StringUtils::isNotBlank)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  /**
   * Constructs the user ID by combining the provider's name with the user's username or GUID. The
   * identity slot is resolved Keycloak-first: {@code idir_username} (case exactly as issued), then
   * {@code idir_user_guid} (case-folded to uppercase so the GUID is one stable identity whichever
   * case the token carries), then {@code bceid_username} and {@code bceid_user_guid} (same
   * semantics, for Business BCeID tokens), then the Cognito claims {@code custom:idp_username} and
   * {@code custom:idp_user_id} (both as issued). The first non-blank value is combined with the
   * provider's name, separated by a backslash. If none is found, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The constructed user ID in the format "Provider\Username" or "Provider\GUID", or an
   *        empty string if no identity claim is present in the claims.
   */
  private static String getUserIdValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_IDIR_USERNAME),
            getClaimValue(claims, CLAIM_IDIR_USER_GUID).toUpperCase(Locale.ROOT),
            getClaimValue(claims, CLAIM_BCEID_USERNAME),
            getClaimValue(claims, CLAIM_BCEID_USER_GUID).toUpperCase(Locale.ROOT),
            getClaimValue(claims, CLAIM_CUSTOM_IDP_USERNAME),
            getClaimValue(claims, CLAIM_CUSTOM_IDP_USER_ID))
        .filter(StringUtils::isNotBlank)
        .map(userId -> getProviderValue(claims) + "\\" + userId)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  private static String getIdpUsernameValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_IDIR_USERNAME),
            getClaimValue(claims, CLAIM_BCEID_USERNAME),
            getClaimValue(claims, CLAIM_CUSTOM_IDP_USERNAME),
            getClaimValue(claims, CLAIM_CUSTOM_IDP_USER_ID))
        .filter(StringUtils::isNotBlank)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  /**
   * Retrieves the business ID from the JWT claims. The business ID is read Keycloak-first from
   * {@code bceid_business_guid}, falling back to the Cognito claim {@code custom:idp_business_id}.
   * If the business ID is not specified or is blank, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The business ID as a string, or an empty string if the business ID is not specified.
   */
  private static String getBusinessIdValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_BCEID_BUSINESS_GUID),
            getClaimValue(claims, "custom:idp_business_id"))
        .filter(StringUtils::isNotBlank)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  /**
   * Retrieves the email value from the JWT claims. This method looks for the "email" key within the
   * claims map. If the email is specified, its value is returned. Otherwise, an empty string is
   * returned, indicating that the email claim is not present.
   *
   * @param claims The map containing the JWT claims.
   * @return The email value as a String, or an empty string if the "email" claim is not present.
   */
  private static String getEmailValue(Map<String, Object> claims) {
    return getClaimValue(claims, "email");
  }

  /**
   * Retrieves the display name value from the JWT claims. This method searches for the
   * "custom:idp_display_name" key within the claims map. If the display name is specified, its
   * value is returned. Otherwise, an empty string is returned, indicating that the display name
   * claim is not present.
   *
   * @param claims The map containing the JWT claims.
   * @return The display name value as a String, or an empty string if the "custom:idp_display_name"
   *        claim is not present.
   */
  private static String getDisplayNameValue(Map<String, Object> claims) {
    return getClaimValue(claims, "custom:idp_display_name");
  }

  /**
   * Processes the given JWT claims to extract and assemble user name information. This method
   * extracts the business name, first name, and last name from the JWT claims. If the provider is
   * "bceidbusiness" or if both first and last names are missing, it attempts to parse the display
   * name to extract these names. The method then assembles and returns a map containing the
   * business name, first name, last name, and full name (a concatenation of first and last names).
   *
   * @param claims The map containing the JWT claims from which the name information is to be
   *               extracted.
   * @return A map with keys "businessName", "firstName", "lastName", and "fullName", containing the
   *        extracted and/or computed name information. If specific name components are not found,
   *        their values in the map will be empty strings.
   */
  private static Map<String, String> processName(Map<String, Object> claims) {
    Map<String, String> additionalInfo = new HashMap<>();

    // Extract business name if exists
    additionalInfo.put("businessName", getBusinessNameValue(claims));

    // Extract first and last names if they exist
    String firstName = getClaimValue(claims, "given_name");
    String lastName = getClaimValue(claims, "family_name");

    // Determine if special handling for names is required
    boolean useDisplayName =
        "bceidbusiness".equals(getProviderValue(claims))
        || (firstName.isEmpty() && lastName.isEmpty());
    if (useDisplayName) {
      Triple<String, String, String> names = extractNameClaim(claims);
      firstName = names.getMiddle();
      lastName = names.getRight();
    }

    // Put extracted or computed first and last names into the map
    additionalInfo.put("displayName", getDisplayNameValue(claims));
    additionalInfo.put(FIRST_NAME, firstName.trim());
    additionalInfo.put("lastName", lastName.trim());
    additionalInfo.put("fullName", String.join(" ", firstName, lastName).trim());

    return additionalInfo;
  }

  /**
   * Retrieves the last name value from the JWT claims. This method utilizes the {@code processName}
   * method to extract and assemble user name information from the JWT claims, specifically
   * targeting the last name. If the last name is not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The last name extracted from the JWT claims, or an empty string if not specified.
   */
  private static String getLastNameValue(Map<String, Object> claims) {
    return processName(claims).get("lastName");
  }

  /**
   * Retrieves the full name value from the JWT claims. This method leverages the
   * {@code processName} method to extract and assemble user name information from the JWT claims,
   * focusing on assembling the full name (a concatenation of first and last names). If both first
   * and last names are not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The full name (concatenation of first and last names) extracted from the JWT claims, or
   *        an empty string if not specified.
   */
  private static String getNameValue(Map<String, Object> claims) {
    return processName(claims).get("fullName");
  }

  private static String getFirstNameValue(Map<String, Object> claims) {
    return processName(claims).get(FIRST_NAME);
  }

  private static Triple<String, String, String> extractNameClaim(Map<String, Object> claims) {
    // User name
    String displayName = getDisplayNameValue(claims);
    String firstName = "";
    String lastName = "";

    // Usually only IDIR contains comma.
    if (displayName.contains(",")) {
      String[] parts = displayName.split(",");
      firstName = parts[1].trim();

      // Remove WLRS:EX or any additional info
      if (firstName.contains(" ")) {
        firstName = firstName.split(" ")[0].trim();
      }

      lastName = parts[0].trim();
      // Remove 'de' or other starting characters before space
      if (lastName.contains(" ")) {
        lastName = lastName.split(" ")[1].trim();
      }
    } else if (displayName.contains(" ")) {
      // Usually BCeID contains space. E.g.: NRS Load Test-3
      int indexFirstSpace = displayName.indexOf(' ');
      firstName = displayName.substring(0, indexFirstSpace);
      lastName = displayName.substring(indexFirstSpace).trim();
    }

    return Triple.of(displayName, firstName, lastName);
  }

  /**
   * Determines the client identifiers to use for searches based on the information
   * contained in the provided JWT.
   *
   * <p>Behavior:
   *
   * <ul>
   *   <li>If the token contains concrete or abstract roles that map to client
   *       identifiers, the distinct non-blank client identifiers are returned.
   *   <li>If no client identifiers are present in the token roles, a single-element
   *       list containing {@link LegacyConstants#NOCLIENT} is returned to indicate
   *       a search scoped to "no client".
   *   <li>If the identity provider is IDIR, an empty list is returned to indicate
   *       an unrestricted search.
   * </ul>
   *
   * @param jwt the JWT from which role and client information is extracted; may be
   *        {@code null} if tolerated by downstream helpers
   * @return a non-null list of client identifiers to use for searches; may be empty
   *         for IDIR users
   */
  public static List<String> getClientListFromJwt(Jwt jwt) {
    List<String> clientsFromRoles = getClientFromRoles(jwt);
    List<String> processedClientsFromClient = clientsFromRoles.isEmpty()
        ? List.of(LegacyConstants.NOCLIENT)
        : clientsFromRoles;

    // #129 IDIR users should search unrestricted. Abstract with no roles should not search
    return getIdentityProvider(jwt).equals(IdentityProvider.IDIR)
        ? List.of()
        : processedClientsFromClient;
  }
  
}
