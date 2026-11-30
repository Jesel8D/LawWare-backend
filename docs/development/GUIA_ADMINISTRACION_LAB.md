# Administración académica: laboratorio local

Solo desarrollo con datos sintéticos. Base conservada `lawware_admin_lab_df947f855786` en el clúster local `_local/temporary/pg-local`, puerto 55439. Se instalaron v2.1 y las candidatas independientes 03 y 05; no están aprobadas como migraciones canónicas. La 05 concede al rol editorial la función de permisos propios y reduce sus grants de laboratorio: no autoriza borrados, dilemas ni evaluaciones. El pool editorial es distinto de Auth, aplicación y progreso. No se han modificado las bases académica ni de registro.

La identidad editorial sintética recibe solo `ADMIN_CONTENT_READ`, `ADMIN_MODULE_CREATE`, `ADMIN_MODULE_EDIT`, `ADMIN_LESSON_CREATE`, `ADMIN_LESSON_EDIT` y `ADMIN_CONTENT_PUBLISH`. No administra usuarios, roles ni permisos. El backend verifica la capacidad específica dentro de la transacción editorial y el SQL canónico registra eventos de éxito. Las decisiones fallidas se registran como eventos del servicio sin datos personales; la cobertura persistente de fallos y auditoría externa siguen pendientes. `app.user_id` sigue siendo contexto mutable, no identidad fuerte ante SQL arbitrario.

El usuario autorizó y confirmó la vinculación manual de una identidad Auth0 sintética distinta de las dos cuentas estudiantes. El siguiente procedimiento documenta cómo se realizó; no volver a ejecutarlo para la cuenta ya vinculada. Sin revelar identificadores en el chat, obtener el sub verificado desde el panel de desarrollo y, en una terminal del backend:

```powershell
$env:NODE_ENV='development'
$env:LAWWARE_ADMIN_LINK='df947f855786'
node scripts/link-admin-lab.mjs
```

Introducir el sub en la entrada oculta y escribir `VINCULAR`. El script comprueba el clúster y la lista de capacidades antes de sustituir el identificador de prueba. No crea una identidad en Auth0 ni vincula por correo. El usuario debe confirmar el resultado; la vinculación real no debe darse por ejecutada antes de esa confirmación.

Comprobar que PostgreSQL esté iniciado como se indica en [Inicio de laboratorios](INICIO_LABORATORIOS.md), detener los servidores anteriores de los puertos 3000/3001 y abrir dos terminales desde la raíz de LawWare:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno administracion -Servicio backend
```

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno administracion -Servicio frontend
```

Abrir el origen configurado en Auth0 y `APP_BASE_URL`, por ejemplo `http://localhost:3000/acceso`, iniciar sesión con la identidad editorial vinculada y abrir `/administracion`. Consultar módulos, crear uno en borrador, seleccionarlo, crear una lección y editarla. La vista previa muestra texto escapado. Publicar primero la lección y después el módulo; el módulo exige al menos una lección publicada. Las versiones publicadas son inmutables y no se ofrece editarlas. La política de nuevas versiones está pendiente.

La prueba automatizada usa otro sujeto sintético de estudiante y comprueba lectura después de publicar y progreso COMPLETADA. Esa identidad simulada no es una cuenta Auth0 real: la prueba del recorrido completo con navegador y estudiante real requiere vinculación autorizada adicional. Las operaciones son confirmadas por PostgreSQL; los formularios bloquean dobles pulsaciones mientras la petición está activa, pero aún no existe una clave de idempotencia para reintentos tras una respuesta perdida.

Para retirar la capacidad editorial, un operador autorizado puede desactivar la asignación de rol sintética en esta base, sin eliminar el usuario ni el contenido. En una terminal administrativa local, comprobar primero la base y después:

```powershell
$env:PGHOST='127.0.0.1'; $env:PGPORT='55439'; $env:PGUSER='lawware_migrador'; $env:PGDATABASE='lawware_admin_lab_df947f855786'
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -X -v ON_ERROR_STOP=1 -c "UPDATE lawware.usuario_rol SET estado='INACTIVO',fecha_fin=clock_timestamp() WHERE id_usuario='80000000-0000-4000-8000-000000000001' AND id_rol='81000000-0000-4000-8000-000000000001' AND estado='ACTIVO';"
```

Este comando cambia datos: no ejecutarlo hasta que se desee efectivamente revocar el rol. La autorización se vuelve a consultar para cada operación; una petición ya iniciada puede terminar con permisos leídos antes de una revocación concurrente. Para finalizar la demostración, cerrar servidores y conservar la base. No detener el clúster si los otros laboratorios lo usan.
