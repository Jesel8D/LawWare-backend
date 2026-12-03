import type pg from 'pg';
import { withTransaction, type TransactionContext } from '../../../infrastructure/database/transaction.js';

export type InternalUser = { id_usuario: string; estado: string };

export async function findById(pool: pg.Pool, userId: string, context: TransactionContext): Promise<InternalUser | null> {
  return withTransaction(pool, 'lawware_auth_service', context, async (client) => {
    const result = await client.query<InternalUser>(
      'SELECT id_usuario, estado FROM lawware.usuario WHERE id_usuario = $1::uuid', [userId],
    );
    return result.rows[0] ?? null;
  });
}
