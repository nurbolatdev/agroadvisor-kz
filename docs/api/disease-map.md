# Disease map

The map of plant diseases by region for farmers and agrochemists. It counts farmers, not photos, and hides every
number that is too small to be anonymous. Decisions and rejected options: [ADR 0014](../adr/0014-disease-map-and-outbreak-alerts.md).

## Map

`GET /api/disease-map` (`operationId` `getDiseaseMap`)

Access: role `FARMER` or `AGROCHEMIST` and the feature `disease_map` (free today, so it can become paid without
a code change). No token is 401; an admin or a missing feature is 403.

| Parameter | Meaning |
| --- | --- |
| `period` | `7d` (default) or `30d`. Anything else, including `season`, is 400 `validation_failed`. |
| `crop` | Crop code. Only diseases of this crop are counted. |
| `disease` | Disease code. The map of this one disease; without it every disease is counted together. |
| `lang` | `ru`, `kk` or `en`; falls back to `Accept-Language`. Only the names depend on it. |

### Response

| Field | Meaning |
| --- | --- |
| `level` | Geography of the cells. Always `region` for now; `district` may come later, so clients must not assume it. |
| `period` | `7d` or `30d`, as asked. |
| `from`, `to` | The window `[from, to)`, UTC. `to` is the start of the current hour, `from = to − 7d` (or `30d`). |
| `generatedAt` | When the numbers were calculated. They are kept up to 15 minutes, so it may be older than `to`. |
| `minCases` | The privacy limit k (3). Fewer farmers than this are hidden. |
| `crop`, `disease` | The filters that were applied, or `null`. |
| `regions` | Regions that have a centre, in the order of the region catalog in the asked language. |
| `diseases` | Diseases for the filter chips: those with at least `minCases` farmers over all regions, most farmers first. |

A region (`regions[]`):

| Field | Meaning |
| --- | --- |
| `regionId`, `code`, `name` | The region; `name` is in the asked language. |
| `latitude`, `longitude` | The centre of the region (its administrative centre), for a marker. |
| `level` | Risk: `none`, `low`, `medium` or `high`. A hidden region is `none`. |
| `cases` | Farmers with the disease in the window; `null` below `minCases`. |
| `confirmedCases` | Of them, farmers whose diagnosis an expert confirmed or corrected; `null` while fewer than `minCases` farmers are confirmed, so a small count is never shown. |
| `growth` | `cases` over the cases of the previous window of the same length, one decimal; `null` while either is below `minCases`. |
| `outbreak` | The disease spreads fast here (see the rules below). |
| `topDisease` | `{code, name}` of the most common disease in the region; `null` when it has fewer than `minCases` farmers. |

A disease (`diseases[]`): `code`, `name`, `cropCode` and `cases`: farmers over the regions where the disease has at least `minCases` farmers. Hidden cells are not added, so the number cannot be compared with the map of the disease to find a hidden cell. A disease is in the list when this sum is at least `minCases`.

### Errors

| Status | `code` | When |
| --- | --- | --- |
| 400 | `validation_failed` | `period` is not `7d` or `30d`. |
| 400 | `unknown_crop` | The crop is not in the catalog. |
| 400 | `unknown_disease` | The disease is not in the catalog, or it is a healthy class or `unknown`. |
| 400 | `disease_crop_mismatch` | The disease belongs to another crop than `crop`. |
| 401 | | No or an invalid token. |
| 403 | | Not a farmer or an agrochemist, or the feature is off. |
| 429 | `rate_limited` | More than 60 requests a minute from one user, cached or not, valid or not. |

The request is counted first, then the filters are checked (codes are trimmed of spaces, but are case sensitive), so a flood of bad filters is limited too. Valid filters are checked before anything is cached, so garbage never becomes a cache key. The error text does not repeat the input.

### Caching

- **Server:** the numbers are cached in Redis in the cache `disease-map` for up to 15 minutes. The key is
  `period:crop:disease:<hour the window ends>` and has no language: ru, kk and en share one calculation, and the
  names are added after the cache. A new hour is a new key; inside an hour only expert decisions change the numbers,
  so a delay of 15 minutes is accepted. The cache is cleared when the backend starts.
- **Client:** `Cache-Control: private, max-age=300`. The answer is the same for everyone, but it is behind a sign-in,
  so shared proxies must not keep it. `Vary: Accept-Language` is set because the names follow the language. The
  mobile app keeps it for 5 minutes.
- **Metric:** the timer `disease_map.compute` measures one calculation; only cache misses run it.

## What counts as a case

- **One farmer is one case.** The count is of distinct farmers per region and disease and window, not of diagnoses:
  one farmer sending five photos of one field is one farmer. The mode "all diseases" counts distinct farmers over
  all diseases, not the sum over diseases.
- **The class of a diagnosis** is the decision of the experts, by the rule of the combined verdict
  (`confirmed` and `corrected` reviews decide; `unclear` does not). Without any deciding review it is the model
  answer, but only when the status is `ok`. A diagnosis whose deciding reviews disagree is disputed and is not
  counted. `low_confidence` without an expert decision, `unknown` and `crop_mismatch` are not counted either.
- Healthy classes and classes that are not in the catalog are not counted.
- **Confirmed** farmers are those with at least one expert-decided diagnosis.
- Community questions are not counted: a question has no disease code, and a question with a diagnosis attached
  is already counted through the diagnosis.

### Windows

`to` is the current time cut to the start of the hour (UTC), `from = to − length`, and the previous window is
`[from − length, from)`. All windows are half-open. The window is in the past, so a diagnosis made in the current
hour is not in it yet.

### Risk and privacy

All limits are in `app.disease-map.*`; the same absolute numbers are used for `7d` and `30d` (farmers do not grow
linearly with the length of the window).

| Rule | Value |
| --- | --- |
| Hidden below | `min-cases` = 3 farmers: `cases`, `confirmedCases`, `growth` are `null`, `level` is `none`, `outbreak` is `false`. 0 and 1–2 farmers look the same, so a hidden cell does not tell that someone is there. |
| `low` | at least 3 |
| `medium` | at least `medium-cases` = 5 |
| `high` | at least `high-cases` = 10, or an outbreak |
| `outbreak` | at least 5 farmers **and** at least `outbreak-growth` = 2.0 times the previous window (a previous window below `min-cases` counts as any small number: the answer does not depend on which one) |
| `growth` | only while the previous window has at least 3 farmers, so the small previous number cannot be recovered from the ratio |

`growth` is always the ratio of all farmers of the region, so in the mode "all diseases" a region may be an outbreak (one disease grew) while `growth` is below 1 (another disease fell); a client should show the outbreak mark from `outbreak`, not from `growth`.

In the mode "all diseases", `outbreak` is true only when one disease of the region is an outbreak; the growth of the sum of different diseases is not an outbreak. The `level` of the region is then `high` for that outbreak, otherwise it follows the number of farmers of the region. The hourly alerts judge outbreaks the same way, per disease, so the map and the alerts agree.

Differences between the numbers of different requests can still hint at a small count (the map of a disease against the map of a crop, for example); the limit `minCases` is a defence against reading a number from one answer, not against a determined analyst. See ADR 0014.

## Alerts

Farmers near an outbreak get one notification. A background job finds the outbreaks, stores each as an alert and
writes the notifications; the endpoints below show the stored alerts. Decisions and rejected options:
[ADR 0014](../adr/0014-disease-map-and-outbreak-alerts.md).

### Endpoints

| Operation | Endpoint | Result |
| --- | --- | --- |
| `listMyDiseaseAlerts` | `GET /api/disease-map/alerts?lang=` | `200`, an array of alerts of the last 7 days in the regions that concern the user, newest first, at most 20. |
| `getDiseaseAlert` | `GET /api/disease-map/alerts/{id}?lang=` | `200`, one alert (the target of the notification); 404 `alert_not_found` for an unknown id. |

Access and rate limit are those of the map: role `FARMER` or `AGROCHEMIST`, the feature `disease_map`, 60 requests a
minute per user (the same counter as the map, every request counts). 401 without a token, 403 for an admin or a
missing feature, 429 `rate_limited`. `lang` is `ru`, `kk` or `en`, falls back to `Accept-Language`; it changes only
the names.

The regions that concern the user are the region of the profile and the regions of the user's fields (an
agrochemist is shown the list by the same rule, by the region of the profile and by their own fields). The list is
**not filtered by crop**: it has every alert of those regions. A `cases` below `minCases` (the limit raised after the
alert was made) is returned as `0`, with `growth` and `confirmedCases` `null`. "The last
7 days" starts at `from` of the 7-day window of the map (the start of the current hour minus 7 days), so the list
and the map use the same rule. An alert holds numbers of the platform, not personal data, so `alerts/{id}` is open to
any user with the role and the feature, not only to the recipients.

Both answers carry `Cache-Control: no-store` (the list depends on the user) and `Vary: Accept-Language`.

### Alert

| Field | Meaning |
| --- | --- |
| `id` | The alert; the `alertId` of the notification. |
| `regionId`, `regionName` | The region; the name is in the asked language. |
| `diseaseCode`, `diseaseName`, `cropCode` | The disease and its crop. |
| `cases` | Farmers with the disease in the window. An alert exists only at `medium-cases` or more. |
| `confirmedCases` | Farmers whose diagnosis an expert confirmed or corrected; `null` while fewer than `minCases`. |
| `growth` | `cases` over the cases of the previous window, one decimal; `null` while the previous window had fewer than `minCases` farmers. The previous number itself (`previousCases`) is stored but never returned. |
| `windowStart`, `windowEnd` | The window `[windowStart, windowEnd)` the job counted, kept with the alert (it does not move). It is the 7-day window of the map: `windowEnd` is the start of the hour of the run. |
| `createdAt` | When the alert was made. |

### Outbreak rule and schedule

- An outbreak is judged **per disease** and region, by the same rule as the map (`DiseaseRisk.outbreak`): at least
  `medium-cases` (5) farmers in the window **and** at least `outbreak-growth` (2.0) times the previous window. A
  previous window below `min-cases` counts as "small": a disease with 5 farmers and 0, 1 or 2 before is an
  outbreak, with 3 before (6 needed) it is not. The sum over several diseases is never judged.
- The window is always the 7 days of the map, ending at the start of the hour of the run, and the previous window
  is the 7 days before it. A run at 10:15 counts the same numbers as the map `7d` of that hour. A diagnosis of the
  current hour is not counted yet.
- **Cooldown:** a region and a disease get at most one alert in `cooldown` (72 hours). The cooldown is counted by
  windows: an alert repeats no earlier than 72 hours after the hour of its window. Even then the same outbreak is
  **not announced again** while the window still overlaps the latest alert of the pair (its `windowEnd` is later
  than the start of the current window), unless the farmers grew by at least `min-cases` over that alert's `cases`.
  Such a skip is counted as `disease_alerts.skipped_cooldown`. An outbreak that returns after its window has left
  is announced again. `alerts.cooldown` must be a whole number of hours, at least one. Alerts are made for every region with an outbreak, also for a region without a centre,
  which is not on the map; the numbers of an alert equal the map `7d` of that hour (the run reads one
  `REPEATABLE READ` snapshot, as the map).
- **Schedule:** `app.disease-map.alerts.cron`, by default `0 15 * * * *` (every hour at :15), zone `Asia/Almaty`.
  The job is off in tests.
- **One transaction per run** under the advisory lock of the database: a second instance that starts at the same
  time leaves at once. The transaction of the run (the lock and the snapshot of the counts) is rolled back when the
  run fails and the run is repeated an hour later; the alerts of the candidates that were committed before the failure
  stay, and the cooldown and the repeat rule make the repetition safe.
- **A failed candidate** (the alert of one region and disease with its notifications) is written in its own short
  transaction, committed whole or not at all: if it fails, it is logged with the region and the disease, counted in
  `disease_alerts.failed`, and the other candidates of the run are kept. Candidates committed before an error outside
  the candidates stay too.

### Who is notified

A user is a recipient when all of this holds:

- the role `farmer` (agrochemists are not warned) and the status `active`;
- the user has a field of the crop of the disease in the region, **or** the region of the profile is the region and
  the user follows the crop (a subscription of the community);
- the user has the feature `disease_map` (checked per user by the feature access service).

A farmer gets **at most one `disease_outbreak` notification in 24 hours**, whatever the number of alerts: one who
was notified in the last 24 hours (from the moment of the run) is left out. The alert is still made and listed in
`GET /alerts`.

A user who matches both ways is notified once. The notification has the type `disease_outbreak` and the reference
`alertId` ([notifications](notifications.md)); it is one per alert and never collapses.

Only the feed row is created. No push provider is connected: the push sender (`LoggingPushSender`) logs that the
push was skipped, so a device gets nothing until a provider exists. The client polls the feed.

### Properties

All are in `application.yml`, prefix `app.disease-map`.

| Property | Default | Meaning |
| --- | --- | --- |
| `min-cases` | 3 | Privacy limit k: fewer farmers hide the numbers of a cell. |
| `medium-cases` | 5 | Level `medium`, and the least count of an outbreak. |
| `high-cases` | 10 | Level `high`. |
| `outbreak-growth` | 2.0 | Times the previous window that makes an outbreak (above 1). |
| `alerts.enabled` | `true` | Whether the hourly job runs (`false` in tests). |
| `alerts.cron` | `0 15 * * * *` | Schedule of the job, zone `Asia/Almaty`. |
| `alerts.cooldown` | `72h` | The least time between two alerts for one region and disease. |

The application does not start when `min-cases` is below 1, the limits are not ordered
`min-cases <= medium-cases <= high-cases`, `outbreak-growth` is not above 1, or `medium-cases` is below
`outbreak-growth * (min-cases - 1)` (a hidden previous window could then pass as a smaller growth than asked).

### Metrics

| Meter | Type | Meaning |
| --- | --- | --- |
| `disease_map.compute` | timer | One calculation of the map numbers; only cache misses run it. |
| `disease_alerts.created` | counter | Alerts made by finished runs. |
| `disease_alerts.notifications` | counter | Notifications written by finished runs. |
| `disease_alerts.skipped_cooldown` | counter | Outbreaks found but skipped: the cooldown, or the same outbreak as the latest alert. |
| `disease_alerts.failed` | counter | Candidates (one region and disease) that failed and were rolled back, and runs that threw as a whole. |

`created`, `notifications` and `skipped_cooldown` grow only after a run commits. `failed` grows by one for every
failed candidate and by one when a run fails as a whole. A run that finds the lock taken changes nothing. Each
finished run also writes one INFO line with the numbers.

### Not done yet

- The notifications are written one by one inside the short transaction of the candidate (a second connection while
  the run holds the lock). With more than about 1000 recipients
  for one alert this should move to batch inserts or an outbox (the same debt as the community notifications).
- The feature check is one query per recipient; fine at the size of the project. Both go under the advisory lock
  (N+1), and the push, when it exists, goes after the commit synchronously in the scheduler thread.
- Nothing deletes old alerts or notifications (retention); the expert-decision CTE of the map reads the whole
  `diagnosis_reviews` table.
- Two instances firing at the same instant could make a duplicate alert (the snapshot is taken by the lock
  statement); a unique key or the lock before the snapshot closes it when a second instance appears.
- Deleting a disease deletes its alerts and their notifications (`ON DELETE CASCADE`).
- No push (see above).

## Clients

The mobile app shows the map (screen 27): a marker per region, filters by disease and period (the crop filter of
the API is not in the screen), and a summary of the chosen region. An outbreak notification opens the map focused
on its alert. The app keeps a response for 5 minutes.

## Limits of the data

- The region of a diagnosis is the region of the farmer's profile at the moment of the diagnosis. A farmer without
  a region in the profile is not on the map.
- A region without a centre is not on the map.
- Only regions are counted. Districts have no data and no borders yet.
- The shapes of the regions are not part of the response: a client draws a marker at the centre until the
  boundaries asset (B17b) exists.
