import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isLegalAcceptance } from '../../src/modules/privacy/application/validate-legal-acceptance.js';

const key='secreto-sintetico-compartido-para-pruebas';
const token='x'.repeat(43);
const notice={id_aviso:'00000000-0000-4000-8000-000000000001',version:'1.1'};
const now=1_800_000_000_000;
function signed(session=token,current=notice,acceptedAt=now){
  const payload={sessionHash:createHash('sha256').update(session).digest('hex'),noticeId:current.id_aviso,noticeVersion:current.version,termsVersion:'2026-10-30',acceptedAt};
  const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature=createHmac('sha256',key).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

describe('aceptación legal firmada para el registro',()=>{
  it('acepta solo la firma ligada a la sesión y versiones vigentes',()=>{
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed()},token,notice,key,now)).toBe(true);
  });
  it('rechaza booleanos sin firma, firmas alteradas y claves ausentes',()=>{
    expect(isLegalAcceptance({acepta_legal:true},token,notice,key,now)).toBe(false);
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:`${signed()}x`},token,notice,key,now)).toBe(false);
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed()},token,notice,undefined,now)).toBe(false);
  });
  it('rechaza firmas de otra sesión, aviso, versión legal o fuera de vigencia',()=>{
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed('y'.repeat(43))},token,notice,key,now)).toBe(false);
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed()},token,{...notice,version:'2.0'},key,now)).toBe(false);
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed(token,notice,now-86_400_001)},token,notice,key,now)).toBe(false);
    expect(isLegalAcceptance({acepta_legal:true,aceptacion_firmada:signed(token,notice,now+1)},token,notice,key,now)).toBe(false);
  });
});
