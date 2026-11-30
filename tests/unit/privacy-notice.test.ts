import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { loadConfig } from '../../src/config/env.js';
import { currentNotice } from '../../src/modules/privacy/infrastructure/notices.js';

describe('consulta de aviso de laboratorio', () => {
  it('solo habilita una base desechable local en desarrollo', () => {
    const url = 'postgresql://fixture@127.0.0.1:55439/lawware_backend_test_123456abcdef';
    expect(loadConfig({ NODE_ENV: 'development', LAWWARE_PRIVACY_LAB: '1', PRIVACY_DATABASE_URL: url }).privacyDatabaseUrl).toBe(url);
    expect(() => loadConfig({ NODE_ENV: 'production', LAWWARE_PRIVACY_LAB: '1', PRIVACY_DATABASE_URL: url })).toThrow();
    expect(() => loadConfig({ NODE_ENV: 'development', HOST: '0.0.0.0', LAWWARE_PRIVACY_LAB: '1', PRIVACY_DATABASE_URL: url })).toThrow();
    expect(() => loadConfig({ NODE_ENV: 'development', LAWWARE_PRIVACY_LAB: '1', PRIVACY_DATABASE_URL: `${url}?host=example.invalid` })).toThrow();
    expect(() => loadConfig({ NODE_ENV: 'development', LAWWARE_PRIVACY_LAB: '1', PRIVACY_DATABASE_URL: 'postgresql://fixture@127.0.0.1:55439/lawware_dev_synthetic_123456abcdef' })).toThrow();
  });
  it('consulta la regla canónica de estado y devuelve las finalidades en orden', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('pg_catalog.pg_roles')) return { rows: [{ privileged: false, expected_role: true, owner_member: false, cross_role: false }] };
      if (sql.includes('FROM lawware.aviso_privacidad')) return { rowCount: 1, rows: [{ id_aviso: 'fixture', contenido: 'sintético' }] };
      if (sql.includes('FROM lawware.aviso_finalidad')) return { rows: [{ nombre: 'sintética', orden: 1 }] };
      return { rows: [] };
    });
    const release = vi.fn();
    const pool = { connect: async () => ({ query, release }) } as unknown as pg.Pool;
    expect(await currentNotice(pool, 'INTEGRAL')).toMatchObject({ entorno: 'DESARROLLO_LOCAL', finalidades: [{ orden: 1 }] });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('estado=$2'), ['INTEGRAL', 'VIGENTE']);
    expect(query).toHaveBeenCalledWith('COMMIT');
    expect(release).toHaveBeenCalledWith(false);
  });
  it('devuelve 404 y revierte si no hay aviso', async () => {
    const query = vi.fn(async (sql: string) => sql.includes('pg_catalog.pg_roles') ? { rows: [{ privileged: false, expected_role: true, owner_member: false, cross_role: false }] } : sql.includes('FROM lawware.aviso_privacidad') ? { rowCount: 0, rows: [] } : { rows: [] });
    const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as pg.Pool;
    await expect(currentNotice(pool, 'INTEGRAL')).rejects.toMatchObject({ status: 404 });
    expect(query).toHaveBeenCalledWith('ROLLBACK');
  });
});
