package ca.bc.gov.nrs.hrs.controller;

import ca.bc.gov.nrs.hrs.dto.block.AttachmentDownloadResponse;
import ca.bc.gov.nrs.hrs.dto.block.AttachmentFinalizeResponse;
import ca.bc.gov.nrs.hrs.dto.block.AttachmentIntentRequest;
import ca.bc.gov.nrs.hrs.dto.block.AttachmentIntentResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAttachmentListResponse;
import ca.bc.gov.nrs.hrs.dto.block.BlockAttachmentListResult;
import ca.bc.gov.nrs.hrs.security.ResourceScopeGuard;
import ca.bc.gov.nrs.hrs.service.block.AttachmentService;
import ca.bc.gov.nrs.hrs.util.ConditionalRequestSupport;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Endpoints for the attachment upload lifecycle
 * (list / attempt / presigned PUT / finalize / download / delete).
 */
@RestController
@RequestMapping("/api/reporting-units/{reportingUnitId}/{blockId}/attachments")
@RequiredArgsConstructor
public class AttachmentController {

  private final AttachmentService attachmentService;
  private final ResourceScopeGuard resourceScopeGuard;

  /**
   * Lists all non-deleted, non-uploading attachments for a submission block ordered by upload
   * timestamp ascending.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting unit
   * @param blockId the owning submission block
   * @return {@code 200 OK} with the attachment list and current block {@code ETag} header
   */
  @GetMapping
  public ResponseEntity<BlockAttachmentListResponse> listAttachments(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId) {
    resourceScopeGuard.verify(jwt, reportingUnitId);
    BlockAttachmentListResult result =
        attachmentService.listWithRevision(jwt, reportingUnitId, blockId);
    var builder = ResponseEntity.ok();
    if (result.blockRevision() != null) {
      builder.header(
          HttpHeaders.ETAG, ConditionalRequestSupport.eTagOf(result.blockRevision()));
    }
    return builder.body(result.response());
  }

  /**
   * Registers an upload attempt and returns a short-lived presigned PUT URL.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting unit
   * @param blockId the owning submission block
   * @param request the document metadata supplied by the client
   * @return {@code 201 Created} with the attachment id, object key and presigned upload URL
   */
  @PostMapping("/attempt")
  public ResponseEntity<AttachmentIntentResponse> createAttempt(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @Valid @RequestBody AttachmentIntentRequest request) {
    resourceScopeGuard.verify(jwt, reportingUnitId);
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(attachmentService.createAttempt(jwt, reportingUnitId, blockId, request));
  }

  /**
   * Finalizes a previously registered upload intent after the client has completed the direct PUT.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting unit
   * @param blockId the owning submission block
   * @param attachmentId the intent to finalize
   * @return {@code 200 OK} with the finalized attachment metadata
   */
  @PostMapping("/{attachmentId}/finalize")
  public ResponseEntity<AttachmentFinalizeResponse> finalizeAttachment(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @PathVariable Long attachmentId) {
    resourceScopeGuard.verify(jwt, reportingUnitId);
    return ResponseEntity.ok(
        attachmentService.finalizeAttachment(jwt, reportingUnitId, blockId, attachmentId));
  }

  /**
   * Retrieves a short-lived presigned download URL for a finalized, clean attachment.
   *
   * <p>Enforces quarantine gating: requests for quarantined, unfinalized, or unverified
   * attachments are rejected.
   *
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting unit
   * @param blockId the owning submission block
   * @param attachmentId the attachment identifier
   * @return {@code 200 OK} with the presigned download URL and metadata
   */
  @GetMapping("/{attachmentId}/download")
  public ResponseEntity<AttachmentDownloadResponse> getDownloadUrl(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @PathVariable Long attachmentId) {
    resourceScopeGuard.verify(jwt, reportingUnitId);
    return ResponseEntity.ok(
        attachmentService.getDownloadUrl(jwt, reportingUnitId, blockId, attachmentId));
  }

  /**
   * Soft-deletes an attachment belonging to a submission block when the block is editable for the
   * caller's role and the supplied {@code If-Match} header matches the block's current revision.
   *
   * @param servletRequest HTTP request carrying the required {@code If-Match} header
   * @param jwt the JWT principal for the authenticated caller
   * @param reportingUnitId the owning reporting unit
   * @param blockId the owning submission block
   * @param attachmentId the attachment identifier to soft-delete
   * @return {@code 204 No Content} when soft-deleted
   */
  @DeleteMapping("/{attachmentId}")
  public ResponseEntity<Void> deleteAttachment(
      HttpServletRequest servletRequest,
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable Long reportingUnitId,
      @PathVariable Long blockId,
      @PathVariable Long attachmentId) {
    try {
      resourceScopeGuard.verify(jwt, reportingUnitId);
    } catch (ResponseStatusException ex) {
      if (ex.getStatusCode() == HttpStatus.FORBIDDEN) {
        ex.getBody().setProperty("code", "EDIT_NOT_ALLOWED");
      }
      throw ex;
    }
    attachmentService.delete(servletRequest, jwt, reportingUnitId, blockId, attachmentId);
    return ResponseEntity.noContent().build();
  }
}
