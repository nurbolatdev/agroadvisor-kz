package kz.agroadvisor.analytics.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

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
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.Alert;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.AlertRow;
import kz.agroadvisor.analytics.repository.DiseaseAlertRepository.NewAlert;

@SpringBootTest
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class DiseaseAlertRepositoryTest {

    private static final String BLIGHT = "potato__late_blight";
    private static final String EARLY = "potato__early_blight";
    private static final Instant START = Instant.parse("2001-03-05T00:00:00Z");

    @Autowired
    private DiseaseAlertRepository repository;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private TransactionTemplate tx;

    private long region;
    private long otherRegion;

    @BeforeEach
    void ownRegions() {
        region = region("da-" + UUID.randomUUID());
        otherRegion = region("da-" + UUID.randomUUID());
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM disease_alerts WHERE region_id IN (?, ?)", region, otherRegion);
        jdbc.update("DELETE FROM regions WHERE id IN (?, ?)", region, otherRegion);
    }

    @Test
    void existsSeesAnAlertYoungerThanTheBoundaryAndNotOlder() {
        Alert alert = insert(region, BLIGHT);

        assertThat(repository.existsSince(region, BLIGHT, alert.createdAt().minusSeconds(60))).isTrue();
        assertThat(repository.existsSince(region, BLIGHT, alert.createdAt().plusSeconds(60))).isFalse();
        assertThat(repository.existsSince(region, EARLY, alert.createdAt().minusSeconds(60))).isFalse();
        assertThat(repository.existsSince(otherRegion, BLIGHT, alert.createdAt().minusSeconds(60))).isFalse();
    }

    @Test
    void insertStoresTheCountsAndTheWindow() {
        Alert alert = insert(region, BLIGHT);

        AlertRow row = repository.find(alert.id(), "en").orElseThrow();

        assertThat(row.id()).isEqualTo(alert.id());
        assertThat(row.regionId()).isEqualTo(region);
        assertThat(row.regionName()).isEqualTo("Region en");
        assertThat(row.diseaseCode()).isEqualTo(BLIGHT);
        assertThat(row.diseaseName()).isNotBlank().isNotEqualTo(BLIGHT);
        assertThat(row.cropCode()).isEqualTo("potato");
        assertThat(row.cases()).isEqualTo(6);
        assertThat(row.confirmedCases()).isEqualTo(2);
        assertThat(row.previousCases()).isEqualTo(1);
        assertThat(row.windowStart()).isEqualTo(START);
        assertThat(row.windowEnd()).isEqualTo(START.plus(Duration.ofDays(7)));
        assertThat(row.createdAt()).isEqualTo(alert.createdAt());
    }

    @Test
    void namesFollowTheLanguage() {
        UUID id = insert(region, BLIGHT).id();

        assertThat(repository.find(id, "ru").orElseThrow().regionName()).isEqualTo("Region ru");
        assertThat(repository.find(id, "kk").orElseThrow().regionName()).isEqualTo("Region kk");
    }

    @Test
    void anUnknownAlertIsEmpty() {
        assertThat(repository.find(UUID.randomUUID(), "en")).isEmpty();
    }

    @Test
    void recentForReturnsOnlyTheAskedRegionsNewestFirstWithinTheLimit() {
        Alert first = insert(region, BLIGHT);
        Alert second = insert(region, EARLY);
        Alert foreign = insert(otherRegion, BLIGHT);
        Instant since = first.createdAt().minusSeconds(60);

        List<AlertRow> both = repository.recentFor(List.of(region), since, "en", 10);
        List<AlertRow> limited = repository.recentFor(List.of(region), since, "en", 1);
        List<AlertRow> two = repository.recentFor(List.of(region, otherRegion), since, "en", 10);

        assertThat(both).extracting(AlertRow::id).containsExactly(second.id(), first.id());
        assertThat(limited).extracting(AlertRow::id).containsExactly(second.id());
        assertThat(two).extracting(AlertRow::id).containsExactly(foreign.id(), second.id(), first.id());
        assertThat(repository.recentFor(List.of(region), second.createdAt().plusSeconds(60), "en", 10)).isEmpty();
        assertThat(repository.recentFor(List.of(), since, "en", 10)).isEmpty();
    }

    @Test
    void theLockIsHeldByOneTransactionAtATime() throws Exception {
        CountDownLatch held = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        AtomicBoolean first = new AtomicBoolean();
        CompletableFuture<Void> holder = CompletableFuture.runAsync(() -> tx.executeWithoutResult(status -> {
            first.set(repository.tryLock());
            held.countDown();
            await(release);
        }));
        try {
            assertThat(held.await(10, TimeUnit.SECONDS)).isTrue();

            Boolean second = tx.execute(status -> repository.tryLock());

            assertThat(first).isTrue();
            assertThat(second).isFalse();
        } finally {
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
        }
        Boolean afterwards = tx.execute(status -> repository.tryLock());
        assertThat(afterwards).isTrue();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private Alert insert(long regionId, String disease) {
        return repository.insert(new NewAlert(regionId, disease, "potato", 6, 2, 1, START,
                START.plus(Duration.ofDays(7))));
    }

    private long region(String code) {
        return jdbc.queryForObject("""
                INSERT INTO regions (code, names)
                VALUES (?, '{"ru": "Region ru", "kk": "Region kk", "en": "Region en"}') RETURNING id""",
                Long.class, code);
    }
}
