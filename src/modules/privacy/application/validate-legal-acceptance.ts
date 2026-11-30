import { z } from 'zod';

const legalAcceptance = z.object({ acepta_legal:z.literal(true) }).strict();

export function isLegalAcceptance(value:unknown):boolean {
  return legalAcceptance.safeParse(value).success;
}
