-- Laboratorio; requiere v2.1 y propuesta 03. Funciones acotadas, sin tabla paralela.
BEGIN;
CREATE FUNCTION lawware.fn_dilema_iniciar(p_version uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,lawware,pg_temp AS $f$
DECLARE uid uuid:=lawware.fn_app_user_id(); sid uuid;
BEGIN
 IF uid IS NULL OR NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='DILEMMA_RESPOND') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text||p_version::text,0));
 IF NOT EXISTS(SELECT 1 FROM lawware.v_dilemas_publicados WHERE id_dilema_version=p_version) THEN RAISE EXCEPTION 'NOT_AVAILABLE' USING ERRCODE='P0001'; END IF;
 SELECT id_sesion_dilema INTO sid FROM lawware.sesion_dilema WHERE id_usuario=uid AND id_dilema_version=p_version AND estado IN ('EN_PROGRESO','COMPLETADA') ORDER BY fecha_inicio DESC,id_sesion_dilema DESC LIMIT 1;
 IF sid IS NULL THEN INSERT INTO lawware.sesion_dilema(id_usuario,id_dilema_version) VALUES(uid,p_version) RETURNING id_sesion_dilema INTO sid; END IF;
 RETURN sid;
END $f$;
CREATE FUNCTION lawware.fn_dilema_leer(p_sesion uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,lawware,pg_temp AS $f$
DECLARE s lawware.sesion_dilema%ROWTYPE; n uuid; result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='DILEMMA_READ') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM lawware.sesion_dilema WHERE id_sesion_dilema=p_sesion AND id_usuario=lawware.fn_app_user_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0001'; END IF;
 n:=coalesce(s.id_nodo_actual,(SELECT id_nodo FROM lawware.nodo_dilema WHERE id_dilema_version=s.id_dilema_version AND es_inicial));
 SELECT jsonb_build_object('estado',s.estado,'id_sesion',s.id_sesion_dilema,'id_version',s.id_dilema_version,'nodo',jsonb_build_object('id',nd.id_nodo,'contenido',nd.contenido,'tipo',nd.tipo_nodo,'final',nd.es_final),'secuencia',(SELECT count(*)+1 FROM lawware.decision_usuario_dilema d WHERE d.id_sesion_dilema=s.id_sesion_dilema),'opciones',CASE WHEN s.estado='EN_PROGRESO' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id_opcion,'texto',o.texto) ORDER BY o.orden) FROM lawware.opcion_decision o WHERE o.id_nodo_origen=n),'[]'::jsonb) ELSE '[]'::jsonb END,'decisiones',coalesce((SELECT jsonb_agg(jsonb_build_object('secuencia',d.secuencia,'texto',o.texto) ORDER BY d.secuencia) FROM lawware.decision_usuario_dilema d JOIN lawware.opcion_decision o USING(id_opcion) WHERE d.id_sesion_dilema=s.id_sesion_dilema),'[]'::jsonb)) INTO result FROM lawware.nodo_dilema nd WHERE nd.id_nodo=n;
 RETURN result;
END $f$;
CREATE FUNCTION lawware.fn_dilema_decidir(p_sesion uuid,p_opcion uuid,p_secuencia integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,lawware,pg_temp AS $f$
DECLARE s lawware.sesion_dilema%ROWTYPE; previous uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='DILEMMA_RESPOND') THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM lawware.sesion_dilema WHERE id_sesion_dilema=p_sesion AND id_usuario=lawware.fn_app_user_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0001'; END IF;
 SELECT id_opcion INTO previous FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=p_sesion AND secuencia=p_secuencia;
 IF previous IS NOT NULL THEN IF previous=p_opcion THEN RETURN; ELSE RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001'; END IF; END IF;
 IF s.estado<>'EN_PROGRESO' OR NOT EXISTS(SELECT 1 FROM lawware.v_dilemas_publicados WHERE id_dilema_version=s.id_dilema_version) OR NOT EXISTS(SELECT 1 FROM lawware.opcion_decision o WHERE o.id_opcion=p_opcion AND o.id_dilema_version=s.id_dilema_version AND o.id_nodo_origen=coalesce(s.id_nodo_actual,(SELECT id_nodo FROM lawware.nodo_dilema WHERE id_dilema_version=s.id_dilema_version AND es_inicial))) THEN RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001'; END IF;
 IF p_secuencia<>(SELECT count(*)+1 FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=p_sesion) THEN RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001'; END IF;
 INSERT INTO lawware.decision_usuario_dilema(id_sesion_dilema,id_dilema_version,id_opcion,secuencia) VALUES(p_sesion,s.id_dilema_version,p_opcion,p_secuencia);
END $f$;
REVOKE ALL ON FUNCTION lawware.fn_dilema_iniciar(uuid),lawware.fn_dilema_leer(uuid),lawware.fn_dilema_decidir(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_dilema_iniciar(uuid),lawware.fn_dilema_leer(uuid),lawware.fn_dilema_decidir(uuid,uuid,integer) TO lawware_progress_service;
COMMIT;
