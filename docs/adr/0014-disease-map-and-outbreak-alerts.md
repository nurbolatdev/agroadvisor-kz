# ADR 0014: Disease map by region and outbreak alerts

- Status: proposed by the backend developer on 29 Nov 2026; the schema (V28, later V29), the API contract and the
  new dependencies of the module `analytics` are key decisions, so the lead decides in the review of the PR
- Applies to: `services/backend` (`analytics`), later `apps/mobile` (M18) and `apps/admin-web`
- This ADR covers the map (first PR). The alerts (second PR) add their own section when they are built.

## Context

Farmers and agrochemists need a map of diseases by region with a level of risk, and farmers near an outbreak need
a notice. The data is thin: `districts` is empty, `diagnoses.district_id` and `location` are never written, and the
only geographic fact of a diagnosis is `region_id`, a copy of the region of the farmer's profile.

## Decision

- **The unit of the map is the region.** The cell is `(level, id)` and the response says `level: "region"`, so
  districts can be added later without breaking clients. A map by districts with `ST_Within`, as in the ER model,
  was rejected: there are no districts, no borders and no point on a diagnosis, and they need a separate task and
  a licence for the geodata.
- **The geometry in this task is one point per region.** V28 adds `regions.latitude` and `regions.longitude`
  (both or neither, ranges checked) and fills the 10 regions of V16 with their administrative centres, the same
  values as `REGION_CENTERS` in the mobile app. They are nullable, because tests and later migrations insert regions
  without a centre; a region without a centre is not on the map.
- **Polygons are a separate task, B17b, and are not in the database.** The shapes are a static simplified GeoJSON
  asset, `apps/mobile/assets/geo/kz-regions.geojson` and `apps/admin-web/public/geo/kz-regions.geojson`, with
  `properties.code = regions.code`, simplified with mapshaper to at most 150 KB. The client joins the numbers of the
  API to the shapes by `code` (a MapLibre `FillLayer` with `match` or feature-state). The source is HDX COD-AB
  Kazakhstan or geoBoundaries; B17b checks the licence and the attribution. The risk is the reform of 2022 (Abai,
  Jetisu, Ulytau): the borders of the source must match the 10 codes of V16, otherwise the lead decides.
  Rejected: PostGIS polygons in `regions` (a migration of hundreds of KB, a heavier API, and borders do not change
  between releases) and polygons in this PR (a new source of data and a licence).
- **A case is a farmer, not a diagnosis.** `count(DISTINCT user_id)` per region, disease and window. One farmer
  may send five photos a minute of one field; counting photos would fake an outbreak and make the privacy limit
  meaningless.
- **The class of a diagnosis follows the rule of the combined verdict** (`DiagnosisReviewService.effective`): the
  experts decide, otherwise the model answer with status `ok`; disputed diagnoses, `low_confidence` without an
  expert, `unknown` and healthy classes are not counted. The SQL is copied into `analytics` with a reference and
  tests for the same cases, because a module may use another module only through its `service` package; a shared
  SQL is a separate refactoring (debt, next to the advisory lock copied between modules).
- **Community questions are not counted.** A question has a crop but no disease; a question with a diagnosis is
  already counted. This differs from the ER model ("confirmed diagnoses and posts").
- **Windows end at the start of the hour (UTC).** `to` is `now` cut to the hour, `from = to − length`, the previous
  window is `[from − length, from)`. All clients and the alert job use the same function. Rejected: a sliding window
  from `now`, which gives different numbers in one minute and a cache without a mark of age. `season` is not
  supported: an outbreak is a weekly notion and growth against the last season means nothing.
- **Privacy: k-hiding.** Fewer than 3 farmers in a cell hides all its numbers, and growth is shown only when the
  previous window has at least 3 farmers too. 0 and 1–2 look the same, and a small previous number cannot be
  recovered from a ratio. The limits are properties `app.disease-map.*`, the same for `7d` and `30d`; scaling by
  the length of the window was rejected because distinct farmers do not grow linearly.
- **The outbreak is a property of one disease.** In the mode "all diseases" the region is an outbreak only when one
  disease is; the growth of the sum of different diseases is not counted, so the map and the alerts (per disease)
  agree. `confirmedCases` is shown only from `min-cases`, and the number of a disease in the chip list adds only
  the cells that are shown. A previous window below `min-cases` counts as any small number for the outbreak flag.
  Residual risk, accepted: comparing answers of different filters (a disease against a crop) may still hint at a
  small count. Stronger defences (noise, rounding, rate limits per pair of queries) were not adopted for the size
  of this project; the lead may revisit.
- **The numbers are cached in Redis without the language.** `DiseaseMapCalculator.compute` is `@Cacheable` with the
  key `period:crop:disease:toHour` and `sync = true`; the names of regions and diseases are added after the cache
  by `DiseaseMapService` from the catalogs that are cached already. Rejected: the language in the key (three equal
  calculations and three entries per window) and names in the SQL (a copy of the catalog). The TTL is 15 minutes;
  within an hour only expert decisions change the numbers, so the delay is accepted. The rate limit (60 a minute)
  is outside the cached method, so a cache hit does not skip it (the same as `WeatherService` and `ForecastCache`).
- **The filters are checked before the cache** against the cached catalogs: 400 `unknown_crop`, `unknown_disease`,
  `disease_crop_mismatch`. An empty answer to garbage was rejected: it fills the cache with keys.
- **Access:** `FARMER` or `AGROCHEMIST` and the feature `disease_map`. A public map was rejected: the data belongs to
  the platform and the feature stays under feature access for a possible paid plan. An admin version without hiding
  (the geography of "AI quality") is a later step on the same service.
- **Headers:** `Cache-Control: private, max-age=300` for the map. The client keeps it 5 minutes (`staleTime`).
- **Observability:** a Micrometer timer `disease_map.compute`; no new dependency, Actuator is on already.
- **Module:** everything stays in `analytics`, whose `package-info` already names the disease map. A new module
  `outbreaks` was rejected: counting and alerts would share the counting rule through a copy.

## Consequences

- The map is empty on a clean database: it takes 3 different farmers in one region to show anything. A demo script
  fills a local stand.
- A farmer without a region in the profile is not on the map.
- Until B17b, a client draws a marker at the centre of the region.
- The cache is per hour: a new hour is a new key, the old keys expire by TTL.

## Known limits (accepted for now, the lead may revisit)

- **Fake accounts.** A case is a distinct user whose profile region is the region. Three or four self-registered
  accounts with one diagnosis each can raise a region to `low`, and five with a small previous window to an
  outbreak. Acceptable for a map for a few hundred users; the alerts of the second PR push notifications, so they
  need a stronger rule first (an account older than N days, or an expert-confirmed diagnosis).
- **Who is a farmer.** The count takes any user with a diagnosis, including an agrochemist or a blocked account.
- **Differences of answers** (see above) and the OpenAPI type of nullable references: `topDisease` is described as
  a reference with `type: null`, so the generated TypeScript has no `| null` (the same on four fields of other
  modules). M18 must treat it as `NamedCode | null | undefined`.
- **Cost.** The expert decisions are aggregated over the whole `diagnosis_reviews` table for each of the two
  windows on a cache miss; limit them to the window when the table grows.

## Rejected, short

Districts and `ST_Within` now; polygons in the database; counting diagnoses; counting community questions; a sliding
window; the language in the cache key; a public map; a new module.
