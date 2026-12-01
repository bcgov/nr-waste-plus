package ca.bc.gov.nrs.hrs.service.block;

import ca.bc.gov.nrs.hrs.configuration.BlockRulesProperties;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementRequest;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockEndorsementResult;
import ca.bc.gov.nrs.hrs.dto.block.EndorsementPersonDto;
import ca.bc.gov.nrs.hrs.entity.block.BlockEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockSponsorEntity;
import ca.bc.gov.nrs.hrs.entity.block.BlockSubmitterEntity;
import ca.bc.gov.nrs.hrs.entity.block.ReportingUnitEntity;
import ca.bc.gov.nrs.hrs.repository.block.BlockSponsorRepository;
import ca.bc.gov.nrs.hrs.repository.block.BlockSubmitterRepository;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import ca.bc.gov.nrs.hrs.util.JwtPrincipalUtil;
import io.micrometer.observation.annotation.Observed;
import io.micrometer.tracing.annotation.NewSpan;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Manages block endorsement details (submitter and sponsors) and computes {@code
 * endorsementLetterRequired} at read time.
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Observed
public class BlockEndorsementService {

  private static final String DEFAULT_ACTOR_ID = "SYSTEM";

  private final BlockChildAccessSupport accessSupport;
  private final BlockSubmitterRepository submitterRepository;
  private final BlockSponsorRepository sponsorRepository;
  private final BlockRulesProperties blockRulesProperties;

  /**
   * Retrieves the current endorsement details for a submission block.
   *
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @return endorsement payload paired with the block's current revision
   */
  @NewSpan
  @Transactional(readOnly = true)
  public BlockEndorsementResult getEndorsement(Jwt jwt, Long reportingUnitId, Long blockId) {
    accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlock(reportingUnitId, blockId);

    EndorsementPersonDto submitter =
        submitterRepository
            .findFirstByBlockIdAndDeletedFalseOrderById(blockId)
            .map(BlockEndorsementService::toPersonDto)
            .orElse(null);

    List<EndorsementPersonDto> sponsors =
        sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(blockId).stream()
            .map(BlockEndorsementService::toPersonDto)
            .toList();

    boolean endorsementLetterRequired = isEndorsementLetterRequired(submitter, sponsors);
    return new BlockEndorsementResult(
        new BlockEndorsementResponse(submitter, sponsors, endorsementLetterRequired),
        block.getRevision());
  }

  /**
   * Replaces the submitter and sponsor endorsement rows for a submission block.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt caller JWT principal
   * @param reportingUnitId owning reporting unit identifier
   * @param blockId submission block identifier
   * @param request endorsement payload containing submitter and sponsors
   * @return updated endorsement payload paired with the bumped block revision
   */
  @NewSpan
  @Transactional
  public BlockEndorsementResult updateEndorsement(
      HttpServletRequest servletRequest,
      Jwt jwt,
      Long reportingUnitId,
      Long blockId,
      BlockEndorsementRequest request) {

    ReportingUnitEntity reportingUnit =
        accessSupport.loadAuthorizedReportingUnit(jwt, reportingUnitId);
    BlockEntity block = accessSupport.loadBlockForUpdate(reportingUnitId, blockId);
    accessSupport.requireEditable(jwt, reportingUnit, block);
    ConditionalRequestSupport.requireMatch(servletRequest, block.getRevision());

    List<EndorsementPersonDto> requestedSponsors =
        request.sponsors() != null ? request.sponsors() : List.of();
    int maxSponsors = blockRulesProperties.getMaxSponsors();
    if (requestedSponsors.size() > maxSponsors) {
      throw new ResponseStatusException(
          HttpStatus.UNPROCESSABLE_CONTENT,
          String.format("At most %d sponsor rows are allowed.", maxSponsors));
    }

    String actorId = resolveActorId(jwt);

    List<BlockSubmitterEntity> existingSubmitters =
        submitterRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(blockId);
    if (!existingSubmitters.isEmpty()) {
      existingSubmitters.forEach(s -> s.setDeleted(true));
      submitterRepository.saveAll(existingSubmitters);
    }

    List<BlockSponsorEntity> existingSponsors =
        sponsorRepository.findByBlockIdAndDeletedFalseOrderByIdAsc(blockId);
    if (!existingSponsors.isEmpty()) {
      existingSponsors.forEach(s -> s.setDeleted(true));
      sponsorRepository.saveAll(existingSponsors);
    }

    BlockSubmitterEntity savedSubmitter =
        submitterRepository.save(toSubmitterEntity(blockId, actorId, request.submitter()));

    List<BlockSponsorEntity> savedSponsors = new ArrayList<>(requestedSponsors.size());
    for (EndorsementPersonDto sponsorDto : requestedSponsors) {
      savedSponsors.add(sponsorRepository.save(toSponsorEntity(blockId, actorId, sponsorDto)));
    }

    Long updatedRevision = accessSupport.bumpBlockRevision(block);

    EndorsementPersonDto submitterDto = toPersonDto(savedSubmitter);
    List<EndorsementPersonDto> sponsorDtos =
        savedSponsors.stream().map(BlockEndorsementService::toPersonDto).toList();
    boolean endorsementLetterRequired = isEndorsementLetterRequired(submitterDto, sponsorDtos);

    log.info(
        "Updated endorsement for block {} (sponsors={}, endorsementLetterRequired={})",
        blockId,
        sponsorDtos.size(),
        endorsementLetterRequired);

    return new BlockEndorsementResult(
        new BlockEndorsementResponse(submitterDto, sponsorDtos, endorsementLetterRequired),
        updatedRevision);
  }

  /**
   * Computes whether an endorsement letter is required: {@code true} when any sponsor differs from
   * the submitter on first name, last name, email, or licence number (trimmed, case-insensitive).
   */
  static boolean isEndorsementLetterRequired(
      EndorsementPersonDto submitter, List<EndorsementPersonDto> sponsors) {
    if (submitter == null || sponsors == null || sponsors.isEmpty()) {
      return false;
    }
    return sponsors.stream().anyMatch(sponsor -> differsFromSubmitter(submitter, sponsor));
  }

  private static boolean differsFromSubmitter(
      EndorsementPersonDto submitter, EndorsementPersonDto sponsor) {
    return !normalizeCompare(submitter.firstName()).equals(normalizeCompare(sponsor.firstName()))
        || !normalizeCompare(submitter.lastName()).equals(normalizeCompare(sponsor.lastName()))
        || !normalizeCompare(submitter.email()).equals(normalizeCompare(sponsor.email()))
        || !normalizeCompare(submitter.licenceNo()).equals(normalizeCompare(sponsor.licenceNo()));
  }

  private static String normalizeCompare(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }

  private static String resolveActorId(Jwt jwt) {
    if (jwt == null) {
      return DEFAULT_ACTOR_ID;
    }
    String userId =
        StringUtils.firstNonBlank(JwtPrincipalUtil.getUserId(jwt), jwt.getSubject());
    return StringUtils.isNotBlank(userId) ? StringUtils.left(userId, 128) : DEFAULT_ACTOR_ID;
  }

  private static BlockSubmitterEntity toSubmitterEntity(
      Long blockId, String actorId, EndorsementPersonDto dto) {
    BlockSubmitterEntity entity = new BlockSubmitterEntity();
    entity.setBlockId(blockId);
    entity.setSubmitterId(actorId);
    String firstName = trimToNull(dto.firstName());
    String lastName = trimToNull(dto.lastName());
    entity.setFirstName(firstName);
    entity.setLastName(lastName);
    entity.setSubmitterName(buildDisplayName(firstName, lastName));
    entity.setDesignation(trimToNull(dto.designation()));
    entity.setLicenceNo(trimToNull(dto.licenceNo()));
    entity.setEmail(trimToNull(dto.email()));
    entity.setPhone(trimToNull(dto.phone()));
    return entity;
  }

  private static BlockSponsorEntity toSponsorEntity(
      Long blockId, String actorId, EndorsementPersonDto dto) {
    BlockSponsorEntity entity = new BlockSponsorEntity();
    entity.setBlockId(blockId);
    String sponsorKey =
        StringUtils.firstNonBlank(trimToNull(dto.licenceNo()), trimToNull(dto.email()), actorId);
    entity.setSponsorId(StringUtils.left(sponsorKey, 128));
    String firstName = trimToNull(dto.firstName());
    String lastName = trimToNull(dto.lastName());
    entity.setFirstName(firstName);
    entity.setLastName(lastName);
    entity.setSponsorName(buildDisplayName(firstName, lastName));
    entity.setDesignation(trimToNull(dto.designation()));
    entity.setLicenceNo(trimToNull(dto.licenceNo()));
    entity.setEmail(trimToNull(dto.email()));
    entity.setPhone(trimToNull(dto.phone()));
    return entity;
  }

  private static EndorsementPersonDto toPersonDto(BlockSubmitterEntity entity) {
    return new EndorsementPersonDto(
        entity.getFirstName(),
        entity.getLastName(),
        entity.getDesignation(),
        entity.getLicenceNo(),
        entity.getEmail(),
        entity.getPhone());
  }

  private static EndorsementPersonDto toPersonDto(BlockSponsorEntity entity) {
    return new EndorsementPersonDto(
        entity.getFirstName(),
        entity.getLastName(),
        entity.getDesignation(),
        entity.getLicenceNo(),
        entity.getEmail(),
        entity.getPhone());
  }

  private static String trimToNull(String value) {
    return StringUtils.trimToNull(value);
  }

  private static String buildDisplayName(String firstName, String lastName) {
    return StringUtils.left(
        (StringUtils.defaultString(firstName) + " " + StringUtils.defaultString(lastName)).trim(),
        255);
  }
}
