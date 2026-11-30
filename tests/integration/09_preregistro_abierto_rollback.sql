-- Smoke de la propuesta 09 sobre la base integrada existente.
-- Inserta solo filas sintéticas dentro de una transacción que siempre ROLLBACK.
-- Ejecutar localmente como operador de pruebas; nunca contra datos externos.
BEGIN;
DO $test$
DECLARE
  v_notice uuid;
  v_creator uuid;
  v_user uuid;
  v_presentation uuid;
  v_event uuid;
  v_purpose uuid;
  v_token text;
  v_result text;
  v_role_count integer;
  v_role_permissions text[];
  v_no_consent_notice uuid;
  v_no_consent_purpose uuid;
BEGIN
  SELECT id_aviso,creado_por INTO v_notice,v_creator
  FROM lawware.aviso_privacidad WHERE tipo_aviso='SIMPLIFICADO' AND version='0-lab' AND estado='VIGENTE';
  IF v_notice IS NULL THEN RAISE EXCEPTION 'Falta aviso simplificado sintético'; END IF;

  -- La persona puede rechazar la única finalidad opcional y aun así acceder
  -- al producto académico mínimo.
  v_user:=gen_random_uuid();
  v_token:='1234567890123456789012345678901234567890123';
  INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado)
  VALUES(v_user,'auth0|rollback-'||replace(v_user::text,'-',''),'Usuario rollback','rollback-'||replace(v_user::text,'-','')||'@example.invalid','PENDIENTE_REGISTRO');
  PERFORM set_config('app.user_id',v_user::text,true);
  v_presentation:=gen_random_uuid();
  INSERT INTO lawware.aviso_presentacion(id_presentacion,id_aviso,id_sesion_registro,hash_token_vinculacion,direccion_ip,canal)
  VALUES(v_presentation,v_notice,gen_random_uuid(),encode(sha256(convert_to(v_token,'UTF8')),'hex'),'127.0.0.1','WEB');
  SELECT id_finalidad INTO v_purpose FROM lawware.aviso_finalidad WHERE id_aviso=v_notice AND requiere_consentimiento ORDER BY orden LIMIT 1;
  IF v_purpose IS NULL THEN RAISE EXCEPTION 'El aviso de laboratorio no tiene finalidad opcional para probar rechazo'; END IF;
  INSERT INTO lawware.consentimiento(id_presentacion,id_aviso,tipo_evento,mecanismo)
  VALUES(v_presentation,v_notice,'DECISION','CASILLA_EXPLICITA') RETURNING id_consentimiento INTO v_event;
  INSERT INTO lawware.consentimiento_finalidad(id_consentimiento,id_aviso,id_finalidad,autorizado)
  VALUES(v_event,v_notice,v_purpose,false);
  PERFORM lawware.fn_sellar_evento_consentimiento(v_event,v_token);
  v_result:=lawware.fn_completar_registro_academico(v_presentation,v_user,v_token);
  IF v_result<>'ACTIVO' OR (SELECT estado FROM lawware.usuario WHERE id_usuario=v_user)<>'ACTIVO' THEN
    RAISE EXCEPTION 'El rechazo opcional bloqueó incorrectamente el acceso académico';
  END IF;
  SELECT count(*) INTO v_role_count
  FROM lawware.usuario_rol ur JOIN lawware.rol r USING(id_rol)
  JOIN lawware.rol_permiso rp USING(id_rol) JOIN lawware.permiso p USING(id_permiso)
  WHERE ur.id_usuario=v_user AND ur.estado='ACTIVO' AND r.codigo='ACADEMICO_PRUEBA'
    AND p.codigo IN ('ACADEMIC_READ','ACADEMIC_PROGRESS');
  IF v_role_count<>2 OR (SELECT count(*) FROM lawware.usuario_rol WHERE id_usuario=v_user AND estado='ACTIVO')<>1 THEN
    RAISE EXCEPTION 'Se asignaron permisos distintos al rol académico mínimo';
  END IF;
  SELECT array_agg(p.codigo::text ORDER BY p.codigo) INTO v_role_permissions
  FROM lawware.usuario_rol ur JOIN lawware.rol_permiso rp USING(id_rol)
  JOIN lawware.permiso p USING(id_permiso)
  WHERE ur.id_usuario=v_user AND ur.estado='ACTIVO';
  IF v_role_permissions IS DISTINCT FROM ARRAY['ACADEMIC_PROGRESS','ACADEMIC_READ']::text[] THEN
    RAISE EXCEPTION 'El rol recibió permisos adicionales o incompletos';
  END IF;
  IF NOT has_function_privilege('lawware_privacy_service','lawware.fn_completar_registro_academico(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('lawware_app','lawware.fn_completar_registro_academico(uuid,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Los permisos de la función no están restringidos al servicio Privacy';
  END IF;
  IF lawware.fn_completar_registro_academico(v_presentation,v_user,v_token)<>'ACTIVO' THEN
    RAISE EXCEPTION 'El reintento no fue idempotente';
  END IF;
  IF (SELECT count(*) FROM lawware.usuario_rol WHERE id_usuario=v_user AND estado='ACTIVO')<>1 THEN
    RAISE EXCEPTION 'El reintento duplicó la asignación de rol';
  END IF;

  -- Sin finalidades consentibles no se inventa un evento vacío.
  v_user:=gen_random_uuid();
  v_token:='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOpqrstuvwxyz0123456789_-';
  INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado)
  VALUES(v_user,'auth0|rollback-'||replace(v_user::text,'-',''),'Usuario rollback','rollback-'||replace(v_user::text,'-','')||'@example.invalid','PENDIENTE_REGISTRO');
  PERFORM set_config('app.user_id',v_user::text,true);
  INSERT INTO lawware.aviso_privacidad(version,tipo_aviso,contenido,hash_contenido,creado_por)
  VALUES(left('t-'||replace(v_user::text,'-',''),40),'CORTO','Contenido sintético de rollback, no legal.',
    encode(sha256(convert_to('Contenido sintético de rollback, no legal.','UTF8')),'hex'),v_creator)
  RETURNING id_aviso INTO v_no_consent_notice;
  INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,es_necesaria_servicio,requiere_consentimiento,orden)
  SELECT v_no_consent_notice,id_finalidad,true,false,1 FROM lawware.aviso_finalidad
  WHERE id_aviso=v_notice ORDER BY orden LIMIT 1 RETURNING id_finalidad INTO v_no_consent_purpose;
  IF v_no_consent_purpose IS NULL THEN RAISE EXCEPTION 'No se pudo preparar aviso de prueba sin consentimiento'; END IF;
  UPDATE lawware.aviso_privacidad SET estado='VIGENTE',fecha_publicacion=clock_timestamp() WHERE id_aviso=v_no_consent_notice;
  v_presentation:=gen_random_uuid();
  INSERT INTO lawware.aviso_presentacion(id_presentacion,id_aviso,id_sesion_registro,hash_token_vinculacion,direccion_ip,canal)
  VALUES(v_presentation,v_no_consent_notice,gen_random_uuid(),encode(sha256(convert_to(v_token,'UTF8')),'hex'),'127.0.0.1','WEB');
  IF lawware.fn_completar_registro_academico(v_presentation,v_user,v_token)<>'ACTIVO' THEN
    RAISE EXCEPTION 'No se completó registro sin decisiones requeridas';
  END IF;
  IF EXISTS (SELECT 1 FROM lawware.consentimiento WHERE id_presentacion=v_presentation) THEN
    RAISE EXCEPTION 'Se fabricó un evento de consentimiento vacío';
  END IF;
  RAISE NOTICE 'PASS: rechazo opcional, rol mínimo, reintento idempotente y ausencia de consentimiento ficticio';
END
$test$;
ROLLBACK;
