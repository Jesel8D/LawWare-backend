# Evaluaciones

El módulo expone el catálogo de versiones publicadas y sus preguntas por las vistas de alumno `v_evaluaciones_publicadas`, `v_preguntas_publicadas` y `v_opciones_publicadas`. La respuesta del alumno nunca incluye `es_correcta`, `respuesta_esperada` ni retroalimentación que revele la solución.

Al finalizar, el backend verifica que se contestaron todas las preguntas y crea el intento, registra las respuestas y lo cierra en una sola transacción. PostgreSQL calcula los puntos con sus triggers. La API no recibe notas del cliente ni guarda borradores intermedios; el frontend presenta una revisión editable y pide confirmación explícita antes de enviar.

El envío requiere configurar `GRADING_DATABASE_URL` con un login PostgreSQL distinto, miembro únicamente de `lawware_grading_service`, en la misma base que `APP_DATABASE_URL`. El rol runtime se comprueba al abrir cada transacción. Si falta esa configuración, los endpoints de envío responden servicio no disponible. El SQL canónico ya contiene las tablas, vistas, restricciones y triggers del módulo; este cambio no modifica ese esquema.

Los endpoints requieren sesión local Better Auth verificada, cuenta activa y permiso `ACADEMIC_READ`. El catálogo debe contener versiones publicadas con preguntas y opciones activas.

El frontend permite responder preguntas, revisar y editar respuestas y confirmar explícitamente el envío. El servidor exige contestar cada pregunta exactamente una vez; el cliente no proporciona puntajes ni recibe claves de respuesta. El intento se crea y finaliza en una transacción, y PostgreSQL calcula el resultado.

El envío solo funciona cuando `GRADING_DATABASE_URL` apunta a un login PostgreSQL separado, miembro únicamente de `lawware_grading_service`, en la misma base que la aplicación. La vista de catálogo y preguntas y el envío dependen de datos y permisos publicados. La integración sigue en fase local: permisos, límites de intentos y contenido requieren aprobación institucional antes de producción.
