package kz.agroadvisor.analytics.service;

import java.math.BigDecimal;
import java.math.RoundingMode;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;

/**
 * Turns farmer counts of one map cell into a risk level and applies the privacy rules.
 *
 * <p>A cell below {@code min-cases} is hidden completely: no numbers, no level, no outbreak, so a count of 0 and of
 * 1-2 cannot be told apart. The growth against the previous window is shown only when that window was itself at
 * least {@code min-cases}; otherwise the ratio would reveal a small previous count.
 */
public final class DiseaseRisk {

    /** Risk level of a cell. */
    public enum Level { NONE, LOW, MEDIUM, HIGH }

    /**
     * Assessment of one cell; the numbers are {@code null} when the cell is hidden.
     *
     * @param growth current over previous count with one decimal, only when the previous count is not hidden
     */
    public record Cell(boolean visible, Integer cases, Integer confirmed, Double growth, boolean outbreak,
                       Level level) {
    }

    private static final Cell HIDDEN = new Cell(false, null, null, null, false, Level.NONE);

    private final DiseaseMapProperties properties;

    public DiseaseRisk(DiseaseMapProperties properties) {
        this.properties = properties;
    }

    public Cell assess(int cases, int confirmed, int previous) {
        if (cases < properties.minCases()) {
            return HIDDEN;
        }
        boolean outbreak = outbreak(cases, previous);
        Level level;
        if (outbreak || cases >= properties.highCases()) {
            level = Level.HIGH;
        } else if (cases >= properties.mediumCases()) {
            level = Level.MEDIUM;
        } else {
            level = Level.LOW;
        }
        Double growth = previous >= properties.minCases()
                ? BigDecimal.valueOf((double) cases / previous).setScale(1, RoundingMode.HALF_UP).doubleValue()
                : null;
        return new Cell(true, cases, confirmed, growth, outbreak, level);
    }

    /** An outbreak: at least {@code medium-cases} farmers and at least {@code outbreak-growth} times the previous window. */
    public boolean outbreak(int cases, int previous) {
        if (cases < properties.mediumCases()) {
            return false;
        }
        return previous == 0 || cases >= properties.outbreakGrowth() * previous;
    }
}
