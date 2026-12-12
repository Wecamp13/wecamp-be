# PetCare – Team Development Guidelines

**Project:** PetCare  
**Team size:** 7 members  
**Development period:** 2 weeks  
**Applies to:** Backend & Frontend Developers

## 1. Git Workflow & Branch Convention

### 1.1. Branch Rules

- Never commit or push directly to the `main` branch.
- Do not work directly on the `develop` branch.
- Each task must have its own feature branch.
- Create a Pull Request (PR) to merge code into `develop`.
- Only merge `develop` into `main` with team approval.
- Do not merge your own PR without having it reviewed.

**Branch naming convention:**

```text
<type>/<JIRA-KEY>-<short-description>
```

Allowed types:

```text
feat
fix
docs
style
refactor
perf
test
build
ci
chore
revert
```

Examples:

```text
feat/PETCARE-001-create-clinic-module
feat/PETCARE-002-implement-pet-management
fix/PETCARE-003-resolve-appointment-validation
chore/PETCARE-004-update-seed-data
```

Protected branches:

```text
main
develop
```

### 1.2. Commit Message Convention

All commits must follow the Conventional Commits specification and must include a Jira issue key.

**Format:**

```text
<type>(<scope>): <JIRA-KEY> <description>
```

Examples:

```text
feat: PETCARE-001 add clinic management
feat(clinics): PETCARE-002 implement clinic CRUD
fix(appointments): PETCARE-003 resolve booking validation
refactor(users): PETCARE-004 improve user query
docs: PETCARE-005 update API documentation
chore: PETCARE-006 update seed data
```

Commit messages that do not follow this format will be rejected by the Husky `commit-msg` hook.

### 1.3. Pull Request Rules

Every PR must:

- Include the Jira issue key in its title.
- Provide a brief description of the changes.
- List the completed features or tasks.
- Include screenshots if the UI has been modified.
- Ensure there are no TypeScript errors or build errors.
- Not introduce changes that break the `develop` branch.

---

## 2. General Coding Rules

- Follow the existing project structure.
- Do not arbitrarily change established naming conventions or architecture.
- Do not create duplicate files or modules when shared implementations already exist.
- Prioritize reusing existing code, components, utilities, and types.
- Avoid hardcoding values that should be defined as enums or configuration.
- Never commit `.env` files, credentials, API keys, or other secrets.
- Do not install additional dependencies without discussing them with the team first.
- Do not arbitrarily modify agreed API contracts or database schemas.
- Write clean, readable, maintainable code with clear responsibilities.

## 3. Backend Development Guidelines

### 3.1. Module Generation

Use the NestJS CLI to generate resources:

```bash
nest g resource modules/<module-name>
```

Examples:

```bash
nest g resource modules/clinics
nest g resource modules/pets
nest g resource modules/appointments
```

Choose REST API and CRUD entry points when appropriate for the module.

Do not create modules using arbitrary structures if an established convention already exists.

### 3.2. Shared Common Resources

The project already has a `common` directory containing reusable components.

Current structure:

```text
common/
├── base/
│   ├── dto/
│   │   ├── api-response.dto.ts
│   │   └── base-list.dto.ts
│   ├── interface/
│   │   └── pagination-result.interface.ts
│   ├── decorators/
│   │   ├── extract-token.decorator.ts
│   │   ├── public.decorator.ts
│   │   └── role.decorator.ts
│   ├── entities/
│   │   └── base.entity.ts
│   ├── enums/
│   │   └── roles.enum.ts
│   ├── interceptors/
│   │   └── transform.interceptor.ts
│   ├── types/
│   │   └── request-with-user.type.ts
│   └── utils/
│       ├── password.util.ts
│       └── token.util.ts
```

**Rules:**

- Prioritize using existing components in `common`.
- Move logic into `common` when it is genuinely shared across multiple modules.
- Do not create a separate utility if similar functionality already exists.
- Do not duplicate shared logic across modules.
- Do not put module-specific business logic into `common`.
- If you need to add or modify shared resources, notify the team to avoid affecting other members.
- Do not modify commonly used files without first checking their potential impact on other modules.

Examples:

- Pagination DTO → Use `BaseListDto`.
- Pagination result → Use `PaginationResultInterface`.
- API response → Use `ApiResponseDto` and `TransformInterceptor`.
- Role authorization → Use the `Roles` decorator and `RolesEnum`.
- Password hashing → Use `password.util.ts`.
- Token utilities → Use `token.util.ts`.
- Base entity → Extend `BaseEntity`.

### 3.3. Entity & Database Rules

**These rules are mandatory.**

- Entities must strictly follow the agreed ERD.
- Table names must match the ERD.
- Field names in entities must remain exactly as defined in the ERD.
- Do not arbitrarily rename, add, or remove columns without team approval.
- Data types, nullable constraints, unique constraints, primary keys, and foreign keys must match the ERD.
- Entity relationships must be defined correctly.
- Entities should extend `BaseEntity` when appropriate for the existing design.
- Do not arbitrarily change One-to-One, One-to-Many, or Many-to-Many relationships.
- If a schema change is required, discuss it with the team and update the ERD first.

**Example:**

If the ERD defines:

```text
USERS
- id
- email
- full_name
- phone
- avatar_url
- is_active
- created_at
- updated_at
```

Do not arbitrarily rename fields:

```text
full_name -> fullName
avatar_url -> avatar
is_active -> status
```

Entity property names and database column names must follow the conventions agreed upon in the ERD.

### 3.4. DTO & Validation

- Every request body must have a corresponding DTO.
- Use `class-validator` to validate incoming data.
- Use `class-transformer` when data transformation is required.
- Never accept an Entity directly as a request body.
- Do not expose sensitive fields such as `password_hash`, refresh tokens, or internal information.
- IDs that can be obtained from the authenticated user must be retrieved from `req.user` instead of trusting client-provided IDs whenever possible.

### 3.5. i18n – Internationalization

**All new modules must integrate i18n.**

The project has already configured `nestjs-i18n` and `AcceptLanguageResolver`.

Do not register `I18nModule.forRoot()` again in individual modules.

Requirements:

- Do not hardcode error messages in Services.
- Do not hardcode validation messages in DTOs.
- Use `I18nService` for exception messages in Services.
- Use `i18nValidationMessage()` for validation messages.
- Both English (`en`) and Vietnamese (`vi`) must be supported.
- Both languages must have matching namespaces and keys.

Example:

```ts
throw new NotFoundException(this.i18n.t('errors.clinics.not_found'));
```

DTO:

```ts
@IsNotEmpty({
  message: i18nValidationMessage(
    'validation.clinics.name_required',
  ),
})
name!: string;
```

Example directory structure:

```text
i18n/
├── en/
│   ├── errors.json
│   ├── validation.json
│   └── success.json
└── vi/
    ├── errors.json
    ├── validation.json
    └── success.json
```

Whenever a new translation key is added, it must be added to both languages.

### 3.6. Swagger Documentation

**All Backend APIs must have Swagger documentation.**

Use appropriate decorators:

```ts
@ApiTags('Clinics')
@ApiBearerAuth()
@ApiOperation({ summary: 'Get all clinics' })
@ApiResponse({ status: 200, description: 'Success' })
```

DTOs must include:

```ts
@ApiProperty()
@ApiPropertyOptional()
```

Requirements:

- Provide descriptions for every endpoint.
- Document request parameters, query parameters, and request bodies.
- Document API responses.
- Specify appropriate HTTP status codes.
- Document authentication and role requirements.
- Ensure Swagger includes all DTO fields and accurately represents request and response structures.

### 3.7. Seed Data

Each Backend developer is responsible for creating seed data for their assigned module.

Requirements:

- Seed data must comply with the ERD and business rules.
- Provide sufficient data for Frontend development and testing.
- Ensure relationships between records are valid.
- Avoid creating duplicate records when seeds are executed multiple times.
- Prefer using upsert or checking for existing records before inserting.
- Seeds must be safe to execute repeatedly.
- If a module depends on reference data from another module, coordinate seed dependencies with the responsible team members.

Examples:

- Clinics → Clinics, clinic admins.
- Pets → Customers, pets.
- Appointments → Clinics, services, customers, pets.
- Medical Records → Appointments, diagnoses.
- Prescriptions → Medical records, prescription items.

### 3.8. Authorization & Business Rules

- Do not rely solely on role checks in Controllers or Guards.
- Data ownership must also be validated in Services.
- `ADMIN` has system-wide access according to the API specification.
- `CLINIC_ADMIN` can only manage clinics assigned to them.
- `CUSTOMER` can only access and manage data they own.
- Do not trust `userId`, `clinicId`, or `ownerId` provided by the client when these values can be obtained from the authenticated context.
- Always validate business rules before changing data or resource statuses.

## 4. Frontend Development Guidelines

### 4.1. Git Workflow

Frontend developers must follow the same Git workflow and branch conventions as Backend developers.

- Never commit or push directly to `main`.
- Do not work directly on `develop` or other protected integration branches.
- Create a separate feature branch for each task.
- Create a Pull Request to merge changes into `develop`.
- Follow the same branch naming and commit message conventions defined in Section 1.
- Do not merge your own PR without review.

### 4.2. Naming Conventions

All Frontend files must follow these naming conventions:

| File Type             | Convention         | Example                  |
| --------------------- | ------------------ | ------------------------ |
| React Components      | PascalCase         | `UserProfile.tsx`        |
| Custom Hooks          | kebab-case         | `use-users.ts`           |
| Utilities             | kebab-case         | `format-date.ts`         |
| Types                 | kebab-case         | `user.types.ts`          |
| Constants             | kebab-case         | `user.constants.ts`      |
| Zod Schemas           | kebab-case         | `user.schema.ts`         |
| API Files             | kebab-case         | `user.api.ts`            |
| Next.js Special Files | Next.js convention | `page.tsx`, `layout.tsx` |

Additional rules:

- Component names must use PascalCase.
- File names must follow the conventions above.
- Use descriptive names that clearly represent the file's responsibility.
- Avoid abbreviations unless they are commonly understood.
- Keep naming consistent across all features.

### 4.3. App Router & Route Organization

Use Next.js App Router to organize application routes based on user roles.

The `app/` directory must be organized as follows:

```text
app/
├── (public)/
│   ├── login/
│   ├── register/
│   └── ...
├── admin/
│   ├── users/
│   ├── roles/
│   ├── clinics/
│   └── ...
├── clinic-admin/
│   ├── clinics/
│   ├── appointments/
│   ├── services/
│   └── ...
├── customer/
│   ├── pets/
│   ├── appointments/
│   └── ...
├── layout.tsx
└── ...
```

**Rules:**

- Public pages must be placed in the public route group or the agreed public route structure.
- Pages that require the `ADMIN` role must be placed under `app/admin/`.
- Pages that require the `CLINIC_ADMIN` role must be placed under `app/clinic-admin/`.
- Pages that require the `CUSTOMER` role must be placed under `app/customer/`.
- Pages that require no authentication (public) must be placed under `app/(public)`/.
- Use plural names for resource directories.

Examples:

```text
app/admin/users/
app/admin/roles/
app/admin/clinics/

app/clinic-admin/appointments/
app/clinic-admin/services/

app/customer/pets/
app/customer/appointments/
```

- Follow Next.js conventions for `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, and other special files.
- Do not put feature-specific business logic directly into page files.
- Keep pages focused on composing layouts and feature components.
- Shared layouts should be reused where appropriate.

**Important:** Route organization and frontend role checks are for user experience only. Backend authorization must always enforce actual access permissions.

### 4.4. Feature-based Architecture

All feature-specific code must be placed inside its corresponding directory under `features/<feature-name>/`.

Example:

```text
src/
├── app/
├── components/
│   ├── ui/
│   └── shared/
├── features/
│   ├── users/
│   │   ├── api/
│   │   │   └── user.api.ts
│   │   ├── components/
│   │   ├── hooks/
│   │   │   └── use-users.ts
│   │   ├── types/
│   │   │   └── user.types.ts
│   │   └── constants/
│   │       └── user.constants.ts
│   ├── clinics/
│   ├── pets/
│   ├── appointments/
│   └── ...
├── hooks/
├── lib/
├── stores/
├── types/
└── utils/
```

**Rules:**

- Keep feature-specific code inside its own feature directory.
- Colocate components, hooks, API calls, types, schemas, and constants belonging to the same feature.
- Avoid unnecessary dependencies between features.
- Do not put feature-specific logic into global directories.
- Move code to `components/`, `hooks/`, `lib/`, or `utils/` only when it is genuinely shared across multiple features.
- The `features/` directory is reserved for feature modules and is currently empty. New feature code should be added there.

### 4.5. Shared Components

Reusable components must be placed in the shared `components/` directory.

**Rules:**

- Reuse existing components before creating new ones.
- If two or more features use components with the same purpose, consider extracting them into a shared component.
- Components used by only one feature should remain inside that feature's `components/` directory.
- Keep UI primitives and reusable business-level components organized separately.
- Do not create multiple components with identical functionality.
- Do not put feature-specific business logic into shared UI components.

Suggested structure:

```text
components/
├── ui/
│   ├── button.tsx
│   ├── input.tsx
│   └── dialog.tsx
└── layouts/
    ├── admin-layout/
    ├── clinic-admin-layout/
    └── customer-layout/
```

For example:

- Shared confirmation dialog → `components/dialogs/`
- Shared data table → `components/table/`
- User-specific form → `features/users/components/`
- Pet-specific form → `features/pets/components/`

Only extract components when there is a real reuse requirement. Avoid overengineering abstractions for components that are used only once.

### 4.6. API Layer

All API requests must be defined in the corresponding feature's `api/` directory.

Use the existing shared `axiosClient` instead of creating separate Axios instances or making API calls directly inside UI components.

Example: `features/users/api/user.api.ts`

```ts
import axiosClient from '@/lib/axios-client';

import type {
  UserQuery,
  UserCreateFormValues,
  UserUpdateFormValues,
  UserListResponse,
  UserDetailResponse,
  UserCreateResponse,
  UserUpdateResponse,
  UserDeleteResponse,
} from '../types/user.types';

const userApi = {
  // GET /api/users
  getAll: async (params: UserQuery): Promise<UserListResponse> => {
    const response = await axiosClient.get<UserListResponse>('/api/users', {
      params,
    });

    return response.data;
  },

  // GET /api/users/:id
  getById: async (id: string): Promise<UserDetailResponse> => {
    const response = await axiosClient.get<UserDetailResponse>(
      `/api/users/${id}`,
    );

    return response.data;
  },

  // POST /api/users
  create: async (data: UserCreateFormValues): Promise<UserCreateResponse> => {
    const response = await axiosClient.post<UserCreateResponse>(
      '/api/users',
      data,
    );

    return response.data;
  },

  // PATCH /api/users/:id
  update: async (
    id: string,
    data: UserUpdateFormValues,
  ): Promise<UserUpdateResponse> => {
    const response = await axiosClient.patch<UserUpdateResponse>(
      `/api/users/${id}`,
      data,
    );

    return response.data;
  },

  // DELETE /api/users/:id
  delete: async (id: string): Promise<UserDeleteResponse> => {
    const response = await axiosClient.delete<UserDeleteResponse>(
      `/api/users/${id}`,
    );

    return response.data;
  },
};

export default userApi;
```

**Rules:**

- Keep API calls inside the corresponding feature's `api/` directory.
- Use the shared `axiosClient` for all HTTP requests.
- Do not call Axios or Fetch directly inside UI components.
- Use TypeScript return types for API functions.
- Request and response types must match the Backend API contract.
- Do not duplicate API endpoints or create multiple implementations for the same operation.
- Keep endpoint paths consistent with the API Specification.
- Do not hardcode the base URL in individual API files.
- Do not create a new Axios instance for individual features.
- Handle API errors consistently through the shared error-handling mechanism.

### 4.7. Custom Hooks & TanStack Query

Use TanStack Query for server state management.

All feature-specific query and mutation logic should be organized inside the corresponding feature's `hooks/` directory.

Example: `features/users/hooks/use-users.ts`

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  UserQuery,
  UserCreateFormValues,
  UserUpdateFormValues,
} from '../types/user.types';

import userApi from '../api/user.api';
import { showErrorToast } from '@/utils/show-error-toast';

const USER_QUERY_KEY = 'users';

const useUser = () => {
  const queryClient = useQueryClient();

  // GET /api/users
  const useUserList = (params: UserQuery) => {
    return useQuery({
      queryKey: [USER_QUERY_KEY, params],
      queryFn: () => userApi.getAll(params),
    });
  };

  // GET /api/users/:id
  const useUserDetail = (id: string) => {
    return useQuery({
      queryKey: [USER_QUERY_KEY, id],
      queryFn: () => userApi.getById(id),
      enabled: !!id,
    });
  };

  // POST /api/users
  const useUserCreate = () => {
    return useMutation({
      mutationFn: (data: UserCreateFormValues) => userApi.create(data),

      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [USER_QUERY_KEY],
        });
      },

      onError: showErrorToast,
    });
  };

  // PATCH /api/users/:id
  const useUserUpdate = () => {
    return useMutation({
      mutationFn: ({ id, data }: { id: string; data: UserUpdateFormValues }) =>
        userApi.update(id, data),

      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({
          queryKey: [USER_QUERY_KEY],
        });

        queryClient.invalidateQueries({
          queryKey: [USER_QUERY_KEY, variables.id],
        });
      },

      onError: showErrorToast,
    });
  };

  // DELETE /api/users/:id
  const useUserDelete = () => {
    return useMutation({
      mutationFn: (id: string) => userApi.delete(id),

      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [USER_QUERY_KEY],
        });
      },

      onError: showErrorToast,
    });
  };

  return {
    useUserList,
    useUserDetail,
    useUserCreate,
    useUserUpdate,
    useUserDelete,
  };
};

export default useUser;
```

**Rules:**

- Use `useQuery` for fetching server data.
- Use `useMutation` for create, update, delete, and other state-changing operations.
- Use `useQueryClient` to invalidate or update cached queries after successful mutations.
- Define consistent query keys for each feature.
- Query keys must include relevant parameters when the result depends on filters, pagination, or sorting.
- Use `enabled` when a query depends on a required value, such as an ID.
- Handle mutation errors consistently using shared error-handling utilities.
- Avoid unnecessary API requests and redundant refetching.
- Do not store server state in Zustand or Redux when it can be managed by TanStack Query.

**Type safety:**

- Prefer explicit TypeScript types for query parameters, mutation inputs, and API responses.
- Define return types in API functions.
- Let TypeScript infer types from correctly typed API functions whenever possible.
- Explicitly specify TanStack Query generics when inference is insufficient or when it improves readability.
- Avoid using `any` or unsafe type assertions to bypass type checking.

Example:

```ts
useQuery<UserListResponse, Error>({
  queryKey: [USER_QUERY_KEY, params],
  queryFn: () => userApi.getAll(params),
});
```

Do not add unnecessary generic types when TypeScript can already infer them correctly.

### 4.8. State Management

Use the appropriate state management solution depending on the type of data.

**TanStack Query:**

Use for server state, including:

- Users
- Clinics
- Clinic services
- Pets
- Appointments
- Medical records
- Prescriptions
- Notifications

**Zustand:**

Use for client-side global state that needs to be shared across components or pages, such as:

- Authentication/session-related UI state when appropriate.
- Sidebar state.
- UI preferences.
- Multi-step form state when it needs to persist across components.

**Redux:**

Redux is optional if a specific use case requires it. However, Zustand is preferred for this project because it is simpler and has less boilerplate.

**Rules:**

- Do not introduce multiple state management libraries without a clear reason.
- Do not duplicate server state in Zustand or Redux.
- Avoid storing derived values that can be calculated from existing state.
- Keep stores small and focused on a specific responsibility.
- Do not overengineer state management.

### 4.9. Forms & Validation

Use React Hook Form and Zod for form handling and client-side validation.

**Rules:**

- Every form must have a clear validation schema.
- Keep Zod schemas inside the corresponding feature's `schemas/` directory.
- Use `z.infer<typeof schema>` to derive form types whenever possible.
- Avoid duplicating validation rules between schemas and manually defined TypeScript types.
- Display validation errors clearly to users.
- Handle submitting, success, and error states.
- Disable submit buttons when a submission is in progress when appropriate.
- Do not rely solely on frontend validation. Backend validation remains mandatory.

Example:

```ts
import { z } from 'zod';

export const userSchema = z.object({
  full_name: z.string().min(1),
  phone: z.string().min(1),
});

export type UserFormValues = z.infer<typeof userSchema>;
```

### 4.10. i18n – Internationalization

**All new Frontend features must support internationalization.**

The project must use the existing i18n configuration and translation system. Do not introduce another translation library or create a separate translation mechanism.

Requirements:

- Do not hardcode user-facing text directly in components.
- Use the existing translation hooks and utilities, such as `useTranslations` from `next-intl`.
- All new UI text must support both English (`en`) and Vietnamese (`vi`).
- Keep translation keys consistent across both languages.
- Organize translation keys by feature or namespace according to the existing project convention.
- Do not duplicate translation keys unnecessarily.
- Error messages displayed to users must be handled consistently with the existing API error and translation strategy.

Example:

```tsx
'use client';

import { useTranslations } from 'next-intl';

const UserPage = () => {
  const t = useTranslations('index');

  return <h1>{t('title')}</h1>;
};

export default UserPage;
```

Whenever a new translation key is added, update both English and Vietnamese translation files.

### 4.11. Components & React Best Practices

- Prefer reusable, small, and focused components.
- Avoid components that handle too many unrelated responsibilities.
- Keep business logic out of presentational components whenever possible.
- Use Server Components by default in Next.js App Router.
- Add `"use client"` only when client-side interactivity or client-only hooks are required.
- Avoid unnecessarily converting entire pages or layouts into Client Components.
- Use `useMemo` and `useCallback` only when there is a meaningful performance or referential-stability benefit.
- Avoid unnecessary `useEffect` usage for values that can be derived during rendering.
- Use stable and unique keys when rendering lists.
- Avoid deeply nested conditional rendering when a clearer component structure is possible.

### 4.12. UI/UX & Error Handling

Every feature must provide appropriate UI states.

Requirements:

- Loading state.
- Error state.
- Empty state.
- Success feedback.
- Form validation feedback.
- Confirmation dialogs for destructive or important actions.
- Appropriate disabled states for buttons and form controls.
- Responsive layouts for supported screen sizes.

Additional rules:

- Use the existing shared UI components and design system.
- Do not create inconsistent button, input, dialog, or table implementations across features.
- Use the shared toast/error-handling utilities.
- Do not silently swallow API errors.
- Avoid showing raw technical error messages or stack traces to users.
- Do not leave buttons or interactive elements without implemented actions.
- Remove temporary mock data before completing the feature.
- Follow the role-based UI requirements defined in the API Specification.

### 4.13. Environment Variables & Security

- Use environment variables for API URLs and other environment-specific configuration.
- Never commit `.env` files or secrets.
- Do not expose private environment variables through `NEXT_PUBLIC_`.
- Never store passwords, refresh tokens, or other sensitive information in local storage or Zustand without an explicitly reviewed security design.
- Do not trust frontend-provided role information as the sole authorization mechanism.
- Do not expose sensitive backend data in UI components or browser-accessible responses.
- Follow the existing authentication and token-handling implementation.

### 4.14. Frontend Testing & Quality Checklist

Before creating a PR, every Frontend developer must verify:

- [ ] File and folder names follow the agreed conventions.
- [ ] Feature-specific code is inside the correct `features/` directory.
- [ ] Shared components are reused where appropriate.
- [ ] API calls use the shared `axiosClient`.
- [ ] API functions have appropriate TypeScript types.
- [ ] TanStack Query is used correctly for server state.
- [ ] Query keys and cache invalidation are handled correctly.
- [ ] Forms use React Hook Form and Zod where appropriate.
- [ ] English and Vietnamese translations are provided.
- [ ] Loading, error, empty, and success states are implemented.
- [ ] Role-based UI is implemented correctly.
- [ ] No unnecessary `any` types or unsafe type assertions.
- [ ] No unused imports, variables, or components.
- [ ] No TypeScript errors.
- [ ] Lint passes.
- [ ] Production build succeeds.
- [ ] The feature has been tested with the actual Backend API.

### 4.15. Frontend Definition of Done

A Frontend task is considered DONE only when:

1. The page and components follow the agreed UI and project conventions.
2. API integration works with the actual Backend API.
3. Request and response types match the API contract.
4. Forms and client-side validation work correctly.
5. Loading, error, empty, and success states are handled.
6. English and Vietnamese translations are provided.
7. Role-based UI behavior is implemented correctly.
8. No TypeScript or build errors remain.
