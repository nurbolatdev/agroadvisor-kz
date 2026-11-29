package kz.agroadvisor.analytics.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import kz.agroadvisor.access.service.FeatureAccessService;
import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.Alert;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.NewAlert;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.CaseCount;
import kz.agroadvisor.notifications.model.NotificationType;
import kz.agroadvisor.notifications.service.NotificationService;
import kz.agroadvisor.notifications.service.NotificationService.Refs;

/**
 * Hourly search for outbreaks: a disease whose farmers in a region doubled against the previous week (the rule of
 * {@link DiseaseRisk#outbreak}, judged per disease) gets one alert, and the farmers it concerns get a notification.
 * The counts are read in one transaction under an advisory lock, so a second instance leaves at once; each alert with
 * its notifications is written in its own transaction, so a failed one does not stop the others, and the cooldown
 * makes the next run safe to repeat.
 */
@Component
@ConditionalOnProperty(prefix = "app.disease-map.alerts", name = "enabled", havingValue = "true",
        matchIfMissing = true)
public class DiseaseAlertJob {

    private static final Logger log = LoggerFactory.getLogger(DiseaseAlertJob.class);

    static final String FEATURE = "disease_map";
    /** A farmer gets at most one outbreak notification in this time, whatever the number of alerts. */
    static final Duration NOTIFICATION_INTERVAL = Duration.ofHours(24);
    public static final String CREATED = "disease_alerts.created";
    public static final String NOTIFICATIONS = "disease_alerts.notifications";
    public static final String SKIPPED_COOLDOWN = "disease_alerts.skipped_cooldown";
    public static final String FAILED = "disease_alerts.failed";

    /** What one run did; {@code ran} is {@code false} when another instance held the lock. */
    public record Summary(boolean ran, int created, int notifications, int skippedCooldown, int failed) {

        static final Summary NOT_RUN = new Summary(false, 0, 0, 0, 0);
    }

    private record Key(long regionId, String diseaseCode) {
    }

    private final DiseaseMapRepository counts;
    private final DiseaseAlertRepository alerts;
    private final NotificationService notifications;
    private final FeatureAccessService access;
    private final TransactionTemplate tx;
    private final TransactionTemplate candidate;
    private final DiseaseMapProperties properties;
    private final DiseaseRisk risk;
    private final MeterRegistry meters;
    private final Clock clock;

    public DiseaseAlertJob(DiseaseMapRepository counts, DiseaseAlertRepository alerts,
            NotificationService notifications, FeatureAccessService access, TransactionTemplate tx,
            DiseaseMapProperties properties, MeterRegistry meters, Clock clock) {
        this.counts = counts;
        this.alerts = alerts;
        this.notifications = notifications;
        this.access = access;
        // One snapshot for both week counts, as the map reads them
        this.tx = new TransactionTemplate(tx.getTransactionManager(), tx);
        this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        // The JPA transaction manager has no savepoints (PROPAGATION_NESTED is refused), and a failure inside a
        // participating transaction dooms the whole outer one. So a candidate is its own short transaction: the run
        // transaction keeps the lock and the snapshot, and its failure leaves the run alone
        this.candidate = new TransactionTemplate(tx.getTransactionManager());
        this.candidate.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.properties = properties;
        this.risk = new DiseaseRisk(properties);
        this.meters = meters;
        this.clock = clock;
    }

    @Scheduled(cron = "${app.disease-map.alerts.cron:0 15 * * * *}", zone = "Asia/Almaty")
    void scheduled() {
        run(clock.instant());
    }

    /** Never throws, so the scheduler keeps the job; a failed run is rolled back and logged. */
    public Summary run(Instant now) {
        Summary summary;
        try {
            summary = tx.execute(status -> runLocked(now));
        } catch (RuntimeException e) {
            log.error("Disease alert run failed", e);
            meters.counter(FAILED).increment();
            return Summary.NOT_RUN;
        }
        if (summary == null || !summary.ran()) {
            return Summary.NOT_RUN;
        }
        meters.counter(CREATED).increment(summary.created());
        meters.counter(NOTIFICATIONS).increment(summary.notifications());
        meters.counter(SKIPPED_COOLDOWN).increment(summary.skippedCooldown());
        meters.counter(FAILED).increment(summary.failed());
        log.info("Disease alerts: {} created, {} notifications, {} skipped by cooldown, {} failed",
                summary.created(), summary.notifications(), summary.skippedCooldown(), summary.failed());
        return summary;
    }

    private Summary runLocked(Instant now) {
        if (!alerts.tryLock()) {
            return Summary.NOT_RUN;
        }
        DiseaseMapWindow window = DiseaseMapPeriod.D7.window(now);
        Map<Key, Integer> previous = new HashMap<>();
        for (CaseCount row : counts.counts(window.previousFrom(), window.from(), null, null)) {
            if (row.diseaseCode() != null) {
                previous.put(new Key(row.regionId(), row.diseaseCode()), row.farmers());
            }
        }
        // Both ends come from the hour-aligned window, so the cooldown is a whole number of hours of windows
        Instant cooldownStart = window.to().minus(properties.alerts().cooldown());
        Instant notifiedSince = now.minus(NOTIFICATION_INTERVAL);
        int created = 0;
        int sent = 0;
        int skipped = 0;
        int failed = 0;
        for (CaseCount row : counts.counts(window.from(), window.to(), null, null)) {
            if (row.diseaseCode() == null) {
                continue;
            }
            int before = previous.getOrDefault(new Key(row.regionId(), row.diseaseCode()), 0);
            if (!risk.outbreak(row.farmers(), before)) {
                continue;
            }
            if (alerts.existsSince(row.regionId(), row.diseaseCode(), cooldownStart)
                    || repeatsLastAlert(row, window)) {
                skipped++;
                continue;
            }
            String crop = alerts.cropOf(row.diseaseCode()).orElse(null);
            if (crop == null) {
                continue;
            }
            try {
                // The alert and its notifications of this candidate are committed together or not at all
                Integer notified = candidate.execute(status -> {
                    Alert alert = alerts.insert(new NewAlert(row.regionId(), row.diseaseCode(), crop,
                            row.farmers(), row.confirmedFarmers(), before, window.from(), window.to()));
                    return warn(row.regionId(), crop, alert.id(), notifiedSince);
                });
                created++;
                sent += notified == null ? 0 : notified;
            } catch (RuntimeException e) {
                log.error("Disease alert for region {} and disease {} failed", row.regionId(), row.diseaseCode(),
                        e);
                failed++;
            }
        }
        return new Summary(true, created, sent, skipped, failed);
    }

    /**
     * Whether the outbreak is the one the latest alert of the pair already announced: that alert's window overlaps
     * this one, and the farmers did not grow by at least {@code min-cases} since.
     */
    private boolean repeatsLastAlert(CaseCount row, DiseaseMapWindow window) {
        return alerts.latest(row.regionId(), row.diseaseCode())
                .filter(last -> last.windowEnd().isAfter(window.from()))
                .filter(last -> row.farmers() < last.cases() + properties.minCases())
                .isPresent();
    }

    private int warn(long regionId, String crop, UUID alertId, Instant notifiedSince) {
        List<UUID> recipients = alerts.recipients(regionId, crop, notifiedSince);
        int sent = 0;
        for (UUID user : recipients) {
            if (access.isAllowed(user, FEATURE)) {
                notifications.notify(user, NotificationType.DISEASE_OUTBREAK, Refs.alert(alertId));
                sent++;
            }
        }
        return sent;
    }
}
