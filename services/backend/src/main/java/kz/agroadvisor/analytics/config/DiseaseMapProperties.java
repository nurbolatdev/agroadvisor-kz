package kz.agroadvisor.analytics.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Thresholds of the disease map. The same absolute numbers apply to every period: they count distinct farmers per
 * window, which does not grow linearly with the window length.
 *
 * @param minCases       k: a cell with fewer farmers is hidden, so that 0 and 1-2 look the same
 * @param mediumCases    farmers per window for the {@code medium} level (and the lowest count of an outbreak)
 * @param highCases      farmers per window for the {@code high} level
 * @param outbreakGrowth how many times the previous window the current one must reach to count as an outbreak
 * @param alerts         settings of the background outbreak alerts
 */
@Validated
@ConfigurationProperties("app.disease-map")
public record DiseaseMapProperties(
        @DefaultValue("3") int minCases,
        @DefaultValue("5") int mediumCases,
        @DefaultValue("10") int highCases,
        @DefaultValue("2.0") double outbreakGrowth,
        @DefaultValue Alerts alerts) {

    public DiseaseMapProperties {
        if (minCases < 1) {
            throw new IllegalArgumentException("app.disease-map.min-cases must be at least 1");
        }
        if (mediumCases < minCases || highCases < mediumCases) {
            throw new IllegalArgumentException(
                    "app.disease-map thresholds must satisfy min-cases <= medium-cases <= high-cases");
        }
        if (!(outbreakGrowth > 1)) {
            throw new IllegalArgumentException("app.disease-map.outbreak-growth must be greater than 1");
        }
        // A previous window below min-cases is hidden and counts as any small number; with a smaller medium-cases an
        // outbreak could be flagged at less than the growth limit
        if (mediumCases < outbreakGrowth * (minCases - 1)) {
            throw new IllegalArgumentException(
                    "app.disease-map.medium-cases must be at least outbreak-growth times (min-cases - 1)");
        }
        if (alerts == null) {
            alerts = new Alerts(true, Alerts.DEFAULT_CRON, Alerts.DEFAULT_COOLDOWN);
        }
    }

    /** The shipped defaults, for code that is built without the Spring binder. */
    public static DiseaseMapProperties defaults() {
        return new DiseaseMapProperties(3, 5, 10, 2.0, null);
    }

    /**
     * @param enabled  whether the hourly job runs
     * @param cron     schedule of the job
     * @param cooldown the least time between two alerts for the same region and disease
     */
    public record Alerts(
            @DefaultValue("true") boolean enabled,
            @DefaultValue(DEFAULT_CRON) String cron,
            @DefaultValue(DEFAULT_COOLDOWN_TEXT) Duration cooldown) {

        static final String DEFAULT_CRON = "0 15 * * * *";
        static final String DEFAULT_COOLDOWN_TEXT = "PT72H";
        static final Duration DEFAULT_COOLDOWN = Duration.ofHours(72);

        public Alerts {
            if (cron == null || cron.isBlank()) {
                throw new IllegalArgumentException("app.disease-map.alerts.cron must not be blank");
            }
            if (cooldown == null || cooldown.isNegative() || cooldown.isZero()) {
                throw new IllegalArgumentException("app.disease-map.alerts.cooldown must be positive");
            }
            // The windows of the job end on the hour, so a part of an hour would be counted as a whole one
            if (cooldown.compareTo(Duration.ofHours(1)) < 0 || cooldown.toNanos() % Duration.ofHours(1).toNanos() != 0) {
                throw new IllegalArgumentException(
                        "app.disease-map.alerts.cooldown must be a whole number of hours, at least 1");
            }
        }
    }
}
