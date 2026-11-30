// Solo ejecutar con autorización específica para el laboratorio académico conservado.
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import console from 'node:console';
import process from 'node:process';
import pg from 'pg';
import { cargarCatalogo } from './catalogo-provisional.mjs';

if (process.env.NODE_ENV!=='development' || process.env.LAWWARE_CATALOGO_CONFIRM!=='ACADEMICO_592521a650e0') throw new Error('Falta confirmación explícita de laboratorio académico');
const db='lawware_dev_synthetic_592521a650e0';
const client=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:db});
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const tables=[['usuario','id_usuario'],['modulo','id_modulo'],['leccion','id_leccion'],['leccion_version','id_leccion_version']];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
let stage='conexión';
let committed=false;
try {
  await probe.connect();
  const directory=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;
  if(!directory || await realpath(directory)!==await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster incorrecto');
  await client.connect();
  const author='90000000-0000-4000-8000-000000000001';
  stage='verificación del autor';
  if(!(await client.query("SELECT 1 FROM lawware.usuario WHERE id_usuario=$1 AND estado='ACTIVO'",[author])).rowCount) throw new Error('Autor sintético no disponible');
  const snapshots=[];
  stage='lectura de integridad';
  for(const [table,key] of tables) {
    const result=await client.query(`SELECT * FROM lawware.${table} ORDER BY ${key}`);
    snapshots.push({table,key,ids:result.rows.map(row=>row[key]),hash:digest(result.rows),count:result.rowCount});
  }
  const advances=await client.query('SELECT * FROM lawware.avance_leccion ORDER BY id_usuario,id_leccion_version');
  const advanceHash=digest(advances.rows);
  stage='carga transaccional';
  await cargarCatalogo(client,author,async c=>{
    for(const item of snapshots) {
      const after=await c.query(`SELECT * FROM lawware.${item.table} WHERE ${item.key}=ANY($1::uuid[]) ORDER BY ${item.key}`,[item.ids]);
      if(digest(after.rows)!==item.hash) throw new Error('Los registros anteriores cambiaron');
    }
    const after=await c.query('SELECT * FROM lawware.avance_leccion ORDER BY id_usuario,id_leccion_version');
    if(digest(after.rows)!==advanceHash) throw new Error('Los avances anteriores cambiaron');
  });
  committed=true;
  console.log('Catálogo provisional confirmado en laboratorio académico.');
  for(const item of snapshots) console.log(`Registros previos conservados: ${item.table} ${item.count}; SHA-256 ${item.hash}`);
  console.log(`Avances previos conservados: ${advances.rowCount}; SHA-256 ${advanceHash}`);
  const result=await client.query("SELECT (SELECT count(*) FROM lawware.modulo WHERE estado='PUBLICADO') AS modulos,(SELECT count(*) FROM lawware.leccion_version WHERE estado='PUBLICADA') AS lecciones");
  console.log(`Total publicado: módulos ${result.rows[0].modulos}, lecciones ${result.rows[0].lecciones}.`);
} catch (error) { console.error(`${committed?'La carga se confirmó, pero falló la verificación posterior':'No se confirmó la carga'}. Etapa: ${stage}; código: ${typeof error?.code==='string' && /^[0-9A-Z]{5}$/.test(error.code)?error.code:'CONTROL_LOCAL'}.`); process.exitCode=1; }
finally { await client.end().catch(()=>{}); await probe.end().catch(()=>{}); }
