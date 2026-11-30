# Avance de usuarios y privacidad

Fecha: 28 de noviembre de 2026. El flujo de registro completo **no está implementado ni aprobado**.

## Funcionalidad disponible

- `GET /api/v1/users/me`: exige token verificado y cuenta interna activa; obtiene nombre, correo y estado del usuario asociado al sub mediante el pool Auth. No admite identidad desde el cliente ni vincula por correo. El frontend accede a través de `GET /api/profile`, sin exponer el token, y muestra el perfil en `/cuenta`.
- Validación preparatoria de decisiones: exige una decisión booleana por finalidad consentible, sin duplicados o finalidades ajenas. Rechaza el caso de cero finalidades consentibles hasta que exista una decisión. No persiste ni se ha conectado a un endpoint.
- Capacidades académicas y progreso conservan sus rutas anteriores. La consulta experimental de Privacy sigue respondiendo 503; no se ha habilitado consentimiento o registro público.

## Flujo propuesto, no implementado

```mermaid
flowchart LR
 V[Visitante] --> P[Prerregistro seguro pendiente]
 P --> A[Aviso y presentación pendientes]
 A --> D[Decisiones y sellado pendientes]
 D --> I[Auth0 verificado]
 I --> L[Vinculación controlada pendiente]
 L --> X[Activación administrativa pendiente]
 X --> C[Dashboard académico existente]
```

```mermaid
stateDiagram-v2
 [*] --> PENDIENTE_REGISTRO
 PENDIENTE_REGISTRO --> ACTIVO: política pendiente y autorización
 ACTIVO --> BLOQUEADO: control autorizado
 ACTIVO --> INACTIVO: control autorizado
 INACTIVO --> ANONIMIZADO: proceso autorizado
```

Este diagrama es conceptual; el SQL enumera estados, no establece aquí todas las transiciones permitidas. No se ha implementado activación ni asignación automática de roles.

## Dependencias y decisiones

El SQL v2.1 contiene `aviso_presentacion`, `consentimiento`, `consentimiento_finalidad`, funciones de sellado y vinculación, restricciones diferidas y evidencia inmutable. La función de vinculación requiere el secreto del prerregistro y una identidad ya verificada; el plazo de 24 horas es provisional. La regla de vigencia de las vistas del borrador y la del trigger canónico difieren; no se ha elegido una política. También faltan el tratamiento de cero finalidades consentibles, idempotencia, titularidad de sesión, revisión del rol técnico y la política de activación y asignación académica. El texto y finalidades legales requieren aprobación. No se ha generado una propuesta SQL nueva ni modificado la candidata 03.

El esquema no justifica distinguir públicamente todos los estados a partir de un token sin definir qué información debe divulgarse. El perfil implementado conserva el control existente: cuentas inexistentes o no activas reciben 403. Actualizaciones de perfil, consulta de estado pendiente, aviso, presentación, persistencia, vinculación y revocación siguen pendientes.

## Validación y límites

Backend: typecheck, lint, build y 33 pruebas pasaron; 20 pruebas de PostgreSQL quedaron omitidas porque no se configuró una base desechable de prueba. Frontend: typecheck, lint, build y 21 pruebas pasaron, incluida una prueba del perfil con respuestas simuladas. El nuevo endpoint se probó con JWT y pool simulados; el flujo real con PostgreSQL/Auth0 no se ha validado. No hay nueva evidencia de persistencia de privacidad. Las pruebas anteriores del recorrido académico y de la segunda cuenta permanecen históricas; el usuario informó que B vio `EN_PROGRESO` tras recargar, pero esta ejecución no pudo comprobar el laboratorio porque PostgreSQL no escuchaba.

## Archivos de esta fase

Backend: `src/app.ts`, `src/modules/users/infrastructure/profile-repository.ts`, `src/modules/users/README.md`, `src/modules/privacy/application/validate-decisions.ts`, `tests/security/auth.test.ts`, `tests/unit/privacy-decisions.test.ts` y este informe. Frontend: `src/lib/api/backend.ts`, `src/app/api/profile/route.ts`, `src/features/account/own-profile.tsx`, `src/app/cuenta/page.tsx` y `tests/unit/own-profile.test.tsx`. Los SQL canónicos y la candidata 03 no se alteraron; sin commits, push ni despliegues.
