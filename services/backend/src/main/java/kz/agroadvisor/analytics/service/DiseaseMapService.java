package kz.agroadvisor.analytics.service;

import static io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.DiseaseTotal;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapQuery;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.MapResult;
import kz.agroadvisor.analytics.service.DiseaseMapCalculator.RegionCell;
import kz.agroadvisor.catalog.service.CatalogService;
import kz.agroadvisor.catalog.service.CatalogService.DiseaseSummary;
import kz.agroadvisor.catalog.service.RegionService;
import kz.agroadvisor.catalog.service.RegionService.RegionView;
import kz.agroadvisor.common.ratelimit.RateLimiter;
import kz.agroadvisor.common.web.ApiException;
import kz.agroadvisor.common.web.ErrorCodes;

/**
 * The disease map for a farmer or an agrochemist. The filters are checked against the catalog first, so garbage
 * never becomes a cache key; then the user's request is counted; then the cached numbers are read and the names
 * of regions and diseases are added in the language of the request.
 */
@Service
public class DiseaseMapService {

    static final int REQUESTS_PER_MINUTE = 60;

    private final DiseaseMapCalculator calculator;
    private final CatalogService catalog;
    private final RegionService regions;
    private final RateLimiter limiter;
    private final DiseaseMapProperties properties;
    private final Clock clock;

    public DiseaseMapService(DiseaseMapCalculator calculator, CatalogService catalog, RegionService regions,
                             RateLimiter limiter, DiseaseMapProperties properties, Clock clock) {
        this.calculator = calculator;
        this.catalog = catalog;
        this.regions = regions;
        this.limiter = limiter;
        this.properties = properties;
        this.clock = clock;
    }

    /** A code with its name in the language of the request. */
    @Schema(name = "DiseaseMapNamedCode")
    public record NamedCode(
            @Schema(requiredMode = REQUIRED) String code,
            @Schema(requiredMode = REQUIRED) String name) {
    }

    /** One region of the map; the numbers are {@code null} while fewer farmers than {@code minCases} are counted. */
    @Schema(name = "DiseaseMapRegion")
    public record RegionCellView(
            @Schema(requiredMode = REQUIRED) long regionId,
            @Schema(requiredMode = REQUIRED) String code,
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(description = "Centre of the region, degrees north", requiredMode = REQUIRED) double latitude,
            @Schema(description = "Centre of the region, degrees east", requiredMode = REQUIRED) double longitude,
            @Schema(description = "Risk of the region; none also for a hidden region", requiredMode = REQUIRED)
            DiseaseRiskLevel level,
            @Schema(description = "Farmers with the disease in the window; null when fewer than minCases",
                    nullable = true) Integer cases,
            @Schema(description = "Of them, farmers whose diagnosis an expert confirmed or corrected; null while "
                    + "fewer than minCases farmers are confirmed",
                    nullable = true) Integer confirmedCases,
            @Schema(description = "Cases over the cases of the previous window of the same length; null while "
                    + "either is below minCases", nullable = true) Double growth,
            @Schema(description = "A disease spreads fast here: at least the medium number of cases and the growth "
                    + "limit against the previous window", requiredMode = REQUIRED) boolean outbreak,
            @Schema(description = "The most common disease in the region; null when it is below minCases",
                    nullable = true) NamedCode topDisease) {
    }

    /** A disease for the filter chips with the farmers counted over the shown regions (hidden cells are not added). */
    @Schema(name = "DiseaseMapDisease")
    public record DiseaseView(
            @Schema(requiredMode = REQUIRED) String code,
            @Schema(requiredMode = REQUIRED) String name,
            @Schema(nullable = true) String cropCode,
            @Schema(requiredMode = REQUIRED) int cases) {
    }

    public record DiseaseMapView(
            @Schema(description = "Geography of the cells; only region for now", requiredMode = REQUIRED)
            DiseaseMapLevel level,
            @Schema(requiredMode = REQUIRED, allowableValues = {"7d", "30d"}) String period,
            @Schema(description = "Start of the window, inclusive; the start of an hour, UTC",
                    requiredMode = REQUIRED) Instant from,
            @Schema(description = "End of the window, exclusive; the start of an hour, UTC", requiredMode = REQUIRED)
            Instant to,
            @Schema(description = "When the numbers were calculated; they are kept up to 15 minutes",
                    requiredMode = REQUIRED) Instant generatedAt,
            @Schema(description = "Fewer farmers than this are hidden", requiredMode = REQUIRED) int minCases,
            @Schema(nullable = true) String crop,
            @Schema(nullable = true) String disease,
            @Schema(description = "Regions with a centre, sorted by name", requiredMode = REQUIRED)
            List<RegionCellView> regions,
            @Schema(description = "Diseases with at least minCases farmers in the shown regions, most farmers first",
                    requiredMode = REQUIRED) List<DiseaseView> diseases) {
    }

    /**
     * The map for the window that ends at the start of the current hour. Each user may ask 60 times a minute,
     * cached or not.
     */
    public DiseaseMapView map(UUID user, String period, String crop, String disease, String lang) {
        // Every ask counts, even a bad one: garbage filters must not be a free way to load the catalog
        limiter.check("disease-map", user.toString(), REQUESTS_PER_MINUTE, Duration.ofMinutes(1));

        DiseaseMapPeriod parsed = parse(period);
        String cropCode = blankToNull(crop);
        String diseaseCode = blankToNull(disease);
        Map<String, DiseaseSummary> diseases = checkFilters(cropCode, diseaseCode, lang);

        DiseaseMapWindow window = parsed.window(clock.instant());
        MapResult result = calculator.compute(new MapQuery(parsed, cropCode, diseaseCode, window.to()));
        return view(parsed, window, result, cropCode, diseaseCode, diseases, lang);
    }

    private static DiseaseMapPeriod parse(String period) {
        try {
            return DiseaseMapPeriod.parse(period);
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION_FAILED,
                    "period must be 7d or 30d");
        }
    }

    private Map<String, DiseaseSummary> checkFilters(String crop, String disease, String lang) {
        if (crop != null && catalog.crops(lang).stream().noneMatch(c -> c.code().equals(crop))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, DiseaseMapErrors.UNKNOWN_CROP, "Unknown crop");
        }
        Map<String, DiseaseSummary> byCode = new HashMap<>();
        catalog.diseases(null, lang).forEach(d -> byCode.put(d.code(), d));
        if (disease != null) {
            DiseaseSummary found = byCode.get(disease);
            if (found == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, DiseaseMapErrors.UNKNOWN_DISEASE,
                        "Unknown disease");
            }
            if (crop != null && !crop.equals(found.cropCode())) {
                throw new ApiException(HttpStatus.BAD_REQUEST, DiseaseMapErrors.DISEASE_CROP_MISMATCH,
                        "The disease is not a disease of this crop");
            }
        }
        return byCode;
    }

    private DiseaseMapView view(DiseaseMapPeriod period, DiseaseMapWindow window, MapResult result, String crop,
                                String disease, Map<String, DiseaseSummary> diseases, String lang) {
        Map<Long, RegionCell> cells = new HashMap<>();
        result.regions().forEach(c -> cells.put(c.regionId(), c));
        // The order of the regions is the order of the catalog, which is sorted by name in the language
        List<RegionCellView> regionViews = regions.list(lang).stream()
                .filter(r -> cells.containsKey(r.id()))
                .map(r -> regionView(r, cells.get(r.id()), diseases))
                .toList();
        List<DiseaseView> diseaseViews = result.diseases().stream()
                .filter(d -> diseases.containsKey(d.code()))
                .map(d -> diseaseView(d, diseases.get(d.code())))
                .toList();
        return new DiseaseMapView(DiseaseMapLevel.REGION, period.code(), window.from(), window.to(),
                result.generatedAt(), properties.minCases(), crop, disease, regionViews, diseaseViews);
    }

    private static RegionCellView regionView(RegionView region, RegionCell cell, Map<String, DiseaseSummary> diseases) {
        DiseaseSummary top = cell.topDiseaseCode() == null ? null : diseases.get(cell.topDiseaseCode());
        return new RegionCellView(region.id(), region.code(), region.name(), cell.latitude(), cell.longitude(),
                DiseaseRiskLevel.of(cell.level()), cell.cases(), cell.confirmedCases(), cell.growth(),
                cell.outbreak(), top == null ? null : new NamedCode(top.code(), top.name()));
    }

    private static DiseaseView diseaseView(DiseaseTotal total, DiseaseSummary disease) {
        return new DiseaseView(disease.code(), disease.name(), disease.cropCode(), total.cases());
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
