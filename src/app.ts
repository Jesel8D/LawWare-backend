import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pino from 'pino';
import { toNodeHandler } from 'better-auth/node';
import type pg from 'pg';
import { z } from 'zod';
import type { AppConfig } from './config/env.js';
import { requestContext } from './middleware/request-context.js';
import { authenticate } from './middleware/authentication.js';
import { errorHandler, type SecurityLogger } from './middleware/error-handler.js';
import { HttpError } from './shared/errors/http-error.js';
import { findById } from './modules/auth/infrastructure/user-repository.js';
import type { LocalAuth } from './modules/auth/local-auth.js';
import { findOwnProfile } from './modules/users/infrastructure/profile-repository.js';
import { requireActiveUser } from './modules/auth/application/resolve-identity.js';
import { withTransaction } from './infrastructure/database/transaction.js';
import { assertRuntimeRole, type RuntimeRole } from './infrastructure/database/pool.js';
import { capabilities, requireCapability, type Capability } from './modules/authorization/application/capabilities.js';
import { listModules, listLessons, lesson, progress, saveProgress } from './modules/academic/infrastructure/academic-repository.js';
import { currentNotice } from './modules/privacy/infrastructure/notices.js';
import { getPreregistration, linkVerifiedRegistration, saveDecisions, startPreregistration } from './modules/privacy/infrastructure/preregistration.js';
import { legalAcceptanceEvidence } from './modules/privacy/application/validate-legal-acceptance.js';
import * as admin from './modules/administration/academic.js';
import * as adminUsers from './modules/administration/users.js';
import * as adminDilemmas from './modules/administration/dilemmas.js';
import { mapDilemmaFailure } from './modules/dilemmas/application/map-dilemma-failure.js';
import { evaluationSubmission, listPublishedEvaluations, publishedQuestions, submitEvaluation } from './modules/evaluations/infrastructure/evaluation-repository.js';

type Dependencies = { authPool?: pg.Pool; localAuth?: LocalAuth; appPool?: pg.Pool; progressPool?: pg.Pool; gradingPool?: pg.Pool; privacyPool?: pg.Pool; editorPool?: pg.Pool; userAdminPool?: pg.Pool; oidcFetch?: typeof fetch; logger?: SecurityLogger };

export function createApp(config: AppConfig, deps: Dependencies = {}): express.Express {
  const app = express();
  const logger = deps.logger ?? pino({ level: 'info' });
  app.disable('x-powered-by');
  app.use(requestContext);
  app.use((req, res, next) => {
    const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].includes(req.method) ? req.method : 'OTHER';
    res.once('finish', () => logger.info({ event: 'request.completed', method,
      status: res.statusCode, request_id: res.locals.requestId, correlation_id: res.locals.correlationId }));
    next();
  });
  app.use(helmet());
  app.use(cors({ origin(origin, callback) { callback(null, !!origin && config.corsOrigins.includes(origin)); } }));
  if (deps.localAuth) app.all('/api/v1/authentication/*splat', toNodeHandler(deps.localAuth));
  app.use(express.json({ limit: '32kb' }));
  app.get('/health', (_req, res) => { res.json({ status: 'ok', ...(config.nodeEnv === 'development' ? { lab: config.registrationOpen || config.integratedLab ? 'integrado' : config.dilemmaLab ? 'usuarios-dilemas' : config.editorDatabaseUrl ? 'administracion' : config.privacyDatabaseUrl ? 'registro' : 'academico' } : {}) }); });
  app.use('/api/v1', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  const authenticateSession = deps.localAuth ? authenticate(deps.localAuth) : (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(new HttpError(503, 'AUTH_NOT_CONFIGURED'));
  const identity: express.RequestHandler = async (_req, res, next) => {
    if (!deps.authPool) throw new HttpError(503, 'IDENTITY_STORE_UNAVAILABLE');
    const user = requireActiveUser(await findById(deps.authPool, res.locals.verifiedSub as string, {
      requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-auth',
    }));
    res.locals.internalUser = user;
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
  app.get('/api/v1/auth/me', authenticateSession, identity, (_req, res) => {
    res.json(res.locals.internalUser);
  });
  app.get('/api/v1/auth/status', authenticateSession, async (_req, res) => {
    if (!deps.authPool) throw new HttpError(503, 'IDENTITY_STORE_UNAVAILABLE');
    const user = await findById(deps.authPool, res.locals.verifiedSub as string, {
      requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-auth',
    });
    if (!user) throw new HttpError(403, 'FORBIDDEN');
    res.json({ estado: user.estado });
  });
  app.get('/api/v1/users/me', authenticateSession, identity, async (_req, res) => {
    if (!deps.authPool) throw new HttpError(503, 'IDENTITY_STORE_UNAVAILABLE');
    const profile = await findOwnProfile(deps.authPool, res.locals.verifiedSub as string, {
      requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-auth',
    });
    if (!profile) throw new HttpError(403, 'FORBIDDEN');
    res.json(profile);
  });
  const appTransaction = async <T>(res: express.Response, operation: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    if (!deps.appPool) throw new HttpError(503, 'APPLICATION_STORE_UNAVAILABLE');
    return withTransaction(deps.appPool, 'lawware_app', { requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-api', userId: (res.locals.internalUser as { id_usuario: string }).id_usuario }, operation);
  };
  const gradingTransaction = async <T>(res: express.Response, operation: (client: pg.PoolClient, userId: string) => Promise<T>): Promise<T> => {
    if (!config.gradingDatabaseUrl || !deps.gradingPool) throw new HttpError(503, 'EVALUATIONS_NOT_AVAILABLE');
    const userId = (res.locals.internalUser as { id_usuario: string }).id_usuario;
    return withTransaction(deps.gradingPool, 'lawware_grading_service', {
      requestId: res.locals.requestId as string,
      correlationId: res.locals.correlationId as string,
      service: 'lawware-api',
      userId,
    }, client => operation(client, userId));
  };
  const protectedRoute = [authenticateSession, identity];
  const uuid = (value: string) => { if (!z.string().uuid().safeParse(value).success) throw new HttpError(400, 'INVALID_ID'); return value; };
  const editor = async <T>(res: express.Response, permission: Capability, operation: (c:pg.PoolClient,actor:string)=>Promise<T>) => {
    if (!config.editorDatabaseUrl || !deps.editorPool) throw new HttpError(503,'ADMIN_NOT_AVAILABLE');
    const actor=(res.locals.internalUser as {id_usuario:string}).id_usuario;
    return withTransaction(deps.editorPool,'lawware_editor_service',{requestId:res.locals.requestId as string,correlationId:res.locals.correlationId as string,service:'lawware-api',userId:actor},async c=>{await requireCapability(c,permission);return operation(c,actor);});
  };
  const input = <T>(schema:z.ZodType<T>, body:unknown):T => {const result=schema.safeParse(body);if(!result.success)throw new HttpError(400,'INVALID_INPUT');return result.data;};
  const userAdmin=async<T>(res:express.Response,permission:Capability,operation:(c:pg.PoolClient)=>Promise<T>)=>{
    if(!config.userAdminDatabaseUrl||!deps.userAdminPool)throw new HttpError(503,'ADMIN_NOT_AVAILABLE');
    return withTransaction(deps.userAdminPool,'lawware_admin_service',{requestId:res.locals.requestId as string,correlationId:res.locals.correlationId as string,service:'lawware-api',userId:(res.locals.internalUser as {id_usuario:string}).id_usuario},async c=>{await requireCapability(c,permission);return operation(c);});
  };
  app.get('/api/v1/admin/users',...protectedRoute,async(req,res)=>{
    const query=z.object({page:z.coerce.number().int().min(1).max(10000).default(1),search:z.string().trim().max(100).default(''),estado:z.enum(['PENDIENTE_REGISTRO','ACTIVO','BLOQUEADO','INACTIVO','ANONIMIZADO']).optional()}).strict().safeParse(req.query);
    if(!query.success)throw new HttpError(400,'INVALID_INPUT');res.json(await userAdmin(res,'ADMIN_USERS_READ',c=>adminUsers.listUsers(c,query.data.page,query.data.search,query.data.estado)));
  });
  app.get('/api/v1/admin/users/summary',...protectedRoute,async(_req,res)=>res.json(await userAdmin(res,'ADMIN_USERS_READ',async c=>(await c.query("SELECT count(*) FILTER(WHERE estado='ACTIVO')::int AS activos,count(*) FILTER(WHERE estado='PENDIENTE_REGISTRO')::int AS pendientes FROM lawware.usuario")).rows[0])));
  app.get('/api/v1/admin/users/:id',...protectedRoute,async(req,res)=>res.json(await userAdmin(res,'ADMIN_USERS_READ',c=>adminUsers.details(c,uuid(req.params.id as string)))));
  app.get('/api/v1/admin/users/:id/roles',...protectedRoute,async(req,res)=>res.json({items:await userAdmin(res,'ADMIN_ROLES_READ',c=>adminUsers.roles(c,uuid(req.params.id as string)))}));
  app.post('/api/v1/admin/users/:id/activate',...protectedRoute,async(req,res)=>{input(z.object({confirmar:z.literal(true)}).strict(),req.body);res.json(await userAdmin(res,'ADMIN_USERS_ACTIVATE',c=>adminUsers.activate(c,uuid(req.params.id as string))));});
  app.get('/api/v1/admin/session-state',authenticateSession,async (_req,res)=>{
    if(!config.editorDatabaseUrl || !deps.authPool)throw new HttpError(503,'ADMIN_NOT_AVAILABLE');
    const user=await findById(deps.authPool,res.locals.verifiedSub as string,{requestId:res.locals.requestId as string,correlationId:res.locals.correlationId as string,service:'lawware-auth'});
    res.json({estado:user?.estado??'NO_VINCULADA'});
  });
  app.get('/api/v1/admin/modules',...protectedRoute,async (_req,res)=>res.json({items:await editor(res,'ADMIN_CONTENT_READ',c=>admin.modules(c))}));
  app.get('/api/v1/admin/modules/summary',...protectedRoute,async (_req,res)=>res.json(await editor(res,'ADMIN_CONTENT_READ',async c=>(await c.query("SELECT (SELECT count(*)::int FROM lawware.modulo WHERE estado='PUBLICADO') AS modulos_publicados,(SELECT count(*)::int FROM lawware.modulo WHERE estado='BORRADOR') AS modulos_borrador,(SELECT count(*)::int FROM lawware.leccion_version WHERE estado='PUBLICADA') AS lecciones_publicadas,(SELECT count(*)::int FROM lawware.leccion_version WHERE estado='BORRADOR') AS lecciones_borrador")).rows[0])));
  app.get('/api/v1/admin/modules/:id',...protectedRoute,async (req,res)=>res.json(await editor(res,'ADMIN_CONTENT_READ',c=>admin.moduleDetail(c,uuid(req.params.id as string)))));
  app.post('/api/v1/admin/modules',...protectedRoute,async (req,res)=>{const data=input(admin.moduleInput,req.body);res.status(201).json(await editor(res,'ADMIN_MODULE_CREATE',c=>admin.createModule(c,data)));});
  app.patch('/api/v1/admin/modules/:id',...protectedRoute,async (req,res)=>{const data=input(admin.moduleInput,req.body);res.json(await editor(res,'ADMIN_MODULE_EDIT',c=>admin.editModule(c,uuid(req.params.id as string),data)));});
  app.get('/api/v1/admin/modules/:id/lessons',...protectedRoute,async (req,res)=>res.json({items:await editor(res,'ADMIN_CONTENT_READ',c=>admin.lessons(c,uuid(req.params.id as string)))}));
  app.post('/api/v1/admin/modules/:id/lessons',...protectedRoute,async (req,res)=>{const data=input(admin.lessonInput,req.body);res.status(201).json(await editor(res,'ADMIN_LESSON_CREATE',(c,actor)=>admin.createLesson(c,uuid(req.params.id as string),actor,data)));});
  app.patch('/api/v1/admin/lessons/:id',...protectedRoute,async (req,res)=>{const data=input(admin.lessonInput,req.body);res.json(await editor(res,'ADMIN_LESSON_EDIT',c=>admin.editLesson(c,uuid(req.params.id as string),data)));});
  app.post('/api/v1/admin/lessons/:id/publish',...protectedRoute,async (req,res)=>res.json(await editor(res,'ADMIN_CONTENT_PUBLISH',c=>admin.publishLesson(c,uuid(req.params.id as string)))));
  app.post('/api/v1/admin/modules/:id/publish',...protectedRoute,async (req,res)=>res.json(await editor(res,'ADMIN_CONTENT_PUBLISH',c=>admin.publishModule(c,uuid(req.params.id as string)))));
  app.get('/api/v1/admin/dilemmas',...protectedRoute,async(_req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');res.json({items:await editor(res,'ADMIN_DILEMMA_READ',c=>adminDilemmas.list(c))});});
  app.post('/api/v1/admin/dilemmas',...protectedRoute,async(req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');const data=input(adminDilemmas.dilemmaInput,req.body);res.status(201).json(await editor(res,'ADMIN_DILEMMA_CREATE',(c,actor)=>adminDilemmas.create(c,actor,data)));});
  app.get('/api/v1/admin/dilemmas/:id',...protectedRoute,async(req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');res.json(await editor(res,'ADMIN_DILEMMA_READ',c=>adminDilemmas.detail(c,uuid(req.params.id as string))));});
  app.patch('/api/v1/admin/dilemmas/:id',...protectedRoute,async(req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');const data=input(adminDilemmas.dilemmaInput,req.body);res.json(await editor(res,'ADMIN_DILEMMA_EDIT',c=>adminDilemmas.edit(c,uuid(req.params.id as string),data)));});
  app.post('/api/v1/admin/dilemmas/:id/publish',...protectedRoute,async(req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');res.json(await editor(res,'ADMIN_DILEMMA_PUBLISH',c=>adminDilemmas.publish(c,uuid(req.params.id as string))));});
  app.get('/api/v1/auth/capabilities', ...protectedRoute, async (_req, res) => { res.json(await appTransaction(res, capabilities)); });
  app.get('/api/v1/academic/modules', ...protectedRoute, async (_req, res) => { res.json({ items: await appTransaction(res, listModules) }); });
  app.get('/api/v1/academic/modules/:id/lessons', ...protectedRoute, async (req, res) => { const id = uuid(req.params.id as string); res.json({ items: await appTransaction(res, c => listLessons(c, id)) }); });
  app.get('/api/v1/academic/lessons/:id', ...protectedRoute, async (req, res) => { const id = uuid(req.params.id as string); res.json(await appTransaction(res, c => lesson(c, id))); });
  app.get('/api/v1/academic/progress', ...protectedRoute, async (_req, res) => { const id = (res.locals.internalUser as { id_usuario: string }).id_usuario; res.json({ items: await appTransaction(res, c => progress(c, id)) }); });
  app.get('/api/v1/academic/evaluations', ...protectedRoute, async (_req, res) => {
    res.json({ items: await appTransaction(res, listPublishedEvaluations) });
  });
  app.get('/api/v1/academic/evaluations/:id/questions', ...protectedRoute, async (req, res) => {
    const id = uuid(req.params.id as string);
    res.json(await appTransaction(res, client => publishedQuestions(client, id)));
  });
  app.post('/api/v1/academic/evaluations/:id/submit', ...protectedRoute, async (req, res) => {
    const id = uuid(req.params.id as string);
    const submission = input(evaluationSubmission, req.body);
    await appTransaction(res, client => requireCapability(client, 'ACADEMIC_READ'));
    res.status(201).json(await gradingTransaction(res, (client, userId) => submitEvaluation(client, userId, id, submission)));
  });
  const dilemmaTx=async<T>(res:express.Response,permission:Capability,operation:(c:pg.PoolClient)=>Promise<T>)=>{
    if(!config.progressDatabaseUrl||!deps.progressPool||!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');
    return withTransaction(deps.progressPool,'lawware_progress_service',{requestId:res.locals.requestId as string,correlationId:res.locals.correlationId as string,service:'lawware-api',userId:(res.locals.internalUser as {id_usuario:string}).id_usuario},async c=>{await requireCapability(c,permission);if(permission==='DILEMMA_RESPOND')await requireCapability(c,'DILEMMA_READ');return operation(c);});
  };
  app.get('/api/v1/dilemmas',...protectedRoute,async(_req,res)=>{if(!config.dilemmaLab)throw new HttpError(503,'DILEMMA_NOT_AVAILABLE');res.json({items:await appTransaction(res,async c=>{await requireCapability(c,'DILEMMA_READ');return (await c.query('SELECT id_dilema_version,titulo,descripcion FROM lawware.v_dilemas_publicados ORDER BY titulo LIMIT 100')).rows;})});});
  app.post('/api/v1/dilemmas/:id/start',...protectedRoute,async(req,res)=>{const id=uuid(req.params.id as string);res.json(await dilemmaTx(res,'DILEMMA_RESPOND',async c=>{try{const r=await c.query('SELECT lawware.fn_dilema_iniciar($1) AS id',[id]);return (await c.query('SELECT lawware.fn_dilema_leer($1) AS datos',[r.rows[0].id])).rows[0].datos;}catch(e){if(typeof e==='object'&&e!==null&&'code' in e&&e.code==='P0001')throw new HttpError(404,'NOT_FOUND');throw e;}}));});
  app.get('/api/v1/dilemmas/sessions/:id',...protectedRoute,async(req,res)=>{const id=uuid(req.params.id as string);res.json(await dilemmaTx(res,'DILEMMA_READ',async c=>{try{return (await c.query('SELECT lawware.fn_dilema_leer($1) AS datos',[id])).rows[0].datos;}catch(e){mapDilemmaFailure(e,404);}}));});
  app.post('/api/v1/dilemmas/sessions/:id/decisions',...protectedRoute,async(req,res)=>{const id=uuid(req.params.id as string);const data=input(z.object({opcion:z.string().uuid(),secuencia:z.number().int().min(1).max(1000)}).strict(),req.body);res.json(await dilemmaTx(res,'DILEMMA_RESPOND',async c=>{try{await c.query('SELECT lawware.fn_dilema_decidir($1,$2,$3)',[id,data.opcion,data.secuencia]);return (await c.query('SELECT lawware.fn_dilema_leer($1) AS datos',[id])).rows[0].datos;}catch(e){mapDilemmaFailure(e,409);}}));});
  app.get('/api/v1/privacy/notices/current', async (req, res) => {
    if (config.nodeEnv === 'production') throw new HttpError(503, 'PRIVACY_NOTICE_NOT_APPROVED');
    if (!config.privacyDatabaseUrl || !deps.privacyPool) throw new HttpError(503, 'PRIVACY_NOT_AVAILABLE');
    const type = z.enum(['INTEGRAL', 'SIMPLIFICADO', 'CORTO']).safeParse(req.query.type);
    if (!type.success) throw new HttpError(400, 'INVALID_INPUT');
    const notice = await currentNotice(deps.privacyPool, type.data);
    res.json({ ...notice, entorno: 'DESARROLLO_LOCAL', pendientes_despliegue: ['proveedores', 'entidades_contractuales', 'regiones_efectivas', 'subencargados', 'transferencias'] });
  });
  const labPool = () => { if (!config.privacyDatabaseUrl || !deps.privacyPool) throw new HttpError(503, 'PRIVACY_NOT_AVAILABLE'); return deps.privacyPool; };
  app.get('/api/v1/privacy/lab/readiness',async(_req,res)=>{
    if(!config.registrationOpen || !deps.localAuth || !deps.authPool || !deps.privacyPool || !deps.appPool || !deps.progressPool)throw new HttpError(503,'PRIVACY_NOT_AVAILABLE');
    const pools:[pg.Pool,RuntimeRole][]=[[deps.authPool,'lawware_auth_service'],[deps.privacyPool,'lawware_privacy_service'],[deps.appPool,'lawware_app'],[deps.progressPool,'lawware_progress_service']];
    for(const [pool,role] of pools){const c=await pool.connect();try{await assertRuntimeRole(c,role);}finally{c.release();}}
    for (const type of ['SIMPLIFICADO','INTEGRAL'] as const) {
      await currentNotice(deps.privacyPool,type);
    }
    const c=await deps.privacyPool.connect();try{const r=await c.query("SELECT to_regprocedure('lawware.fn_completar_registro_academico(uuid,uuid,text)') IS NOT NULL AS available");if(!r.rows[0]?.available)throw new HttpError(503,'PRIVACY_NOT_AVAILABLE');}finally{c.release();}
    res.json({estado:'DISPONIBLE'});
  });
  const labToken = (req: express.Request) => { const token = req.header('X-Lab-Session'); if (!token) throw new HttpError(400, 'INVALID_INPUT'); return token; };
  app.post('/api/v1/privacy/lab/presentation', async (req, res) => {
    if (!config.registrationOpen) throw new HttpError(503, 'REGISTRATION_NOT_AVAILABLE');
    const data = z.object({ tipo: z.enum(['INTEGRAL','SIMPLIFICADO','CORTO']) }).strict().safeParse(req.body);
    if (!data.success) throw new HttpError(400, 'INVALID_INPUT');
    const ip = req.socket.remoteAddress;
    if (!ip) throw new HttpError(503, 'PRIVACY_NOT_AVAILABLE');
    res.json(await startPreregistration(labPool(), labToken(req), data.data.tipo, ip));
  });
  app.get('/api/v1/privacy/lab/session', async (req, res) => { if (!config.registrationOpen) throw new HttpError(503, 'REGISTRATION_NOT_AVAILABLE'); res.json(await getPreregistration(labPool(), labToken(req))); });
  app.post('/api/v1/privacy/lab/decisions', async (req, res) => {
    if (!config.registrationOpen) throw new HttpError(503, 'REGISTRATION_NOT_AVAILABLE');
    const data = z.object({ decisiones: z.array(z.object({ id: z.string().uuid(), aceptada: z.boolean() }).strict()).max(100) }).strict().safeParse(req.body);
    if (!data.success) throw new HttpError(400, 'INVALID_INPUT');
    res.json(await saveDecisions(labPool(), labToken(req), data.data.decisiones));
  });
  app.post('/api/v1/privacy/lab/link', authenticateSession, async (req, res) => {
    if (!config.registrationOpen) throw new HttpError(503, 'REGISTRATION_NOT_AVAILABLE');
    const privacyPool = labPool();
    const token = labToken(req);
    const current = await getPreregistration(privacyPool, token);
    const notice = 'aviso' in current ? current.aviso : undefined;
    const legal = legalAcceptanceEvidence(req.body, token, notice, config.legalAcceptanceSecret);
    if (!legal) throw new HttpError(400, 'LEGAL_ACCEPTANCE_REQUIRED');
    if (!deps.authPool) throw new HttpError(503, 'IDENTITY_STORE_UNAVAILABLE');
    res.json(await linkVerifiedRegistration(deps.authPool, privacyPool, res.locals.verifiedSub as string, token, {
      requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-auth',
    }, legal));
  });
  app.get('/api/v1/privacy/lab/account', authenticateSession, async (_req, res) => {
    if (!config.registrationOpen) throw new HttpError(503, 'REGISTRATION_NOT_AVAILABLE');
    labPool();
    if (!deps.authPool) throw new HttpError(503, 'IDENTITY_STORE_UNAVAILABLE');
    const user = await findById(deps.authPool, res.locals.verifiedSub as string, { requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-auth' });
    res.json({ estado: user?.estado ?? 'NO_VINCULADA' });
  });
  app.post('/api/v1/academic/lessons/:id/progress', ...protectedRoute, async (req, res) => {
    const id = uuid(req.params.id as string);
    const parsed = z.object({ estado: z.enum(['EN_PROGRESO', 'COMPLETADA']) }).strict().safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'INVALID_INPUT');
    if (!deps.progressPool) throw new HttpError(503, 'PROGRESS_STORE_UNAVAILABLE');
    const userId = (res.locals.internalUser as { id_usuario: string }).id_usuario;
    const result = await withTransaction(deps.progressPool, 'lawware_progress_service', { requestId: res.locals.requestId as string, correlationId: res.locals.correlationId as string, service: 'lawware-api', userId }, c => saveProgress(c, userId, id, parsed.data.estado));
    res.json(result);
  });
  app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND')));
  app.use(errorHandler(logger));
  return app;
}
