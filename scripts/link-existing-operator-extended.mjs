// Ejecución administrativa explícitamente autorizada; nunca imprime el sujeto.
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';
if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_LINK_EXTENDED!=='b1069194a4ee')throw new Error('Autorización local explícita requerida');
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const source=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:'lawware_admin_lab_df947f855786'});
const target=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:'lawware_admin_lab_b1069194a4ee'});
try{
  await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster incorrecto');
  await source.connect();await target.connect();
  const original=await source.query("SELECT auth0_id FROM lawware.usuario WHERE id_usuario='80000000-0000-4000-8000-000000000001' AND estado='ACTIVO' AND auth0_id IS NOT NULL AND auth0_id<>'auth0|admin-fixture'");if(original.rowCount!==1)throw new Error('Operador de origen no disponible');
  await target.query('BEGIN');try{
    const role=await target.query("SELECT array_agg(p.codigo ORDER BY p.codigo) AS codigos,bool_and(p.estado='ACTIVO') AS activos FROM lawware.usuario_rol ur JOIN lawware.rol r USING(id_rol) JOIN lawware.rol_permiso rp USING(id_rol) JOIN lawware.permiso p USING(id_permiso) WHERE ur.id_usuario='80000000-0000-4000-8000-000000000001' AND ur.estado='ACTIVO' AND r.estado='ACTIVO'");
    const expected=['ADMIN_CONTENT_PUBLISH','ADMIN_CONTENT_READ','ADMIN_DILEMMA_CREATE','ADMIN_DILEMMA_PUBLISH','ADMIN_DILEMMA_READ','ADMIN_LESSON_CREATE','ADMIN_LESSON_EDIT','ADMIN_MODULE_CREATE','ADMIN_MODULE_EDIT','ADMIN_ROLES_READ','ADMIN_USERS_ACTIVATE','ADMIN_USERS_READ'];
    if(!role.rows[0].activos||JSON.stringify(role.rows[0].codigos)!==JSON.stringify(expected))throw new Error('Alcance inesperado');
    const result=await target.query("UPDATE lawware.usuario SET auth0_id=$1 WHERE id_usuario='80000000-0000-4000-8000-000000000001' AND auth0_id='auth0|admin-fixture' AND estado='ACTIVO'",[original.rows[0].auth0_id]);
    if(result.rowCount!==1)throw new Error('Destino no disponible');
    await target.query('COMMIT');console.log('Operador vinculado en el nuevo laboratorio con las capacidades autorizadas.');
  }catch(e){await target.query('ROLLBACK');throw e;}
}catch{console.error('No se confirmó la vinculación; no se muestran identificadores.');process.exitCode=1;}
finally{await target.end().catch(()=>{});await source.end().catch(()=>{});await probe.end().catch(()=>{});}
