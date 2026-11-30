# LawWare Backend

Backend en desarrollo como **monolito modular** con Node.js 24, TypeScript, Express y PostgreSQL. Implementa validación de tokens Auth0 en servidor, identidad interna, capacidades, catálogo y progreso académicos, registro de aviso/decisiones, administración de cuentas sintéticas y dilemas. El entorno integrado local responde listo para Privacy, Administración y autorregistro académico. Las propuestas SQL 03, 06, 07, 08 y 09 siguen siendo propuestas de laboratorio; la propuesta 09 fue aplicada solo en la base local integrada y no cambió el esquema v2.1 canónico. La prueba Auth0 con una identidad nueva está en curso. No existe aprobación para producción.

El SQL v2.1 y sus pruebas son la fuente de verdad en [LawWare-database](https://github.com/Jesel8D/LawWare-database); las decisiones y el estado general están en [LawWare-context](https://github.com/Jesel8D/LawWare-context). Render es el alojamiento previsto y requiere validación posterior. Se conservan los [contratos de integración](docs/CONTRATOS_INTEGRACION.md).

## Inicio local

Requisitos: Node 24 y npm. No se necesitan credenciales para ejecutar las pruebas unitarias, iniciar el proceso o consultar `/health`; sin configuración Auth0, la ruta protegida permanece cerrada.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd test
npm.cmd run test:smoke
npm.cmd run dev
```

En otros entornos use `npm` en lugar de `npm.cmd`. `GET /health` indica únicamente que el proceso responde. `GET /api/v1/auth/me` requiere un access token válido y un usuario interno activo. Las variables disponibles, incluidas las credenciales separadas de Auth y aplicación, están en `.env.example`; no se deben incluir secretos reales en el repositorio.

Para el laboratorio integrado conservado, desde la raíz de LawWare use `scripts/start-local-lab.ps1 -Entorno integrado -Servicio todo`. Comprueba primero que 3000 y 3001 estén libres; el script no crea ni elimina bases. El nombre de la base integrada y el procedimiento de prueba están en [la guía del MVP local](docs/development/GUIA_REGISTRO_INTEGRADO_LAB.md).

Para configurar servicios en desarrollo, copie `.env.example` a `.env` y complete allí los valores del entorno autorizado. `.env` está ignorado por Git. Configure `AUTH0_ISSUER_BASE_URL`, `AUTH0_AUDIENCE` y `AUTH0_CLIENT_ID` conjuntamente; los pools de Auth, aplicación y progreso requieren logins técnicos separados. El autorregistro se mantiene cerrado por defecto y solo se habilita en el laboratorio integrado local; el backend deriva el único rol académico permitido.

La integración de PostgreSQL se ejecuta aparte mediante `npm.cmd run test:db` con el clúster local aislado y el repositorio de base de datos hermano. La prueba crea una base y roles sintéticos temporales; no se ejecuta automáticamente sin ese entorno. Consulte [pruebas locales](docs/development/PRUEBAS.md).

## Guías

- [Arquitectura y responsabilidades](docs/architecture/ARQUITECTURA.md)
- [Endpoints y respuestas](docs/api/ENDPOINTS.md)
- [Propuesta contractual full stack](docs/api/CONTRATO_FULL_STACK_PROPUESTO.md)
- [Informe de consolidación full stack](docs/audit/CONSOLIDACION_FULL_STACK.md)
- [Seguridad y limitaciones](docs/security/SEGURIDAD.md)
- [Pruebas y entorno local](docs/development/PRUEBAS.md)
- [Guía de demostración funcional y bloqueos](docs/development/GUIA_DEMOSTRACION_FUNCIONAL.md)
- [Resultados del vertical académico](docs/development/RESULTADOS_VERTICAL.md)
- [Diagnóstico y evidencia del recorrido real](docs/audit/DIAGNOSTICO_503_AUTH0.md)
- [Prueba propuesta de aislamiento con dos usuarios](docs/proposals/PRUEBA_AISLAMIENTO_DOS_USUARIOS.md)
- [Resultados de esta etapa](docs/development/RESULTADOS_LOCALES.md)
- [Propuestas para los repositorios hermanos](docs/architecture/PROPUESTAS_CRUZADAS.md)

El registro, Privacy, administración y dilemas funcionan solo como experiencia experimental de laboratorio con datos sintéticos. La propuesta local 09 permite autorregistro académico con activación transaccional únicamente para el rol mínimo; no habilita administración ni producción y no cambia el SQL canónico. El texto legal aprobado sigue pendiente. Consulta [el cierre de registro y privacidad](../LawWare-context/reports/CIERRE_REGISTRO_PRIVACIDAD_2026-11-30.md) y [el estado del MVP integrado](docs/audit/REGISTRO_INTEGRADO_LAB.md). Las pruebas no sustituyen la revisión institucional ni la auditoría independiente de RLS, `app.user_id`, pools y auditoría externa.
