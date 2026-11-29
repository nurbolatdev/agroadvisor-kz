# ADR 0014: Disease map by region and outbreak alerts

- Status: proposed by the backend developer on 29 Nov 2026; the schema (V28 and V29), the API contract and the
  new dependencies of the module `analytics` are key decisions, so the lead decides in the review of the PR
- Applies to: `services/backend` (`analytics`), later `apps/mobile` (M18) and `apps/admin-web`
- The first part covers the map (first PR); the section "Outbreak alerts" below covers the alerts (second PR, `V29`).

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

## Outbreak alerts

- **A background job, not the diagnosis.** `DiseaseAlertJob` runs every hour at :15 (`Asia/Almaty`), counts the
  7-day window of the map (the same function, so its numbers equal the map `7d` of that hour) and judges every
  disease of every region by the outbreak rule: at least 5 farmers and at least twice the previous window, a hidden
  previous window counting as any small number. Rejected: sending in the transaction of a diagnosis (it slows the
  answer to the farmer, and an outbreak depends on other people's diagnoses) and a `@TransactionalEventListener`
  after the commit of a diagnosis (the same calculation on every diagnosis, and two diagnoses at once make a
  duplicate).
- **One transaction per run under a transaction advisory lock** (`pg_try_advisory_xact_lock`). A second instance
  leaves at once; when a run fails, its transaction (the lock and the snapshot) is rolled back and the run is repeated
  an hour later, while the alerts of the candidates committed before the failure stay (each candidate has its own
  short transaction, see below). Rejected: the session lock
  `PostgresAdvisoryLock` (it belongs to the photo cleanup, holds its own connection and is more than a short
  transaction needs). The counters of the run grow only after the commit.
- **Cooldown of 72 hours per region and disease** (`app.disease-map.alerts.cooldown`), counted by windows: an alert
  blocks the next one while its `window_end` is later than the end of the current window minus 72 hours. Both ends
  are hour-aligned and come from the job, so the cooldown is a whole number of hours and does not depend on how far the
  clocks of the application and the database differ (the creation time would). It makes a repeated run harmless and
  keeps a lasting outbreak from sending a notice every hour; an alert repeats no earlier than 72 hours after the
  hour of its window.
- **No repeat of the same outbreak.** After the cooldown a new alert for the pair is made only when the latest alert
  of the pair does not overlap the current window (its `window_end` is not later than the start of the window) or
  the farmers grew by at least `min-cases` over that alert's `cases`. Without it a lasting outbreak (window of 7 days,
  empty previous window) would be announced again to the same people every 72 hours. A skip is counted in
  `disease_alerts.skipped_cooldown`. The cooldown must be a whole number of hours, at least one (the windows are
  aligned to the hour); the application does not start otherwise.
- **One failed candidate does not stop the run.** The run transaction keeps the lock and the snapshot for the counts,
  and each candidate (the alert and its notifications) is written in its own short transaction (`REQUIRES_NEW`), so
  it is committed whole or not at all. A failure is logged with the region and the disease, counted in
  `disease_alerts.failed` (one per candidate), and the other candidates are kept. The whole run fails only on an
  error outside the candidates; candidates committed before such an error stay (the cooldown makes the repeat safe).
  Rejected: `PROPAGATION_NESTED` (the JPA transaction manager of the application has no savepoints) and raw JDBC
  savepoints (a failure inside the `MANDATORY` notification service marks the outer transaction for rollback, so
  the whole run would fail at the commit anyway). A candidate needs a second database connection while the run holds
  one.
- **One outbreak notification per farmer per day.** A farmer who got a `disease_outbreak` notification in the last
  24 hours (counted from the `now` of the run) is not notified again; the alert is still made and listed in
  `GET /alerts`. Several outbreaks of one crop in one run would otherwise send a farmer a series of notices.
- **The run reads one snapshot:** the transaction is `REPEATABLE READ`, as the map, so both week counts come from the
  same state. The numbers of an alert equal the map `7d` of that hour. An alert is made for any region with a
  disease outbreak, including a region without a centre, which the map does not show.
- **The alert is a table, not only notifications** (`V29` `disease_alerts`). Notifications are the recipient's feed,
  which they read and clear; the cooldown and the alert card need the alert itself. It stores the counts and the
  exact window the job saw (`window_start`, `window_end`, replacing the `period` of the ER model) and the previous
  count, which the API never returns. `notifications.alert_id` points to it (`ON DELETE CASCADE`), and the type
  `disease_outbreak` allows only `alert_id`.
- **Recipients:** active farmers who have a field of the crop of the disease in the region, or the region of the
  profile and a community subscription to that crop, and the feature `disease_map`. Agrochemists are not warned (the
  card says "near your field"). Rejected: every farmer of the region (noise: a potato outbreak is not news for a
  wheat farmer).
- **The notification has the id of the alert only.** The client builds the text and loads the card from
  `GET /api/disease-map/alerts/{id}`; the list `GET /api/disease-map/alerts` shows the alerts of the last 7 days in
  the profile region and the regions of the user's fields. Both answers are `no-store`. The alert holds only
  platform counts, so any user with the feature may open it; `growth` and `confirmedCases` follow the same hiding
  as the map and there is no `previousCases`.
- **Two migrations.** The centres of the regions (`V28`, the map PR) and the alerts (`V29`, the alerts PR) are
  separate: different risk, separate review, separate PRs. One migration was rejected.
- **No push yet.** The feed row is created; the push sender only logs (`LoggingPushSender`), because the provider
  is a separate decision.
- **Observability:** counters `disease_alerts.created`, `disease_alerts.notifications`,
  `disease_alerts.skipped_cooldown`, `disease_alerts.failed` (a candidate or a whole run that failed) and one INFO line
  per finished run.
- **Debt:** with more than about 1000 recipients for one alert the notifications should be inserted in batches or
  through an outbox (as the community notifications); the feature check is one query per recipient.

## Consequences

- The map is empty on a clean database: it takes 3 different farmers in one region to show anything. A demo script
  fills a local stand.
- A farmer without a region in the profile is not on the map.
- Until B17b, a client draws a marker at the centre of the region.
- The cache is per hour: a new hour is a new key, the old keys expire by TTL.

## Known limits (accepted for now, the lead may revisit)

- **Fake accounts.** A case is a distinct user whose profile region is the region. Three or four self-registered
  accounts with one diagnosis each can raise a region to `low`, and five with a small previous window to an
  outbreak. Acceptable for a map for a few hundred users. The alerts do not strengthen this threshold: 3 to 5
  self-registered accounts (with a field or a crop subscription in the region) can already cause a notification to
  real farmers. The lead decides on a stronger rule (an account older than N days, or an expert-confirmed
  diagnosis) before a real push provider is switched on.
- **Who is a farmer.** The count takes any user with a diagnosis, including an agrochemist or a blocked account.
- **Differences of answers** (see above) and the OpenAPI type of nullable references: `topDisease` is described as
  a reference with `type: null`, so the generated TypeScript has no `| null` (the same on four fields of other
  modules). M18 must treat it as `NamedCode | null | undefined`.
- **Cost.** The expert decisions are aggregated over the whole `diagnosis_reviews` table for each of the two
  windows on a cache miss (the CTE in `DiseaseMapRepository`); limit them to the window when the table grows.
- **Alert sending cost.** The notifications and the feature check go one recipient at a time inside the short transaction
  of the candidate, while the run holds the advisory lock on a second connection (N+1), and the push goes after the commit synchronously in the scheduler thread. Above about
  1000 recipients use batch inserts or an outbox and an executor for the push.
- **A second wave soon after an alert.** While the window of the last alert of a region and disease still overlaps
  the current one (up to 7 days), a new alert needs `min-cases` more farmers than the last one; the cooldown of 72
  hours governs only that case. A second wave of the same size inside a week is not announced again.
- **A second disease on the same day.** A farmer gets at most one outbreak notification in 24 hours; the alert of
  the second disease is created and shown in the list, but no notification is sent, and nothing counts the
  suppressed ones. If a farmer deletes the notification, the limit is released.
- **Counters after a failed commit.** The alerts of the candidates are committed on their own; if the transaction of
  the run then fails, `failed` grows but `created` and `notifications` do not, though the rows exist. The run only
  reads, so this is unlikely. A run needs two database connections at once.
- **Retention.** Nothing deletes old `disease_alerts` or `notifications`; add a retention job when the tables grow.
- **Two instances at the same moment.** The snapshot of `REPEATABLE READ` is taken by the first statement, which is
  `pg_try_advisory_xact_lock`; an instance that starts at the same instant as the lock holder commits can read a
  snapshot from before that commit and make a duplicate alert. It needs two instances with the same cron firing at
  once; close it with a unique key or by taking the lock before the snapshot when a second instance is added.
- **Deleting a disease** erases its alerts and their notifications (`ON DELETE CASCADE`); `RESTRICT` was not chosen.
- **The list of alerts** is not filtered by crop: it shows every alert of the regions of the user (profile region and
  fields), also for a crop the user does not grow. An agrochemist sees the list by the region of the profile and by
  their own fields, but is never a recipient. An alert whose `cases` fell below `min-cases` after the limit was raised
  shows `cases = 0` and no growth.

## Rejected, short

Districts and `ST_Within` now; polygons in the database; counting diagnoses; counting community questions; a sliding
window; the language in the cache key; a public map; a new module. For the alerts: sending in the diagnosis
transaction; a listener after the commit of a diagnosis; the session advisory lock; notifying every farmer of the
region; one migration for the centres and the alerts.
