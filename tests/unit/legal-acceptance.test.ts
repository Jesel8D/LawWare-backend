import { describe, expect, it } from 'vitest';
import { isLegalAcceptance } from '../../src/modules/privacy/application/validate-legal-acceptance.js';

describe('aceptación de términos para registro', () => {
  it('requiere una aceptación explícita', () => {
    expect(isLegalAcceptance({ acepta_legal:true })).toBe(true);
    expect(isLegalAcceptance({ acepta_legal:false })).toBe(false);
    expect(isLegalAcceptance({})).toBe(false);
    expect(isLegalAcceptance({ acepta_legal:true, rol:'ADMIN' })).toBe(false);
  });
});
