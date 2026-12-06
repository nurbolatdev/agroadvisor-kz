# System architecture

Status column: **done** — exists in the repository and runs; **in progress** — partly built (the text says which part); **planned** — designed but not built yet.

## Components

| Component | Responsibility | Technology | Status |
| --- | --- | --- | --- |
| Mobile app | Registration and sign-in, photo diagnosis, history, reference, fields, agrochemists and chats, requests, notifications, community, shops map, disease map, agro-weather, farm calculator, agrochemist cabinet. Push delivery is not connected; the later screens are not yet checked on devices | React Native (Expo), TypeScript | in progress |
| Admin web | Sign-in, agrochemist verification, diseases, users, AI quality, shops, community moderation and statistics, complaints, invitations of agrochemists and the dashboard numbers on the real API. Only the funnel and time-to-first-advice charts still show demo data | React, TypeScript, Vite | in progress |
| Backend | All modules listed under "Backend modules". Push delivery is a logging stub | Spring Boot, Maven | in progress |
| AI service | Plant disease recognition from photo, photo quality check | Python, FastAPI, PyTorch | done |
| PostgreSQL | Primary data storage (PostGIS image), schema in Flyway migrations | PostgreSQL | done |
| Redis | Caches (`catalog`, `regions`, `weather`, `disease-map`) and request rate limits. Not used for sessions: the API is stateless (JWT) | Redis | done |
| Object storage | Diagnosis photos and agrochemist documents | SeaweedFS (S3 API) | done |
| Weather source | Forecast for the agro-weather screen (ADR 0010) | Open-Meteo, HTTP | done |
| Nginx | Reverse proxy, TLS termination | Nginx | planned (staging) |

## Data flow

Today clients call the backend directly; the proxy in front of it is planned.

```
Mobile app ─┐
            ├──► (Nginx, planned) ──► Backend ──► PostgreSQL
Admin web ──┘                          │  ├────► Redis
                                       │  ├────► Object storage
                                       │  └────► AI service
```

### Photo diagnosis

1. The farmer selects a crop and takes a photo in the mobile app; the request may carry an `Idempotency-Key` (see ADR 0004).
2. The backend validates the request. With a key it claims the key in the database: a repeated key with the same crop and the same photo returns the diagnosis made the first time, a different crop or photo under the same key answers `422 idempotency_key_reused`, and a request still in progress answers `409 request_in_progress`. Without a key there is no claim and no replay. Request rate is limited per user in Redis.
3. The backend sends the image to the AI service with connect and read timeouts and one retry. The worst-case length of a request is computed, and the application refuses to start if it exceeds the claim timeout. The AI service decides the outcome from the model's confidence: a diagnosis, low confidence, unknown, or a crop mismatch.
4. The photo is stored under a fresh object name; one short transaction saves the diagnosis (with the region of the profile at that moment) and releases the claim. Neither the model call nor the storage call happens inside a transaction.
5. A nightly job (03:30, Asia/Almaty) finds photos that no diagnosis refers to. It runs in dry-run mode (it only counts) until it is switched on after a manual check (see ADR 0002).

### Administration

Administrators sign in with a phone or e-mail and a password. The web keeps the access token in memory and the refresh token in the tab's `sessionStorage`. Applications of agrochemists are read and decided through `/api/admin/agrochemists/**`; the other pages use `/api/admin/**` (users, AI quality, shops, community moderation, dashboard) and the disease reference `/api/diseases`. The endpoints that edit crops, diseases and treatments exist, but the web does not use them yet. Every admin call is checked on the server.

## Backend modules

One package per module under `kz.agroadvisor`. The intended layout, written in each `package-info.java`, is `web`, `service`, `repository` and `model` (plus `config` where needed), and a module uses another module only through its `service` package; today a few modules still reach into another one's `model` or `repository` (for example `diagnosis` uses the catalog, `auth` uses the user model).

| Module | State |
| --- | --- |
| `auth`, `users` | done: registration, sign-in, refresh-token rotation with a reuse window (ADR 0003), roles, rate limits, first administrator from the environment, admin user management |
| `catalog` | done: crops, diseases, treatments, regions; admin editing endpoints |
| `diagnosis` | done: see the flow above, plus the agrochemist's and the admin's review of a diagnosis and the AI quality statistics for the admin |
| `verification` | done: agrochemist documents and the admin decision |
| `access` | feature-access layer, minimal |
| `common` | shared pieces: errors, cache, rate limiting, configuration checks, image handling |
| `fields` | done: the farmer's fields (crop, area, point on the map) |
| `consultations` | done: requests, chat messages and photos, WebSocket/STOMP updates (ADR 0009: in-memory broker, one instance) |
| `notifications` | done: in-app feed and push tokens; push delivery is a logging stub |
| `community` | done: questions, answers, votes, best answer, crop subscriptions, reports, moderation, agrochemist invitations (ADR 0012) |
| `shops` | done: shops of the map and shop requests (ADR 0011) |
| `weather` | done: forecast and spraying windows from Open-Meteo, cached in Redis (ADR 0010) |
| `calculations` | done: farm economics per season |
| `analytics` | done: dashboard numbers, community statistics, the disease map by region and outbreak alerts with an hourly job (ADR 0014, proposed) |

## File storage

Photos of plants, consultation photos, community photos and agrochemist documents (diplomas, certificates) are kept in an S3-compatible storage (SeaweedFS), in one bucket, under separate key prefixes (`diagnoses/`, `consultations/`, `community/` and `agrochemist-documents/`); the database stores only object keys. The bucket is private: it has no public read policy, and nothing hands out public or presigned links to its objects. Only the backend reads and writes it, and every read goes through a backend endpoint that checks who is asking for its own area (the owner of a diagnosis, the participants of a consultation, the visibility rules of the community, or an admin for a document under review). A file is therefore never reachable by knowing or guessing its URL. If a separate bucket is needed later (for example for documents), it is configured with `app.documents.bucket`.

## Roles

- **Farmer** — diagnosis, community, map, weather, calculator.
- **Agrochemist** — registers with a diploma or certificate, visible after admin verification, answers consultations. Registration gives a person exactly one of farmer or agrochemist; the database enforces this (migration V17).
- **Admin** — moderation, verification, reference data, analytics. Cannot be chosen at registration; the first one is created at startup from the environment.

## Extensibility

Premium features may be introduced later, so access checks are implemented through a feature-access layer rather than hard-coded role checks.

## Decisions

Architecture decisions are recorded in [docs/adr/](adr/).
