// Copia únicamente contenido sintético autorizado; no transfiere identidades ni avances.
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';
if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_TRANSFER_CATALOG!=='AUTORIZADO_B106')throw new Error('Se requiere autorización explícita');
const sourceDb='lawware_dev_synthetic_592521a650e0',targetDb='lawware_admin_lab_b1069194a4ee';
const connect=(database,user)=>new pg.Client({host:'127.0.0.1',port:55439,user,database});
const probe=connect('postgres','postgres'),source=connect(sourceDb,'lawware_migrador'),target=connect(targetDb,'lawware_migrador');
const id=(kind,value)=>{const h=createHash('sha256').update(`lawware-import-v1:${kind}:${value}`).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const protectedTables=[['usuario','id_usuario'],['usuario_rol','id_usuario_rol'],['avance_leccion','id_usuario,id_leccion_version'],['aviso_presentacion','id_presentacion'],['consentimiento','id_consentimiento'],['consentimiento_finalidad','id_consentimiento,id_finalidad'],['sesion_dilema','id_sesion_dilema'],['decision_usuario_dilema','id_decision_usuario']];
let stage='verificación';
try{
  await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster inesperado');
  await source.connect();await target.connect();await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await target.query('BEGIN');
  try{
    await target.query("SELECT pg_advisory_xact_lock(hashtextextended('lawware-transferencia-catalogo-v1',0))");
    const modules=(await source.query('SELECT id_modulo,titulo,descripcion,nivel,estado,orden FROM lawware.modulo ORDER BY id_modulo')).rows;
    const lessons=(await source.query('SELECT id_leccion,id_modulo,orden,estado_general FROM lawware.leccion ORDER BY id_leccion')).rows;
    const versions=(await source.query('SELECT id_leccion_version,id_leccion,numero_version,titulo,contenido,estado,fecha_publicacion FROM lawware.leccion_version ORDER BY id_leccion_version')).rows;
    if(modules.length!==8||lessons.length!==29||versions.length!==29||modules.some(m=>m.estado!=='PUBLICADO')||versions.some(v=>v.estado!=='PUBLICADA'))throw new Error('El catálogo de origen cambió; requiere revisión');
    const author='80000000-0000-4000-8000-000000000002';if(!(await target.query('SELECT 1 FROM lawware.usuario WHERE id_usuario=$1 AND auth0_id=$2',[author,'auth0|student-fixture'])).rowCount)throw new Error('Autor sintético no disponible');
    const before={};for(const [name,order] of protectedTables)before[name]=digest((await target.query(`SELECT to_jsonb(t) AS row FROM lawware.${name} t ORDER BY ${order}`)).rows);
    stage='módulos';
    for(const m of modules){const mapped=id('modulo',m.id_modulo);const old=await target.query('SELECT titulo,descripcion,nivel,estado,orden FROM lawware.modulo WHERE id_modulo=$1',[mapped]);if(old.rowCount){if(digest(old.rows[0])!==digest({titulo:m.titulo,descripcion:m.descripcion,nivel:m.nivel,estado:m.estado,orden:m.orden}))throw new Error('Módulo importado modificado');continue;}await target.query('INSERT INTO lawware.modulo(id_modulo,titulo,descripcion,nivel,estado,orden) VALUES($1,$2,$3,$4,$5,$6)',[mapped,m.titulo,m.descripcion,m.nivel,m.estado,m.orden]);}
    stage='lecciones';
    for(const l of lessons){const mapped=id('leccion',l.id_leccion);const old=await target.query('SELECT id_modulo,orden,estado_general FROM lawware.leccion WHERE id_leccion=$1',[mapped]);const expected={id_modulo:id('modulo',l.id_modulo),orden:l.orden,estado_general:l.estado_general};if(old.rowCount){if(digest(old.rows[0])!==digest(expected))throw new Error('Lección importada modificada');continue;}await target.query('INSERT INTO lawware.leccion(id_leccion,id_modulo,orden,estado_general,creado_por) VALUES($1,$2,$3,$4,$5)',[mapped,expected.id_modulo,l.orden,l.estado_general,author]);}
    stage='versiones';
    for(const v of versions){const mapped=id('version',v.id_leccion_version);const old=await target.query('SELECT id_leccion,numero_version,titulo,contenido,estado FROM lawware.leccion_version WHERE id_leccion_version=$1',[mapped]);const expected={id_leccion:id('leccion',v.id_leccion),numero_version:v.numero_version,titulo:v.titulo,contenido:v.contenido,estado:v.estado};if(old.rowCount){if(digest(old.rows[0])!==digest(expected))throw new Error('Versión importada modificada');continue;}await target.query('INSERT INTO lawware.leccion_version(id_leccion_version,id_leccion,numero_version,titulo,contenido,creado_por) VALUES($1,$2,$3,$4,$5,$6)',[mapped,expected.id_leccion,v.numero_version,v.titulo,v.contenido,author]);await target.query("UPDATE lawware.leccion_version SET estado='PUBLICADA',fecha_publicacion=$2 WHERE id_leccion_version=$1",[mapped,v.fecha_publicacion]);}
    stage='integridad';for(const [name,order] of protectedTables){const after=digest((await target.query(`SELECT to_jsonb(t) AS row FROM lawware.${name} t ORDER BY ${order}`)).rows);if(before[name]!==after)throw new Error('Un registro protegido cambió');}
    const sourceHash=digest({modules,lessons,versions});
    if(process.argv.includes('--dry-run')){await target.query('ROLLBACK');console.log('Ensayo revertido correctamente.');}else{await target.query('COMMIT');console.log('Contenido autorizado incorporado.');}
    await source.query('COMMIT');console.log(`Origen: ${modules.length} módulos, ${versions.length} versiones; SHA-256 ${sourceHash}. Identidades, evidencias y avances del destino sin cambios.`);
  }catch(e){await target.query('ROLLBACK').catch(()=>{});await source.query('ROLLBACK').catch(()=>{});throw e;}
}catch(error){console.error(`No se confirmó el traslado. Etapa ${stage}; código ${typeof error?.code==='string'&&/^[0-9A-Z]{5}$/.test(error.code)?error.code:'CONTROL_LOCAL'}.`);process.exitCode=1;}
finally{await target.end().catch(()=>{});await source.end().catch(()=>{});await probe.end().catch(()=>{});}
