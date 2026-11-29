package kz.agroadvisor.analytics.service;

/** Error codes of the disease map. */
public final class DiseaseMapErrors {

    /** The crop filter is not a crop of the catalog (400). */
    public static final String UNKNOWN_CROP = "unknown_crop";
    /** The disease filter is not a disease of the catalog, or it is a healthy class (400). */
    public static final String UNKNOWN_DISEASE = "unknown_disease";
    /** The disease filter belongs to another crop than the crop filter (400). */
    public static final String DISEASE_CROP_MISMATCH = "disease_crop_mismatch";

    /** There is no alert with this id (404). */
    public static final String ALERT_NOT_FOUND = "alert_not_found";

    private DiseaseMapErrors() {
    }
}
