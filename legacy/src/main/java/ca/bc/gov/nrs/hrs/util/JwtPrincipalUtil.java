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
 * Utility methods for extracting common attributes from JWT principals in the legacy service.
 *
 * <p><strong>SSO claim contract (BC Gov CSS standard realm):</strong> identity is read from
 * Keycloak claims: {@code identity_provider}, {@code idir_username}/{@code idir_user_guid}, {@code
 * bceid_username}/{@code bceid_user_guid}, {@code bceid_business_name}/{@code bceid_business_guid}.
 * Every IDIR alias normalizes to {@code IDIR}. GUIDs are uppercased as identity slots; usernames
 * keep issued case. Roles come from {@code client_roles}, then {@code resource_access.<azp>.roles}.
 */
@NoArgsConstructor(access = lombok.AccessLevel.PRIVATE)
public class JwtPrincipalUtil {

  private static final String FIRST_NAME = "firstName";
  private static final String LAST_NAME = "lastName";
  public static final String FULL_NAME = "fullName";

  /** Claim naming the identity provider in SSO tokens. */
  private static final String CLAIM_IDENTITY_PROVIDER = "identity_provider";

  /** Claim carrying the IDIR username as issued by the identity provider. */
  private static final String CLAIM_IDIR_USERNAME = "idir_username";

  /** Claim carrying the IDIR user GUID; uppercased when used as the identity slot. */
  private static final String CLAIM_IDIR_USER_GUID = "idir_user_guid";

  /** Claim carrying the BCeID username (CSS standard realm). */
  private static final String CLAIM_BCEID_USERNAME = "bceid_username";

  /** Claim carrying the BCeID user GUID; uppercased when used as the identity slot. */
  private static final String CLAIM_BCEID_USER_GUID = "bceid_user_guid";

  /** Claim carrying the BCeID business name (CSS standard realm). */
  private static final String CLAIM_BCEID_BUSINESS_NAME = "bceid_business_name";

  /** Claim carrying the BCeID business GUID (CSS standard realm). */
  private static final String CLAIM_BCEID_BUSINESS_GUID = "bceid_business_guid";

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

  /**
   * Retrieves the provider of the JWT token from the given JwtAuthenticationToken principal.
   *
   * <p>The provider is read from {@code identity_provider}. Every IDIR alias ({@code idir}, {@code
   * azureidir}, any case) is normalized to {@code IDIR}; otherwise the value is upper-cased. If
   * missing, an empty string is returned.
   *
   * @param principal JwtAuthenticationToken object from which the provider is to be extracted.
   * @return The provider of the JWT token in uppercase, or an empty string if the provider is
   *     blank.
   */
  public static String getProvider(JwtAuthenticationToken principal) {
    return getProviderValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the identity provider from the given Jwt token.
   *
   * @param principal the Jwt token containing the claims
   * @return the identity provider as a string, or an empty string if the claim is missing or blank
   */
  public static String getProvider(Jwt principal) {
    return getProviderValue(principal.getClaims());
  }

  /**
   * Retrieves the user ID from the given JwtAuthenticationToken principal.
   *
   * <p>The identity slot is read from {@code idir_username} (case as issued) or {@code
   * idir_user_guid} (case-folded to uppercase), then {@code bceid_username}/{@code bceid_user_guid}
   * for Business BCeID tokens. It is prefixed with the provider (e.g. {@code IDIR\jryan}).
   *
   * @param principal JwtAuthenticationToken object from which the user ID is to be extracted.
   * @return The user ID prefixed with the provider and a backslash, or an empty string if absent.
   */
  public static String getUserId(JwtAuthenticationToken principal) {
    return getUserIdValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the user ID from the given Jwt principal.
   *
   * @param principal Jwt object from which the user ID is to be extracted.
   * @return The user ID prefixed with the provider and a backslash, or an empty string if absent.
   */
  public static String getUserId(Jwt principal) {
    return getUserIdValue(principal.getClaims());
  }

  /**
   * Retrieves the business ID (BCeID business GUID) from the given JwtAuthenticationToken
   * principal.
   *
   * @param principal JwtAuthenticationToken object from which the business ID is to be extracted.
   * @return The business ID, or an empty string if blank.
   */
  public static String getBusinessId(JwtAuthenticationToken principal) {
    return getBusinessIdValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the business ID (BCeID business GUID) from the given Jwt principal.
   *
   * @param principal Jwt object from which the business ID is to be extracted.
   * @return The business ID, or an empty string if blank.
   */
  public static String getBusinessId(Jwt principal) {
    return getBusinessIdValue(principal.getClaims());
  }

  /**
   * Retrieves the business name from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the business name is to be extracted.
   * @return The business name, or an empty string if blank.
   */
  public static String getBusinessName(JwtAuthenticationToken principal) {
    return getBusinessNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the business name from the given Jwt principal.
   *
   * @param principal Jwt object from which the business name is to be extracted.
   * @return The business name, or an empty string if blank.
   */
  public static String getBusinessName(Jwt principal) {
    return getBusinessNameValue(principal.getClaims());
  }

  /**
   * Retrieves the email address from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the email is to be extracted.
   * @return The email, or an empty string if the claim is blank.
   */
  public static String getEmail(JwtAuthenticationToken principal) {
    return getEmailValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the email address from the given Jwt principal.
   *
   * @param principal Jwt object from which the email is to be extracted.
   * @return The email, or an empty string if the claim is blank.
   */
  public static String getEmail(Jwt principal) {
    return getEmailValue(principal.getClaims());
  }

  /**
   * Retrieves the display name from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the display name is to be extracted.
   * @return The display name, or concatenated first/last names, or an empty string.
   */
  public static String getName(JwtAuthenticationToken principal) {
    return getNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the display name from the given Jwt principal.
   *
   * @param principal Jwt object from which the display name is to be extracted.
   * @return The display name, or concatenated first/last names, or an empty string.
   */
  public static String getName(Jwt principal) {
    return getNameValue(principal.getClaims());
  }

  /**
   * Retrieves the first name from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the first name is to be extracted.
   * @return The first name or an empty string if blank.
   */
  public static String getFirstName(JwtAuthenticationToken principal) {
    return getFirstNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the first name from the given Jwt principal.
   *
   * @param principal Jwt object from which the first name is to be extracted.
   * @return The first name or an empty string if blank.
   */
  public static String getFirstName(Jwt principal) {
    return getFirstNameValue(principal.getClaims());
  }

  /**
   * Retrieves the last name from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the last name is to be extracted.
   * @return The last name or an empty string if blank.
   */
  public static String getLastName(JwtAuthenticationToken principal) {
    return getLastNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the last name from the given Jwt principal.
   *
   * @param principal Jwt object from which the last name is to be extracted.
   * @return The last name or an empty string if blank.
   */
  public static String getLastName(Jwt principal) {
    return getLastNameValue(principal.getClaims());
  }

  /**
   * Retrieves the display name from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the display name is to be extracted.
   * @return The display name or an empty string if blank.
   */
  public static String getDisplayName(JwtAuthenticationToken principal) {
    return getDisplayNameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the display name from the given Jwt principal.
   *
   * @param principal Jwt object from which the display name is to be extracted.
   * @return The display name or an empty string if blank.
   */
  public static String getDisplayName(Jwt principal) {
    return getDisplayNameValue(principal.getClaims());
  }

  /**
   * Retrieves the role/group names from the given JwtPrincipal. Roles are resolved Keycloak-first
   * from {@code client_roles}, then {@code resource_access.<azp>.roles}. FAM expiry-bookkeeping
   * entries are ignored.
   *
   * @param jwtPrincipal The {@link JwtAuthenticationToken} carrying the token attributes. When no
   *     role claim is present, an empty set is returned.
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
   *     empty set is returned.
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
   * Extract a distinct list of client ids from the parsed roles map.
   *
   * @param jwtPrincipal the JWT containing groups/roles
   * @return list of client ids (distinct, non-blank)
   */
  public static List<String> getClientFromRoles(Jwt jwtPrincipal) {
    return getRoles(jwtPrincipal).values().stream()
        .flatMap(List::stream)
        .distinct()
        .filter(StringUtils::isNotBlank)
        .toList();
  }

  /**
   * Extract a distinct list of client ids from the parsed roles map.
   *
   * @param jwtPrincipal the authentication token containing groups/roles
   * @return list of client ids (distinct, non-blank)
   */
  public static List<String> getClientFromRoles(JwtAuthenticationToken jwtPrincipal) {
    return getRoles(jwtPrincipal).values().stream()
        .flatMap(List::stream)
        .distinct()
        .filter(StringUtils::isNotBlank)
        .toList();
  }

  /**
   * Check whether the JWT contains the supplied concrete role.
   *
   * @param jwtPrincipal the JWT to inspect
   * @param role the role to check (must be concrete)
   * @return true when the role exists in the token
   */
  public static boolean hasConcreteRole(Jwt jwtPrincipal, Role role) {
    if (!role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).containsKey(role);
  }

  /**
   * Check whether the authentication token contains the supplied concrete role.
   *
   * @param jwtPrincipal the authentication token to inspect
   * @param role the role to check (must be concrete)
   * @return true when the role exists in the token
   */
  public static boolean hasConcreteRole(JwtAuthenticationToken jwtPrincipal, Role role) {
    if (!role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).containsKey(role);
  }

  /**
   * Check whether the JWT contains a role that permits cross-client reporting-unit creation.
   *
   * @param jwtPrincipal the JWT to inspect
   * @return true when the token has an area, district, or administrator role
   */
  public static boolean hasPrivilegedCreateRole(Jwt jwtPrincipal) {
    return hasConcreteRole(jwtPrincipal, Role.AREA)
        || hasConcreteRole(jwtPrincipal, Role.DISTRICT)
        || hasConcreteRole(jwtPrincipal, Role.ADMIN);
  }

  /**
   * Check whether the JWT contains an abstract role for the supplied client id.
   *
   * @param jwtPrincipal the JWT to inspect
   * @param role the role prefix (must be abstract)
   * @param clientId the client id to check
   * @return true when the role+clientId pair exists
   */
  public static boolean hasAbstractRole(Jwt jwtPrincipal, Role role, String clientId) {
    if (role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).getOrDefault(role, List.of()).contains(clientId);
  }

  /**
   * Check whether the authentication token contains an abstract role for the supplied client id.
   *
   * @param jwtPrincipal the authentication token to inspect
   * @param role the role prefix (must be abstract)
   * @param clientId the client id to check
   * @return true when the role+clientId pair exists
   */
  public static boolean hasAbstractRole(
      JwtAuthenticationToken jwtPrincipal, Role role, String clientId) {
    if (role.isConcrete()) {
      return false;
    }
    return getRoles(jwtPrincipal).getOrDefault(role, List.of()).contains(clientId);
  }

  /**
   * Resolve the {@link IdentityProvider} from the authentication token.
   *
   * @param jwtPrincipal authentication token
   * @return the identity provider enum or throws if not present
   */
  public static IdentityProvider getIdentityProvider(JwtAuthenticationToken jwtPrincipal) {
    return IdentityProvider.fromClaim(getProvider(jwtPrincipal)).orElseThrow();
  }

  /**
   * Resolve the {@link IdentityProvider} from the jwt.
   *
   * @param jwtPrincipal jwt token
   * @return the identity provider enum or throws if not present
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
   * Retrieves the value of a specified claim from the claims map. If the claim is not present or
   * holds a null value, returns an empty string.
   *
   * @param claims The map containing the JWT claims.
   * @param claimName The name of the claim to retrieve.
   * @return The value of the specified claim as a String, or an empty string if the claim is not
   *     present.
   */
  private static String getClaimValue(Map<String, Object> claims, String claimName) {
    return Objects.toString(claims.get(claimName), StringUtils.EMPTY);
  }

  /**
   * Retrieves the provider value from the JWT claims. Every IDIR alias is normalized to "IDIR";
   * otherwise the provider is returned upper-cased. If not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The provider's name in uppercase, or an empty string if not specified.
   */
  private static String getProviderValue(Map<String, Object> claims) {
    String provider = getClaimValue(claims, CLAIM_IDENTITY_PROVIDER);
    if (StringUtils.isBlank(provider)) {
      return StringUtils.EMPTY;
    }
    if (IdentityProvider.fromClaim(provider).orElse(null) == IdentityProvider.IDIR) {
      return IdentityProvider.IDIR.getClaimName().toUpperCase(Locale.ROOT);
    }
    return provider.toUpperCase(Locale.ROOT);
  }

  /**
   * Retrieves the business name value from the JWT claims.
   *
   * @param claims The map containing the JWT claims.
   * @return The business name or an empty string if not specified.
   */
  private static String getBusinessNameValue(Map<String, Object> claims) {
    return getClaimValue(claims, CLAIM_BCEID_BUSINESS_NAME);
  }

  /**
   * Constructs the user ID by combining the provider's name with the user's username or GUID.
   *
   * @param claims The map containing the JWT claims.
   * @return The constructed user ID in the format "Provider\Username" or "Provider\GUID", or an
   *     empty string if no identity claim is present in the claims.
   */
  private static String getUserIdValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_IDIR_USERNAME),
            getClaimValue(claims, CLAIM_IDIR_USER_GUID).toUpperCase(Locale.ROOT),
            getClaimValue(claims, CLAIM_BCEID_USERNAME),
            getClaimValue(claims, CLAIM_BCEID_USER_GUID).toUpperCase(Locale.ROOT))
        .filter(StringUtils::isNotBlank)
        .map(userId -> getProviderValue(claims) + "\\" + userId)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  /**
   * Retrieves the IDP username from the given JwtAuthenticationToken principal.
   *
   * @param principal JwtAuthenticationToken object from which the IDP username is extracted
   * @return the IDP username or an empty string when absent
   */
  public static String getIdpUsername(JwtAuthenticationToken principal) {
    return getIdpUsernameValue(principal.getTokenAttributes());
  }

  /**
   * Retrieves the IDP username from the given Jwt principal.
   *
   * @param principal Jwt object from which the IDP username is extracted
   * @return the IDP username or an empty string when absent
   */
  public static String getIdpUsername(Jwt principal) {
    return getIdpUsernameValue(principal.getClaims());
  }

  private static String getIdpUsernameValue(Map<String, Object> claims) {
    return Stream.of(
            getClaimValue(claims, CLAIM_IDIR_USERNAME),
            getClaimValue(claims, CLAIM_BCEID_USERNAME))
        .filter(StringUtils::isNotBlank)
        .findFirst()
        .orElse(StringUtils.EMPTY);
  }

  /**
   * Retrieves the business ID from the JWT claims.
   *
   * @param claims The map containing the JWT claims.
   * @return The business ID as a string, or an empty string if not specified.
   */
  private static String getBusinessIdValue(Map<String, Object> claims) {
    return getClaimValue(claims, CLAIM_BCEID_BUSINESS_GUID);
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
   * Retrieves the display name value from the JWT claims.
   *
   * @param claims The map containing the JWT claims.
   * @return The display name value, or an empty string if not specified.
   */
  private static String getDisplayNameValue(Map<String, Object> claims) {
    return getClaimValue(claims, "display_name");
  }

  /**
   * Processes the given JWT claims to extract and assemble user name information. This method
   * extracts the business name, first name, and last name from the JWT claims. If the provider is
   * "bceidbusiness" or if both first and last names are missing, it attempts to parse the display
   * name to extract these names. The method then assembles and returns a map containing the
   * business name, first name, last name, and full name (a concatenation of first and last names).
   *
   * @param claims The map containing the JWT claims from which the name information is to be
   *     extracted.
   * @return A map with keys "businessName", "firstName", "lastName", and "fullName", containing the
   *     extracted and/or computed name information. If specific name components are not found,
   *     their values in the map will be empty strings.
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
    additionalInfo.put(LAST_NAME, lastName.trim());
    additionalInfo.put(FULL_NAME, String.join(" ", firstName, lastName).trim());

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
    return processName(claims).get(LAST_NAME);
  }

  /**
   * Retrieves the full name value from the JWT claims. This method leverages the {@code
   * processName} method to extract and assemble user name information from the JWT claims, focusing
   * on assembling the full name (a concatenation of first and last names). If both first and last
   * names are not specified, an empty string is returned.
   *
   * @param claims The map containing the JWT claims.
   * @return The full name (concatenation of first and last names) extracted from the JWT claims, or
   *     an empty string if not specified.
   */
  private static String getNameValue(Map<String, Object> claims) {
    return processName(claims).get(FULL_NAME);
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
   * Collects client identifiers associated with the principal's roles.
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
   * @param jwt the JWT from which role and client information is extracted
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
