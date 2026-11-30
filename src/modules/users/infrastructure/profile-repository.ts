import type pg from 'pg';
import { withTransaction, type TransactionContext } from '../../../infrastructure/database/transaction.js';

export type OwnProfile = { nombre: string; correo: string; estado: 'ACTIVO' };

export async function findOwnProfile(pool: pg.Pool, sub: string, context: TransactionContext): Promise<OwnProfile | null> {
  return withTransaction(pool, 'lawware_auth_service', context, async client => {
    const result = await client.query<OwnProfile>(
      "SELECT nombre, correo, estado FROM lawware.usuario WHERE auth0_id = $1 AND estado = 'ACTIVO'", [sub],
    );
    return result.rows[0] ?? null;
  });
}
