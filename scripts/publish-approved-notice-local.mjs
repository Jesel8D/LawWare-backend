import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createHash } from 'node:crypto';
import process from 'node:process';
import { URL } from 'node:url';
import console from 'node:console';

const target = {
  host: '127.0.0.1',
  port: 55439,
  database: 'lawware_admin_lab_b1069194a4ee',
  user: 'postgres',
  connectionTimeoutMillis: 3000,
};
const notices = [
  ['INTEGRAL', new URL('../../LawWare-context/legal/AVISO_INTEGRAL_LAWWare_1.1.md', import.meta.url)],
  ['SIMPLIFICADO', new URL('../../LawWare-context/legal/AVISO_SIMPLIFICADO_LAWWare_1.1.md', import.meta.url)],
];
const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
function noticeBody(markdown) {
  const blocks = markdown.replaceAll('\r\n', '\n').trim().split('\n\n');
  if (blocks.length < 3 || !blocks[0].startsWith('# Aviso de privacidad') || !blocks[1].startsWith('> Aprobación')) {
    throw new Error('El documento no tiene el encabezado de aprobación esperado');
  }
  const body = blocks.slice(2).join('\n\n').trim();
  if (!body || body.includes('0-lab') || body.includes('CONTENIDO SINTÉTICO')) {
    throw new Error('El cuerpo del aviso no supera las comprobaciones de publicación local');
  }
  return body;
}

const client = new pg.Client(target);
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SET LOCAL search_path=lawware,pg_catalog,pg_temp');
  const identity = await client.query("SELECT current_database() AS db,inet_server_addr()::text AS host,inet_server_port() AS port");
  const actual = identity.rows[0];
  if (actual.db !== target.database || actual.host !== `${target.host}/32` || actual.port !== target.port) {
    throw new Error('Se rechazó la conexión: no apunta al laboratorio integrado autorizado');
  }

  const baseline = await client.query(`
    SELECT
      (SELECT count(*)::int FROM lawware.usuario) AS users,
      (SELECT count(*)::int FROM lawware.avance_leccion) AS academic_progress,
      (SELECT count(*)::int FROM lawware.sesion_dilema) AS dilemma_sessions,
      (SELECT count(*)::int FROM lawware.decision_usuario_dilema) AS dilemma_decisions,
      (SELECT count(*)::int FROM lawware.aviso_presentacion) AS presentations,
      (SELECT count(*)::int FROM lawware.consentimiento) AS consent_events`);
  const existing = await client.query(`
    SELECT id_aviso,tipo_aviso,version,estado
    FROM lawware.aviso_privacidad
    WHERE version='1.1' AND tipo_aviso IN ('INTEGRAL','SIMPLIFICADO')
    ORDER BY tipo_aviso FOR UPDATE`);
  if (existing.rowCount !== 2 || existing.rows.some((row) => row.estado !== 'BORRADOR')) {
    throw new Error('Se esperaba un borrador 1.1 de cada tipo y no se modificará otro estado');
  }
  const historical = await client.query("SELECT count(*)::int AS n FROM lawware.aviso_privacidad WHERE version='0-lab' AND estado='HISTORICO'");
  if (historical.rows[0].n < 2) throw new Error('Los avisos históricos 0-lab no están ambos preservados');
  const evidence = await client.query(`
    SELECT count(*)::int AS n
    FROM lawware.aviso_presentacion p JOIN lawware.aviso_privacidad a USING(id_aviso)
    WHERE a.version='1.1'`);
  if (evidence.rows[0].n !== 0) throw new Error('La versión 1.1 ya tiene evidencia; no se alterará');

  const requiredPurpose = await client.query(`
    SELECT count(*)::int AS n
    FROM lawware.aviso_privacidad a
    JOIN lawware.aviso_finalidad af USING(id_aviso)
    JOIN lawware.finalidad_tratamiento f USING(id_finalidad)
    WHERE a.version='1.1' AND f.codigo='DILEMMA_SENSITIVE_RESPONSE'
      AND af.requiere_consentimiento AND NOT af.es_necesaria_servicio`);
  if (requiredPurpose.rows[0].n !== 2) throw new Error('La finalidad de dilemas no está configurada separadamente en ambos avisos');

  const published = [];
  for (const [type, path] of notices) {
    const markdown = await readFile(path, 'utf8');
    const body = noticeBody(markdown);
    const digest = sha256(body);
    const row = await client.query(`
      UPDATE lawware.aviso_privacidad
      SET contenido=$2,hash_contenido=$3
      WHERE tipo_aviso=$1 AND version='1.1' AND estado='BORRADOR'
      RETURNING id_aviso`, [type, body, digest]);
    if (row.rowCount !== 1) throw new Error(`No se actualizó el borrador ${type} 1.1`);
    const activePurposes = await client.query(`
      UPDATE lawware.finalidad_tratamiento f
      SET estado='ACTIVO'
      WHERE f.estado='INACTIVO' AND f.id_finalidad IN (
        SELECT af.id_finalidad FROM lawware.aviso_finalidad af
        WHERE af.id_aviso=$1
      )`, [row.rows[0].id_aviso]);
    const activation = await client.query(`
      UPDATE lawware.aviso_privacidad
      SET estado='VIGENTE',fecha_publicacion=clock_timestamp(),fecha_vigencia=clock_timestamp()
      WHERE id_aviso=$1 AND estado='BORRADOR'
      RETURNING tipo_aviso,version,estado,fecha_vigencia`, [row.rows[0].id_aviso]);
    if (activation.rowCount !== 1) throw new Error(`No se publicó localmente el aviso ${type}`);
    published.push({ ...activation.rows[0], sha256: digest, activatedPurposes: activePurposes.rowCount });
  }

  const after = await client.query(`
    SELECT
      (SELECT count(*)::int FROM lawware.usuario) AS users,
      (SELECT count(*)::int FROM lawware.avance_leccion) AS academic_progress,
      (SELECT count(*)::int FROM lawware.sesion_dilema) AS dilemma_sessions,
      (SELECT count(*)::int FROM lawware.decision_usuario_dilema) AS dilemma_decisions,
      (SELECT count(*)::int FROM lawware.aviso_presentacion) AS presentations,
      (SELECT count(*)::int FROM lawware.consentimiento) AS consent_events`);
  if (JSON.stringify(baseline.rows[0]) !== JSON.stringify(after.rows[0])) {
    throw new Error('Cambió un conteo de datos existentes; se revierte la operación');
  }
  await client.query('COMMIT');
  console.log(JSON.stringify({ target: actual, preservedCounts: after.rows[0], notices: published }, null, 2));
} catch (error) {
  await client.query('ROLLBACK');
  console.error(error instanceof Error ? error.message : 'Falló la publicación local del aviso');
  process.exitCode = 1;
} finally {
  await client.end();
}
