-- Capa aditiva para v2.1 + propuesta 07.
-- Exige una decision afirmativa vigente antes de persistir o volver a exponer
-- respuestas individuales a dilemas. No altera tablas ni el SQL canonico.
BEGIN;
SET LOCAL search_path = lawware, pg_catalog, pg_temp;

DO $preflight$
BEGIN
  IF to_regprocedure('lawware.fn_dilema_iniciar(uuid)') IS NULL
     OR to_regprocedure('lawware.fn_dilema_leer(uuid)') IS NULL
     OR to_regprocedure('lawware.fn_dilema_decidir(uuid,uuid,integer)') IS NULL THEN
    RAISE EXCEPTION 'Se requiere la propuesta 07 de recorrido de dilemas';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM lawware.aviso_privacidad a
    JOIN lawware.aviso_finalidad af USING (id_aviso)
    JOIN lawware.finalidad_tratamiento f USING (id_finalidad)
    WHERE a.estado='VIGENTE'
      AND f.codigo='DILEMMA_SENSITIVE_RESPONSE'
      AND af.requiere_consentimiento
  ) THEN
    RAISE EXCEPTION 'No hay una finalidad vigente y consentible para respuestas de dilemas';
  END IF;
END $preflight$;

CREATE OR REPLACE FUNCTION lawware.fn_usuario_autorizo_finalidad(p_codigo text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp AS $fn$
  WITH current_purpose AS (
    SELECT DISTINCT a.id_aviso,af.id_finalidad
    FROM lawware.aviso_privacidad a
    JOIN lawware.aviso_finalidad af USING(id_aviso)
    JOIN lawware.finalidad_tratamiento f USING(id_finalidad)
    WHERE a.estado='VIGENTE'
      AND f.codigo=p_codigo
      AND af.requiere_consentimiento
  ), events AS (
    SELECT c.id_consentimiento,c.fecha_evento,cf.autorizado
    FROM current_purpose p
    JOIN lawware.aviso_presentacion ap ON ap.id_aviso=p.id_aviso
    JOIN lawware.consentimiento c ON c.id_presentacion=ap.id_presentacion
      AND c.id_usuario=lawware.fn_app_user_id()
      AND c.tipo_evento='DECISION'
    JOIN lawware.consentimiento_finalidad cf ON cf.id_consentimiento=c.id_consentimiento
      AND cf.id_aviso=p.id_aviso AND cf.id_finalidad=p.id_finalidad
    UNION ALL
    SELECT rev.id_consentimiento,rev.fecha_evento,false
    FROM current_purpose p
    JOIN lawware.aviso_presentacion ap ON ap.id_aviso=p.id_aviso
    JOIN lawware.consentimiento decision ON decision.id_presentacion=ap.id_presentacion
      AND decision.id_usuario=lawware.fn_app_user_id()
      AND decision.tipo_evento='DECISION'
    JOIN lawware.consentimiento_finalidad cf ON cf.id_consentimiento=decision.id_consentimiento
      AND cf.id_aviso=p.id_aviso AND cf.id_finalidad=p.id_finalidad
    JOIN lawware.consentimiento rev ON rev.id_evento_origen=decision.id_consentimiento
      AND rev.id_aviso=p.id_aviso AND rev.tipo_evento='REVOCACION'
      AND rev.id_usuario=lawware.fn_app_user_id()
  )
  SELECT coalesce((
    SELECT autorizado FROM events
    ORDER BY fecha_evento DESC,id_consentimiento DESC LIMIT 1
  ),false)
$fn$;
ALTER FUNCTION lawware.fn_usuario_autorizo_finalidad(text) OWNER TO lawware_migrador;
REVOKE ALL ON FUNCTION lawware.fn_usuario_autorizo_finalidad(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_usuario_autorizo_finalidad(text) TO lawware_progress_service;

CREATE OR REPLACE FUNCTION lawware.fn_dilema_leer(p_sesion uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp AS $fn$
DECLARE s lawware.sesion_dilema%ROWTYPE; n uuid; result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='DILEMMA_READ') THEN
   RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
 SELECT * INTO s FROM lawware.sesion_dilema
 WHERE id_sesion_dilema=p_sesion AND id_usuario=lawware.fn_app_user_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0001'; END IF;
 IF EXISTS(SELECT 1 FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=s.id_sesion_dilema)
    AND NOT lawware.fn_usuario_autorizo_finalidad('DILEMMA_SENSITIVE_RESPONSE') THEN
   RAISE EXCEPTION 'DILEMMA_CONSENT_REQUIRED' USING ERRCODE='P0001';
 END IF;
 n:=coalesce(s.id_nodo_actual,(SELECT id_nodo FROM lawware.nodo_dilema
   WHERE id_dilema_version=s.id_dilema_version AND es_inicial));
 SELECT jsonb_build_object(
   'estado',s.estado,'id_sesion',s.id_sesion_dilema,'id_version',s.id_dilema_version,
   'nodo',jsonb_build_object('id',nd.id_nodo,'contenido',nd.contenido,'tipo',nd.tipo_nodo,'final',nd.es_final),
   'secuencia',(SELECT count(*)+1 FROM lawware.decision_usuario_dilema d WHERE d.id_sesion_dilema=s.id_sesion_dilema),
   'opciones',CASE WHEN s.estado='EN_PROGRESO' THEN coalesce((
     SELECT jsonb_agg(jsonb_build_object('id',o.id_opcion,'texto',o.texto) ORDER BY o.orden)
     FROM lawware.opcion_decision o WHERE o.id_nodo_origen=n),'[]'::jsonb) ELSE '[]'::jsonb END,
   'decisiones',coalesce((SELECT jsonb_agg(jsonb_build_object('secuencia',d.secuencia,'texto',o.texto) ORDER BY d.secuencia)
     FROM lawware.decision_usuario_dilema d JOIN lawware.opcion_decision o USING(id_opcion)
     WHERE d.id_sesion_dilema=s.id_sesion_dilema),'[]'::jsonb)
 ) INTO result FROM lawware.nodo_dilema nd WHERE nd.id_nodo=n;
 RETURN result;
END $fn$;

CREATE OR REPLACE FUNCTION lawware.fn_dilema_decidir(p_sesion uuid,p_opcion uuid,p_secuencia integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp AS $fn$
DECLARE s lawware.sesion_dilema%ROWTYPE; previous uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lawware.fn_permisos_propios() WHERE permiso_codigo='DILEMMA_RESPOND') THEN
   RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
 SELECT * INTO s FROM lawware.sesion_dilema
 WHERE id_sesion_dilema=p_sesion AND id_usuario=lawware.fn_app_user_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE='P0001'; END IF;
 SELECT id_opcion INTO previous FROM lawware.decision_usuario_dilema
 WHERE id_sesion_dilema=p_sesion AND secuencia=p_secuencia;
 IF previous IS NOT NULL THEN
   IF previous=p_opcion THEN RETURN; ELSE RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001'; END IF;
 END IF;
 IF s.estado<>'EN_PROGRESO'
    OR NOT EXISTS(SELECT 1 FROM lawware.v_dilemas_publicados WHERE id_dilema_version=s.id_dilema_version)
    OR NOT EXISTS(SELECT 1 FROM lawware.opcion_decision o
      WHERE o.id_opcion=p_opcion AND o.id_dilema_version=s.id_dilema_version
      AND o.id_nodo_origen=coalesce(s.id_nodo_actual,(SELECT id_nodo FROM lawware.nodo_dilema
        WHERE id_dilema_version=s.id_dilema_version AND es_inicial))) THEN
   RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001';
 END IF;
 IF p_secuencia<>(SELECT count(*)+1 FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=p_sesion) THEN
   RAISE EXCEPTION 'CONFLICT' USING ERRCODE='P0001';
 END IF;
 IF NOT lawware.fn_usuario_autorizo_finalidad('DILEMMA_SENSITIVE_RESPONSE') THEN
   RAISE EXCEPTION 'DILEMMA_CONSENT_REQUIRED' USING ERRCODE='P0001';
 END IF;
 INSERT INTO lawware.decision_usuario_dilema(id_sesion_dilema,id_dilema_version,id_opcion,secuencia)
 VALUES(p_sesion,s.id_dilema_version,p_opcion,p_secuencia);
END $fn$;

ALTER FUNCTION lawware.fn_dilema_leer(uuid) OWNER TO lawware_migrador;
ALTER FUNCTION lawware.fn_dilema_decidir(uuid,uuid,integer) OWNER TO lawware_migrador;
REVOKE ALL ON FUNCTION lawware.fn_dilema_leer(uuid),lawware.fn_dilema_decidir(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_dilema_leer(uuid) TO lawware_progress_service;
GRANT EXECUTE ON FUNCTION lawware.fn_dilema_decidir(uuid,uuid,integer) TO lawware_progress_service;
COMMIT;
