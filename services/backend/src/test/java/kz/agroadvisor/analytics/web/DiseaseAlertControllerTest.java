package kz.agroadvisor.analytics.web;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import kz.agroadvisor.TestcontainersConfiguration;
import kz.agroadvisor.auth.service.JwtService;
import kz.agroadvisor.users.model.Login;
import kz.agroadvisor.users.model.Role;
import kz.agroadvisor.users.model.User;
import kz.agroadvisor.users.repository.UserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
class DiseaseAlertControllerTest {

    private static final String BLIGHT = "potato__late_blight";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserRepository users;
    @Autowired
    private JwtService jwt;
    @Autowired
    private JdbcTemplate jdbc;

    private final List<UUID> created = new ArrayList<>();
    private final List<Long> regions = new ArrayList<>();
    private long profileRegion;
    private long fieldRegion;
    private long otherRegion;
    private UUID farmerId;
    private String farmer;
    private UUID profileAlert;
    private UUID fieldAlert;
    private UUID otherAlert;
    private UUID oldAlert;

    @BeforeEach
    void setUp() {
        profileRegion = region();
        fieldRegion = region();
        otherRegion = region();
        farmer = tokenOf(Role.FARMER);
        farmerId = created.get(0);
        jdbc.update("UPDATE users SET region_id = ? WHERE id = ?", profileRegion, farmerId);
        jdbc.update("""
                INSERT INTO fields (owner_id, name, crop_code, area_ha, area_unit, region_id)
                VALUES (?, 'Field', 'potato', 1, 'ha', ?)""", farmerId, fieldRegion);
        Instant now = Instant.now();
        profileAlert = alert(profileRegion, 6, 3, 1, now);
        fieldAlert = alert(fieldRegion, 8, 4, 4, now.minusSeconds(60));
        otherAlert = alert(otherRegion, 9, 5, 0, now);
        oldAlert = alert(profileRegion, 7, 3, 0, now.minus(8, ChronoUnit.DAYS));
    }

    @AfterEach
    void cleanUp() {
        regions.forEach(id -> jdbc.update("DELETE FROM disease_alerts WHERE region_id = ?", id));
        jdbc.update("DELETE FROM fields WHERE owner_id = ?", farmerId);
        created.forEach(id -> jdbc.update("DELETE FROM users WHERE id = ?", id));
        regions.forEach(id -> jdbc.update("DELETE FROM regions WHERE id = ?", id));
    }

    @Test
    void requiresSignIn() throws Exception {
        mvc.perform(get("/api/disease-map/alerts")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/disease-map/alerts/" + profileAlert)).andExpect(status().isUnauthorized());
    }

    @Test
    void anAdminHasNoAlerts() throws Exception {
        String admin = tokenOf(Role.ADMIN);

        mvc.perform(get("/api/disease-map/alerts").header("Authorization", admin))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/disease-map/alerts/" + profileAlert).header("Authorization", admin))
                .andExpect(status().isForbidden());
    }

    @Test
    void aFarmerSeesTheAlertsOfTheProfileRegionAndOfTheFieldRegionOnly() throws Exception {
        mvc.perform(get("/api/disease-map/alerts").header("Authorization", farmer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id").value(containsInAnyOrder(profileAlert.toString(),
                        fieldAlert.toString())))
                .andExpect(jsonPath("$[0].id").value(profileAlert.toString()))
                .andExpect(jsonPath("$[*].id").value(not(hasItem(otherAlert.toString()))))
                .andExpect(jsonPath("$[*].id").value(not(hasItem(oldAlert.toString()))));
    }

    @Test
    void anAlertCarriesTheCardOfTheMapAndNoPreviousCount() throws Exception {
        mvc.perform(get("/api/disease-map/alerts").header("Authorization", farmer))
                .andExpect(jsonPath("$[0].diseaseCode").value(BLIGHT))
                .andExpect(jsonPath("$[0].cropCode").value("potato"))
                .andExpect(jsonPath("$[0].cases").value(6))
                .andExpect(jsonPath("$[0].windowStart").isString())
                .andExpect(jsonPath("$[0].windowEnd").isString())
                .andExpect(jsonPath("$[0].createdAt").isString())
                .andExpect(jsonPath("$[0].previousCases").doesNotExist());
    }

    @Test
    void theGrowthIsHiddenWhilePreviousWindowIsBelowTheLimitAndShownOtherwise() throws Exception {
        // 6 against 1 farmer before: the small number must not be recoverable
        mvc.perform(get("/api/disease-map/alerts/" + profileAlert).header("Authorization", farmer))
                .andExpect(jsonPath("$.growth").value((Object) null))
                .andExpect(jsonPath("$.confirmedCases").value(3));
        // 8 against 4 before is 2.0
        mvc.perform(get("/api/disease-map/alerts/" + fieldAlert).header("Authorization", farmer))
                .andExpect(jsonPath("$.growth").value(2.0))
                .andExpect(jsonPath("$.confirmedCases").value(4));
    }

    @Test
    void confirmedCasesAreHiddenWhileFewerThanTheLimit() throws Exception {
        // 7 farmers, 2 of them confirmed: 2 is below the limit of 3, so it must not be shown
        UUID alert = alert(profileRegion, 7, 2, 0, Instant.now());

        mvc.perform(get("/api/disease-map/alerts/" + alert).header("Authorization", farmer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cases").value(7))
                .andExpect(jsonPath("$.confirmedCases").value((Object) null));
    }

    @Test
    void anAlertBelowTheLimitShowsNoNumberAndOneAtTheLimitIsShownAsIs() throws Exception {
        // Below k = 3 (as if the limit was raised after the alert): no count, no growth, no confirmed count
        UUID hidden = alert(profileRegion, 2, 2, 0, Instant.now());
        mvc.perform(get("/api/disease-map/alerts/" + hidden).header("Authorization", farmer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cases").value(0))
                .andExpect(jsonPath("$.growth").value((Object) null))
                .andExpect(jsonPath("$.confirmedCases").value((Object) null));

        // At the limit the values are given as they are: 3 farmers, all confirmed, 3 before (x1.0)
        UUID shown = alert(profileRegion, 3, 3, 3, Instant.now());
        mvc.perform(get("/api/disease-map/alerts/" + shown).header("Authorization", farmer))
                .andExpect(jsonPath("$.cases").value(3))
                .andExpect(jsonPath("$.growth").value(1.0))
                .andExpect(jsonPath("$.confirmedCases").value(3));
    }

    @Test
    void theSixtyFirstAskInAMinuteIsRefused() throws Exception {
        // The limit counts per clock minute: do not let the 61 requests straddle a minute boundary
        long second = Instant.now().getEpochSecond() % 60;
        if (second > 40) {
            Thread.sleep((61 - second) * 1000);
        }
        for (int i = 0; i < 60; i++) {
            mvc.perform(get("/api/disease-map/alerts").header("Authorization", farmer)).andExpect(status().isOk());
        }

        mvc.perform(get("/api/disease-map/alerts").header("Authorization", farmer))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(get("/api/disease-map/alerts").header("Authorization", tokenOf(Role.FARMER)))
                .andExpect(status().isOk());
    }

    @Test
    void anAgrochemistOpensAnAlertById() throws Exception {
        mvc.perform(get("/api/disease-map/alerts/" + otherAlert).header("Authorization", tokenOf(Role.AGROCHEMIST)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(otherAlert.toString()));
    }

    @Test
    void anUnknownAlertIsNotFound() throws Exception {
        mvc.perform(get("/api/disease-map/alerts/" + UUID.randomUUID()).header("Authorization", farmer))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("alert_not_found"));
    }

    @Test
    void bothAnswersAreForTheAskerOnly() throws Exception {
        mvc.perform(get("/api/disease-map/alerts").header("Authorization", farmer))
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(header().string("Vary", containsString("Accept-Language")));
        mvc.perform(get("/api/disease-map/alerts/" + profileAlert).header("Authorization", farmer))
                .andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    @Test
    void theNamesFollowTheLanguage() throws Exception {
        mvc.perform(get("/api/disease-map/alerts/" + profileAlert).header("Authorization", farmer)
                .param("lang", "kk"))
                .andExpect(jsonPath("$.regionName").value("Аймақ"));
    }

    private long region() {
        long id = jdbc.queryForObject("""
                INSERT INTO regions (code, names)
                VALUES (?, '{"ru": "Область", "kk": "Аймақ", "en": "Region"}') RETURNING id""", Long.class,
                "da-" + UUID.randomUUID());
        regions.add(id);
        return id;
    }

    private UUID alert(long region, int cases, int confirmed, int previous, Instant createdAt) {
        Instant end = createdAt.truncatedTo(ChronoUnit.HOURS);
        return jdbc.queryForObject("""
                INSERT INTO disease_alerts (region_id, disease_code, crop_code, cases, confirmed_cases,
                                            previous_cases, window_start, window_end, created_at)
                VALUES (?, ?, 'potato', ?, ?, ?, ?, ?, ?) RETURNING id""", UUID.class, region, BLIGHT, cases,
                confirmed, previous, Timestamp.from(end.minus(7, ChronoUnit.DAYS)), Timestamp.from(end),
                Timestamp.from(createdAt));
    }

    private String tokenOf(Role role) {
        String phone = "+7703" + (1_000_000 + (int) (Math.random() * 8_999_999));
        User user = users.saveAndFlush(new User(Login.parse(phone), "x", "Test", "ru", Set.of(role)));
        created.add(user.getId());
        return "Bearer " + jwt.issueAccessToken(user.getId());
    }
}
