# MVP integrado: laboratorio local

Este procedimiento usa únicamente contenido y cuentas sintéticas. No habilita usuarios reales ni valida producción. El aviso es de prueba, las reglas institucionales de activación siguen pendientes y las propuestas SQL 03, 06, 07 y 08 no forman parte del SQL canónico v2.1.

## Laboratorio conservado

La base integrada existente es `lawware_admin_lab_b1069194a4ee`, en el clúster local `_local/temporary/pg-local`, PostgreSQL 17.11, puerto 55439. En esta tarea no se creó ni eliminó ninguna base. Se conserva aparte `lawware_dev_synthetic_592521a650e0`, que mantiene sus identidades y avances anteriores. El catálogo académico transferido contiene 8 módulos y 29 lecciones/versiones; no se transfirieron cuentas, evidencias, decisiones ni avances.

El clúster es compartido. Antes de iniciar servicios, comprueba que PostgreSQL corresponde al directorio local y que los puertos 3000 y 3001 estén libres. Si los servidores ya están ejecutándose, no los reinicies durante una sesión de navegador.

Desde la raíz del proyecto, para iniciar ambos servicios en ventanas separadas:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno integrado -Servicio todo
```

El script utiliza la base existente y no crea ni elimina bases. Las direcciones son `http://localhost:3000` y `http://127.0.0.1:3001`. Para iniciar un servicio por separado, usa `-Servicio backend` o `-Servicio frontend`. No alternes entre `localhost` y `127.0.0.1` al iniciar Auth0 porque las cookies dependen del host. Conserva los archivos de entorno locales; no los muestres ni los agregues a Git.

Comprobaciones sin datos de identidad:

```powershell
Invoke-RestMethod http://localhost:3001/health
Invoke-RestMethod http://localhost:3001/api/v1/privacy/lab/readiness
Invoke-RestMethod http://localhost:3000/api/lab-registration
```

## Registro real de desarrollo

1. En `http://localhost:3000/registro`, inicia y presenta la versión sintética `SIMPLIFICADO 0-lab`. La página enlaza a `/privacidad` para consultar el aviso integral. La presentación registra la versión y el momento, pero no equivale a lectura ni aceptación.
2. Registra una decisión explícita por cada finalidad que requiera consentimiento. Una finalidad opcional puede rechazarse; si no hay finalidades consentibles, no se crea un evento de decisión ficticio.
3. Continúa con Auth0. Para esta prueba, crea manualmente una identidad sintética nueva desde el tenant de desarrollo. No compartas su correo, `sub`, credenciales ni tokens.
4. Al regresar a `/registro`, pulsa «Verificar y completar registro». El backend valida el access token de Auth0, usa únicamente el `sub` verificado para localizar o crear la cuenta, vincula la presentación y activa de forma transaccional solo la cuenta académica pendiente con el rol mínimo `ACADEMICO_PRUEBA` (`ACADEMIC_READ` y `ACADEMIC_PROGRESS`). Un rechazo opcional no impide el alta.
5. El cuerpo público no admite rol. La identidad externa por sí sola no concede acceso; la función de activación requiere presentación vigente, token secreto de prerregistro y evidencia exacta de las decisiones cuando sean exigibles. Las cuentas activas existentes conservan roles y avances. Las cuentas administrativas siguen excluidas del registro público y requieren alta controlada y aprobación con permisos verificados.
6. Tras la confirmación `ACTIVO`, abre el dashboard y verifica catálogo, ausencia de controles administrativos y recuperación de avance. La regla automática es solo de laboratorio; la política institucional y el texto legal final no están aprobados.

Si falla una etapa, registra solo la ruta, el estado HTTP y el mensaje de error sanitizado. No publiques el `sub`, correo, cookies ni tokens. Un prerregistro puede quedar pendiente si falla la vinculación; reintenta con la misma sesión antes del vencimiento. No inventes decisiones cuando el aviso carezca de finalidades consentibles.

## Dilemas

La ruta `/dilemas` lista solo casos publicados. «Abrir caso» navega a `/dilemas/{id}`; la página de detalle inicia o recupera la sesión, presenta el escenario y permite elegir una alternativa. La decisión guarda la reflexión en PostgreSQL; al volver a abrir el caso se recupera. Edición y publicación son acciones separadas y las versiones publicadas permanecen inmutables.

Las pruebas Playwright con BFF simulado no demuestran persistencia real. El recorrido previo con Auth0 real sí fue confirmado manualmente por el usuario y el estado resultante se consultó en PostgreSQL; el registro de una identidad Auth0 nueva debe verificarse por separado.

## Cierre

Cerrar únicamente las ventanas de los procesos backend y frontend cuando la demostración termine. No ejecutar scripts de limpieza ni detener el clúster: la base integrada y los laboratorios históricos se conservan hasta autorización explícita.
