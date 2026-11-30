import { randomBytes } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import pg from 'pg';

if (process.env.NODE_ENV !== 'development' || process.env.LAWWARE_INIT_INTEGRATED !== '1') throw new Error('Requiere autorización explícita de laboratorio');
const suffix = randomBytes(6).toString('hex');
const db = `lawware_backend_test_${suffix}`;
const roles = { auth:`lw_int_auth_${suffix}`, app:`lw_int_app_${suffix}`, progress:`lw_int_progress_${suffix}`, privacy:`lw_int_privacy_${suffix}` };
const admin = new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
const createdRoles = []; let created = false;
try {
  await admin.connect();
  const directory = (await admin.query('SHOW data_directory')).rows[0]?.data_directory;
  if (!directory || await realpath(directory) !== await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster inesperado');
  await admin.query(`CREATE DATABASE "${db}" OWNER lawware_migrador`); created = true;
  for (const [key,technical] of [['auth','lawware_auth_service'],['app','lawware_app'],['progress','lawware_progress_service'],['privacy','lawware_privacy_service']]) {
    await admin.query(`CREATE ROLE "${roles[key]}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`); createdRoles.push(roles[key]);
    await admin.query(`GRANT ${technical} TO "${roles[key]}"`);
  }
  const env = {...process.env,PGHOST:'127.0.0.1',PGPORT:'55439',PGUSER:'lawware_migrador',PGDATABASE:db,PGCLIENTENCODING:'UTF8'};
  for (const key of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGPASSWORD','PGPASSFILE']) delete env[key];
  const files = ['../LawWare-database/sql/baseline/LawWare_v2_00_esquema.sql','../LawWare-database/sql/baseline/LawWare_v2_01_integridad.sql','../LawWare-database/sql/baseline/LawWare_v2_02_seguridad_rls.sql','../LawWare-database/sql/migrations/v2.1/01_migracion_trazabilidad_auditoria_v2_1.sql','docs/proposals/03_vertical_academico_REVISION.sql'];
  for (const file of files) {
    const result=spawnSync('C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe',['-X','-q','-v','ON_ERROR_STOP=1','-f',resolve(file)],{env,encoding:'utf8'});
    if(result.status!==0) throw new Error('No se pudo instalar el SQL de laboratorio');
  }
  const owner=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:db});
  await owner.connect();
  try {
    await owner.query("INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES('90000000-0000-4000-8000-000000000001','auth0|fixture-a','Usuario sintético','fixture@example.invalid','ACTIVO')");
    const fixture=spawnSync('C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe',['-X','-q','-v','ON_ERROR_STOP=1','-f',resolve('tests/fixtures/academico-minimo.sql')],{env,encoding:'utf8'});
    if(fixture.status!==0) throw new Error('No se pudieron cargar fixtures académicos');
    await owner.query("INSERT INTO lawware.aviso_privacidad(id_aviso,version,tipo_aviso,contenido,hash_contenido,creado_por) VALUES('96000000-0000-4000-8000-000000000001','0-lab','INTEGRAL','AVISO SINTÉTICO DE LABORATORIO',encode(sha256(convert_to('AVISO SINTÉTICO DE LABORATORIO','UTF8')),'hex'),'90000000-0000-4000-8000-000000000001')");
    await owner.query("INSERT INTO lawware.finalidad_tratamiento(id_finalidad,codigo,nombre,descripcion) VALUES('97000000-0000-4000-8000-000000000001','LAB_A','Finalidad sintética A','Solo laboratorio'),('97000000-0000-4000-8000-000000000002','LAB_B','Finalidad sintética B','Solo laboratorio')");
    await owner.query("INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,requiere_consentimiento,orden) VALUES('96000000-0000-4000-8000-000000000001','97000000-0000-4000-8000-000000000001',true,1),('96000000-0000-4000-8000-000000000001','97000000-0000-4000-8000-000000000002',true,2)");
    await owner.query("UPDATE lawware.aviso_privacidad SET estado='VIGENTE',fecha_publicacion=clock_timestamp() WHERE id_aviso='96000000-0000-4000-8000-000000000001'");
  } finally { await owner.end(); }
  console.log(`Base integrada: ${db}`);
  for (const key of Object.keys(roles)) console.log(`Rol ${key}: ${roles[key]}`);
  console.log('Recursos conservados para demostración. No se creó ninguna cuenta Auth0.');
} catch {
  console.error(`Preparación incompleta; recursos conservados para revisión: ${created ? db : 'sin base'}, roles ${createdRoles.join(', ')}`);
  process.exitCode=1;
} finally { await admin.end().catch(()=>{}); }
