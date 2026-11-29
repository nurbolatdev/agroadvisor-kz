package kz.agroadvisor.analytics.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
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

import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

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
class DiseaseMapControllerTest {

    private static final String BLIGHT = "potato__late_blight";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private UserRepository users;
    @Autowired
    private JwtService jwt;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private CacheManager caches;
    @Autowired
    private MeterRegistry meters;

    private final List<UUID> created = new ArrayList<>();
    private String farmer;
    private long busy;
    private long quiet;
    private String busyCode;
    private String quietCode;

    @BeforeEach
    void setUp() {
        caches.getCache("disease-map").clear();
        farmer = tokenOf(Role.FARMER);
        busyCode = "tm-" + UUID.randomUUID();
        quietCode = "tm-" + UUID.randomUUID();
        busy = region(busyCode, "Занятая", "Бос емес");
        quiet = region(quietCode, "Тихая", "Тыныш");
        // The names come from the cached region catalog, which does not know the regions just inserted
        caches.getCache("regions").clear();
        // The window ends at the start of the hour, so the diagnoses are a day old, not new
        Instant yesterday = Instant.now().minus(1, ChronoUnit.DAYS);
        for (int i = 0; i < 3; i++) {
            diagnosis(farmerIn(busy), yesterday);
        }
        for (int i = 0; i < 2; i++) {
            diagnosis(farmerIn(quiet), yesterday);
        }
    }

    @AfterEach
    void cleanUp() {
        created.forEach(id -> jdbc.update("DELETE FROM users WHERE id = ?", id));
        jdbc.update("DELETE FROM regions WHERE id IN (?, ?)", busy, quiet);
        caches.getCache("regions").clear();
    }

    @Test
    void requiresSignIn() throws Exception {
        mvc.perform(get("/api/disease-map")).andExpect(status().isUnauthorized());
    }

    @Test
    void anAdminHasNoMapOfTheFarmers() throws Exception {
        mvc.perform(get("/api/disease-map").header("Authorization", tokenOf(Role.ADMIN)))
                .andExpect(status().isForbidden());
    }

    @Test
    void anAgrochemistSeesTheMap() throws Exception {
        mvc.perform(get("/api/disease-map").header("Authorization", tokenOf(Role.AGROCHEMIST)))
                .andExpect(status().isOk());
    }

    @Test
    void refusesWhatIsNotAPeriodACropOrADiseaseOfThatCrop() throws Exception {
        asFarmer("period", "season").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("validation_failed"));
        asFarmer("crop", "banana").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("unknown_crop"));
        asFarmer("disease", "potato__healthy").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("unknown_disease"));
        mvc.perform(get("/api/disease-map").header("Authorization", farmer)
                .param("crop", "potato").param("disease", "tomato__early_blight"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("disease_crop_mismatch"));
    }

    @Test
    void showsAnOwnRegionWithThreeFarmersAndHidesOneWithTwo() throws Exception {
        asFarmer("period", "7d").andExpect(status().isOk())
                .andExpect(jsonPath("$.level").value("region"))
                .andExpect(jsonPath("$.generatedAt").isString())
                .andExpect(jsonPath("$.minCases").value(3))
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].level").value(contains("low")))
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].cases").value(contains(3)))
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].topDisease.code")
                        .value(contains(BLIGHT)))
                .andExpect(jsonPath("$.regions[?(@.code=='" + quietCode + "')].level").value(contains("none")))
                .andExpect(jsonPath("$.regions[?(@.code=='" + quietCode + "')].cases")
                        .value(contains((Object) null)))
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].latitude").value(contains(51.5)));
    }

    @Test
    void theWindowEndsAtTheStartOfAnHour() throws Exception {
        String body = asFarmer().andReturn().getResponse().getContentAsString();
        String to = com.jayway.jsonpath.JsonPath.read(body, "$.to");
        String from = com.jayway.jsonpath.JsonPath.read(body, "$.from");

        assertThat(Instant.parse(to)).isEqualTo(Instant.parse(to).truncatedTo(ChronoUnit.HOURS));
        assertThat(Instant.parse(from)).isEqualTo(Instant.parse(to).minus(7, ChronoUnit.DAYS));
    }

    @Test
    void oneCalculationServesEveryLanguageAndEveryRepeat() throws Exception {
        long before = computations();

        asFarmer("lang", "ru").andExpect(status().isOk())
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].name").value(contains("Занятая")));
        asFarmer("lang", "kk").andExpect(status().isOk())
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].name").value(contains("Бос емес")));
        asFarmer("lang", "ru").andExpect(status().isOk());

        assertThat(computations() - before).isEqualTo(1);
    }

    @Test
    void anotherFilterIsAnotherCalculation() throws Exception {
        long before = computations();

        asFarmer("crop", "potato").andExpect(status().isOk())
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].cases").value(contains(3)))
                .andExpect(jsonPath("$.diseases[*].code").value(org.hamcrest.Matchers.hasItem(BLIGHT)));
        asFarmer("crop", "corn").andExpect(status().isOk())
                .andExpect(jsonPath("$.regions[?(@.code=='" + busyCode + "')].level").value(contains("none")));

        assertThat(computations() - before).isEqualTo(2);
    }

    @Test
    void theAnswerMayBeKeptByTheClientForFiveMinutesButNotByProxies() throws Exception {
        asFarmer().andExpect(header().string("Cache-Control", "max-age=300, private"))
                .andExpect(header().string("Vary", org.hamcrest.Matchers.containsString("Accept-Language")));
    }

    @Test
    void theSixtyFirstAskInAMinuteIsRefused() throws Exception {
        // The limit counts per clock minute: do not let the 61 requests straddle a minute boundary
        long second = Instant.now().getEpochSecond() % 60;
        if (second > 40) {
            Thread.sleep((61 - second) * 1000);
        }
        for (int i = 0; i < 60; i++) {
            mvc.perform(get("/api/disease-map").header("Authorization", farmer)).andExpect(status().isOk());
        }

        mvc.perform(get("/api/disease-map").header("Authorization", farmer))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(get("/api/disease-map").header("Authorization", tokenOf(Role.FARMER)))
                .andExpect(status().isOk());
    }

    private ResultActions asFarmer(String... params) throws Exception {
        var request = get("/api/disease-map").header("Authorization", farmer);
        for (int i = 0; i < params.length; i += 2) {
            request = request.param(params[i], params[i + 1]);
        }
        return mvc.perform(request);
    }

    private long computations() {
        return meters.get("disease_map.compute").timer().count();
    }

    private long region(String code, String ru, String kk) {
        return jdbc.queryForObject("""
                INSERT INTO regions (code, names, latitude, longitude)
                VALUES (?, ?::jsonb, 51.5, 70.25) RETURNING id""", Long.class, code,
                "{\"ru\": \"" + ru + "\", \"kk\": \"" + kk + "\", \"en\": \"" + ru + "\"}");
    }

    private UUID farmerIn(long region) {
        UUID id = jdbc.queryForObject("""
                INSERT INTO users (phone, password_hash, full_name, region_id)
                VALUES (?, 'x', 'Map test', ?) RETURNING id""", UUID.class,
                "+7706" + (1000000 + Math.abs(UUID.randomUUID().hashCode() % 9000000)), region);
        created.add(id);
        return id;
    }

    private void diagnosis(UUID user, Instant at) {
        long region = jdbc.queryForObject("SELECT region_id FROM users WHERE id = ?", Long.class, user);
        jdbc.update("""
                INSERT INTO diagnoses (user_id, crop_code, photo_key, status, top1_code, top1_confidence,
                                       model_version, classes_version, region_id, created_at)
                VALUES (?, 'potato', ?, 'ok', ?, 0.9, 'test', 1, ?, ?)""", user, "test-map/" + UUID.randomUUID(),
                BLIGHT, region, Timestamp.from(at));
    }

    private String tokenOf(Role role) {
        String phone = "+7702" + (1_000_000 + (int) (Math.random() * 8_999_999));
        User user = users.saveAndFlush(new User(Login.parse(phone), "x", "Test", "ru", Set.of(role)));
        created.add(user.getId());
        return "Bearer " + jwt.issueAccessToken(user.getId());
    }
}
