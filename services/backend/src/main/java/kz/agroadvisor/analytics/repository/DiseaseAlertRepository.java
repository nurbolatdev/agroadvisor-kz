package kz.agroadvisor.analytics.repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/**
 * Outbreak alerts of the disease map: written by the hourly job, read for the cooldown, the alert card and the
 * alert list of a farmer. Region and disease names are read here by plain SQL: another module is reached through
 * its service only, and a name is a column.
 */
@Repository
public class DiseaseAlertRepository {

    /**
     * Arbitrary constant that identifies the alert job among the advisory locks of the database; it is not the
     * id of the orphaned photo cleanup.
     */
    static final long ALERT_JOB_LOCK = 0x4147_5241_4C45_5254L;

    /** An alert to store: the counts of the window that made the disease an outbreak in the region. */
    public record NewAlert(long regionId, String diseaseCode, String cropCode, int cases, int confirmedCases,
            int previousCases, Instant windowStart, Instant windowEnd) {
    }

    /** A stored alert: its id and the moment the cooldown counts from. */
    public record Alert(UUID id, Instant createdAt) {
    }

    /** What the latest alert of a disease in a region saw: the end of its window and its farmers. */
    public record LastAlert(Instant windowEnd, int cases) {
    }

    /** An alert with the names in the language asked for; a name falls back to the code. */
    public record AlertRow(UUID id, long regionId, String regionName, String diseaseCode, String diseaseName,
            String cropCode, int cases, int confirmedCases, int previousCases, Instant windowStart,
            Instant windowEnd, Instant createdAt) {
    }

    private static final String SELECT = """
            SELECT a.id, a.region_id, coalesce(r.names ->> ?, r.code) AS region_name, a.disease_code,
                   coalesce(d.names ->> ?, d.code) AS disease_name, a.crop_code, a.cases, a.confirmed_cases,
                   a.previous_cases, a.window_start, a.window_end, a.created_at
            FROM disease_alerts a
            JOIN regions r ON r.id = a.region_id
            JOIN diseases d ON d.code = a.disease_code
            """;

    private static final RowMapper<AlertRow> ROW = (rs, i) -> new AlertRow(rs.getObject("id", UUID.class),
            rs.getLong("region_id"), rs.getString("region_name"), rs.getString("disease_code"),
            rs.getString("disease_name"), rs.getString("crop_code"), rs.getInt("cases"),
            rs.getInt("confirmed_cases"), rs.getInt("previous_cases"),
            rs.getTimestamp("window_start").toInstant(), rs.getTimestamp("window_end").toInstant(),
            rs.getTimestamp("created_at").toInstant());

    private final JdbcTemplate jdbc;

    public DiseaseAlertRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Takes the alert job lock until the end of the current transaction; {@code false} when another transaction
     * holds it. Called outside a transaction the lock is released at once, so call it inside one.
     */
    public boolean tryLock() {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT pg_try_advisory_xact_lock(?)", Boolean.class,
                ALERT_JOB_LOCK));
    }

    /**
     * Whether the region already has an alert for the disease whose window ended strictly after
     * {@code windowEndAfter}. The cooldown is counted by windows, not by the clock of the database, so it does not
     * depend on how far the clocks of the application and the database differ.
     */
    public boolean existsSince(long regionId, String diseaseCode, Instant windowEndAfter) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM disease_alerts
                               WHERE region_id = ? AND disease_code = ? AND window_end > ?)""", Boolean.class,
                regionId, diseaseCode, Timestamp.from(windowEndAfter)));
    }

    /** The latest alert of a disease in a region: where its window ended and how many farmers it counted. */
    public Optional<LastAlert> latest(long regionId, String diseaseCode) {
        return jdbc.query("""
                SELECT window_end, cases FROM disease_alerts
                WHERE region_id = ? AND disease_code = ?
                ORDER BY window_end DESC LIMIT 1""",
                (rs, i) -> new LastAlert(rs.getTimestamp("window_end").toInstant(), rs.getInt("cases")),
                regionId, diseaseCode).stream().findFirst();
    }

    public Alert insert(NewAlert alert) {
        return jdbc.queryForObject("""
                INSERT INTO disease_alerts (region_id, disease_code, crop_code, cases, confirmed_cases,
                                            previous_cases, window_start, window_end)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, created_at""",
                (rs, i) -> new Alert(rs.getObject("id", UUID.class), rs.getTimestamp("created_at").toInstant()),
                alert.regionId(), alert.diseaseCode(), alert.cropCode(), alert.cases(), alert.confirmedCases(),
                alert.previousCases(), Timestamp.from(alert.windowStart()), Timestamp.from(alert.windowEnd()));
    }

    /**
     * Active farmers to warn about an outbreak of a disease of {@code cropCode} in the region: those with a field
     * of the crop there, and those whose profile region is it and who follow the crop in the community. Ordered
     * by id, each user once. A farmer who got an outbreak notification after {@code notifiedSince} is left out:
     * at most one such notification per day, whatever the number of alerts.
     */
    public List<UUID> recipients(long regionId, String cropCode, Instant notifiedSince) {
        return jdbc.queryForList("""
                SELECT u.id
                FROM users u
                WHERE u.status = 'active'
                  AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_code = 'farmer')
                  AND NOT EXISTS (SELECT 1 FROM notifications n
                                  WHERE n.recipient_id = u.id AND n.type = 'disease_outbreak'
                                    AND n.created_at > ?)
                  AND (EXISTS (SELECT 1 FROM fields f
                               WHERE f.owner_id = u.id AND f.region_id = ? AND f.crop_code = ?)
                       OR (u.region_id = ?
                           AND EXISTS (SELECT 1 FROM community_crop_subscriptions s
                                       WHERE s.user_id = u.id AND s.crop_code = ?)))
                ORDER BY u.id""", UUID.class, Timestamp.from(notifiedSince), regionId, cropCode, regionId,
                cropCode);
    }

    /** The crop a disease of the catalog belongs to. */
    public Optional<String> cropOf(String diseaseCode) {
        return jdbc.queryForList("SELECT crop_code FROM diseases WHERE code = ?", String.class, diseaseCode)
                .stream().findFirst();
    }

    /** Regions that concern the user: the profile region and the regions of the fields; none is {@code null}. */
    public Set<Long> regionsOf(UUID user) {
        return new HashSet<>(jdbc.queryForList("""
                SELECT region_id FROM users WHERE id = ? AND region_id IS NOT NULL
                UNION
                SELECT region_id FROM fields WHERE owner_id = ? AND region_id IS NOT NULL""", Long.class, user,
                user));
    }

    public Optional<AlertRow> find(UUID id, String lang) {
        return jdbc.query(SELECT + "WHERE a.id = ?", ROW, lang, lang, id).stream().findFirst();
    }

    /** Alerts of the regions created at or after {@code since}, newest first. */
    public List<AlertRow> recentFor(Collection<Long> regionIds, Instant since, String lang, int limit) {
        if (regionIds.isEmpty()) {
            return List.of();
        }
        String marks = String.join(", ", regionIds.stream().map(id -> "?").toList());
        Object[] args = new Object[regionIds.size() + 4];
        args[0] = lang;
        args[1] = lang;
        int n = 2;
        for (Long id : regionIds) {
            args[n++] = id;
        }
        args[n++] = Timestamp.from(since);
        args[n] = limit;
        return jdbc.query(SELECT + "WHERE a.region_id IN (" + marks + ") AND a.created_at >= ? "
                + "ORDER BY a.created_at DESC, a.id LIMIT ?", ROW, args);
    }
}
