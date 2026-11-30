-- Propuesta de laboratorio: requiere v2.1 y candidata 03; no aprueba política institucional.
BEGIN;
REVOKE INSERT,UPDATE,DELETE ON lawware.rol,lawware.permiso,lawware.usuario_rol,lawware.rol_permiso FROM lawware_admin_service;
REVOKE ALL ON lawware.aviso_privacidad,lawware.aviso_finalidad,lawware.finalidad_tratamiento FROM lawware_admin_service;
REVOKE SELECT ON lawware.usuario FROM lawware_admin_service;
GRANT SELECT(id_usuario,nombre,correo,estado,fecha_registro) ON lawware.usuario TO lawware_admin_service;
GRANT EXECUTE ON FUNCTION lawware.fn_permisos_propios() TO lawware_admin_service;
CREATE FUNCTION lawware.fn_admin_usuarios_vinculo(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,lawware,pg_temp AS $f$
 SELECT auth0_id IS NOT NULL FROM lawware.usuario WHERE id_usuario=p_id
$f$;
REVOKE ALL ON FUNCTION lawware.fn_admin_usuarios_vinculo(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_admin_usuarios_vinculo(uuid) TO lawware_admin_service;
-- La operación solo admite registros sintéticos, exige evidencia sellada y rol exacto.
CREATE FUNCTION lawware.fn_admin_activar_sintetico(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,lawware,pg_temp AS $f$
DECLARE role_id uuid; codes text[]; active_codes boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='ADMIN_USERS_ACTIVATE') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id=lawware.fn_app_user_id() THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM lawware.usuario WHERE id_usuario=p_id AND estado='PENDIENTE_REGISTRO' AND auth0_id IS NOT NULL AND correo LIKE 'registro-%@example.invalid' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ELIGIBLE' USING ERRCODE='P0001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM lawware.aviso_presentacion p JOIN lawware.consentimiento c ON c.id_presentacion=p.id_presentacion AND c.id_usuario=p.id_usuario WHERE p.id_usuario=p_id AND c.tipo_evento='DECISION' AND c.hash_evidencia IS NOT NULL) THEN RAISE EXCEPTION 'MISSING_EVIDENCE' USING ERRCODE='P0001'; END IF;
 SELECT r.id_rol,array_agg(p.codigo ORDER BY p.codigo),bool_and(p.estado='ACTIVO') INTO role_id,codes,active_codes FROM lawware.rol r JOIN lawware.rol_permiso rp USING(id_rol) JOIN lawware.permiso p USING(id_permiso) WHERE r.codigo='ACADEMICO_PRUEBA' AND r.estado='ACTIVO' GROUP BY r.id_rol;
 IF role_id IS NULL OR NOT active_codes OR codes<>ARRAY['ACADEMIC_PROGRESS','ACADEMIC_READ']::text[] THEN RAISE EXCEPTION 'INVALID_ROLE' USING ERRCODE='P0001'; END IF;
 IF EXISTS(SELECT 1 FROM lawware.usuario_rol WHERE id_usuario=p_id AND estado='ACTIVO') THEN RAISE EXCEPTION 'ROLE_CONFLICT' USING ERRCODE='P0001'; END IF;
 UPDATE lawware.usuario SET estado='ACTIVO',fecha_activacion=clock_timestamp() WHERE id_usuario=p_id;
 INSERT INTO lawware.usuario_rol(id_usuario,id_rol,asignado_por) VALUES(p_id,role_id,lawware.fn_app_user_id());
END $f$;
REVOKE ALL ON FUNCTION lawware.fn_admin_activar_sintetico(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_admin_activar_sintetico(uuid) TO lawware_admin_service;
COMMIT;
