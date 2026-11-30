# Validación de Privacy persistente en laboratorio

Fecha: 28 de noviembre de 2026. El recorrido sintético pasó en navegador, Next.js, Express y PostgreSQL local desechable. **No es una aprobación legal ni de producción.** La vinculación y activación continúan deshabilitadas.

## Operaciones

- `GET /api/v1/privacy/notices/current?type=INTEGRAL`: lectura canónica por estado `VIGENTE`; 404 sin aviso. La lectura no prueba que se haya mostrado o aceptado.
- `POST /api/v1/privacy/lab/presentation`: crea una presentación para un secreto aleatorio de prerregistro; repetición de la misma sesión y tipo devuelve el resultado existente; otro tipo produce 409. El secreto se envía solo desde servidor y se almacena en PostgreSQL como hash.
- `GET /api/v1/privacy/lab/session`: comprueba titularidad y plazo provisional de 24 horas; recupera la versión presentada, finalidades y decisiones selladas.
- `POST /api/v1/privacy/lab/decisions`: valida decisiones explícitas, inserta evento y finalidades en una transacción y llama al sellado canónico. Repetición idéntica devuelve confirmación sin duplicar; una distinta devuelve 409. Sin finalidades consentibles no crea un consentimiento ficticio.

El secreto de 32 bytes se mantiene en cookie `HttpOnly`, `SameSite=Lax`, limitada al BFF `/api/lab-registration`; el navegador no necesita conocerlo. La cookie y las operaciones son exclusivamente experimentales en desarrollo. La clave de repetición es la sesión de prerregistro, no una clave arbitraria elegida por el cliente. La serialización usa un bloqueo consultivo por hash de sesión, y la presentación y decisión existentes mantienen sus restricciones canónicas.

`/registro` muestra un aviso sintético, registra su presentación, exige selección explícita y confirma solo tras respuesta exitosa del backend. La recarga recupera las decisiones. `/cuenta/aviso` consulta la versión y finalidades de laboratorio. La bandera de frontend y la configuración backend deben estar activadas; backend exige desarrollo, loopback, base `lawware_backend_test_<12 hex>` y rol técnico Privacy separado. El entorno académico no acepta esta configuración.

## Evidencia de las pruebas

El script `tests/compatibilidad/privacy-persistencia.mjs` creó dos bases y logins de prueba de nombres aleatorios en el clúster local validado; instaló el SQL canónico sin modificarlo. En la primera base se probaron aviso vigente, no vigente, tres finalidades sintéticas, presentación, reintentos concurrentes, aceptación y rechazo, incompletas, duplicadas, conflicto, rollback inyectado después de escrituras, recuperación, sello y aviso sin finalidades consentibles. Se comprobaron directamente los conteos de presentaciones, eventos y decisiones, y que el hash de evidencia estaba presente.

También se ejecutó el recorrido de navegador usando una copia local aislada de frontend: `/cuenta/aviso`, `/registro`, dos decisiones explícitas, confirmación y recarga. Se comprobó en PostgreSQL un incremento de una presentación y un consentimiento. Las pruebas no usaron Auth0 real ni datos personales.

La propuesta 04 original se instaló únicamente en la segunda base. El ensayo creó evidencia sellada antes de instalarla, comparó hashes de filas antes y después, y probó reintentos idénticos, conflicto de carga y rollback. La comparación de solicitudes y serialización fueron implementadas por el ensayo, **no por la tabla 04 por sí sola**. La propuesta sigue sin aprobación y la implementación actual usa las restricciones canónicas y la sesión, no la tabla 04.

Las dos bases y los tres roles técnicos creados por cada ejecución se eliminaron después de comprobar sus nombres; una consulta posterior confirmó cero recursos de prueba restantes con esos prefijos. El laboratorio académico sigue con dos cuentas vinculadas, sus permisos, un módulo, una lección, un avance completado y otro en progreso.

## Pruebas y límites

Backend: typecheck, lint, build y 37 pruebas pasaron; la suite general omitió 20 pruebas PostgreSQL. En el laboratorio desechable se ejecutaron adicionalmente **dos de esas 20** (`resolves Auth0 subjects` y `runs authenticated HTTP requests`), con emisor simulado; las otras 18 no se declararon aprobadas. Frontend: typecheck, lint, build y 22 pruebas unitarias pasaron, además de la prueba de navegador integrada.

El rechazo por expiración se probó con un pool simulado; **no se esperaron 24 horas ni se comprobó expiración temporal real en PostgreSQL**. No se ha probado un segundo proceso de backend ni una infraestructura distribuida, ni recuperación si la cookie se pierde antes de ser recibida. El identificador público no acredita titularidad. No se habilitó vinculación Auth0, activación automática, registro público real ni texto legal aprobado. `app.user_id`, revisión de RLS, aislamiento y auditoría externa siguen con observaciones.

## Reproducción automatizada

Desde `LawWare-backend`, con PostgreSQL 17 local ya iniciado y las dependencias instaladas:

```powershell
npm.cmd run build
node tests/compatibilidad/privacy-persistencia.mjs
```

Para incluir navegador sin afectar el servidor frontend existente, se usó una copia local aislada del frontend, sin `.env.local`, con dependencias instaladas y `playwright.privacy.config.ts`. Indicando su ruta y Chrome local:

```powershell
$env:PLAYWRIGHT_CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PRIVACY_FRONTEND_SNAPSHOT = '<ruta-de-la-copia-aislada-del-frontend>'
node tests/compatibilidad/privacy-persistencia.mjs
```

El script comprueba el clúster, crea bases temporales y las elimina al acabar. El modo de navegador utiliza los puertos 3220 y 3221 y requiere que estén libres. La copia de esta ejecución permanece en `_local/temporary`, fuera de Git; no se eliminaron los respaldos ni el laboratorio académico. No se deja un laboratorio manual Privacy en marcha tras las pruebas.

## Inventario de esta fase

Backend: `src/modules/privacy/infrastructure/preregistration.ts`, `src/app.ts`, `tests/compatibilidad/privacy-persistencia.mjs`, `tests/unit/preregistration-expiry.test.ts` y este informe. Frontend: `src/app/api/lab-registration/route.ts`, `src/features/privacy/lab-registration.tsx`, `src/app/registro/page.tsx`, `src/lib/api/backend.ts`, `src/lib/api/vertical.ts`, `playwright.privacy.config.ts`, `tests/e2e/privacy-lab.spec.ts` y `tests/unit/lab-registration.test.tsx`. Se conservaron cambios previos. SQL canónico, candidata 03 y propuesta 04 original permanecen intactos. Sin commits, push, merge o despliegues.
