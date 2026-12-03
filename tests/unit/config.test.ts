import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';

describe('configuration', () => {
  it('starts without authentication or external services in development', () => {
    const config=loadConfig({});
    expect(config.authSecret).toBeUndefined();
    expect(config.authBaseUrl).toBeUndefined();
  });
  it.each([
    { PORT: '0' }, { PORT: 'invalid' }, { NODE_ENV: 'invalid' },
    { LAWWARE_AUTH_SECRET:'corto' }, { LAWWARE_AUTH_BASE_URL:'javascript:alert(1)' },
    { LAWWARE_AUTH_BASE_URL:'https://example.com/path' },
    { CORS_ORIGINS: '*' }, { CORS_ORIGINS: 'https://example.com/path' },
    { AUTH_DATABASE_URL: 'https://example.com/' }, { NODE_ENV: 'production' },
    { AUTH_DATABASE_URL: 'postgres://a@localhost/db', APP_DATABASE_URL: 'postgres://a@localhost/db' },
  ])('rejects invalid or incomplete settings', input => { expect(() => loadConfig(input)).toThrow(); });
  it('accepts local authentication and explicit trusted origins',()=>{
    const config=loadConfig({LAWWARE_AUTH_SECRET:'a'.repeat(48),LAWWARE_AUTH_BASE_URL:'http://127.0.0.1:3001',CORS_ORIGINS:'http://localhost:3000'});
    expect(config.authBaseUrl).toBe('http://127.0.0.1:3001');
    expect(config.corsOrigins).toEqual(['http://localhost:3000']);
  });
  it('requires a separate grading login on the application database', () => {
    const config=loadConfig({APP_DATABASE_URL:'postgresql://app@localhost/lawware',GRADING_DATABASE_URL:'postgresql://grader@localhost/lawware'});
    expect(config.gradingDatabaseUrl).toBe('postgresql://grader@localhost/lawware');
    expect(()=>loadConfig({APP_DATABASE_URL:'postgresql://app@localhost/lawware',GRADING_DATABASE_URL:'postgresql://app@localhost/lawware'})).toThrow();
    expect(()=>loadConfig({GRADING_DATABASE_URL:'postgresql://grader@localhost/lawware'})).toThrow();
  });
});
