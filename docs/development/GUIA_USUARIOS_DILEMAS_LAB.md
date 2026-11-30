# Guía del laboratorio de usuarios y dilemas

No usar con personas reales ni en producción. El clúster local debe estar activo; la guía [Inicio de laboratorios](INICIO_LABORATORIOS.md) contiene su comprobación y arranque. Las otras bases siguen separadas. Se dispone de una identidad editorial de desarrollo vinculada por autorización explícita; el script `link-existing-operator-extended.mjs` realizó esa operación sin mostrar el sujeto. No repetir la vinculación.

Desde la raíz de LawWare, detener los servidores anteriores de 3000/3001 y abrir dos terminales:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno usuarios-dilemas -Servicio backend
```

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno usuarios-dilemas -Servicio frontend
```

Con la misma sesión Auth0 editorial de desarrollo, abrir el origen configurado en `APP_BASE_URL` y visitar `/administracion/usuarios`, `/administracion/dilemas` o `/dilemas`. En Usuarios filtrar por estado y buscar `registro-`; el laboratorio contiene una cuenta sintética pendiente preparada con evidencia. La activación exige confirmación y no concede roles administrativos. En Dilemas crear un caso en borrador, revisar escenario y alternativas y publicarlo. En el área del estudiante, abrir un caso, escoger una alternativa y confirmar; tras recargar, abrirlo de nuevo para recuperar la decisión y reflexión.

No utilizar `seed-usuario-pendiente-lab.mjs` repetidamente: conserva cualquier evidencia ya creada y rechaza la identidad sintética si ya existe. `cargar-dilemas-lab.mjs` admite únicamente una base desechable independiente y evita duplicar por título. Para repetir las pruebas automáticas en bases nuevas, desde backend:

```powershell
npm.cmd run build
$env:NODE_ENV='development'; $env:LAWWARE_INIT_ADMIN='1'; $env:LAWWARE_EXTENDED='1'; $env:LAWWARE_ADMIN_TEST_CLEANUP='1'
node tests/compatibilidad/admin-funcional.mjs
```

Ese comando elimina exclusivamente la base y roles aleatorios que genera esa ejecución; no limpia el laboratorio conservado. Para cerrar sin pérdida, detener backend y frontend; no apagar PostgreSQL mientras se usen los demás laboratorios. Para revocar permisos del operador, un administrador de laboratorio debe desactivar las asignaciones de sus roles en esta base; no eliminar evidencias ni decisiones. La política institucional de activación y los permisos definitivos siguen pendientes.
