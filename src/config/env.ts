import { z } from 'zod';

const nonempty = z.string().trim().min(1).optional();
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.enum(['127.0.0.1', '::1', '0.0.0.0', '::']).default('127.0.0.1'),
  CORS_ORIGINS: z.string().default(''),
  LAWWARE_AUTH_SECRET: z.string().trim().min(32).optional(),
  LAWWARE_AUTH_BASE_URL: nonempty,
  LAWWARE_LOCAL_AUTH_ENABLED: z.enum(['0','1']).default('0'),
  AUTH_DATABASE_URL: nonempty,
  APP_DATABASE_URL: nonempty,
  PROGRESS_DATABASE_URL: nonempty,
  GRADING_DATABASE_URL: nonempty,
  PRIVACY_DATABASE_URL: nonempty,
  LAWWARE_PRIVACY_LAB: z.enum(['0', '1']).default('0'),
  LAWWARE_OPEN_ACADEMIC_REGISTRATION: z.enum(['0', '1']).default('0'),
  LAWWARE_LEGAL_ACCEPTANCE_SECRET: z.string().trim().min(32).optional(),
  EDITOR_DATABASE_URL: nonempty,
  USER_ADMIN_DATABASE_URL: nonempty,
  LAWWARE_ADMIN_LAB: z.enum(['0', '1']).default('0'),
  LAWWARE_DILEMMA_LAB: z.enum(['0', '1']).default('0'),
});

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: '127.0.0.1' | '::1' | '0.0.0.0' | '::';
  corsOrigins: string[];
  authSecret?: string;
  authBaseUrl?: string;
  localAuthEnabled: boolean;
  authDatabaseUrl?: string;
  appDatabaseUrl?: string;
  progressDatabaseUrl?: string;
  gradingDatabaseUrl?: string;
  privacyDatabaseUrl?: string;
  editorDatabaseUrl?: string;
  userAdminDatabaseUrl?: string;
  dilemmaLab?: boolean;
  integratedLab?: boolean;
  registrationOpen: boolean;
  legalAcceptanceSecret?: string;
};

function clean(value: string | undefined): string | undefined {
  return value?.trim() ? value : undefined;
}

export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  const input = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, clean(value)]));
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error('Configuración de entorno inválida');
  const e = parsed.data;
  const integrated = e.LAWWARE_ADMIN_LAB === '1' && e.LAWWARE_PRIVACY_LAB === '1';
  const openRegistrationLab = e.NODE_ENV === 'development' && e.LAWWARE_PRIVACY_LAB === '1' && e.LAWWARE_OPEN_ACADEMIC_REGISTRATION === '1';
  if (e.LAWWARE_OPEN_ACADEMIC_REGISTRATION === '1' && !openRegistrationLab) throw new Error('Open academic registration requires local development and Privacy');
  if (openRegistrationLab && !e.LAWWARE_LEGAL_ACCEPTANCE_SECRET) throw new Error('El registro requiere la firma compartida de aceptación legal');
  if(e.LAWWARE_DILEMMA_LAB==='1' && (e.LAWWARE_ADMIN_LAB!=='1'||!e.PROGRESS_DATABASE_URL))throw new Error('Dilemas requieren laboratorio independiente');
  if (e.LAWWARE_ADMIN_LAB === '1') {
    if (e.NODE_ENV !== 'development' || e.HOST !== '127.0.0.1' || !e.EDITOR_DATABASE_URL || !e.AUTH_DATABASE_URL || !e.APP_DATABASE_URL) throw new Error('Administración requiere laboratorio local aislado');
    const urls = [e.EDITOR_DATABASE_URL, e.AUTH_DATABASE_URL, e.APP_DATABASE_URL, e.PROGRESS_DATABASE_URL,e.GRADING_DATABASE_URL,e.USER_ADMIN_DATABASE_URL,...(integrated?[e.PRIVACY_DATABASE_URL]:[])].filter((x): x is string => !!x).map(value => { try { return new URL(value); } catch { throw new Error('URL de laboratorio inválida'); } });
    const first = urls[0]!;
    if (urls.some(u => !['postgres:', 'postgresql:'].includes(u.protocol) || u.hostname !== '127.0.0.1' || u.port !== '55439' || u.pathname !== first.pathname || u.search || u.hash || !/^\/lawware_admin_lab_[a-f0-9]{12}$/.test(u.pathname)) || new Set(urls.map(u => u.username)).size !== urls.length) throw new Error('Pools administrativos requieren identidades y base local aisladas');
  } else if (e.EDITOR_DATABASE_URL || e.USER_ADMIN_DATABASE_URL) throw new Error('Administración solo disponible en laboratorio administrativo');
  if (e.LAWWARE_PRIVACY_LAB === '1') {
    if (e.NODE_ENV !== 'development' || !['127.0.0.1', '::1'].includes(e.HOST) || !e.PRIVACY_DATABASE_URL) throw new Error('Privacy solo está disponible en laboratorio local');
    let privacyUrl: URL;
    try { privacyUrl = new URL(e.PRIVACY_DATABASE_URL); } catch { throw new Error('URL Privacy inválida'); }
    const validPrivacyDb = integrated || openRegistrationLab ? privacyUrl.pathname === '/lawware_admin_lab_b1069194a4ee' : /^\/lawware_backend_test_[a-f0-9]{12}$/.test(privacyUrl.pathname);
    if (!['postgres:', 'postgresql:'].includes(privacyUrl.protocol) || !privacyUrl.username || privacyUrl.search || privacyUrl.hash || privacyUrl.hostname !== '127.0.0.1' || privacyUrl.port !== '55439' || !validPrivacyDb) throw new Error('Privacy requiere base local desechable');
    if ([e.AUTH_DATABASE_URL, e.APP_DATABASE_URL, e.PROGRESS_DATABASE_URL].includes(e.PRIVACY_DATABASE_URL)) throw new Error('Privacy requiere identidad técnica separada');
    for (const other of [e.AUTH_DATABASE_URL, e.APP_DATABASE_URL, e.PROGRESS_DATABASE_URL]) if (other) {
      let url: URL; try { url = new URL(other); } catch { throw new Error('URL de laboratorio inválida'); }
      if (url.hostname !== privacyUrl.hostname || url.port !== privacyUrl.port || url.pathname !== privacyUrl.pathname || url.search || url.hash) throw new Error('Los pools del laboratorio deben usar la misma base desechable');
    }
  }
  const origins = e.CORS_ORIGINS.split(',').map((x) => x.trim()).filter(Boolean);
  for (const origin of origins) {
    let url: URL;
    try { url = new URL(origin); } catch { throw new Error('Origen CORS inválido'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin || url.username || url.password) {
      throw new Error('Origen CORS inválido');
    }
  }
  let authBaseUrl: string | undefined;
  if (e.LAWWARE_AUTH_BASE_URL) {
    let base: URL;
    try { base = new URL(e.LAWWARE_AUTH_BASE_URL); } catch { throw new Error('URL de autenticación inválida'); }
    if (!['http:', 'https:'].includes(base.protocol) || base.pathname !== '/' || base.search || base.hash || base.username || base.password || (e.NODE_ENV === 'production' && base.protocol !== 'https:')) throw new Error('URL de autenticación inválida');
    authBaseUrl = base.origin;
  }
  for (const value of [e.AUTH_DATABASE_URL, e.APP_DATABASE_URL, e.PROGRESS_DATABASE_URL, e.GRADING_DATABASE_URL]) {
    if (value) {
      let url: URL;
      try { url = new URL(value); } catch { throw new Error('URL PostgreSQL inválida'); }
      if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname || url.pathname === '/') {
        throw new Error('URL PostgreSQL inválida');
      }
    }
  }
  if (e.AUTH_DATABASE_URL && e.APP_DATABASE_URL && e.AUTH_DATABASE_URL === e.APP_DATABASE_URL) {
    throw new Error('Las identidades técnicas de Auth y aplicación deben ser distintas');
  }
  if (e.PROGRESS_DATABASE_URL && [e.AUTH_DATABASE_URL, e.APP_DATABASE_URL].includes(e.PROGRESS_DATABASE_URL)) throw new Error('La identidad de progreso debe ser distinta');
  if (e.GRADING_DATABASE_URL && [e.AUTH_DATABASE_URL, e.APP_DATABASE_URL, e.PROGRESS_DATABASE_URL, e.PRIVACY_DATABASE_URL].includes(e.GRADING_DATABASE_URL)) throw new Error('La identidad de calificación debe ser distinta');
  if (e.GRADING_DATABASE_URL) {
    if (!e.APP_DATABASE_URL) throw new Error('Calificación requiere una base de aplicación configurada');
    const grading = new URL(e.GRADING_DATABASE_URL); const application = new URL(e.APP_DATABASE_URL);
    if (grading.username === application.username || grading.hostname !== application.hostname || grading.port !== application.port || grading.pathname !== application.pathname || grading.search || grading.hash) throw new Error('Calificación requiere un login separado en la misma base');
  }
  if (e.NODE_ENV === 'production' && (e.LAWWARE_LOCAL_AUTH_ENABLED !== '1' || !e.LAWWARE_AUTH_SECRET || !authBaseUrl || !e.AUTH_DATABASE_URL || !e.APP_DATABASE_URL || !origins.length)) {
    throw new Error('Configuración de producción incompleta');
  }
  if (e.LAWWARE_LOCAL_AUTH_ENABLED === '1' && (!e.LAWWARE_AUTH_SECRET || !authBaseUrl || !e.AUTH_DATABASE_URL)) throw new Error('Autenticación local requiere secreto, URL y base de identidad');
  return {
    nodeEnv: e.NODE_ENV, port: e.PORT, host: e.HOST, corsOrigins: origins,
    registrationOpen: openRegistrationLab,
    ...(e.LAWWARE_LEGAL_ACCEPTANCE_SECRET ? { legalAcceptanceSecret: e.LAWWARE_LEGAL_ACCEPTANCE_SECRET } : {}),
    ...(e.LAWWARE_AUTH_SECRET ? { authSecret: e.LAWWARE_AUTH_SECRET } : {}),
    ...(authBaseUrl ? { authBaseUrl } : {}),
    localAuthEnabled:e.LAWWARE_LOCAL_AUTH_ENABLED==='1',
    ...(e.AUTH_DATABASE_URL ? { authDatabaseUrl: e.AUTH_DATABASE_URL } : {}),
    ...(e.APP_DATABASE_URL ? { appDatabaseUrl: e.APP_DATABASE_URL } : {}),
    ...(e.PROGRESS_DATABASE_URL ? { progressDatabaseUrl: e.PROGRESS_DATABASE_URL } : {}),
    ...(e.GRADING_DATABASE_URL ? { gradingDatabaseUrl: e.GRADING_DATABASE_URL } : {}),
    ...(e.LAWWARE_PRIVACY_LAB === '1' && e.PRIVACY_DATABASE_URL ? { privacyDatabaseUrl: e.PRIVACY_DATABASE_URL } : {}),
    ...(e.LAWWARE_ADMIN_LAB === '1' && e.EDITOR_DATABASE_URL ? { editorDatabaseUrl: e.EDITOR_DATABASE_URL } : {}),
    ...(e.LAWWARE_ADMIN_LAB === '1' && e.USER_ADMIN_DATABASE_URL ? { userAdminDatabaseUrl: e.USER_ADMIN_DATABASE_URL } : {}),
    ...(e.LAWWARE_DILEMMA_LAB === '1' ? { dilemmaLab:true } : {}),
    ...(integrated ? { integratedLab:true } : {}),
  };
}
