-- PROPUESTA NO APROBADA Y NO VALIDADA. NO APLICAR A BASES PERSISTENTES.
-- El registro idempotente debe insertarse en la MISMA transacción que la
-- presentación o decisión y comprobar titularidad mediante secreto de sesión.
-- Solo se guardan hashes de solicitud, nunca el token de prerregistro.
-- No modifica la regla de vigencia ni representa consentimiento vacío.
BEGIN;
CREATE TABLE lawware.operacion_privacidad_laboratorio (
  id_operacion uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('PRESENTACION', 'DECISION')),
  hash_sesion char(64) NOT NULL CHECK (hash_sesion ~ '^[0-9a-f]{64}$'),
  hash_peticion char(64) NOT NULL CHECK (hash_peticion ~ '^[0-9a-f]{64}$'),
  id_presentacion uuid NOT NULL REFERENCES lawware.aviso_presentacion(id_presentacion) ON DELETE RESTRICT,
  id_consentimiento uuid REFERENCES lawware.consentimiento(id_consentimiento) ON DELETE RESTRICT,
  creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tipo, id_operacion),
  CHECK ((tipo = 'PRESENTACION' AND id_consentimiento IS NULL) OR
         (tipo = 'DECISION' AND id_consentimiento IS NOT NULL))
);
REVOKE ALL ON lawware.operacion_privacidad_laboratorio FROM PUBLIC;
GRANT SELECT, INSERT ON lawware.operacion_privacidad_laboratorio TO lawware_privacy_service;
COMMIT;

-- Por decidir antes de usar: autorización de lectura/escritura por titular,
-- serialización concurrente, política de expiración, comparación de hashes,
-- protección contra operaciones huérfanas, versionado y regresión del catálogo.
