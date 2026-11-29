package kz.agroadvisor.analytics.service;

import com.fasterxml.jackson.annotation.JsonValue;

/**
 * The geography the map is drawn at. Only regions for now; districts can be added later without changing the
 * shape of the answer. Not the risk of a cell, see {@link DiseaseRiskLevel}.
 */
public enum DiseaseMapLevel {
    REGION("region");

    private final String code;

    DiseaseMapLevel(String code) {
        this.code = code;
    }

    @JsonValue
    public String code() {
        return code;
    }
}
