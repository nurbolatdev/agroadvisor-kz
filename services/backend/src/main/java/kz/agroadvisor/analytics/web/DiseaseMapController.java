package kz.agroadvisor.analytics.web;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import kz.agroadvisor.analytics.service.DiseaseAlertService;
import kz.agroadvisor.analytics.service.DiseaseAlertService.AlertView;
import kz.agroadvisor.analytics.service.DiseaseMapService;
import kz.agroadvisor.analytics.service.DiseaseMapService.DiseaseMapView;
import kz.agroadvisor.catalog.service.CatalogLanguage;

/** The map of plant diseases by region for farmers and agrochemists. */
@RestController
@RequestMapping("/api/disease-map")
@PreAuthorize("hasAnyRole('FARMER', 'AGROCHEMIST') and @featureAccess.allows(authentication, 'disease_map')")
public class DiseaseMapController {

    private final DiseaseMapService map;

    private final DiseaseAlertService alerts;

    public DiseaseMapController(DiseaseMapService map, DiseaseAlertService alerts) {
        this.map = map;
        this.alerts = alerts;
    }

    /** Outbreak alerts of the last 7 days in the regions of the user's profile and fields, newest first. */
    @GetMapping("/alerts")
    @Operation(operationId = "listMyDiseaseAlerts")
    public ResponseEntity<List<AlertView>> myAlerts(@RequestParam(required = false) String lang,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage,
            Authentication authentication) {
        List<AlertView> body = alerts.mine(UUID.fromString(authentication.getName()),
                CatalogLanguage.resolve(lang, acceptLanguage));
        return personal(body);
    }

    /** One outbreak alert, the target of the notification. */
    @GetMapping("/alerts/{id}")
    @Operation(operationId = "getDiseaseAlert")
    public ResponseEntity<AlertView> alert(@PathVariable UUID id, @RequestParam(required = false) String lang,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage,
            Authentication authentication) {
        return personal(alerts.get(UUID.fromString(authentication.getName()), id,
                CatalogLanguage.resolve(lang, acceptLanguage)));
    }

    private static <T> ResponseEntity<T> personal(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("Vary", "Accept-Language")
                .body(body);
    }

    /**
     * Farmers with a disease per region over the last 7 or 30 days, against the window before. Regions with too
     * few farmers are hidden. The answer is the same for everyone, so the client may keep it for 5 minutes.
     */
    @GetMapping
    @Operation(operationId = "getDiseaseMap")
    public ResponseEntity<DiseaseMapView> get(
            @Parameter(description = "Window length", schema = @Schema(
                    allowableValues = {"7d", "30d"})) @RequestParam(defaultValue = "7d") String period,
            @Parameter(description = "Crop code; only diseases of this crop") @RequestParam(required = false)
            String crop,
            @Parameter(description = "Disease code; the map of this disease only") @RequestParam(required = false)
            String disease,
            @RequestParam(required = false) String lang,
            @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage,
            Authentication authentication) {
        DiseaseMapView view = map.map(UUID.fromString(authentication.getName()), period, crop, disease,
                CatalogLanguage.resolve(lang, acceptLanguage));
        // The names depend on lang and on Accept-Language, so a client cache must tell them apart
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
                .header("Vary", "Accept-Language")
                .body(view);
    }
}
