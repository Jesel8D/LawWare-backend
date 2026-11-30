-- Propuesta local independiente de 04. Requiere v2.1 y candidata 03.
-- Solo permite consultar los permisos del usuario contextual desde el rol editorial.
-- No asigna permisos de aplicación ni roles a usuarios; pendiente de revisión.
BEGIN;
GRANT EXECUTE ON FUNCTION lawware.fn_permisos_propios() TO lawware_editor_service;
-- El laboratorio no implementa borrado ni edición de dilemas o evaluaciones.
REVOKE DELETE ON lawware.modulo,lawware.leccion,lawware.leccion_version FROM lawware_editor_service;
REVOKE SELECT,INSERT,UPDATE,DELETE ON lawware.dilema,lawware.dilema_version,lawware.personaje,lawware.dilema_version_personaje,lawware.nodo_dilema,lawware.opcion_decision,lawware.evaluacion,lawware.evaluacion_version,lawware.pregunta,lawware.opcion_pregunta FROM lawware_editor_service;
COMMIT;
