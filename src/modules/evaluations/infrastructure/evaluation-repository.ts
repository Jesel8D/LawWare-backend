import type pg from 'pg';
import { z } from 'zod';
import { requireCapability } from '../../authorization/application/capabilities.js';
import { HttpError } from '../../../shared/errors/http-error.js';

const uuid = z.string().uuid();
const answer = z.union([
  z.object({ id_pregunta: uuid, id_opcion_pregunta: uuid }).strict(),
  z.object({ id_pregunta: uuid, respuesta_texto: z.string().trim().min(1).max(2000) }).strict(),
]);
export const evaluationSubmission = z.object({ respuestas: z.array(answer).min(1).max(100) }).strict();
export type EvaluationSubmission = z.infer<typeof evaluationSubmission>;

export async function listPublishedEvaluations(client: pg.PoolClient) {
  await requireCapability(client, 'ACADEMIC_READ');
  return (await client.query(`SELECT id_evaluacion_version,id_evaluacion,numero_version,titulo,descripcion
    FROM lawware.v_evaluaciones_publicadas ORDER BY titulo,id_evaluacion_version`)).rows;
}

export async function publishedQuestions(client: pg.PoolClient, versionId: string) {
  await requireCapability(client, 'ACADEMIC_READ');
  const evaluation = await client.query(`SELECT id_evaluacion_version,titulo,descripcion
    FROM lawware.v_evaluaciones_publicadas WHERE id_evaluacion_version=$1`, [versionId]);
  if (!evaluation.rowCount) throw new HttpError(404, 'NOT_FOUND');
  const questions = await client.query(`SELECT id_pregunta,texto,tipo_pregunta,orden
    FROM lawware.v_preguntas_publicadas WHERE id_evaluacion_version=$1 ORDER BY orden,id_pregunta`, [versionId]);
  const options = await client.query(`SELECT o.id_pregunta,o.id_opcion_pregunta,o.texto,o.orden
    FROM lawware.v_opciones_publicadas o JOIN lawware.v_preguntas_publicadas p USING(id_pregunta)
    WHERE p.id_evaluacion_version=$1 ORDER BY o.id_pregunta,o.orden,o.id_opcion_pregunta`, [versionId]);
  const byQuestion = new Map<string, typeof options.rows>();
  for (const option of options.rows) byQuestion.set(option.id_pregunta, [...(byQuestion.get(option.id_pregunta) ?? []), option]);
  return { ...evaluation.rows[0], preguntas: questions.rows.map(question => ({
    id_pregunta: question.id_pregunta,
    texto: question.texto,
    tipo_pregunta: question.tipo_pregunta,
    orden: question.orden,
    opciones: byQuestion.get(question.id_pregunta) ?? [],
  })) };
}

export async function submitEvaluation(client: pg.PoolClient, userId: string, versionId: string, submission: EvaluationSubmission) {
  const questions = await client.query<{ id_pregunta: string; tipo_pregunta: 'OPCION_MULTIPLE' | 'COMPLETAR'; puntaje: string; orden: number }>(
    `SELECT p.id_pregunta,p.tipo_pregunta,p.puntaje,p.orden
     FROM lawware.pregunta p JOIN lawware.evaluacion_version v USING(id_evaluacion_version)
     JOIN lawware.evaluacion e USING(id_evaluacion) JOIN lawware.modulo m ON m.id_modulo=e.id_modulo
     WHERE p.id_evaluacion_version=$1 AND v.estado='PUBLICADA' AND e.estado_general='ACTIVO' AND m.estado='PUBLICADO'
     ORDER BY p.orden,p.id_pregunta`, [versionId]);
  if (!questions.rowCount) throw new HttpError(404, 'NOT_FOUND');

  const answers = new Map(submission.respuestas.map(item => [item.id_pregunta, item]));
  if (answers.size !== submission.respuestas.length || answers.size !== questions.rows.length
      || questions.rows.some(question => !answers.has(question.id_pregunta))) throw new HttpError(400, 'INCOMPLETE_ANSWERS');

  for (const question of questions.rows) {
    const response = answers.get(question.id_pregunta)!;
    if (question.tipo_pregunta === 'OPCION_MULTIPLE') {
      if (!('id_opcion_pregunta' in response)) throw new HttpError(400, 'INVALID_ANSWER');
      const option = await client.query(`SELECT 1 FROM lawware.opcion_pregunta WHERE id_opcion_pregunta=$1 AND id_pregunta=$2`,
        [response.id_opcion_pregunta, question.id_pregunta]);
      if (!option.rowCount) throw new HttpError(400, 'INVALID_ANSWER');
    } else if (!('respuesta_texto' in response)) throw new HttpError(400, 'INVALID_ANSWER');
  }

  const attempt = await client.query<{ id_intento: string }>(`INSERT INTO lawware.intento_evaluacion(id_usuario,id_evaluacion_version)
    VALUES($1,$2) RETURNING id_intento`, [userId, versionId]);
  const attemptId = attempt.rows[0]!.id_intento;
  for (const question of questions.rows) {
    const response = answers.get(question.id_pregunta)!;
    if ('id_opcion_pregunta' in response) {
      await client.query(`INSERT INTO lawware.respuesta_intento(id_intento,id_evaluacion_version,id_pregunta,id_opcion_pregunta)
        VALUES($1,$2,$3,$4)`, [attemptId, versionId, question.id_pregunta, response.id_opcion_pregunta]);
    } else {
      await client.query(`INSERT INTO lawware.respuesta_intento(id_intento,id_evaluacion_version,id_pregunta,respuesta_texto)
        VALUES($1,$2,$3,$4)`, [attemptId, versionId, question.id_pregunta, response.respuesta_texto]);
    }
  }
  const finalized = await client.query<{ puntuacion_obtenida: string }>(`UPDATE lawware.intento_evaluacion
    SET estado='FINALIZADO',fecha_fin=clock_timestamp() WHERE id_intento=$1 RETURNING puntuacion_obtenida`, [attemptId]);
  return {
    id_intento: attemptId,
    estado: 'FINALIZADO' as const,
    puntuacion_obtenida: Number(finalized.rows[0]!.puntuacion_obtenida),
    puntaje_total: questions.rows.reduce((total, item) => total + Number(item.puntaje), 0),
  };
}
