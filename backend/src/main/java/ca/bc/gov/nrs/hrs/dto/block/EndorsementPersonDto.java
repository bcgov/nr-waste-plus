package ca.bc.gov.nrs.hrs.dto.block;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Submitter or sponsor contact details for block endorsement requests and responses.
 *
 * @param firstName person's first name
 * @param lastName person's last name
 * @param designation professional designation (e.g. RPF, RFT)
 * @param licenceNo professional forester licence number
 * @param email contact email address
 * @param phone contact phone number
 */
public record EndorsementPersonDto(
    @NotBlank(message = "firstName is required")
        @Size(max = 128, message = "firstName must not exceed 128 characters")
        String firstName,
    @NotBlank(message = "lastName is required")
        @Size(max = 128, message = "lastName must not exceed 128 characters")
        String lastName,
    @Size(max = 128, message = "designation must not exceed 128 characters") String designation,
    @Size(max = 128, message = "licenceNo must not exceed 128 characters") String licenceNo,
    @Email(message = "email must be a valid email address")
        @Size(max = 320, message = "email must not exceed 320 characters")
        String email,
    @Size(max = 64, message = "phone must not exceed 64 characters") String phone) {}
