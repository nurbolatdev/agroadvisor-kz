package kz.agroadvisor.analytics.service;

import kz.agroadvisor.analytics.config.DiseaseMapProperties;
import kz.agroadvisor.analytics.service.DiseaseRisk.Cell;
import kz.agroadvisor.analytics.service.DiseaseRisk.Level;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DiseaseRiskTest {

    private final DiseaseRisk risk = new DiseaseRisk(DiseaseMapProperties.defaults());

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 2})
    void aCellBelowTheMinimumIsHiddenWithoutAnyNumber(int cases) {
        Cell cell = risk.assess(cases, cases, 20);

        assertThat(cell.visible()).isFalse();
        assertThat(cell.level()).isEqualTo(Level.NONE);
        assertThat(cell.cases()).isNull();
        assertThat(cell.confirmed()).isNull();
        assertThat(cell.growth()).isNull();
        assertThat(cell.outbreak()).isFalse();
    }

    @Test
    void thresholdsGiveLowMediumAndHigh() {
        assertThat(risk.assess(3, 1, 3).level()).isEqualTo(Level.LOW);
        assertThat(risk.assess(4, 0, 4).level()).isEqualTo(Level.LOW);
        assertThat(risk.assess(5, 2, 5).level()).isEqualTo(Level.MEDIUM);
        assertThat(risk.assess(9, 2, 9).level()).isEqualTo(Level.MEDIUM);
        assertThat(risk.assess(10, 2, 10).level()).isEqualTo(Level.HIGH);
        assertThat(risk.assess(5, 2, 5).cases()).isEqualTo(5);
        assertThat(risk.assess(5, 3, 5).confirmed()).isEqualTo(3);
    }

    @Test
    void fewerConfirmedFarmersThanTheLimitAreNotShown() {
        assertThat(risk.assess(5, 2, 5).confirmed()).isNull();
        assertThat(risk.assess(5, 0, 5).confirmed()).isNull();
    }

    @Test
    void aHiddenPreviousWindowGivesTheSameAnswerWhateverTheSmallNumberWas() {
        // The number before is hidden below the limit, so it must not change the outbreak flag
        assertThat(risk.outbreak(5, 0)).isEqualTo(risk.outbreak(5, 1)).isEqualTo(risk.outbreak(5, 2)).isTrue();
        var strictRisk = new DiseaseRisk(new kz.agroadvisor.analytics.config.DiseaseMapProperties(3, 10, 20, 5.0, null));
        assertThat(strictRisk.outbreak(10, 1)).isEqualTo(strictRisk.outbreak(10, 2)).isTrue();
    }

    @Test
    void anOutbreakAgainstASmallPreviousWindowIsHighAndDoesNotRevealThePreviousCount() {
        Cell cell = risk.assess(5, 0, 2);

        assertThat(cell.outbreak()).isTrue();
        assertThat(cell.level()).isEqualTo(Level.HIGH);
        assertThat(cell.growth()).isNull();
    }

    @Test
    void doublingAgainstAVisiblePreviousWindowIsAnOutbreakWithGrowth() {
        Cell cell = risk.assess(6, 0, 3);

        assertThat(cell.outbreak()).isTrue();
        assertThat(cell.level()).isEqualTo(Level.HIGH);
        assertThat(cell.growth()).isEqualTo(2.0);
    }

    @Test
    void lessThanDoublingIsNotAnOutbreak() {
        Cell cell = risk.assess(5, 0, 3);

        assertThat(cell.outbreak()).isFalse();
        assertThat(cell.level()).isEqualTo(Level.MEDIUM);
        assertThat(cell.growth()).isEqualTo(1.7);
    }

    @Test
    void belowTheMediumThresholdIsNeverAnOutbreakEvenFromZero() {
        Cell cell = risk.assess(4, 0, 0);

        assertThat(cell.outbreak()).isFalse();
        assertThat(cell.level()).isEqualTo(Level.LOW);
        assertThat(cell.growth()).isNull();
        assertThat(risk.outbreak(4, 0)).isFalse();
        assertThat(risk.outbreak(5, 0)).isTrue();
    }

    @Test
    void invalidPropertiesAreRejected() {
        assertThatThrownBy(() -> new DiseaseMapProperties(0, 5, 10, 2.0, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties(3, 2, 10, 2.0, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties(3, 5, 4, 2.0, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties(3, 5, 10, 1.0, null))
                .isInstanceOf(IllegalArgumentException.class);
        // 5 farmers against a hidden previous window of 2 would be called an outbreak at x2.5, but the limit is x5
        assertThatThrownBy(() -> new DiseaseMapProperties(3, 5, 10, 5.0, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theCooldownIsAWholeNumberOfHours() {        String cron = "0 15 * * * *";

        assertThat(new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ofHours(1)).cooldown()).hasHours(1);
        assertThat(new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ofHours(48)).cooldown())
                .hasHours(48);
        assertThatThrownBy(() -> new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ofMinutes(30)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ofMinutes(90)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ofHours(1).plusNanos(1)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new DiseaseMapProperties.Alerts(true, cron, java.time.Duration.ZERO))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void defaultsMatchTheDecision() {
        DiseaseMapProperties defaults = DiseaseMapProperties.defaults();

        assertThat(defaults.minCases()).isEqualTo(3);
        assertThat(defaults.mediumCases()).isEqualTo(5);
        assertThat(defaults.highCases()).isEqualTo(10);
        assertThat(defaults.outbreakGrowth()).isEqualTo(2.0);
        assertThat(defaults.alerts().enabled()).isTrue();
        assertThat(defaults.alerts().cron()).isEqualTo("0 15 * * * *");
        assertThat(defaults.alerts().cooldown()).hasHours(72);
    }
}
