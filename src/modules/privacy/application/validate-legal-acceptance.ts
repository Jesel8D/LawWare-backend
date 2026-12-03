import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const termsVersion = '2026-10-30';
const legalAcceptance = z.object({ acepta_legal:z.literal(true), aceptacion_firmada:z.string().min(20).max(4096) }).strict();
const signedPayload = z.object({
  sessionHash:z.string().regex(/^[a-f0-9]{64}$/),
  noticeId:z.string().uuid(),
  noticeVersion:z.string().min(1).max(40),
  termsVersion:z.string(),
  acceptedAt:z.number().int().safe(),
}).strict();

export function legalAcceptanceEvidence(value:unknown, sessionToken:string, notice:{id_aviso:string;version:string}|undefined, signingKey:string|undefined, now=Date.now()):{version_terminos:string;fecha_aceptacion:Date}|null {
  if (!signingKey || !notice || !sessionToken) return null;
  const input=legalAcceptance.safeParse(value);
  if (!input.success) return null;
  const [encoded,signature,extra]=input.data.aceptacion_firmada.split('.');
  if (!encoded || !signature || extra!==undefined) return null;
  const expected=createHmac('sha256',signingKey).update(encoded).digest();
  let received:Buffer;
  try { received=Buffer.from(signature,'base64url'); } catch { return null; }
  if (received.length!==expected.length || !timingSafeEqual(received,expected)) return null;
  let payload:unknown;
  try { payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8')); } catch { return null; }
  const parsed=signedPayload.safeParse(payload);
  if (!parsed.success) return null;
  const item=parsed.data;
  if (!(item.sessionHash===createHash('sha256').update(sessionToken).digest('hex')
    && item.noticeId===notice.id_aviso && item.noticeVersion===notice.version
    && item.termsVersion===termsVersion && item.acceptedAt<=now && now-item.acceptedAt<=86_400_000)) return null;
  return {version_terminos:item.termsVersion,fecha_aceptacion:new Date(item.acceptedAt)};
}

export function isLegalAcceptance(value:unknown, sessionToken:string, notice:{id_aviso:string;version:string}|undefined, signingKey:string|undefined, now=Date.now()):boolean {
  return legalAcceptanceEvidence(value,sessionToken,notice,signingKey,now) !== null;
}
