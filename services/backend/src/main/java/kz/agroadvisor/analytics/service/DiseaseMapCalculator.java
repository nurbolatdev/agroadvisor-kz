package kz.agroadvisor.analytics.service;

import java.io.Serializable;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.CaseCount;
import kz.agroadvisor.analytics.repository.DiseaseMapRepository.RegionCentre;

/**
 * Builds the disease map from case counts. The result holds only numbers and codes, never names or a language, so
 * that one result serves every language; the names are added after the cache by {@code DiseaseMapService}.
 */
@Service
@EnableConfigurationProperties(DiseaseMapProperties.class)
public class DiseaseMapCalculator {

    static final String CACHE = "disease-map";
    /** Time of one calculation; its count is the number of cache misses. */
    public static final String COMPUTE_TIMER = "disease_map.compute";

    /**
     * What to compute. {@code to} is the end of the window, the start of an hour; it is part of the cache key, so a
     * new hour is a new entry.
     */
    public record MapQuery(DiseaseMapPeriod period, String crop, String disease, Instant to) implements Serializable {

        /** {@code period:crop:disease:toHour}, {@code *} for a filter that is not set; no language. */
        public String cacheKey() {
            return period.code() + ":" + (crop == null ? "*" : crop) + ":" + (disease == null ? "*" : disease)
                    + ":" + to;
        }
    }

    /**
     * One region of the map. The numbers are {@code null} when fewer farmers than the privacy limit were counted.
     *
     * @param topDiseaseCode the disease with most farmers in the region, only when it reaches the privacy limit
     */
    public record RegionCell(long regionId, String code, double latitude, double longitude, DiseaseRisk.Level level,
                             Integer cases, Integer confirmedCases, Double growth, boolean outbreak,
                             String topDiseaseCode) implements Serializable {
    }

    /** A disease for the filter chips with the farmers counted over the shown regions (hidden cells are not added). */
    public record DiseaseTotal(String code, int cases) implements Serializable {
    }

    public record MapResult(Instant generatedAt, List<RegionCell> regions, List<DiseaseTotal> diseases)
            implements Serializable {
    }

    private final DiseaseMapRepository repository;
    private final DiseaseRisk risk;
    private final DiseaseMapProperties properties;
    private final Clock clock;
    private final Timer computeTimer;

    public DiseaseMapCalculator(DiseaseMapRepository repository, DiseaseMapProperties properties, Clock clock,
                                MeterRegistry meters) {
        this.repository = repository;
        this.properties = properties;
        this.risk = new DiseaseRisk(properties);
        this.clock = clock;
        this.computeTimer = meters.timer(COMPUTE_TIMER);
    }

    /**
     * The map for a window, cached in Redis for everyone: the key has the hour the window ends at and no
     * language, so a new hour is a new entry and the three languages share one. {@code sync} lets parallel misses
     * of one key compute once. Only misses run the body, so {@link #COMPUTE_TIMER} counts the calculations.
     */
    @Cacheable(cacheNames = CACHE, key = "#q.cacheKey()", sync = true)
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public MapResult compute(MapQuery q) {
        Supplier<MapResult> calculation = () -> calculate(q);
        return computeTimer.record(calculation);
    }

    private MapResult calculate(MapQuery q) {
        DiseaseMapWindow window = q.period().windowEndingAt(q.to());
        Counts current = Counts.of(repository.counts(window.from(), window.to(), q.crop(), q.disease()));
        Counts previous = Counts.of(repository.counts(window.previousFrom(), window.from(), q.crop(), q.disease()));

        List<RegionCell> regions = new ArrayList<>();
        java.util.Set<Long> shown = new java.util.HashSet<>();
        for (RegionCentre centre : repository.regionCentres()) {
            regions.add(cell(centre, current, previous));
            shown.add(centre.id());
        }
        return new MapResult(clock.instant(), regions, diseases(current, shown));
    }

    private RegionCell cell(RegionCentre centre, Counts current, Counts previous) {
        CaseCount all = current.all.get(centre.id());
        if (all == null) {
            return new RegionCell(centre.id(), centre.code(), centre.latitude(), centre.longitude(),
                    DiseaseRisk.Level.NONE, null, null, null, false, null);
        }
        int before = previous.all.containsKey(centre.id()) ? previous.all.get(centre.id()).farmers() : 0;
        DiseaseRisk.Cell cell = risk.assess(all.farmers(), all.confirmedFarmers(), before);
        if (!cell.visible()) {
            return new RegionCell(centre.id(), centre.code(), centre.latitude(), centre.longitude(),
                    DiseaseRisk.Level.NONE, null, null, null, false, null);
        }

        boolean outbreak = false;
        CaseCount top = null;
        for (CaseCount d : current.byDisease.getOrDefault(centre.id(), List.of())) {
            CaseCount was = previous.byDisease.getOrDefault(centre.id(), List.of()).stream()
                    .filter(p -> p.diseaseCode().equals(d.diseaseCode())).findFirst().orElse(null);
            if (risk.outbreak(d.farmers(), was == null ? 0 : was.farmers())) {
                outbreak = true;
            }
            if (top == null || d.farmers() > top.farmers()) {
                top = d;
            }
        }
        String topCode = top != null && top.farmers() >= properties.minCases() ? top.diseaseCode() : null;
        // The outbreak is the outbreak of one disease: the growth of the sum of different diseases is no outbreak
        DiseaseRisk.Level level = outbreak ? DiseaseRisk.Level.HIGH : risk.levelByCases(all.farmers());
        return new RegionCell(centre.id(), centre.code(), centre.latitude(), centre.longitude(), level, cell.cases(),
                cell.confirmed(), cell.growth(), outbreak, topCode);
    }

    private List<DiseaseTotal> diseases(Counts current, java.util.Set<Long> shownRegions) {
        Map<String, Integer> totals = new HashMap<>();
        // Only the cells that are shown on the map add up: a hidden cell would leak as the difference with the map
        // of the disease, and a region without a centre is not on the map at all
        current.byDisease.forEach((regionId, rows) -> {
            if (shownRegions.contains(regionId)) {
                rows.stream().filter(r -> r.farmers() >= properties.minCases())
                        .forEach(r -> totals.merge(r.diseaseCode(), r.farmers(), Integer::sum));
            }
        });
        return totals.entrySet().stream()
                .filter(e -> e.getValue() >= properties.minCases())
                .map(e -> new DiseaseTotal(e.getKey(), e.getValue()))
                .sorted(Comparator.comparingInt(DiseaseTotal::cases).reversed().thenComparing(DiseaseTotal::code))
                .toList();
    }

    /** Count rows of one window by region: the all-diseases row and the per-disease rows (ordered by code). */
    private record Counts(Map<Long, CaseCount> all, Map<Long, List<CaseCount>> byDisease) {

        static Counts of(List<CaseCount> rows) {
            Map<Long, CaseCount> all = new HashMap<>();
            Map<Long, List<CaseCount>> byDisease = new HashMap<>();
            for (CaseCount row : rows) {
                if (row.diseaseCode() == null) {
                    all.put(row.regionId(), row);
                } else {
                    byDisease.computeIfAbsent(row.regionId(), k -> new ArrayList<>()).add(row);
                }
            }
            return new Counts(all, byDisease);
        }
    }
}
