// Contenido de exploración exclusivamente sintético; no sustituye revisión académica ni jurídica.
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import pg from 'pg';

const catalogo=[
 ['Fundamentos de ética informática',['Introducción a la ética','Diferencia entre ética, moral y derecho','Principios éticos aplicados a la informática','Responsabilidad en el desarrollo tecnológico']],
 ['Ética profesional',['Responsabilidad del profesional informático','Confidencialidad y conflictos de interés','Códigos de ética profesional','Toma de decisiones responsables']],
 ['Privacidad y protección de datos',['Conceptos fundamentales de privacidad','Datos personales y su tratamiento','Finalidades y consentimiento','Responsabilidad en el manejo de información']],
 ['Propiedad intelectual y software',['Fundamentos de propiedad intelectual','Derechos de autor','Licencias de software','Uso responsable de recursos digitales']],
 ['Seguridad de la información',['Confidencialidad, integridad y disponibilidad','Responsabilidad en la gestión de información','Buenas prácticas de seguridad','Consecuencias éticas de las vulneraciones de información']],
 ['Impacto social de la tecnología',['Brecha digital','Accesibilidad e inclusión','Responsabilidad social','Consecuencias de la automatización']],
 ['Ética de la inteligencia artificial',['Introducción a la ética de la IA','Sesgos y discriminación','Transparencia y responsabilidad','Uso académico y profesional responsable']],
];
function id(kind,n) { const h=createHash('sha256').update(`lawware-catalogo-provisional-v1:${kind}:${n}`).digest('hex'); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`; }
export async function cargarCatalogo(client,author,verify=async()=>{}) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('lawware-catalogo-provisional-v1',0))");
    for (const [index,[title,lessons]] of catalogo.entries()) {
      const module=id('modulo',index);
      const collision=await client.query('SELECT id_modulo FROM lawware.modulo WHERE lower(titulo)=lower($1) AND id_modulo<>$2',[title,module]);
      if (collision.rowCount) throw new Error('Ya existe un módulo con el mismo título; revisar manualmente');
      const existing=await client.query('SELECT titulo FROM lawware.modulo WHERE id_modulo=$1',[module]);
      if (existing.rowCount && existing.rows[0].titulo!==title) throw new Error('Identificador de catálogo ocupado');
      await client.query("INSERT INTO lawware.modulo(id_modulo,titulo,descripcion,nivel,estado,orden) VALUES($1,$2,'Contenido provisional de laboratorio, sujeto a revisión académica.','BASICO','PUBLICADO',$3) ON CONFLICT(id_modulo) DO NOTHING",[module,title,100+index]);
      for (const [order,lessonTitle] of lessons.entries()) {
        const lesson=id(`leccion-${index}`,order),version=id(`version-${index}`,order);
        const prior=await client.query('SELECT id_leccion,titulo FROM lawware.leccion_version WHERE id_leccion_version=$1',[version]);
        if (prior.rowCount) { if(prior.rows[0].id_leccion!==lesson || prior.rows[0].titulo!==lessonTitle) throw new Error('Versión de prueba ocupada'); continue; }
        await client.query('INSERT INTO lawware.leccion(id_leccion,id_modulo,orden,creado_por) VALUES($1,$2,$3,$4)',[lesson,module,order+1,author]);
        const content=`Contenido provisional para exploración académica.\n\nTema: ${lessonTitle}.\n\nReflexión: identifica a las personas implicadas, la información necesaria y las posibles consecuencias de una decisión tecnológica. Explica qué alternativas considerarías y qué cuestiones requieren revisión especializada.\n\nEste material no establece obligaciones jurídicas ni constituye asesoría legal.`;
        await client.query('INSERT INTO lawware.leccion_version(id_leccion_version,id_leccion,numero_version,titulo,contenido,creado_por) VALUES($1,$2,1,$3,$4,$5)',[version,lesson,lessonTitle,content,author]);
        await client.query("UPDATE lawware.leccion_version SET estado='PUBLICADA',fecha_publicacion=clock_timestamp() WHERE id_leccion_version=$1",[version]);
      }
    }
    await verify(client);
    await client.query('COMMIT');
  } catch(e) { await client.query('ROLLBACK'); throw e; }
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const db=process.env.LAWWARE_CATALOGO_DB??'', author=process.env.LAWWARE_CATALOGO_AUTHOR??'';
  if(process.env.NODE_ENV!=='development'||!/^lawware_backend_test_[a-f0-9]{12}$/.test(db)||db==='lawware_backend_test_72606d5cff36'||!/^[0-9a-f-]{36}$/i.test(author)) throw new Error('Solo base desechable independiente y autor sintético explícito');
  const client=new pg.Client({host:'127.0.0.1',port:55439,user:'lawware_migrador',database:db});
  const probe=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',database:'postgres'});
  try { await probe.connect(); const dir=(await probe.query('SHOW data_directory')).rows[0]?.data_directory; if(!dir||await realpath(dir)!==await realpath(resolve('../_local/temporary/pg-local'))) throw new Error('Clúster incorrecto'); await client.connect(); await cargarCatalogo(client,author); console.log('Catálogo provisional cargado en base desechable.'); }
  catch { console.error('No se cargó el catálogo; revisar base y conflictos.'); process.exitCode=1; } finally { await client.end().catch(()=>{}); await probe.end().catch(()=>{}); }
}
