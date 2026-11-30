import { randomBytes } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';
import { startPreregistration,saveDecisions,linkVerifiedRegistration } from '../dist/modules/privacy/infrastructure/preregistration.js';
if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_USERS_FIXTURE!=='b1069194a4ee')throw new Error('Solo laboratorio independiente');
const db='lawware_admin_lab_b1069194a4ee',probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'}),auth=new pg.Pool({host:'127.0.0.1',port:55439,user:'lw_ad_auth_b1069194a4ee',database:db}),privacy=new pg.Pool({host:'127.0.0.1',port:55439,user:'lw_ad_privacy_b1069194a4ee',database:db});
try{await probe.connect();const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local')))throw new Error('Clúster incorrecto');
  const client=await auth.connect();try{const exists=await client.query("SELECT 1 FROM lawware.usuario WHERE auth0_id='auth0|browser-pending-fixture'");if(exists.rowCount)throw new Error('Fixture ya existente');}finally{client.release();}
  const session=randomBytes(32).toString('base64url');await startPreregistration(privacy,session,'INTEGRAL','127.0.0.1');await saveDecisions(privacy,session,[{id:'87000000-0000-4000-8000-000000000001',aceptada:false}]);
  await linkVerifiedRegistration(auth,privacy,'auth0|browser-pending-fixture',session,{requestId:'00000000-0000-4000-8000-000000000001',correlationId:'00000000-0000-4000-8000-000000000002',service:'lawware-auth'});console.log('Cuenta sintética pendiente preparada con evidencia sellada.');
}catch{console.error('No se confirmó la preparación; no se muestran identificadores.');process.exitCode=1;}finally{await auth.end();await privacy.end();await probe.end().catch(()=>{});}
