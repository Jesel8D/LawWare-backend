import { describe,expect,it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
const db='lawware_admin_lab_b1069194a4ee';
const url=(role:string,database=db)=>`postgresql://${role}@127.0.0.1:55439/${database}`;
const env={NODE_ENV:'development',HOST:'127.0.0.1',LAWWARE_ADMIN_LAB:'1',LAWWARE_PRIVACY_LAB:'1',LAWWARE_DILEMMA_LAB:'1',AUTH_DATABASE_URL:url('auth'),APP_DATABASE_URL:url('app'),PROGRESS_DATABASE_URL:url('progress'),EDITOR_DATABASE_URL:url('editor'),USER_ADMIN_DATABASE_URL:url('users'),PRIVACY_DATABASE_URL:url('privacy')};
describe('configuración integrada local',()=>{
  it('habilita servicios separados en la base aprobada',()=>{const c=loadConfig(env);expect(c.integratedLab).toBe(true);expect(c.privacyDatabaseUrl).toBeTruthy();expect(c.editorDatabaseUrl).toBeTruthy();expect(c.dilemmaLab).toBe(true);});
  it('abre autorregistro local sin depender de pools administrativos',()=>{const open={...env,LAWWARE_OPEN_ACADEMIC_REGISTRATION:'1'};expect(loadConfig(open).registrationOpen).toBe(true);expect(loadConfig(env).registrationOpen).toBe(false);const privacyOnly={...open,LAWWARE_ADMIN_LAB:'0',LAWWARE_DILEMMA_LAB:'0',EDITOR_DATABASE_URL:undefined,USER_ADMIN_DATABASE_URL:undefined};const config=loadConfig(privacyOnly);expect(config.registrationOpen).toBe(true);expect(config.integratedLab).toBeUndefined();expect(config.editorDatabaseUrl).toBeUndefined();expect(()=>loadConfig({...privacyOnly,LAWWARE_PRIVACY_LAB:'0'})).toThrow();expect(()=>loadConfig({...open,NODE_ENV:'production'})).toThrow();});
  it('rechaza otra base, una identidad compartida y producción',()=>{expect(()=>loadConfig({...env,PRIVACY_DATABASE_URL:url('privacy','lawware_backend_test_72606d5cff36')})).toThrow();expect(()=>loadConfig({...env,PRIVACY_DATABASE_URL:url('app')})).toThrow();expect(()=>loadConfig({...env,NODE_ENV:'production'})).toThrow();});
});
