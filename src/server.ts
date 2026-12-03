import 'dotenv/config';
import pino from 'pino';
import { loadConfig } from './config/env.js';
import { createPool } from './infrastructure/database/pool.js';
import { createApp } from './app.js';
import { closeServer } from './infrastructure/shutdown.js';
import { createLocalAuth } from './modules/auth/local-auth.js';

const logger = pino();
let config;
try { config = loadConfig(process.env); }
catch { logger.fatal({ event: 'configuration.invalid' }); process.exit(1); }
const authPool = config.authDatabaseUrl ? createPool(config.authDatabaseUrl) : undefined;
const authAdapterPool = config.localAuthEnabled && config.authDatabaseUrl
  ? createPool(config.authDatabaseUrl, 10, { postgresOptions: '-c search_path=lawware,public' })
  : undefined;
const appPool = config.appDatabaseUrl ? createPool(config.appDatabaseUrl) : undefined;
const progressPool = config.progressDatabaseUrl ? createPool(config.progressDatabaseUrl) : undefined;
const gradingPool = config.gradingDatabaseUrl ? createPool(config.gradingDatabaseUrl) : undefined;
const privacyPool = config.privacyDatabaseUrl ? createPool(config.privacyDatabaseUrl) : undefined;
const editorPool = config.editorDatabaseUrl ? createPool(config.editorDatabaseUrl) : undefined;
const userAdminPool = config.userAdminDatabaseUrl ? createPool(config.userAdminDatabaseUrl) : undefined;
const localAuth = config.localAuthEnabled && authAdapterPool && config.authSecret && config.authBaseUrl
  ? createLocalAuth(config, authAdapterPool, privacyPool)
  : undefined;
authPool?.on('error', () => logger.error({ event: 'auth_pool.idle_error' }));
authAdapterPool?.on('error', () => logger.error({ event: 'auth_adapter_pool.idle_error' }));
appPool?.on('error', () => logger.error({ event: 'app_pool.idle_error' }));
progressPool?.on('error', () => logger.error({ event: 'progress_pool.idle_error' }));
gradingPool?.on('error', () => logger.error({ event: 'grading_pool.idle_error' }));
privacyPool?.on('error', () => logger.error({ event: 'privacy_pool.idle_error' }));
editorPool?.on('error', () => logger.error({ event: 'editor_pool.idle_error' }));
userAdminPool?.on('error', () => logger.error({ event: 'user_admin_pool.idle_error' }));
const app = createApp(config, { ...(authPool ? { authPool } : {}), ...(localAuth ? { localAuth } : {}), ...(appPool ? { appPool } : {}), ...(progressPool ? { progressPool } : {}), ...(gradingPool ? { gradingPool } : {}), ...(privacyPool ? { privacyPool } : {}), ...(editorPool ? { editorPool } : {}), ...(userAdminPool ? { userAdminPool } : {}), logger });
const server = app.listen(config.port, config.host, () => logger.info({ event: 'server.listening', port: config.port }));
server.on('error', () => { logger.fatal({ event: 'server.failed' }); process.exitCode = 1; void shutdown(); });
let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  try {
    await closeServer(server, [authPool, authAdapterPool, appPool, progressPool, gradingPool, privacyPool, editorPool,userAdminPool].filter((pool) => pool !== undefined));
    logger.info({ event: 'server.stopped' });
  } catch { logger.error({ event: 'shutdown.failed' }); process.exitCode = 1; }
}
process.once('SIGTERM', () => { void shutdown(); });
process.once('SIGINT', () => { void shutdown(); });
