-- Prueba reversible en el laboratorio integrado. No confirma datos del titular.
BEGIN;
SET LOCAL search_path=lawware,pg_catalog,pg_temp;
DO $test$
DECLARE
  v_user uuid;
  v_notice uuid;
  v_purpose uuid;
  v_version uuid;
  v_session uuid;
  v_option uuid;
  v_presentation uuid:=gen_random_uuid();
  v_event uuid;
  v_revocation uuid;
  v_token text:=replace(gen_random_uuid()::text,'-','')||'1234567890123456';
  v_denied boolean:=false;
  v_message text;
  v_result jsonb;
BEGIN
  SELECT u.id_usuario INTO v_user
  FROM lawware.usuario u
  JOIN lawware.usuario_rol ur USING(id_usuario)
  JOIN lawware.rol_permiso rp USING(id_rol)
  JOIN lawware.permiso pm USING(id_permiso)
  WHERE u.estado='ACTIVO' AND ur.estado='ACTIVO'
    AND (ur.fecha_fin IS NULL OR ur.fecha_fin>clock_timestamp())
    AND pm.codigo IN ('DILEMMA_READ','DILEMMA_RESPOND')
  GROUP BY u.id_usuario
  HAVING count(DISTINCT pm.codigo)=2
  ORDER BY u.id_usuario
  LIMIT 1;
  IF v_user IS NULL THEN RAISE EXCEPTION 'No hay cuenta de laboratorio con permisos de dilema para la prueba'; END IF;

  SELECT a.id_aviso,af.id_finalidad INTO v_notice,v_purpose
  FROM lawware.aviso_privacidad a
  JOIN lawware.aviso_finalidad af USING(id_aviso)
  JOIN lawware.finalidad_tratamiento f USING(id_finalidad)
  WHERE a.tipo_aviso='SIMPLIFICADO' AND a.estado='VIGENTE'
    AND f.codigo='DILEMMA_SENSITIVE_RESPONSE' AND af.requiere_consentimiento
  LIMIT 1;
  IF v_notice IS NULL THEN RAISE EXCEPTION 'No existe finalidad vigente de consentimiento separado'; END IF;

  SELECT d.id_dilema_version INTO v_version
  FROM lawware.v_dilemas_publicados d
  WHERE NOT EXISTS(SELECT 1 FROM lawware.sesion_dilema s
    WHERE s.id_usuario=v_user AND s.id_dilema_version=d.id_dilema_version)
  ORDER BY d.id_dilema_version LIMIT 1;
  IF v_version IS NULL THEN RAISE EXCEPTION 'No hay dilema publicado sin sesión previa para probar'; END IF;
  SELECT o.id_opcion INTO v_option
  FROM lawware.opcion_decision o
  JOIN lawware.nodo_dilema n ON n.id_nodo=o.id_nodo_origen
  WHERE o.id_dilema_version=v_version AND n.es_inicial
  ORDER BY o.orden LIMIT 1;
  IF v_option IS NULL THEN RAISE EXCEPTION 'El dilema publicado no tiene alternativa inicial'; END IF;

  PERFORM set_config('app.user_id',v_user::text,true);
  v_session:=lawware.fn_dilema_iniciar(v_version);
  BEGIN
    PERFORM lawware.fn_dilema_decidir(v_session,v_option,1);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    GET STACKED DIAGNOSTICS v_message=MESSAGE_TEXT;
    IF v_message='DILEMMA_CONSENT_REQUIRED' THEN v_denied:=true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied OR EXISTS(SELECT 1 FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=v_session) THEN
    RAISE EXCEPTION 'La respuesta se guardó sin consentimiento separado';
  END IF;
  v_result:=lawware.fn_dilema_leer(v_session);
  IF jsonb_array_length(v_result->'decisiones')<>0 THEN RAISE EXCEPTION 'Una respuesta no autorizada quedó visible'; END IF;

  INSERT INTO lawware.aviso_presentacion(id_presentacion,id_aviso,id_usuario,id_sesion_registro,
      hash_token_vinculacion,direccion_ip,canal)
  VALUES(v_presentation,v_notice,v_user,gen_random_uuid(),
      encode(sha256(convert_to(v_token,'UTF8')),'hex'),'127.0.0.1','WEB');
  INSERT INTO lawware.consentimiento(id_presentacion,id_aviso,id_usuario,tipo_evento,mecanismo)
  VALUES(v_presentation,v_notice,v_user,'DECISION','CASILLA_EXPLICITA')
  RETURNING id_consentimiento INTO v_event;
  INSERT INTO lawware.consentimiento_finalidad(id_consentimiento,id_aviso,id_finalidad,autorizado)
  SELECT v_event,v_notice,af.id_finalidad,af.id_finalidad=v_purpose
  FROM lawware.aviso_finalidad af WHERE af.id_aviso=v_notice AND af.requiere_consentimiento;
  PERFORM lawware.fn_sellar_evento_consentimiento(v_event,v_token);
  IF NOT lawware.fn_usuario_autorizo_finalidad('DILEMMA_SENSITIVE_RESPONSE') THEN
    RAISE EXCEPTION 'El consentimiento expreso no fue reconocido';
  END IF;
  PERFORM lawware.fn_dilema_decidir(v_session,v_option,1);
  v_result:=lawware.fn_dilema_leer(v_session);
  IF jsonb_array_length(v_result->'decisiones')<>1 THEN RAISE EXCEPTION 'No se recuperó la respuesta autorizada'; END IF;

  INSERT INTO lawware.consentimiento(id_presentacion,id_aviso,id_usuario,tipo_evento,id_evento_origen,mecanismo)
  VALUES(v_presentation,v_notice,v_user,'REVOCACION',v_event,'PANEL_PRIVACIDAD')
  RETURNING id_consentimiento INTO v_revocation;
  INSERT INTO lawware.consentimiento_finalidad(id_consentimiento,id_aviso,id_finalidad,autorizado)
  VALUES(v_revocation,v_notice,v_purpose,false);
  PERFORM lawware.fn_sellar_evento_consentimiento(v_revocation,v_token);
  IF lawware.fn_usuario_autorizo_finalidad('DILEMMA_SENSITIVE_RESPONSE') THEN
    RAISE EXCEPTION 'La revocación no retiró la autorización efectiva';
  END IF;
  v_denied:=false;
  BEGIN
    PERFORM lawware.fn_dilema_leer(v_session);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    GET STACKED DIAGNOSTICS v_message=MESSAGE_TEXT;
    IF v_message='DILEMMA_CONSENT_REQUIRED' THEN v_denied:=true; ELSE RAISE; END IF;
  END;
  IF NOT v_denied THEN RAISE EXCEPTION 'La respuesta persistida quedó visible tras revocar'; END IF;

  RAISE NOTICE 'PASS: sin consentimiento no se escribe respuesta; aceptación permite persistir; revocación oculta el historial.';
END $test$;
ROLLBACK;
