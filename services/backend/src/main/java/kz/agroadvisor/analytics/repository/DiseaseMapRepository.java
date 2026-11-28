package kz.agroadvisor.analytics.repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Read-only counts for the disease map. A case is one farmer with one disease in one region, not one diagnosis:
 * a farmer who sends five photos of a field is still one case.
 */
@Repository
public class DiseaseMapRepository {

    /**
     * Farmers with a disease in a region. {@code diseaseCode} is {@code null} for the row of the whole region
     * (distinct farmers over all diseases, not the sum of the per-disease rows). {@code confirmedFarmers} are the
     * farmers among them whose diagnosis an expert decided.
     */
    public record CaseCount(long regionId, String diseaseCode, int farmers, int confirmedFarmers) {
    }

    /**
     * The class of a diagnosis is the same as in {@code DiagnosisReviewService.effective}: when experts decided
     * (only {@code confirmed} and {@code corrected}, all alike) their class wins; when they disagree the diagnosis
     * is disputed and not counted; with no deciding review it is the model's {@code top1_code}, and only when the
     * model was sure ({@code status = 'ok'}). The decided rule is copied from {@code AiQualityRepository}: another
     * module is reached through its service only.
     */
    private static final String CASES = """
            WITH decisive AS (
                SELECT r.diagnosis_id, count(DISTINCT r.verdict || ':' || r.correct_code) AS variants,
                       min(r.correct_code) AS code
                FROM diagnosis_reviews r
                WHERE r.verdict <> 'unclear'
                GROUP BY r.diagnosis_id
            ), cases AS (
                SELECT g.user_id, g.region_id,
                       CASE WHEN x.variants = 1 THEN x.code ELSE g.top1_code END AS code,
                       coalesce(x.variants = 1, false) AS decided
                FROM diagnoses g
                LEFT JOIN decisive x ON x.diagnosis_id = g.id
                WHERE g.region_id IS NOT NULL AND g.created_at >= ? AND g.created_at < ?
                  AND (x.variants = 1 OR (x.diagnosis_id IS NULL AND g.status = 'ok'))
            )
            """;

    /** A region that has a centre point for the map; the names come from the catalog, not from here. */
    public record RegionCentre(long id, String code, double latitude, double longitude) {
    }

    private final JdbcTemplate jdbc;

    /** Regions with a centre point, by id; a region without a centre is not on the map. */
    public List<RegionCentre> regionCentres() {
        return jdbc.query("""
                SELECT id, code, latitude, longitude FROM regions
                WHERE latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY id""",
                (rs, i) -> new RegionCentre(rs.getLong("id"), rs.getString("code"), rs.getDouble("latitude"),
                        rs.getDouble("longitude")));
    }

    public DiseaseMapRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Cases per region and disease, plus one row per region for all diseases, for diagnoses made in
     * [from, to). The classes must be in the catalog and not healthy or {@code unknown}. {@code cropCode} and
     * {@code diseaseCode} narrow the count and may be {@code null}.
     */
    public List<CaseCount> counts(Instant from, Instant to, String cropCode, String diseaseCode) {
        return jdbc.query(CASES + """
                SELECT c.region_id, c.code, count(DISTINCT c.user_id) AS farmers,
                       count(DISTINCT c.user_id) FILTER (WHERE c.decided) AS confirmed
                FROM cases c
                JOIN diseases d ON d.code = c.code AND d.kind <> 'healthy' AND d.code <> 'unknown'
                WHERE (?::varchar IS NULL OR d.crop_code = ?) AND (?::varchar IS NULL OR c.code = ?)
                GROUP BY GROUPING SETS ((c.region_id, c.code), (c.region_id))
                ORDER BY c.region_id, c.code""", (rs, i) -> new CaseCount(rs.getLong("region_id"),
                rs.getString("code"), rs.getInt("farmers"), rs.getInt("confirmed")),
                Timestamp.from(from), Timestamp.from(to), cropCode, cropCode, diseaseCode, diseaseCode);
    }
}
