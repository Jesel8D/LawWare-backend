import { describe, expect, it } from 'vitest';
import { validateDecisions } from '../../src/modules/privacy/application/validate-decisions.js';

describe('validación preparatoria de decisiones', () => {
  const purposes = [{ id: 'a', requiereConsentimiento: true }, { id: 'b', requiereConsentimiento: true }, { id: 'c', requiereConsentimiento: false }];
  it('acepta decisiones explícitas independientes de aceptación o rechazo', () => {
    expect(validateDecisions(purposes, [{ id: 'a', aceptada: true }, { id: 'b', aceptada: false }])).toBe(true);
  });
  it('rechaza decisiones incompletas, duplicadas, ajenas y sin finalidades consentibles', () => {
    expect(validateDecisions(purposes, [{ id: 'a', aceptada: true }])).toBe(false);
    expect(validateDecisions(purposes, [{ id: 'a', aceptada: true }, { id: 'a', aceptada: false }])).toBe(false);
    expect(validateDecisions(purposes, [{ id: 'a', aceptada: true }, { id: 'c', aceptada: true }])).toBe(false);
    expect(validateDecisions([{ id: 'c', requiereConsentimiento: false }], [])).toBe(false);
  });
});
