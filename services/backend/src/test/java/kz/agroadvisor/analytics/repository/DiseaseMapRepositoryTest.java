package kz.agroadvisor.analytics.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import kz.agroadvisor.TestcontainersConfiguration;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.CaseCount;

@SpringBootTest
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class DiseaseMapRepositoryTest {

    private static final String BLIGHT = "potato__late_blight";
    private static final String EARLY = "potato__early_blight";
    private static final Instant FROM = Instant.parse("2001-03-05T00:00:00Z");
    private static final Instant TO = FROM.plus(Duration.ofDays(7));
    private static final Instant INSIDE = FROM.plus(Duration.ofDays(2));

    @Autowired
    private DiseaseMapRepository repository;
    @Autowired
    private JdbcTemplate jdbc;

    private final List<UUID> farmers = new ArrayList<>();
    private final List<UUID> reviewers = new ArrayList<>();
    private long region;

    @BeforeEach
    void ownRegion() {
        String code = "tm-" + UUID.randomUUID();
        region = jdbc.queryForObject("""
                INSERT INTO regions (code, names) VALUES (?, '{"ru": "r", "kk": "r", "en": "r"}') RETURNING id""",
                Long.class, code);
    }

    @AfterEach
    void cleanUp() {
        farmers.forEach(u -> jdbc.update("DELETE FROM users WHERE id = ?", u));
        reviewers.forEach(u -> jdbc.update("DELETE FROM users WHERE id = ?", u));
        jdbc.update("DELETE FROM regions WHERE id = ?", region);
    }

    @Test
    void twoDiagnosesOfOneFarmerAreOneCase() {
        UUID farmer = user(farmers);
        diagnosis(farmer, "ok", BLIGHT, INSIDE, region);
        diagnosis(farmer, "ok", BLIGHT, INSIDE.plusSeconds(60), region);

        assertThat(disease(BLIGHT).farmers()).isEqualTo(1);
        assertThat(disease(BLIGHT).confirmedFarmers()).isZero();
    }

    @Test
    void twoConfirmedDiagnosesOfOneFarmerAreOneConfirmedCase() {
        UUID farmer = user(farmers);
        review(diagnosis(farmer, "ok", BLIGHT, INSIDE, region), "confirmed", BLIGHT);
        review(diagnosis(farmer, "ok", BLIGHT, INSIDE.plusSeconds(60), region), "confirmed", BLIGHT);

        assertThat(disease(BLIGHT)).isEqualTo(new CaseCount(region, BLIGHT, 1, 1));
    }

    @Test
    void aLowConfidenceDiagnosisIsNotCountedWithoutAnExpert() {
        diagnosis(user(farmers), "low_confidence", BLIGHT, INSIDE, region);

        assertThat(counts(null, null)).isEmpty();
    }

    @Test
    void aLowConfidenceDiagnosisConfirmedByAnExpertIsCountedAndConfirmed() {
        UUID id = diagnosis(user(farmers), "low_confidence", BLIGHT, INSIDE, region);
        review(id, "confirmed", BLIGHT);

        assertThat(disease(BLIGHT)).isEqualTo(new CaseCount(region, BLIGHT, 1, 1));
    }

    @Test
    void aCorrectedDiagnosisGoesToTheCorrectedClass() {
        UUID id = diagnosis(user(farmers), "ok", BLIGHT, INSIDE, region);
        review(id, "corrected", EARLY);

        assertThat(counts(null, null)).extracting(CaseCount::diseaseCode).containsExactlyInAnyOrder(EARLY, null);
        assertThat(disease(EARLY).confirmedFarmers()).isEqualTo(1);
    }

    @Test
    void twoDifferentDecidingReviewsMakeADisputedDiagnosisThatIsNotCounted() {
        UUID id = diagnosis(user(farmers), "ok", BLIGHT, INSIDE, region);
        review(id, "confirmed", BLIGHT);
        review(id, "corrected", EARLY);

        assertThat(counts(null, null)).isEmpty();
    }

    @Test
    void anUnclearMarkDoesNotDecideAndTheModelAnswerCountsUnconfirmed() {
        UUID id = diagnosis(user(farmers), "ok", BLIGHT, INSIDE, region);
        review(id, "unclear", null);

        assertThat(disease(BLIGHT)).isEqualTo(new CaseCount(region, BLIGHT, 1, 0));
    }

    @Test
    void anUnclearMarkDoesNotCountALowConfidenceDiagnosis() {
        UUID id = diagnosis(user(farmers), "low_confidence", BLIGHT, INSIDE, region);
        review(id, "unclear", null);

        assertThat(counts(null, null)).isEmpty();
    }

    @Test
    void aHealthyClassAndUnknownAreNotCounted() {
        diagnosis(user(farmers), "ok", "potato__healthy", INSIDE, region);
        diagnosis(user(farmers), "ok", "unknown", INSIDE, region);
        diagnosis(user(farmers), "unknown", BLIGHT, INSIDE, region);
        diagnosis(user(farmers), "crop_mismatch", BLIGHT, INSIDE, region);

        assertThat(counts(null, null)).isEmpty();
    }

    @Test
    void aDiagnosisWithoutARegionIsNotCounted() {
        diagnosis(user(farmers), "ok", BLIGHT, INSIDE, null);

        assertThat(counts(null, null)).isEmpty();
    }

    @Test
    void theWindowIsClosedAtTheStartAndOpenAtTheEnd() {
        diagnosis(user(farmers), "ok", BLIGHT, FROM, region);
        diagnosis(user(farmers), "ok", BLIGHT, TO, region);
        diagnosis(user(farmers), "ok", BLIGHT, FROM.minusSeconds(1), region);

        assertThat(disease(BLIGHT).farmers()).isEqualTo(1);
    }

    @Test
    void theWholeRegionRowCountsFarmersOnceNotThePerDiseaseSum() {
        UUID both = user(farmers);
        diagnosis(both, "ok", BLIGHT, INSIDE, region);
        diagnosis(both, "ok", EARLY, INSIDE, region);
        diagnosis(user(farmers), "ok", EARLY, INSIDE, region);

        assertThat(disease(BLIGHT).farmers()).isEqualTo(1);
        assertThat(disease(EARLY).farmers()).isEqualTo(2);
        assertThat(all().farmers()).isEqualTo(2);
    }

    @Test
    void theCropAndDiseaseFiltersNarrowTheCount() {
        diagnosis(user(farmers), "ok", BLIGHT, INSIDE, region);
        diagnosis(user(farmers), "ok", EARLY, INSIDE, region);
        diagnosis(user(farmers), "ok", "tomato__early_blight", INSIDE, region);

        assertThat(counts("potato", null)).extracting(CaseCount::diseaseCode)
                .containsExactlyInAnyOrder(BLIGHT, EARLY, null);
        assertThat(counts("potato", BLIGHT)).extracting(CaseCount::diseaseCode)
                .containsExactlyInAnyOrder(BLIGHT, null);
        assertThat(counts("corn", null)).isEmpty();
        assertThat(counts(null, EARLY)).extracting(CaseCount::farmers).containsExactlyInAnyOrder(1, 1);
    }

    private List<CaseCount> counts(String crop, String disease) {
        return repository.counts(FROM, TO, crop, disease).stream().filter(c -> c.regionId() == region).toList();
    }

    private CaseCount disease(String code) {
        return counts(null, null).stream().filter(c -> code.equals(c.diseaseCode())).findFirst().orElseThrow();
    }

    @Test
    void aRegionWithACentreIsListedWithItsCodeAndPoint() {
        String code = jdbc.queryForObject("SELECT code FROM regions WHERE id = ?", String.class, region);
        assertThat(repository.regionCentres()).noneMatch(c -> c.id() == region);

        jdbc.update("UPDATE regions SET latitude = 51.5, longitude = 70.25 WHERE id = ?", region);

        assertThat(repository.regionCentres()).anySatisfy(c -> {
            assertThat(c.id()).isEqualTo(region);
            assertThat(c.code()).isEqualTo(code);
            assertThat(c.latitude()).isEqualTo(51.5);
            assertThat(c.longitude()).isEqualTo(70.25);
        });
    }

    private CaseCount all() {
        return counts(null, null).stream().filter(c -> c.diseaseCode() == null).findFirst().orElseThrow();
    }

    private UUID user(List<UUID> into) {
        UUID id = jdbc.queryForObject("""
                INSERT INTO users (phone, password_hash, full_name, region_id)
                VALUES (?, 'x', 'Map test', ?) RETURNING id""", UUID.class,
                "+7705" + (1000000 + Math.abs(UUID.randomUUID().hashCode() % 9000000)), region);
        into.add(id);
        return id;
    }

    private UUID diagnosis(UUID user, String status, String top1, Instant at, Long regionId) {
        return jdbc.queryForObject("""
                INSERT INTO diagnoses (user_id, crop_code, photo_key, status, top1_code, top1_confidence,
                                       detected_crop, model_version, classes_version, region_id, created_at)
                VALUES (?, 'potato', ?, ?, ?, 0.9, CASE WHEN ? = 'crop_mismatch' THEN 'corn' END, 'test', 1, ?, ?)
                RETURNING id""", UUID.class, user, "test-map/" + UUID.randomUUID(), status, top1, status, regionId,
                Timestamp.from(at));
    }

    private void review(UUID diagnosisId, String verdict, String code) {
        UUID reviewer = user(reviewers);
        jdbc.update("""
                INSERT INTO diagnosis_reviews (diagnosis_id, reviewer_id, verdict, correct_code)
                VALUES (?, ?, ?, ?)""", diagnosisId, reviewer, verdict, code);
    }
}
