# Seguridad y límites actuales

- Better Auth verifica correo y contraseña y administra cookies de sesión HTTP-only. La autenticación local permanece apagada por defecto. Los límites configurados para acceso y alta reducen solicitudes repetidas; no sustituyen controles de infraestructura.
- El alta exige una sesión de prerregistro, decisiones confirmadas cuando aplican y una aceptación firmada del aviso y términos. Backend vuelve a validar esa evidencia antes de crear la identidad. Las cuentas nacen pendientes y requieren activación autorizada.
- La contraseña tiene longitud entre 12 y 128 caracteres. El correo todavía no se verifica: la configuración actual no exige confirmación por email, y no hay flujo de recuperación de contraseña.
- Los BFF limitan las rutas y cookies reenviadas; no confían en roles del cliente ni pasan IP/agente de usuario al backend. Las consultas usan parámetros y los pools técnicos se mantienen separados.
- `app.user_id` y otros GUC son contexto manipulable, no prueba independiente de identidad. Las pruebas de pool y RLS son parciales y no equivalen a una auditoría de infraestructura.

## Límites de uso

La ruta de autorregistro está restringida al laboratorio de desarrollo. La migración v2.2 es candidata y no se ha aplicado a una base persistente autorizada. El aviso disponible en pruebas es sintético. No usar estos controles como aprobación para recopilar datos de personas.

Para uso real aún se requieren: revisión y aprobación institucional del aviso y términos; diseño de verificación/recuperación de correo; base y roles autorizados con TLS, backups y secretos gestionados; activación y soporte operativo; pruebas de concurrencia, aislamiento, retención, registros y respuesta a incidentes. No se ha desplegado ni se ha realizado una auditoría externa.
