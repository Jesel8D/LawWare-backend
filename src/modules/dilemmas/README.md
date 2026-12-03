# Dilemas

El recorrido del estudiante usa el modelo canónico de dilemas publicados. Requiere sesión válida y capacidades verificadas por el backend: `DILEMMA_READ` para consultar y `DILEMMA_RESPOND` para iniciar o responder.

| Ruta | Función |
|---|---|
| `GET /api/v1/dilemmas` | Lista versiones publicadas visibles. |
| `POST /api/v1/dilemmas/:id/start` | Inicia o recupera la sesión del dilema. |
| `GET /api/v1/dilemmas/sessions/:id` | Devuelve el nodo actual y las opciones disponibles para esa persona. |
| `POST /api/v1/dilemmas/sessions/:id/decisions` | Registra una opción con su secuencia; un reintento idéntico es idempotente y una opción distinta para la misma secuencia responde conflicto. |

Las funciones SQL canónicas validan la rama y persisten las decisiones. El backend no muestra retroalimentación de nodos futuros antes de responder. El transporte se habilita únicamente cuando `LAWWARE_DILEMMA_LAB=1` en el entorno administrativo local.

La administración de dilemas permite consultar, crear y editar borradores, y publicarlos con capacidades independientes. La edición actual admite grafos sencillos y no modifica versiones publicadas. Las reglas de intentos, justificación libre, revisión y versionado avanzado siguen sujetas a decisiones de producto; el contenido provisional del laboratorio no es material curricular aprobado.
