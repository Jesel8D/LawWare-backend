import { createHash } from 'node:crypto';
import type pg from 'pg';
import { assertRuntimeRole } from '../../../infrastructure/database/pool.js';
import { HttpError } from '../../../shared/errors/http-error.js';
import { validateDecisions } from '../application/validate-decisions.js';
import { withTransaction, type TransactionContext } from '../../../infrastructure/database/transaction.js';
import { findByAuth0Sub } from '../../auth/infrastructure/user-repository.js';

type Decision = { id: string; aceptada: boolean };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function tokenHash(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError(400, 'INVALID_INPUT');
  return hash(token);
}
async function transaction<T>(pool: pg.Pool, secretHash: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect(); let begun = false; let discard = false;
  try {
    await assertRuntimeRole(client, 'lawware_privacy_service');
    await client.query('BEGIN'); begun = true;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [secretHash]);
    const result = await fn(client);
    await client.query('COMMIT'); begun = false; return result;
  } catch (error) {
    if (begun) { try { await client.query('ROLLBACK'); } catch { discard = true; } } else discard = true;
    throw error;
  } finally { client.release(discard); }
}

export async function startPreregistration(pool: pg.Pool, token: string, type: string, ip: string) {
  const secretHash = tokenHash(token);
  return transaction(pool, secretHash, async client => {
    const existing = await client.query('SELECT p.id_presentacion,p.id_aviso,a.tipo_aviso,p.fecha_presentacion, p.fecha_presentacion + interval \'24 hours\' > clock_timestamp() AS vigente FROM lawware.aviso_presentacion p JOIN lawware.aviso_privacidad a USING(id_aviso) WHERE p.hash_token_vinculacion=$1', [secretHash]);
    if (existing.rowCount) {
      if (existing.rows[0].tipo_aviso !== type) throw new HttpError(409, 'OPERATION_CONFLICT');
      if (!existing.rows[0].vigente) throw new HttpError(410, 'PREREGISTRATION_EXPIRED');
      return { estado: 'PRESENTADO' };
    }
    const notice = await client.query("SELECT id_aviso FROM lawware.aviso_privacidad WHERE tipo_aviso=$1 AND estado='VIGENTE'", [type]);
    if (!notice.rowCount) throw new HttpError(404, 'NOT_FOUND');
    await client.query("INSERT INTO lawware.aviso_presentacion(id_aviso,id_sesion_registro,hash_token_vinculacion,direccion_ip,canal) VALUES($1,gen_random_uuid(),$2,$3,'WEB')", [notice.rows[0].id_aviso, secretHash, ip]);
    return { estado: 'PRESENTADO' };
  });
}

export async function saveDecisions(pool: pg.Pool, token: string, decisions: Decision[]) {
  const secretHash = tokenHash(token);
  return transaction(pool, secretHash, async client => {
    const presentation = await client.query("SELECT id_presentacion,id_aviso,fecha_presentacion + interval '24 hours' > clock_timestamp() AS vigente FROM lawware.aviso_presentacion WHERE hash_token_vinculacion=$1 AND id_usuario IS NULL", [secretHash]);
    if (!presentation.rowCount) throw new HttpError(404, 'NOT_FOUND');
    if (!presentation.rows[0].vigente) throw new HttpError(410, 'PREREGISTRATION_EXPIRED');
    const { id_presentacion, id_aviso } = presentation.rows[0];
    const purposes = await client.query('SELECT id_finalidad,requiere_consentimiento FROM lawware.aviso_finalidad WHERE id_aviso=$1 ORDER BY orden', [id_aviso]);
    const expected = purposes.rows.map(row => ({ id: row.id_finalidad as string, requiereConsentimiento: row.requiere_consentimiento as boolean }));
    if (!expected.some(p => p.requiereConsentimiento)) {
      if (decisions.length) throw new HttpError(400, 'INVALID_DECISIONS');
      return { estado: 'SIN_DECISIONES_REQUERIDAS' };
    }
    if (!validateDecisions(expected, decisions)) throw new HttpError(400, 'INVALID_DECISIONS');
    const prior = await client.query("SELECT id_consentimiento FROM lawware.consentimiento WHERE id_presentacion=$1 AND tipo_evento='DECISION'", [id_presentacion]);
    if (prior.rowCount) {
      const rows = await client.query('SELECT id_finalidad,autorizado FROM lawware.consentimiento_finalidad WHERE id_consentimiento=$1 ORDER BY id_finalidad', [prior.rows[0].id_consentimiento]);
      const same = rows.rowCount === decisions.length && rows.rows.every(row => decisions.some(d => d.id === row.id_finalidad && d.aceptada === row.autorizado));
      if (!same) throw new HttpError(409, 'OPERATION_CONFLICT');
      return { estado: 'CONFIRMADO' };
    }
    const event = await client.query("INSERT INTO lawware.consentimiento(id_presentacion,id_aviso,tipo_evento,mecanismo) VALUES($1,$2,'DECISION','CASILLA_EXPLICITA') RETURNING id_consentimiento", [id_presentacion, id_aviso]);
    for (const decision of decisions) await client.query('INSERT INTO lawware.consentimiento_finalidad(id_consentimiento,id_aviso,id_finalidad,autorizado) VALUES($1,$2,$3,$4)', [event.rows[0].id_consentimiento, id_aviso, decision.id, decision.aceptada]);
    await client.query('SELECT lawware.fn_sellar_evento_consentimiento($1,$2)', [event.rows[0].id_consentimiento, token]);
    return { estado: 'CONFIRMADO' };
  });
}

export async function getPreregistration(pool: pg.Pool, token: string) {
  const secretHash = tokenHash(token);
  return transaction(pool, secretHash, async client => {
    const result = await client.query("SELECT p.id_presentacion,p.id_aviso,p.id_usuario,p.fecha_presentacion + interval '24 hours' > clock_timestamp() AS vigente,a.tipo_aviso,a.version,a.contenido,a.fecha_vigencia FROM lawware.aviso_presentacion p JOIN lawware.aviso_privacidad a USING(id_aviso) WHERE p.hash_token_vinculacion=$1", [secretHash]);
    if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND');
    const row = result.rows[0];
    if (!row.vigente) throw new HttpError(410, 'PREREGISTRATION_EXPIRED');
    if (row.id_usuario) return { estado: 'VINCULADO' as const };
    const purposes = await client.query('SELECT f.id_finalidad,f.nombre,f.descripcion,af.es_necesaria_servicio,af.requiere_consentimiento,af.orden FROM lawware.aviso_finalidad af JOIN lawware.finalidad_tratamiento f USING(id_finalidad) WHERE af.id_aviso=$1 ORDER BY af.orden', [row.id_aviso]);
    const expected = await client.query('SELECT count(*)::int AS total FROM lawware.aviso_finalidad WHERE id_aviso=$1 AND requiere_consentimiento', [row.id_aviso]);
    const event = await client.query("SELECT id_consentimiento FROM lawware.consentimiento WHERE id_presentacion=$1 AND tipo_evento='DECISION' AND hash_evidencia IS NOT NULL", [row.id_presentacion]);
    const choices = event.rowCount ? (await client.query('SELECT id_finalidad,autorizado FROM lawware.consentimiento_finalidad WHERE id_consentimiento=$1 ORDER BY id_finalidad', [event.rows[0].id_consentimiento])).rows : [];
    return { aviso: { id_aviso: row.id_aviso, tipo_aviso: row.tipo_aviso, version: row.version, contenido: row.contenido, fecha_vigencia: row.fecha_vigencia, finalidades: purposes.rows }, decisiones: choices, confirmado: !!event.rowCount || expected.rows[0].total === 0, decisiones_requeridas: expected.rows[0].total > 0, entorno: 'DESARROLLO_LOCAL' };
  });
}

export async function linkVerifiedRegistration(authPool: pg.Pool, privacyPool: pg.Pool, sub: string, token: string, context: TransactionContext) {
  const existingUser = await findByAuth0Sub(authPool, sub, context);
  const current = await getPreregistration(privacyPool, token);
  if ('estado' in current) {
    if (current.estado !== 'VINCULADO' || !existingUser || !['PENDIENTE_REGISTRO','ACTIVO'].includes(existingUser.estado)) throw new HttpError(409, 'ACCOUNT_NOT_ELIGIBLE');
    return transaction(privacyPool, tokenHash(token), async client => {
      const presentation = await client.query<{id_presentacion:string;id_usuario:string|null}>("SELECT id_presentacion,id_usuario FROM lawware.aviso_presentacion WHERE hash_token_vinculacion=$1 AND fecha_presentacion + interval '24 hours' > clock_timestamp() FOR UPDATE", [tokenHash(token)]);
      const linkedPresentation = presentation.rows[0];
      if (!linkedPresentation || linkedPresentation.id_usuario !== existingUser.id_usuario) throw new HttpError(409, 'OPERATION_CONFLICT');
      await client.query("SELECT set_config('app.user_id',$1,true)", [existingUser.id_usuario]);
      const result = await client.query<{estado:string}>('SELECT lawware.fn_completar_registro_academico($1,$2,$3) AS estado', [linkedPresentation.id_presentacion, existingUser.id_usuario, token]);
      return { estado:result.rows[0]!.estado };
    });
  }
  if (!current.confirmado) throw new HttpError(409, 'DECISIONS_REQUIRED');
  const user = await withTransaction(authPool, 'lawware_auth_service', context, async client => {
    const found = await client.query<{id_usuario:string;estado:string}>('SELECT id_usuario,estado FROM lawware.usuario WHERE auth0_id=$1', [sub]);
    if (found.rowCount) return found.rows[0];
    const syntheticEmail = `registro-${hash(sub)}@example.invalid`;
    const inserted = await client.query<{id_usuario:string;estado:string}>("INSERT INTO lawware.usuario(auth0_id,nombre,correo,estado) VALUES($1,'Estudiante de laboratorio',$2,'PENDIENTE_REGISTRO') ON CONFLICT(auth0_id) DO NOTHING RETURNING id_usuario,estado", [sub, syntheticEmail]);
    if (inserted.rowCount) return inserted.rows[0];
    return (await client.query<{id_usuario:string;estado:string}>('SELECT id_usuario,estado FROM lawware.usuario WHERE auth0_id=$1', [sub])).rows[0];
  });
  if (!user || !['PENDIENTE_REGISTRO','ACTIVO'].includes(user.estado)) throw new HttpError(409, 'ACCOUNT_NOT_ELIGIBLE');
  return transaction(privacyPool, tokenHash(token), async client => {
    const presentation = await client.query('SELECT id_presentacion,id_usuario FROM lawware.aviso_presentacion WHERE hash_token_vinculacion=$1 AND fecha_presentacion + interval \'24 hours\' > clock_timestamp() FOR UPDATE', [tokenHash(token)]);
    const pendingPresentation = presentation.rows[0];
    if (!pendingPresentation) throw new HttpError(404, 'NOT_FOUND');
    if (pendingPresentation.id_usuario) throw new HttpError(409, 'OPERATION_CONFLICT');
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id_usuario]);
    const result = await client.query<{estado:string}>('SELECT lawware.fn_completar_registro_academico($1,$2,$3) AS estado', [pendingPresentation.id_presentacion, user.id_usuario, token]);
    return { estado:result.rows[0]!.estado };
  });
}
