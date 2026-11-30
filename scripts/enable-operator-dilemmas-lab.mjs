import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';
if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_ENABLE_DILEMMAS!=='b1069194a4ee')throw new Error('Se requiere autorización explícita');
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'}),owner=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:'lawware_admin_lab_b1069194a4ee'});
try{await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster incorrecto');await owner.connect();await owner.query('BEGIN');try{
  const actor='80000000-0000-4000-8000-000000000001';const check=await owner.query("SELECT 1 FROM lawware.usuario WHERE id_usuario=$1 AND estado='ACTIVO' AND auth0_id IS NOT NULL AND auth0_id<>'auth0|admin-fixture' FOR UPDATE",[actor]);if(check.rowCount!==1)throw new Error('Operador no elegible');
  let role=await owner.query("SELECT id_rol FROM lawware.rol WHERE codigo='DILEMA_PARTICIPANTE_LAB' FOR UPDATE");
  if(!role.rowCount)role=await owner.query("INSERT INTO lawware.rol(codigo,nombre,descripcion) VALUES('DILEMA_PARTICIPANTE_LAB','Participante de dilemas de laboratorio','Solo lectura y decisiones propias') RETURNING id_rol");
  await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT $1,id_permiso FROM lawware.permiso WHERE codigo IN ('DILEMMA_READ','DILEMMA_RESPOND') ON CONFLICT DO NOTHING",[role.rows[0].id_rol]);
  const perms=await owner.query("SELECT array_agg(p.codigo ORDER BY p.codigo) AS codigos,bool_and(p.estado='ACTIVO') AS activos FROM lawware.rol_permiso rp JOIN lawware.permiso p USING(id_permiso) WHERE rp.id_rol=$1",[role.rows[0].id_rol]);
  if(!perms.rows[0].activos||JSON.stringify(perms.rows[0].codigos)!==JSON.stringify(['DILEMMA_READ','DILEMMA_RESPOND']))throw new Error('Rol inesperado');
  await owner.query("INSERT INTO lawware.usuario_rol(id_usuario,id_rol) VALUES($1,$2) ON CONFLICT (id_usuario,id_rol) WHERE estado='ACTIVO' DO NOTHING",[actor,role.rows[0].id_rol]);
  await owner.query('COMMIT');console.log('Dos capacidades de dilemas concedidas en el laboratorio independiente.');
}catch(e){await owner.query('ROLLBACK');throw e;}}catch{console.error('No se confirmó la asignación de permisos.');process.exitCode=1;}finally{await owner.end().catch(()=>{});await probe.end().catch(()=>{});}
