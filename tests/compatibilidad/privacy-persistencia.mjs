import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:net';
import console from 'node:console';
import process from 'node:process';
import pg from 'pg';
import request from 'supertest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp } from '../../dist/app.js';
import { loadConfig } from '../../dist/config/env.js';
import { currentNotice } from '../../dist/modules/privacy/infrastructure/notices.js';
import { startPreregistration, saveDecisions, getPreregistration } from '../../dist/modules/privacy/infrastructure/preregistration.js';
import { activateIntegratedUser } from '../../scripts/lib/activate-integrated-user.mjs';
import { cargarCatalogo } from '../../scripts/catalogo-provisional.mjs';

const suffix = randomBytes(6).toString('hex');
const names = [randomBytes(6).toString('hex'), randomBytes(6).toString('hex')].map(s => `lawware_backend_test_${s}`);
const role = `lw_privacy_test_${suffix}`;
const authRole = `lw_auth_test_${suffix}`, appRole = `lw_app_test_${suffix}`, progressRole = `lw_progress_test_${suffix}`;
const admin = new pg.Client({ host:'127.0.0.1', port:55439, user:'postgres', database:'postgres' });
const created = [], temporaryRoles = []; let verified = false; let stage = 'preparación';
const psql = 'C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe';
const canonical = ['sql/baseline/LawWare_v2_00_esquema.sql','sql/baseline/LawWare_v2_01_integridad.sql','sql/baseline/LawWare_v2_02_seguridad_rls.sql','sql/migrations/v2.1/01_migracion_trazabilidad_auditoria_v2_1.sql'];
function install(db, file) {
  const env = { ...process.env, PGHOST:'127.0.0.1', PGPORT:'55439', PGUSER:'lawware_migrador', PGDATABASE:db, PGCLIENTENCODING:'UTF8' };
  for (const key of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGPASSWORD','PGPASSFILE']) delete env[key];
  const result = spawnSync(psql, ['-X','-q','-v','ON_ERROR_STOP=1','-f',resolve(file)], { env, encoding:'utf8' });
  if (result.status !== 0) throw new Error('Instalación SQL fallida');
}
async function removeCreated(db) {
  if (!/^lawware_backend_test_[a-f0-9]{12}$/.test(db)) throw new Error('Nombre inesperado');
  await admin.query(`DROP DATABASE "${db}"`);
}
async function removeCreatedRole(name) {
  if (!/^lw_(privacy|auth|app|progress)_test_[a-f0-9]{12}$/.test(name)) throw new Error('Rol inesperado');
  await admin.query(`DROP ROLE "${name}"`);
}
try {
  await admin.connect();
  const directory = (await admin.query('SHOW data_directory')).rows[0]?.data_directory;
  if (!directory || await realpath(directory) !== await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster incorrecto');
  verified = true;
  for (const [name,technical] of [[role,'lawware_privacy_service'],[authRole,'lawware_auth_service'],[appRole,'lawware_app'],[progressRole,'lawware_progress_service']]) {
    await admin.query(`CREATE ROLE "${name}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`); temporaryRoles.push(name);
    await admin.query(`GRANT ${technical} TO "${name}"`);
  }
  for (const db of names) {
    await admin.query(`CREATE DATABASE "${db}" OWNER lawware_migrador`); created.push(db);
    for (const file of canonical) install(db, `../LawWare-database/${file}`);
  }
  install(names[0], 'docs/proposals/03_vertical_academico_REVISION.sql');
  const owner = new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:names[0]});
  const privacy = new pg.Pool({host:'127.0.0.1',port:55439,user:role,database:names[0],max:4});
  try {
    await owner.connect(); stage = 'fixtures';
    const user = randomUUID(), notice = randomUUID(), emptyNotice = randomUUID(), draft = randomUUID();
    const required = randomUUID(), yes = randomUUID(), no = randomUUID();
    await owner.query("INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES($1,'auth0|fixture-privacy','Usuario sintético','privacy@example.invalid','ACTIVO')", [user]);
    for (const [id,type,content] of [[notice,'INTEGRAL','AVISO SINTÉTICO DE LABORATORIO'],[emptyNotice,'CORTO','AVISO SINTÉTICO SIN DECISIONES'],[draft,'SIMPLIFICADO','AVISO SINTÉTICO NO VIGENTE']]) {
      await owner.query("INSERT INTO lawware.aviso_privacidad(id_aviso,version,tipo_aviso,contenido,hash_contenido,creado_por) VALUES($1,'0-lab',$2,$3,encode(sha256(convert_to($3,'UTF8')),'hex'),$4)", [id,type,content,user]);
    }
    for (const [id,code,label] of [[required,'NECESARIA_LAB','Finalidad sintética necesaria'],[yes,'OPCIONAL_A_LAB','Finalidad sintética A'],[no,'OPCIONAL_B_LAB','Finalidad sintética B']]) await owner.query("INSERT INTO lawware.finalidad_tratamiento(id_finalidad,codigo,nombre,descripcion) VALUES($1,$2,$3,'Solo laboratorio')",[id,code,label]);
    for (const [id,necessary,requires,order] of [[required,true,false,1],[yes,false,true,2],[no,false,true,3]]) await owner.query('INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,es_necesaria_servicio,requiere_consentimiento,orden) VALUES($1,$2,$3,$4,$5)',[notice,id,necessary,requires,order]);
    await owner.query("UPDATE lawware.aviso_privacidad SET estado='VIGENTE',fecha_publicacion=clock_timestamp() WHERE id_aviso=ANY($1::uuid[])",[[notice,emptyNotice]]);
    stage = 'lectura'; const read = await currentNotice(privacy,'INTEGRAL'); assert.equal(read.version,'0-lab'); assert.equal(read.finalidades.length,3);
    await assert.rejects(currentNotice(privacy,'SIMPLIFICADO'), e => e.status===404);
    stage = 'presentación'; const token = randomBytes(32).toString('base64url');
    await Promise.all([startPreregistration(privacy,token,'INTEGRAL','127.0.0.1'),startPreregistration(privacy,token,'INTEGRAL','127.0.0.1')]);
    assert.equal(Number((await owner.query('SELECT count(*) FROM lawware.aviso_presentacion')).rows[0].count),1);
    await assert.rejects(startPreregistration(privacy,token,'CORTO','127.0.0.1'), e => e.status===409);
    const choices = [{id:yes,aceptada:true},{id:no,aceptada:false}];
    stage = 'decisiones y rollback';
    await assert.rejects(saveDecisions(privacy,token,[choices[0]]),e => e.status===400);
    await assert.rejects(saveDecisions(privacy,token,[choices[0],choices[0]]),e => e.status===400);
    assert.equal(Number((await owner.query('SELECT count(*) FROM lawware.consentimiento')).rows[0].count),0);
    await Promise.all([saveDecisions(privacy,token,choices),saveDecisions(privacy,token,choices)]);
    await assert.rejects(saveDecisions(privacy,token,[{id:yes,aceptada:false},choices[1]]),e => e.status===409);
    const recovered = await getPreregistration(privacy,token); assert.equal(recovered.confirmado,true); assert.equal(recovered.decisiones.length,2);
    const evidence = await owner.query('SELECT (SELECT count(*) FROM lawware.consentimiento) AS eventos,(SELECT count(*) FROM lawware.consentimiento_finalidad) AS decisiones,(SELECT count(*) FROM lawware.consentimiento WHERE hash_evidencia IS NOT NULL) AS sellados');
    assert.deepEqual(Object.values(evidence.rows[0]).map(Number),[1,2,1]);
    stage = 'aviso sin decisiones'; const emptyToken = randomBytes(32).toString('base64url');
    await startPreregistration(privacy,emptyToken,'CORTO','127.0.0.1');
    assert.equal((await saveDecisions(privacy,emptyToken,[])).estado,'SIN_DECISIONES_REQUERIDAS');
    assert.equal(Number((await owner.query('SELECT count(*) FROM lawware.consentimiento')).rows[0].count),1);
    stage = 'rollback después de escrituras';
    const faultToken=randomBytes(32).toString('base64url'); await startPreregistration(privacy,faultToken,'INTEGRAL','127.0.0.1');
    const faultPool={connect:async()=>{const client=await privacy.connect();return {query:(sql,...args)=>sql.startsWith('SELECT lawware.fn_sellar_evento_consentimiento') ? Promise.reject(new Error('fallo sintético de sellado')) : client.query(sql,...args),release:discard=>client.release(discard)};}};
    await assert.rejects(saveDecisions(faultPool,faultToken,choices),/fallo sintético/);
    assert.equal(Number((await owner.query('SELECT count(*) FROM lawware.consentimiento')).rows[0].count),1);
    assert.equal(Number((await owner.query('SELECT count(*) FROM lawware.consentimiento_finalidad')).rows[0].count),2);
    stage = 'contrato HTTP';
    const config=loadConfig({NODE_ENV:'development',LAWWARE_PRIVACY_LAB:'1',PRIVACY_DATABASE_URL:`postgresql://${role}@127.0.0.1:55439/${names[0]}`});
    const app=createApp(config,{privacyPool:privacy,logger:{info(){},error(){}}});
    const httpToken=randomBytes(32).toString('base64url');
    assert.equal((await request(app).get('/api/v1/privacy/notices/current?type=INTEGRAL')).status,200);
    assert.equal((await request(app).post('/api/v1/privacy/lab/presentation').set('X-Lab-Session',httpToken).send({tipo:'INTEGRAL'})).status,200);
    assert.equal((await request(app).post('/api/v1/privacy/lab/decisions').set('X-Lab-Session',httpToken).send({decisiones:choices})).status,200);
    const recoveredHttp=await request(app).get('/api/v1/privacy/lab/session').set('X-Lab-Session',httpToken);
    assert.equal(recoveredHttp.status,200); assert.equal(recoveredHttp.body.confirmado,true); assert.equal(recoveredHttp.body.decisiones.length,2);
    stage = 'vinculación autenticada sintética';
    const issuer='https://fixture.auth0.invalid/', audience='https://api.example.invalid';
    const keypair=await generateKeyPair('RS256'); const jwk={...(await exportJWK(keypair.publicKey)),kid:'fixture',alg:'RS256',use:'sig'};
    const oidcFetch=async input=>{const url=input instanceof globalThis.Request?input.url:String(input);if(url===`${issuer}.well-known/openid-configuration`)return globalThis.Response.json({issuer,jwks_uri:`${issuer}.well-known/jwks.json`,authorization_endpoint:`${issuer}authorize`,token_endpoint:`${issuer}oauth/token`});if(url===`${issuer}.well-known/jwks.json`)return globalThis.Response.json({keys:[jwk]});throw new Error('Destino de prueba inesperado');};
    const authPool=new pg.Pool({host:'127.0.0.1',port:55439,user:authRole,database:names[0]});
    const appPool=new pg.Pool({host:'127.0.0.1',port:55439,user:appRole,database:names[0]});
    const progressPool=new pg.Pool({host:'127.0.0.1',port:55439,user:progressRole,database:names[0]});
    try {
      const login=await new SignJWT().setProtectedHeader({alg:'RS256',kid:'fixture'}).setIssuer(issuer).setAudience(audience).setSubject('auth0|new-synthetic').setIssuedAt().setExpirationTime('5m').sign(keypair.privateKey);
      const linkedConfig=loadConfig({NODE_ENV:'development',LAWWARE_PRIVACY_LAB:'1',PRIVACY_DATABASE_URL:`postgresql://${role}@127.0.0.1:55439/${names[0]}`,AUTH_DATABASE_URL:`postgresql://${authRole}@127.0.0.1:55439/${names[0]}`,AUTH0_ISSUER_BASE_URL:issuer,AUTH0_AUDIENCE:audience,AUTH0_CLIENT_ID:'fixture-client'});
      const linkedApp=createApp(linkedConfig,{privacyPool:privacy,authPool,appPool,progressPool,oidcFetch,logger:{info(){},error(){}}});
      const linked=await request(linkedApp).post('/api/v1/privacy/lab/link').set('X-Lab-Session',httpToken).auth(login,{type:'bearer'}).send({});
      assert.equal(linked.status,200); assert.equal(linked.body.estado,'PENDIENTE_REGISTRO');
      assert.equal((await request(linkedApp).post('/api/v1/privacy/lab/link').set('X-Lab-Session',httpToken).auth(login,{type:'bearer'}).send({})).status,200);
      assert.equal((await request(linkedApp).get('/api/v1/auth/me').auth(login,{type:'bearer'})).status,403);
      const check=await owner.query("SELECT estado,(SELECT count(*) FROM lawware.usuario_rol ur WHERE ur.id_usuario=u.id_usuario) AS roles,(SELECT count(*) FROM lawware.aviso_presentacion p WHERE p.id_usuario=u.id_usuario) AS presentaciones,(SELECT count(*) FROM lawware.consentimiento c WHERE c.id_usuario=u.id_usuario AND c.hash_evidencia IS NOT NULL) AS consentimientos FROM lawware.usuario u WHERE auth0_id=$1",['auth0|new-synthetic']);
      assert.equal(check.rows[0].estado,'PENDIENTE_REGISTRO'); assert.equal(Number(check.rows[0].roles),0); assert.equal(Number(check.rows[0].presentaciones),1); assert.equal(Number(check.rows[0].consentimientos),1);
      const afterLink=await request(linkedApp).get('/api/v1/privacy/lab/session').set('X-Lab-Session',httpToken);
      assert.equal(afterLink.status,200); assert.equal(afterLink.body.estado,'VINCULADO');
      stage = 'recuperación de vinculación interrumpida';
      const recoveryToken=randomBytes(32).toString('base64url');
      await startPreregistration(privacy,recoveryToken,'INTEGRAL','127.0.0.1');
      await saveDecisions(privacy,recoveryToken,choices);
      const recoveryLogin=await new SignJWT().setProtectedHeader({alg:'RS256',kid:'fixture'}).setIssuer(issuer).setAudience(audience).setSubject('auth0|recovery-synthetic').setIssuedAt().setExpirationTime('5m').sign(keypair.privateKey);
      const failedPrivacy={connect:async()=>{const client=await privacy.connect();return {query:(sql,...args)=>sql.startsWith('SELECT lawware.fn_vincular_prerregistro') ? Promise.reject(new Error('fallo sintético')) : client.query(sql,...args),release:discard=>client.release(discard)};}};
      const interrupted=createApp(linkedConfig,{privacyPool:failedPrivacy,authPool,oidcFetch,logger:{info(){},error(){}}});
      assert.equal((await request(interrupted).post('/api/v1/privacy/lab/link').set('X-Lab-Session',recoveryToken).auth(recoveryLogin,{type:'bearer'}).send({})).status,500);
      const orphan=await owner.query("SELECT count(*)::int AS n FROM lawware.usuario WHERE auth0_id=$1 AND estado='PENDIENTE_REGISTRO'",['auth0|recovery-synthetic']);
      assert.equal(orphan.rows[0].n,1);
      assert.equal((await request(linkedApp).post('/api/v1/privacy/lab/link').set('X-Lab-Session',recoveryToken).auth(recoveryLogin,{type:'bearer'}).send({})).status,200);
      assert.equal((await owner.query("SELECT count(*)::int AS n FROM lawware.usuario WHERE auth0_id=$1",['auth0|recovery-synthetic'])).rows[0].n,1);
      console.log('OK: interrupción después del alta pendiente y recuperación idempotente con la misma sesión.');
      stage = 'activación administrativa sintética';
      await owner.query("INSERT INTO lawware.rol(id_rol,codigo,nombre,descripcion) VALUES('91000000-0000-4000-8000-000000000001','ACADEMICO_PRUEBA','Académico de prueba','Solo prueba')");
      await owner.query("INSERT INTO lawware.permiso(id_permiso,codigo,nombre,descripcion) VALUES('92000000-0000-4000-8000-000000000001','ACADEMIC_READ','Lectura','Solo prueba'),('92000000-0000-4000-8000-000000000002','ACADEMIC_PROGRESS','Progreso','Solo prueba')");
      await owner.query("INSERT INTO lawware.rol_permiso(id_rol,id_permiso) SELECT '91000000-0000-4000-8000-000000000001',id_permiso FROM lawware.permiso WHERE codigo IN ('ACADEMIC_READ','ACADEMIC_PROGRESS')");
      await owner.query("INSERT INTO lawware.modulo(id_modulo,titulo,descripcion,nivel,estado,orden) VALUES('93000000-0000-4000-8000-000000000001','Módulo sintético','Solo prueba','BASICO','PUBLICADO',1)");
      await owner.query("INSERT INTO lawware.leccion(id_leccion,id_modulo,orden,creado_por) VALUES('94000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001',1,$1)",[user]);
      await owner.query("INSERT INTO lawware.leccion_version(id_leccion_version,id_leccion,numero_version,titulo,contenido,creado_por) VALUES('95000000-0000-4000-8000-000000000001','94000000-0000-4000-8000-000000000001',1,'Lección sintética','Solo prueba',$1)",[user]);
      await owner.query("UPDATE lawware.leccion_version SET estado='PUBLICADA',fecha_publicacion=clock_timestamp() WHERE id_leccion_version='95000000-0000-4000-8000-000000000001'");
      await activateIntegratedUser(owner,'auth0|new-synthetic');
      assert.equal((await request(linkedApp).get('/api/v1/auth/me').auth(login,{type:'bearer'})).status,200);
      assert.equal((await request(linkedApp).get('/api/v1/users/me').auth(login,{type:'bearer'})).status,200);
      const activated=await owner.query("SELECT estado,(SELECT count(*) FROM lawware.usuario_rol WHERE id_usuario=u.id_usuario) AS roles FROM lawware.usuario u WHERE auth0_id=$1",['auth0|new-synthetic']);
      assert.equal(activated.rows[0].estado,'ACTIVO'); assert.equal(Number(activated.rows[0].roles),1);
      assert.equal((await request(linkedApp).get('/api/v1/academic/modules').auth(login,{type:'bearer'})).body.items.length,1);
      const progress=await request(linkedApp).post('/api/v1/academic/lessons/95000000-0000-4000-8000-000000000001/progress').auth(login,{type:'bearer'}).send({estado:'COMPLETADA'});
      assert.equal(progress.status,200);
      const recoveredProgress=await request(linkedApp).get('/api/v1/academic/progress').auth(login,{type:'bearer'});
      assert.equal(recoveredProgress.status,200); assert.equal(recoveredProgress.body.items[0].estado,'COMPLETADA');
      await assert.rejects(activateIntegratedUser(owner,'auth0|new-synthetic'));
      console.log('OK: activación administrativa sintética, perfil propio y rol académico mínimo.');
      console.log('OK: token sintético verificado, vinculación canónica repetible, evidencia preservada y acceso académico denegado mientras está pendiente.');
    } finally { await authPool.end(); await appPool.end(); await progressPool.end(); }
    console.log('OK: lectura, presentación, reintentos concurrentes, decisiones opuestas, validación, rollback, recuperación, sellado y aviso sin decisiones.');
    console.log('OK: endpoints HTTP de laboratorio consultan y recuperan decisiones persistidas.');
    if (process.env.PRIVACY_FRONTEND_SNAPSHOT) {
      stage = 'navegador y persistencia';
      for (const port of [3220,3221]) await new Promise((done,fail)=>{const probe=createServer();probe.once('error',fail);probe.listen(port,'127.0.0.1',()=>probe.close(done));});
      const before=(await owner.query('SELECT (SELECT count(*) FROM lawware.aviso_presentacion)::int AS p,(SELECT count(*) FROM lawware.consentimiento)::int AS c')).rows[0];
      const env={...process.env,NODE_ENV:'development',HOST:'127.0.0.1',PORT:'3221',CORS_ORIGINS:'',AUTH0_ISSUER_BASE_URL:'',AUTH0_AUDIENCE:'',AUTH0_CLIENT_ID:'',AUTH_DATABASE_URL:'',APP_DATABASE_URL:'',PROGRESS_DATABASE_URL:'',LAWWARE_PRIVACY_LAB:'1',PRIVACY_DATABASE_URL:`postgresql://${role}@127.0.0.1:55439/${names[0]}`,DOTENV_CONFIG_PATH:resolve('tests/fixtures/no-existe.env')};
      const backend=spawn(process.execPath,[resolve('dist/server.js')],{env,stdio:'ignore'});
      try {
        let ready=false; for(let i=0;i<60;i++){try { if((await globalThis.fetch('http://127.0.0.1:3221/health')).ok){ready=true;break;} } catch { /* esperar inicio */ } await delay(250);}
        if(!ready) throw new Error('Backend de pruebas no disponible');
        const snapshot=process.env.PRIVACY_FRONTEND_SNAPSHOT;
        const result=spawnSync(process.execPath,[resolve(snapshot,'node_modules/@playwright/test/cli.js'),'test','tests/e2e/privacy-lab.spec.ts','-c','playwright.privacy.config.ts','--reporter=line'],{cwd:snapshot,env:{...process.env,LAWWARE_RUN_PRIVACY_E2E:'1',NEXT_TELEMETRY_DISABLED:'1'},encoding:'utf8',timeout:120000});
        if(result.status!==0) throw new Error('Recorrido de navegador falló');
        const after=(await owner.query('SELECT (SELECT count(*) FROM lawware.aviso_presentacion)::int AS p,(SELECT count(*) FROM lawware.consentimiento)::int AS c')).rows[0];
        assert.equal(after.p,before.p+1); assert.equal(after.c,before.c+1);
        console.log('OK: navegador Next.js, cookie de prerregistro, Express y PostgreSQL; presentación y decisión adicionales confirmadas.');
      } finally { backend.kill(); }
    }
    stage = 'regresión de identidad';
    await owner.query(`INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES
      ('90000000-0000-4000-8000-000000000001','auth0|fixture-a','Usuario sintético A','a@example.invalid','ACTIVO'),
      ('90000000-0000-4000-8000-000000000002','auth0|fixture-b','Usuario sintético B','b@example.invalid','ACTIVO'),
      ('90000000-0000-4000-8000-000000000003','auth0|fixture-blocked','Usuario sintético bloqueado','blocked@example.invalid','BLOQUEADO'),
      ('90000000-0000-4000-8000-000000000004','auth0|fixture-inactive','Usuario sintético inactivo','inactive@example.invalid','INACTIVO')`);
    const env={...process.env,LAWWARE_TEST_AUTH_URL:`postgresql://${authRole}@127.0.0.1:55439/${names[0]}`,LAWWARE_TEST_APP_URL:`postgresql://${appRole}@127.0.0.1:55439/${names[0]}`,LAWWARE_TEST_OWNER_URL:`postgresql://lawware_migrador@127.0.0.1:55439/${names[0]}`,LAWWARE_TEST_MIXED_URL:`postgresql://${appRole}@127.0.0.1:55439/${names[0]}`};
    env.LAWWARE_TEST_PROGRESS_URL=`postgresql://${progressRole}@127.0.0.1:55439/${names[0]}`;
    const regression=spawnSync(process.execPath,[resolve('node_modules/vitest/vitest.mjs'),'run','tests/integration/database.test.ts','-t','resolves Auth0 subjects|runs authenticated HTTP requests'],{env,encoding:'utf8'});
    if(regression.status!==0) throw new Error('Regresión de identidad fallida');
    console.log('OK: dos pruebas PostgreSQL de identidad, previamente omitidas, con emisor sintético.');
    stage = 'catálogo provisional';
    const beforeCatalog=(await owner.query('SELECT (SELECT count(*)::int FROM lawware.modulo) AS modulos,(SELECT count(*)::int FROM lawware.leccion_version) AS versiones,(SELECT count(*)::int FROM lawware.avance_leccion) AS avances')).rows[0];
    await cargarCatalogo(owner,user); await cargarCatalogo(owner,user);
    const afterCatalog=(await owner.query('SELECT (SELECT count(*)::int FROM lawware.modulo) AS modulos,(SELECT count(*)::int FROM lawware.leccion_version) AS versiones,(SELECT count(*)::int FROM lawware.avance_leccion) AS avances')).rows[0];
    assert.equal(afterCatalog.modulos,beforeCatalog.modulos+7); assert.equal(afterCatalog.versiones,beforeCatalog.versiones+28); assert.equal(afterCatalog.avances,beforeCatalog.avances);
    console.log('OK: catálogo provisional 7 módulos y 28 lecciones, repetición sin duplicados ni alteración de avances.');
  } finally { await privacy.end(); await owner.end().catch(()=>{}); }
  stage = 'propuesta 04';
  const verifier = new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:names[1]});
  const ledgerPool = new pg.Pool({host:'127.0.0.1',port:55439,user:role,database:names[1],max:2});
  await verifier.connect(); try {
    const user=randomUUID(), notice=randomUUID(), purpose=randomUUID();
    await verifier.query("INSERT INTO lawware.usuario(id_usuario,auth0_id,nombre,correo,estado) VALUES($1,'auth0|fixture-ledger','Usuario sintético','ledger@example.invalid','ACTIVO')", [user]);
    await verifier.query("INSERT INTO lawware.aviso_privacidad(id_aviso,version,tipo_aviso,contenido,hash_contenido,creado_por) VALUES($1,'0-lab','INTEGRAL','AVISO SINTÉTICO',encode(sha256(convert_to('AVISO SINTÉTICO','UTF8')),'hex'),$2)",[notice,user]);
    await verifier.query("INSERT INTO lawware.finalidad_tratamiento(id_finalidad,codigo,nombre,descripcion) VALUES($1,'PRUEBA_LEDGER','Finalidad sintética','Solo laboratorio')",[purpose]);
    await verifier.query('INSERT INTO lawware.aviso_finalidad(id_aviso,id_finalidad,requiere_consentimiento,orden) VALUES($1,$2,true,1)',[notice,purpose]);
    await verifier.query("UPDATE lawware.aviso_privacidad SET estado='VIGENTE',fecha_publicacion=clock_timestamp() WHERE id_aviso=$1",[notice]);
    const existingToken=randomBytes(32).toString('base64url');
    await startPreregistration(ledgerPool,existingToken,'INTEGRAL','127.0.0.1');
    await saveDecisions(ledgerPool,existingToken,[{id:purpose,aceptada:true}]);
    const presentation=(await verifier.query('SELECT id_presentacion FROM lawware.aviso_presentacion')).rows[0].id_presentacion;
    const beforeEvidence=(await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(p)::text, '' ORDER BY id_presentacion),'')) AS hash FROM lawware.aviso_presentacion p")).rows[0].hash;
    const beforeDecision=(await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(c)::text, '' ORDER BY id_consentimiento),'')) AS hash FROM lawware.consentimiento c")).rows[0].hash;
    install(names[1], 'docs/proposals/04_privacidad_prerregistro_PROPUESTA.sql');
    assert.equal((await verifier.query("SELECT to_regclass('lawware.operacion_privacidad_laboratorio') IS NOT NULL AS present")).rows[0].present,true);
    assert.equal((await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(p)::text, '' ORDER BY id_presentacion),'')) AS hash FROM lawware.aviso_presentacion p")).rows[0].hash,beforeEvidence);
    assert.equal((await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(c)::text, '' ORDER BY id_consentimiento),'')) AS hash FROM lawware.consentimiento c")).rows[0].hash,beforeDecision);
    const op=randomUUID(), sessionHash='a'.repeat(64), payloadHash='b'.repeat(64);
    async function record(payload) {
      const client=await ledgerPool.connect();
      try {
        await client.query('BEGIN');
        await client.query("INSERT INTO lawware.operacion_privacidad_laboratorio(tipo,id_operacion,hash_sesion,hash_peticion,id_presentacion) VALUES('PRESENTACION',$1,$2,$3,$4) ON CONFLICT DO NOTHING",[op,sessionHash,payload,presentation]);
        const row=await client.query("SELECT hash_sesion,hash_peticion FROM lawware.operacion_privacidad_laboratorio WHERE tipo='PRESENTACION' AND id_operacion=$1",[op]);
        if(row.rows[0]?.hash_sesion!==sessionHash || row.rows[0]?.hash_peticion!==payload) throw new Error('conflicto controlado');
        await client.query('COMMIT');
      } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    }
    await Promise.all([record(payloadHash),record(payloadHash)]);
    await assert.rejects(record('c'.repeat(64)),/conflicto controlado/);
    assert.equal(Number((await verifier.query('SELECT count(*) FROM lawware.operacion_privacidad_laboratorio')).rows[0].count),1);
    assert.equal(Number((await verifier.query('SELECT count(*) FROM lawware.aviso_presentacion')).rows[0].count),1);
    assert.equal((await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(p)::text, '' ORDER BY id_presentacion),'')) AS hash FROM lawware.aviso_presentacion p")).rows[0].hash,beforeEvidence);
    assert.equal((await verifier.query("SELECT md5(COALESCE(string_agg(row_to_json(c)::text, '' ORDER BY id_consentimiento),'')) AS hash FROM lawware.consentimiento c")).rows[0].hash,beforeDecision);
    console.log('OK: propuesta 04; repetición idéntica, conflicto y rollback comprobados con evidencia previa intacta.');
  } finally { await ledgerPool.end(); await verifier.end(); }
} catch { console.error(`Falló la prueba en etapa: ${stage}`); process.exitCode = 1; }
finally {
  if (verified) {
    try {
      for (const db of created) await removeCreated(db);
      for (const name of temporaryRoles) await removeCreatedRole(name);
      console.log('Recursos de prueba creados por esta ejecución eliminados.');
    } catch { console.error('Limpieza temporal incompleta; revisar exclusivamente:', created.join(', '), temporaryRoles.join(', ')); process.exitCode = 1; }
  }
  await admin.end().catch(()=>{});
}
