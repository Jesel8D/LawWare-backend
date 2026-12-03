# LawWare Backend

Backend en desarrollo como **monolito modular** con Node.js 24, TypeScript, Express, Better Auth y PostgreSQL. La autenticación usa correo y contraseña, sesiones en cookies seguras y una identidad interna; no depende de un proveedor externo. Las cuentas nuevas requieren aceptación legal firmada y quedan pendientes de activación autorizada antes de recibir permisos académicos. No existe aprobación institucional del aviso ni autorización para producción.

El SQL v2.1 y sus pruebas son la fuente de verdad en [LawWare-database](https://github.com/Jesel8D/LawWare-database); las decisiones y el estado general están en [LawWare-context](https://github.com/Jesel8D/LawWare-context). Render es el alojamiento previsto y requiere validación posterior. Se conservan los [contratos de integración](docs/CONTRATOS_INTEGRACION.md).

## Inicio local

Requisitos: Node 24.15 o posterior y npm. No se necesitan credenciales para ejecutar pruebas unitarias, iniciar el proceso o consultar `/health`; la autenticación protegida permanece cerrada salvo que `LAWWARE_LOCAL_AUTH_ENABLED=1` y se hayan aplicado las migraciones v2.2 en una base autorizada.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd test
npm.cmd run test:smoke
npm.cmd run dev
```

En otros entornos use `npm` en lugar de `npm.cmd`. `GET /health` indica únicamente que el proceso responde. `POST /api/v1/authentication/sign-up/email` crea una cuenta local solo después de validar el prerregistro y la aceptación firmada; `POST /api/v1/authentication/sign-in/email` inicia sesión y `GET /api/v1/auth/me` exige una cookie válida y una cuenta activa. Las variables disponibles están en `.env.example`; no se deben incluir secretos reales en el repositorio.

Para el laboratorio integrado conservado, desde la raíz de LawWare use `scripts/start-local-lab.ps1 -Entorno integrado -Servicio todo`. Comprueba primero que 3000 y 3001 estén libres; el script no crea ni elimina bases. El nombre de la base integrada y el procedimiento de prueba están en [la guía del MVP local](docs/development/GUIA_REGISTRO_INTEGRADO_LAB.md).

Para configurar servicios en desarrollo, copie `.env.example` a `.env` y complete allí la URL de autenticación, un secreto aleatorio de al menos 32 bytes y las conexiones técnicas separadas de PostgreSQL. `.env` está ignorado por Git. La autenticación permanece cerrada por defecto y solo se habilita con una migración local compatible; el navegador nunca decide el estado de cuenta ni asigna roles.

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
- [Implementación candidata de autenticación local](../LawWare-context/reports/AUTENTICACION_LOCAL_2026-12-02.md)
- [Estado técnico actual y pendientes externos](../LawWare-context/reports/ESTADO_ACTUAL_2026-12-02.md)
- [Prueba propuesta de aislamiento con dos usuarios](docs/proposals/PRUEBA_AISLAMIENTO_DOS_USUARIOS.md)
- [Resultados de esta etapa](docs/development/RESULTADOS_LOCALES.md)
- [Propuestas para los repositorios hermanos](docs/architecture/PROPUESTAS_CRUZADAS.md)

Las operaciones de registro, privacidad, administración y dilemas requieren backend, PostgreSQL y roles configurados. La migración candidata v2.2 y la activación local no están en el SQL canónico ni en una base persistente autorizada. La ruta de autorregistro solo funciona en laboratorio de desarrollo; producción todavía no admite el alta local. El aviso institucional aprobado, la verificación de correo y el proceso operativo de activación siguen pendientes. Consulte [el cierre de registro y privacidad](../LawWare-context/reports/CIERRE_REGISTRO_PRIVACIDAD_2026-11-30.md), [el estado del MVP integrado](docs/audit/REGISTRO_INTEGRADO_LAB.md) y [los límites de seguridad](docs/security/SEGURIDAD.md). No usar el laboratorio para datos de personas reales.
