package kz.agroadvisor.analytics.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.DiseaseTotal;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapQuery;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapResult;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.RegionCell;
import kz.agroadvisor.analytics.service.DiseaseMapService.DiseaseMapView;
import kz.agroadvisor.catalog.service.CatalogService;
import kz.agroadvisor.catalog.service.CatalogService.CropView;
import kz.agroadvisor.catalog.service.CatalogService.DiseaseSummary;
import kz.agroadvisor.catalog.service.RegionService;
import kz.agroadvisor.catalog.service.RegionService.RegionView;
import kz.agroadvisor.common.ratelimit.RateLimiter;
import kz.agroadvisor.common.web.ApiException;

class DiseaseMapServiceTest {

    private static final String BLIGHT = "potato__late_blight";
    private static final UUID USER = UUID.randomUUID();

    private DiseaseMapCalculator calculator;
    private CatalogService catalog;
    private RegionService regions;
    private RateLimiter limiter;
    private MutableClock clock;
    private DiseaseMapService service;

    @BeforeEach
    void setUp() {
        calculator = mock(DiseaseMapCalculator.class);
        catalog = mock(CatalogService.class);
        regions = mock(RegionService.class);
        limiter = mock(RateLimiter.class);
        clock = new MutableClock(Instant.parse("2026-11-29T10:59:00Z"));

        when(catalog.crops(anyString())).thenReturn(List.of(new CropView("potato", "Potato"),
                new CropView("tomato", "Tomato")));
        when(catalog.diseases(any(), eq("ru"))).thenReturn(List.of(disease(BLIGHT, "potato", "Фитофтороз"),
                disease("tomato__early_blight", "tomato", "Альтернариоз")));
        when(catalog.diseases(any(), eq("kk"))).thenReturn(List.of(disease(BLIGHT, "potato", "Фитофтороз kk"),
                disease("tomato__early_blight", "tomato", "Альтернариоз kk")));
        when(regions.list("ru")).thenReturn(List.of(new RegionView(2, "south", "Южная"),
                new RegionView(1, "north", "Северная")));
        when(regions.list("kk")).thenReturn(List.of(new RegionView(1, "north", "Солтүстік"),
                new RegionView(2, "south", "Оңтүстік")));
        when(calculator.compute(any())).thenReturn(new MapResult(Instant.parse("2026-11-29T10:30:00Z"),
                List.of(new RegionCell(1, "north", 51.1, 71.4, DiseaseRisk.Level.HIGH, 6, 2, 2.0, true, BLIGHT),
                        new RegionCell(2, "south", 43.2, 76.9, DiseaseRisk.Level.NONE, null, null, null, false,
                                null)),
                List.of(new DiseaseTotal(BLIGHT, 6))));
        service = new DiseaseMapService(calculator, catalog, regions, limiter, DiseaseMapProperties.defaults(),
                clock);
    }

    private static DiseaseSummary disease(String code, String crop, String name) {
        return new DiseaseSummary(code, crop, "fungal", "high", null, name);
    }

    @Test
    void anotherHourIsAnotherQueryForTheCalculator() {
        service.map(USER, "7d", null, null, "ru");
        clock.set(Instant.parse("2026-11-29T11:00:00Z"));
        service.map(USER, "7d", null, null, "ru");

        ArgumentCaptor<MapQuery> queries = ArgumentCaptor.forClass(MapQuery.class);
        verify(calculator, org.mockito.Mockito.times(2)).compute(queries.capture());
        assertThat(queries.getAllValues()).extracting(MapQuery::to)
                .containsExactly(Instant.parse("2026-11-29T10:00:00Z"), Instant.parse("2026-11-29T11:00:00Z"));
    }

    @Test
    void theLanguageIsNotPartOfTheQueryButNamesFollowIt() {
        DiseaseMapView ru = service.map(USER, "7d", "potato", null, "ru");
        DiseaseMapView kk = service.map(USER, "7d", "potato", null, "kk");

        ArgumentCaptor<MapQuery> queries = ArgumentCaptor.forClass(MapQuery.class);
        verify(calculator, org.mockito.Mockito.times(2)).compute(queries.capture());
        assertThat(queries.getAllValues().get(0)).isEqualTo(queries.getAllValues().get(1));
        assertThat(ru.diseases().getFirst().name()).isEqualTo("Фитофтороз");
        assertThat(kk.diseases().getFirst().name()).isEqualTo("Фитофтороз kk");
        assertThat(ru.regions()).filteredOn(r -> r.code().equals("north")).singleElement()
                .satisfies(r -> assertThat(r.topDisease().name()).isEqualTo("Фитофтороз"));
        assertThat(kk.regions()).filteredOn(r -> r.code().equals("north")).singleElement()
                .satisfies(r -> assertThat(r.topDisease().name()).isEqualTo("Фитофтороз kk"));
    }

    @Test
    void regionsFollowTheOrderOfTheRegionCatalog() {
        assertThat(service.map(USER, "7d", null, null, "ru").regions()).extracting(r -> r.name())
                .containsExactly("Южная", "Северная");
        assertThat(service.map(USER, "7d", null, null, "kk").regions()).extracting(r -> r.name())
                .containsExactly("Солтүстік", "Оңтүстік");
    }

    @Test
    void theViewCarriesTheWindowTheLevelsAndTheHiddenCells() {
        DiseaseMapView view = service.map(USER, "30d", null, null, "ru");

        assertThat(view.level()).isEqualTo(DiseaseMapLevel.REGION);
        assertThat(view.period()).isEqualTo("30d");
        assertThat(view.to()).isEqualTo(Instant.parse("2026-11-29T10:00:00Z"));
        assertThat(view.from()).isEqualTo(Instant.parse("2026-11-29T10:00:00Z").minus(Duration.ofDays(30)));
        assertThat(view.generatedAt()).isEqualTo(Instant.parse("2026-11-29T10:30:00Z"));
        assertThat(view.minCases()).isEqualTo(3);
        var south = view.regions().getFirst();
        assertThat(south.level()).isEqualTo(DiseaseRiskLevel.NONE);
        assertThat(south.cases()).isNull();
        var north = view.regions().get(1);
        assertThat(north.level()).isEqualTo(DiseaseRiskLevel.HIGH);
        assertThat(north.cases()).isEqualTo(6);
        assertThat(north.outbreak()).isTrue();
        assertThat(view.diseases().getFirst().cropCode()).isEqualTo("potato");
    }

    @Test
    void aBadFilterIsRefusedButStillCountedByTheLimiterAndNeverReachesTheCalculator() {
        assertCode(() -> service.map(USER, "season", null, null, "ru"), "validation_failed");
        assertCode(() -> service.map(USER, "7d", "banana", null, "ru"), "unknown_crop");
        assertCode(() -> service.map(USER, "7d", null, "potato__healthy", "ru"), "unknown_disease");
        assertCode(() -> service.map(USER, "7d", "potato", "tomato__early_blight", "ru"),
                "disease_crop_mismatch");

        verifyNoInteractions(calculator);
        verify(limiter, org.mockito.Mockito.times(4)).check("disease-map", USER.toString(), 60,
                Duration.ofMinutes(1));
    }

    @Test
    void aCodeWithSpacesAroundItIsStillTheCode() {
        service.map(USER, "7d", " potato ", null, "ru");

        ArgumentCaptor<MapQuery> query = ArgumentCaptor.forClass(MapQuery.class);
        verify(calculator).compute(query.capture());
        assertThat(query.getValue().crop()).isEqualTo("potato");
    }

    @Test
    void theErrorDoesNotRepeatTheInput() {
        String junk = "x".repeat(5000);

        assertThatThrownBy(() -> service.map(USER, "7d", junk, null, "ru")).isInstanceOfSatisfying(
                ApiException.class, e -> assertThat(e.getMessage()).doesNotContain("xxx"));
    }

    @Test
    void everyAskIsCountedBeforeTheCalculatorIsAsked() {
        service.map(USER, "7d", null, null, "ru");

        verify(limiter).check("disease-map", USER.toString(), 60, Duration.ofMinutes(1));
    }

    @Test
    void anAskRefusedByTheLimitNeverReachesTheCalculator() {
        org.mockito.Mockito.doThrow(new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                "rate_limited", "Too many requests")).when(limiter).check(anyString(), anyString(), anyInt(), any());

        assertCode(() -> service.map(USER, "7d", null, null, "ru"), "rate_limited");

        verifyNoInteractions(calculator);
    }

    private static void assertCode(Runnable call, String code) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.getCode()).isEqualTo(code));
    }

    /** A clock that tests move. */
    private static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void set(Instant now) {
            this.now = now;
        }

        @Override
        public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
