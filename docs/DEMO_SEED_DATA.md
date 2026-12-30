# PetCare Demo Seed Data

## Overview

The backend seeds a realistic English-language demo dataset for PetCare, with
clinics and addresses located in Vietnam. The dataset is intended for product
demos, UI review, and end-to-end testing in a local or demo environment.

Seeding is orchestrated by `src/database/seeds/main.seeder.ts` and runs through
`typeorm-extension`:

```bash
pnpm seed
```

By default (`SEED_DEMO_ENABLED=false` or unset) the seeder only ensures the
core roles, primary accounts, core pets, core clinics, core services, and core
appointments. Set `SEED_DEMO_ENABLED=true` to add the full demo dataset.

All seeded content is deterministic: stable UUIDs, seeded random generators,
and fixed source lists make repeated runs reproduce the same logical dataset.

## Seeded Counts

Counts below were verified against the local development database after
running the demo seeder. The current development database also contains one
pre-existing manual clinic (`SBon`) with a manual appointment and a manual
customer clinic link. The seeder preserves the existing clinic row and manual
data while applying its standard round-robin clinic-admin assignment; the
difference from a fresh database is noted below.

### Users and access

| Item | Seeded / verified count |
| --- | --- |
| Total users | 41 |
| ADMIN | 1 (primary account) |
| CLINIC_ADMIN | 15 (1 primary partner + 14 generated demo accounts) |
| CUSTOMER | 25 (1 primary customer + 24 generated demo accounts) |
| Generated demo accounts | 38, sharing `SEED_DEMO_PASSWORD` |

Primary accounts are configured with `SEED_ADMIN_*`, `SEED_PARTNER_*`, and
`SEED_CUSTOMER_*` environment variables. Generated accounts follow these
patterns:

- `clinic-admin-01@petcare.demo` through `clinic-admin-14@petcare.demo`
- `customer-01@petcare.demo` through `customer-24@petcare.demo`

### Clinics and services

| Item | Seeded / verified count |
| --- | --- |
| Demo-seeded clinics | 30 (5 core + 25 bulk) |
| Current database total clinics | 31 including manual `SBon` (fresh database: 30) |
| Clinics with distinct image URL | 30 / 30 seeded clinics |
| Distinct cities | 18 in current database (including manual `SBon` city spelling) |
| Clinic-admin assignments | Current: 34 assignments by the 15 `CLINIC_ADMIN` accounts (33 on the 30 seeded clinics + 1 round-robin assignment on manual `SBon`). Fresh database: 33. |
| Current `clinic_admins` total | 35 (34 `CLINIC_ADMIN` assignments + 1 pre-existing manual `CUSTOMER` link on `SBon`) |
| Clinics with at least one assignment | All 30 seeded clinics and manual `SBon` |
| Services (non-deleted) | 112 total: 101 active, 11 inactive |
| Static service fixtures | 9 (preserved by migration tests) |
| Demo dynamic services | 103 across 26 demo-managed clinics |
| Services per clinic | 0–8 (`0:2` for seeded bulk clinics, plus manual `SBon` at 0; distribution otherwise varies) |
| Service price range | 120,000–2,500,000 VND |

Per-clinic service distribution across the current 31 clinics (including the
manual `SBon` clinic with 0 services):

| Services | Clinics |
| --- | --- |
| 0 | 3 (`Lotus Animal Clinic`, `Sunshine Paws Vet Center`, manual `SBon`) |
| 1 | 2 |
| 2 | 8 |
| 3 | 4 |
| 4 | 3 |
| 5 | 4 |
| 6 | 2 |
| 7 | 2 |
| 8 | 3 |

### Pets

| Item | Seeded / verified count |
| --- | --- |
| Total pets | 81 (50 dogs, 31 cats) |
| Core pets | 2 (`Milo` dog, `Luna` cat) for the primary customer |
| Bulk demo pets | 79 |
| Pets per customer | 0–5, with distinct counts rather than a fixed value |
| Customers by pet count | 0 pets: 1, 1 pet: 6, 2 pets: 2, 3 pets: 2, 4 pets: 5, 5 pets: 9 |
| Pet avatar present | 53 (30 dogs, 23 cats), all distinct |
| Pet avatar missing (`null`) | 28 |

### Clinical, appointment, and notification data

| Item | Seeded / verified count |
| --- | --- |
| Total appointments (current DB) | 102 (101 seeded; 1 manual `SBon` appointment) |
| PENDING | 20 |
| CONFIRMED | 20 |
| COMPLETED | 21 |
| REJECTED | 21 |
| CANCELLED | 20 |
| Appointments linked to a clinic service | 36 |
| Appointment status history rows | 185 (184 seeded + 1 manual) |
| Medical records | 21 |
| Diagnoses | 22 |
| Prescriptions | 21 |
| Prescription items | 44 |
| Vaccination records | 138 total, 137 active |
| Vaccination sources (active) | `SELF_REPORTED` 28, `CLINIC_RECORDED` 108, `ADMIN_RECORDED` 1 |
| Notifications | 153 total, 72 read |

All generated clinical data is consistent with appointment state: medical
records are only attached to `COMPLETED` appointments, and every completed
seeded appointment has a medical record, diagnosis, prescription, and
prescription items. Appointment service references never point to another
clinic's service, active appointments have no duplicate clinic/pet/time slots,
and all appointments have status history rows whose initial and final statuses
match. The manual `SBon` appointment keeps its service snapshot even though it
has no linked `clinic_service_id`.

## Execution Order

`main.seeder.ts` runs the seeders in dependency order:

1. `RoleSeeder`
2. `UserSeeder`
3. `PetSeeder`
4. `ClinicSeeder`
5. `ClinicServiceSeeder`
6. `AppointmentSeeder`
7. `MedicalRecordSeeder`
8. `PrescriptionSeeder`
9. `VaccinationSeeder`
10. `NotificationSeeder`

This order ensures users and roles exist before pets and clinic admin
assignments, clinics exist before clinic services and appointments, and
appointments/medical records exist before prescriptions, vaccinations, and
notifications are generated.

## Running the Seeder

Prerequisites:

- Dependencies installed (`pnpm install`)
- Database configured and migrated for the target environment
- Required variables from `.env` / environment available (see below)

PowerShell example:

```powershell
$env:SEED_DEMO_ENABLED = 'true'
$env:SEED_DEMO_PASSWORD = '<shared-demo-password>'
pnpm seed
```

Bash example:

```bash
SEED_DEMO_ENABLED=true SEED_DEMO_PASSWORD='<shared-demo-password>' pnpm seed
```

`pnpm seed` builds the project first, then runs `typeorm-extension seed:run`
against `dist/database/data-source.js`.

## Environment Variables

The existing `.env` architecture is preserved; `.env.example` documents the
available variables without containing real credentials.

### Required seed variables

These are required by every seed run (demo mode or core-only mode):

| Variable | Purpose |
| --- | --- |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Primary admin account |
| `SEED_PARTNER_EMAIL`, `SEED_PARTNER_PASSWORD` | Primary clinic admin account |
| `SEED_CUSTOMER_EMAIL`, `SEED_CUSTOMER_PASSWORD` | Primary customer account, also owner of the 2 core pets |

### Demo dataset variables

| Variable | Purpose |
| --- | --- |
| `SEED_DEMO_ENABLED` | Set to `true` to enable generated demo data; any other value or unset means core fixtures only |
| `SEED_DEMO_PASSWORD` | Shared password for `clinic-admin-01..14@petcare.demo` and `customer-01..24@petcare.demo`. If unset or empty, the seeder falls back to the demo-only default `DemoPetCare123!`; set an explicit value outside local use. |

### Image hosting variable

The seeder only stores image URLs and does not upload files at seed time, so
ImageKit credentials are not required to run `pnpm seed`. Runtime uploads in
the application use:

| Variable | Purpose |
| --- | --- |
| `IMAGEKIT_PUBLIC_KEY` | ImageKit public key |
| `IMAGEKIT_PRIVATE_KEY` | ImageKit private key |
| `IMAGEKIT_URL_ENDPOINT` | ImageKit endpoint, e.g. `https://ik.imagekit.io/<account>` |

`APP_LANGUAGE` and `FALLBACK_LANGUAGE` are unchanged; the seeded content is
English regardless of the application UI language defaults.

## Credentials

- **Primary accounts**: use the emails/passwords configured in
  `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`,
  `SEED_PARTNER_EMAIL` / `SEED_PARTNER_PASSWORD`, and
  `SEED_CUSTOMER_EMAIL` / `SEED_CUSTOMER_PASSWORD`.
- **Generated clinic admins**: `clinic-admin-01@petcare.demo` …
  `clinic-admin-14@petcare.demo`, password = `SEED_DEMO_PASSWORD`.
- **Generated customers**: `customer-01@petcare.demo` …
  `customer-24@petcare.demo`, password = `SEED_DEMO_PASSWORD`.

No production credentials are stored in the documentation or source. The
fallback demo password exists only so a local environment can run with an
empty optional value; set `SEED_DEMO_PASSWORD` explicitly for shared demo
environments.

## Image Strategy and Avatar Coverage

- **Clinic images**: 30 distinct curated veterinary clinic / interior photos
  were uploaded once to ImageKit under `petcare/demo/clinics/` and are stored
  as `https://ik.imagekit.io/bonkp/petcare/demo/clinics/clinic-01.jpg` …
  `clinic-30.jpg`. Every seeded clinic has a unique image URL. The seeder maps
  images deterministically by clinic index and only stores the URLs; it does
  not upload during seeding. The sibling frontend's Next.js image allowlist
  includes `ik.imagekit.io`.
- **Cat avatars**: 32 distinct curated cat photos hosted under
  `https://ik.imagekit.io/bonkp/petcare/demo/pets/cats/cat-01.jpg` …
  `cat-32.jpg`, mapped deterministically by species and avatar index.
- **Dog avatars**: `https://placedog.net/400/400?id=1..80`, mapped
  deterministically and only used for dog pets.
- **User avatars**: `https://randomuser.me/api/portraits/{men|women}/{index}.jpg`
  with distinct portrait indices for all primary and generated accounts.
- **Optional avatar coverage**: primary accounts always receive an avatar.
  Generated users receive avatars deterministically for about 75% of accounts;
  generated pets receive avatars for about 70% of pets. The decision is based
  on a deterministic hash of the row identity and does not consume RNG values,
  so identity and clinical data stay stable between runs.
- **Verified coverage in the current database**:
  - `30/30` seeded clinics have a non-null, distinct logo URL.
  - `33/41` users have an avatar (`1/1` admin, `12/15` clinic admins,
    `20/25` customers); all 33 URLs are distinct and no user avatar is
    duplicated.
  - `53/81` pets have an avatar; all 53 URLs are distinct and no cat/dog URL
    is assigned to the wrong species.
  - All `30` clinic logo URLs, `53` distinct pet avatar URLs, and `33`
    distinct user avatar URLs returned HTTP 2xx to a ranged GET check.
- **Manual data**: the pre-existing `SBon` clinic has `logo_url = null`; the
  seeder does not overwrite it.

## Content Quality and English Policy

- All newly generated user-facing content is written in natural,
  professional English: clinic descriptions, service descriptions and
  symptoms, pet profiles, medical notes, diagnoses, prescriptions, vaccination
  notes, notification messages, and account names.
- Clinic geography remains in Vietnam: clinic addresses and city names are
  Vietnamese locations, with city-center latitude/longitude coordinates from a
  fixed city list.
- Description length targets (verified against the current database):
  - Clinic descriptions: 30 unique descriptions, 88–107 words each (target
    approximately 80–140).
  - Service descriptions: all 112 non-deleted service descriptions are
    36–50 words (target approximately 35–65); the 9 static fixture
    descriptions are 43–48 words.
  - Pet descriptions: 27–50 words across all 81 pets (target approximately
    25–55), with grammatical phrasing checked by seeded-content verification.
- Service prices are stored as VND amounts (for example `200000.00`) rather
  than placeholder foreign-currency values.
- Generated names use English given names and surnames; generated pets use
  realistic English pet names and species-appropriate breeds, colors, ages,
  and weights.

## Idempotency and Reconciliation

The seeder is designed to be safely rerunnable:

- **Deterministic IDs**: seeded rows use fixed UUIDs or UUID v5 derived from a
  stable namespace and logical name. Re-running maps the same logical entity
  to the same row.
- **Deterministic RNG**: per-owner, per-clinic, and per-table seeded generators
  reproduce the same counts, choices, and assignments on every run.
- **Upsert/ensure behavior**: core and demo clinics, services, users, pets,
  and profile fields are upserted or refreshed rather than duplicated. Existing
  demo pets are refreshed only when their deterministic ID matches, so a
  manual pet with a coincidentally identical name is not overwritten.
- **Insert-if-missing behavior**: appointments and status histories are
  inserted only when missing, avoiding duplicate active booking slots; fixed
  core fixtures are preserved.
- **Service reconciliation**: older seeder versions generated stale service
  rows with UUID v5 IDs matching the shared service definitions. On demo
  runs, the service seeder identifies such rows that are no longer in the
  current plan, runs reconciliation in a database transaction, remaps
  referencing appointments to the replacement service (or sets
  `clinic_service_id` to null while preserving service name/price/duration
  snapshots), and removes only those stale seed-generated rows. API-created
  rows (random UUID v4) and manual rows are left untouched. On the first run
  against the existing dev database, 268 legacy seed service rows were
  reconciled; subsequent reruns find none.
- **Transactions**: multi-step dependency-sensitive writes (bulk appointments
  with status histories, medical records, prescriptions, vaccinations, and
  legacy service reconciliation) run inside database transactions.
- **No destructive resets**: the seeder never drops or truncates tables and
  does not delete unrelated manual data. The pre-existing manual clinic
  `SBon` — including its name/city, `null` logo, appointment, service
  snapshot, status history, and manual `CUSTOMER` clinic link — is preserved;
  the only addition to it is the standard round-robin clinic-admin assignment
  applied to every clinic.
- **Second-run evidence**: a second `pnpm seed` with demo mode enabled created
  `0` new bulk pets, `0` bulk appointments, `0` records, `0` prescriptions, `0`
  vaccinations, and `0` notifications, and reconciled `0` services; verified
  row counts and distributions stayed unchanged.

Disabling `SEED_DEMO_ENABLED` does not delete demo rows that were already
seeded; it only stops the generated demo sections from running. To remove
previously seeded demo data from a local database, recreate/reset that local
demo database (the seeder intentionally avoids destructive cleanup).

## Verification Performed

The following checks were run after the final changes:

| Check | Result |
| --- | --- |
| `pnpm exec tsc --noEmit` | Passed |
| `pnpm lint` | Passed |
| `pnpm test -- --run src/database` | 5 test files passed, 2 skipped; 22 tests passed, 11 skipped |
| `pnpm build` (via `pnpm seed`) | Passed |
| `pnpm seed` with demo mode enabled | Passed; second run reported 0 new generated rows and stable counts |
| Database verification queries | Counts, distributions, credentials, statuses, histories, references, descriptions, avatars, and clinical completeness matched the values in this document |
| Image URL reachability | 30/30 clinic logos, 53/53 distinct pet avatars, and 33/33 distinct user avatars returned HTTP 2xx |

The full `pnpm test -- --run` suite was also run: 63 test files passed and 2
were skipped (1697 tests passed, 11 skipped). The database seed suites also
pass on their own with the result shown above.

## Limitations and Notes

- **Manual development data**: the current development database contains the
  pre-existing `SBon` clinic and related manual rows (one appointment with
  snapshot fields, one `clinic_admins` link to the primary customer account,
  and its status history). The clinic row, its `null` logo, and its manual
  appointment/link are preserved. On a fresh database the totals differ
  accordingly: 30 seeded clinics, 33 clinic-admin assignments (all by
  `CLINIC_ADMIN` accounts), 101 seeded appointments, and 184 seeded status
  history rows. The seeder's own 30 seeded clinics remain within the 0–8
  service range and are all assigned to a clinic admin.
- **External image hosts**: demo image availability depends on `ik.imagekit.io`,
  `placedog.net`, and `randomuser.me`. The curated clinic and cat assets are
  hosted under the current `bonkp` ImageKit endpoint referenced by
  `IMAGEKIT_URL_ENDPOINT`; if the project moves to a different ImageKit
  account/endpoint, update the URL bases in
  `src/database/seeds/_seed-helpers.ts` and ensure the frontend image
  allowlist includes the new host.
- **Representative images**: clinic photos are curated representative
  veterinary/clinic images, not photographs of the actual named fictional
  clinics.
- **Shared demo password**: all generated demo accounts use the same
  `SEED_DEMO_PASSWORD`; rerunning the seeder with a different value re-applies
  that password to the generated accounts. Do not reuse production credentials
  for demo accounts.
- **No demo cleanup command**: as noted above, disabling demo mode does not
  remove previously seeded rows. Use a disposable local/demo database when
  you need a clean slate.
- **Seed state depends on environment flags**: running without
  `SEED_DEMO_ENABLED=true` only ensures core fixtures and will not reproduce
  the full demo dataset.
