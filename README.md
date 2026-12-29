# wecamp-be

`wecamp-be` implements the identity and account-management slice, the supporting database/Redis infrastructure, database seeding, API documentation, and the project tooling.

## Technology Stack

Verified from `package.json` and the source code:

| Layer                   | Technology                                             |
| ----------------------- | ------------------------------------------------------ |
| Language                | TypeScript (ES modules; relative imports end in `.js`) |
| Runtime                 | Node.js                                                |
| Framework               | NestJS 12 with Express (`@nestjs/platform-express`)    |
| Database                | PostgreSQL 16 (Docker Compose)                         |
| ORM                     | TypeORM 1.x via `@nestjs/typeorm`                      |
| Cache / token blacklist | Redis 7 via `ioredis`                                  |
| Authentication          | `@nestjs/jwt`, `passport`, `passport-jwt`, `bcrypt`    |
| Social login            | Google OAuth 2.0 via `passport-google-oauth20`         |
| Validation              | `class-validator` + `class-transformer`                |
| API documentation       | `@nestjs/swagger` + `swagger-ui-express`               |
| Configuration           | `@nestjs/config` reading `.env`                        |
| Seeding                 | `typeorm-extension`                                    |
| Testing                 | Vitest + Supertest                                     |
| Linting / formatting    | oxlint + Prettier                                      |
| Package manager         | pnpm (`pnpm-lock.yaml`, lockfile version 9.0)          |
| Local infrastructure    | Docker Compose (PostgreSQL, Redis, MinIO)              |

## Prerequisites

Before starting, install:

- **Git** — https://git-scm.com/downloads
- **Node.js 24.16+** — https://nodejs.org/
  - The repository declares `engines.node >=24.16.0` and includes `.nvmrc` (`24.16.0`).
  - The GitHub Actions workflow uses Node.js 24.
  - On Windows, Node.js 24.15.0 and older can crash with a libuv loopback TCP stack-buffer overflow, which terminates Vitest workers during Supertest tests. Use Node.js 24.16.0 or newer.
- **pnpm** — https://pnpm.io/installation
  - The repository contains a pnpm lockfile (`lockfileVersion: '9.0'`), so use pnpm rather than npm or yarn.
- **Docker Desktop** (Windows/macOS) or **Docker Engine + Compose v2** (Linux) — https://www.docker.com/products/docker-desktop/
  - Docker must be installed **and running** before starting PostgreSQL or Redis.
  - Verify with `docker --version` and `docker compose version`.
- **Google OAuth credentials**
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` are read with `getOrThrow()` when the application starts, even if you never use Google login. You must provide non-empty placeholder values for local startup.

No Dockerfile is provided. The backend runs on the host machine; Docker Compose is used only for infrastructure services.

### Ports used by the default configuration

| Port   | Used by                                                      |
| ------ | ------------------------------------------------------------ |
| `3001` | Backend API and Swagger UI (`PORT`)                          |
| `5432` | PostgreSQL on the host (`DB_PORT`)                           |
| `6380` | Redis on the host (`REDIS_PORT`)                             |
| `9000` | MinIO S3 API (`MINIO_PORT`)                                  |
| `9001` | MinIO console (if `MINIO_CONSOLE_PORT` is changed to `9001`) |

Make sure these ports are free before starting the services.

## Installation

Clone the repository and install dependencies:

```bash
git clone <repository-url>
cd wecamp-be
pnpm install
```

`pnpm install` also runs the `prepare` script, which installs the Husky Git hooks. This requires the project to be a Git repository.

## Environment Configuration

The example file is named **`.env.example`**. Create your local `.env` from it.

**PowerShell:**

```powershell
Copy-Item .env.example .env
```

**Linux/macOS:**

```bash
cp .env.example .env
```

Open `.env` and fill in the blank values. The example file is **not usable as-is**: the container names, database password, JWT secrets, seed accounts, MinIO credentials, and Google credentials are blank.

Never commit `.env`; it is ignored by `.gitignore`. Do not use production credentials or secrets in local development.

### Environment variable reference

#### Application

| Variable             | Description                                                                                               | Required | Example            |
| -------------------- | --------------------------------------------------------------------------------------------------------- | -------- | ------------------ |
| `NODE_ENV`           | Runtime mode. TypeORM `synchronize` is enabled only when this is exactly `development`.                   | Yes      | `development`      |
| `HOST`               | Host shown in the startup log URLs. It is not passed to `app.listen`, so the server binds all interfaces. | No       | `localhost`        |
| `PORT`               | Backend HTTP port. Falls back to `3001` in `src/main.ts`.                                                 | No       | `3001`             |
| `APP_LANGUAGE`       | Present in the example file; not read by any current source file.                                         | No       | `vi`               |
| `FALLBACK_LANGUAGE`  | Present in the example file; not read by any current source file.                                         | No       | `vi`               |
| `TZ`                 | Timezone used by the application and the PostgreSQL connection. Read with `getOrThrow()`.                 | Yes      | `Asia/Ho_Chi_Minh` |
| `REQUEST_BODY_LIMIT` | Present in the example file; not read by any current source file.                                         | No       | `50mb`             |
| `ENABLE_CRON`        | Present in the example file; not read by any current source file.                                         | No       | `false`            |

#### Database and Compose container name

| Variable         | Description                                                                                         | Required     | Example                       |
| ---------------- | --------------------------------------------------------------------------------------------------- | ------------ | ----------------------------- |
| `CONTAINER_NAME` | Container name for the PostgreSQL service in `docker-compose.yml`. Set a non-empty value.           | Compose only | `wecamp-postgres`             |
| `DB_HOST`        | PostgreSQL host used by the app and seed data source.                                               | Yes          | `localhost`                   |
| `DB_PORT`        | PostgreSQL port used by the app and published by Compose.                                           | Yes          | `5432`                        |
| `DB_USERNAME`    | PostgreSQL user. Compose initializes the database with this value.                                  | Yes          | `postgres`                    |
| `DB_PASSWORD`    | PostgreSQL password. Compose initializes the database with this value and the app connects with it. | Yes          | `change-me-local-db-password` |
| `DB_DATABASE`    | PostgreSQL database name. Created by the Compose container on first start.                          | Yes          | `project-db-v1`               |

#### JWT and passwords

| Variable                 | Description                                                                                  | Required | Example                                   |
| ------------------------ | -------------------------------------------------------------------------------------------- | -------- | ----------------------------------------- |
| `JWT_SECRET`             | Signing secret for access tokens.                                                            | Yes      | `replace-with-a-long-random-secret`       |
| `JWT_EXPIRES_IN`         | Access-token lifetime, parsed by the `ms` library.                                           | Yes      | `1d`                                      |
| `JWT_REFRESH_SECRET`     | Signing secret for refresh tokens.                                                           | Yes      | `replace-with-another-long-random-secret` |
| `JWT_REFRESH_EXPIRES_IN` | Refresh-token lifetime, parsed by the `ms` library.                                          | Yes      | `7d`                                      |
| `SALT_ROUNDS`            | bcrypt cost factor. Read once at module load; bcrypt falls back to 10 if the value is falsy. | No       | `10`                                      |

#### Seed accounts

All six values are required when running `pnpm seed`. A missing email or password causes the seeder to throw.

| Variable                 | Description                               | Required  | Example                |
| ------------------------ | ----------------------------------------- | --------- | ---------------------- |
| `SEED_ADMIN_EMAIL`       | Email for the seeded admin account.       | Seed only | `admin@example.com`    |
| `SEED_ADMIN_PASSWORD`    | Password for the seeded admin account.    | Seed only | `change-me-locally`    |
| `SEED_PARTNER_EMAIL`     | Email for the seeded partner account.     | Seed only | `partner@example.com`  |
| `SEED_PARTNER_PASSWORD`  | Password for the seeded partner account.  | Seed only | `change-me-locally`    |
| `SEED_CUSTOMER_EMAIL`    | Email for the seeded customer account.    | Seed only | `customer@example.com` |
| `SEED_CUSTOMER_PASSWORD` | Password for the seeded customer account. | Seed only | `change-me-locally`    |

#### Redis

| Variable               | Description                                                                                          | Required     | Example        |
| ---------------------- | ---------------------------------------------------------------------------------------------------- | ------------ | -------------- |
| `REDIS_CONTAINER_NAME` | Container name for the Redis service in Compose. Set a non-empty value.                              | Compose only | `wecamp-redis` |
| `REDIS_HOST`           | Redis host used by the application.                                                                  | Yes          | `localhost`    |
| `REDIS_PORT`           | Redis port used by the application **and** published by Compose.                                     | Yes          | `6380`         |
| `REDIS_PASSWORD`       | Present in the example file; not read by any current source file. Redis runs without authentication. | No           | _(empty)_      |
| `REDIS_PREFIX`         | Present in the example file; not read by any current source file.                                    | No           | _(empty)_      |

#### MinIO (Compose only)

MinIO is started by Docker Compose but is **not used by the NestJS application** at this time.

| Variable               | Description                                                          | Required     | Example                    |
| ---------------------- | -------------------------------------------------------------------- | ------------ | -------------------------- |
| `MINIO_CONTAINER_NAME` | Container name for the MinIO service.                                | Compose only | `wecamp-minio`             |
| `MINIO_ENDPOINT`       | Present in the example file; not read by the application or Compose. | No           | `localhost`                |
| `MINIO_PORT`           | Host port for the MinIO S3 API.                                      | Compose only | `9000`                     |
| `MINIO_CONSOLE_PORT`   | Host port and internal console address for the MinIO console.        | Compose only | `9001`                     |
| `MINIO_ROOT_USER`      | MinIO root username. Must be set if you start MinIO.                 | Compose only | `wecamp-minio`             |
| `MINIO_ROOT_PASSWORD`  | MinIO root password. Must be set if you start MinIO.                 | Compose only | `change-me-minio-password` |

> **MinIO port warning:** `.env.example` sets both `MINIO_PORT=9000` and `MINIO_CONSOLE_PORT=9000`. Compose publishes `${MINIO_PORT}:9000` and `${MINIO_CONSOLE_PORT}:9001`, while MinIO is started with `--console-address ":${MINIO_CONSOLE_PORT}"`. With both values at `9000`, port `9000` is used twice. If you start MinIO, set `MINIO_CONSOLE_PORT=9001` (or another free port) first.

#### Google OAuth

These values are required at startup because `GoogleStrategy` always calls `getOrThrow()`. They only enable a working Google login flow when they match a real Google OAuth client.

| Variable               | Description                                | Required   | Example                                            |
| ---------------------- | ------------------------------------------ | ---------- | -------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Google OAuth client ID.                    | Yes (boot) | `your-google-client-id.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret.                | Yes (boot) | `your-google-client-secret`                        |
| `GOOGLE_CALLBACK_URL`  | OAuth callback URL registered with Google. | Yes (boot) | `http://localhost:3001/api/auth/google/callback`   |

> `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` are referenced only in a commented-out `ObserveModule` block. They are not in `.env.example` and have no effect in the current application.

## Docker and Infrastructure Setup

The repository contains a single `docker-compose.yml` with three services. Compose reads `.env` automatically for variable substitution and also passes it to the containers through `env_file`.

| Service      | Purpose                       | Image                | Local port(s)                                              | Details                                                                                                                                                            |
| ------------ | ----------------------------- | -------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `postgresql` | PostgreSQL database           | `postgres:16`        | `${DB_PORT}` → `5432` (default `5432`)                     | Container name `${CONTAINER_NAME}`; initialized with `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, and `TZ`; persistent volume `postgres_data`                      |
| `redis`      | Redis cache / token blacklist | `redis:7-alpine`     | `${REDIS_PORT}` → `6379` (default `6380`)                  | Container name `${REDIS_CONTAINER_NAME}`; persistent volume `redis_data`                                                                                           |
| `minio`      | S3-compatible object storage  | `minio/minio:latest` | `${MINIO_PORT}` → `9000`; `${MINIO_CONSOLE_PORT}` → `9001` | Container name `${MINIO_CONTAINER_NAME}`; root credentials from `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`; persistent volume `minio_data`; **not used by the app** |

There are no `depends_on` entries and no health checks in the Compose file.

### Start the required services

PostgreSQL and Redis are required. MinIO is optional and not used by the backend.

```bash
# Start only what the backend needs
docker compose up -build

# Or start every service, including MinIO (configure MinIO ports first)
docker compose up -d
```

The first PostgreSQL start initializes the database using the `DB_*` values from `.env`. Changing those values later does **not** change an already initialized volume.

### Inspect and manage the services

```bash
# Show container status
docker compose ps

# Follow logs for all services
docker compose logs -f

# Follow logs for one service
docker compose logs -f postgresql
docker compose logs -f redis

# Stop containers but keep them and their volumes
docker compose stop

# Stop and remove containers and the network, but keep named volumes
docker compose down
```

**Stopping vs deleting data:**

- `docker compose stop` stops containers and keeps them, including their writable layers and attached volumes.
- `docker compose down` removes containers and the Compose network but keeps the named volumes (`postgres_data`, `redis_data`, `minio_data`). Your data survives.
- `docker compose down -v` also **deletes the named volumes**, which permanently removes the PostgreSQL database, Redis data, and MinIO objects. Do not use it as a normal shutdown command.

To start again after `docker compose down`, run `docker compose up -d postgresql redis`.

## Database Setup and Migrations

### How the schema is managed

- Migrations live in `src/database/migrations`. `pnpm migration:run` builds the project and applies the pending ones; `pnpm migration:revert` undoes the last one.
- **The migrations cannot build an empty database yet.** No migration creates `users`, `roles`, `user_roles`, `refresh_tokens`, `oauth_accounts`, `clinics`, or `pets`, so on an empty database the first migration fails with `relation "clinics" does not exist`.
- Do not run the migrations on a database that `synchronize` created: its tables already exist.
- The app uses TypeORM with `autoLoadEntities: true` in `src/app.module.ts`.
- `synchronize` is enabled only when `NODE_ENV === 'development'`.
- There is no automatic seed run at application startup.

When `synchronize` runs, TypeORM creates these tables:

| Table            | Entity                                             |
| ---------------- | -------------------------------------------------- |
| `roles`          | `RoleEntity`                                       |
| `users`          | `UserEntity`                                       |
| `user_roles`     | Join table for the many-to-many user/role relation |
| `refresh_tokens` | `UserTokenEntity`                                  |
| `oauth_accounts` | `OAuthAccountEntity`                               |

Every entity extends `BaseEntity`, which adds `id` (UUID), `created_at`, `updated_at`, and nullable `deleted_at` columns.

### Correct order of operations

1. Start PostgreSQL (and Redis) with Docker Compose.
2. Install dependencies and create `.env` (see above).
3. Start the application once with `NODE_ENV=development`; TypeORM creates or updates the tables:
   ```bash
   pnpm dev
   ```
4. Run the seed command in a second terminal (see [Seed Initial Data](#seed-initial-data)).
5. Use the API.

Starting the database container only creates the database itself. It does **not** create tables. The seed command also does not create tables, so the app must have started at least once in development before seeding.

> **Production warning:** `synchronize: true` can alter or drop columns and data. It is suitable only for local development in this starter. Before any real deployment, keep `NODE_ENV` set to a non-development value and add migrations for `users`, `roles`, `user_roles`, `refresh_tokens`, `oauth_accounts`, `clinics`, and `pets`. Their timestamps must be lower than `1767225600000`, because the first existing migration already references `clinics`.

The application's database connection configuration lives in `src/app.module.ts` (`TypeOrmModule.forRootAsync`). The CLI seed data source is `src/database/data-source.ts`; it reads `.env` through `dotenv/config`.

## Seed Initial Data

The seed command is defined in `package.json`:

```bash
pnpm seed
```

This runs:

```text
typeorm-extension seed:run
```

`src/database/data-source.ts` points `typeorm-extension` at `src/database/seeds/**/*.seeder.ts`, which loads `MainSeeder`:

1. **`RoleSeeder`** creates `ADMIN`, `CLINIC_ADMIN`, and `CUSTOMER` roles. If a role already exists, its description is updated.
2. **`UserSeeder`** creates one account per role from the `SEED_*` environment variables. Existing accounts are skipped. New accounts are created with `is_email_verified = true` and `is_active = true`.

### Seed accounts

| Role       | Email source          | Password source          | Seeded profile                             |
| ---------- | --------------------- | ------------------------ | ------------------------------------------ |
| `ADMIN`    | `SEED_ADMIN_EMAIL`    | `SEED_ADMIN_PASSWORD`    | `System Administrator`, phone `0900000001` |
| `PARTNER`  | `SEED_PARTNER_EMAIL`  | `SEED_PARTNER_PASSWORD`  | `Clinic Administrator`, phone `0900000002` |
| `CUSTOMER` | `SEED_CUSTOMER_EMAIL` | `SEED_CUSTOMER_PASSWORD` | `Demo Customer`, phone `0900000003`        |

The login email and password are exactly the values you put in `.env`. There are no hardcoded demo credentials.

### Seed behavior and prerequisites

- **Manual execution only** — seeding never runs automatically.
- **Requires the schema** — start the application once in development before running the seeder.
- **Requires all six seed variables** — the seeder throws if any seed account email or password is missing, even if you only care about the admin account.
- **Idempotent for account creation** — rerunning `pnpm seed` skips existing emails. It does **not** update the password or profile of an existing seeded account. To change a seeded account's password, update it through the API or reset the relevant data manually.
- **No seed tracking table** — idempotency comes from the seeder code, not from `typeorm-extension` tracking. Both seeders run on every invocation; the role seeder refreshes descriptions and the user seeder skips existing users.
- **Depends on roles** — `MainSeeder` runs `RoleSeeder` before `UserSeeder`, so the roles exist when accounts are created.

> **TypeScript loader note:** `typeorm-extension` loads decorated TypeScript entities from `src/**/*.entity.ts`. Its CLI needs a TypeScript loader such as `tsx` or `ts-node` for decorated entity files, and this repository does not declare either one. If `pnpm seed` fails with a decorator or syntax error, this is the cause; see [Troubleshooting](#troubleshooting). This repository does not currently provide an alternative seed entry point.

## Run the Backend

The development command is:

```bash
pnpm dev
```

This is equivalent to `pnpm start:dev` and runs `nest start --watch`.

With the default `.env` values:

- API base URL: **http://localhost:3001/api**
- Swagger UI: **http://localhost:3001/api-docs**
- Root public route: **GET http://localhost:3001/api** → `"Hello World!"`

The server listens on `PORT` (default `3001`). `HOST` is used only in the startup log; it does not restrict the bind address.

### Startup requirements

Before starting the backend:

- PostgreSQL must be running and reachable with the `DB_*` values.
- `JWT_SECRET`, `JWT_REFRESH_SECRET`, their expiry values, and `TZ` must be set.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` must be non-empty because the Google strategy is always instantiated.
- Redis should be running. Protected endpoints and logout use Redis for the access-token blacklist.

### Production-style run

```bash
pnpm build
pnpm start:prod
```

`pnpm build` compiles the project with the Nest CLI and clears `dist` first. `pnpm start:prod` runs `node dist/main`. There is no Docker image, CI build workflow, or production seed strategy in this repository.

### Notes on API behavior

- All routes use the global prefix `api`.
- There is no API version segment.
- Successful responses are wrapped by `TransformInterceptor` as `{ code, message, data }`.
- Errors use Nest's default error shape and are not wrapped.
- There is no health-check endpoint. Use `GET /api` to confirm the server responds.

## Available Scripts

The following scripts exist in `package.json`:

| Command            | Description                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm build`       | Compile the application with `nest build` into `dist` (deletes `dist` first).                                                      |
| `pnpm deploy`      | Run `nest deploy` (NestJS Mau deployment). Requires a Mau account/configuration; not needed for local development.                 |
| `pnpm format`      | Format `src/**/*.ts` and `test/**/*.ts` with Prettier.                                                                             |
| `pnpm start`       | Start the app with `nest start` (no watch mode).                                                                                   |
| `pnpm dev`         | Start in watch mode (`nest start --watch`). Recommended for development.                                                           |
| `pnpm start:dev`   | Alias of `pnpm dev`.                                                                                                               |
| `pnpm start:debug` | Start in watch mode with the Node debugger attached.                                                                               |
| `pnpm start:prod`  | Run the compiled output with `node dist/main` (run `pnpm build` first).                                                            |
| `pnpm seed`        | Run `typeorm-extension seed:run` against `src/database/data-source.ts`. Modifies database contents but is idempotent for accounts. |
| `pnpm test:db`     | Run the migration specs. The database ones are skipped unless `TEST_DB_*` points at a disposable database.                         |
| `pnpm lint`        | Run oxlint with type-aware checks on `src/` and `test/`.                                                                           |
| `pnpm test`        | Run unit tests once with Vitest.                                                                                                   |
| `pnpm test:watch`  | Run Vitest in watch mode.                                                                                                          |
| `pnpm test:cov`    | Run unit tests with V8 coverage.                                                                                                   |
| `pnpm test:debug`  | Run Vitest with the inspector and no file parallelism.                                                                             |
| `pnpm test:e2e`    | Run the end-to-end test with `vitest.config.e2e.ts`.                                                                               |
| `pnpm prepare`     | Install Husky Git hooks. Runs automatically after `pnpm install`.                                                                  |

> `pnpm test` runs unit tests that mock repositories, Redis, and services, so it does not need Docker. `pnpm test:e2e` imports the real `AppModule`, so it needs PostgreSQL, Redis, and a valid `.env`. The e2e test requests `GET /` directly (without the global `api` prefix) and expects `Hello World!`.

## Project Structure

```text
wecamp-be/
├── .github/
│   └── workflows/
│       └── commit-lint.yml        # PR commit-message validation
├── .husky/
│   └── commit-msg                 # Local commit-message hook
├── scripts/
│   └── validate-commit-msg.mjs    # Conventional Commits + Jira key validator
├── src/
│   ├── common/
│   │   ├── base/
│   │   │   ├── dto/               # ApiResponseDto, BaseListDto
│   │   │   └── interface/         # PaginationResult
│   │   ├── decorators/            # @Public, @Roles, @ExtractToken
│   │   ├── entities/              # BaseEntity (UUID + timestamps + soft delete)
│   │   ├── enums/                 # RoleEnum
│   │   ├── interceptors/          # TransformInterceptor
│   │   ├── types/                 # Request/response helper types
│   │   └── utils/                 # bcrypt and token hashing helpers
│   ├── database/
│   │   ├── data-source.ts         # TypeORM data source used by the seed CLI
│   │   └── seeds/                 # MainSeeder, RoleSeeder, UserSeeder
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── dto/               # Register, Login, Refresh, Logout
│   │   │   ├── entities/          # refresh_tokens, oauth_accounts
│   │   │   ├── guards/            # JwtAuthGuard, RolesGuard, GoogleAuthGuard
│   │   │   ├── strategies/        # JwtStrategy, GoogleStrategy
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.module.ts
│   │   ├── redis/                 # Global ioredis provider
│   │   ├── roles/
│   │   │   ├── dto/
│   │   │   ├── entities/
│   │   │   ├── roles.controller.ts
│   │   │   ├── roles.service.ts
│   │   │   └── roles.module.ts
│   │   └── users/
│   │       ├── dto/
│   │       ├── entities/
│   │       ├── users.controller.ts
│   │       ├── users.service.ts
│   │       └── users.module.ts
│   ├── app.controller.ts          # Public GET /api sample route
│   ├── app.module.ts              # Root module and TypeORM configuration
│   ├── app.service.ts
│   └── main.ts                    # Bootstrap, global prefix, validation, Swagger
├── test/
│   └── app.e2e-spec.ts            # Supertest e2e test for the root route
├── .env.example
├── docker-compose.yml
├── nest-cli.json
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── tsconfig.build.json
├── vitest.config.ts
└── vitest.config.e2e.ts
```

There is no `src/database/factories/` directory even though the seed data source contains a factory glob. No factory files are required by the current seeders.

## Implemented API Endpoints

All successful responses are wrapped as `{ code, message, data }`.

| Method   | Path                        | Authentication                                                     | Purpose                                                 |
| -------- | --------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| `GET`    | `/api`                      | Public                                                             | Health-style sample route; returns `"Hello World!"`     |
| `POST`   | `/api/auth/register`        | Public                                                             | Register a user                                         |
| `POST`   | `/api/auth/login`           | Public                                                             | Log in and receive access and refresh tokens            |
| `POST`   | `/api/auth/refresh`         | Public                                                             | Rotate a refresh token and issue a new token pair       |
| `POST`   | `/api/auth/logout`          | Bearer access token + refresh token in body                        | Revoke the refresh token and blacklist the access token |
| `GET`    | `/api/auth/google`          | Public                                                             | Redirect to Google OAuth                                |
| `GET`    | `/api/auth/google/callback` | Public                                                             | Google callback; returns a normal token session         |
| `POST`   | `/api/users`                | Bearer                                                             | Create a user                                           |
| `GET`    | `/api/users`                | Bearer                                                             | List/filter/sort/paginate users                         |
| `GET`    | `/api/users/:id`            | Bearer                                                             | Read one user                                           |
| `PATCH`  | `/api/users/:id`            | Bearer                                                             | Update a user                                           |
| `DELETE` | `/api/users/:id`            | Bearer                                                             | Soft-delete a user                                      |
| `GET`    | `/api/roles`                | Bearer; `@Roles` guard applies (currently denies; see limitations) | List/filter/sort/paginate roles                         |
| `GET`    | `/api/roles/:id`            | Bearer; `@Roles` guard applies (currently denies; see limitations) | Read one role                                           |
| `PATCH`  | `/api/roles/:id`            | Bearer; `@Roles` guard applies (currently denies; see limitations) | Update a role description                               |

Registration accepts `ADMIN`, `PARTNER`, or `CUSTOMER` as the `role` value. There is no email-verification step.

## Authentication and Authorization

### Authentication mechanism

- **Access token:** JWT signed with `JWT_SECRET`, lifetime from `JWT_EXPIRES_IN`.
- **Refresh token:** JWT signed with `JWT_REFRESH_SECRET`, lifetime from `JWT_REFRESH_EXPIRES_IN`.
- **JWT payload:** `{ sub, email, roles, name, jti }`.
- **Refresh token storage:** only the SHA-256 hash is stored in `refresh_tokens`; raw refresh tokens are never persisted.
- **Refresh rotation:** the stored refresh token is locked and revoked in a transaction, and a new pair is issued.
- **Logout:** revokes the supplied refresh token and writes the access token's `jti` to Redis as `blacklist:jti:<jti>` with a TTL equal to the access token's remaining lifetime. `JwtStrategy` rejects blacklisted tokens.
- **Google OAuth:** existing OAuth accounts are reused. If the email is new, a `CUSTOMER` account is created with a random password; if the email exists, the OAuth account is linked to it.

A global `JwtAuthGuard` protects every route unless it is marked `@Public()`.

### Obtaining a development token

Log in with one of the accounts created by the seeder, or register a new account.

**Linux/macOS:**

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"change-me-locally"}'
```

**PowerShell:**

```powershell
$body = @{
  email    = 'admin@example.com'
  password = 'change-me-locally'
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri 'http://localhost:3001/api/auth/login' `
  -ContentType 'application/json' `
  -Body $body
```

Use the returned `access_token` as `Authorization: Bearer <access_token>`. The example credentials are placeholders; use the values you set in `.env`.

### Authorization limitations

The RBAC plumbing is present but **not correctly enforced yet**:

- `RolesGuard` reads `request.user.role`, while `JwtStrategy` returns the JWT payload with a `roles: string[]` field and no `role` field.
- `RolesController` is annotated with `@Roles(...)`, so the guard compares the required roles against `undefined` and denies those requests for every authenticated user.
- The users routes do not use `@Roles`, so any authenticated user can call them.
- Ownership checks (for example, a partner being limited to their own resources) do not exist.
- There is no permissions table or permission-level authorization; only the three role names exist.

Treat the role model and guards as scaffolding, not as working authorization.

Other authentication limitations:

- Self-registration allows the `ADMIN` role.
- Login does not check `is_active`; refresh and Google login do.
- There is no email verification, password reset, or change-password endpoint.
- There is no "log out all devices" endpoint.

## API Documentation

Swagger is configured in `src/main.ts`:

- **URL:** http://localhost:3001/api-docs
- **Title:** `Wecamp BE API`
- **Version:** `1.0`
- **Bearer authentication:** configured in the document with `addBearerAuth()`.

To call a protected endpoint from Swagger UI:

1. Open `/api-docs`.
2. Click **Authorize**.
3. Enter the access token as the bearer value.
4. Call the endpoint.

The global guard protects users routes even though `UsersController` does not use `@ApiBearerAuth()`, so Swagger may not show a lock icon on those routes. The token is still required.

The API prefix is `api`, but Swagger UI is served at `/api-docs`, not `/api/api-docs`.

## Development Guidelines

Conventions verified in the codebase:

- **ES modules:** `package.json` has `"type": "module"`. Relative imports must end in `.js`, even from `.ts` files.
- **Modules:** each domain lives under `src/modules/<domain>/` with a module, controller, service, DTOs, and entities.
- **Naming:** files use kebab-case (`create-user.dto.ts`, `roles.guard.ts`); classes use PascalCase with suffixes such as `Controller`, `Service`, `Module`, `Dto`, `Entity`, `Guard`, and `Strategy`.
- **Validation:** DTOs use `class-validator` decorators. The global pipe uses `transform: true` and `whitelist: true`; unknown properties are stripped, not rejected. Query numbers use `@Type(() => Number)`.
- **Responses:** return plain values from controllers. `TransformInterceptor` adds the `{ code, message, data }` envelope. Exceptions are not wrapped.
- **Configuration:** inject `ConfigService` and use `getOrThrow()` for values the app cannot run without. Do not hardcode secrets.
- **Database:** entities extend `BaseEntity` for UUID keys, timestamps, and soft deletes. Column names are snake_case. TypeORM `synchronize` is development-only; do not enable it in production.
- **Soft deletes:** deleting a user sets `deleted_at` instead of removing the row.
- **Testing:** unit tests live beside the code as `*.spec.ts`; the e2e test lives in `test/` as `*.e2e-spec.ts`. Tests use Vitest globals and `vi.fn()`, not Jest.
- **Linting and formatting:** run `pnpm lint` and `pnpm format` before committing.
- **Logging:** the app uses Nest's default logger plus two startup `console.log` lines. There is no structured logging or global exception filter.

To add a new module, follow the existing pattern rather than introducing new architecture:

1. Create `src/modules/<domain>/` with module, controller, service, DTOs, and entities.
2. Register entities with `TypeOrmModule.forFeature([...])` in the module.
3. Import the module into `src/app.module.ts`.
4. Remember that all routes automatically receive the `/api` prefix and the global JWT guard.
5. Add `@Public()` only for routes that must be anonymous.

## Git and Commit Convention

Commit-message validation **is configured**:

- `.husky/commit-msg` runs `node scripts/validate-commit-msg.mjs "$1"`.
- `pnpm install` runs `pnpm prepare`, which installs Husky hooks. If hooks are missing, run `pnpm prepare` inside the Git repository.
- `.github/workflows/commit-lint.yml` validates every commit in a pull request targeting `main` (opened, synchronized, reopened, or ready for review). It runs on Ubuntu with Node.js 22.
- There is no CI workflow that builds, tests, or lints the project.

### Required commit message format

```text
<type>[optional scope][!]: <JIRA-KEY> <description>
```

Allowed types:

`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`

The description must contain a Jira-style issue key matching `[A-Z][A-Z0-9_]*-<number>`, for example `PROJ-123`.

Valid examples:

```text
feat: TEMPLATE-001 add authentication
feat(auth): TEMPLATE-001 implement login
fix(roles): TEMPLATE-002 resolve role issue
```

A `BREAKING CHANGE: <description>` footer is also validated when present. Both `!` and a `BREAKING CHANGE` footer may be used together.

## Troubleshooting

### Docker is not running or Compose commands fail

```bash
docker info
docker compose version
docker compose ps
```

Start Docker Desktop (or the Docker service) and wait until it is ready. Ensure you run Compose commands from the repository root, because `docker-compose.yml` uses `.env` for variable substitution.

### `.env` is missing or values are blank

Symptom: TypeORM throws about a missing `DB_*`, `TZ`, or JWT variable, or Compose creates an unusable database.

Check that `.env` exists (not only `.env.example`) and that these are non-empty: `NODE_ENV`, `TZ`, `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, and the three `GOOGLE_*` values. The application uses `getOrThrow()` for these.

### Port already in use

Symptoms: `EADDRINUSE` from the backend, or Compose reports that a published port is allocated.

- Backend (default `3001`): change `PORT` in `.env`.
- PostgreSQL (default `5432`): change `DB_PORT` in `.env`; the app and Compose both use it.
- Redis (default `6380`): change `REDIS_PORT` in `.env`; the app and Compose both use it.
- MinIO (`9000`/`9001`): change `MINIO_PORT` and/or `MINIO_CONSOLE_PORT`.

Diagnostic commands:

```powershell
# PowerShell
Get-NetTCPConnection -LocalPort 3001
```

```bash
# Linux/macOS
lsof -i :3001
```

### PostgreSQL connection failures

```bash
docker compose ps postgresql
docker compose logs --tail=100 postgresql
docker compose exec postgresql pg_isready -U postgres -d project-db-v1
# Replace -U and -d with your DB_USERNAME and DB_DATABASE values.
```

Check that `DB_HOST=localhost`, the container's published port matches `DB_PORT`, and the credentials match the values used when the volume was first initialized. If you changed `DB_USERNAME`, `DB_PASSWORD`, or `DB_DATABASE` after the volume already existed, the database still uses the old values. Either restore the original values or deliberately recreate the volume. Recreating with `docker compose down -v` **deletes all local database data**.

### Redis connection failures

```bash
docker compose ps redis
docker compose logs --tail=100 redis
docker compose exec redis redis-cli ping
```

`PING` should return `PONG`. Ensure `REDIS_HOST=localhost` and that `REDIS_PORT` matches the host port published by Compose. Protected requests and logout need Redis; if it is unavailable, JWT validation and logout fail.

### `relation ... does not exist` or missing tables

For local development, start the app once with `NODE_ENV=development` so TypeORM `synchronize` creates the schema:

```bash
pnpm dev
```

Then run `pnpm seed` in another terminal. If you changed entities while the app was stopped, starting it again in development updates the schema.

### Seed fails or creates no accounts

- Confirm the app has started at least once and the tables exist.
- Confirm all six `SEED_*` variables are set; the user seeder throws if any email or password is missing.
- Run `pnpm seed` after PostgreSQL is ready.
- Existing accounts are skipped. Rerunning the seeder does not update their passwords. Use the API to update an existing account or reset the data deliberately.
- If the command fails while loading decorated entities, see the next item.

### Seed command fails with a TypeScript or decorator error

`typeorm-extension` loads `src/**/*.entity.ts` files that use decorators. Its CLI needs a TypeScript loader (`tsx` or `ts-node`) or compiled JavaScript for decorated entities. This repository does not declare such a loader. The current `pnpm seed` script is exactly `typeorm-extension seed:run`; no alternative seed script exists here.

### Google OAuth prevents the app from starting

`GoogleStrategy` calls `getOrThrow()` for `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL`. Set non-empty placeholders in `.env` even if you do not test Google login. Real OAuth login requires credentials from the Google Cloud console and a callback URL that matches `GOOGLE_CALLBACK_URL`.

### Swagger or API is unavailable

- Confirm the backend is running (`pnpm dev`).
- Use http://localhost:3001/api-docs for Swagger.
- Use http://localhost:3001/api for the API. The API prefix is `api`; Swagger is **not** under `/api`.
- If you changed `PORT`, use the new port.
- `HOST` only changes the printed startup URL; it does not change the listening interface.

### Dependency installation problems

- Use Node.js 24.16.0 or newer and pnpm; avoid mixing npm, yarn, and pnpm lockfiles.
- Run `pnpm install` from the repository root.
- If native `bcrypt` fails to build, confirm that your Node.js version is supported and that your platform has the required build tools, then reinstall dependencies.
- Husky hooks are installed by the `prepare` script; if they are missing, run `pnpm prepare` in the Git repository.

### E2E test fails

`pnpm test:e2e` imports the real `AppModule`, so it requires PostgreSQL, Redis, and a valid `.env`. Start the infrastructure first. The test calls `GET /` directly (without the global `api` prefix) and expects `Hello World!`.

## Recommended Local Development Workflow

Follow this sequence for a fresh clone:

1. **Start Docker Desktop / Docker Engine** and confirm it is running:

   ```bash
   docker info
   ```

2. **Clone the repository and enter it:**

   ```bash
   git clone <repository-url>
   cd wecamp-be
   ```

3. **Install dependencies:**

   ```bash
   pnpm install
   ```

4. **Create the local environment file:**

   ```powershell
   Copy-Item .env.example .env
   ```

   ```bash
   # Linux/macOS
   cp .env.example .env
   ```

5. **Edit `.env`.** Set at minimum:
   - `NODE_ENV=development`
   - a non-empty `CONTAINER_NAME` (for example `wecamp-postgres`)
   - `DB_PASSWORD` (matching what Compose will initialize)
   - `JWT_SECRET`, `JWT_REFRESH_SECRET` (long random values)
   - all six `SEED_*` account values if you want to seed
   - non-empty `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` (real or placeholder)
   - `REDIS_CONTAINER_NAME` (for example `wecamp-redis`)
   - `MINIO_CONSOLE_PORT=9001` if you intend to start MinIO
   - MinIO root credentials only if you start MinIO

6. **Start the required infrastructure:**

   ```bash
   docker compose up -d postgresql redis
   ```

7. **Confirm the services are running:**

   ```bash
   docker compose ps
   docker compose logs --tail=50 postgresql
   docker compose logs --tail=50 redis
   ```

8. **Start the backend in development mode.** This also creates the database schema on the first run:

   ```bash
   pnpm dev
   ```

   Wait for the startup log showing:

   ```text
   API connect at: http://localhost:3001/api
   Swagger: http://localhost:3001/api-docs
   ```

9. **Seed the database in a second terminal:**

   ```bash
   pnpm seed
   ```

10. **Open the API documentation:**
    - http://localhost:3001/api-docs
    - Try `GET /api` for the public sample route.
    - Log in with one of the seeded accounts to obtain an access token.

11. **Optionally run checks:**

    ```bash
    pnpm lint
    pnpm test
    pnpm test:e2e   # requires the infrastructure to be running
    ```

12. **Shut down when finished:**
    - Stop the backend with `Ctrl+C`.
    - Stop containers without deleting data:
      ```bash
      docker compose down
      ```

    Remember: `docker compose down -v` deletes the local database, Redis data, and MinIO data volumes.
