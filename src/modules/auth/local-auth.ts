import { betterAuth } from 'better-auth';
import { createAuthMiddleware, APIError } from 'better-auth/api';
import type pg from 'pg';
import type { AppConfig } from '../../config/env.js';
import { getPreregistration } from '../privacy/infrastructure/preregistration.js';
import { isLegalAcceptance } from '../privacy/application/validate-legal-acceptance.js';

export function createLocalAuth(config: AppConfig, pool: pg.Pool, privacyPool?: pg.Pool) {
  if (!config.authSecret || !config.authBaseUrl) throw new Error('Autenticación local sin configuración segura');
  return betterAuth({
    appName: 'LawWare',
    baseURL: config.authBaseUrl,
    basePath: '/api/v1/authentication',
    secret: config.authSecret,
    trustedOrigins: config.corsOrigins,
    database: pool,
    advanced: { database: { generateId: false }, useSecureCookies: config.nodeEnv === 'production' },
    user: {
      modelName: 'usuario',
      fields: { name: 'nombre', email: 'correo', emailVerified: 'correo_verificado', image: 'imagen_url', createdAt: 'fecha_registro', updatedAt: 'fecha_actualizacion' },
      additionalFields: { auth_local: { type: 'boolean', required: true, defaultValue: true, input: false, returned: false } },
    },
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60, modelName: 'session' },
    account: { modelName: 'account' },
    verification: { modelName: 'verification' },
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128, requireEmailVerification: false },
    rateLimit: { enabled: true, window: 60, max: 10, customRules: {
      '/sign-in/email': { window: 60, max: 5 }, '/sign-up/email': { window: 60, max: 3 },
    } },
    hooks: {
      before: createAuthMiddleware(async ctx => {
        if (ctx.path !== '/sign-up/email') return;
        if (!config.registrationOpen || !privacyPool || !config.legalAcceptanceSecret) {
          throw new APIError('SERVICE_UNAVAILABLE', { message: 'El registro no está habilitado en esta instancia.' });
        }
        const token = ctx.headers?.get('x-lab-session') ?? '';
        const cookie = ctx.headers?.get('cookie') ?? '';
        const acceptance = cookie.split(';').map(part => part.trim()).find(part => part.startsWith('lawware_lab_legal_acceptance='))?.slice('lawware_lab_legal_acceptance='.length);
        if (!token || !acceptance) throw new APIError('FORBIDDEN', { message: 'Primero debes aceptar el aviso vigente.' });
        let current;
        try { current = await getPreregistration(privacyPool, token); }
        catch { throw new APIError('FORBIDDEN', { message: 'La sesión de registro no es válida.' }); }
        if ('estado' in current || !current.confirmado || !isLegalAcceptance({ acepta_legal: true, aceptacion_firmada: decodeURIComponent(acceptance) }, token, current.aviso, config.legalAcceptanceSecret)) {
          throw new APIError('FORBIDDEN', { message: 'Debes confirmar las decisiones y aceptar el aviso para crear la cuenta.' });
        }
      }),
    },
  });
}

export type LocalAuth = ReturnType<typeof createLocalAuth>;
