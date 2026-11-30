# Inventario local previo a staging

Cambios acumulados: revisar contenido completo antes de preparar commits.

## LawWare-backend

```text
## feat/backend-foundation-auth...origin/feat/backend-foundation-auth
 M .env.example
 M docs/api/ENDPOINTS.md
 M src/app.ts
 M src/config/env.ts
 M src/infrastructure/database/pool.ts
 M src/middleware/error-handler.ts
 M src/modules/authorization/application/capabilities.ts
 M src/modules/privacy/infrastructure/notices.ts
 M src/modules/users/README.md
 M src/server.ts
 M tests/integration/vertical.test.ts
 M tests/security/auth.test.ts
?? docs/audit/ADMINISTRACION_ACADEMICA_LAB.md
?? docs/audit/AVANCE_PRIVACIDAD_PRERREGISTRO.md
?? docs/audit/AVANCE_USUARIOS_PRIVACIDAD.md
?? docs/audit/CONSOLIDACION_ACADEMICA_LOCAL.md
?? docs/audit/INVENTARIO_ADMINISTRACION_GIT.md
?? docs/audit/INVENTARIO_CONSOLIDACION_GIT.md
?? docs/audit/INVENTARIO_USUARIOS_DILEMAS_GIT.md
?? docs/audit/REGISTRO_INTEGRADO_LAB.md
?? docs/audit/USUARIOS_DILEMAS_LAB.md
?? docs/audit/VALIDACION_PRIVACY_PERSISTENTE.md
?? docs/development/GUIA_ADMINISTRACION_LAB.md
?? docs/development/GUIA_REGISTRO_INTEGRADO_LAB.md
?? docs/development/GUIA_USUARIOS_DILEMAS_LAB.md
?? docs/development/INICIO_LABORATORIOS.md
?? docs/proposals/04_privacidad_prerregistro_PROPUESTA.sql
?? docs/proposals/05_administracion_academica_PROPUESTA.sql
?? docs/proposals/06_admin_usuarios_PROPUESTA.sql
?? docs/proposals/07_dilemas_recorrido_PROPUESTA.sql
?? docs/proposals/08_dilemas_editor_PROPUESTA.sql
?? scripts/activate-integrated-user.mjs
?? scripts/cargar-dilemas-lab.mjs
?? scripts/catalogo-provisional.mjs
?? scripts/enable-operator-dilemmas-lab.mjs
?? scripts/fixtures/dilemas-provisionales.mjs
?? scripts/init-integrated-registration.mjs
?? scripts/lib/activate-integrated-user.mjs
?? scripts/link-admin-lab.mjs
?? scripts/link-existing-operator-extended.mjs
?? scripts/load-approved-academic-catalog.mjs
?? scripts/seed-usuario-pendiente-lab.mjs
?? scripts/start-local-lab.ps1
?? src/modules/administration/academic.ts
?? src/modules/administration/dilemmas.ts
?? src/modules/administration/users.ts
?? src/modules/privacy/application/validate-decisions.ts
?? src/modules/privacy/infrastructure/preregistration.ts
?? src/modules/users/infrastructure/profile-repository.ts
?? tests/compatibilidad/admin-funcional.mjs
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
?? src/app/administracion/dilemas/page.tsx
?? src/app/administracion/page.tsx
?? src/app/administracion/usuarios/page.tsx
?? src/app/api/admin/[...segments]/route.ts
?? src/app/api/dilemmas/[[...segments]]/route.ts
?? src/app/api/lab-notice/route.ts
?? src/app/api/lab-registration/route.ts
?? src/app/api/profile/route.ts
?? src/app/dilemas/page.tsx
?? src/features/account/own-profile.tsx
?? src/features/administration/admin-workspace.tsx
?? src/features/administration/dilemmas-editor.tsx
?? src/features/administration/users-workspace.tsx
?? src/features/dilemmas/dilemmas-workspace.tsx
?? src/features/privacy/lab-registration.tsx
?? tests/e2e/academic-summary.spec.ts
?? tests/e2e/admin-workspace.spec.ts
?? tests/e2e/privacy-lab.spec.ts
?? tests/e2e/users-dilemmas.spec.ts
?? tests/unit/academic-summary.test.tsx
?? tests/unit/admin-workspace.test.tsx
?? tests/unit/dilemmas-editor.test.tsx
?? tests/unit/lab-registration.test.tsx
?? tests/unit/own-profile.test.tsx
?? tests/unit/users-dilemmas.test.tsx
```

## LawWare-database

```text
## main...origin/main
```

## LawWare-context

```text
## main...origin/main
```

Agrupación sugerida: fundación y Auth; académico; usuarios y perfil; Privacy y prerregistro; editor académico y propuesta 05; administración de usuarios y propuesta 06; dilemas de estudiante y propuesta 07; editor de dilemas y propuesta 08; pruebas y guías. Frontend: BFF y perfil; registro; académico; panel; usuarios; dilemas. Revisar dependencias cruzadas antes de separar commits. Los .env están ignorados; scripts contienen configuraciones generadas de laboratorio, no copiar credenciales ni datos del clúster.
