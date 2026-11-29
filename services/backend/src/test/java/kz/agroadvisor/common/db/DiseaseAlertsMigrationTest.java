package kz.agroadvisor.common.db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;

import kz.agroadvisor.TestcontainersConfiguration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

/** The disease alerts and the outbreak notification (V29); each test rolls back its data. */
@SpringBootTest
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@Transactional
class DiseaseAlertsMigrationTest {

    private static final String DISEASE = "potato__alerts_migration_test";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void anAlertNeedsCasesAndConfirmedCasesWithinThem() {
        insertDisease();

        insertAlert(5, 5, 0, 1, 2);
        insertAlert(5, 0, 3, 1, 2);
        assertRejected(() -> insertAlert(5, 6, 0, 1, 2));
        assertRejected(() -> insertAlert(5, -1, 0, 1, 2));
        assertRejected(() -> insertAlert(0, 0, 0, 1, 2));
        assertRejected(() -> insertAlert(5, 0, -1, 1, 2));
    }

    @Test
    void theWindowOfAnAlertMustHaveALength() {
        insertDisease();

        assertRejected(() -> insertAlert(5, 0, 0, 2, 2));
        assertRejected(() -> insertAlert(5, 0, 0, 3, 2));
    }

    @Test
    void anOutbreakNotificationPointsOnlyToAnAlert() {
        UUID user = insertUser("+77050000001");
        UUID alert = insertDiseaseAndAlert();
        UUID question = insertQuestion(user);

        assertRejected(() -> insertOutbreakNotification(user, null, null));
        assertRejected(() -> insertOutbreakNotification(user, alert, question));

        insertOutbreakNotification(user, alert, null);
        insertOutbreakNotification(user, insertAlert(5, 0, 0, 1, 2), null);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notifications WHERE recipient_id = ?",
                Integer.class, user)).isEqualTo(2);
    }

    @Test
    void anOutbreakNotificationHasNoOtherReferenceEvenOneAtATime() {
        UUID user = insertUser("+77050000005");
        UUID alert = insertDiseaseAndAlert();
        // The check is evaluated before the foreign keys, so unknown ids are enough: the error must name the check
        assertCheckRejected("answer_id", user, alert);
        assertCheckRejected("consultation_id", user, alert);
        assertCheckRejected("message_id", user, alert);
        assertCheckRejected("diagnosis_id", user, alert);
        assertCheckRejected("question_id", user, alert);
    }

    @Test
    void otherNotificationTypesCannotPointToAnAlert() {
        UUID user = insertUser("+77050000002");
        UUID alert = insertDiseaseAndAlert();
        UUID question = insertQuestion(user);

        assertRejected(() -> jdbc.update("""
                INSERT INTO notifications (recipient_id, type, question_id, alert_id)
                VALUES (?, 'community_question', ?, ?)
                """, user, question, alert));
        // A type without any reference (the ELSE branch of the check)
        assertRejected(() -> jdbc.update("""
                INSERT INTO notifications (recipient_id, type, alert_id)
                VALUES (?, 'verification_approved', ?)
                """, user, alert));

        jdbc.update("INSERT INTO notifications (recipient_id, type) VALUES (?, 'verification_approved')", user);
    }

    @Test
    void deletingTheAlertDeletesItsNotifications() {
        UUID user = insertUser("+77050000003");
        UUID alert = insertDiseaseAndAlert();
        insertOutbreakNotification(user, alert, null);

        jdbc.update("DELETE FROM disease_alerts WHERE id = ?", alert);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM notifications WHERE recipient_id = ?",
                Integer.class, user)).isZero();
    }

    @Test
    void deletingTheDiseaseDeletesItsAlerts() {
        UUID user = insertUser("+77050000004");
        UUID alert = insertDiseaseAndAlert();
        insertOutbreakNotification(user, alert, null);

        jdbc.update("DELETE FROM diseases WHERE code = ?", DISEASE);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM disease_alerts WHERE id = ?",
                Integer.class, alert)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notifications WHERE recipient_id = ?",
                Integer.class, user)).isZero();
    }

    @Test
    void alertsAreIndexed() {
        assertThat(jdbc.queryForList(
                "SELECT indexname FROM pg_indexes WHERE tablename IN ('disease_alerts', 'notifications')",
                String.class))
                .contains("disease_alerts_region_disease_idx", "disease_alerts_created_idx",
                        "notifications_alert_idx");
        assertThat(jdbc.queryForList("SELECT indexname FROM pg_indexes WHERE tablename = 'fields'", String.class))
                .contains("fields_region_crop_idx");
    }

    private void insertDisease() {
        jdbc.update("""
                INSERT INTO diseases (code, crop_code, kind, names)
                VALUES (?, 'potato', 'fungal', '{"ru": "Test", "kk": "Test", "en": "Test"}'::jsonb)
                """, DISEASE);
    }

    private UUID insertDiseaseAndAlert() {
        insertDisease();
        return insertAlert(5, 0, 0, 1, 2);
    }

    /** The window is given in days after a fixed start, so that a test can build an empty or reversed one. */
    private UUID insertAlert(int cases, int confirmed, int previous, int startDay, int endDay) {
        return jdbc.queryForObject("""
                INSERT INTO disease_alerts (region_id, disease_code, crop_code, cases, confirmed_cases,
                                            previous_cases, window_start, window_end)
                VALUES ((SELECT min(id) FROM regions), ?, 'potato', ?, ?, ?,
                        timestamptz '2026-01-01 00:00+00' + make_interval(days => ?),
                        timestamptz '2026-01-01 00:00+00' + make_interval(days => ?))
                RETURNING id
                """, UUID.class, DISEASE, cases, confirmed, previous, startDay, endDay);
    }

    private UUID insertUser(String phone) {
        return jdbc.queryForObject(
                "INSERT INTO users (phone, password_hash, full_name) VALUES (?, 'x', 'Test') RETURNING id",
                UUID.class, phone);
    }

    private UUID insertQuestion(UUID author) {
        return jdbc.queryForObject("""
                INSERT INTO community_questions (author_id, crop_code, region_id, title, body)
                VALUES (?, 'potato', (SELECT min(id) FROM regions), 'Title', 'Body') RETURNING id
                """, UUID.class, author);
    }

    private void insertOutbreakNotification(UUID recipient, UUID alert, UUID question) {
        jdbc.update("""
                INSERT INTO notifications (recipient_id, type, alert_id, question_id)
                VALUES (?, 'disease_outbreak', ?, ?)
                """, recipient, alert, question);
    }

    /** An outbreak notification with one extra reference column set to a random id is refused by the type check. */
    private void assertCheckRejected(String column, UUID user, UUID alert) {
        jdbc.execute("SAVEPOINT rejected");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO notifications (recipient_id, type, alert_id, " + column
                + ") VALUES (?, 'disease_outbreak', ?, ?)", user, alert, UUID.randomUUID()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("notifications_refs_match_type");
        jdbc.execute("ROLLBACK TO SAVEPOINT rejected");
    }

    /** The test runs in one transaction, so a rejected statement is rolled back to a savepoint. */
    private void assertRejected(Runnable statement) {
        jdbc.execute("SAVEPOINT rejected");
        assertThatThrownBy(statement::run).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.execute("ROLLBACK TO SAVEPOINT rejected");
    }
}
