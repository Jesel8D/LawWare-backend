import { expect, it, vi } from 'vitest';
import type pg from 'pg';
import { getPreregistration, saveDecisions, startPreregistration } from '../../src/modules/privacy/infrastructure/preregistration.js';

it('rechaza una sesión vencida y revierte sin escribir evidencia', async () => {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('pg_catalog.pg_roles')) return { rows:[{ privileged:false, expected_role:true, owner_member:false, cross_role:false }] };
    if (sql.includes('FROM lawware.aviso_presentacion')) return { rowCount:1, rows:[{ vigente:false, tipo_aviso:'INTEGRAL' }] };
    return { rows:[] };
  });
  const pool = { connect:async () => ({ query, release:vi.fn() }) } as unknown as pg.Pool;
  const token = 'a'.repeat(43);
  await expect(startPreregistration(pool, token, 'INTEGRAL', '127.0.0.1')).rejects.toMatchObject({ status:410 });
  await expect(saveDecisions(pool, token, [])).rejects.toMatchObject({ status:410 });
  await expect(getPreregistration(pool, token)).rejects.toMatchObject({ status:410 });
  expect(query.mock.calls.filter(([sql]) => sql === 'ROLLBACK')).toHaveLength(3);
  expect(query.mock.calls.some(([sql]) => sql.startsWith('INSERT'))).toBe(false);
});
