package kz.agroadvisor.analytics.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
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
    private static final Instant LONG_AGO = Instant.parse("2000-01-01T00:00:00Z");

    @Autowired
    private DiseaseAlertRepository repository;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private TransactionTemplate tx;

    private long region;
    private long otherRegion;
    private final List<UUID> users = new ArrayList<>();

    @BeforeEach
    void ownRegions() {
        region = region("da-" + UUID.randomUUID());
        otherRegion = region("da-" + UUID.randomUUID());
    }

    @AfterEach
    void cleanUp() {
        for (UUID user : users) {
            jdbc.update("DELETE FROM users WHERE id = ?", user);
        }
        users.clear();
        jdbc.update("DELETE FROM disease_alerts WHERE region_id IN (?, ?)", region, otherRegion);
        jdbc.update("DELETE FROM regions WHERE id IN (?, ?)", region, otherRegion);
    }

    @Test
    void existsSeesAnAlertWhoseWindowEndedStrictlyAfterTheBoundary() {
        insert(region, BLIGHT);
        Instant end = START.plus(Duration.ofDays(7));

        assertThat(repository.existsSince(region, BLIGHT, end.minusSeconds(1))).isTrue();
        assertThat(repository.existsSince(region, BLIGHT, end)).isFalse();
        assertThat(repository.existsSince(region, BLIGHT, end.plusSeconds(1))).isFalse();
        assertThat(repository.existsSince(region, EARLY, end.minusSeconds(1))).isFalse();
        assertThat(repository.existsSince(otherRegion, BLIGHT, end.minusSeconds(1))).isFalse();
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

    @Test
    void aFarmerWithAFieldOfTheCropInTheRegionIsARecipient() {
        UUID farmer = user("farmer", "active", null);
        field(farmer, region, "potato");

        assertThat(repository.recipients(region, "potato", LONG_AGO)).containsExactly(farmer);
    }

    @Test
    void aFieldOfAnotherCropOrAnotherRegionIsNotEnough() {
        UUID otherCrop = user("farmer", "active", null);
        field(otherCrop, region, "tomato");
        UUID otherPlace = user("farmer", "active", null);
        field(otherPlace, otherRegion, "potato");

        assertThat(repository.recipients(region, "potato", LONG_AGO)).isEmpty();
    }

    @Test
    void theProfileRegionNeedsASubscriptionToTheCrop() {
        UUID subscribed = user("farmer", "active", region);
        subscribe(subscribed, "potato");
        UUID plain = user("farmer", "active", region);
        UUID wrongCrop = user("farmer", "active", region);
        subscribe(wrongCrop, "tomato");
        UUID elsewhere = user("farmer", "active", otherRegion);
        subscribe(elsewhere, "potato");

        assertThat(repository.recipients(region, "potato", LONG_AGO)).containsExactly(subscribed);
        assertThat(plain).isNotNull();
    }

    @Test
    void aBlockedFarmerAndAnAgrochemistAreNotRecipients() {
        UUID blocked = user("farmer", "blocked", region);
        subscribe(blocked, "potato");
        field(blocked, region, "potato");
        UUID agrochemist = user("agrochemist", "active", region);
        subscribe(agrochemist, "potato");
        field(agrochemist, region, "potato");

        assertThat(repository.recipients(region, "potato", LONG_AGO)).isEmpty();
    }

    @Test
    void aFarmerNotifiedAfterTheBoundaryIsLeftOut() {
        UUID recent = user("farmer", "active", null);
        field(recent, region, "potato");
        UUID old = user("farmer", "active", null);
        field(old, region, "potato");
        UUID other = user("farmer", "active", null);
        field(other, region, "potato");
        Instant boundary = Instant.parse("2001-05-05T10:00:00Z");
        outbreakNotification(recent, boundary.plusSeconds(1), "disease_outbreak");
        outbreakNotification(old, boundary, "disease_outbreak");
        // Another type of notification does not count against the limit
        outbreakNotification(other, boundary.plusSeconds(60), "verification_approved");

        assertThat(repository.recipients(region, "potato", boundary)).containsExactlyInAnyOrder(old, other);
    }

    @Test
    void latestIsTheAlertWithTheLastWindowOfThePair() {
        assertThat(repository.latest(region, BLIGHT)).isEmpty();
        repository.insert(new NewAlert(region, BLIGHT, "potato", 4, 0, 0, START, START.plus(Duration.ofDays(7))));
        repository.insert(new NewAlert(region, BLIGHT, "potato", 9, 0, 0, START.plus(Duration.ofDays(3)),
                START.plus(Duration.ofDays(10))));
        insert(region, EARLY);

        assertThat(repository.latest(region, BLIGHT)).contains(
                new DiseaseAlertRepository.LastAlert(START.plus(Duration.ofDays(10)), 9));
        assertThat(repository.latest(otherRegion, BLIGHT)).isEmpty();
    }

    @Test
    void aFarmerWithAFieldAndASubscriptionIsListedOnceInIdOrder() {
        UUID both = user("farmer", "active", region);
        field(both, region, "potato");
        field(both, region, "potato");
        subscribe(both, "potato");
        UUID second = user("farmer", "active", null);
        field(second, region, "potato");

        assertThat(repository.recipients(region, "potato", LONG_AGO)).containsExactlyInAnyOrder(both, second)
                // PostgreSQL orders uuid by unsigned bytes, which is the order of the hex text; UUID.compareTo is signed
                .isSortedAccordingTo(Comparator.comparing(UUID::toString));
    }

    @Test
    void regionsOfUnitesTheProfileAndTheFieldRegions() {
        UUID farmer = user("farmer", "active", region);
        field(farmer, otherRegion, "potato");
        field(farmer, otherRegion, "tomato");

        assertThat(repository.regionsOf(farmer)).containsExactlyInAnyOrder(region, otherRegion);
    }

    @Test
    void regionsOfIsEmptyWithoutProfileRegionAndFields() {
        UUID farmer = user("farmer", "active", null);
        field(farmer, null, "potato");

        assertThat(repository.regionsOf(farmer)).isEmpty();
        assertThat(repository.regionsOf(UUID.randomUUID())).isEmpty();
    }

    private UUID user(String role, String status, Long regionId) {
        UUID id = jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, full_name, status, region_id)
                VALUES (?, 'x', 'Alert recipient', ?, ?) RETURNING id""", UUID.class,
                "da-" + UUID.randomUUID() + "@example.org", status, regionId);
        jdbc.update("INSERT INTO user_roles (user_id, role_code) VALUES (?, ?)", id, role);
        users.add(id);
        return id;
    }

    private void field(UUID owner, Long regionId, String crop) {
        jdbc.update("""
                INSERT INTO fields (owner_id, name, crop_code, area_ha, area_unit, region_id)
                VALUES (?, 'Field', ?, 1, 'ha', ?)""", owner, crop, regionId);
    }

    /** A notification without references (its type needs none) or an outbreak one pointing to a new alert. */
    private void outbreakNotification(UUID user, Instant createdAt, String type) {
        if (type.equals("disease_outbreak")) {
            UUID alert = insert(region, EARLY).id();
            jdbc.update("""
                    INSERT INTO notifications (recipient_id, type, alert_id, created_at)
                    VALUES (?, ?, ?, ?)""", user, type, alert, java.sql.Timestamp.from(createdAt));
        } else {
            jdbc.update("INSERT INTO notifications (recipient_id, type, created_at) VALUES (?, ?, ?)", user, type,
                    java.sql.Timestamp.from(createdAt));
        }
    }

    private void subscribe(UUID user, String crop) {
        jdbc.update("INSERT INTO community_crop_subscriptions (user_id, crop_code) VALUES (?, ?)", user, crop);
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
