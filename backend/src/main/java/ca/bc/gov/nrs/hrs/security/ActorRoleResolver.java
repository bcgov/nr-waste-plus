package ca.bc.gov.nrs.hrs.security;

import ca.bc.gov.nrs.hrs.dto.base.Role;
import ca.bc.gov.nrs.hrs.util.JwtPrincipalUtil;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;

/** Resolves the caller's effective {@link Role} from a JWT principal and target client number. */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class ActorRoleResolver {

  /**
   * Resolves the caller's effective role for the given client number.
   *
   * @param jwt caller JWT principal
   * @param clientNumber reporting unit client number
   * @return effective {@link Role}
   */
  public static Role resolveRole(Jwt jwt, String clientNumber) {
    if (jwt == null) {
      return Role.VIEWER;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.ADMIN)) {
      return Role.ADMIN;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.AREA)) {
      return Role.AREA;
    }
    if (JwtPrincipalUtil.hasConcreteRole(jwt, Role.DISTRICT)) {
      return Role.DISTRICT;
    }
    if (clientNumber != null
        && JwtPrincipalUtil.hasAbstractRole(jwt, Role.SUBMITTER, clientNumber)) {
      return Role.SUBMITTER;
    }
    return Role.VIEWER;
  }
}
