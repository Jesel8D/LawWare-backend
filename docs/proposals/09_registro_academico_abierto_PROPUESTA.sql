-- Propuesta local para autorregistro académico con activación mínima.
-- Requiere LawWare v2.1, la revisión 03 del vertical y el catálogo de roles
-- provisional del laboratorio. No modifica tablas ni el SQL canónico.
-- No es aprobación institucional ni habilita producción.
BEGIN;

CREATE OR REPLACE FUNCTION lawware.fn_completar_registro_academico(
  p_id_presentacion uuid,
  p_id_usuario uuid,
  p_token_seguro text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,lawware,pg_temp
AS $fn$
DECLARE
  v_presentacion lawware.aviso_presentacion%ROWTYPE;
  v_estado text;
  v_id_aviso uuid;
  v_esperadas integer;
  v_evento uuid;
  v_hash char(64);
  v_num integer;
  v_rol uuid;
  v_roles integer;
BEGIN
  IF p_id_usuario IS DISTINCT FROM lawware.fn_app_user_id() THEN
    RAISE EXCEPTION 'Identidad de registro no corresponde a la sesión verificada' USING ERRCODE='42501';
  END IF;
  IF p_token_seguro IS NULL OR length(p_token_seguro)<32 OR length(p_token_seguro)>256 THEN
    RAISE EXCEPTION 'Token de prerregistro inválido' USING ERRCODE='P0001';
  END IF;

  SELECT estado INTO v_estado
  FROM lawware.usuario
  WHERE id_usuario=p_id_usuario AND auth0_id IS NOT NULL
  FOR UPDATE;
  IF NOT FOUND OR v_estado NOT IN ('PENDIENTE_REGISTRO','ACTIVO') THEN
    RAISE EXCEPTION 'Cuenta no elegible para completar registro académico' USING ERRCODE='P0001';
  END IF;

  SELECT * INTO v_presentacion
  FROM lawware.aviso_presentacion
  WHERE id_presentacion=p_id_presentacion
  FOR UPDATE;
  IF NOT FOUND
     OR v_presentacion.fecha_presentacion < clock_timestamp()-interval '24 hours'
     OR lower(btrim(v_presentacion.hash_token_vinculacion)) IS DISTINCT FROM
        encode(sha256(convert_to(p_token_seguro,'UTF8')),'hex')
     OR (v_presentacion.id_usuario IS NOT NULL AND v_presentacion.id_usuario<>p_id_usuario) THEN
    RAISE EXCEPTION 'Presentación inexistente, vencida o perteneciente a otra cuenta' USING ERRCODE='P0001';
  END IF;
  v_id_aviso:=v_presentacion.id_aviso;

  SELECT count(*) INTO v_esperadas
  FROM lawware.aviso_finalidad
  WHERE id_aviso=v_id_aviso AND requiere_consentimiento;

  IF v_esperadas>0 THEN
    SELECT id_consentimiento,hash_evidencia INTO v_evento,v_hash
    FROM lawware.consentimiento
    WHERE id_presentacion=p_id_presentacion AND id_aviso=v_id_aviso AND tipo_evento='DECISION'
    FOR UPDATE;
    IF NOT FOUND OR v_hash IS NULL
       OR lower(btrim(v_hash)) IS DISTINCT FROM lawware.fn_hash_evidencia_calculado(v_evento) THEN
      RAISE EXCEPTION 'Falta evidencia sellada de decisiones' USING ERRCODE='P0001';
    END IF;
    SELECT count(*) INTO v_num
    FROM lawware.consentimiento_finalidad cf
    JOIN lawware.aviso_finalidad af USING(id_aviso,id_finalidad)
    WHERE cf.id_consentimiento=v_evento AND cf.id_aviso=v_id_aviso AND af.requiere_consentimiento;
    IF v_num<>v_esperadas OR EXISTS (
      SELECT 1
      FROM lawware.consentimiento_finalidad cf
      JOIN lawware.aviso_finalidad af USING(id_aviso,id_finalidad)
      WHERE cf.id_consentimiento=v_evento AND NOT af.requiere_consentimiento
    ) THEN
      RAISE EXCEPTION 'Las decisiones no cubren exactamente las finalidades consentibles' USING ERRCODE='P0001';
    END IF;
  ELSIF EXISTS (
    SELECT 1 FROM lawware.consentimiento
    WHERE id_presentacion=p_id_presentacion AND id_aviso=v_id_aviso AND tipo_evento='DECISION'
  ) THEN
    RAISE EXCEPTION 'No se admite evidencia de decisión cuando no hay finalidades consentibles' USING ERRCODE='P0001';
  END IF;

  IF v_presentacion.id_usuario IS NULL THEN
    PERFORM lawware.fn_vincular_prerregistro(p_id_presentacion,p_id_usuario,p_token_seguro);
  END IF;

  -- Cuentas ya activas conservan roles y avance: una repetición solo vincula
  -- la nueva evidencia del aviso, sin alterar permisos existentes.
  IF v_estado='ACTIVO' THEN
    RETURN 'ACTIVO';
  END IF;

  IF EXISTS (
    SELECT 1 FROM lawware.usuario_rol
    WHERE id_usuario=p_id_usuario AND estado='ACTIVO'
      AND fecha_asignacion<=statement_timestamp()
      AND (fecha_fin IS NULL OR fecha_fin>statement_timestamp())
  ) THEN
    RAISE EXCEPTION 'Cuenta pendiente ya tiene una asignación de rol activa' USING ERRCODE='P0001';
  END IF;

  SELECT count(*),min(r.id_rol::text)::uuid INTO v_roles,v_rol
  FROM (
    SELECT r.id_rol
    FROM lawware.rol r
    JOIN lawware.rol_permiso rp USING(id_rol)
    JOIN lawware.permiso p USING(id_permiso)
    WHERE r.estado='ACTIVO'
    GROUP BY r.id_rol
    HAVING bool_and(p.estado='ACTIVO')
       AND array_agg(p.codigo::text ORDER BY p.codigo)=ARRAY['ACADEMIC_PROGRESS','ACADEMIC_READ']::text[]
  ) AS r;
  IF v_roles<>1 OR v_rol IS NULL THEN
    RAISE EXCEPTION 'No existe un único rol académico mínimo activo' USING ERRCODE='P0001';
  END IF;

  UPDATE lawware.usuario
  SET estado='ACTIVO',fecha_activacion=clock_timestamp()
  WHERE id_usuario=p_id_usuario AND estado='PENDIENTE_REGISTRO';
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta cambió durante la activación' USING ERRCODE='40001'; END IF;

  INSERT INTO lawware.usuario_rol(id_usuario,id_rol,asignado_por)
  VALUES(p_id_usuario,v_rol,p_id_usuario);
  RETURN 'ACTIVO';
END
$fn$;
ALTER FUNCTION lawware.fn_completar_registro_academico(uuid,uuid,text) OWNER TO lawware_migrador;

REVOKE ALL ON FUNCTION lawware.fn_completar_registro_academico(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lawware.fn_completar_registro_academico(uuid,uuid,text) TO lawware_privacy_service;

-- Crear solamente una copia sintética visible del tipo SIMPLIFICADO para el
-- laboratorio integrado. No contiene texto legal ni añade finalidades: copia
-- la clasificación sintética existente del aviso integral 0-lab.
DO $seed$
DECLARE
  v_creator uuid;
  v_integral uuid;
  v_notice uuid;
  v_content text := 'AVISO SINTÉTICO DE DESARROLLO — NO ES UN AVISO LEGAL. Identidad del responsable, domicilio, contacto, proveedores, transferencias, plazos de conservación y texto legal aprobados: PENDIENTES. No usar para personas ni servicios reales.';
BEGIN
  SELECT id_aviso,creado_por INTO v_integral,v_creator
  FROM lawware.aviso_privacidad
  WHERE tipo_aviso='INTEGRAL' AND version='0-lab' AND estado='VIGENTE';
  IF v_integral IS NULL OR v_creator IS NULL THEN
    RAISE EXCEPTION 'Falta el aviso integral sintético 0-lab requerido';
  END IF;
  SELECT id_aviso INTO v_notice FROM lawware.aviso_privacidad
  WHERE tipo_aviso='SIMPLIFICADO' AND version='0-lab';
  IF v_notice IS NULL THEN
    IF EXISTS (SELECT 1 FROM lawware.aviso_privacidad WHERE tipo_aviso='SIMPLIFICADO' AND estado='VIGENTE') THEN
      RAISE EXCEPTION 'Ya existe otro aviso simplificado vigente; no se reemplazó';
    END IF;
    INSERT INTO lawware.aviso_privacidad(version,tipo_aviso,contenido,hash_contenido,creado_por)
    VALUES('0-lab','SIMPLIFICADO',v_content,encode(sha256(convert_to(v_content,'UTF8')),'hex'),v_creator)
    RETURNING id_aviso INTO v_notice;
    INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,es_necesaria_servicio,requiere_consentimiento,orden)
    SELECT v_notice,id_finalidad,es_necesaria_servicio,requiere_consentimiento,orden
    FROM lawware.aviso_finalidad WHERE id_aviso=v_integral;
    IF NOT FOUND THEN RAISE EXCEPTION 'El aviso integral sintético no tiene finalidades para copiar'; END IF;
    UPDATE lawware.aviso_privacidad
    SET estado='VIGENTE',fecha_publicacion=clock_timestamp(),fecha_vigencia=NULL
    WHERE id_aviso=v_notice;
  ELSE
    IF (SELECT hash_contenido FROM lawware.aviso_privacidad WHERE id_aviso=v_notice)
       IS DISTINCT FROM encode(sha256(convert_to(v_content,'UTF8')),'hex') THEN
      RAISE EXCEPTION 'La versión SIMPLIFICADO 0-lab existe con contenido distinto';
    END IF;
    IF (SELECT estado FROM lawware.aviso_privacidad WHERE id_aviso=v_notice)<>'VIGENTE' THEN
      RAISE EXCEPTION 'La versión SIMPLIFICADO 0-lab existe pero no está vigente';
    END IF;
    IF EXISTS (SELECT 1 FROM lawware.aviso_privacidad WHERE tipo_aviso='SIMPLIFICADO' AND estado='VIGENTE' AND id_aviso<>v_notice) THEN
      RAISE EXCEPTION 'Existe otro aviso simplificado vigente; no se alteró';
    END IF;
  END IF;
END $seed$;
COMMIT;
