package kz.agroadvisor.analytics.service;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Periods of the disease map. A window ends at the start of an hour (UTC) so that every request within the hour
 * counts the same diagnoses and shares one cache entry; the diagnoses of the current hour are not in it yet.
 */
public enum DiseaseMapPeriod {
    D7("7d", Duration.ofDays(7)),
    D30("30d", Duration.ofDays(30));

    private final String code;
    private final Duration length;

    DiseaseMapPeriod(String code, Duration length) {
        this.code = code;
        this.length = length;
    }

    public String code() {
        return code;
    }

    public static DiseaseMapPeriod parse(String code) {
        for (DiseaseMapPeriod p : values()) {
            if (p.code.equals(code)) {
                return p;
            }
        }
        throw new IllegalArgumentException("period must be 7d or 30d");
    }

    /** The windows that end at the start of the hour {@code now} falls in. */
    public DiseaseMapWindow window(Instant now) {
        return windowEndingAt(now.truncatedTo(ChronoUnit.HOURS));
    }

    /** The windows that end at {@code to}, which is taken as given (it is already the start of an hour). */
    public DiseaseMapWindow windowEndingAt(Instant to) {
        Instant from = to.minus(length);
        return new DiseaseMapWindow(from.minus(length), from, to);
    }
}
