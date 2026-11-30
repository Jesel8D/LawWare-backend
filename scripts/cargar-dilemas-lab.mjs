import process from 'node:process';
import console from 'node:console';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import { casos } from './fixtures/dilemas-provisionales.mjs';
import { withTransaction } from '../dist/infrastructure/database/transaction.js';
import { requireCapability } from '../dist/modules/authorization/application/capabilities.js';
import { create,publish } from '../dist/modules/administration/dilemmas.js';

const db=process.env.LAWWARE_DILEMMAS_DATABASE??'';
if(process.env.NODE_ENV!=='development'||!/^lawware_admin_lab_[a-f0-9]{12}$/.test(db)||db==='lawware_admin_lab_df947f855786')throw new Error('Se requiere una base desechable independiente');
const suffix=db.slice(-12),actor='80000000-0000-4000-8000-000000000001';
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const pool=new pg.Pool({host:'127.0.0.1',port:55439,user:`lw_ad_editor_${suffix}`,database:db});
try {
  await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster incorrecto');
  await withTransaction(pool,'lawware_editor_service',{requestId:'00000000-0000-4000-8000-000000000001',correlationId:'00000000-0000-4000-8000-000000000002',service:'lawware-api',userId:actor},async c=>{
    await requireCapability(c,'ADMIN_DILEMMA_CREATE');await requireCapability(c,'ADMIN_DILEMMA_PUBLISH');
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended('lawware-dilemas-sinteticos-v1',0))");
    const m=await c.query("SELECT id_modulo FROM lawware.modulo WHERE titulo='Módulo editado' AND estado='PUBLICADO'");if(m.rowCount!==1)throw new Error('Módulo sintético no disponible');
    for(const [titulo,escenario,a,ra,b,rb] of casos){const existing=await c.query('SELECT estado FROM lawware.dilema_version WHERE titulo=$1',[titulo]);if(existing.rowCount){if(existing.rowCount!==1||existing.rows[0].estado!=='PUBLICADA')throw new Error('Conflicto en caso existente');continue;}const v=await create(c,actor,{id_modulo:m.rows[0].id_modulo,titulo,descripcion:'Caso educativo provisional de laboratorio; sujeto a revisión académica.',escenario,opciones:[{texto:a,retroalimentacion:ra},{texto:b,retroalimentacion:rb}]});await publish(c,v.id_dilema_version);}
  });
  console.log('Cinco dilemas provisionales disponibles; sin duplicación por título.');
}catch{console.error('No se confirmó la carga de dilemas.');process.exitCode=1;}finally{await pool.end();await probe.end().catch(()=>{});}
