import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type pg from 'pg';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { createPool } from '../../src/infrastructure/database/pool.js';
import { createLocalAuth } from '../../src/modules/auth/local-auth.js';

const connection=process.env.LAWWARE_TEST_LOCAL_AUTH_URL;
const suite=describe.skipIf(!connection);
let pool:pg.Pool;
let app:ReturnType<typeof createApp>;

suite('autenticación local contra PostgreSQL aislado',()=>{
  beforeAll(()=>{
    const config=loadConfig({NODE_ENV:'test',LAWWARE_AUTH_SECRET:'prueba-local-segura-con-mas-de-treinta-y-dos-caracteres',LAWWARE_AUTH_BASE_URL:'http://127.0.0.1:3001',LAWWARE_LOCAL_AUTH_ENABLED:'1',AUTH_DATABASE_URL:connection,CORS_ORIGINS:'http://127.0.0.1:3000'});
    pool=createPool(connection!,1,{postgresOptions:'-c search_path=lawware,public'});
    const localAuth=createLocalAuth(config,pool);
    app=createApp(config,{authPool:pool,localAuth,logger:{info(){},error(){}}});
  });
  afterAll(async()=>{await pool?.end();});

  it('consulta sesión sin cookie y falla cerrado',async()=>{
    const response=await request(app).get('/api/v1/authentication/get-session');
    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });

  it('impide crear cuentas sin aceptar aviso y prerregistro válidos',async()=>{
    const response=await request(app).post('/api/v1/authentication/sign-up/email')
      .set('Origin','http://127.0.0.1:3000')
      .send({name:'Persona de prueba',email:'persona@example.invalid',password:'ContrasenaSegura123!'});
    expect(response.status).toBe(503);
  });

  it('consulta el almacén mapeado sin emitir errores internos ante correo desconocido',async()=>{
    const response=await request(app).post('/api/v1/authentication/sign-in/email')
      .set('Origin','http://127.0.0.1:3000')
      .send({email:'ausente@example.invalid',password:'ContrasenaSegura123!'});
    expect(response.status).toBe(401);
  });
});
