/** Validación preparatoria; no registra ni autoriza consentimiento. */
export function validateDecisions(
  purposes: ReadonlyArray<{ id: string; requiereConsentimiento: boolean }>,
  decisions: ReadonlyArray<{ id: string; aceptada: boolean }>,
): boolean {
  const required = purposes.filter(purpose => purpose.requiereConsentimiento).map(purpose => purpose.id);
  if (new Set(purposes.map(purpose => purpose.id)).size !== purposes.length || required.length === 0) return false;
  const selected = new Set(decisions.map(decision => decision.id));
  return selected.size === decisions.length && decisions.every(decision => typeof decision.aceptada === 'boolean') &&
    selected.size === required.length && required.every(id => selected.has(id));
}
