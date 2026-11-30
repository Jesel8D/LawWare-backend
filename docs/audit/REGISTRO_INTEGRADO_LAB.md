# Registro integrado: resultado local

Se conectó Privacy con la función canónica de vinculación y con un token verificado por el middleware de Auth0. La interfaz de laboratorio usa cookie HttpOnly, conserva el prerregistro durante el retorno y no recibe el access token. El alta crea una cuenta sintética pendiente sin roles; la activación local, explícita y administrativa comprueba evidencia vinculada y asigna solo lectura y progreso académicos. El correo de la cuenta es sintético y no se usa para vincular.

En PostgreSQL desechable, con emisor JWT simulado y candidata 03, se comprobó presentación, decisiones opuestas y selladas, reintentos, rollback, recuperación, vinculación repetida, evidencia asociada, denegación académica en estado pendiente, activación, perfil, módulo, escritura de progreso y recuperación COMPLETADA. Dos pruebas de identidad adicionales usaron emisor simulado. La candidata 04 se probó separadamente, sin incorporarla a la base integrada; su tabla no sustituye la coordinación transaccional del servicio.

El recorrido previo de dos usuarios con Auth0 real y el nuevo flujo integrado son evidencias diferentes. El registro de una identidad nueva con Auth0 real y su activación manual todavía no se ha ejecutado. El laboratorio académico anterior permanece separado. Los resultados no constituyen aprobación de producción.

```mermaid
stateDiagram-v2
  [*] --> Prerregistro
  Prerregistro --> DecisionesSelladas: aviso y decisiones
  DecisionesSelladas --> Pendiente: identidad verificada y vinculación
  Pendiente --> Activo: operador de laboratorio
  Activo --> Bloqueado
  Activo --> Inactivo
  Inactivo --> Anonimizado
```

El diagrama muestra estados existentes, no autoriza transiciones adicionales. La creación de cuenta y la vinculación no son atómicas entre pools; puede quedar una cuenta pendiente recuperable por reintento. Siguen pendientes política institucional de activación, aviso legal, caso sin finalidades consentibles, reglas temporales del aviso, seguridad del contexto `app.user_id`, pool y auditoría externa. El procedimiento y los límites de la demostración están en `docs/development/GUIA_REGISTRO_INTEGRADO_LAB.md`.
