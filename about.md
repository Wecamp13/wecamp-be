# Booking-Hotel — Project Documentation

> An Online Travel Agency (OTA) platform inspired by Booking.com. The repository currently contains the **backend API** and implements the identity and access management slice: registration, login, refresh-token rotation, logout, Google OAuth, users, roles, and RBAC plumbing. The hotel, room, inventory, booking, payment, and review domains are designed below but **not implemented yet**.

The actual code is the source of truth for this document. Anything marked **Planned** does not exist in the repository today.

---

# 1. Current Implementation Status

| Area | Status | Notes |
| --- | --- | --- |
| Authentication (register, login, refresh, logout) | Implemented | JWT access + refresh tokens, refresh rotation, Redis blacklist |
| Google OAuth | Implemented | `passport-google-oauth20`; creates a `CUSTOMER` on first login |
| Users module | Implemented | List/filter/sort/paginate, create, read, update, soft delete |
| Roles module | Implemented | List/filter/sort/paginate, read, update description |
| RBAC plumbing | Partially implemented | Global JWT guard and `RolesGuard` exist, but no route uses `@Roles` yet |
| Redis | Implemented | Used only for access-token blacklisting |
| Response envelope | Implemented | `TransformInterceptor` wraps successful responses |
| Input validation | Implemented | Global `ValidationPipe` with `transform` + `whitelist` |
| Swagger | Implemented | Auto-generated at `/api-docs` |
| Database seeding | Implemented | Roles and demo accounts from environment variables |
| Hotel / room / inventory / booking / payment / review domains | Planned | See Appendix A |
| Partner profiles | Planned | Not in the schema |
| Frontend (Next.js) | Planned | Not in this repository |
| File storage (MinIO/Cloudinary) | Infrastructure only | MinIO runs in Docker Compose; no Nest module uses it |
| Migrations | Not implemented | Schema is created by TypeORM `synchronize` in development |
| Global exception filter / logging | Not implemented | Nest default exception handling is used |
| NestJS Observe telemetry | Not linked | `ObserveModule` is commented out in `AppModule` |

---

# 2. Project Overview

## 2.1. Introduction

**Booking-Hotel** is intended to be an OTA platform where customers discover hotels, check availability, and make reservations online. The backend is built as a NestJS modular monolith and currently exposes the identity and access management API.

The platform is designed around three roles:

- **Customer:** Search hotels, explore room options, make reservations, manage bookings, and process payments.
- **Partner:** Manage hotel properties, room types, pricing, inventory, and customer reservations.
- **Admin:** Manage users, approve hotel listings, monitor bookings, and oversee platform operations.

Only the account, role, and session parts of this vision exist in code today.

## 2.2. Target Users

| Role | Responsibilities | Implemented today |
| --- | --- | --- |
| Customer | Discover hotels and make reservations | Account registration and session only |
| Partner | Manage hotel properties and reservations | Account registration and session only |
| Admin | Manage and supervise the platform | Account, user, and role management endpoints |

## 2.3. Project Objectives

- Build a functional hotel booking platform.
- Design a relational database using PostgreSQL.
- Implement authentication and Role-Based Access Control (RBAC).
- Handle concurrent booking requests and prevent overbooking. *(planned)*
- Apply database transactions to maintain data consistency. *(used for refresh-token rotation today)*
- Build responsive interfaces for all three user roles. *(planned)*
- Implement automated testing and deployment. *(testing exists; deployment is not automated)*
- Prepare a production-oriented architecture that supports future expansion.

---

# 3. Technology Stack

## 3.1. Implemented

| Layer | Technology |
| --- | --- |
| Programming language | TypeScript (ESM; relative imports use `.js`) |
| Runtime | Node.js |
| Backend framework | NestJS 12 on Express (`@nestjs/platform-express`) |
| Database | PostgreSQL 16 (Docker Compose) |
| ORM | TypeORM 1.x with `@nestjs/typeorm` |
| Migrations | None; `synchronize` is enabled when `NODE_ENV=development` |
| Cache / token blacklist | Redis 7 via `ioredis` |
| Authentication | JWT access + refresh tokens (`@nestjs/jwt`, `passport-jwt`) |
| Social login | Google OAuth 2.0 (`passport-google-oauth20`) |
| Authorization | Role-Based Access Control via a global guard |
| Validation | `class-validator` + `class-transformer` through a global `ValidationPipe` |
| Password hashing | `bcrypt` |
| API documentation | `@nestjs/swagger` (Swagger UI at `/api-docs`) |
| Configuration | `@nestjs/config` reading `.env` |
| Seeding | `typeorm-extension` |
| Testing | Vitest (unit) and Supertest (e2e) |
| Object storage | MinIO in Docker Compose (not wired into the application) |
| Observability | NestJS Observe (`@nestjs/observe`), module currently commented out |

## 3.2. Planned / Not In This Repository

| Layer | Technology |
| --- | --- |
| Frontend | Next.js |
| Data fetching | TanStack Query |
| Form management | React Hook Form |
| Frontend validation | Zod |
| UI framework | Tailwind CSS |
| UI components | shadcn/ui |
| Image storage | Cloudinary |
| Deployment | Vercel + Render |
| Real payment providers | VNPay, MoMo, Stripe |

The original design mentioned Prisma and Jest; the codebase uses **TypeORM** and **Vitest** instead.

---

# 4. Architecture

## 4.1. Modular Monolith

Each business domain is a NestJS module. Modules currently present:

```text
src/
├── common/
│   ├── base/
│   │   ├── dto/                    # BaseListDto, ApiResponseDto
│   │   └── interface/              # PaginationResult
│   ├── decorators/                 # @Public, @Roles, @ExtractToken
│   ├── entities/                   # BaseEntity
│   ├── enums/                      # RoleEnum
│   ├── interceptors/               # TransformInterceptor
│   ├── types/                      # RequestWithUser
│   └── utils/                      # bcrypt helpers
├── database/
│   ├── data-source.ts              # CLI/seeder DataSource
│   └── seeds/                      # MainSeeder, RoleSeeder, UserSeeder
├── modules/
│   ├── auth/
│   │   ├── dto/                    # Register, Login, Refresh, Logout
│   │   ├── entities/               # UserTokenEntity, OAuthAccountEntity
│   │   ├── guards/                 # JwtAuthGuard, RolesGuard, GoogleAuthGuard
│   │   ├── strategies/             # JwtStrategy, GoogleStrategy
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   └── auth.module.ts
│   ├── roles/
│   │   ├── dto/                    # UpdateRole, QueryRole
│   │   ├── entities/               # RoleEntity
│   │   ├── roles.controller.ts
│   │   ├── roles.service.ts
│   │   └── roles.module.ts
│   ├── users/
│   │   ├── dto/                    # CreateUser, UpdateUser, QueryUser
│   │   ├── entities/               # UserEntity
│   │   ├── users.controller.ts
│   │   ├── users.service.ts
│   │   └── users.module.ts
│   └── redis/                      # Global Redis provider
├── app.controller.ts
├── app.module.ts
├── app.service.ts
└── main.ts
```

Planned modules (`partners`, `hotels`, `amenities`, `room-types`, `inventories`, `search`, `bookings`, `payments`, `admin`) do not exist yet.

## 4.2. Request Pipeline

1. `JwtAuthGuard` (global `APP_GUARD`) requires a valid Bearer token unless the route is marked `@Public()`.
2. `RolesGuard` (global `APP_GUARD`) checks `@Roles(...)` metadata against the JWT role. Routes without `@Roles` allow any authenticated user.
3. The global `ValidationPipe` transforms and validates the request DTO.
4. The controller delegates to the module service.
5. The service reads/writes PostgreSQL through TypeORM.
6. `TransformInterceptor` wraps successful responses as `{ code, message, data }`.
7. Exceptions are handled by Nest's default exception filter and are **not** wrapped.

## 4.3. Global Runtime Settings

| Setting | Value |
| --- | --- |
| Global route prefix | `api` (no API version segment) |
| Default port | `PORT`, falling back to `3001` |
| Swagger UI | `/api-docs` |
| Response envelope | `{ code, message, data }` |
| Validation | `transform: true`, `whitelist: true` |

---

# 5. Database Design (Implemented)

## 5.1. Conventions

- Primary keys are UUIDs (`uuid_generate_v4()`).
- Every entity extends `BaseEntity`, so every table has:
  - `id uuid` — primary key.
  - `created_at timestamp` — not null, default `now()`.
  - `updated_at timestamp` — not null, default `now()`.
  - `deleted_at timestamp` — nullable; used for soft deletes.
- Timestamps created by `BaseEntity` are `timestamp` (without time zone). `refresh_tokens.expires_at` and `revoked_at` are `timestamptz`.
- Column names are `snake_case`; TypeScript properties are `snake_case` for entity columns and `camelCase` only where the code uses it (it does not).
- Uniqueness of `users.email` and `roles.name` is enforced in application code, not by database constraints.

## 5.2. Table: `users`

Stores all platform accounts.

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| created_at | timestamp | NOT NULL, default `now()` |
| updated_at | timestamp | NOT NULL, default `now()` |
| deleted_at | timestamp | NULL (soft delete) |
| email | varchar | NOT NULL |
| password_hash | varchar | NOT NULL; excluded from queries by default (`select: false`) |
| full_name | varchar | NOT NULL |
| phone | varchar | NULL |
| avatar_url | text | NULL |
| is_email_verified | boolean | NOT NULL, default `false` |
| is_active | boolean | NOT NULL, default `true` |
| role_id | uuid | NOT NULL, FK → `roles.id` |

Entity properties:

| Property | Type | Notes |
| --- | --- | --- |
| `email` | `string` | Normalized to lowercase/trimmed by auth flows |
| `password_hash` | `string` | Never returned by `users` queries by default |
| `full_name` | `string` | — |
| `phone` | `string \| null` | Nullable |
| `avatar_url` | `string \| null` | Nullable |
| `is_email_verified` | `boolean` | Reset to `false` when an admin changes the email |
| `is_active` | `boolean` | Not currently checked during login |
| `role` | `RoleEntity` | Many-to-one; column `role_id` |
| `tokens` | `UserTokenEntity[]` | Inverse side; no eager loading |
| `oauth_accounts` | `OAuthAccountEntity[]` | Inverse side; no eager loading |

## 5.3. Table: `roles`

Stores platform roles.

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| created_at | timestamp | NOT NULL, default `now()` |
| updated_at | timestamp | NOT NULL, default `now()` |
| deleted_at | timestamp | NULL (soft delete) |
| name | varchar | NOT NULL |
| description | text | NOT NULL |

Seeded roles (from `RoleEnum`):

- `ADMIN`
- `PARTNER`
- `CUSTOMER`

## 5.4. Table: `refresh_tokens`

Stores hashed refresh tokens.

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| created_at | timestamp | NOT NULL, default `now()` |
| updated_at | timestamp | NOT NULL, default `now()` |
| deleted_at | timestamp | NULL (soft delete) |
| user_id | uuid | NOT NULL, FK → `users.id`, `ON DELETE CASCADE` |
| token_hash | varchar | NOT NULL |
| expires_at | timestamptz | NOT NULL |
| revoked_at | timestamptz | NULL |

Security rule: only the SHA-256 hash of the refresh token is stored. Raw refresh tokens are never persisted.

## 5.5. Table: `oauth_accounts`

Links external provider accounts to users.

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| created_at | timestamp | NOT NULL, default `now()` |
| updated_at | timestamp | NOT NULL, default `now()` |
| deleted_at | timestamp | NULL (soft delete) |
| user_id | uuid | NOT NULL, FK → `users.id`, `ON DELETE CASCADE` |
| provider | varchar | NOT NULL |
| provider_account_id | varchar | NOT NULL |

Unique constraint: `UNIQUE(provider, provider_account_id)`.

## 5.6. ERD (Implemented)

```mermaid
erDiagram
    ROLES {
        uuid id PK
        varchar name
        text description
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    USERS {
        uuid id PK
        varchar email
        varchar password_hash
        varchar full_name
        varchar phone
        text avatar_url
        boolean is_email_verified
        boolean is_active
        uuid role_id FK
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        varchar token_hash
        timestamptz expires_at
        timestamptz revoked_at
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    OAUTH_ACCOUNTS {
        uuid id PK
        uuid user_id FK
        varchar provider
        varchar provider_account_id
        timestamp created_at
        timestamp updated_at
        timestamp deleted_at
    }

    ROLES ||--o{ USERS : assigns
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ OAUTH_ACCOUNTS : links
```

## 5.7. Constraints & Indexes (Implemented)

| Table | Constraint / Index |
| --- | --- |
| users | PRIMARY KEY (id) |
| users | FOREIGN KEY (role_id) → roles.id |
| roles | PRIMARY KEY (id) |
| refresh_tokens | PRIMARY KEY (id) |
| refresh_tokens | FOREIGN KEY (user_id) → users.id ON DELETE CASCADE |
| oauth_accounts | PRIMARY KEY (id) |
| oauth_accounts | FOREIGN KEY (user_id) → users.id ON DELETE CASCADE |
| oauth_accounts | UNIQUE (provider, provider_account_id) |

There is no `user_roles` join table: a user has exactly one role through `users.role_id`.

## 5.8. Schema Management

- The application uses `autoLoadEntities: true`.
- `synchronize` is `true` only when `NODE_ENV === 'development'`; otherwise the schema is not changed automatically.
- No migration files exist. `src/database/data-source.ts` is used by `typeorm-extension` for seeding and loads entities from `src/**/*.entity.ts`.
- Soft deletes are used for users (`DELETE /api/users/:id` sets `deleted_at`).

---

# 6. API Reference

## 6.1. Conventions

- Base URL: `http://{HOST}:{PORT}/api`
- Swagger UI: `http://{HOST}:{PORT}/api-docs`
- Authentication: `Authorization: Bearer <access_token>`
- Successful response envelope:

```json
{
  "code": 200,
  "message": "Success",
  "data": {}
}
```

- Error responses use Nest's default shape and are not wrapped:

```json
{
  "statusCode": 400,
  "message": ["email must be an email"],
  "error": "Bad Request"
}
```

- Paginated responses:

```json
{
  "items": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "total_pages": 0
  }
}
```

- `limit = -1` returns every matching record; `meta.page` is then `1` and `meta.total_pages` is `1`.

## 6.2. App

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api` | Public | Returns `"Hello World!"` |

## 6.3. Authentication

| Method | Path | Auth | Body | Success |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | `RegisterDto` | `201` created user (no `password_hash`) |
| POST | `/api/auth/login` | Public | `LoginDto` | `201` `{ access_token, refresh_token, user }` |
| POST | `/api/auth/refresh` | Public | `RefreshDto` | `201` `{ access_token, refresh_token }` |
| POST | `/api/auth/logout` | Bearer | `LogoutDto` | `201` `"Logged out"` |
| GET | `/api/auth/google` | Public | — | Redirects to Google |
| GET | `/api/auth/google/callback` | Public | — | `201` `{ access_token, refresh_token, user }` |

`POST` handlers use Nest's default `201` status. The access token is also read from the `Authorization` header on logout so it can be blacklisted.

### `RegisterDto`

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| email | string | Yes | valid email, max 255 |
| password | string | Yes | 3–72 characters |
| confirm_password | string | Yes | 3–72 characters; must equal `password` |
| full_name | string | Yes | non-empty, max 100 |
| phone | string | No | max 20 |
| role | `RoleEnum` | Yes | `ADMIN`, `PARTNER`, or `CUSTOMER` |

Current behaviour: registration accepts all three roles, including `ADMIN`. There is no email-verification step.

### `LoginDto`

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| email | string | Yes | valid email |
| password | string | Yes | non-empty |

### `RefreshDto` / `LogoutDto`

| Field | Type | Required |
| --- | --- | --- |
| refresh_token | string | Yes |

## 6.4. Users

All user endpoints require a valid access token. No route currently restricts them by role.

| Method | Path | Body / Query | Success |
| --- | --- | --- | --- |
| POST | `/api/users` | `CreateUserDto` | `201` user with role |
| GET | `/api/users` | `QueryUserDto` | `200` paginated users |
| GET | `/api/users/:id` | — | `200` user with role |
| PATCH | `/api/users/:id` | `UpdateUserDto` | `200` updated user |
| DELETE | `/api/users/:id` | — | `200` `null` (soft delete) |

### `CreateUserDto`

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| email | string | Yes | valid email, non-empty |
| password | string | Yes | 3–72 characters |
| full_name | string | Yes | non-empty, max 100 |
| phone | string | No | max 20 |
| avatar_url | string | No | — |
| role_id | uuid | Yes | must reference an existing role |

### `UpdateUserDto`

`PartialType(CreateUserDto)`: every field is optional.

- Changing `email` checks for duplicates and resets `is_email_verified` to `false`.
- Changing `password` hashes the new value; the current password is not required.
- Changing `role_id` validates that the role exists.
- Other provided fields (`full_name`, `phone`, `avatar_url`) are assigned directly.

### `QueryUserDto`

| Field | Type | Required | Behaviour |
| --- | --- | --- | --- |
| page | integer | Yes | ≥ 1 |
| limit | integer | Yes | ≥ -1; `-1` returns all |
| sort_by | string | No | one of `email`, `full_name`, `phone`, `created_at`; default `created_at` |
| sort_order | string | No | `ASC` or `DESC`; default `DESC` |
| email | string | No | partial, case-insensitive (`ILIKE '%value%'`) |
| full_name | string | No | partial, case-insensitive |
| phone | string | No | partial, case-insensitive |
| role | `RoleEnum` | No | exact role name |

Invalid `sort_by` or `sort_order` returns `400`.

## 6.5. Roles

All role endpoints require a valid access token. No route currently restricts them by role.

| Method | Path | Body / Query | Success |
| --- | --- | --- | --- |
| GET | `/api/roles` | `QueryRoleDto` | `200` paginated roles |
| GET | `/api/roles/:id` | — | `200` role |
| PATCH | `/api/roles/:id` | `UpdateRoleDto` | `200` updated role |

### `UpdateRoleDto`

| Field | Type | Required | Validation |
| --- | --- | --- | --- |
| description | string | No | — |

`name` is intentionally not updatable through this endpoint.

### `QueryRoleDto`

| Field | Type | Required | Behaviour |
| --- | --- | --- | --- |
| page | integer | Yes | ≥ 1 |
| limit | integer | Yes | ≥ -1; `-1` returns all |
| sort_by | string | No | one of `name`, `description`, `created_at`; default `created_at` |
| sort_order | string | No | `ASC` or `DESC`; default `DESC` |
| name | string | No | partial, case-insensitive |
| description | string | No | partial, case-insensitive |

---

# 7. Authentication & Authorization

## 7.1. Registration

1. `password` and `confirm_password` must match.
2. Email is lowercased and trimmed.
3. Duplicate email is rejected with `409 Conflict` (application-level check).
4. The role is looked up by name; an unknown role returns `400`.
5. The password is hashed with bcrypt (`SALT_ROUNDS`).
6. The user is saved and returned without `password_hash`.

## 7.2. Login

1. The user is loaded by normalized email, explicitly selecting `password_hash`.
2. The password is compared with bcrypt; failure returns `401`.
3. A session is created:
   - Access JWT signed with `JWT_SECRET` and `JWT_EXPIRES_IN`.
   - Refresh JWT signed with `JWT_REFRESH_SECRET` and `JWT_REFRESH_EXPIRES_IN`.
   - Payload: `{ sub, email, role, name, jti }`.
   - The refresh token is stored as `sha256(refresh_token)` with `expires_at` taken from the JWT `exp`.
4. The response contains both tokens and the safe user object.

## 7.3. Refresh Token Rotation

1. The refresh JWT signature and expiry are verified.
2. In a database transaction, the stored token row is selected by `user_id` + `token_hash` with `pessimistic_write` locking.
3. Missing, revoked, or expired rows return `401`.
4. The old row is revoked (`revoked_at = now()`).
5. A new access/refresh pair is issued and the new refresh hash is stored.
6. The new pair is returned.

## 7.4. Logout

1. The refresh JWT is verified.
2. The matching non-revoked refresh token is marked revoked. Revoking is idempotent.
3. The access token's `jti` is written to Redis as `blacklist:jti:<jti>` with a TTL equal to the token's remaining lifetime.
4. `JwtStrategy` rejects requests whose `jti` is present in the blacklist.

## 7.5. Google OAuth

1. `GET /api/auth/google` redirects to Google.
2. The callback receives `{ provider, provider_account_id, email, name, avatar }`.
3. If the OAuth account exists, a session is created for its user.
4. Otherwise the user is looked up by email:
   - Existing user: the OAuth account is linked to it.
   - New user: a `CUSTOMER` is created with a random password, `phone = null`, and the provider avatar.
5. A normal login session is returned.

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` are required at boot because `GoogleStrategy` is always instantiated.

## 7.6. RBAC

- `RoleEnum`: `ADMIN`, `PARTNER`, `CUSTOMER`.
- `JwtAuthGuard` is registered globally with `APP_GUARD`; `@Public()` routes bypass it.
- `RolesGuard` is registered globally with `APP_GUARD`. It reads `@Roles(...)` metadata:
  - No `@Roles` metadata → any authenticated user is allowed.
  - Otherwise `request.user.role` must be in the list.
- `@Roles()` and `@Public()` are defined in `src/common/decorators`.
- `@Roles()` is not applied to any route yet, so every non-public route is available to any authenticated user.
- Ownership checks (for example, a partner editing only their own hotel) are **not implemented**.

## 7.7. Known Limitations

- `is_active` is not checked during login or token refresh.
- Self-registration allows the `ADMIN` role.
- There is no email verification, password reset, or change-password endpoint.
- There is no logout-all-devices endpoint.
- Access tokens are blacklisted per `jti`; the fallback key for tokens without `jti` is written but not checked by `JwtStrategy` (issued tokens always include `jti`).

---

# 8. Validation, Responses & Errors

- `main.ts` registers `ValidationPipe({ transform: true, whitelist: true })`.
- Query numbers are converted with `@Type(() => Number)` on `BaseListDto`.
- `whitelist: true` strips unknown properties; it does not reject them.
- Missing/invalid fields produce `400 Bad Request` with an array of messages.
- Successful responses are wrapped by `TransformInterceptor` as `{ code, message, data }`.
- Errors are produced by Nest's default exception filter: `{ statusCode, message, error }`.
- Services throw:
  - `400 BadRequestException` for invalid input/state.
  - `401 UnauthorizedException` for authentication failures.
  - `404 NotFoundException` for missing records.
  - `409 ConflictException` for duplicate registration emails.

---

# 9. Configuration & Seeding

## 9.1. Environment Variables

`ConfigModule.forRoot({ isGlobal: true })` loads `.env`.

| Variable | Used | Purpose |
| --- | --- | --- |
| NODE_ENV | Yes | `development` enables TypeORM `synchronize` |
| HOST | Yes | Used in the startup log URL |
| PORT | Yes | Listen port; default `3001` |
| TZ | Yes (required) | Sets `process.env.TZ` and the PostgreSQL connection timezone |
| DB_HOST | Yes (required) | PostgreSQL host |
| DB_PORT | Yes (required) | PostgreSQL port |
| DB_USERNAME | Yes (required) | PostgreSQL user |
| DB_PASSWORD | Yes (required) | PostgreSQL password |
| DB_DATABASE | Yes (required) | PostgreSQL database |
| JWT_SECRET | Yes (required) | Access-token signing secret |
| JWT_EXPIRES_IN | Yes (required) | Access-token lifetime |
| JWT_REFRESH_SECRET | Yes (required) | Refresh-token signing secret |
| JWT_REFRESH_EXPIRES_IN | Yes (required) | Refresh-token lifetime |
| SALT_ROUNDS | Yes | bcrypt cost; read from `process.env` at module load |
| REDIS_HOST | Yes (required) | Redis host |
| REDIS_PORT | Yes (required) | Redis port |
| GOOGLE_CLIENT_ID | Yes (required) | Google OAuth client id |
| GOOGLE_CLIENT_SECRET | Yes (required) | Google OAuth client secret |
| GOOGLE_CALLBACK_URL | Yes (required) | Google OAuth callback URL |
| SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD | Seed only | Admin demo account |
| SEED_PARTNER_EMAIL / SEED_PARTNER_PASSWORD | Seed only | Partner demo account |
| SEED_CUSTOMER_EMAIL / SEED_CUSTOMER_PASSWORD | Seed only | Customer demo account |
| APP_LANGUAGE, FALLBACK_LANGUAGE, REQUEST_BODY_LIMIT, ENABLE_CRON | No | Present in `.env`, not read by current code |
| REDIS_PASSWORD, REDIS_PREFIX | No | Present in `.env`, not read by current code |
| MINIO_* | No | Used by `docker-compose.yml` only |
| OBSERVE_APP_KEY / OBSERVE_APP_SECRET | No | Observe module is commented out |

## 9.2. Seeding

```bash
npm run seed
```

`typeorm-extension` reads `src/database/data-source.ts` and runs `MainSeeder`:

1. `RoleSeeder` creates `ADMIN`, `PARTNER`, and `CUSTOMER`, and updates descriptions if they changed.
2. `UserSeeder` creates one account per role from the `SEED_*` variables, with `is_email_verified = true` and `is_active = true`. Existing accounts are skipped.

Both seeders are idempotent.

## 9.3. Commands

| Command | Purpose |
| --- | --- |
| `npm run start` | Start the API |
| `npm run start:dev` | Start with watch mode |
| `npm run start:prod` | Run the built output |
| `npm run build` | Compile with Nest CLI |
| `npm run seed` | Run database seeders |
| `npm test` | Run unit tests (Vitest) |
| `npm run test:e2e` | Run e2e tests (Vitest + Supertest) |
| `npm run test:cov` | Unit tests with coverage |
| `npm run lint` | Run oxlint |
| `npm run format` | Run Prettier |

---

# 10. Testing

- Unit tests live beside the code as `*.spec.ts` and run with Vitest (`vitest.config.ts`).
- The e2e test lives in `test/` and runs with `vitest.config.e2e.ts`.
- Current coverage focuses on:
  - Refresh-token hashing, rotation, revocation, and logout blacklisting (`auth.service.spec.ts`).
  - Users and roles pagination, filtering, sorting defaults, and validation (`users.service.spec.ts`, `roles.service.spec.ts`).
  - DTO optionality and validation rules (`role.dto.spec.ts`, `auth.dto.spec.ts`).
  - Controller wiring (`users.controller.spec.ts`, `roles.controller.spec.ts`, `auth.controller.spec.ts`).
- There are no database or Redis integration tests; services are tested with mocks.
- There is no automated deployment pipeline.

---

# 11. Planned Scope (Not Implemented)

The following sections describe the intended product. They are kept as a design reference and must not be read as implemented behaviour.

## 11.1. Planned Domain Workflows

### Hotel Onboarding

1. Partner registers an account.
2. Partner creates a hotel property.
3. Partner provides hotel information, address, images, and amenities.
4. Partner creates room types and pricing.
5. Partner submits the hotel for approval.
6. Admin reviews the hotel.
7. Admin approves or rejects the submission.
8. Approved hotels become visible to customers.

Hotel status lifecycle: `DRAFT → PENDING_APPROVAL → APPROVED`, with `PENDING_APPROVAL → REJECTED` and `APPROVED → SUSPENDED`.

### Hotel Booking

1. Customer searches for hotels by destination.
2. Customer selects check-in and check-out dates.
3. Customer specifies guests and rooms.
4. The system retrieves matching hotels.
5. Customer views hotel details and available room types.
6. Customer selects a room.
7. The system validates availability and calculates the total price.
8. Customer creates a booking.
9. The system reserves inventory in a database transaction.
10. Customer completes mock payment.
11. The system confirms the booking.
12. Customer receives a booking confirmation.

### Booking Status Lifecycle

`PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`, `EXPIRED`, `COMPLETED`.

Payment status: `PENDING`, `SUCCESS`, `FAILED`, `REFUNDED`.

### Inventory Management

Inventory is managed daily per room type:

`Available Rooms = Total Rooms - Reserved Rooms`

Rules:

- Inventory is checked for every night of the stay.
- Check-out date is exclusive.
- Inventory updates are atomic.
- Concurrent requests must not oversell.
- Failed transactions roll back all inventory changes.

## 11.2. Planned Modules

| Module | Responsibility |
| --- | --- |
| partners | Partner business profile |
| hotels | Hotel properties, images, amenities, approval workflow |
| amenities | Reusable amenity catalogue |
| room-types | Room categories, images, pricing |
| inventories | Daily availability and price overrides |
| search | Hotel search, filters, sorting |
| bookings | Booking creation, status transitions, history |
| payments | Payment attempts and statuses |
| admin | Platform administration |

## 11.3. Critical Engineering Considerations (Planned)

### Preventing Overbooking

- Use PostgreSQL transactions.
- Lock inventory rows with `SELECT ... FOR UPDATE`, or use atomic conditional updates.
- Validate every date in the requested stay.
- Update inventory inside the same transaction.
- Roll back the whole transaction if any date has insufficient inventory.

### Booking Price Snapshot

Historical prices must not be recalculated from current room prices. Use snapshot columns on booking items and nightly rows.

### Booking & Payment Separation

Bookings and payments are independent so that multiple payment attempts, refunds, and reconciliation are possible.

### Ownership Authorization

Partner access must be restricted to their own hotels. Authorization must check both the user role and resource ownership. This is not implemented yet.

### Inventory Release

When a booking expires or is cancelled, validate the state, release inventory exactly once, update the status, and record status history, all transactionally.

---

# Appendix A: Planned Database Schema (Not Implemented)

> None of the tables below exist in the current database. They describe the intended MVP schema for the hotel, room, inventory, booking, payment, and review domains.

## A.1. Hotel Management

### `hotels`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| partner_id | uuid | FK → `partner_profiles.id` |
| name | varchar(255) | NOT NULL |
| slug | varchar(300) | UNIQUE |
| description | text | NULL |
| hotel_type | varchar(50) | NOT NULL |
| star_rating | smallint | NULL, 1–5 |
| address | varchar(500) | NOT NULL |
| ward | varchar(150) | NULL |
| district | varchar(150) | NULL |
| city | varchar(150) | NOT NULL |
| country | varchar(100) | NOT NULL |
| latitude | decimal(10,7) | NULL |
| longitude | decimal(10,7) | NULL |
| check_in_time | time | NULL |
| check_out_time | time | NULL |
| status | varchar(30) | NOT NULL |
| rejection_reason | text | NULL |
| approved_at | timestamptz | NULL |
| approved_by | uuid | FK → `users.id`, NULL |
| created_at / updated_at | timestamptz | NOT NULL |

Hotel statuses: `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `SUSPENDED`.

### `hotel_images`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| hotel_id | uuid | FK → `hotels.id` |
| image_url | text | NOT NULL |
| is_thumbnail | boolean | DEFAULT FALSE |
| display_order | int | DEFAULT 0 |
| created_at | timestamptz | NOT NULL |

### `amenities`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| name | varchar(100) | UNIQUE |
| icon | varchar(100) | NULL |
| category | varchar(50) | NULL |

### `hotel_amenities`

| Column | Type | Constraints |
| --- | --- | --- |
| hotel_id | uuid | PK, FK → `hotels.id` |
| amenity_id | uuid | PK, FK → `amenities.id` |

### `partner_profiles`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| user_id | uuid | UNIQUE, FK → `users.id` |
| business_name | varchar(255) | NOT NULL |
| business_phone | varchar(20) | NULL |
| business_email | varchar(255) | NULL |
| tax_code | varchar(50) | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

## A.2. Room & Inventory Management

### `room_types`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| hotel_id | uuid | FK → `hotels.id` |
| name | varchar(150) | NOT NULL |
| description | text | NULL |
| max_adults | smallint | NOT NULL |
| max_children | smallint | DEFAULT 0 |
| bed_type | varchar(100) | NULL |
| room_size | decimal(6,2) | NULL |
| total_rooms | int | NOT NULL |
| base_price | decimal(12,2) | NOT NULL |
| currency | char(3) | DEFAULT 'VND' |
| is_active | boolean | DEFAULT TRUE |
| created_at / updated_at | timestamptz | NOT NULL |

### `room_images`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| room_type_id | uuid | FK → `room_types.id` |
| image_url | text | NOT NULL |
| display_order | int | DEFAULT 0 |

### `room_inventories`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| room_type_id | uuid | FK → `room_types.id` |
| date | date | NOT NULL |
| total_rooms | int | NOT NULL |
| reserved_rooms | int | DEFAULT 0 |
| price_per_night | decimal(12,2) | NOT NULL |
| is_closed | boolean | DEFAULT FALSE |
| created_at / updated_at | timestamptz | NOT NULL |

Unique constraint: `UNIQUE(room_type_id, date)`.

Checks: `total_rooms >= 0`, `reserved_rooms >= 0`, `reserved_rooms <= total_rooms`, `price_per_night >= 0`.

## A.3. Booking Management

### `bookings`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_code | varchar(30) | UNIQUE |
| customer_id | uuid | FK → `users.id` |
| status | varchar(30) | NOT NULL |
| check_in_date | date | NOT NULL |
| check_out_date | date | NOT NULL |
| adults | smallint | NOT NULL |
| children | smallint | DEFAULT 0 |
| guest_name | varchar(150) | NOT NULL |
| guest_email | varchar(255) | NOT NULL |
| guest_phone | varchar(20) | NOT NULL |
| subtotal | decimal(12,2) | NOT NULL |
| discount_amount | decimal(12,2) | DEFAULT 0 |
| total_amount | decimal(12,2) | NOT NULL |
| currency | char(3) | DEFAULT 'VND' |
| special_requests | text | NULL |
| expires_at | timestamptz | NULL |
| confirmed_at | timestamptz | NULL |
| cancelled_at | timestamptz | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

### `booking_items`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_id | uuid | FK → `bookings.id` |
| room_type_id | uuid | FK → `room_types.id` |
| room_name_snapshot | varchar(150) | NOT NULL |
| quantity | int | NOT NULL |
| adults | smallint | NOT NULL |
| children | smallint | DEFAULT 0 |
| unit_price_snapshot | decimal(12,2) | NOT NULL |
| subtotal | decimal(12,2) | NOT NULL |
| created_at | timestamptz | NOT NULL |

### `booking_item_nights`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_item_id | uuid | FK → `booking_items.id` |
| stay_date | date | NOT NULL |
| unit_price | decimal(12,2) | NOT NULL |
| quantity | int | NOT NULL |
| subtotal | decimal(12,2) | NOT NULL |

Unique constraint: `UNIQUE(booking_item_id, stay_date)`.

### `booking_status_history`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_id | uuid | FK → `bookings.id` |
| old_status | varchar(30) | NULL |
| new_status | varchar(30) | NOT NULL |
| changed_by | uuid | FK → `users.id`, NULL |
| note | text | NULL |
| created_at | timestamptz | NOT NULL |

## A.4. Payment Management

### `payments`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_id | uuid | FK → `bookings.id` |
| amount | decimal(12,2) | NOT NULL |
| currency | char(3) | DEFAULT 'VND' |
| payment_method | varchar(50) | NOT NULL |
| status | varchar(30) | NOT NULL |
| transaction_reference | varchar(255) | NULL |
| paid_at | timestamptz | NULL |
| failed_at | timestamptz | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

MVP payment methods: `MOCK`, `CASH`.

## A.5. Review & Supporting Data (Phase 2)

### `reviews`

| Column | Type | Constraints |
| --- | --- | --- |
| id | uuid | PK |
| booking_id | uuid | UNIQUE, FK → `bookings.id` |
| customer_id | uuid | FK → `users.id` |
| hotel_id | uuid | FK → `hotels.id` |
| rating | smallint | NOT NULL, 1–5 |
| comment | text | NULL |
| partner_reply | text | NULL |
| replied_at | timestamptz | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

Rules:

- Only customers with completed bookings can submit reviews.
- One booking can have at most one review.
- Rating must be between 1 and 5.

## A.6. Planned ERD

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned_to
    USERS ||--o| PARTNER_PROFILES : owns
    USERS ||--o{ HOTELS : approves
    PARTNER_PROFILES ||--o{ HOTELS : manages

    HOTELS ||--o{ HOTEL_IMAGES : contains
    HOTELS ||--o{ HOTEL_AMENITIES : has
    AMENITIES ||--o{ HOTEL_AMENITIES : categorizes
    HOTELS ||--o{ ROOM_TYPES : offers
    ROOM_TYPES ||--o{ ROOM_IMAGES : contains
    ROOM_TYPES ||--o{ ROOM_INVENTORIES : tracks

    USERS ||--o{ BOOKINGS : creates
    BOOKINGS ||--|{ BOOKING_ITEMS : contains
    ROOM_TYPES ||--o{ BOOKING_ITEMS : booked_as
    BOOKING_ITEMS ||--|{ BOOKING_ITEM_NIGHTS : snapshots
    BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : tracks
    USERS ||--o{ BOOKING_STATUS_HISTORY : changes
    BOOKINGS ||--o{ PAYMENTS : receives

    BOOKINGS ||--o| REVIEWS : reviewed_in
    USERS ||--o{ REVIEWS : writes
    HOTELS ||--o{ REVIEWS : receives
```

The planned design uses a `user_roles` join table; the implemented schema uses `users.role_id`.

## A.7. Planned Constraints & Indexes

| Table | Constraint / Index |
| --- | --- |
| hotels | UNIQUE(slug), INDEX(partner_id, status), INDEX(status, city) |
| hotel_amenities | UNIQUE(hotel_id, amenity_id) |
| room_types | INDEX(hotel_id, is_active) |
| room_inventories | UNIQUE(room_type_id, date) |
| bookings | UNIQUE(booking_code), INDEX(customer_id, created_at), INDEX(status, expires_at) |
| booking_items | INDEX(booking_id), INDEX(room_type_id) |
| booking_item_nights | UNIQUE(booking_item_id, stay_date) |
| booking_status_history | INDEX(booking_id, created_at) |
| payments | INDEX(booking_id, status) |
| reviews | UNIQUE(booking_id) |

Additional checks: `check_out_date > check_in_date`, `quantity > 0`, `total_amount >= 0`, `rating BETWEEN 1 AND 5`.

---

# Appendix B: Roadmap & Definition of Done

## B.1. Roadmap

| Step | Focus | Status |
| --- | --- | --- |
| 1 | Project setup, PostgreSQL, TypeORM, seeds | Done |
| 2 | Authentication, refresh rotation, logout, RBAC plumbing | Done |
| 3 | Users and roles management | Done |
| 4 | Partner profiles and hotel management | Not started |
| 5 | Admin management and hotel approval | Not started |
| 6 | Room types and daily inventory | Not started |
| 7 | Customer search and hotel details | Not started |
| 8 | Booking engine and inventory locking | Not started |
| 9 | Mock payment and booking management | Not started |
| 10 | Testing, deployment, showcase | Partially done (unit/e2e tests exist) |

## B.2. Definition of Done (MVP)

### Core Backend

- [x] JWT authentication and refresh-token rotation work.
- [x] Refresh tokens are stored hashed and revoked on rotation/logout.
- [x] Role model and RBAC guard exist.
- [ ] `@Roles` is applied to routes and ownership checks exist.
- [ ] Hotel approval workflow.
- [ ] Room type and daily inventory CRUD.
- [ ] Hotel search, filtering, sorting, and pagination.
- [ ] Booking transactions prevent overbooking.
- [ ] Mock payment.
- [ ] Booking state transitions are validated.
- [x] Swagger API documentation is available.

### Frontend

- [ ] Customer homepage and hotel search.
- [ ] Hotel details and room selection.
- [ ] Booking checkout and confirmation.
- [ ] Customer booking history.
- [ ] Partner dashboard and hotel management.
- [ ] Admin dashboard and hotel approval.
- [ ] Responsive UI and loading/error/empty states.

### Engineering Quality

- [ ] TypeORM migrations and production seed strategy.
- [x] DTO validation.
- [x] Standardized success responses.
- [ ] Standardized error responses (global exception filter).
- [x] Unit tests for the implemented services.
- [x] E2E test for the root endpoint.
- [ ] Booking and concurrency tests.
- [ ] Authorization tests.
- [ ] Production deployment.
- [x] Documentation (`about.md`).

---

# Appendix C: Project Development Principles

1. Prioritize end-to-end business workflows over isolated CRUD screens.
2. Keep business logic inside domain services, not controllers.
3. Validate all incoming requests.
4. Enforce authorization on the backend.
5. Use database transactions for critical operations.
6. Avoid hard deletion of financial and booking records.
7. Keep booking and payment lifecycles independent.
8. Maintain consistent API response and error formats.
9. Write tests for business-critical logic.
10. Keep the architecture simple enough to deliver within the project timeline.

---

_Project: Booking-Hotel_
_Version: Backend foundation (auth, users, roles)_
_Target Audience: MoMo Talent Application_
