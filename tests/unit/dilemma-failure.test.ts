import { describe, expect, it } from 'vitest';
import { HttpError } from '../../src/shared/errors/http-error.js';
import { mapDilemmaFailure } from '../../src/modules/dilemmas/application/map-dilemma-failure.js';

describe('errores persistentes de dilemas', () => {
  it('expone un error de negocio acotado para la falta de consentimiento', () => {
    try {
      mapDilemmaFailure({ code: 'P0001', message: 'DILEMMA_CONSENT_REQUIRED' }, 409);
      throw new Error('expected mapping');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect(error).toMatchObject({ status: 403, code: 'DILEMMA_CONSENT_REQUIRED' });
    }
  });

  it('conserva la traducción de conflictos y no oculta errores desconocidos', () => {
    try {
      mapDilemmaFailure({ code: 'P0001', message: 'CONFLICT' }, 409);
    } catch (error) {
      expect(error).toMatchObject({ status: 409, code: 'OPERATION_CONFLICT' });
    }
    const unexpected = new Error('unexpected');
    expect(() => mapDilemmaFailure(unexpected, 404)).toThrow(unexpected);
  });
});
