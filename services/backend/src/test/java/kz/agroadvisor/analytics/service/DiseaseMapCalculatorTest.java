package kz.agroadvisor.analytics.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.RecordComponent;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.CaseCount;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.RegionCentre;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapQuery;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapResult;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.RegionCell;

class DiseaseMapCalculatorTest {

    private static final Instant NOW = Instant.parse("2026-11-29T10:00:00Z");
    private static final Instant GENERATED = Instant.parse("2026-11-29T10:20:00Z");
    private static final String BLIGHT = "potato__late_blight";
    private static final String EARLY = "potato__early_blight";

    private DiseaseMapRepository repository;
    private DiseaseMapCalculator calculator;
    private final DiseaseMapWindow week = DiseaseMapPeriod.D7.windowEndingAt(NOW);

    @BeforeEach
    void setUp() {
        repository = mock(DiseaseMapRepository.class);
        when(repository.regionCentres()).thenReturn(List.of(new RegionCentre(1, "north", 51.1, 71.4),
                new RegionCentre(2, "south", 43.2, 76.9)));
        when(repository.counts(any(), any(), any(), any())).thenReturn(List.of());
        calculator = new DiseaseMapCalculator(repository, DiseaseMapProperties.defaults(),
                Clock.fixed(GENERATED, ZoneOffset.UTC), new io.micrometer.core.instrument.simple.SimpleMeterRegistry());
    }

    private MapResult compute() {
        return calculator.compute(new MapQuery(DiseaseMapPeriod.D7, null, null, NOW));
    }

    private void current(CaseCount... rows) {
        when(repository.counts(week.from(), week.to(), null, null)).thenReturn(List.of(rows));
    }

    private void previous(CaseCount... rows) {
        when(repository.counts(week.previousFrom(), week.from(), null, null)).thenReturn(List.of(rows));
    }

    private static RegionCell of(MapResult result, long regionId) {
        return result.regions().stream().filter(r -> r.regionId() == regionId).findFirst().orElseThrow();
    }

    @Test
    void windowEndsAtTheStartOfTheHour() {
        Instant to = Instant.parse("2026-11-29T10:00:00Z");

        assertThat(DiseaseMapPeriod.D7.window(Instant.parse("2026-11-29T10:59:59Z")).to()).isEqualTo(to);
        assertThat(DiseaseMapPeriod.D7.window(Instant.parse("2026-11-29T11:00:00Z")).to())
                .isEqualTo(Instant.parse("2026-11-29T11:00:00Z"));
        DiseaseMapWindow w = DiseaseMapPeriod.D7.window(Instant.parse("2026-11-29T10:59:59Z"));
        assertThat(w.from()).isEqualTo(to.minus(Duration.ofDays(7)));
        assertThat(w.previousFrom()).isEqualTo(to.minus(Duration.ofDays(14)));
    }

    @Test
    void theThirtyDayWindowFollowsTheSameRules() {
        DiseaseMapWindow w = DiseaseMapPeriod.D30.window(Instant.parse("2026-11-29T10:59:59Z"));

        assertThat(w.to()).isEqualTo(NOW);
        assertThat(w.from()).isEqualTo(NOW.minus(Duration.ofDays(30)));
        assertThat(w.previousFrom()).isEqualTo(NOW.minus(Duration.ofDays(60)));
    }

    @Test
    void anUnknownPeriodIsRefused() {
        assertThat(DiseaseMapPeriod.parse("30d")).isEqualTo(DiseaseMapPeriod.D30);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> DiseaseMapPeriod.parse("season"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theCacheKeyHasNoLanguageAndTheHourOfTheWindowEnd() {
        assertThat(new MapQuery(DiseaseMapPeriod.D7, "potato", null, NOW).cacheKey())
                .isEqualTo("7d:potato:*:2026-11-29T10:00:00Z");
        assertThat(new MapQuery(DiseaseMapPeriod.D30, "potato", BLIGHT, NOW).cacheKey())
                .isEqualTo("30d:potato:" + BLIGHT + ":2026-11-29T10:00:00Z");
        assertThat(new MapQuery(DiseaseMapPeriod.D7, null, null, NOW).cacheKey())
                .isNotEqualTo(new MapQuery(DiseaseMapPeriod.D7, null, null, NOW.plus(Duration.ofHours(1))).cacheKey());
        assertThat(Arrays.stream(MapQuery.class.getRecordComponents()).map(RecordComponent::getName))
                .doesNotContain("lang", "language");
    }

    @Test
    void anEmptyDatabaseGivesEveryRegionWithACentreAndNothingElse() {
        MapResult result = compute();

        assertThat(result.regions()).hasSize(2);
        assertThat(result.regions()).allSatisfy(r -> {
            assertThat(r.level()).isEqualTo(DiseaseRisk.Level.NONE);
            assertThat(r.cases()).isNull();
            assertThat(r.outbreak()).isFalse();
            assertThat(r.topDiseaseCode()).isNull();
        });
        assertThat(of(result, 1).latitude()).isEqualTo(51.1);
        assertThat(result.diseases()).isEmpty();
        assertThat(result.generatedAt()).isEqualTo(GENERATED);
    }

    @Test
    void thePreviousWindowIsTheOneBeforeTheCurrentOneOfTheSameLength() {
        compute();

        verify(repository).counts(eq(week.from()), eq(week.to()), eq(null), eq(null));
        verify(repository).counts(eq(week.from().minus(Duration.ofDays(7))), eq(week.from()), eq(null), eq(null));
    }

    @Test
    void aLeaderBelowThePrivacyLimitIsNotNamed() {
        current(new CaseCount(1, null, 4, 0), new CaseCount(1, BLIGHT, 2, 0), new CaseCount(1, EARLY, 2, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.cases()).isEqualTo(4);
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.LOW);
        assertThat(cell.topDiseaseCode()).isNull();
    }

    @Test
    void theLeadingDiseaseIsNamedWhenItReachesThePrivacyLimit() {
        current(new CaseCount(1, null, 6, 1), new CaseCount(1, BLIGHT, 3, 1), new CaseCount(1, EARLY, 3, 0));
        previous(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 3, 0), new CaseCount(1, EARLY, 3, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.topDiseaseCode()).isEqualTo(BLIGHT);
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.MEDIUM);
        assertThat(cell.growth()).isEqualTo(1.0);
        assertThat(cell.confirmedCases()).isNull();
    }

    @Test
    void aDiseaseThatStaysAtTheSameLevelIsNoOutbreak() {
        current(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 6, 0));
        previous(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 6, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.outbreak()).isFalse();
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.MEDIUM);
    }

    @Test
    void aDiseaseIsComparedWithItsOwnPreviousWindowNotWithAnotherDisease() {
        // The other disease comes first by code in the previous window: a wrong match would see 1 farmer, not 5
        current(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 6, 0));
        previous(new CaseCount(1, null, 6, 0), new CaseCount(1, EARLY, 1, 0), new CaseCount(1, BLIGHT, 5, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.outbreak()).isFalse();
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.MEDIUM);
    }

    @Test
    void theGrowthOfDifferentDiseasesTogetherIsNoOutbreak() {
        // 5 farmers now against 2 before is x2.5 in all, but no single disease reaches 5
        current(new CaseCount(1, null, 5, 0), new CaseCount(1, BLIGHT, 3, 0), new CaseCount(1, EARLY, 2, 0));
        previous(new CaseCount(1, null, 2, 0), new CaseCount(1, BLIGHT, 1, 0), new CaseCount(1, EARLY, 1, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.outbreak()).isFalse();
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.MEDIUM);
        assertThat(cell.topDiseaseCode()).isEqualTo(BLIGHT);
    }

    @Test
    void anOutbreakOfOneDiseaseRaisesTheWholeRegionToHigh() {
        // 6 farmers in all, 5 of them with the blight, which had 1 before: an outbreak of the blight only
        current(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 5, 0), new CaseCount(1, EARLY, 1, 0));
        previous(new CaseCount(1, null, 6, 0), new CaseCount(1, BLIGHT, 1, 0), new CaseCount(1, EARLY, 5, 0));

        RegionCell cell = of(compute(), 1);

        assertThat(cell.outbreak()).isTrue();
        assertThat(cell.level()).isEqualTo(DiseaseRisk.Level.HIGH);
        assertThat(cell.topDiseaseCode()).isEqualTo(BLIGHT);
    }

    @Test
    void aHiddenCellDoesNotAddToTheNumberOfTheDisease() {
        // 3 farmers in region 1 and 2 in region 2: the 2 must not show up as the difference with the map
        current(new CaseCount(1, null, 4, 0), new CaseCount(1, BLIGHT, 3, 0), new CaseCount(1, EARLY, 1, 0),
                new CaseCount(2, null, 3, 0), new CaseCount(2, BLIGHT, 2, 0), new CaseCount(2, EARLY, 1, 0));

        assertThat(compute().diseases()).extracting(d -> d.code() + ":" + d.cases()).containsExactly(BLIGHT + ":3");
    }

    @Test
    void aRegionWithoutACentreIsNotOnTheMapAndNotInTheNumbersOfTheDiseases() {
        // Region 9 has no centre, so it is not among regionCentres(); its farmers must not appear in the list
        current(new CaseCount(1, null, 3, 0), new CaseCount(1, BLIGHT, 3, 0),
                new CaseCount(9, null, 5, 0), new CaseCount(9, BLIGHT, 5, 0));

        MapResult result = compute();

        assertThat(result.regions()).extracting(RegionCell::regionId).containsExactly(1L, 2L);
        assertThat(result.diseases()).extracting(d -> d.code() + ":" + d.cases()).containsExactly(BLIGHT + ":3");
    }

    @Test
    void aDiseaseBelowThePrivacyLimitIsNotInTheList() {
        current(new CaseCount(1, null, 4, 0), new CaseCount(1, BLIGHT, 3, 0), new CaseCount(1, EARLY, 1, 0),
                new CaseCount(2, null, 3, 0), new CaseCount(2, BLIGHT, 2, 0), new CaseCount(2, EARLY, 1, 0));

        MapResult result = compute();

        assertThat(result.diseases()).extracting(d -> d.code() + ":" + d.cases()).containsExactly(BLIGHT + ":3");
    }

    @Test
    void theListOfDiseasesIsOrderedByCasesThenCode() {
        current(new CaseCount(1, null, 9, 0), new CaseCount(1, EARLY, 4, 0), new CaseCount(1, BLIGHT, 4, 0),
                new CaseCount(1, "potato__virus", 5, 0));

        assertThat(compute().diseases()).extracting(d -> d.code())
                .containsExactly("potato__virus", EARLY, BLIGHT);
    }

    @Test
    void theResultCarriesCodesAndNumbersOnly() {
        assertThat(Arrays.stream(RegionCell.class.getRecordComponents()).map(RecordComponent::getName))
                .doesNotContain("name", "names", "lang");
        assertThat(Arrays.stream(DiseaseMapCalculator.DiseaseTotal.class.getRecordComponents())
                .map(RecordComponent::getName)).doesNotContain("name");
    }
}
