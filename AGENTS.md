# Instrucciones de backend

- Este repositorio implementa módulos experimentales de Auth, Academic, Privacy, administración y dilemas. Distinguir pruebas unitarias, emisores simulados, recorridos locales con Auth0 real y cualquier aprobación de producción.
- Mantener roles técnicos separados del migrador; validar identidad y autorización en backend, parametrizar SQL y usar contexto transaccional por conexión.
- Tratar `app.user_id` y otros GUC como contexto manipulable, no como identidad fuerte; probar reutilización, rollback y aislamiento del pool antes de aprobar la integración.
- Registrar operaciones fallidas fuera de la transacción revertida; excluir tokens, secretos y datos personales innecesarios.
- No usar producción ni Render en pruebas locales y no realizar push ni fusiones sin autorización explícita.
- Mantener el monolito modular: transporte HTTP, casos de uso, dominio y adaptadores solo cuando aporten una responsabilidad real. No añadir módulos ficticios o dependencias circulares.
- El SDK oficial valida access tokens; no sustituirlo por criptografía artesanal ni aceptar identidad de body, query o headers. No asociar cuentas por correo. El autorregistro académico local, cuando se habilite expresamente, puede activar solo con el rol académico mínimo mediante la función propuesta 09; alta y activación administrativas siguen bajo control y privilegios verificados.
- Mantener separados los pools de Auth y aplicación; usar `withTransaction` con una sola conexión y contexto por transacción. Nunca exponer SQL arbitrario ni usar el owner/migrador para peticiones.
- No cambiar los scripts canónicos del esquema v2.1; registrar extensiones candidatas como propuestas locales con pruebas reversibles. Actualizar repositorios hermanos únicamente cuando el usuario autorice expresamente cambios coordinados como en esta fase.
- El usuario informó un recorrido funcional con Auth0 real y PostgreSQL confirmó el avance; distinguir esa evidencia de la validación directa del token, de pruebas de aislamiento completo del pool y de cualquier aprobación de producción.
