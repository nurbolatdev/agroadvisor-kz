package kz.agroadvisor.analytics.service;

import com.fasterxml.jackson.annotation.JsonValue;

/** The risk of one cell of the map as the API shows it; {@code none} also stands for a hidden cell. */
public enum DiseaseRiskLevel {
    NONE("none"),
    LOW("low"),
    MEDIUM("medium"),
    HIGH("high");

    private final String code;

    DiseaseRiskLevel(String code) {
        this.code = code;
    }

    @JsonValue
    public String code() {
        return code;
    }

    static DiseaseRiskLevel of(DiseaseRisk.Level level) {
        return valueOf(level.name());
    }
}
