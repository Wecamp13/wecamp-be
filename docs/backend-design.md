# Backend Design — Presentation Guide

This guide is organized around the topics to present and explain. It reflects the current `wecamp-be` source code; implementation gaps and decisions that are not finalized are called out explicitly.

## Prepare to Show

### 1. Backend Folder Structure

```text
wecamp-be/
├── src/
│   ├── main.ts                  # Bootstrap: /api prefix, pipes, filters, interceptor, CORS, Swagger
│   ├── app.module.ts            # Root module: config, PostgreSQL, i18n, feature modules, schedules
│   ├── app.controller.ts        # Sample GET /api route
│   ├── app.service.ts
│   ├── modules/
│   │   ├── auth/                # Login, register, refresh, logout, Google OAuth
│   │   │   ├── dto/             # login, register, refresh, logout
│   │   │   ├── entities/        # user_tokens, oauth_accounts
│   │   │   ├── guards/          # JwtAuthGuard, RolesGuard, GoogleAuthGuard
│   │   │   └── strategies/      # JWT strategy, Google OAuth strategy
│   │   ├── users/               # ADMIN user management
│   │   ├── roles/               # ADMIN role read/update
│   │   ├── clinics/             # Public clinic lookup, ADMIN management, CUSTOMER registration
│   │   │   ├── dto/ entities/   # clinic, clinic_admin (clinic_admins join table)
│   │   │   ├── clinics-auth.reader.ts          # Optional Bearer-token reader for public routes
│   │   │   ├── parse-clinic-id.pipe.ts
│   │   │   └── *-exception.filter.ts           # Access and query error localization
│   │   ├── clinic-services/     # Services offered by a clinic
│   │   │   ├── dto/ entities/
│   │   │   ├── guards/          # ClinicAssignmentGuard, PatchClinicServiceBodyGuard
│   │   │   ├── clinic-service-status.service.ts
│   │   │   └── parse-*.pipe.ts
│   │   ├── pets/                # Customer-owned pet profiles with soft delete
│   │   │   ├── dto/ entities/ enums/
│   │   │   ├── parse-pet-id.pipe.ts
│   │   │   └── pets-access-exception.filter.ts
│   │   ├── appointments/        # Booking creation and scoped listing
│   │   │   ├── dto/ entities/ enums/
│   │   │   ├── appointment-scope.ts            # Role/clinic scope for list queries
│   │   │   ├── appointment-transitions.ts      # Status-transition role matrix
│   │   │   ├── appointment-transition.service.ts
│   │   │   └── appointments-access-exception.filter.ts
│   │   ├── profile/             # Current-user profile read/update, change password
│   │   ├── media/               # ImageKit upload, file validation, purpose authorization
│   │   │   ├── dto/ enums/ providers/ types/
│   │   │   └── media.constants.ts
│   │   └── redis/               # ioredis provider ("REDIS_CLIENT")
│   ├── common/
│   │   ├── base/dto/            # ApiResponseDto, BaseListDto
│   │   ├── base/interface/      # PaginationResult
│   │   ├── decorators/          # @Public(), @Roles(), @ExtractToken()
│   │   ├── entities/            # BaseEntity (id, created_at, updated_at, deleted_at)
│   │   ├── enums/               # RoleEnum
│   │   ├── filters/             # HttpExceptionFilter
│   │   ├── interceptors/        # TransformInterceptor
│   │   ├── types/               # RequestWithUser, RequestWithOptionalUser
│   │   └── utils/               # date.util, password.util, token.util (+ specs)
│   └── database/
│       ├── data-source.ts       # TypeORM CLI DataSource + seeder paths
│       ├── migrations/          # TypeScript migrations, one raw SQL file, migration spec
│       └── seeds/               # role, user, pet, clinic, clinic-service, appointment seeders
├── i18n/
│   ├── en/                      # errors.json, validation.json
│   └── vi/
├── test/app.e2e-spec.ts
├── docs/backend-design.md
├── docker-compose.yml           # PostgreSQL 16, Redis 7, MinIO (MinIO is not used by the app)
└── package.json, tsconfig*.json, nest-cli.json, vitest.config*.ts, .env.example
```

**Conventions**

- One folder per feature module. A module usually contains a controller, one or more services, `dto/` (request validation + response schemas), and `entities/`. Feature-specific guards, pipes, filters, and enums stay inside that feature.
- Shared code lives in `src/common/`; database tooling lives in `src/database/`.
- The project is ESM (`"type": "module"`): relative imports end in `.js`. Unit tests sit beside the code as `*.spec.ts`; the e2e test is in `test/`.
- Localization JSON lives in the repository-root `i18n/` folder (`errors.json`, `validation.json` for `en` and `vi`). `AppModule` loads it from `join(process.cwd(), 'i18n')` with `watch: true`.

**Bootstrap (`src/main.ts`)**

1. Creates the Nest application from `AppModule`, then validates `TZ` via `assertValidAppTimezone()` (fails fast at startup if the IANA time zone is invalid).
2. `app.setGlobalPrefix('api')`.
3. Global `I18nValidationPipe({ transform: true, whitelist: true })`.
4. Global filters: `I18nValidationExceptionFilter({ detailedErrors: false })`, then `HttpExceptionFilter`; global interceptor: `TransformInterceptor`.
5. CORS for `http://localhost:3000` with methods `GET, POST, PUT, PATCH, DELETE, OPTIONS` and headers `Content-Type, Authorization`.
6. Swagger UI at `/api-docs` (`DocumentBuilder` title "Wecamp BE API", Bearer auth).
7. Listens on `PORT ?? 3001` (host only used in the startup log message).

**Root module (`src/app.module.ts`)**

- `ConfigModule.forRoot({ isGlobal: true })`.
- `ScheduleModule.forRoot()`.
- `TypeOrmModule.forRootAsync`: PostgreSQL connection from `DB_*` env vars, `autoLoadEntities: true`, `synchronize` enabled only when `NODE_ENV === 'development'`, and the PostgreSQL session time zone set from `TZ` (which is also assigned to `process.env.TZ`).
- `I18nModule.forRoot`: `fallbackLanguage: 'en'`, `I18nJsonLoader`, `AcceptLanguageResolver`.
- Registers: `UsersModule`, `RolesModule`, `AuthModule`, `RedisModule`, `MediaModule`, `ProfileModule`, `PetsModule`, `ClinicsModule`, `AppointmentsModule`, `ClinicServicesModule`, plus `AppController` / `AppService`.
- `AuthModule` registers the two global guards: `JwtAuthGuard` (via `APP_GUARD` + `useExisting`) and `RolesGuard` (via `APP_GUARD` + `useClass`).

### 2. API Inventory

All application routes use the `/api` prefix. There are **39 route handlers** (including the sample `GET /api` route).

| Module | Method | Endpoint | Access and responsibility |
|---|---|---|---|
| App | `GET` | `/api` | Public sample route; returns `Hello World!`, not a health check. |
| Auth | `POST` | `/api/auth/login` | Public; authenticate with email and password; returns access/refresh tokens and a safe user. |
| Auth | `POST` | `/api/auth/register` | Public; register a CUSTOMER account; returns the safe user, no tokens. |
| Auth | `POST` | `/api/auth/refresh` | Public; rotate a refresh token and issue a new token pair. |
| Auth | `POST` | `/api/auth/logout` | Authenticated; revoke the supplied refresh token and blacklist the access token when present. |
| Auth | `GET` | `/api/auth/google` | Public; start Google OAuth (redirects to Google). |
| Auth | `GET` | `/api/auth/google/callback` | Public; complete OAuth and redirect to the frontend (tokens in the URL fragment). |
| Users | `POST` | `/api/users` | ADMIN; create a user and assign roles by `role_ids`. |
| Users | `GET` | `/api/users` | ADMIN; filter by email/full_name/phone/role and paginate. |
| Users | `GET` | `/api/users/:id` | ADMIN; retrieve a user with roles. |
| Users | `PATCH` | `/api/users/:id` | ADMIN; update user data, email, password, or roles. |
| Users | `PATCH` | `/api/users/:id/status` | ADMIN; activate/deactivate a user (`{ is_active }`). |
| Users | `DELETE` | `/api/users/:id` | ADMIN; soft-delete a user. |
| Roles | `GET` | `/api/roles` | ADMIN; filter and paginate roles. |
| Roles | `GET` | `/api/roles/:id` | ADMIN; retrieve a role. |
| Roles | `PATCH` | `/api/roles/:id` | ADMIN; update a role. |
| Clinics | `GET` | `/api/clinics` | Public; active, non-deleted clinics by default; a valid ADMIN token can see inactive clinics. |
| Clinics | `GET` | `/api/clinics/:id` | Public; retrieve clinic details under the same visibility rules. |
| Clinics | `POST` | `/api/clinics` | ADMIN; create a clinic and optionally assign existing CLINIC_ADMIN users via `clinic_admin_ids`. |
| Clinics | `PATCH` | `/api/clinics/:id` | ADMIN; update clinic profile fields (not `is_active`). |
| Clinics | `PATCH` | `/api/clinics/:id/status` | ADMIN; activate/deactivate a clinic (`{ is_active }`). |
| Clinics | `POST` | `/api/clinics/register` | CUSTOMER; transactionally create a clinic, add the CLINIC_ADMIN role to the current user, and assign them to the new clinic. |
| Clinic Services | `GET` | `/api/clinics/:clinicId/services` | Public; paginated active services; ADMIN or an assigned CLINIC_ADMIN may also see inactive services. |
| Clinic Services | `GET` | `/api/clinics/:clinicId/services/:serviceId` | Public; retrieve one visible service. |
| Clinic Services | `POST` | `/api/clinics/:clinicId/services` | ADMIN or a CLINIC_ADMIN assigned to the clinic; create a service. |
| Clinic Services | `PATCH` | `/api/clinics/:clinicId/services/:serviceId` | ADMIN or assigned CLINIC_ADMIN; update editable fields (`name`, `description`, `symptoms`, `price`, `duration_minutes`). |
| Clinic Services | `PATCH` | `/api/clinics/:clinicId/services/:serviceId/status` | ADMIN or assigned CLINIC_ADMIN; activate/deactivate; cannot deactivate while PENDING/CONFIRMED appointments exist. |
| Clinic Services | `DELETE` | `/api/clinics/:clinicId/services/:serviceId` | ADMIN or assigned CLINIC_ADMIN; validates access/existence, then always returns 409 because the appointment deletion policy is not configured. |
| Pets | `POST` | `/api/pets` | CUSTOMER; create a pet owned by the current user. |
| Pets | `GET` | `/api/pets` | ADMIN sees all; CUSTOMER sees their own pets. |
| Pets | `GET` | `/api/pets/:id` | ADMIN or the owning CUSTOMER. |
| Pets | `PATCH` | `/api/pets/:id` | ADMIN or the owning CUSTOMER; ownership cannot be changed. |
| Pets | `DELETE` | `/api/pets/:id` | ADMIN or the owning CUSTOMER; soft-delete. |
| Appointments | `POST` | `/api/appointments` | CUSTOMER; create a PENDING booking for their own pet. |
| Appointments | `GET` | `/api/appointments` | ADMIN sees all; CUSTOMER sees bookings they requested; CLINIC_ADMIN sees assigned clinics. |
| Profile | `GET` | `/api/profile` | ADMIN, CLINIC_ADMIN, or CUSTOMER; retrieve the current user's profile. |
| Profile | `PATCH` | `/api/profile` | ADMIN, CLINIC_ADMIN, or CUSTOMER; update `full_name`, `phone`, `avatar_url`. |
| Profile | `PATCH` | `/api/profile/change-password` | ADMIN, CLINIC_ADMIN, or CUSTOMER; change password with old/new/confirm passwords. |
| Media | `POST` | `/api/media/images` | Authenticated; permission depends on the image `purpose`; multipart form with `file` and `purpose`. |

Route count check: 1 App + 6 Auth + 6 Users + 3 Roles + 6 Clinics + 6 Clinic Services + 5 Pets + 2 Appointments + 3 Profile + 1 Media = **39**.

Swagger UI is served at `/api-docs`. It is the reference for complete request and response schemas.

### 3. Endpoint Design

Endpoints follow REST conventions:

- `GET` retrieves resources (list endpoints use query DTOs for filters, sorting, and pagination).
- `POST` creates resources (`/appointments`, `/pets`, `/clinics`, `/users`, clinic services, media upload) or performs session operations (`/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`, `/clinics/register`).
- `PATCH` partially updates a resource; omitted fields stay unchanged. There is no `PUT` route.
- `DELETE` deletes or soft-deletes a resource (users, pets; clinic-service delete is a declared-but-disabled operation returning 409).
- Sub-resources are nested by ownership: `/api/clinics/:clinicId/services` and `/api/clinics/:clinicId/services/:serviceId`.
- Boolean state changes use a status sub-resource with `{ "is_active": boolean }`: `/api/clinics/:id/status`, `/api/users/:id/status`, `/api/clinics/:clinicId/services/:serviceId/status`.
- `clinicId`, `serviceId`, and pet `id` path/query parameters are validated as UUIDs by dedicated pipes (`ParseClinicIdPipe`, `ParseClinicServiceIdPipe`, `ParsePetIdPipe`). Users and roles use plain `@Param('id')` lookup in the service.
- List responses share the pagination envelope `{ items, meta: { total, page, limit, total_pages } }`. `page` starts at 1; `limit` is capped at 100 on pets and appointments. Users, roles, and clinics accept `limit=-1` to return every matching row (`meta` becomes `page: 1, limit: -1, total_pages: 1`).
- Appointment dates are calendar dates (`YYYY-MM-DD`), interpreted in the app time zone (`TZ`). Time slots are not implemented.

**Example — create an appointment**

```http
POST /api/appointments
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "pet_id": "ae44acdb-3f7c-4ad9-975e-2dcd2d9d30cf",
  "clinic_id": "f3a8c1d2-6e47-4b91-9c05-8d2e7a4b6f10",
  "clinic_service_id": "9b1f3c2e-5a6d-4e7f-8a9b-0c1d2e3f4a5b",
  "appointment_date": "2027-01-15",
  "symptoms": "Persistent ear scratching",
  "notes": "Morning appointment preference"
}
```

- The endpoint accepts a CUSTOMER's own pet, a non-deleted active clinic, and an active service belonging to that clinic.
- `appointment_date` must be today or later in the app time zone; `symptoms` and `notes` are optional strings (trimmed, empty string becomes `null`, max 1000 chars).
- Unknown body fields are rejected (`forbidNonWhitelisted`).
- The service snapshots the service's name, price, and duration when creating the booking and sets the initial status to `PENDING`.
- The requester is taken from the access token, never from the body.

Successful responses are wrapped by `TransformInterceptor` (the `code` field is the actual HTTP status, so `201` for this `POST`):

```json
{
  "code": 201,
  "message": "Success",
  "data": {
    "id": "<appointment-id>",
    "status": "PENDING",
    "appointment_date": "2027-01-15",
    "symptoms": "Persistent ear scratching",
    "notes": "Morning appointment preference",
    "service_name_snapshot": "General Check-up",
    "service_price_snapshot": 200000,
    "service_duration_snapshot": 30,
    "rejection_reason": null,
    "cancellation_reason": null,
    "reviewed_at": null,
    "created_at": "<timestamp>",
    "updated_at": "<timestamp>",
    "pet": { "id": "<pet-id>", "name": "Milo", "species": "Dog" },
    "clinic": { "id": "<clinic-id>", "name": "Sunrise Pet Clinic" },
    "clinic_service": { "id": "<service-id>", "name": "General Check-up" },
    "requested_by": { "id": "<user-id>", "full_name": "John Doe" },
    "reviewed_by": null
  }
}
```

Business failures for this endpoint use specific HTTP statuses and codes (see §9):

| Situation | Status | Identifier |
|---|---|---|
| Pet is not owned by the caller (or missing) | 404 | — |
| Clinic not found | 404 | — |
| Clinic exists but is inactive | 422 | `error: "CLINIC_INACTIVE"` |
| Service does not belong to the clinic | 422 | `error: "SERVICE_NOT_IN_CLINIC"` |
| Service is inactive | 422 | `error: "SERVICE_INACTIVE"` |
| Pet already has a PENDING/CONFIRMED appointment at that clinic on that date | 409 | `error: "APPOINTMENT_DUPLICATE"` |
| Non-CUSTOMER caller | 403 | localized forbidden message |

### 4. Business Logic Organization

```mermaid
flowchart LR
    Client["Client"] --> Controller["Controller"]
    Controller --> DTO["DTO and validation"]
    DTO --> Service["Feature service"]
    Service --> Entity["Entity / repository"]
    Entity --> Database[("PostgreSQL")]
    Service --> Redis[("Redis when needed")]
    Service --> ImageKit["ImageKit when needed"]
```

| Feature | Main responsibility |
|---|---|
| Auth | Email/password authentication, customer registration, Google OAuth, refresh-token rotation, logout (refresh-token revocation + access-token blacklist), token signing. |
| Users / Roles | ADMIN-only user administration and role read/update. |
| Clinics | Public lookup with optional ADMIN visibility; ADMIN create/update/status; CUSTOMER clinic-registration workflow; clinic-admin assignment validation. |
| Clinic Services | Service CRUD/status operations scoped to a clinic and to clinic-admin assignment; active-appointment guard on deactivation. |
| Pets | Customer-owned pet profiles, avatar reference validation through `MediaService`, broader ADMIN access, soft delete. |
| Appointments | Booking creation with snapshots and transaction; role-scoped listing/filtering; status-transition rules and status history service (no HTTP route yet). |
| Profile | Read/update current-user profile and change password. |
| Media | Validate uploads and ImageKit references, authorize by image purpose, store images in ImageKit, return URL/file metadata. |

**Layering rules actually used in the code**

- **Controllers** own the HTTP boundary: route metadata, `@Public()` / `@Roles()`, route-specific guards/filters/pipes, reading `request.user` (`sub` as the user ID), and delegating to a service. Controllers contain little branching beyond parameter extraction.
- **DTOs** describe request bodies/queries (validation + Swagger metadata) and response shapes (Swagger). Request DTOs use `class-validator` with `i18nValidationMessage(...)` keys.
- **Services** apply business rules and own database access through injected TypeORM repositories, `DataSource`, or `EntityManager` transactions. They throw NestJS exceptions with translated messages from `I18nService`.
- **Entities** describe persisted tables, relations, indexes, and check constraints. `BaseEntity` provides `id` (UUID), `created_at`, `updated_at`, `deleted_at`. `PetEntity`, `ClinicServiceEntity`, and `AppointmentEntity` manage their own columns (appointments intentionally have no `deleted_at`).
- **Guards** handle authentication and access before controller logic:
  - `JwtAuthGuard` (global) verifies the Bearer access token via Passport JWT and skips routes marked `@Public()`.
  - `RolesGuard` (global) checks `@Roles(...)` metadata (handler metadata overrides class metadata).
  - `ClinicAssignmentGuard` (route-level on clinic-service writes) verifies ADMIN or CLINIC_ADMIN assigned in `clinic_admins`.
  - `PatchClinicServiceBodyGuard` (route-level on service PATCH) rejects empty bodies and any field outside `name`, `description`, `symptoms`, `price`, `duration_minutes`.
- **Optional authentication** for public clinic/service routes is not a guard: `ClinicsAuthReader` reads an optional Bearer token, verifies it with the JWT secret, checks the Redis blacklist, and returns `undefined` (anonymous) for missing/invalid/expired/revoked tokens. It also returns `undefined` if `sub`, `jti`, or `roles` are missing from the payload.
- **Shared helpers**:
  - `applyAppointmentScope(qb, viewer)` adds the role-based scope to an appointment query builder. It must be called before filters and filters must use `andWhere`.
  - `appointment-transitions.ts` holds the status/role transition matrix (`ALLOWED_TRANSITIONS`) consumed by `AppointmentTransitionService`.
  - `ClinicServiceStatusService` is a separate service dedicated to the clinic-service status sub-resource (uses raw SQL with `FOR UPDATE` and checks active appointments).
  - `MediaService.validateImageReference(fileId, purpose)` is reused by `PetsService` to validate `avatar_file_id` before saving `avatar_url`.

### 5. Validation Strategy

```mermaid
flowchart LR
    Input["Request"] --> DTO["DTO constraints"]
    DTO --> Pipe["Validation pipe"]
    Pipe --> Rules["Business rules"]
    Rules --> DB["Database constraints"]
    DB --> Saved["Persisted data"]
    Pipe -. invalid .-> Error["Validation error"]
    Rules -. rejected .-> Error
    DB -. constraint failure .-> Error
```

Validation happens in several layers, each with a different job:

- **DTO validation:** `class-validator` checks fields; `class-transformer` transforms request values (trimming strings, converting numeric query parameters, default values, empty optional strings to `null`, and `PartialType`/`IntersectionType` composition for update DTOs).
- **Global validation pipe:** `I18nValidationPipe({ transform: true, whitelist: true })` — unknown fields are **stripped** by default; validation failures produce `I18nValidationException` with i18n message keys resolved through `I18nService`.
- **Strict route-level validation:** some handlers register their own `ValidationPipe` with `forbidNonWhitelisted: true`, which rejects unknown fields instead of stripping them:
  - `POST /api/pets` and `PATCH /api/pets/:id` (`petBodyPipe`, localized unexpected-field message `validation.pets.unexpected_field`).
  - `GET /api/pets` query (`QueryPetDto`; invalid fields produce `errors.pets.invalid_query`).
  - `POST /api/appointments` (`createBodyPipe`, unexpected field message `validation.appointments.unexpected_field`).
  - `GET /api/appointments` query (`listQueryPipe`, `stopAtFirstError: true` so one bad parameter yields one message; unexpected parameter message `validation.appointments.unexpected_query`).
  - `PATCH /api/clinics/:clinicId/services/:serviceId` additionally runs `PatchClinicServiceBodyGuard` before the DTO and rejects non-editable/immutable fields (for example `is_active`, `clinic_id`) with `errors.clinic_services.patch_body_invalid`.
- **Path parameter validation:** `ParseClinicIdPipe`, `ParseClinicServiceIdPipe`, and `ParsePetIdPipe` extend `ParseUUIDPipe` with localized `BadRequestException` messages. `ClinicAssignmentGuard` deliberately lets non-UUID `clinicId` values pass so the pipe produces the 400 instead of the guard's 404.
- **Examples of DTO-level rules:**
  - Auth: `email` must be an email; the register/user-create DTOs require password length 3–72; `confirm_password` equality is checked in `AuthService` (or `ProfileService` for password change).
  - Users: `role_ids` is a non-empty array of UUID v4; role existence is checked in `UsersService`.
  - Clinics: name non-empty; optional email/UUID/URL/coordinate ranges (`latitude` −90..90, `longitude` −180..180); `clinic_admin_ids` unique UUID v4 array; `UpdateClinicStatusDto` requires `is_active` boolean. `UpdateClinicDto` intentionally has no `is_active` field.
  - Clinic services: `name` non-empty max 255; optional `description` string/null; optional `symptoms` string/null max 1000 (trimmed; blank → `null`) for AI matching; `price` number ≥ 0 (no NaN/Infinity); `duration_minutes` integer ≥ 1; `is_active` boolean on create; PATCH uses `@ValidateIf(undefined)` so omitted fields stay omitted.
  - Pets: name must contain a non-whitespace char; species must be one of `Dog`, `Cat`, `Rabbit`, `Hamster`, `Bird`, `Fish`, `Other`; when species is `Other`, `species_other` is required, otherwise it must be omitted; `date_of_birth` is `YYYY-MM-DD` and not in the future; `weight > 0`; `avatar_file_id` matches a safe file-ID pattern. `UpdatePetDto` keeps the `species_other` validator active even when `Other` is sent without a name.
  - Appointments: three UUIDs; `appointment_date` matches `YYYY-MM-DD`, is a real calendar date, and is ≥ today in the app time zone (`todayInAppTimezone()`); `symptoms`/`notes` max 1000 and blank → `null`; list query `from_date <= to_date`, `limit` 1..100, sort fields whitelisted (`appointment_date`, `created_at`, `status`), `sort_order` in `ASC`/`DESC`, `status` in the status enum.
- **Business validation (services and guards):**
  - Ownership: a CUSTOMER's pet is visible/editable/deletable only when `owner_user_id` matches. Another customer's pet is treated as 404 on appointment creation and pet detail/update. Pet update re-checks ownership in the `UPDATE ... WHERE` clause.
  - Role and assignment: ADMIN-only routes via `@Roles`; clinic-service writes require ADMIN or a `clinic_admins` row; clinic-service status service re-checks assignment in the service.
  - Referential/state rules: the clinic must exist and be active for clinic-service list/detail and for service create/update (the status sub-resource checks caller assignment in the guard/service and service existence, not clinic activity), and must be active for bookings; service must belong to the clinic and be active for bookings; service cannot be deactivated with PENDING/CONFIRMED appointments; clinic admins assigned on clinic create must exist, have the CLINIC_ADMIN role, and not already be assigned to a clinic.
  - Booking rules: one PENDING/CONFIRMED appointment per pet + clinic + calendar date (service check + DB index).
  - Update guards: empty PATCH body is rejected for pets and clinic services; appointment transition requires a rejection reason when moving to `REJECTED`; a CUSTOMER can only cancel/transition their own appointment.
- **Upload validation (`MediaService`):**
  - `purpose` is validated by the DTO enum and re-checked by `assertPurposeAllowed` against the role matrix.
  - File required, buffer non-empty, size ≤ 10 MiB (`MAX_IMAGE_SIZE_BYTES`; Multer also enforces the same limit in `FileInterceptor`), MIME type in `image/jpeg`, `image/png`, `image/webp`, and file signature (magic bytes) must match the declared MIME type.
  - Image references (`avatar_file_id`) are checked against ImageKit: the file must exist, have `fileType === 'image'`, be inside the folder for that purpose (`/petcare/pets` for pet avatars), and have a parseable `https://` URL.
- **Database validation:** foreign keys (`clinic_services.clinic_id → clinics.id`, `clinic_admins → users/clinics`, appointment relations, pet owner), primary key `clinic_admins(user_id, clinic_id)`, check constraints `CHK_clinic_services_price_non_negative` and `CHK_clinic_services_duration_positive`, the partial unique index `UQ_appointments_active_pet_clinic_date` on `(pet_id, clinic_id, appointment_date) WHERE status IN ('PENDING', 'CONFIRMED')`, plus transaction boundaries. Postgres errors are translated in services where handled: `23505` on appointment insert → 409 `APPOINTMENT_DUPLICATE`; `23505`/`23503` on clinic creation → 409/400.

## Be Ready to Explain

### 6. CRUD Implementation

| Resource | Create | Read | Update | Delete / lifecycle |
|---|---|---|---|---|
| Users | ADMIN `POST /users` creates a user with role IDs; public `POST /auth/register` creates a CUSTOMER. Both hash passwords with bcrypt. | ADMIN lists (filters email/full_name/phone/role, sort whitelist) and retrieves one with roles. | ADMIN `PATCH /users/:id` updates data, email (uniqueness checked), password (re-hashed), roles (`role_ids` must all exist); `PATCH /users/:id/status` sets `is_active`. Users update their own profile through `/profile`. | ADMIN soft-deletes with `softDelete(id)` (sets `deleted_at`). |
| Clinics | ADMIN `POST /clinics` creates a clinic in a transaction and optionally inserts `clinic_admins` rows after validating admins; `POST /clinics/register` lets a CUSTOMER create a clinic, gain the CLINIC_ADMIN role, and be assigned to it in one transaction. New clinics default to `is_active = true`. | Public `GET /clinics` (paginated, filters `name`/`city` with ILIKE, sort `name`/`city`/`created_at`) and `GET /clinics/:id`. Soft-deleted clinics are hidden from everyone; inactive clinics are visible only to a valid ADMIN. | ADMIN `PATCH /clinics/:id` updates profile fields only (null-clearing supported); `PATCH /clinics/:id/status` sets `is_active`. Inactive clinics remain updatable. | No clinic-delete route is exposed. |
| Clinic services | ADMIN or assigned CLINIC_ADMIN creates under an active clinic; defaults `is_active` to `true` if omitted. | Public listing/detail for an active clinic (inactive services hidden) with pagination; ADMIN/assigned CLINIC_ADMIN also sees inactive services. Deleted services are always excluded. | Assigned managers update editable fields (`name`, `description`, `symptoms`, `price`, `duration_minutes`), updating `updated_at`; status sub-resource toggles `is_active` and blocks deactivation while PENDING/CONFIRMED appointments exist. | `DELETE` endpoint exists but always returns 409 after access + existence checks, because the deletion policy for existing appointments is undefined. The `deleted_at` column and entity soft-delete column exist for when the policy lands. |
| Pets | CUSTOMER `POST /pets` creates a pet for themselves; optional `avatar_file_id` is validated through ImageKit and stored as `avatar_url`. | CUSTOMER sees only their own pets; ADMIN sees all and can filter by owner UUID and search owner name/email/phone. Detail returns owner contact info for ADMIN only. | ADMIN or owning CUSTOMER updates non-owner fields; avatar can be replaced or cleared with `avatar_file_id: null`; the write is rejected if empty; access is re-checked in the UPDATE statement. | Soft delete (`deleted_at`) by ADMIN or owning CUSTOMER; appointment/history rows keep referencing the pet (appointment queries join pets with `withDeleted`). |
| Appointments | CUSTOMER `POST /appointments` creates a PENDING booking with service snapshots and an initial status-history row in one transaction. | Role-scoped, filtered, paginated list (`status`, `clinic_id`, `pet_id`, `from_date`, `to_date`, sort `appointment_date`/`created_at`/`status`, tie-breaker `id DESC`). Returns the full appointment DTO including joined pet/clinic/service/requester/reviewer names (soft-deleted pets/clinics/services still shown). | No update route. `AppointmentTransitionService.transition(...)` and the `ALLOWED_TRANSITIONS` matrix exist but no controller exposes them. | No appointment delete route; appointments have no `deleted_at`. |
| Profile | Created implicitly by registration/OAuth/user creation. | Any authenticated role (`ADMIN`, `CLINIC_ADMIN`, `CUSTOMER`) reads their own profile with role names. | `PATCH /profile` updates `full_name`, `phone`, `avatar_url` (phone uniqueness checked); `PATCH /profile/change-password` verifies the old password and replaces the hash. | No profile-delete route. |
| Roles | Seeded (`role.seeder.ts`); no create route. | ADMIN lists (filters name/description, sort `name`/`description`/`created_at`, `limit=-1` supported) and retrieves one. | ADMIN `PATCH /roles/:id` assigns provided fields. | No role-delete route. |
| Media | `POST /media/images` uploads a file to ImageKit inside a purpose folder. | Not exposed through this module (pets store the returned URL; pet avatar references are verified through ImageKit). | Not applicable. | Not applicable. |

Notes to be ready for:

- Soft deletion is implemented for **users**, **pets**, and **clinic services** (`deleted_at`, with TypeORM `softDelete`/`DeleteDateColumn`, plus a raw SQL migration for pets). Clinics also filter `deleted_at IS NULL` on reads even though no delete route exists. **Appointments** and **roles** do not soft-delete.
- Do not describe every resource as full CRUD: roles have no create/delete; clinics have no delete; appointments have create/list only; profile has read/update; clinic-service delete is intentionally disabled.
- Transactions are used where multiple rows must stay consistent:
  - `POST /clinics` — validate admins, insert clinic, insert assignments; maps constraint errors.
  - `POST /clinics/register` — lock user row (`pessimistic_write`), validate user/role/assignment, add `CLINIC_ADMIN` role, insert clinic, insert `clinic_admins`.
  - Clinic services create/update/delete and status update — lock the clinic row for shared read while checking write access (`pessimistic_read`), and for status update lock the service row with `SELECT ... FOR UPDATE`.
  - `POST /appointments` — ownership check, shared locks on clinic and service rows, duplicate check, insert, initial history row.
  - `POST /auth/refresh` — lock the stored refresh-token row (`pessimistic_write`), validate, issue new tokens, revoke old row, insert rotated row.
- Concurrency safeguards:
  - Partial unique index `UQ_appointments_active_pet_clinic_date` blocks two concurrent active bookings; the driver error `23505` on that constraint is mapped to 409 `APPOINTMENT_DUPLICATE`.
  - `pessimistic_read` locks in appointment creation prevent an admin from deactivating the clinic/service between the check and the insert (deactivation takes conflicting locks or checks rows).
  - `AppointmentTransitionService` uses an optimistic status guard: `UPDATE ... WHERE id = :id AND status = :fromStatus`; if `affected !== 1`, it throws 409 `APPOINTMENT_INVALID_TRANSITION`.

### 7. API Responsibilities and Authorization

The role set is `ADMIN`, `CLINIC_ADMIN`, and `CUSTOMER` (`src/common/enums/roles.enum.ts`). `JwtAuthGuard` and `RolesGuard` are registered globally from `AuthModule` via `APP_GUARD`. Every route requires a valid Bearer access token unless marked `@Public()`.

**Roles in the access token**

- `JwtStrategy.validate` receives the payload `{ sub, email, roles, name, jti }`, checks Redis for `blacklist:jti:<jti>`, and returns the payload as `request.user`.
- Roles are embedded at login/refresh time. A role change or deactivation of a user affects future logins/refreshes; an already issued access token still carries its old roles until it expires or is blacklisted by logout.

| Role | Scope |
|---|---|
| ADMIN | System-wide management of users, roles, clinics, clinic services, pets, and visibility of all appointments. |
| CLINIC_ADMIN | Clinic operations only for clinic IDs assigned in `clinic_admins`; can read all active clinics/services plus inactive services of assigned clinics; lists appointments only for assigned clinics. |
| CUSTOMER | Own profile and pets; bookings only for their own pets; can register a clinic (which grants them CLINIC_ADMIN as well). |

**Authorization layers**

1. **Authentication:** `JwtAuthGuard` skips `@Public()` routes; otherwise requires a valid Bearer JWT (Passport `jwt` strategy).
2. **Role check:** `@Roles(...)` metadata is evaluated by `RolesGuard`; handler metadata overrides controller/class metadata. No metadata means any authenticated role is allowed. `RolesGuard` uses `some()` — holding any one required role grants access.
3. **Resource scope:** enforced in services and dedicated guards:
   - `ClinicAssignmentGuard` runs on `POST/PATCH/PATCH status/DELETE` clinic-service routes. ADMIN passes; a caller without CLINIC_ADMIN gets 403; a non-UUID `clinicId` returns `true` so the route pipe handles 400; a missing clinic yields 404; a CLINIC_ADMIN without a `clinic_admins` row for that clinic yields 403. Services re-verify access inside their transactions (`assertClinicWriteAccess`, `assertClinicAccess`, `canManageServices`).
   - `PetsService.visiblePets` restricts CUSTOMER queries to `owner_user_id = viewer.sub` and treats non-owner access as 404; ADMIN queries all pets and joins owner info. `findAll` rejects `owner_user_id` filters from non-ADMIN callers with 400.
   - `applyAppointmentScope` restricts appointment lists: ADMIN sees all; CUSTOMER sees `requested_by = sub`; CLINIC_ADMIN sees `clinic_id IN (assigned clinics)`; an account with both roles sees the union; no matching role yields `1 = 0`. Scope is applied before filters, so a `clinic_id`/`pet_id` outside the caller's scope simply returns an empty page instead of 403.
   - `AppointmentTransitionService.assertAllowed` (future route) checks the transition matrix, ownership for CUSTOMER, and role membership; the CLINIC_ADMIN clinic scope is the caller's responsibility (documented in the service).
4. **Optional authentication on public routes:** `GET /clinics`, `GET /clinics/:id`, `GET /clinics/:clinicId/services`, `GET /clinics/:clinicId/services/:serviceId` are `@Public()`. They call `ClinicsAuthReader.read(request)`:
   - missing, malformed, invalid, expired, or revoked tokens are treated as anonymous (no 401);
   - a valid ADMIN token lets the caller see inactive clinics and inactive services;
   - a valid CLINIC_ADMIN token additionally sees inactive services for clinics they are assigned to;
   - every caller (including ADMIN) never sees soft-deleted clinics or deleted clinic services;
   - service routes return 404 when the clinic itself does not exist or is inactive.

**Image-upload permissions (`POST /api/media/images`)**

The route itself only requires authentication (no `@Roles`). `MediaService` enforces the purpose matrix:

| Purpose | Allowed roles | ImageKit folder |
|---|---|---|
| `AVATAR` | ADMIN, CLINIC_ADMIN, CUSTOMER | `petcare/avatars` |
| `AVATAR_PET` | ADMIN, CUSTOMER | `petcare/pets` |
| `CLINIC_IMAGE` | ADMIN, CLINIC_ADMIN | `petcare/clinics` |

- `avatar_file_id` on pets is validated with purpose `AVATAR_PET`, so an ADMIN or CUSTOMER can save them; the referenced ImageKit file must be inside `/petcare/pets`.
- `GET` and `PATCH` on pets allow ADMIN or CUSTOMER at the handler level, while `POST` is CUSTOMER-only (inherited from the class-level `@Roles(CUSTOMER)`).
- `PATCH /clinics/:id` and friends are ADMIN-only; the clinic-register route is CUSTOMER-only.
- `POST /auth/logout` is authenticated (no `@Public()`), so the existing access token is validated by `JwtAuthGuard` and extracted with `@ExtractToken()` to be blacklisted; the body carries `refresh_token`.

### 8. Data Processing Flow

```mermaid
flowchart TD
    Request["HTTP request"] --> Middleware["Express middleware and CORS"]
    Middleware --> Guards["Global guards: JwtAuthGuard, RolesGuard<br/>then route guards"]
    Guards --> InterceptorIn["TransformInterceptor and route interceptors"]
    InterceptorIn --> Pipe["Global I18nValidationPipe<br/>then route pipes"]
    Pipe --> Controller["Controller"]
    Controller --> Service["Business service"]
    Service --> Store["TypeORM / PostgreSQL<br/>(Redis, ImageKit when needed)"]
    Store --> InterceptorOut["TransformInterceptor wraps result"]
    InterceptorOut --> Response["HTTP response { code, message, data }"]
    Guards -. exception .-> Filter["Exception filters"]
    Pipe -. exception .-> Filter
    Service -. exception .-> Filter
    Store -. exception .-> Filter
    Filter --> Error["HTTP error response"]
```

Request lifecycle notes:

- Nest order is middleware → guards → interceptors (before) → pipes → handler → interceptors (after) → response. Guards run before pipes, which is why `ClinicAssignmentGuard` guards against non-UUID ids itself; exceptions thrown anywhere in guards/pipes/handler/services flow to the exception filters.
- `TransformInterceptor` reads `response.statusCode` at call time and maps returned data to `new ApiResponseDto(statusCode, 'Success', data)`. It does not apply to endpoints that use `@Res()` directly (the Google OAuth callback redirects with `res.redirect`).
- Controller-level and method-level exception filters handle localized access/validation errors first; global filters handle the rest.

**Appointment creation (`AppointmentsService.create`)**

1. Open a database transaction.
2. Verify the pet exists and belongs to the requesting CUSTOMER (`PetEntity` where `id = pet_id AND owner_user_id = requesterId`). If not, throw 404 (`errors.appointments.pet_not_found`); another customer's pet is reported as missing.
3. Load the clinic with a shared row lock (`lock: { mode: 'pessimistic_read' }`, selecting only `id, is_active`). Missing clinic → 404; inactive → 422 `CLINIC_INACTIVE` (`error` field).
4. Load the service where `id = clinic_service_id AND clinic_id = clinic_id`, also with `pessimistic_read`. Missing/other clinic → 422 `SERVICE_NOT_IN_CLINIC`; inactive → 422 `SERVICE_INACTIVE`.
5. Fast-path duplicate check: does a PENDING or CONFIRMED appointment exist for the same `pet_id`, `clinic_id`, `appointment_date`? If yes → 409 `APPOINTMENT_DUPLICATE`.
6. Insert the appointment with `clinic_service_id`, `requested_by`, `appointment_date`, snapshots of service name/price/duration, optional `symptoms`/`notes`, and status `PENDING`.
7. Insert the initial status-history row (`old_status = null`, `new_status = PENDING`, `changed_by = requesterId`) via `AppointmentTransitionService.recordInitialStatus(manager, ...)` inside the same transaction.
8. Commit. If the partial unique index rejects a concurrent duplicate, catch Postgres `23505` on `UQ_appointments_active_pet_clinic_date` and convert it to 409 `APPOINTMENT_DUPLICATE` (the transaction's other errors pass through).
9. After commit, call `transitions.runAfterCommit(event)` — a notification hook that currently only logs at debug level and swallows its own errors so it cannot fail the request after commit.
10. Reload the appointment with relations (`pet`, `clinic`, `clinic_service`, `requester`, `reviewer`) using `withDeleted: true` so later soft deletes don't hide references, map it with `toDto` (snapshot price converted to `number`), and return it.

**Appointment listing (`AppointmentsService.findAll`)**

1. Start a query builder and immediately apply `applyAppointmentScope` (role-based scope).
2. Add optional filters with `andWhere`: `status`, `clinic_id`, `pet_id`, `from_date` (`>=`), `to_date` (`<=`).
3. Validate/translate sort field through a fixed `SORT_COLUMNS` map (never interpolate user input) and apply `orderBy(sort, order)` plus `id DESC` tie-breaker.
4. Clone the query for `count()` **before** joins (count is a single-table query).
5. On the page query add `withDeleted()`, left joins for pet/clinic/service/requester/reviewer with only selected columns, `offset((page - 1) * limit)` and `limit(limit)`.
6. Run `getMany()` and `getCount()` in parallel and return `{ items, meta }`. Because every join is many-to-one, OFFSET/LIMIT pagination is correct.

**Clinic registration (`POST /api/clinics/register`, `ClinicsService.register`)**

1. Start a transaction and select the user with `pessimistic_write` lock.
2. Load the user with roles; reject missing user (404) or inactive user (400).
3. Require CUSTOMER role (400 if missing); reject if the user already has CLINIC_ADMIN (409) or already has a `clinic_admins` row (409).
4. Find the CLINIC_ADMIN role (404 if the seed is missing).
5. Append CLINIC_ADMIN to the user's roles and save; create the clinic from the DTO (new clinic is active); insert the `clinic_admins` row `{ user_id, clinic_id }`.
6. Return the clinic DTO merged with `clinic_admin: { id, email, full_name }`.

**Clinic creation by ADMIN (`POST /api/clinics`, `ClinicsService.create`)**

1. Inside a transaction, if `clinic_admin_ids` is non-empty validate them: no duplicates, all users exist, each has the CLINIC_ADMIN role, and none already has any clinic assignment.
2. Insert the clinic; insert one `clinic_admins` row per admin ID.
3. On commit failure, map `23505` → 409 `clinic_admin_already_assigned`, `23503` → 400 `invalid_clinic_admin_ids`.

**Clinic-service status (`PATCH .../status`, `ClinicServiceStatusService.updateStatus`)**

1. Outside the transaction, `assertClinicAccess` allows ADMIN or checks the caller has a `clinic_admins` row for the clinic (403 otherwise).
2. In a transaction, `SELECT ... FROM clinic_services WHERE id = $1 AND clinic_id = $2 AND deleted_at IS NULL FOR UPDATE`; no row → 404.
3. If deactivating (`is_active = false`), check `EXISTS` an appointment for that clinic + service with status in `ACTIVE_APPOINTMENT_STATUSES` (`PENDING`, `CONFIRMED`); if found throw 409 with `code: "SERVICE_HAS_ACTIVE_APPOINTMENTS"`.
4. `UPDATE ... SET is_active = $1, updated_at = CURRENT_TIMESTAMP ... RETURNING ...` and return the row with numeric price.

**Auth refresh rotation (`POST /api/auth/refresh`, `AuthService.refresh`)**

1. Verify the refresh JWT with `JWT_REFRESH_SECRET`; any failure → 401 `invalid_or_expired_refresh_token`.
2. Hash the presented token with SHA-256 (`hashToken`) and open a transaction.
3. Find the `UserTokenEntity` by `user_id` + `token_hash` with `pessimistic_write`; missing, already revoked, or expired rows → 401 with distinct messages.
4. Load the user with roles; missing/inactive user → 401.
5. Generate a new access/refresh pair (`JWT_SECRET`/`JWT_REFRESH_SECRET`, `JWT_EXPIRES_IN`/`JWT_REFRESH_EXPIRES_IN`) with a fresh `jti`.
6. Set `revoked_at` on the old token row, store the new row's token hash and `expires_at` (from its `exp` claim), commit, return the pair.

**Logout (`POST /api/auth/logout`, `AuthService.logout`)**

1. Verify the refresh token with the refresh secret → 401 if invalid.
2. Revoke any non-revoked stored token matching `user_id` + `token_hash`.
3. If an access token was supplied, decode it; when it has an `exp` in the future, set Redis key `blacklist:jti:<jti>` (or fallback `blacklist:token:<token>` when no `jti`) with `EX` equal to the remaining TTL. `JwtStrategy` and `ClinicsAuthReader` check this key.

**Media upload (`POST /api/media/images`, `MediaService.uploadImage`)**

1. Check the purpose-to-role matrix (400 for invalid purpose enum, 403 if role not allowed).
2. Validate the file: required/non-empty, ≤ 10 MiB, MIME in allowed list, magic bytes match.
3. Sanitize the original name (strip paths/extensions, non-alphanumerics → `_`, trim leading dots, max 80 chars), append a UUID, and choose extension from MIME type.
4. Upload the buffer to ImageKit via `toFile` into the purpose's folder. Any upload error is logged (code only) and surfaces as 502 `BadGatewayException`.
5. Return `UploadImageResponseDto` (url, fileId, filePath, name, size, width, height, fileType).

**Pet create/update with avatar**

- `avatar_file_id` is first validated through ImageKit (404/400 from ImageKit → 400 `invalid_reference`, other lookup failure → 502 `lookup_failed`); the returned ImageKit URL is stored in `avatar_url`.
- On update, the pet is first checked for visibility (404 if not visible), the avatar lookup happens, then the `UPDATE` re-checks `id`, `deleted_at IS NULL`, and `owner_user_id` for non-ADMIN callers; no affected row → 404. This ensures an avatar lookup that takes time cannot write to a pet the user no longer owns.

### 9. Error Handling Approach

Successful responses and errors have different formats:

| Path | Current behavior |
|---|---|
| Success | `TransformInterceptor` returns `{ code, message: "Success", data }`; `code` is the HTTP status (`response.statusCode`). |
| HTTP/business exception (global) | `HttpExceptionFilter` returns `{ statusCode, message, error, code? }`. `message` is the exception response string or its `message` field. `error` is the response's `error` field when present, otherwise the HTTP status name (`NOT_FOUND`, `BAD_REQUEST`, ...). A string `code` property on the exception response is copied to a top-level `code` field. |
| DTO validation | `I18nValidationPipe` throws `I18nValidationException`; `i18nValidationErrorFactory` resolves each message key in the request language. Routes that bind `I18nValidationExceptionFilter({ detailedErrors: false })` at handler level (`POST`/`PATCH` on Pets, `POST`/`GET` on Appointments) return `{ statusCode: 400, message: [translated messages], error: "Bad Request" }`. On other routes the exception is handled by the global `HttpExceptionFilter` (see note below). |
| Route-specific filters | `PetsAccessExceptionFilter` localizes 401/403 for pet routes (choosing the 403 key by HTTP method); `ClinicsAccessExceptionFilter` localizes create/update/status 400/401/403 and translates body validation messages; `ClinicsQueryExceptionFilter` turns a non-string 400 on clinic list/detail into `errors.clinics.invalid_query`; `AppointmentsAccessExceptionFilter` localizes 401/403 per appointment route. These emit `{ statusCode, message, error }`. |
| Business rules | Services throw standard Nest exceptions with translated messages via `I18nService.t(...)`: `BadRequestException` (400), `UnauthorizedException` (401), `ForbiddenException` (403), `NotFoundException` (404), `ConflictException` (409), `UnprocessableEntityException` (422), `BadGatewayException` (502), `PayloadTooLargeException` (413), `InternalServerErrorException` (500). |

**Exception filter ordering (why some routes return different validation shapes)**

- `main.ts` registers `I18nValidationExceptionFilter` first and `HttpExceptionFilter` second as global filters. Nest resolves filter lists from the most specific to the least specific and reverses global registration order, so the global `HttpExceptionFilter` is matched before the global i18n filter for any `HttpException` (and `I18nValidationException` extends `HttpException`).
- That is why Pets and Appointments bind `new I18nValidationExceptionFilter({ detailedErrors: false })` on the handler: method-level filters take precedence, returning the array of per-field translated messages. On routes without that binding, a validation failure is formatted by `HttpExceptionFilter` using the exception's string response (`"Bad Request"`), so the per-field details are not exposed in the body.
- `PetsController` also registers `I18nValidationExceptionFilter` on `POST`/`PATCH` because those handlers use custom pipes; `create`/`update` return typed response DTO data; `findAll`'s query pipe throws a plain `BadRequestException` directly.

**Exception examples**

```json
// 409 from duplicate appointment (APPOINTMENT_DUPLICATE is carried in "error")
{
  "statusCode": 409,
  "message": "Pet already has an active appointment at this clinic on this date.",
  "error": "APPOINTMENT_DUPLICATE"
}
```

```json
// 409 from deactivating a service with active appointments (string code becomes "code")
{
  "statusCode": 409,
  "message": "Clinic service has active appointments and cannot be deactivated.",
  "error": "CONFLICT",
  "code": "SERVICE_HAS_ACTIVE_APPOINTMENTS"
}
```

- Appointment creation's 422s set `error` to `CLINIC_INACTIVE`, `SERVICE_NOT_IN_CLINIC`, or `SERVICE_INACTIVE` (via `new UnprocessableEntityException({ message, error })`), so `HttpExceptionFilter` places the identifier in the `error` field.
- `AppointmentTransitionService` (not exposed via HTTP yet) throws 409 with `error: "APPOINTMENT_INVALID_TRANSITION"` and 400 for a missing rejection reason; out-of-scope customer appointments are reported as 404.
- `I18nModule` uses `AcceptLanguageResolver` (`Accept-Language` header), loads `en` and `vi` JSON files, and falls back to `en`.
- `HttpExceptionFilter` catches `HttpException` only; it is **not** a catch-all. Non-HTTP errors (for example an unexpected database error, a failed `findOneOrFail`, or the defensive `Unsupported sort field` error in `AppointmentsService`) go to Nest's built-in exception layer and produce a generic 500 response, with logging handled by Nest. Some services also log mapped infrastructure errors (for example, `MediaService` logs the ImageKit error code before throwing 502).

## Implementation Notes

- **Auth tokens:** access and refresh tokens are signed separately (`JWT_SECRET`/`JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`/`JWT_REFRESH_EXPIRES_IN`), both carrying `sub`, `email`, `roles`, `name`, and a random UUID `jti`. Refresh tokens are stored as SHA-256 hashes in `user_tokens` with `expires_at` and `revoked_at`; access-token revocation is stored in Redis as `blacklist:jti:<jti>` (TTL = remaining token lifetime) or `blacklist:token:<token>` when no `jti` exists. Refresh rotation uses a transaction with `pessimistic_write` lock on the stored token row.
- **Login:** normalizes email (`toLowerCase().trim()`), loads the user with `password_hash` (column is `select: false` by default) and roles, compares with bcrypt (`common/utils/password.util.ts`, `SALT_ROUNDS` env), rejects inactive users with 401, then creates the token pair plus a stored refresh token row and returns `{ access_token, refresh_token, user }` (safe user without `password_hash`).
- **Registration:** the DTO contains a `role` field, but `AuthService.register` ignores it and assigns CUSTOMER (fails 500 if the CUSTOMER role is not seeded). It validates `password === confirm_password`, normalizes email, rejects duplicates with 409, hashes the password, and returns a safe user without tokens. `phone` is optional; `full_name` is required.
- **Google OAuth:** `GET /auth/google` uses `GoogleAuthGuard` (passport-google-oauth20, scope `email` + `profile`); `GET /auth/google/callback` exchanges `req.user` via `oauthLogin`: existing OAuth account → login (inactive rejected); else find user by email → create CUSTOMER with a random password if missing → link the OAuth account → issue tokens. Redirect target: `${FRONTEND_URL}/auth/callback#access_token=...&refresh_token=...&roles=ADMIN,CLINIC_ADMIN`, or `${FRONTEND_URL}/login?error=oauth_failed` on failure. Tokens are in the URL fragment, not the query string.
- **Clinic registration:** `POST /api/clinics/register` is CUSTOMER-only and transactional: add CLINIC_ADMIN role to the user, create the clinic, create the clinic assignment. `POST /api/clinics` is a separate ADMIN-only operation that can assign existing CLINIC_ADMIN users (`clinic_admin_ids`). A user cannot register a second clinic (409 if they already have CLINIC_ADMIN or any assignment).
- **Appointment transitions:** `AppointmentTransitionService` and `AppointmentStatusHistoryEntity` exist, with the transition matrix in `appointment-transitions.ts` (PENDING → CONFIRMED/REJECTED by CLINIC_ADMIN/ADMIN, PENDING → CANCELLED by CUSTOMER/ADMIN; CONFIRMED → CANCELLED by CUSTOMER/CLINIC_ADMIN/ADMIN, CONFIRMED → COMPLETED by CLINIC_ADMIN/ADMIN; terminal states have no outgoing transitions). The matrix is marked as not yet signed off by the product owner, and **no HTTP route exposes transitions**. The service opens its own transaction, applies the optimistic status guard, records history, and calls the `afterCommit` hook (a debug-log no-op).
- **Clinic-service deletion:** returns 409 `appointment_policy_not_configured` after checking access and existence; the `deleted_at` column exists (`1767226800000-add-clinic-service-deleted-at.ts`) but no delete policy is implemented.
- **Clinic-service status:** implemented with raw SQL rather than the repository; relies on the `clinic_services` table contract (entity owned elsewhere per code comment). Deactivation check counts `PENDING` and `CONFIRMED` appointments for that clinic and service.
- **Appointment date handling:** `TZ` is validated at startup (`assertValidAppTimezone`), used for the PostgreSQL connection timezone, and used by `todayInAppTimezone()` (`Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ })`) so the "today or later" check does not drift around UTC midnight. `appointment_date` is a PostgreSQL `date`; pet `date_of_birth` is also a calendar date returned as text to avoid timezone shifts.
- **Media:** accepts JPEG/PNG/WebP up to 10 MiB, validates MIME type and file signature (magic bytes), uploads to ImageKit with a UUID-suffixed sanitized file name, and returns the ImageKit URL/file metadata (`UploadImageResponseDto`). Pet records store only the ImageKit URL (`avatar_url`) after validating `avatar_file_id` via `files.get(fileId)`; binary content is never stored in PostgreSQL. A missing file or invalid MIME/signature is 400, oversized file is 413, ImageKit lookup/upload failures are 502.
- **Pagination defaults:** `BaseListDto` provides `page`, `limit`, `sort_by`, `sort_order`; `Users`, `Roles`, and `Clinics` allow `limit=-1` (fetch all); `Pets` and `Appointments` override `limit` to 1..100 (inclusive) and appointment listing uses `stopAtFirstError` to keep one error per parameter. Sort columns are always whitelisted in code before being interpolated into `orderBy`.
- **Runtime:** NestJS 12 on Express, PostgreSQL accessed with TypeORM 1.x (`pg`), Redis via ioredis (`REDIS_HOST`/`REDIS_PORT`), ImageKit (`@imagekit/nodejs`), Swagger (`@nestjs/swagger`), `nestjs-i18n`, `class-validator`/`class-transformer`, bcrypt, Passport (`passport-jwt`, `passport-google-oauth20`), Vitest + Supertest for tests. Default port is `PORT ?? 3001`; API prefix `/api`; Swagger `/api-docs`; CORS currently allows `http://localhost:3000` only.
- **Schema management:** `synchronize` is enabled only when `NODE_ENV === "development"`. TypeORM migrations live in `src/database/migrations/`: `1767225600000-create-clinic-services.ts`, `1767226200000-create-clinic-admins.ts`, `1767226800000-add-clinic-service-deleted-at.ts`, `1797638400000-require-clinic-admin-joined-at.ts`, `1798502400000-add-clinic-service-symptoms.ts`, plus raw SQL `150-pets-soft-delete.sql` for the pets soft-delete column. `pnpm migration:run` builds then runs against `dist/database/data-source.js`; `src/database/migrations/clinic-services.migration.spec.ts` is the DB migration test (`pnpm test:db`). Seeds (`pnpm seed`) run role → user → pet → clinic → clinic-service → appointment seeders from `src/database/seeds/main.seeder.ts`.
- **Current integrations:** `ScheduleModule.forRoot()` is registered (no scheduled jobs are currently defined in `src/`). `createObserveModule()` from `@nestjs/observe` is called in `AppModule` but `ObserveModule.forRoot(...)` is commented out, so no telemetry is configured. BullMQ packages are installed but no BullMQ module is registered. Docker Compose includes MinIO, but the backend does not use it (media goes to ImageKit).
- **Test layout:** unit specs sit beside source files (`*.spec.ts`, mocks are `vi.fn()`); the only e2e spec is `test/app.e2e-spec.ts` (sample `GET /`); `pnpm lint` uses oxlint with type-aware checks; `pnpm check:ci` runs lint, type-check, tests, and build.

## Source Map

| Topic | Main source |
|---|---|
| Bootstrap, CORS, validation, Swagger | [`src/main.ts`](../src/main.ts) |
| Root module and infrastructure | [`src/app.module.ts`](../src/app.module.ts) |
| Auth and token lifecycle | [`auth.controller.ts`](../src/modules/auth/auth.controller.ts), [`auth.service.ts`](../src/modules/auth/auth.service.ts), [`auth.strategy.ts`](../src/modules/auth/strategies/auth.strategy.ts), [`google.strategy.ts`](../src/modules/auth/strategies/google.strategy.ts) |
| Global guards and decorators | [`auth.guard.ts`](../src/modules/auth/guards/auth.guard.ts), [`roles.guard.ts`](../src/modules/auth/guards/roles.guard.ts), [`public.decorator.ts`](../src/common/decorators/public.decorator.ts), [`role.decorator.ts`](../src/common/decorators/role.decorator.ts) |
| Clinic scope and public-service optional auth | [`clinic-assignment.guard.ts`](../src/modules/clinic-services/guards/clinic-assignment.guard.ts), [`clinics-auth.reader.ts`](../src/modules/clinics/clinics-auth.reader.ts), [`patch-clinic-service-body.guard.ts`](../src/modules/clinic-services/guards/patch-clinic-service-body.guard.ts) |
| Clinic and service APIs | [`clinics.controller.ts`](../src/modules/clinics/clinics.controller.ts), [`clinics.service.ts`](../src/modules/clinics/clinics.service.ts), [`clinic-services.controller.ts`](../src/modules/clinic-services/clinic-services.controller.ts), [`clinic-services.service.ts`](../src/modules/clinic-services/clinic-services.service.ts), [`clinic-service-status.service.ts`](../src/modules/clinic-services/clinic-service-status.service.ts) |
| Pets and media | [`pets.controller.ts`](../src/modules/pets/pets.controller.ts), [`pets.service.ts`](../src/modules/pets/pets.service.ts), [`media.controller.ts`](../src/modules/media/media.controller.ts), [`media.service.ts`](../src/modules/media/media.service.ts) |
| Appointment business logic | [`appointments.controller.ts`](../src/modules/appointments/appointments.controller.ts), [`appointments.service.ts`](../src/modules/appointments/appointments.service.ts), [`appointment-scope.ts`](../src/modules/appointments/appointment-scope.ts), [`appointment-transitions.ts`](../src/modules/appointments/appointment-transitions.ts), [`appointment-transition.service.ts`](../src/modules/appointments/appointment-transition.service.ts) |
| Users, roles, profile | [`users.service.ts`](../src/modules/users/users.service.ts), [`roles.service.ts`](../src/modules/roles/roles.service.ts), [`profile.service.ts`](../src/modules/profile/profile.service.ts) |
| Validation pipes and DTOs | [`create-pet.dto.ts`](../src/modules/pets/dto/create-pet.dto.ts), [`create-appointment.dto.ts`](../src/modules/appointments/dto/create-appointment.dto.ts), [`query-appointment.dto.ts`](../src/modules/appointments/dto/query-appointment.dto.ts), [`date.util.ts`](../src/common/utils/date.util.ts) |
| Entities and constraints | [`appointment.entity.ts`](../src/modules/appointments/entities/appointment.entity.ts), [`clinic-service.entity.ts`](../src/modules/clinic-services/entities/clinic-service.entity.ts), [`clinic-admin.entity.ts`](../src/modules/clinics/entities/clinic-admin.entity.ts), [`base.entity.ts`](../src/common/entities/base.entity.ts) |
| Error and success response handling | [`http-exception.filter.ts`](../src/common/filters/http-exception.filter.ts), [`transform.interceptor.ts`](../src/common/interceptors/transform.interceptor.ts), [`pets-access-exception.filter.ts`](../src/modules/pets/pets-access-exception.filter.ts), [`clinics-access-exception.filter.ts`](../src/modules/clinics/clinics-access-exception.filter.ts), [`clinics-query-exception.filter.ts`](../src/modules/clinics/clinics-query-exception.filter.ts), [`appointments-access-exception.filter.ts`](../src/modules/appointments/appointments-access-exception.filter.ts) |
| Localization | [`i18n/en/errors.json`](../i18n/en/errors.json), [`i18n/vi/errors.json`](../i18n/vi/errors.json), [`i18n/en/validation.json`](../i18n/en/validation.json), [`i18n/vi/validation.json`](../i18n/vi/validation.json) |
| Database tooling and seeds | [`data-source.ts`](../src/database/data-source.ts), [`main.seeder.ts`](../src/database/seeds/main.seeder.ts), [`migrations/`](../src/database/migrations/) |
