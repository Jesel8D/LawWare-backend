# Arquitectura del backend

LawWare usa un monolito modular con Node.js, TypeScript, Express y PostgreSQL. HTTP y middleware están en `src/app.ts`; autenticación, privacidad, usuarios, permisos, aprendizaje, evaluación, dilemas y administración se organizan por módulo. Los repositorios hermanos describen por separado el frontend, esquema y decisiones.

## Autenticación local actual

1. Better Auth está montado en `/api/v1/authentication/*`. `LAWWARE_LOCAL_AUTH_ENABLED` vale `0` por defecto; al habilitarlo, la instancia requiere secreto, URL base y pool dedicado de identidad.
2. La sesión se entrega como cookie HTTP-only. Backend resuelve el UUID interno desde esa sesión y consulta el estado de cuenta; no acepta UUID, correo o rol de una petición como prueba de identidad.
3. El registro está limitado al laboratorio de desarrollo. Antes de crear la identidad, backend requiere una sesión de prerregistro válida, decisiones confirmadas y aceptación firmada del aviso y términos.
4. Las cuentas nuevas quedan en `PENDIENTE_REGISTRO`; el acceso académico exige activación autorizada y capacidades confirmadas en servidor.

Better Auth requiere la migración candidata `v2.2` y un aviso vigente. El aviso `0-lab` empleado en pruebas es sintético. No se verifica propiedad del correo ni se configura recuperación de contraseña.

## Datos y operaciones

`AUTH_DATABASE_URL`, `APP_DATABASE_URL`, `PROGRESS_DATABASE_URL`, `GRADING_DATABASE_URL` y los pools administrativos separan privilegios. Cada transacción usa una sola conexión y fija el contexto de usuario de forma transaccional. `app.user_id` es un GUC manipulable; la identidad fuerte viene de la sesión ya verificada, no de ese valor por sí solo.

Los módulos académicos, de privacidad, evaluación, dilemas y administración tienen operaciones implementadas, pero requieren sus servicios y datos PostgreSQL. La interfaz no puede conceder permisos. Los resultados locales prueban escenarios aislados y no cubren exhaustivamente RLS, infraestructura administrada o recuperación ante incidentes.

## Uso real

No hay una base PostgreSQL ni backend activos en el espacio de trabajo actual. La migración de autenticación no está desplegada; el autorregistro en producción no está habilitado; faltan aviso institucional aprobado, verificación de correo, política operativa de activación y despliegue. Por tanto, el código actual no debe usarse para inscribir personas reales.

Consulte [variables](../development/PRUEBAS.md), [endpoints](../api/ENDPOINTS.md), [informe de autenticación local](../../../LawWare-context/reports/AUTENTICACION_LOCAL_2026-12-02.md) y [repositorio SQL](https://github.com/Jesel8D/LawWare-database).
