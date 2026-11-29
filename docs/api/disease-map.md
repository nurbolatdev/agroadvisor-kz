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

## Limits of the data

- The region of a diagnosis is the region of the farmer's profile at the moment of the diagnosis. A farmer without
  a region in the profile is not on the map.
- A region without a centre is not on the map.
- Only regions are counted. Districts have no data and no borders yet.
- The shapes of the regions are not part of the response: a client draws a marker at the centre until the
  boundaries asset (B17b) exists.
