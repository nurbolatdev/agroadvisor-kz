package kz.agroadvisor.analytics.service;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.AlertRow;
import kz.agroadvisor.common.ratelimit.RateLimiter;
import kz.agroadvisor.common.web.ApiException;

/**
 * Outbreak alerts for the farmer: the alerts of the regions the farmer is tied to (profile and fields) from the
 * last 7 days, and one alert by id (the target of the notification). Every ask counts against the same limit as
 * the map. The previous count is never shown; the growth follows the privacy rules of the map.
 */
@Service
public class DiseaseAlertService {

    static final int LIST_LIMIT = 20;

    private final DiseaseAlertRepository alerts;
    private final RateLimiter limiter;
    private final DiseaseRisk risk;
    private final Clock clock;

    public DiseaseAlertService(DiseaseAlertRepository alerts, RateLimiter limiter, DiseaseMapProperties properties,
                               Clock clock) {
        this.alerts = alerts;
        this.limiter = limiter;
        this.risk = new DiseaseRisk(properties);
        this.clock = clock;
    }

    /** An outbreak alert; the counts are those of the window the job saw. */
    @Schema(name = "DiseaseAlertView")
    public record AlertView(
            @Schema(requiredMode = REQUIRED) UUID id,
            @Schema(requiredMode = REQUIRED) long regionId,
            @Schema(requiredMode = REQUIRED) String regionName,
            @Schema(requiredMode = REQUIRED) String diseaseCode,
            @Schema(requiredMode = REQUIRED) String diseaseName,
            @Schema(requiredMode = REQUIRED) String cropCode,
            @Schema(description = "Farmers with the disease in the window", requiredMode = REQUIRED) int cases,
            @Schema(description = "Of them, farmers whose diagnosis an expert confirmed or corrected; null while "
                    + "fewer than minCases", nullable = true) Integer confirmedCases,
            @Schema(description = "Cases over the cases of the previous window; null while the previous window "
                    + "had fewer farmers than minCases", nullable = true) Double growth,
            @Schema(description = "Start of the counted window, inclusive", requiredMode = REQUIRED)
            Instant windowStart,
            @Schema(description = "End of the counted window, exclusive", requiredMode = REQUIRED)
            Instant windowEnd,
            @Schema(requiredMode = REQUIRED) Instant createdAt) {
    }

    /** Alerts of the last 7 days in the regions of the farmer's profile and fields, newest first, up to 20. */
    public List<AlertView> mine(UUID user, String lang) {
        limit(user);
        Set<Long> regions = alerts.regionsOf(user);
        Instant since = DiseaseMapPeriod.D7.window(clock.instant()).from();
        return alerts.recentFor(regions, since, lang, LIST_LIMIT).stream().map(this::view).toList();
    }

    /** One alert; it holds counts of the platform only, so any user with the feature may open it. */
    public AlertView get(UUID user, UUID id, String lang) {
        limit(user);
        return alerts.find(id, lang).map(this::view).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,
                DiseaseMapErrors.ALERT_NOT_FOUND, "Alert not found"));
    }

    private void limit(UUID user) {
        limiter.check("disease-map", user.toString(), DiseaseMapService.REQUESTS_PER_MINUTE, Duration.ofMinutes(1));
    }

    private AlertView view(AlertRow row) {
        DiseaseRisk.Cell cell = risk.assess(row.cases(), row.confirmedCases(), row.previousCases());
        // A cell below the limit cannot be an alert; if the limit was raised since, no small count is shown
        int cases = cell.visible() ? cell.cases() : 0;
        return new AlertView(row.id(), row.regionId(), row.regionName(), row.diseaseCode(), row.diseaseName(),
                row.cropCode(), cases, cell.confirmed(), cell.growth(), row.windowStart(), row.windowEnd(),
                row.createdAt());
    }
}
