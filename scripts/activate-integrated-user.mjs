import { createInterface } from 'node:readline/promises';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';
import { activateIntegratedUser } from './lib/activate-integrated-user.mjs';

const db=process.env.LAWWARE_INTEGRATED_DATABASE ?? '';
if (process.env.NODE_ENV !== 'development' || !/^lawware_backend_test_[a-f0-9]{12}$/.test(db)) throw new Error('Solo laboratorio desechable autorizado');
const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const owner=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:db});
let ocultar=false;
const salida=new Writable({write(chunk, _encoding, done) { if (!ocultar) process.stderr.write(chunk); done(); }});
const rl=createInterface({input:process.stdin,output:salida,terminal:!!process.stdin.isTTY});
try {
  await probe.connect();
  const directory=(await probe.query('SHOW data_directory')).rows[0]?.data_directory;
  if(!directory || await realpath(directory)!==await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster incorrecto');
  await owner.connect();
  process.stderr.write('Sub verificado de cuenta sintética (entrada oculta): ');
  ocultar=true;
  const sub=(await rl.question('')).trim();
  ocultar=false; process.stderr.write('\n');
  const confirm=(await rl.question('Escriba ACTIVAR para confirmar: ')).trim();
  if(confirm!=='ACTIVAR') throw new Error('Sin confirmación');
  await activateIntegratedUser(owner,sub);
  console.log('Activación de laboratorio y permisos académicos confirmados.');
} catch { console.error('No se completó la activación; no se muestran identificadores.'); process.exitCode=1; }
finally { rl.close(); await probe.end().catch(()=>{}); await owner.end().catch(()=>{}); }
