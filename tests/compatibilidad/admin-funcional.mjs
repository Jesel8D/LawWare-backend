import { randomBytes } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import console from 'node:console';
import assert from 'node:assert/strict';
import pg from 'pg';
import request from 'supertest';
import { exportJWK,generateKeyPair,SignJWT } from 'jose';
import { createApp } from '../../dist/app.js';
import { loadConfig } from '../../dist/config/env.js';
import { startPreregistration,saveDecisions,linkVerifiedRegistration } from '../../dist/modules/privacy/infrastructure/preregistration.js';

if(process.env.NODE_ENV!=='development'||process.env.LAWWARE_INIT_ADMIN!=='1') throw new Error('Requiere habilitación explícita de laboratorio');
const suffix=randomBytes(6).toString('hex'), db=`lawware_admin_lab_${suffix}`;
const extended=process.env.LAWWARE_EXTENDED==='1';
const names={auth:`lw_ad_auth_${suffix}`,app:`lw_ad_app_${suffix}`,editor:`lw_ad_editor_${suffix}`,progress:`lw_ad_progress_${suffix}`,...(extended?{users:`lw_ad_users_${suffix}`,privacy:`lw_ad_privacy_${suffix}`}:{})};
const admin=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
let stage='conexión',created=false;const createdRoles=[];
const psql='C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe';
try {
  await admin.connect();const dir=(await admin.query('SHOW data_directory')).rows[0]?.data_directory;
  if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster incorrecto');
  stage='base y roles';await admin.query(`CREATE DATABASE "${db}" OWNER lawware_migrador`);created=true;
  for(const [key,role] of [['auth','lawware_auth_service'],['app','lawware_app'],['editor','lawware_editor_service'],['progress','lawware_progress_service'],...(extended?[['users','lawware_admin_service'],['privacy','lawware_privacy_service']]:[])]) {await admin.query(`CREATE ROLE "${names[key]}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);createdRoles.push(names[key]);await admin.query(`GRANT ${role} TO "${names[key]}"`);}
  const env={...process.env,PGHOST:'127.0.0.1',PGPORT:'55439',PGUSER:'lawware_migrador',PGDATABASE:db,PGCLIENTENCODING:'UTF8'};for(const key of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGPASSWORD','PGPASSFILE'])delete env[key];
  stage='instalación SQL';
  for(const file of ['../LawWare-database/sql/baseline/LawWare_v2_00_esquema.sql','../LawWare-database/sql/baseline/LawWare_v2_01_integridad.sql','../LawWare-database/sql/baseline/LawWare_v2_02_seguridad_rls.sql','../LawWare-database/sql/migrations/v2.1/01_migracion_trazabilidad_auditoria_v2_1.sql','docs/proposals/03_vertical_academico_REVISION.sql','docs/proposals/05_administracion_academica_PROPUESTA.sql',...(extended?['docs/proposals/06_admin_usuarios_PROPUESTA.sql','docs/proposals/07_dilemas_recorrido_PROPUESTA.sql','docs/proposals/08_dilemas_editor_PROPUESTA.sql']:[])]) { const r=spawnSync(psql,['-X','-q','-v','ON_ERROR_STOP=1','-f',resolve(file)],{env,encoding:'utf8'});if(r.status!==0)throw new Error('Instalación SQL fallida'); }
  stage='fixtures sintéticos';const owner=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:db});await owner.connect();
  const pools=Object.fromEntries(Object.entries(names).map(([key,user])=>[key,new pg.Pool({host:'127.0.0.1',port:55439,user,database:db,max:3})]));
  try {
    await owner.query("INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES('80000000-0000-4000-8000-000000000001','auth0|admin-fixture','Editor sintético','editor@example.invalid','ACTIVO'),('80000000-0000-4000-8000-000000000002','auth0|student-fixture','Estudiante sintético','student@example.invalid','ACTIVO')");
    await owner.query("INSERT INTO lawware.rol(id_rol,codigo,nombre,descripcion) VALUES('81000000-0000-4000-8000-000000000001','EDITOR_LAB','Editor sintético','Solo laboratorio'),('81000000-0000-4000-8000-000000000002','STUDENT_LAB','Estudiante sintético','Solo laboratorio')");
    for(const code of ['ADMIN_CONTENT_READ','ADMIN_MODULE_CREATE','ADMIN_MODULE_EDIT','ADMIN_LESSON_CREATE','ADMIN_LESSON_EDIT','ADMIN_CONTENT_PUBLISH','ACADEMIC_READ','ACADEMIC_PROGRESS',...(extended?['ADMIN_USERS_READ','ADMIN_USERS_ACTIVATE','ADMIN_ROLES_READ','DILEMMA_READ','DILEMMA_RESPOND','ADMIN_DILEMMA_READ','ADMIN_DILEMMA_CREATE','ADMIN_DILEMMA_EDIT','ADMIN_DILEMMA_PUBLISH']:[])]) await owner.query('INSERT INTO lawware.permiso(codigo,nombre,descripcion) VALUES($1,$1,$2)',[code,'Solo laboratorio']);
    await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT '81000000-0000-4000-8000-000000000001',id_permiso FROM lawware.permiso WHERE codigo LIKE 'ADMIN_%'");
    await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT '81000000-0000-4000-8000-000000000002',id_permiso FROM lawware.permiso WHERE codigo IN ('ACADEMIC_READ','ACADEMIC_PROGRESS')");
    if(extended)await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT '81000000-0000-4000-8000-000000000002',id_permiso FROM lawware.permiso WHERE codigo IN ('DILEMMA_READ','DILEMMA_RESPOND')");
    await owner.query("INSERT INTO lawware.usuario_rol(id_usuario,id_rol) VALUES('80000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001'),('80000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000002')");
    stage='JWT simulado y HTTP';const issuer='https://fixture.auth0.invalid/',audience='https://api.example.invalid';const keys=await generateKeyPair('RS256');const jwk={...(await exportJWK(keys.publicKey)),kid:'fixture',alg:'RS256',use:'sig'};
    const oidcFetch=async input=>{const u=input instanceof globalThis.Request?input.url:String(input);if(u===`${issuer}.well-known/openid-configuration`)return globalThis.Response.json({issuer,jwks_uri:`${issuer}.well-known/jwks.json`,authorization_endpoint:`${issuer}authorize`,token_endpoint:`${issuer}oauth/token`});if(u===`${issuer}.well-known/jwks.json`)return globalThis.Response.json({keys:[jwk]});throw new Error('Destino inesperado');};
    async function jwt(subject){return new SignJWT().setProtectedHeader({alg:'RS256',kid:'fixture'}).setIssuer(issuer).setAudience(audience).setSubject(subject).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);}
    const config=loadConfig({NODE_ENV:'development',LAWWARE_ADMIN_LAB:'1',...(extended?{LAWWARE_DILEMMA_LAB:'1',USER_ADMIN_DATABASE_URL:`postgresql://${names.users}@127.0.0.1:55439/${db}`} : {}),EDITOR_DATABASE_URL:`postgresql://${names.editor}@127.0.0.1:55439/${db}`,AUTH_DATABASE_URL:`postgresql://${names.auth}@127.0.0.1:55439/${db}`,APP_DATABASE_URL:`postgresql://${names.app}@127.0.0.1:55439/${db}`,PROGRESS_DATABASE_URL:`postgresql://${names.progress}@127.0.0.1:55439/${db}`,AUTH0_ISSUER_BASE_URL:issuer,AUTH0_AUDIENCE:audience,AUTH0_CLIENT_ID:'fixture'});
    const app=createApp(config,{authPool:pools.auth,appPool:pools.app,editorPool:pools.editor,progressPool:pools.progress,...(extended?{userAdminPool:pools.users}:{}),oidcFetch,logger:{info(){},error(){}}});
    const editor=await jwt('auth0|admin-fixture'),student=await jwt('auth0|student-fixture');const headers=token=>({Authorization:`Bearer ${token}`});
    const unknown=await jwt('auth0|unknown-fixture');
    assert.equal((await request(app).get('/api/v1/admin/session-state').set(headers(editor))).body.estado,'ACTIVO');
    assert.equal((await request(app).get('/api/v1/admin/session-state').set(headers(unknown))).body.estado,'NO_VINCULADA');
    const body={titulo:'Módulo administrativo sintético',descripcion:'Solo pruebas',nivel:'BASICO',orden:1};
    assert.equal((await request(app).post('/api/v1/admin/modules').send(body)).status,401);
    assert.equal((await request(app).post('/api/v1/admin/modules').set(headers(student)).send(body)).status,403);
    assert.equal((await request(app).post('/api/v1/admin/modules').set(headers(editor)).send({...body,titulo:''})).status,400);
    const mod=await request(app).post('/api/v1/admin/modules').set(headers(editor)).send(body);assert.equal(mod.status,201);assert.equal(mod.body.estado,'BORRADOR');const mid=mod.body.id_modulo;
    assert.equal((await request(app).patch(`/api/v1/admin/modules/${mid}`).set(headers(editor)).send({...body,titulo:'Módulo editado'})).status,200);
    assert.equal((await request(app).get('/api/v1/academic/modules').set(headers(student))).body.items.length,0);
    const draft=await request(app).post(`/api/v1/admin/modules/${mid}/lessons`).set(headers(editor)).send({titulo:'Lección sintética',contenido:'Texto inicial',orden:1});assert.equal(draft.status,201);const vid=draft.body.id_leccion_version;
    await owner.query("DELETE FROM lawware.rol_permiso WHERE id_rol='81000000-0000-4000-8000-000000000001' AND id_permiso=(SELECT id_permiso FROM lawware.permiso WHERE codigo='ADMIN_LESSON_EDIT')");
    assert.equal((await request(app).patch(`/api/v1/admin/lessons/${vid}`).set(headers(editor)).send({titulo:'Sin permiso',contenido:'No debe guardarse',orden:1})).status,403);
    await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT '81000000-0000-4000-8000-000000000001',id_permiso FROM lawware.permiso WHERE codigo='ADMIN_LESSON_EDIT'");
    assert.equal((await request(app).patch(`/api/v1/admin/lessons/${vid}`).set(headers(editor)).send({titulo:'Lección editada',contenido:'Texto editado',orden:2})).status,200);
    const list=await request(app).get(`/api/v1/admin/modules/${mid}/lessons`).set(headers(editor));assert.equal(list.status,200);assert.equal(list.body.items[0].contenido,'Texto editado');
    assert.equal((await request(app).post(`/api/v1/admin/modules/${mid}/publish`).set(headers(editor)).send({})).status,409);
    assert.equal((await request(app).post(`/api/v1/admin/lessons/${vid}/publish`).set(headers(editor)).send({})).status,200);
    assert.equal((await request(app).patch(`/api/v1/admin/lessons/${vid}`).set(headers(editor)).send({titulo:'Cambio no permitido',contenido:'x',orden:2})).status,409);
    assert.equal((await request(app).post(`/api/v1/admin/modules/${mid}/publish`).set(headers(editor)).send({})).status,200);
    assert.equal((await request(app).get('/api/v1/academic/modules').set(headers(student))).body.items.length,1);
    assert.equal((await request(app).post(`/api/v1/academic/lessons/${vid}/progress`).set(headers(student)).send({estado:'COMPLETADA'})).status,200);
    const saved=await request(app).get('/api/v1/academic/progress').set(headers(student));assert.equal(saved.body.items[0].estado,'COMPLETADA');
    const audit=await owner.query("SELECT count(*)::int AS n FROM lawware.auditoria WHERE id_usuario_actor='80000000-0000-4000-8000-000000000001' AND tipo_entidad IN ('modulo','leccion','leccion_version') AND resultado='EXITO'");assert.ok(audit.rows[0].n>=6);
    console.log('OK: JWT simulado, rechazo de estudiante, validación, borrador, edición, publicación, progreso persistido y auditoría canónica.');
    if(extended){
      stage='administración de usuarios';
      await owner.query("INSERT INTO lawware.rol(codigo,nombre,descripcion) VALUES('ACADEMICO_PRUEBA','Académico sintético','Solo laboratorio')");
      await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT r.id_rol,p.id_permiso FROM lawware.rol r CROSS JOIN lawware.permiso p WHERE r.codigo='ACADEMICO_PRUEBA' AND p.codigo IN ('ACADEMIC_READ','ACADEMIC_PROGRESS')");
      await owner.query("INSERT INTO lawware.aviso_privacidad(id_aviso,version,tipo_aviso,contenido,hash_contenido,creado_por) VALUES('86000000-0000-4000-8000-000000000001','0-lab','INTEGRAL','Aviso sintético',encode(sha256(convert_to('Aviso sintético','UTF8')),'hex'),'80000000-0000-4000-8000-000000000001')");
      await owner.query("INSERT INTO lawware.finalidad_tratamiento(id_finalidad,codigo,nombre,descripcion) VALUES('87000000-0000-4000-8000-000000000001','LAB_PRIVACY','Finalidad sintética','Prueba')");
      await owner.query("INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,requiere_consentimiento,orden) VALUES('86000000-0000-4000-8000-000000000001','87000000-0000-4000-8000-000000000001',true,1)");
      await owner.query("UPDATE lawware.aviso_privacidad SET estado='VIGENTE',fecha_publicacion=clock_timestamp() WHERE id_aviso='86000000-0000-4000-8000-000000000001'");
      const registration=randomBytes(32).toString('base64url');await startPreregistration(pools.privacy,registration,'INTEGRAL','127.0.0.1');await saveDecisions(pools.privacy,registration,[{id:'87000000-0000-4000-8000-000000000001',aceptada:false}]);
      await linkVerifiedRegistration(pools.auth,pools.privacy,'auth0|pending-fixture',registration,{requestId:'00000000-0000-4000-8000-000000000001',correlationId:'00000000-0000-4000-8000-000000000002',service:'lawware-auth'});
      const pending=(await owner.query("SELECT id_usuario FROM lawware.usuario WHERE auth0_id='auth0|pending-fixture'")).rows[0].id_usuario;
      await owner.query("INSERT INTO lawware.usuario(nombre,correo,estado) SELECT 'Estudiante sintético '||i,'page-'||i||'@example.invalid','PENDIENTE_REGISTRO' FROM generate_series(1,22) i");
      assert.equal((await request(app).get('/api/v1/admin/users').set(headers(student))).status,403);
      const page1=await request(app).get('/api/v1/admin/users?page=1').set(headers(editor));assert.equal(page1.status,200);assert.equal(page1.body.items.length,20);assert.equal(page1.body.hasMore,true);
      const filtered=await request(app).get('/api/v1/admin/users?estado=PENDIENTE_REGISTRO&search=page-').set(headers(editor));assert.equal(filtered.status,200);assert.equal(filtered.body.items.length,20);
      assert.equal((await request(app).get(`/api/v1/admin/users/${pending}/roles`).set(headers(editor))).status,200);
      assert.equal((await request(app).post('/api/v1/admin/users/80000000-0000-4000-8000-000000000001/activate').set(headers(editor)).send({confirmar:true})).status,403);
      const incomplete=(await owner.query("SELECT id_usuario FROM lawware.usuario WHERE correo='page-1@example.invalid'")).rows[0].id_usuario;
      assert.equal((await request(app).post(`/api/v1/admin/users/${incomplete}/activate`).set(headers(editor)).send({confirmar:true})).status,409);
      assert.equal((await request(app).post(`/api/v1/admin/users/${pending}/activate`).set(headers(student)).send({confirmar:true})).status,403);
      assert.equal((await request(app).post(`/api/v1/admin/users/${pending}/activate`).set(headers(editor)).send({confirmar:true})).status,200);
      assert.equal((await owner.query('SELECT estado FROM lawware.usuario WHERE id_usuario=$1',[pending])).rows[0].estado,'ACTIVO');
      assert.equal((await owner.query('SELECT count(*)::int AS n FROM lawware.consentimiento WHERE id_usuario=$1 AND hash_evidencia IS NOT NULL',[pending])).rows[0].n,1);
      assert.equal((await request(app).post(`/api/v1/admin/users/${pending}/activate`).set(headers(editor)).send({confirmar:true})).status,409);
      stage='dilemas persistentes';
      await owner.query("INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES('80000000-0000-4000-8000-000000000003','auth0|student-two','Otro estudiante sintético','student-two@example.invalid','ACTIVO')");
      await owner.query("INSERT INTO lawware.usuario_rol(id_usuario,id_rol) VALUES('80000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000002')");
      const second=await jwt('auth0|student-two');
      const draftDilemma={id_modulo:mid,titulo:'Privacidad sintética',descripcion:'Caso de laboratorio',escenario:'Una plataforma solicita datos adicionales. ¿Qué harías?',opciones:[{texto:'Revisar finalidad',retroalimentacion:'Reflexiona sobre minimizar los datos.'},{texto:'Solicitar todo',retroalimentacion:'Considera los riesgos para las personas.'}]};
      const d=await request(app).post('/api/v1/admin/dilemmas').set(headers(editor)).send(draftDilemma);assert.equal(d.status,201);const dv=d.body.id_dilema_version;
      assert.equal((await request(app).patch(`/api/v1/admin/dilemmas/${dv}`).set(headers(editor)).send({...draftDilemma,escenario:'Escenario editado'})).status,200);
      assert.equal((await request(app).get(`/api/v1/admin/dilemmas/${dv}`).set(headers(editor))).body.escenario,'Escenario editado');
      assert.equal((await request(app).get('/api/v1/dilemmas').set(headers(student))).body.items.length,0);
      assert.equal((await request(app).post(`/api/v1/admin/dilemmas/${dv}/publish`).set(headers(editor)).send({})).status,200);
      assert.equal((await request(app).patch(`/api/v1/admin/dilemmas/${dv}`).set(headers(editor)).send(draftDilemma)).status,409);
      assert.equal((await request(app).get('/api/v1/dilemmas').set(headers(student))).body.items.length,1);
      const started=await request(app).post(`/api/v1/dilemmas/${dv}/start`).set(headers(student)).send({});assert.equal(started.status,200);assert.equal(started.body.opciones.length,2);assert.equal(JSON.stringify(started.body).includes('Reflexiona'),false);
      const sid=started.body.id_sesion,opt=started.body.opciones[0].id,other=started.body.opciones[1].id;
      assert.equal((await request(app).get(`/api/v1/dilemmas/sessions/${sid}`).set(headers(second))).status,404);
      const decision=await request(app).post(`/api/v1/dilemmas/sessions/${sid}/decisions`).set(headers(student)).send({opcion:opt,secuencia:1});assert.equal(decision.status,200);assert.equal(decision.body.estado,'COMPLETADA');assert.match(decision.body.nodo.contenido,/Reflexiona/);
      assert.equal((await request(app).post(`/api/v1/dilemmas/sessions/${sid}/decisions`).set(headers(student)).send({opcion:opt,secuencia:1})).status,200);
      assert.equal((await request(app).post(`/api/v1/dilemmas/sessions/${sid}/decisions`).set(headers(student)).send({opcion:other,secuencia:1})).status,409);
      assert.equal((await request(app).post(`/api/v1/dilemmas/${dv}/start`).set(headers(student)).send({})).body.id_sesion,sid);
      const secondStart=await request(app).post(`/api/v1/dilemmas/${dv}/start`).set(headers(second)).send({});assert.equal(secondStart.status,200);assert.notEqual(secondStart.body.id_sesion,sid);
      assert.equal((await request(app).post(`/api/v1/dilemmas/sessions/${secondStart.body.id_sesion}/decisions`).set(headers(second)).send({opcion:'00000000-0000-4000-8000-000000000001',secuencia:1})).status,409);
      const secondDecision=await request(app).post(`/api/v1/dilemmas/sessions/${secondStart.body.id_sesion}/decisions`).set(headers(second)).send({opcion:other,secuencia:1});assert.equal(secondDecision.body.estado,'COMPLETADA');assert.match(secondDecision.body.nodo.contenido,/Considera/);
      assert.match((await request(app).get(`/api/v1/dilemmas/sessions/${sid}`).set(headers(student))).body.nodo.contenido,/Reflexiona/);
      assert.equal((await owner.query('SELECT count(*)::int AS n FROM lawware.decision_usuario_dilema WHERE id_sesion_dilema=$1',[sid])).rows[0].n,1);
      console.log('OK: usuarios, paginación, activación sintética con evidencia; dilema publicado, decisión persistida, reintento e aislamiento.');
    }
  } finally {for(const p of Object.values(pools))await p.end();await owner.end();}
} catch(error) {console.error(`Falló la etapa ${stage}; código ${typeof error?.code==='string'&&/^[0-9A-Z]{5}$/.test(error.code)?error.code:'CONTROL_LOCAL'}.`);process.exitCode=1;}
finally {
  if(created && process.env.LAWWARE_ADMIN_TEST_CLEANUP==='1') {
    try {if(/^lawware_admin_lab_[a-f0-9]{12}$/.test(db)&&!createdRoles.some(name=>!/^lw_ad_(auth|app|editor|progress|users|privacy)_[a-f0-9]{12}$/.test(name))){await admin.query(`DROP DATABASE "${db}"`);for(const name of createdRoles)await admin.query(`DROP ROLE "${name}"`);console.log('Recursos efímeros de esta prueba eliminados.');}else{console.error('Nombres inesperados; no se eliminaron recursos.');process.exitCode=1;}}
    catch {console.error(`Limpieza incompleta; revisar solo ${db} y sus roles.`);process.exitCode=1;}
  } else if(created) console.log(`Laboratorio conservado: ${db}; roles ${createdRoles.join(', ')}.`);
  await admin.end().catch(()=>{});
}
