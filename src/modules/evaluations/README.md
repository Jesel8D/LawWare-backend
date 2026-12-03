# Evaluaciones

El módulo expone el catálogo de versiones publicadas y sus preguntas por las vistas de alumno `v_evaluaciones_publicadas`, `v_preguntas_publicadas` y `v_opciones_publicadas`. La respuesta del alumno nunca incluye `es_correcta`, `respuesta_esperada` ni retroalimentación que revele la solución.

Al finalizar, el backend verifica que se contestaron todas las preguntas y crea el intento, registra las respuestas y lo cierra en una sola transacción. PostgreSQL calcula los puntos con sus triggers. La API no recibe notas del cliente ni guarda borradores intermedios; el frontend presenta una revisión editable y pide confirmación explícita antes de enviar.

El envío requiere configurar `GRADING_DATABASE_URL` con un login PostgreSQL distinto, miembro únicamente de `lawware_grading_service`, en la misma base que `APP_DATABASE_URL`. El rol runtime se comprueba al abrir cada transacción. Si falta esa configuración, los endpoints de envío responden servicio no disponible. El SQL canónico ya contiene las tablas, vistas, restricciones y triggers del módulo; este cambio no modifica ese esquema.

Los endpoints requieren identidad Auth0 verificada y permiso `ACADEMIC_READ`. Para mostrar evaluaciones, el catálogo debe contener versiones publicadas con preguntas y opciones activas.
