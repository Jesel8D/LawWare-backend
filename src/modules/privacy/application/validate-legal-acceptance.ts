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

export function isLegalAcceptance(value:unknown, sessionToken:string, notice:{id_aviso:string;version:string}|undefined, signingKey:string|undefined, now=Date.now()):boolean {
  if (!signingKey || !notice || !sessionToken) return false;
  const input=legalAcceptance.safeParse(value);
  if (!input.success) return false;
  const [encoded,signature,extra]=input.data.aceptacion_firmada.split('.');
  if (!encoded || !signature || extra!==undefined) return false;
  const expected=createHmac('sha256',signingKey).update(encoded).digest();
  let received:Buffer;
  try { received=Buffer.from(signature,'base64url'); } catch { return false; }
  if (received.length!==expected.length || !timingSafeEqual(received,expected)) return false;
  let payload:unknown;
  try { payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8')); } catch { return false; }
  const parsed=signedPayload.safeParse(payload);
  if (!parsed.success) return false;
  const item=parsed.data;
  return item.sessionHash===createHash('sha256').update(sessionToken).digest('hex')
    && item.noticeId===notice.id_aviso && item.noticeVersion===notice.version
    && item.termsVersion===termsVersion && item.acceptedAt<=now && now-item.acceptedAt<=86_400_000;
}
