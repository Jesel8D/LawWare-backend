# Endpoints de esta etapa

## `GET /health`

Devuelve `200` con `{"status":"ok"}` si el proceso HTTP responde. No comprueba conectividad con PostgreSQL o Auth0 y no es una prueba de disponibilidad de esos servicios.

## `GET /api/v1/auth/me`

Recibe `Authorization: Bearer <access_token>`. La audiencia debe ser la API de LawWare y distinta del client ID. Tras verificar el token y resolver un usuario `ACTIVO`, responde `200` con `{"id_usuario":"<uuid>","estado":"ACTIVO"}` y `Cache-Control: no-store`. No usa identificadores enviados en body, query o headers.

| Estado | Significado |
|---|---|
| 401 | Token ausente, malformado o no verificable. Esta versión también devuelve 401 si falla la obtención de claves del proveedor; no distingue todavía esa indisponibilidad. |
| 403 | Token verificado pero usuario interno inexistente o no activo. |
| 503 | Auth no configurado o repositorio interno no configurado después de verificar el token. |
| 500 | Error interno o de PostgreSQL; no incluye detalles, credenciales ni tokens. |

Errores usan `{"error":"<codigo>","requestId":"<uuid>"}`. Se genera `X-Request-Id` en servidor y se ignora el header del cliente. Los cuerpos JSON se limitan a 32 KiB. CORS permite únicamente orígenes configurados; no reemplaza autenticación ni autorización.

## Vertical académico experimental

Los endpoints académicos requieren token y cuenta activa y pools técnicos separados. Se probaron en PostgreSQL desechable con emisor simulado y el [borrador SQL 02](../proposals/02_vertical_academico_BORRADOR.sql). La [candidata académica 03](../proposals/03_vertical_academico_REVISION.sql) conserva la vista canónica y crea una vista académica independiente; el usuario informó un recorrido académico con Auth0 real usando esa candidata en laboratorio, sin captura directa del token o del bootstrap 200. El backend admite ambas variantes durante el laboratorio; ninguna está aprobada para bases persistentes. Privacy está disponible exclusivamente en laboratorio desechable configurado, como se describe abajo.

| Método y ruta | Permiso experimental | Resultado |
|---|---|---|
| `GET /api/v1/auth/capabilities` | Usuario activo | Roles activos y capacidades reconocidas; sin permisos desconocidos. |
| `GET /api/v1/academic/modules` | `ACADEMIC_READ` | `{items}` de módulos publicados. |
| `GET /api/v1/academic/modules/:id/lessons` | `ACADEMIC_READ` | `{items}` de lecciones publicadas del módulo. |
| `GET /api/v1/academic/lessons/:id` | `ACADEMIC_READ` | Contenido de versión publicada. |
| `GET /api/v1/academic/progress` | `ACADEMIC_READ` | `{items}` de avance propio en versiones publicadas. |
| `POST /api/v1/academic/lessons/:id/progress` | `ACADEMIC_READ` y `ACADEMIC_PROGRESS` | Cuerpo estricto `{estado: "EN_PROGRESO" | "COMPLETADA"}`; respuesta confirmada por PostgreSQL. No acepta UUID de usuario. |
| `GET /api/v1/privacy/notices/current?type=INTEGRAL` | Sin sesión, solo laboratorio habilitado | Consulta aviso sintético por estado canónico; 404 si falta, 503 fuera del laboratorio. No registra presentación ni consentimiento. |

En laboratorio desechable están disponibles `POST /api/v1/privacy/lab/presentation`, `GET /api/v1/privacy/lab/session` y `POST /api/v1/privacy/lab/decisions`. Requieren el secreto de prerregistro que conserva el BFF en una cookie HttpOnly; no reciben identidad de usuario. Las decisiones se sellan transaccionalmente y una repetición incompatible produce 409. Fuera del laboratorio responden 503. Véase [validación Privacy](../audit/VALIDACION_PRIVACY_PERSISTENTE.md).

`POST /api/v1/privacy/lab/link` requiere access token verificado y el cuerpo estricto `{"acepta_legal":true}`. El BFF solo envía ese campo después de comprobar una aceptación firmada, ligada a la sesión de prerregistro y a las versiones del aviso y de los términos. El backend rechaza la solicitud si falta la aceptación explícita; usa exclusivamente el sujeto verificado, vincula la evidencia canónica y aplica las reglas de activación local. La aceptación de términos es temporal y no se guarda como evidencia permanente en la base de datos. `GET /api/v1/privacy/lab/account` requiere token verificado y devuelve solo el estado interno o `NO_VINCULADA`, incluso si la cuenta no está activa. No sustituye el control de cuenta activa de las rutas académicas. La activación se realiza por un operador local, fuera de HTTP. [Guía de laboratorio](../development/GUIA_REGISTRO_INTEGRADO_LAB.md).

No existe aprobación de las denominaciones de permisos, de Auth0 real ni del contenido legal. El código bloquea una lección publicada durante la transacción de avance para serializar su retirada; el caso de revocación concurrente de permisos necesita revisión adicional.
## Administración académica de laboratorio

El [vertical experimental](../audit/ADMINISTRACION_ACADEMICA_LAB.md) está habilitado exclusivamente en una base local administrativa independiente. Las operaciones requieren JWT validado, usuario activo y una capacidad concreta comprobada con la función de permisos propios dentro de la transacción editorial. Las capacidades provisionales son `ADMIN_CONTENT_READ`, `ADMIN_MODULE_CREATE`, `ADMIN_MODULE_EDIT`, `ADMIN_LESSON_CREATE`, `ADMIN_LESSON_EDIT` y `ADMIN_CONTENT_PUBLISH`.

Rutas: `GET/POST /api/v1/admin/modules`; `GET/PATCH /api/v1/admin/modules/:id`; `GET/POST /api/v1/admin/modules/:id/lessons`; `PATCH /api/v1/admin/lessons/:id`; `POST /api/v1/admin/lessons/:id/publish`; y `POST /api/v1/admin/modules/:id/publish`. Creación devuelve 201; el resto devuelve 200 al confirmar. Las entradas inválidas devuelven 400, autenticación y autorización 401/403, conflictos 409 y servicio no configurado 503. El módulo se crea en BORRADOR; las versiones publicadas no se editan. Publicar un módulo requiere una lección publicada, como regla provisional del laboratorio. Los reintentos tras pérdida de respuesta no tienen clave idempotente.

`GET /api/v1/admin/session-state` requiere token validado y laboratorio administrativo activo; devuelve solo el estado de la cuenta interna asociada o `NO_VINCULADA`, sin revelar el sujeto o identificador interno. No permite operaciones editoriales.
## Usuarios y dilemas de laboratorio

`GET /api/v1/admin/users` admite `page`, `search` y `estado`; devuelve hasta 20 cuentas y `hasMore`. `GET /api/v1/admin/users/summary` devuelve conteos de estados. `GET /api/v1/admin/users/:id` consulta detalle limitado y `GET /api/v1/admin/users/:id/roles` consulta roles y permisos; `POST /api/v1/admin/users/:id/activate` exige `{confirmar:true}` y solo activa fixtures elegibles. Requieren respectivamente `ADMIN_USERS_READ`, `ADMIN_ROLES_READ` o `ADMIN_USERS_ACTIVATE`.

`GET/POST /api/v1/admin/dilemmas`, `GET/PATCH /api/v1/admin/dilemmas/:id` y `POST /api/v1/admin/dilemmas/:id/publish` requieren capacidades separadas `ADMIN_DILEMMA_READ`, `ADMIN_DILEMMA_CREATE`, `ADMIN_DILEMMA_EDIT` y `ADMIN_DILEMMA_PUBLISH`. La edición admite únicamente grafos simples en borrador; no altera versiones publicadas.

El estudiante utiliza `GET /api/v1/dilemmas`, `POST /api/v1/dilemmas/:id/start`, `GET /api/v1/dilemmas/sessions/:id` y `POST /api/v1/dilemmas/sessions/:id/decisions` con `{opcion,secuencia}`. Exigen `DILEMMA_READ` y, para iniciar y decidir, `DILEMMA_RESPOND`. Las funciones devuelven únicamente la rama actual y guardan la decisión en el modelo canónico; una repetición idéntica es idempotente y una distinta en la misma secuencia produce 409. Véase [evidencia y límites](../audit/USUARIOS_DILEMAS_LAB.md).
