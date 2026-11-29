package kz.agroadvisor.analytics.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import kz.agroadvisor.TestcontainersConfiguration;
import kz.agroadvisor.access.service.FeatureAccessService;
import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository;
import kz.agroadvisor.notifications.service.NotificationService;

/**
 * The job against the real database. It is built by hand (the scheduled one is off in tests) with its own meter
 * registry and runs at a fixed moment in the past, so it sees only the rows of its own test and creates no alerts
 * for the regions of other tests; every test also reads its own region only.
 */
@SpringBootTest
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class DiseaseAlertJobTest {

    private static final String BLIGHT = "potato__late_blight";

    @Autowired
    private DiseaseMapRepository counts;
    @Autowired
    private DiseaseAlertRepository alerts;
    @Autowired
    private NotificationService notifications;
    @Autowired
    private FeatureAccessService access;
    @Autowired
    private TransactionTemplate tx;
    @Autowired
    private DiseaseMapProperties properties;
    @Autowired
    private JdbcTemplate jdbc;

    private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
    private final List<UUID> users = new ArrayList<>();
    // A moment long ago, in the middle of an hour: the run sees only the rows of this test, whatever other tests
    // left in the shared database, and the hour boundary of the real clock does not matter
    private final Instant now = Instant.parse("2002-06-10T10:20:30Z");
    private final Instant hour = now.truncatedTo(ChronoUnit.HOURS);
    private long region;
    private DiseaseAlertJob job;

    @BeforeEach
    void setUp() {
        region = jdbc.queryForObject("""
                INSERT INTO regions (code, names)
                VALUES (?, '{"ru": "r", "kk": "r", "en": "r"}') RETURNING id""", Long.class,
                "dj-" + UUID.randomUUID());
        job = new DiseaseAlertJob(counts, alerts, notifications, access, tx, properties, meters,
                Clock.fixed(now, ZoneOffset.UTC));
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM disease_alerts WHERE region_id = ?", region);
        users.forEach(u -> jdbc.update("DELETE FROM users WHERE id = ?", u));
        jdbc.update("DELETE FROM regions WHERE id = ?", region);
    }

    @Test
    void fiveFarmersAgainstNoneWarnExactlyTheFarmersItConcerns() {
        List<UUID> farmers = farmersWithDiagnoses(5, hour.minus(Duration.ofDays(1)));
        farmers.forEach(f -> field(f, "potato"));
        field(farmer("active"), "corn");
        field(farmer("blocked"), "potato");

        DiseaseAlertJob.Summary summary = job.run(now);

        assertThat(summary.ran()).isTrue();
        assertThat(alertIds()).hasSize(1);
        UUID alert = alertIds().get(0);
        assertThat(jdbc.queryForList("SELECT recipient_id FROM notifications WHERE alert_id = ?", UUID.class,
                alert)).containsExactlyInAnyOrderElementsOf(farmers);
        assertThat(jdbc.queryForObject("SELECT type FROM notifications WHERE alert_id = ? LIMIT 1", String.class,
                alert)).isEqualTo("disease_outbreak");
        assertThat(meters.counter(DiseaseAlertJob.CREATED).count()).isEqualTo(1);
        assertThat(meters.counter(DiseaseAlertJob.NOTIFICATIONS).count()).isEqualTo(5);
        DiseaseMapWindow window = DiseaseMapPeriod.D7.window(now);
        assertThat(window.to()).isEqualTo(hour);
        assertThat(jdbc.queryForObject("SELECT window_start FROM disease_alerts WHERE id = ?", Timestamp.class,
                alert).toInstant()).isEqualTo(window.from());
        assertThat(jdbc.queryForObject("SELECT window_end FROM disease_alerts WHERE id = ?", Timestamp.class,
                alert).toInstant()).isEqualTo(hour);
        assertThat(jdbc.queryForObject("SELECT cases FROM disease_alerts WHERE id = ?", Integer.class, alert))
                .isEqualTo(5);
    }

    @Test
    void aDiagnosisOfTheCurrentHourIsNotCounted() {
        farmersWithDiagnoses(4, hour.minus(Duration.ofDays(1)));
        diagnosis(farmer("active"), hour.plusSeconds(1));

        job.run(now);

        assertThat(alertIds()).isEmpty();
    }

    @Test
    void fourFarmersAreNotAnOutbreak() {
        farmersWithDiagnoses(4, hour.minus(Duration.ofDays(1)));

        job.run(now);

        assertThat(alertIds()).isEmpty();
        assertThat(meters.counter(DiseaseAlertJob.CREATED).count()).isZero();
    }

    @Test
    void sixAgainstFourIsNotTwiceAsMany() {
        farmersWithDiagnoses(6, hour.minus(Duration.ofDays(1)));
        farmersWithDiagnoses(4, hour.minus(Duration.ofDays(10)));

        job.run(now);

        assertThat(alertIds()).isEmpty();
    }

    @Test
    void theCooldownIsExactlySeventyTwoHoursOfWindows() {
        // The diagnoses stay inside the 7-day window of every run below
        farmersWithDiagnoses(5, hour.minus(Duration.ofHours(1)));

        job.run(now);
        DiseaseAlertJob.Summary next = job.run(now.plus(Duration.ofHours(1)));

        assertThat(next.created()).isZero();
        assertThat(alertIds()).hasSize(1);
        assertThat(meters.counter(DiseaseAlertJob.SKIPPED_COOLDOWN).count()).isEqualTo(1);

        DiseaseAlertJob.Summary before = job.run(now.plus(Duration.ofHours(71)));

        assertThat(before.created()).isZero();
        assertThat(alertIds()).hasSize(1);

        DiseaseAlertJob.Summary after = job.run(now.plus(Duration.ofHours(72)));

        assertThat(after.created()).isEqualTo(1);
        assertThat(alertIds()).hasSize(2);
        assertThat(meters.counter(DiseaseAlertJob.CREATED).count()).isEqualTo(2);
    }

    @Test
    void aFailedRunIsCountedAndLeavesNothingBehind() {
        farmersWithDiagnoses(5, hour.minus(Duration.ofDays(1))).forEach(f -> field(f, "potato"));
        NotificationService failing = mock(NotificationService.class);
        doThrow(new IllegalStateException("boom")).when(failing).notify(any(), any(), any());
        DiseaseAlertJob broken = new DiseaseAlertJob(counts, alerts, failing, access, tx, properties, meters,
                Clock.fixed(now, ZoneOffset.UTC));

        DiseaseAlertJob.Summary summary = broken.run(now);

        assertThat(summary.ran()).isFalse();
        assertThat(meters.counter(DiseaseAlertJob.FAILED).count()).isEqualTo(1);
        assertThat(alertIds()).isEmpty();
    }

    @Test
    void aHeldLockMakesTheRunDoNothing() throws Exception {
        farmersWithDiagnoses(5, hour.minus(Duration.ofDays(1)));
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CompletableFuture<Void> holder = CompletableFuture.runAsync(() -> tx.executeWithoutResult(status -> {
            assertThat(alerts.tryLock()).isTrue();
            locked.countDown();
            await(release);
        }));
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
        try {
            DiseaseAlertJob.Summary summary = job.run(now);

            assertThat(summary.ran()).isFalse();
        } finally {
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
        }
        assertThat(alertIds()).isEmpty();
        assertThat(meters.counter(DiseaseAlertJob.CREATED).count()).isZero();
        assertThat(meters.counter(DiseaseAlertJob.NOTIFICATIONS).count()).isZero();
    }

    private List<UUID> alertIds() {
        return jdbc.queryForList("SELECT id FROM disease_alerts WHERE region_id = ? ORDER BY created_at", UUID.class,
                region);
    }

    private List<UUID> farmersWithDiagnoses(int n, Instant at) {
        List<UUID> farmers = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            UUID farmer = farmer("active");
            diagnosis(farmer, at);
            farmers.add(farmer);
        }
        return farmers;
    }

    private UUID farmer(String status) {
        UUID id = jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, status, region_id)
                VALUES (?, 'x', 'Alert job test', ?, ?) RETURNING id""", UUID.class,
                "dj-" + UUID.randomUUID() + "@example.org", status, region);
        jdbc.update("INSERT INTO user_roles (user_id, role_code) VALUES (?, 'farmer')", id);
        users.add(id);
        return id;
    }

    private void field(UUID owner, String crop) {
        jdbc.update("""
                INSERT INTO fields (owner_id, name, crop_code, area_ha, area_unit, region_id)
                VALUES (?, 'Field', ?, 1, 'ha', ?)""", owner, crop, region);
    }

    private void diagnosis(UUID user, Instant at) {
        jdbc.update("""
                INSERT INTO diagnoses (user_id, crop_code, photo_key, status, top1_code, top1_confidence,
                                       model_version, classes_version, region_id, created_at)
                VALUES (?, 'potato', ?, 'ok', ?, 0.9, 'test', 1, ?, ?)""", user,
                "test-alert-job/" + UUID.randomUUID(), BLIGHT, region, Timestamp.from(at));
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
