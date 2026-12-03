import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import type { LocalAuth } from '../../src/modules/auth/local-auth.js';

const activeId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const pendingId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const quiet={info:vi.fn(),error:vi.fn()};

function fixture() {
  const query=vi.fn(async (sql:string, params?:unknown[])=>{
    if(sql.includes('pg_catalog.pg_roles'))return {rows:[{privileged:false,expected_role:true,owner_member:false,cross_role:false}]};
    if(sql.includes('SELECT nombre, correo, estado'))return {rows:[{nombre:'Estudiante',correo:'estudiante@example.invalid',estado:'ACTIVO'}]};
    if(sql.includes('WHERE id_usuario = $1::uuid')) {
      if(params?.[0]===activeId)return {rows:[{id_usuario:activeId,estado:'ACTIVO'}]};
      if(params?.[0]===pendingId)return {rows:[{id_usuario:pendingId,estado:'PENDIENTE_REGISTRO'}]};
    }
    return {rows:[]};
  });
  const client={query,release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)} as unknown as pg.Pool;
  const localAuth={api:{getSession:vi.fn(async({headers}:{headers:Headers})=>{
    const cookie=headers.get('cookie')??'';
    if(cookie.includes('session=active'))return {user:{id:activeId},session:{id:'session'}};
    if(cookie.includes('session=pending'))return {user:{id:pendingId},session:{id:'session'}};
    return null;
  })}} as unknown as LocalAuth;
  return {pool,localAuth,query};
}

describe('sesiones locales',()=>{
  it('resuelve el usuario desde la cookie validada y devuelve el perfil mínimo',async()=>{
    const {pool,localAuth,query}=fixture();
    const app=createApp(loadConfig({NODE_ENV:'test'}),{authPool:pool,localAuth,logger:quiet});
    const response=await request(app).get('/api/v1/users/me').set('Cookie','session=active');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({nombre:'Estudiante',correo:'estudiante@example.invalid',estado:'ACTIVO'});
    expect(query).toHaveBeenCalledWith(expect.stringContaining('id_usuario = $1::uuid'),[activeId]);
  });
  it('deniega sesiones ausentes y mantiene pendientes sin permisos académicos',async()=>{
    const {pool,localAuth}=fixture();
    const app=createApp(loadConfig({NODE_ENV:'test'}),{authPool:pool,localAuth,logger:quiet});
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Cookie','session=pending')).status).toBe(403);
    expect((await request(app).get('/api/v1/auth/status').set('Cookie','session=pending')).body).toEqual({estado:'PENDIENTE_REGISTRO'});
  });
  it('falla cerrado cuando la sesión no está configurada',async()=>{
    const app=createApp(loadConfig({NODE_ENV:'test'}),{logger:quiet});
    expect((await request(app).get('/api/v1/auth/me').set('Cookie','fake=yes')).status).toBe(503);
  });
});
