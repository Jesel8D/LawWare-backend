import type pg from 'pg';
import { assertRuntimeRole } from '../../../infrastructure/database/pool.js';
import { HttpError } from '../../../shared/errors/http-error.js';

// Lectura de laboratorio: coincide con el trigger canónico (estado VIGENTE).
export async function currentNotice(pool: pg.Pool, type: string) {
  const client = await pool.connect();
  let transaction = false;
  let discard = false;
  try {
    await assertRuntimeRole(client, 'lawware_privacy_service');
    await client.query('BEGIN READ ONLY'); transaction = true;
    const notice = await client.query('SELECT id_aviso,tipo_aviso,version,contenido,fecha_vigencia FROM lawware.aviso_privacidad WHERE tipo_aviso=$1 AND estado=$2', [type, 'VIGENTE']);
    if (!notice.rowCount) throw new HttpError(404, 'NOT_FOUND');
    const purposes = await client.query('SELECT f.id_finalidad,f.nombre,f.descripcion,af.es_necesaria_servicio,af.requiere_consentimiento,af.orden FROM lawware.aviso_finalidad af JOIN lawware.finalidad_tratamiento f USING(id_finalidad) WHERE af.id_aviso=$1 ORDER BY af.orden', [notice.rows[0].id_aviso]);
    await client.query('COMMIT'); transaction = false;
    return { ...notice.rows[0], finalidades: purposes.rows, entorno: 'DESARROLLO_LOCAL' };
  } catch (error) {
    if (transaction) { try { await client.query('ROLLBACK'); } catch { discard = true; } } else discard = true;
    throw error;
  } finally { client.release(discard); }
}
