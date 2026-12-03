import { expect, it, vi } from 'vitest';
import type pg from 'pg';
import { evaluationSubmission, publishedQuestions, submitEvaluation } from '../../src/modules/evaluations/infrastructure/evaluation-repository.js';

it('exige una respuesta tipada y rechaza campos de puntuación enviados por el cliente', () => {
  expect(evaluationSubmission.safeParse({ respuestas: [{ id_pregunta: '00000000-0000-4000-8000-000000000001', id_opcion_pregunta: '00000000-0000-4000-8000-000000000002' }] }).success).toBe(true);
  expect(evaluationSubmission.safeParse({ respuestas: [] }).success).toBe(false);
  expect(evaluationSubmission.safeParse({ respuestas: [{ id_pregunta: '00000000-0000-4000-8000-000000000001', id_opcion_pregunta: '00000000-0000-4000-8000-000000000002', puntaje_obtenido: 100 }] }).success).toBe(false);
});

it('presenta preguntas y opciones sin exponer claves ni respuestas esperadas', async()=>{
  const query=vi.fn()
    .mockResolvedValueOnce({rows:[{rol_codigo:'ESTUDIANTE',permiso_codigo:'ACADEMIC_READ'}],rowCount:1})
    .mockResolvedValueOnce({rows:[{id_evaluacion_version:'00000000-0000-4000-8000-000000000001',titulo:'Evaluación',descripcion:null}],rowCount:1})
    .mockResolvedValueOnce({rows:[{id_pregunta:'00000000-0000-4000-8000-000000000002',texto:'Pregunta',tipo_pregunta:'OPCION_MULTIPLE',orden:1}],rowCount:1})
    .mockResolvedValueOnce({rows:[{id_pregunta:'00000000-0000-4000-8000-000000000002',id_opcion_pregunta:'00000000-0000-4000-8000-000000000003',texto:'Opción',orden:1}],rowCount:1});
  const result=await publishedQuestions({query} as unknown as pg.PoolClient,'00000000-0000-4000-8000-000000000001');
  expect(result.preguntas[0]?.opciones).toEqual([{id_pregunta:'00000000-0000-4000-8000-000000000002',id_opcion_pregunta:'00000000-0000-4000-8000-000000000003',texto:'Opción',orden:1}]);
  expect(JSON.stringify(result)).not.toMatch(/es_correcta|respuesta_esperada|puntaje/);
});

it('solo finaliza después de registrar las respuestas y devuelve la nota calculada por PostgreSQL', async () => {
  const query = vi.fn()
    .mockResolvedValueOnce({ rows: [
      { id_pregunta: '00000000-0000-4000-8000-000000000001', tipo_pregunta: 'OPCION_MULTIPLE', puntaje: '4.00', orden: 1 },
      { id_pregunta: '00000000-0000-4000-8000-000000000003', tipo_pregunta: 'COMPLETAR', puntaje: '2.00', orden: 2 },
    ], rowCount: 2 })
    .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
    .mockResolvedValueOnce({ rows: [{ id_intento: '00000000-0000-4000-8000-000000000004' }], rowCount: 1 })
    .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    .mockResolvedValueOnce({ rows: [{ puntuacion_obtenida: '4.00' }], rowCount: 1 });
  const client = { query } as unknown as pg.PoolClient;
  const submission = evaluationSubmission.parse({ respuestas: [
    { id_pregunta: '00000000-0000-4000-8000-000000000001', id_opcion_pregunta: '00000000-0000-4000-8000-000000000002' },
    { id_pregunta: '00000000-0000-4000-8000-000000000003', respuesta_texto: 'Respuesta de ejemplo' },
  ] });
  const result = await submitEvaluation(client, '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000006', submission);
  expect(result).toEqual({ id_intento: '00000000-0000-4000-8000-000000000004', estado: 'FINALIZADO', puntuacion_obtenida: 4, puntaje_total: 6 });
  expect(query.mock.calls[3]?.[0]).toContain('INSERT INTO lawware.respuesta_intento');
  expect(query.mock.calls[5]?.[0]).toContain("SET estado='FINALIZADO'");
  expect(JSON.stringify(query.mock.calls)).not.toContain('es_correcta');
  expect(JSON.stringify(query.mock.calls)).not.toContain('respuesta_esperada');
});
