import type pg from 'pg';
import { z } from 'zod';
import { HttpError } from '../../shared/errors/http-error.js';
export const dilemmaInput=z.object({id_modulo:z.string().uuid(),titulo:z.string().trim().min(1).max(180),descripcion:z.string().trim().min(1).max(5000),escenario:z.string().trim().min(1).max(10000),opciones:z.array(z.object({texto:z.string().trim().min(1).max(1000),retroalimentacion:z.string().trim().min(1).max(3000)}).strict()).min(2).max(4)}).strict();
export type DilemmaInput=z.infer<typeof dilemmaInput>;
export async function list(c:pg.PoolClient) {return (await c.query('SELECT v.id_dilema_version,v.id_dilema,v.titulo,v.descripcion,v.estado,d.id_modulo FROM lawware.dilema_version v JOIN lawware.dilema d USING(id_dilema) ORDER BY v.fecha_creacion DESC LIMIT 100')).rows;}
export async function detail(c:pg.PoolClient,id:string){
  const v=await c.query("SELECT v.id_dilema_version,v.titulo,v.descripcion,v.estado,d.id_modulo,n.contenido AS escenario FROM lawware.dilema_version v JOIN lawware.dilema d USING(id_dilema) JOIN lawware.nodo_dilema n ON n.id_dilema_version=v.id_dilema_version AND n.es_inicial WHERE v.id_dilema_version=$1",[id]);
  if(!v.rowCount)throw new HttpError(404,'NOT_FOUND');
  const options=await c.query('SELECT o.texto,n.contenido AS retroalimentacion FROM lawware.opcion_decision o JOIN lawware.nodo_dilema n ON n.id_nodo=o.id_nodo_destino WHERE o.id_dilema_version=$1 ORDER BY o.orden',[id]);return {...v.rows[0],opciones:options.rows};
}
export async function create(c:pg.PoolClient,actor:string,input:DilemmaInput){
  const m=await c.query('SELECT 1 FROM lawware.modulo WHERE id_modulo=$1',[input.id_modulo]);if(!m.rowCount)throw new HttpError(404,'NOT_FOUND');
  const d=await c.query('INSERT INTO lawware.dilema(id_modulo,creado_por) VALUES($1,$2) RETURNING id_dilema',[input.id_modulo,actor]);
  const v=await c.query('INSERT INTO lawware.dilema_version(id_dilema,numero_version,titulo,descripcion,creado_por) VALUES($1,1,$2,$3,$4) RETURNING id_dilema_version,estado',[d.rows[0].id_dilema,input.titulo,input.descripcion,actor]);
  const version=v.rows[0].id_dilema_version;const start=await c.query("INSERT INTO lawware.nodo_dilema(id_dilema_version,contenido,tipo_nodo,es_inicial) VALUES($1,$2,'DECISION',true) RETURNING id_nodo",[version,input.escenario]);
  for(const [i,o] of input.opciones.entries()){const end=await c.query("INSERT INTO lawware.nodo_dilema(id_dilema_version,contenido,tipo_nodo,es_final) VALUES($1,$2,'RESULTADO',true) RETURNING id_nodo",[version,o.retroalimentacion]);await c.query('INSERT INTO lawware.opcion_decision(id_dilema_version,id_nodo_origen,id_nodo_destino,texto,orden) VALUES($1,$2,$3,$4,$5)',[version,start.rows[0].id_nodo,end.rows[0].id_nodo,o.texto,i+1]);}
  return v.rows[0];
}
export async function publish(c:pg.PoolClient,id:string){const result=await c.query("UPDATE lawware.dilema_version SET estado='PUBLICADA',fecha_publicacion=clock_timestamp() WHERE id_dilema_version=$1 AND estado='BORRADOR' RETURNING id_dilema_version,estado",[id]);if(!result.rowCount)throw new HttpError(409,'VERSION_NOT_PUBLISHABLE');return result.rows[0];}
export async function edit(c:pg.PoolClient,id:string,input:DilemmaInput){
  const version=await c.query("SELECT d.id_modulo FROM lawware.dilema_version v JOIN lawware.dilema d USING(id_dilema) WHERE v.id_dilema_version=$1 AND v.estado='BORRADOR' AND v.fecha_publicacion IS NULL FOR UPDATE OF v",[id]);
  if(!version.rowCount||version.rows[0].id_modulo!==input.id_modulo)throw new HttpError(409,'VERSION_NOT_EDITABLE');
  const nodes=await c.query('SELECT id_nodo,tipo_nodo,es_final FROM lawware.nodo_dilema WHERE id_dilema_version=$1 AND es_inicial',[id]);
  const options=await c.query('SELECT o.id_opcion,o.id_nodo_destino,n.tipo_nodo,n.es_final FROM lawware.opcion_decision o JOIN lawware.nodo_dilema n ON n.id_nodo=o.id_nodo_destino WHERE o.id_dilema_version=$1 AND o.id_nodo_origen=$2 ORDER BY o.orden',[id,nodes.rows[0]?.id_nodo]);
  const shape=await c.query('SELECT (SELECT count(*)::int FROM lawware.nodo_dilema WHERE id_dilema_version=$1) AS nodos,(SELECT count(*)::int FROM lawware.opcion_decision WHERE id_dilema_version=$1) AS opciones',[id]);
  if(nodes.rowCount!==1||nodes.rows[0].tipo_nodo!=='DECISION'||nodes.rows[0].es_final||options.rowCount!==input.opciones.length||shape.rows[0].nodos!==input.opciones.length+1||shape.rows[0].opciones!==input.opciones.length||new Set(options.rows.map(x=>x.id_nodo_destino)).size!==options.rows.length||options.rows.some(x=>x.tipo_nodo!=='RESULTADO'||!x.es_final))throw new HttpError(409,'DILEMMA_STRUCTURE_CONFLICT');
  await c.query('UPDATE lawware.dilema_version SET titulo=$2,descripcion=$3 WHERE id_dilema_version=$1',[id,input.titulo,input.descripcion]);
  await c.query('UPDATE lawware.nodo_dilema SET contenido=$2 WHERE id_nodo=$1',[nodes.rows[0].id_nodo,input.escenario]);
  for(const [i,o] of input.opciones.entries()){await c.query('UPDATE lawware.opcion_decision SET texto=$2 WHERE id_opcion=$1',[options.rows[i].id_opcion,o.texto]);await c.query('UPDATE lawware.nodo_dilema SET contenido=$2 WHERE id_nodo=$1',[options.rows[i].id_nodo_destino,o.retroalimentacion]);}
  return {id_dilema_version:id,estado:'BORRADOR'};
}
