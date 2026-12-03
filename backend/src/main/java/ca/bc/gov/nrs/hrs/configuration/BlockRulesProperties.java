package ca.bc.gov.nrs.hrs.configuration;

import jakarta.validation.constraints.Min;
import java.util.Map;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

/**
 * Configuration properties for block-creation rules keyed by sampling code.
 *
 * <p>Bound from {@code ca.bc.gov.nrs.block-rules}. A reporting unit whose sampling code has no
 * entry resolves to no rule, which the frontend reads as "block creation not shipped for this
 * sampling type".
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Validated
@Component
@ConfigurationProperties("ca.bc.gov.nrs.block-rules")
public class BlockRulesProperties {

  /** Sampling-code-keyed block rules; absent codes resolve to no rule. */
  private Map<String, SamplingBlockRule> sampling;

  /** Maximum number of sponsor rows allowed per block endorsement. */
  @Min(0)
  private int maxSponsors = 5;

  /**
   * Convenience constructor for tests specifying only sampling rules.
   *
   * @param sampling sampling-code-keyed block rules
   */
  public BlockRulesProperties(Map<String, SamplingBlockRule> sampling) {
    this.sampling = sampling;
  }

  /**
   * Rule for a single sampling type.
   *
   * @param maxBlocks the maximum number of blocks allowed
   * @param blockType the block type to create, e.g. {@code DISTRICT_AVERAGE}
   */
  public record SamplingBlockRule(int maxBlocks, String blockType) {}
}
