-- Complemento exclusivo para el laboratorio local con identidad por contraseña.
-- Requiere v2.1, propuesta 06 y migración candidata v2.2 de LawWare-database.
-- No es política institucional ni se debe aplicar en producción.
BEGIN;

CREATE OR REPLACE FUNCTION lawware.fn_admin_usuarios_vinculo(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM lawware.aviso_presentacion p
    JOIN lawware.aceptacion_legal a ON a.id_presentacion=p.id_presentacion AND a.id_usuario=p.id_usuario
    WHERE p.id_usuario=p_id
  )
$fn$;
ALTER FUNCTION lawware.fn_admin_usuarios_vinculo(uuid) OWNER TO lawware_migrador;
REVOKE ALL ON FUNCTION lawware.fn_admin_usuarios_vinculo(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_admin_usuarios_vinculo(uuid) TO lawware_admin_service;

CREATE OR REPLACE FUNCTION lawware.fn_admin_activar_cuenta_local(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp AS $fn$
DECLARE v_role uuid; v_codes text[]; v_active boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='ADMIN_USERS_ACTIVATE')
     OR p_id=lawware.fn_app_user_id() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM lawware.usuario u
  WHERE u.id_usuario=p_id AND u.estado='PENDIENTE_REGISTRO' AND u.auth_local
    AND EXISTS (SELECT 1 FROM lawware.aviso_presentacion p JOIN lawware.aceptacion_legal a
      ON a.id_presentacion=p.id_presentacion AND a.id_usuario=p.id_usuario WHERE p.id_usuario=u.id_usuario)
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ELIGIBLE' USING ERRCODE='P0001'; END IF;
  IF EXISTS (
    SELECT 1 FROM lawware.aviso_presentacion p
    JOIN lawware.aviso_finalidad af USING(id_aviso)
    WHERE p.id_usuario=p_id AND af.requiere_consentimiento
      AND NOT EXISTS (
        SELECT 1 FROM lawware.consentimiento c
        JOIN lawware.consentimiento_finalidad cf USING(id_consentimiento,id_aviso)
        WHERE c.id_presentacion=p.id_presentacion AND c.id_usuario=p_id AND c.tipo_evento='DECISION'
          AND c.hash_evidencia IS NOT NULL
          AND lower(btrim(c.hash_evidencia))=lawware.fn_hash_evidencia_calculado(c.id_consentimiento)
          AND cf.id_finalidad=af.id_finalidad
      )
  ) THEN RAISE EXCEPTION 'MISSING_EVIDENCE' USING ERRCODE='P0001'; END IF;
  SELECT r.id_rol,array_agg(p.codigo ORDER BY p.codigo),bool_and(p.estado='ACTIVO')
    INTO v_role,v_codes,v_active
  FROM lawware.rol r JOIN lawware.rol_permiso rp USING(id_rol)
  JOIN lawware.permiso p USING(id_permiso)
  WHERE r.codigo='ACADEMICO_PRUEBA' AND r.estado='ACTIVO' GROUP BY r.id_rol;
  IF v_role IS NULL OR NOT v_active OR v_codes<>ARRAY['ACADEMIC_PROGRESS','ACADEMIC_READ']::text[] THEN
    RAISE EXCEPTION 'INVALID_ROLE' USING ERRCODE='P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM lawware.usuario_rol WHERE id_usuario=p_id AND estado='ACTIVO') THEN
    RAISE EXCEPTION 'ROLE_CONFLICT' USING ERRCODE='P0001';
  END IF;
  UPDATE lawware.usuario SET estado='ACTIVO',fecha_activacion=clock_timestamp()
    WHERE id_usuario=p_id AND estado='PENDIENTE_REGISTRO';
  INSERT INTO lawware.usuario_rol(id_usuario,id_rol,asignado_por)
    VALUES(p_id,v_role,lawware.fn_app_user_id());
END $fn$;
ALTER FUNCTION lawware.fn_admin_activar_cuenta_local(uuid) OWNER TO lawware_migrador;
REVOKE ALL ON FUNCTION lawware.fn_admin_activar_cuenta_local(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_admin_activar_cuenta_local(uuid) TO lawware_admin_service;

COMMIT;
