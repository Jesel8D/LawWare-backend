import { HttpError } from '../../../shared/errors/http-error.js';

export function mapDilemmaFailure(error: unknown, fallbackStatus: 404 | 409): never {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P0001') {
    if ('message' in error && error.message === 'DILEMMA_CONSENT_REQUIRED') {
      throw new HttpError(403, 'DILEMMA_CONSENT_REQUIRED');
    }
    throw new HttpError(fallbackStatus, fallbackStatus === 404 ? 'NOT_FOUND' : 'OPERATION_CONFLICT');
  }
  throw error;
}
