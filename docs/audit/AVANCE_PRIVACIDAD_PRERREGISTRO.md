# Avance de Privacy y prerregistro

Fecha: 28 de noviembre de 2026. **El recorrido persistente aún no funciona.** No se registraron presentaciones ni decisiones en esta fase.

Actualización posterior: este documento conserva el estado histórico de la fase anterior. El recorrido sintético persistente se implementó y probó después en bases desechables; véase [validación Privacy persistente](VALIDACION_PRIVACY_PERSISTENTE.md).

Se inició el clúster local existente sin recrearlo. Una consulta de catálogo y conteos confirmó dos cuentas activas vinculadas, sus permisos académicos, un módulo y una lección publicados, un avance completado y otro en progreso. No se imprimieron identificadores de identidad. La base existente no contiene avisos vigentes. El usuario recibió instrucciones para comprobar el perfil real, pero el resultado no se ha recibido.

## Lectura experimental

El endpoint `GET /api/v1/privacy/notices/current?type=INTEGRAL` consulta el esquema canónico mediante un pool exclusivo con rol `lawware_privacy_service`. Solo se habilita con `LAWWARE_PRIVACY_LAB=1`, `NODE_ENV=development`, backend en loopback y una URL PostgreSQL de `127.0.0.1:55439` cuya base coincida con `lawware_backend_test_<12 hex>`. La comprobación del rol técnico rechaza identidades privilegiadas o compartidas. La consulta usa exclusivamente `estado='VIGENTE'`, como el trigger canónico, sin añadir filtro temporal o de estado de finalidad. Esto difiere del borrador 02 y sigue sujeto a revisión. Si falta la configuración devuelve 503; si no hay aviso, 404.

El frontend incluye `/api/lab-notice` y consulta desde `/cuenta/aviso`; requiere `LAWWARE_PRIVACY_LAB=1` en Next.js de desarrollo y muestra el contenido como sintético. No registra presentación ni consentimiento. El modo demo sigue separado. Una consulta directa de solo lectura mediante el rol Privacy de pruebas ya existente confirmó el 404 contra PostgreSQL real del laboratorio, que no contiene aviso vigente; no se ha probado un aviso real ni se ha habilitado el endpoint sobre esa base.

Para una prueba futura deben usarse una base desechable sintética y una identidad técnica Privacy separada, no el laboratorio persistente. Configurar su URL exclusivamente en el entorno privado del backend, activar la bandera en ambos procesos y reiniciarlos; abrir `/cuenta/aviso`. No imprimir URLs ni secretos. La creación de base, roles y fixtures temporales fue consultada al usuario y está pendiente de respuesta.

## Persistencia pendiente

`aviso_presentacion` obliga a secreto de prerregistro y IP; `consentimiento` y `consentimiento_finalidad` requieren transacción y sellado canónico. El índice único por sesión y el índice único de decisión por presentación evitan algunos duplicados, pero no resuelven por sí solos el conflicto entre una misma clave de operación y cargas distintas, ni la recuperación segura de la respuesta. Se preparó [04_privacidad_prerregistro_PROPUESTA.sql](../proposals/04_privacidad_prerregistro_PROPUESTA.sql), aún sin validar ni aplicar. Requiere definir control de titularidad, serialización, expiración y protección contra filas huérfanas. Para cero finalidades consentibles, el sellado canónico exige al menos una; la presentación debe quedar separada sin inventar una decisión.

No se implementaron inicio de prerregistro, presentación persistente, decisiones persistentes, recuperación, vinculación o activación. La vinculación debe usar identidad Auth0 verificada y secreto de sesión, sin correo ni activación automática. No hay nueva evidencia de persistencia Privacy ni se ha cumplido el criterio de aceptación.

## Pruebas y cambios

Backend: typecheck, lint, build y 36 pruebas aprobadas; 20 de PostgreSQL omitidas. Frontend: typecheck, lint, build y 21 pruebas aprobadas. La lectura de avisos se probó con dobles, incluyendo bloqueo de configuración fuera de laboratorio, y con el rol Privacy existente en PostgreSQL para el caso 404. No se ejecutaron las 20 pruebas PostgreSQL ni el recorrido real con aviso o perfil. Los archivos SQL canónicos y la candidata 03 no se modificaron.

Cambios de esta fase: backend `.env.example`, `src/app.ts`, `src/config/env.ts`, `src/server.ts`, `src/infrastructure/database/pool.ts`, `src/modules/privacy/infrastructure/notices.ts`, `tests/unit/privacy-notice.test.ts`, `docs/proposals/04_privacidad_prerregistro_PROPUESTA.sql` y este informe; frontend `.env.example`, `src/lib/api/backend.ts`, `src/app/api/lab-notice/route.ts`, `src/features/privacy/real-notice.tsx` y `src/app/cuenta/aviso/page.tsx`. Se preservaron los cambios de perfil preexistentes.
