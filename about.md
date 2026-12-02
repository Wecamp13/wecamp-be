# Booking-Hotel — Project Documentation

> A fullstack hotel booking platform inspired by Booking.com, designed to demonstrate real-world software engineering skills through hotel management, room inventory, booking workflows, payment processing, and role-based access control.

---

# 1. Project Overview

## 1.1. Introduction

**Booking-Hotel** is an Online Travel Agency (OTA) platform that allows customers to discover hotels, check room availability, and make reservations online.

The platform provides three primary roles:

- **Customer:** Search hotels, explore room options, make reservations, manage bookings, and process payments.
- **Partner:** Manage hotel properties, room types, pricing, inventory, and customer reservations.
- **Admin:** Manage users, approve hotel listings, monitor bookings, and oversee platform operations.

The project aims to demonstrate practical fullstack development skills, backend architecture, database design, transaction management, and software engineering best practices.

## 1.2. Project Objectives

- Build a functional hotel booking platform within two weeks.
- Implement a complete end-to-end hotel reservation workflow.
- Design a scalable relational database using PostgreSQL.
- Implement authentication and Role-Based Access Control (RBAC).
- Handle concurrent booking requests and prevent overbooking.
- Apply database transactions to maintain data consistency.
- Build responsive interfaces for all three user roles.
- Implement automated testing and deployment.
- Prepare a production-oriented architecture that supports future expansion.

## 1.3. Target Users

| Role     | Responsibilities                         |
| -------- | ---------------------------------------- |
| Customer | Discover hotels and make reservations    |
| Partner  | Manage hotel properties and reservations |
| Admin    | Manage and supervise the platform        |

---

# 2. Technology Stack

| Layer                | Technology                |
| -------------------- | ------------------------- |
| Frontend             | Next.js                   |
| Programming Language | TypeScript                |
| Backend              | NestJS                    |
| Database             | PostgreSQL                |
| ORM                  | Prisma                    |
| Authentication       | JWT + Refresh Token       |
| Authorization        | Role-Based Access Control |
| Data Fetching        | TanStack Query            |
| Form Management      | React Hook Form           |
| Validation           | Zod / class-validator     |
| UI Framework         | Tailwind CSS              |
| UI Components        | shadcn/ui                 |
| Image Storage        | Cloudinary                |
| API Documentation    | Swagger / OpenAPI         |
| Testing              | Jest / Supertest          |
| Deployment           | Vercel + Render           |

## 2.1. Architecture

The initial architecture follows a **Modular Monolith** approach.

Reasons:

- Faster development and deployment.
- Easier debugging and testing.
- Lower infrastructure complexity.
- Clear domain separation.
- Supports future migration to microservices when necessary.

Each business domain is implemented as an independent NestJS module.

---

# 3. Core Business Workflows

## 3.1. Hotel Onboarding Workflow

1. Partner registers an account.
2. Partner creates a hotel property.
3. Partner provides hotel information, address, images, and amenities.
4. Partner creates room types and pricing.
5. Partner submits the hotel for approval.
6. Admin reviews the hotel.
7. Admin approves or rejects the submission.
8. Approved hotels become visible to customers.

Hotel status lifecycle:

`DRAFT → PENDING_APPROVAL → APPROVED`

Alternative transitions:

- `PENDING_APPROVAL → REJECTED`
- `APPROVED → SUSPENDED`

## 3.2. Hotel Booking Workflow

1. Customer searches for hotels by destination.
2. Customer selects check-in and check-out dates.
3. Customer specifies the number of guests and rooms.
4. System retrieves matching hotels.
5. Customer views hotel details and available room types.
6. Customer selects a room.
7. System validates room availability and calculates the total price.
8. Customer creates a booking.
9. System reserves inventory within a database transaction.
10. Customer completes mock payment.
11. System confirms the booking.
12. Customer receives a booking confirmation.

## 3.3. Booking Status Lifecycle

- `PENDING_PAYMENT`
- `CONFIRMED`
- `CANCELLED`
- `EXPIRED`
- `COMPLETED`

Payment status:

- `PENDING`
- `SUCCESS`
- `FAILED`
- `REFUNDED`

## 3.4. Inventory Management

Inventory is managed daily for each room type.

Availability formula:

`Available Rooms = Total Rooms - Reserved Rooms`

Example:

| Date       | Total Rooms | Reserved Rooms | Available Rooms |
| ---------- | ----------: | -------------: | --------------: |
| 2026-12-10 |          10 |              3 |               7 |
| 2026-12-11 |          10 |              5 |               5 |
| 2026-12-12 |          10 |             10 |               0 |

Important rules:

- Inventory must be checked for every night in the booking period.
- Check-out date is exclusive.
- Inventory updates must be atomic.
- Concurrent booking requests must not oversell available rooms.
- Failed booking transactions must roll back all inventory changes.

---

# 4. Database Design

The database is designed around six main domains:

1. Identity and Access Management
2. Hotel Management
3. Room and Inventory Management
4. Booking Management
5. Payment Management
6. Review and Supporting Data

## 4.1. Database Conventions

- Primary keys use UUID.
- Foreign keys enforce referential integrity.
- Timestamps use `TIMESTAMPTZ`.
- Monetary values use `DECIMAL(12,2)`.
- Dates use PostgreSQL `DATE`.
- Time values use PostgreSQL `TIME`.
- Boolean fields use `BOOLEAN`.
- Enumerated business states use PostgreSQL-compatible string values, validated by the application.
- Important relationships use unique constraints and indexes.

## 4.2. Identity & Access Management

### Table: users

Stores all platform accounts.

| Field             | Type         | Constraints      |
| ----------------- | ------------ | ---------------- |
| id                | UUID         | PK               |
| email             | VARCHAR(255) | UNIQUE, NOT NULL |
| password_hash     | VARCHAR(255) | NULL for OAuth   |
| full_name         | VARCHAR(150) | NOT NULL         |
| phone             | VARCHAR(20)  | NULL             |
| avatar_url        | TEXT         | NULL             |
| is_email_verified | BOOLEAN      | DEFAULT FALSE    |
| is_active         | BOOLEAN      | DEFAULT TRUE     |
| created_at        | TIMESTAMPTZ  | NOT NULL         |
| updated_at        | TIMESTAMPTZ  | NOT NULL         |

### Table: roles

Stores platform roles.

| Field       | Type        | Constraints |
| ----------- | ----------- | ----------- |
| id          | UUID        | PK          |
| name        | VARCHAR(50) | UNIQUE      |
| description | TEXT        | NULL        |

Initial roles:

- ADMIN
- PARTNER
- CUSTOMER

### Table: user_roles

Maps users to roles.

| Field       | Type        | Constraints       |
| ----------- | ----------- | ----------------- |
| user_id     | UUID        | PK, FK → users.id |
| role_id     | UUID        | PK, FK → roles.id |
| assigned_at | TIMESTAMPTZ | NOT NULL          |

A many-to-many relationship allows a user to have multiple roles in the future.

### Table: partner_profiles

Stores additional business information for hotel partners.

| Field          | Type         | Constraints           |
| -------------- | ------------ | --------------------- |
| id             | UUID         | PK                    |
| user_id        | UUID         | UNIQUE, FK → users.id |
| business_name  | VARCHAR(255) | NOT NULL              |
| business_phone | VARCHAR(20)  | NULL                  |
| business_email | VARCHAR(255) | NULL                  |
| tax_code       | VARCHAR(50)  | NULL                  |
| created_at     | TIMESTAMPTZ  | NOT NULL              |
| updated_at     | TIMESTAMPTZ  | NOT NULL              |

### Table: refresh_tokens

Stores hashed refresh tokens.

| Field      | Type         | Constraints   |
| ---------- | ------------ | ------------- |
| id         | UUID         | PK            |
| user_id    | UUID         | FK → users.id |
| token_hash | VARCHAR(255) | NOT NULL      |
| expires_at | TIMESTAMPTZ  | NOT NULL      |
| revoked_at | TIMESTAMPTZ  | NULL          |
| created_at | TIMESTAMPTZ  | NOT NULL      |

Security rule: Never store raw refresh tokens in the database.

---

## 4.3. Hotel Management

### Table: hotels

Stores hotel properties.

| Field            | Type          | Constraints              |
| ---------------- | ------------- | ------------------------ |
| id               | UUID          | PK                       |
| partner_id       | UUID          | FK → partner_profiles.id |
| name             | VARCHAR(255)  | NOT NULL                 |
| slug             | VARCHAR(300)  | UNIQUE                   |
| description      | TEXT          | NULL                     |
| hotel_type       | VARCHAR(50)   | NOT NULL                 |
| star_rating      | SMALLINT      | NULL, 1–5                |
| address          | VARCHAR(500)  | NOT NULL                 |
| ward             | VARCHAR(150)  | NULL                     |
| district         | VARCHAR(150)  | NULL                     |
| city             | VARCHAR(150)  | NOT NULL                 |
| country          | VARCHAR(100)  | NOT NULL                 |
| latitude         | DECIMAL(10,7) | NULL                     |
| longitude        | DECIMAL(10,7) | NULL                     |
| check_in_time    | TIME          | NULL                     |
| check_out_time   | TIME          | NULL                     |
| status           | VARCHAR(30)   | NOT NULL                 |
| rejection_reason | TEXT          | NULL                     |
| approved_at      | TIMESTAMPTZ   | NULL                     |
| approved_by      | UUID          | FK → users.id, NULL      |
| created_at       | TIMESTAMPTZ   | NOT NULL                 |
| updated_at       | TIMESTAMPTZ   | NOT NULL                 |

Hotel statuses:

- DRAFT
- PENDING_APPROVAL
- APPROVED
- REJECTED
- SUSPENDED

### Table: hotel_images

Stores hotel images.

| Field         | Type        | Constraints    |
| ------------- | ----------- | -------------- |
| id            | UUID        | PK             |
| hotel_id      | UUID        | FK → hotels.id |
| image_url     | TEXT        | NOT NULL       |
| is_thumbnail  | BOOLEAN     | DEFAULT FALSE  |
| display_order | INT         | DEFAULT 0      |
| created_at    | TIMESTAMPTZ | NOT NULL       |

### Table: amenities

Stores reusable hotel amenities.

| Field    | Type         | Constraints |
| -------- | ------------ | ----------- |
| id       | UUID         | PK          |
| name     | VARCHAR(100) | UNIQUE      |
| icon     | VARCHAR(100) | NULL        |
| category | VARCHAR(50)  | NULL        |

Examples:

- Wi-Fi
- Swimming Pool
- Parking
- Restaurant
- Air Conditioning
- Fitness Center

### Table: hotel_amenities

Maps hotels to amenities.

| Field      | Type | Constraints           |
| ---------- | ---- | --------------------- |
| hotel_id   | UUID | PK, FK → hotels.id    |
| amenity_id | UUID | PK, FK → amenities.id |

---

## 4.4. Room & Inventory Management

### Table: room_types

Represents room categories within a hotel.

| Field        | Type          | Constraints    |
| ------------ | ------------- | -------------- |
| id           | UUID          | PK             |
| hotel_id     | UUID          | FK → hotels.id |
| name         | VARCHAR(150)  | NOT NULL       |
| description  | TEXT          | NULL           |
| max_adults   | SMALLINT      | NOT NULL       |
| max_children | SMALLINT      | DEFAULT 0      |
| bed_type     | VARCHAR(100)  | NULL           |
| room_size    | DECIMAL(6,2)  | NULL           |
| total_rooms  | INT           | NOT NULL       |
| base_price   | DECIMAL(12,2) | NOT NULL       |
| currency     | CHAR(3)       | DEFAULT 'VND'  |
| is_active    | BOOLEAN       | DEFAULT TRUE   |
| created_at   | TIMESTAMPTZ   | NOT NULL       |
| updated_at   | TIMESTAMPTZ   | NOT NULL       |

### Table: room_images

Stores room type images.

| Field         | Type | Constraints        |
| ------------- | ---- | ------------------ |
| id            | UUID | PK                 |
| room_type_id  | UUID | FK → room_types.id |
| image_url     | TEXT | NOT NULL           |
| display_order | INT  | DEFAULT 0          |

### Table: room_inventories

Stores daily room availability and pricing.

| Field           | Type          | Constraints        |
| --------------- | ------------- | ------------------ |
| id              | UUID          | PK                 |
| room_type_id    | UUID          | FK → room_types.id |
| date            | DATE          | NOT NULL           |
| total_rooms     | INT           | NOT NULL           |
| reserved_rooms  | INT           | DEFAULT 0          |
| price_per_night | DECIMAL(12,2) | NOT NULL           |
| is_closed       | BOOLEAN       | DEFAULT FALSE      |
| created_at      | TIMESTAMPTZ   | NOT NULL           |
| updated_at      | TIMESTAMPTZ   | NOT NULL           |

Unique constraint:

`UNIQUE(room_type_id, date)`

Important rules:

- `total_rooms >= 0`
- `reserved_rooms >= 0`
- `reserved_rooms <= total_rooms`
- `price_per_night >= 0`

The room type's `total_rooms` represents its default capacity. The inventory's `total_rooms` represents the sellable capacity for a particular date.

---

## 4.5. Booking Management

### Table: bookings

Stores reservation information.

| Field            | Type          | Constraints   |
| ---------------- | ------------- | ------------- |
| id               | UUID          | PK            |
| booking_code     | VARCHAR(30)   | UNIQUE        |
| customer_id      | UUID          | FK → users.id |
| status           | VARCHAR(30)   | NOT NULL      |
| check_in_date    | DATE          | NOT NULL      |
| check_out_date   | DATE          | NOT NULL      |
| adults           | SMALLINT      | NOT NULL      |
| children         | SMALLINT      | DEFAULT 0     |
| guest_name       | VARCHAR(150)  | NOT NULL      |
| guest_email      | VARCHAR(255)  | NOT NULL      |
| guest_phone      | VARCHAR(20)   | NOT NULL      |
| subtotal         | DECIMAL(12,2) | NOT NULL      |
| discount_amount  | DECIMAL(12,2) | DEFAULT 0     |
| total_amount     | DECIMAL(12,2) | NOT NULL      |
| currency         | CHAR(3)       | DEFAULT 'VND' |
| special_requests | TEXT          | NULL          |
| expires_at       | TIMESTAMPTZ   | NULL          |
| confirmed_at     | TIMESTAMPTZ   | NULL          |
| cancelled_at     | TIMESTAMPTZ   | NULL          |
| created_at       | TIMESTAMPTZ   | NOT NULL      |
| updated_at       | TIMESTAMPTZ   | NOT NULL      |

### Table: booking_items

Stores individual room selections within a booking.

| Field               | Type          | Constraints        |
| ------------------- | ------------- | ------------------ |
| id                  | UUID          | PK                 |
| booking_id          | UUID          | FK → bookings.id   |
| room_type_id        | UUID          | FK → room_types.id |
| room_name_snapshot  | VARCHAR(150)  | NOT NULL           |
| quantity            | INT           | NOT NULL           |
| adults              | SMALLINT      | NOT NULL           |
| children            | SMALLINT      | DEFAULT 0          |
| unit_price_snapshot | DECIMAL(12,2) | NOT NULL           |
| subtotal            | DECIMAL(12,2) | NOT NULL           |
| created_at          | TIMESTAMPTZ   | NOT NULL           |

Snapshot fields preserve historical room information and pricing.

### Table: booking_item_nights

Stores individual nightly pricing details.

| Field           | Type          | Constraints           |
| --------------- | ------------- | --------------------- |
| id              | UUID          | PK                    |
| booking_item_id | UUID          | FK → booking_items.id |
| stay_date       | DATE          | NOT NULL              |
| unit_price      | DECIMAL(12,2) | NOT NULL              |
| quantity        | INT           | NOT NULL              |
| subtotal        | DECIMAL(12,2) | NOT NULL              |

Unique constraint:

`UNIQUE(booking_item_id, stay_date)`

### Table: booking_status_history

Tracks booking status transitions.

| Field      | Type        | Constraints         |
| ---------- | ----------- | ------------------- |
| id         | UUID        | PK                  |
| booking_id | UUID        | FK → bookings.id    |
| old_status | VARCHAR(30) | NULL                |
| new_status | VARCHAR(30) | NOT NULL            |
| changed_by | UUID        | FK → users.id, NULL |
| note       | TEXT        | NULL                |
| created_at | TIMESTAMPTZ | NOT NULL            |

---

## 4.6. Payment Management

### Table: payments

Stores payment attempts and transaction information.

| Field                 | Type          | Constraints      |
| --------------------- | ------------- | ---------------- |
| id                    | UUID          | PK               |
| booking_id            | UUID          | FK → bookings.id |
| amount                | DECIMAL(12,2) | NOT NULL         |
| currency              | CHAR(3)       | DEFAULT 'VND'    |
| payment_method        | VARCHAR(50)   | NOT NULL         |
| status                | VARCHAR(30)   | NOT NULL         |
| transaction_reference | VARCHAR(255)  | NULL             |
| paid_at               | TIMESTAMPTZ   | NULL             |
| failed_at             | TIMESTAMPTZ   | NULL             |
| created_at            | TIMESTAMPTZ   | NOT NULL         |
| updated_at            | TIMESTAMPTZ   | NOT NULL         |

Payment methods for MVP:

- MOCK
- CASH

Future integrations:

- VNPay
- MoMo
- Stripe

---

## 4.7. Review & Supporting Data (Phase 2)

### Table: reviews

Stores customer feedback.

| Field         | Type        | Constraints              |
| ------------- | ----------- | ------------------------ |
| id            | UUID        | PK                       |
| booking_id    | UUID        | UNIQUE, FK → bookings.id |
| customer_id   | UUID        | FK → users.id            |
| hotel_id      | UUID        | FK → hotels.id           |
| rating        | SMALLINT    | NOT NULL, 1–5            |
| comment       | TEXT        | NULL                     |
| partner_reply | TEXT        | NULL                     |
| replied_at    | TIMESTAMPTZ | NULL                     |
| created_at    | TIMESTAMPTZ | NOT NULL                 |
| updated_at    | TIMESTAMPTZ | NOT NULL                 |

Rules:

- Only customers with completed bookings can submit reviews.
- One booking can have at most one review.
- Rating must be between 1 and 5.

---

# 5. Database ERD

The following Mermaid ER diagram represents the overall database structure, including Phase 2 entities.

```mermaid
erDiagram
    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar phone
        text avatar_url
        boolean is_email_verified
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ROLES {
        uuid id PK
        varchar name UK
        text description
    }

    USER_ROLES {
        uuid user_id PK, FK
        uuid role_id PK, FK
        timestamptz assigned_at
    }

    PARTNER_PROFILES {
        uuid id PK
        uuid user_id FK
        varchar business_name
        varchar business_phone
        varchar business_email
        varchar tax_code
        timestamptz created_at
        timestamptz updated_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        varchar token_hash
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    HOTELS {
        uuid id PK
        uuid partner_id FK
        uuid approved_by FK
        varchar name
        varchar slug UK
        text description
        varchar hotel_type
        smallint star_rating
        varchar address
        varchar ward
        varchar district
        varchar city
        varchar country
        decimal latitude
        decimal longitude
        time check_in_time
        time check_out_time
        varchar status
        text rejection_reason
        timestamptz approved_at
        timestamptz created_at
        timestamptz updated_at
    }

    HOTEL_IMAGES {
        uuid id PK
        uuid hotel_id FK
        text image_url
        boolean is_thumbnail
        int display_order
        timestamptz created_at
    }

    AMENITIES {
        uuid id PK
        varchar name UK
        varchar icon
        varchar category
    }

    HOTEL_AMENITIES {
        uuid hotel_id PK, FK
        uuid amenity_id PK, FK
    }

    ROOM_TYPES {
        uuid id PK
        uuid hotel_id FK
        varchar name
        text description
        smallint max_adults
        smallint max_children
        varchar bed_type
        decimal room_size
        int total_rooms
        decimal base_price
        char currency
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ROOM_IMAGES {
        uuid id PK
        uuid room_type_id FK
        text image_url
        int display_order
    }

    ROOM_INVENTORIES {
        uuid id PK
        uuid room_type_id FK
        date date
        int total_rooms
        int reserved_rooms
        decimal price_per_night
        boolean is_closed
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKINGS {
        uuid id PK
        varchar booking_code UK
        uuid customer_id FK
        varchar status
        date check_in_date
        date check_out_date
        smallint adults
        smallint children
        varchar guest_name
        varchar guest_email
        varchar guest_phone
        decimal subtotal
        decimal discount_amount
        decimal total_amount
        char currency
        text special_requests
        timestamptz expires_at
        timestamptz confirmed_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKING_ITEMS {
        uuid id PK
        uuid booking_id FK
        uuid room_type_id FK
        varchar room_name_snapshot
        int quantity
        smallint adults
        smallint children
        decimal unit_price_snapshot
        decimal subtotal
        timestamptz created_at
    }

    BOOKING_ITEM_NIGHTS {
        uuid id PK
        uuid booking_item_id FK
        date stay_date
        decimal unit_price
        int quantity
        decimal subtotal
    }

    BOOKING_STATUS_HISTORY {
        uuid id PK
        uuid booking_id FK
        uuid changed_by FK
        varchar old_status
        varchar new_status
        text note
        timestamptz created_at
    }

    PAYMENTS {
        uuid id PK
        uuid booking_id FK
        decimal amount
        char currency
        varchar payment_method
        varchar status
        varchar transaction_reference
        timestamptz paid_at
        timestamptz failed_at
        timestamptz created_at
        timestamptz updated_at
    }

    REVIEWS {
        uuid id PK
        uuid booking_id FK
        uuid customer_id FK
        uuid hotel_id FK
        smallint rating
        text comment
        text partner_reply
        timestamptz replied_at
        timestamptz created_at
        timestamptz updated_at
    }

    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned_to
    USERS ||--o| PARTNER_PROFILES : owns
    USERS ||--o{ REFRESH_TOKENS : has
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

---

# 6. Database Constraints & Indexes

| Table                  | Constraint / Index                 |
| ---------------------- | ---------------------------------- |
| users                  | UNIQUE(email)                      |
| user_roles             | UNIQUE(user_id, role_id)           |
| hotels                 | UNIQUE(slug)                       |
| hotels                 | INDEX(partner_id, status)          |
| hotels                 | INDEX(status, city)                |
| hotel_amenities        | UNIQUE(hotel_id, amenity_id)       |
| room_types             | INDEX(hotel_id, is_active)         |
| room_inventories       | UNIQUE(room_type_id, date)         |
| bookings               | UNIQUE(booking_code)               |
| bookings               | INDEX(customer_id, created_at)     |
| bookings               | INDEX(status, expires_at)          |
| booking_items          | INDEX(booking_id)                  |
| booking_items          | INDEX(room_type_id)                |
| booking_item_nights    | UNIQUE(booking_item_id, stay_date) |
| booking_status_history | INDEX(booking_id, created_at)      |
| payments               | INDEX(booking_id, status)          |
| reviews                | UNIQUE(booking_id)                 |

Additional database checks:

- `check_out_date > check_in_date`
- `quantity > 0`
- `total_amount >= 0`
- `rating BETWEEN 1 AND 5`
- `total_rooms >= 0`
- `reserved_rooms >= 0`
- `reserved_rooms <= total_rooms`

---

# 7. Feature Requirements

## 7.1. Authentication & Authorization

| ID      | Feature          | Description                         | Priority |
| ------- | ---------------- | ----------------------------------- | -------- |
| AUTH-01 | Register         | Register Customer / Partner         | Must     |
| AUTH-02 | Login            | Email/password authentication       | Must     |
| AUTH-03 | Logout           | Revoke refresh token                | Must     |
| AUTH-04 | Refresh Token    | Issue new access token              | Must     |
| AUTH-05 | Get Profile      | Retrieve current user               | Must     |
| AUTH-06 | Update Profile   | Update personal information         | Must     |
| AUTH-07 | RBAC             | Role-based permissions              | Must     |
| AUTH-08 | Protected Routes | Protect frontend and backend routes | Must     |
| AUTH-09 | Change Password  | Change account password             | Should   |

## 7.2. Customer Features

| ID     | Feature              | Description                   | Priority |
| ------ | -------------------- | ----------------------------- | -------- |
| CUS-01 | Homepage             | Display featured hotels       | Must     |
| CUS-02 | Search Hotels        | Search by destination         | Must     |
| CUS-03 | Date Selection       | Select check-in/check-out     | Must     |
| CUS-04 | Guest Selection      | Adults, children, rooms       | Must     |
| CUS-05 | Filter Hotels        | Price, stars, amenities, type | Should   |
| CUS-06 | Sort Hotels          | Price and rating sorting      | Should   |
| CUS-07 | Hotel Details        | Hotel information and images  | Must     |
| CUS-08 | Room Availability    | Check available rooms         | Must     |
| CUS-09 | Room Details         | Room information              | Must     |
| CUS-10 | Create Booking       | Create reservation            | Must     |
| CUS-11 | Mock Payment         | Simulated payment             | Must     |
| CUS-12 | Booking Confirmation | Display confirmation          | Must     |
| CUS-13 | My Bookings          | List customer bookings        | Must     |
| CUS-14 | Booking Details      | View booking information      | Must     |
| CUS-15 | Cancel Booking       | Cancel according to policy    | Must     |
| CUS-16 | Booking History      | View past bookings            | Must     |

## 7.3. Partner Features

| ID     | Feature               | Description                          | Priority |
| ------ | --------------------- | ------------------------------------ | -------- |
| PAR-01 | Partner Dashboard     | Overview of hotel operations         | Must     |
| PAR-02 | Create Hotel          | Create hotel property                | Must     |
| PAR-03 | Update Hotel          | Edit hotel information               | Must     |
| PAR-04 | Upload Images         | Upload hotel images                  | Must     |
| PAR-05 | Manage Amenities      | Manage hotel amenities               | Should   |
| PAR-06 | Submit for Approval   | Submit hotel for admin review        | Must     |
| PAR-07 | Manage Room Types     | CRUD room types                      | Must     |
| PAR-08 | Manage Room Images    | Manage room images                   | Should   |
| PAR-09 | Manage Pricing        | Update room pricing                  | Must     |
| PAR-10 | Manage Inventory      | Update daily availability            | Must     |
| PAR-11 | View Bookings         | View hotel reservations              | Must     |
| PAR-12 | Booking Details       | View reservation details             | Must     |
| PAR-13 | Update Booking Status | Manage permitted booking transitions | Should   |
| PAR-14 | Occupancy Overview    | View room occupancy statistics       | Should   |

## 7.4. Admin Features

| ID     | Feature            | Description                  | Priority |
| ------ | ------------------ | ---------------------------- | -------- |
| ADM-01 | Admin Dashboard    | Platform overview            | Must     |
| ADM-02 | User Management    | List and manage users        | Must     |
| ADM-03 | User Status        | Activate/deactivate accounts | Must     |
| ADM-04 | Partner Management | Manage partners              | Should   |
| ADM-05 | Hotel Management   | View all hotels              | Must     |
| ADM-06 | Hotel Approval     | Approve hotels               | Must     |
| ADM-07 | Reject Hotel       | Reject with reason           | Must     |
| ADM-08 | Suspend Hotel      | Suspend approved hotels      | Should   |
| ADM-09 | Booking Management | View all bookings            | Must     |
| ADM-10 | Payment Overview   | View payment statuses        | Should   |

## 7.5. Backend & System Features

| ID     | Feature                 | Description                    | Priority |
| ------ | ----------------------- | ------------------------------ | -------- |
| SYS-01 | Input Validation        | DTO validation                 | Must     |
| SYS-02 | Global Exception Filter | Standardized error handling    | Must     |
| SYS-03 | API Response Format     | Consistent response structure  | Must     |
| SYS-04 | Pagination              | Pagination support             | Must     |
| SYS-05 | Filtering & Sorting     | Dynamic query filters          | Must     |
| SYS-06 | Database Transactions   | Transactional booking workflow | Must     |
| SYS-07 | Inventory Locking       | Prevent overbooking            | Must     |
| SYS-08 | Authorization Guard     | Role and ownership checks      | Must     |
| SYS-09 | Swagger                 | API documentation              | Must     |
| SYS-10 | Logging                 | Request and error logging      | Must     |
| SYS-11 | Unit Testing            | Business logic tests           | Must     |
| SYS-12 | E2E Testing             | End-to-end booking tests       | Must     |
| SYS-13 | Seed Data               | Demo accounts and hotels       | Must     |
| SYS-14 | Deployment              | Production deployment          | Must     |

---

# 8. API Module Organization

Recommended NestJS backend structure:

```text
src/
├── common/
│   ├── decorators/
│   ├── guards/
│   ├── filters/
│   ├── interceptors/
│   ├── pipes/
│   └── exceptions/
│
├── config/
├── database/
│
├── modules/
│   ├── auth/
│   ├── users/
│   ├── roles/
│   ├── partners/
│   ├── hotels/
│   ├── amenities/
│   ├── room-types/
│   ├── inventories/
│   ├── search/
│   ├── bookings/
│   ├── payments/
│   └── admin/
│
├── app.module.ts
└── main.ts
```

Each module should contain its own:

- Controller
- Service
- DTO
- Module definition
- Tests

Recommended API prefix:

`/api/v1`

---

# 9. Critical Engineering Considerations

## 9.1. Preventing Overbooking

This is one of the most important business requirements.

Problem:

Two customers attempt to reserve the last available room simultaneously.

Without proper concurrency control, both requests may read the same availability and successfully reserve the same room.

Solution:

- Use PostgreSQL transactions.
- Lock inventory rows using `SELECT ... FOR UPDATE`, or use atomic conditional updates.
- Validate every date in the requested stay.
- Update inventory within the same transaction.
- Roll back the entire transaction if any date has insufficient inventory.

Expected result:

Only one booking succeeds. The other receives an availability error.

## 9.2. Booking Price Snapshot

Booking prices must remain unchanged after confirmation.

Use:

- `booking_items.room_name_snapshot`
- `booking_items.unit_price_snapshot`
- `booking_item_nights.unit_price`

Do not calculate historical booking prices from the current room type price.

## 9.3. Booking & Payment Separation

Bookings and payments should be independent entities.

Benefits:

- Support multiple payment attempts.
- Maintain transaction history.
- Support future payment providers.
- Enable refunds and payment reconciliation.

## 9.4. Ownership Authorization

Partner access must be restricted to their own hotels.

Example:

Partner A must not be able to update Partner B's hotel by guessing its UUID.

Authorization must check both:

- User role.
- Resource ownership.

## 9.5. Inventory Release

When a booking expires or is cancelled:

- Validate the booking's current state.
- Release the reserved inventory exactly once.
- Update booking status.
- Record status history.

All operations must be transactional.

---

# 10. Two-Week Development Roadmap

The MVP targets 10 working days.

| Day    | Focus                        | Deliverables                                              |
| ------ | ---------------------------- | --------------------------------------------------------- |
| Day 1  | Project Setup & Database     | NestJS, Next.js, Prisma, PostgreSQL, migrations, seeds    |
| Day 2  | Authentication               | Register, login, refresh, logout, RBAC                    |
| Day 3  | Hotel Management             | Partner hotel CRUD, images, amenities                     |
| Day 4  | Admin Management             | Dashboard, user management, hotel approval                |
| Day 5  | Room & Inventory             | Room CRUD, pricing, daily inventory                       |
| Day 6  | Customer Search              | Search, filters, sorting, hotel details                   |
| Day 7  | Booking Engine               | Booking creation, pricing, transaction, inventory locking |
| Day 8  | Payment & Booking Management | Mock payment, confirmation, cancellation                  |
| Day 9  | Testing & Polish             | Unit tests, E2E, authorization, responsive UI             |
| Day 10 | Deployment & Showcase        | Production deployment, seed data, README, demo            |

---

# 11. Features Deferred to Future Phases

The following features are intentionally excluded from the initial MVP.

| Feature                           | Phase   |
| --------------------------------- | ------- |
| Google OAuth                      | Phase 2 |
| Email verification                | Phase 2 |
| Real VNPay integration            | Phase 2 |
| Refund processing                 | Phase 2 |
| Reviews and ratings               | Phase 2 |
| Wishlist / Favorites              | Phase 2 |
| Voucher / Promotion               | Phase 2 |
| Email notifications               | Phase 2 |
| Chat between Partner and Customer | Phase 3 |
| AI hotel recommendations          | Phase 3 |
| Dynamic pricing                   | Phase 3 |
| Commission and Partner payout     | Phase 3 |
| Multi-currency support            | Phase 3 |

---

# 12. Definition of Done

The project is considered MVP-ready when the following criteria are satisfied.

## 12.1. Core Backend

- [ ] JWT authentication and refresh token work correctly.
- [ ] RBAC and ownership authorization are implemented.
- [ ] Hotel approval workflow works.
- [ ] Room type and daily inventory CRUD work.
- [ ] Hotel search, filtering, sorting, and pagination work.
- [ ] Booking transactions prevent overbooking.
- [ ] Mock payment works.
- [ ] Booking state transitions are validated.
- [ ] Swagger API documentation is available.

## 12.2. Frontend

- [ ] Customer homepage and hotel search.
- [ ] Hotel details and room selection.
- [ ] Booking checkout and confirmation.
- [ ] Customer booking history.
- [ ] Partner dashboard and hotel management.
- [ ] Admin dashboard and hotel approval.
- [ ] Responsive UI.
- [ ] Loading, error, and empty states.

## 12.3. Engineering Quality

- [ ] Prisma migrations and seed data.
- [ ] DTO validation.
- [ ] Standardized error responses.
- [ ] Unit tests for booking and pricing.
- [ ] E2E tests for the booking workflow.
- [ ] Concurrent booking tests.
- [ ] Authorization tests.
- [ ] Production deployment.
- [ ] README with architecture, ERD, and API documentation.
- [ ] Demo video and accounts for all three roles.

---

# 13. Showcase Strategy for MoMo Talent

The objective is not to build the largest number of features.

The objective is to demonstrate strong engineering fundamentals through realistic business scenarios.

Six key technical highlights:

| Highlight                      | Skills Demonstrated                       |
| ------------------------------ | ----------------------------------------- |
| RBAC + Ownership Authorization | Authentication, authorization, security   |
| Booking Transactions           | Database transactions and consistency     |
| Inventory Concurrency          | Race conditions and concurrency control   |
| Price Snapshots                | Data integrity and historical consistency |
| Modular Monolith               | Domain-driven modular architecture        |
| Automated Testing              | Software quality and reliability          |

## Recommended Technical Demo

Scenario:

A hotel has only one room remaining.

Two customers attempt to book that room simultaneously.

Expected behavior:

1. Both requests reach the backend.
2. The backend validates inventory.
3. One transaction reserves the room successfully.
4. The second transaction detects insufficient availability.
5. The second booking is rejected.
6. The inventory remains consistent.

This demonstrates practical understanding of database concurrency, transaction isolation, and real-world backend engineering.

---

# 14. Project Development Principles

1. Prioritize end-to-end business workflows over isolated CRUD screens.
2. Keep business logic inside domain services, not controllers.
3. Validate all incoming requests.
4. Enforce authorization on the backend.
5. Use database transactions for critical operations.
6. Avoid hard deletion of financial and booking records.
7. Keep booking and payment lifecycles independent.
8. Maintain consistent API response and error formats.
9. Write tests for business-critical logic.
10. Keep the architecture simple enough to deliver within two weeks.

---

# 15. Final Project Scope

**MVP scope:**

- 3 roles: Admin, Partner, Customer.
- Hotel onboarding and approval.
- Hotel and room management.
- Daily room inventory and pricing.
- Hotel search and availability.
- Booking and mock payment.
- Booking history and cancellation.
- RBAC and ownership authorization.
- Transactional inventory management.
- Automated testing and deployment.

**Database scope:**

- 18 core tables, including authentication, hotel, inventory, booking, and payment domains.
- Reviews reserved for Phase 2.
- Database structure designed for future extensions.

**Architecture:**

- Next.js frontend.
- NestJS modular monolith backend.
- PostgreSQL relational database.
- Prisma ORM.
- JWT authentication.
- REST API.

**Primary goal:**

Build a realistic, reliable, and maintainable hotel booking platform that demonstrates fullstack development capabilities and practical software engineering knowledge.

---

_Project: Booking-Hotel_  
_Version: MVP v1.0_  
_Target Development Time: 2 Weeks_  
_Target Audience: MoMo Talent Application_
