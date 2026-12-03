import type pg from 'pg';
import { HttpError } from '../../shared/errors/http-error.js';
export async function listUsers(c:pg.PoolClient,page:number,search:string,state:string|undefined) {
  const result=await c.query(`SELECT u.id_usuario,u.nombre,u.correo,u.estado,u.fecha_registro,lawware.fn_admin_usuarios_vinculo(u.id_usuario) AS vinculada,
  COALESCE((SELECT array_agg(r.codigo ORDER BY r.codigo) FROM lawware.usuario_rol ur JOIN lawware.rol r USING(id_rol) WHERE ur.id_usuario=u.id_usuario AND ur.estado='ACTIVO' AND r.estado='ACTIVO' AND ur.fecha_asignacion<=statement_timestamp() AND (ur.fecha_fin IS NULL OR ur.fecha_fin>statement_timestamp())),'{}'::text[]) AS roles
  FROM lawware.usuario u WHERE ($1='' OR position(lower($1) in lower(u.nombre))>0 OR position(lower($1) in lower(u.correo))>0) AND ($2::text IS NULL OR u.estado=$2) ORDER BY u.fecha_registro,u.id_usuario LIMIT 21 OFFSET $3`,[search,state??null,(page-1)*20]);
  return {items:result.rows.slice(0,20),page,hasMore:result.rows.length>20};
}
export async function details(c:pg.PoolClient,id:string) {
  const result=await c.query(`SELECT u.id_usuario,u.nombre,u.correo,u.estado,u.fecha_registro,lawware.fn_admin_usuarios_vinculo(u.id_usuario) AS vinculada FROM lawware.usuario u WHERE u.id_usuario=$1`,[id]);
  if(!result.rowCount)throw new HttpError(404,'NOT_FOUND');return result.rows[0];
}
export async function roles(c:pg.PoolClient,id:string) {
  await details(c,id);return (await c.query("SELECT r.codigo AS rol,p.codigo AS permiso FROM lawware.usuario_rol ur JOIN lawware.rol r USING(id_rol) LEFT JOIN lawware.rol_permiso rp USING(id_rol) LEFT JOIN lawware.permiso p ON p.id_permiso=rp.id_permiso AND p.estado='ACTIVO' WHERE ur.id_usuario=$1 AND ur.estado='ACTIVO' AND r.estado='ACTIVO' AND ur.fecha_asignacion<=statement_timestamp() AND (ur.fecha_fin IS NULL OR ur.fecha_fin>statement_timestamp()) ORDER BY r.codigo,p.codigo",[id])).rows;
}
export async function activate(c:pg.PoolClient,id:string) {
  try {await c.query('SELECT lawware.fn_admin_activar_cuenta_local($1)',[id]);}catch(e){if(typeof e==='object'&&e!==null&&'code' in e){if(e.code==='P0001')throw new HttpError(409,'NOT_ELIGIBLE');if(e.code==='42501')throw new HttpError(403,'FORBIDDEN');}throw e;}
  return {estado:'ACTIVO'};
}
