package kz.agroadvisor.analytics.service;

import java.time.Instant;

/**
 * The two windows of the disease map: the current one is [from, to) and the previous one of the same length is
 * [previousFrom, from).
 */
public record DiseaseMapWindow(Instant previousFrom, Instant from, Instant to) {
}
