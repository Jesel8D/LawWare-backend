-- Independiente de 07: amplía únicamente la edición de dilemas en laboratorio.
-- Requiere esquema v2.1 y propuesta 05; no otorga permisos a cuentas.
BEGIN;
GRANT SELECT,INSERT,UPDATE ON lawware.dilema,lawware.dilema_version,lawware.nodo_dilema,lawware.opcion_decision TO lawware_editor_service;
COMMIT;
