// Uso manual únicamente tras autorización específica de vinculación Auth0.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';

if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_ADMIN_LINK!=='df947f855786')throw new Error('Requiere laboratorio y autorización explícitos');
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const owner=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:'lawware_admin_lab_df947f855786'});
const academic=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:'lawware_dev_synthetic_592521a650e0'});
let hidden=false;const output=new Writable({write(chunk,_encoding,done){if(!hidden)process.stderr.write(chunk);done();}});
const rl=createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY});
try {
  await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;
  if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster incorrecto');
  await owner.connect();process.stderr.write('Sub verificado de identidad sintética independiente (entrada oculta): ');hidden=true;const sub=(await rl.question('')).trim();hidden=false;process.stderr.write('\n');
  if(!sub||sub.length>255||sub.startsWith('auth0|admin-fixture')||[...sub].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))throw new Error('Entrada inválida');
  await academic.connect();
  if((await academic.query('SELECT EXISTS(SELECT 1 FROM lawware.usuario WHERE auth0_id=$1) AS existe',[sub])).rows[0].existe)throw new Error('La identidad corresponde a una cuenta académica existente');
  if((await rl.question('Escriba VINCULAR para confirmar: ')).trim()!=='VINCULAR')throw new Error('Sin confirmación');
  await owner.query('BEGIN');
  try {
    const role=await owner.query("SELECT array_agg(p.codigo ORDER BY p.codigo) AS permisos,bool_and(p.estado='ACTIVO') AS activos FROM lawware.usuario_rol ur JOIN lawware.rol r USING(id_rol) JOIN lawware.rol_permiso rp USING(id_rol) JOIN lawware.permiso p USING(id_permiso) WHERE ur.id_usuario='80000000-0000-4000-8000-000000000001' AND ur.estado='ACTIVO' AND r.estado='ACTIVO'");
    const expected=['ADMIN_CONTENT_PUBLISH','ADMIN_CONTENT_READ','ADMIN_LESSON_CREATE','ADMIN_LESSON_EDIT','ADMIN_MODULE_CREATE','ADMIN_MODULE_EDIT'];
    if(!role.rows[0].activos||JSON.stringify(role.rows[0].permisos)!==JSON.stringify(expected))throw new Error('Capacidades inesperadas');
    const result=await owner.query("UPDATE lawware.usuario SET auth0_id=$1 WHERE id_usuario='80000000-0000-4000-8000-000000000001' AND auth0_id='auth0|admin-fixture' AND estado='ACTIVO'",[sub]);
    if(result.rowCount!==1)throw new Error('Identidad no elegible o ya vinculada');
    await owner.query('COMMIT');console.log('Vinculación administrativa del laboratorio confirmada.');
  }catch(e){await owner.query('ROLLBACK');throw e;}
}catch{console.error('No se confirmó la vinculación; no se muestran identificadores.');process.exitCode=1;}
finally{rl.close();await academic.end().catch(()=>{});await owner.end().catch(()=>{});await probe.end().catch(()=>{});}
