# Inventario local para revisión

Estado acumulado al finalizar esta fase. No implica staging ni aprobación de publicación.

## LawWare-backend

```text
## feat/backend-foundation-auth...origin/feat/backend-foundation-auth
 M .env.example
 M docs/api/ENDPOINTS.md
 M src/app.ts
 M src/config/env.ts
 M src/infrastructure/database/pool.ts
 M src/modules/privacy/infrastructure/notices.ts
 M src/modules/users/README.md
 M src/server.ts
 M tests/security/auth.test.ts
?? docs/audit/AVANCE_PRIVACIDAD_PRERREGISTRO.md
?? docs/audit/AVANCE_USUARIOS_PRIVACIDAD.md
?? docs/audit/CONSOLIDACION_ACADEMICA_LOCAL.md
?? docs/audit/INVENTARIO_CONSOLIDACION_GIT.md
?? docs/audit/REGISTRO_INTEGRADO_LAB.md
?? docs/audit/VALIDACION_PRIVACY_PERSISTENTE.md
?? docs/development/GUIA_REGISTRO_INTEGRADO_LAB.md
?? docs/development/INICIO_LABORATORIOS.md
?? docs/proposals/04_privacidad_prerregistro_PROPUESTA.sql
?? scripts/activate-integrated-user.mjs
?? scripts/catalogo-provisional.mjs
?? scripts/init-integrated-registration.mjs
?? scripts/lib/activate-integrated-user.mjs
?? scripts/load-approved-academic-catalog.mjs
?? scripts/start-local-lab.ps1
?? src/modules/privacy/application/validate-decisions.ts
?? src/modules/privacy/infrastructure/preregistration.ts
?? src/modules/users/infrastructure/profile-repository.ts
?? tests/compatibilidad/privacy-persistencia.mjs
?? tests/unit/preregistration-expiry.test.ts
?? tests/unit/privacy-decisions.test.ts
?? tests/unit/privacy-notice.test.ts
```

## LawWare-frontend

```text
## feat/frontend-foundation-onboarding...origin/feat/frontend-foundation-onboarding
 M .env.example
 M src/app/cuenta/aviso/page.tsx
 M src/app/globals.css
 M src/app/registro/page.tsx
 M src/features/academic/real-workspace.tsx
 M src/features/privacy/real-notice.tsx
 M src/lib/api/backend.ts
 M src/lib/api/vertical.ts
?? playwright.local-view.config.ts
?? playwright.privacy.config.ts
?? src/app/api/lab-notice/route.ts
?? src/app/api/lab-registration/route.ts
?? src/app/api/profile/route.ts
?? src/features/account/own-profile.tsx
?? src/features/privacy/lab-registration.tsx
?? tests/e2e/academic-summary.spec.ts
?? tests/e2e/privacy-lab.spec.ts
?? tests/unit/academic-summary.test.tsx
?? tests/unit/lab-registration.test.tsx
?? tests/unit/own-profile.test.tsx
```

## LawWare-database

```text
## main...origin/main
```

## LawWare-context

```text
## main...origin/main
```
