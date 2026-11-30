# Registro integrado: demostración local

Solo datos sintéticos; no habilitar para usuarios reales. El aviso y la política de activación no son definitivos. La candidata 03 sigue pendiente; la 04 no es necesaria para este recorrido ni se instaló en este laboratorio. No modificar la base académica anterior. El clúster es compartido: no detener PostgreSQL mientras otros laboratorios lo necesiten.

El laboratorio conservado es `lawware_backend_test_72606d5cff36` en el clúster local de `_local/temporary/pg-local`, puerto 55439. Verificar con `& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' status -D '..\_local\temporary\pg-local'` desde el backend. Si está detenido y no hay otro servidor en el puerto, iniciar explícitamente desde ese directorio con `& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' start -D '..\_local\temporary\pg-local' -l '..\_local\temporary\pg-integrated-start.log' -o '-p 55439 -h 127.0.0.1'`. No ejecutar los scripts que eliminan bases para preparar la demostración.

Detener solamente los procesos anteriores de backend y frontend que ocupen los puertos 3001 y 3000, y abrir dos terminales PowerShell nuevas. Se conservan los archivos de entorno existentes. En el backend:

```powershell
Set-Location 'C:\Users\moren\Documents\LawWare\LawWare-backend'
$env:NODE_ENV='development'
$env:HOST='127.0.0.1'
$env:PORT='3001'
$env:LAWWARE_PRIVACY_LAB='1'
$suffix='72606d5cff36'
$db='lawware_backend_test_'+$suffix
foreach ($kind in @('auth','app','progress','privacy')) {
  $var=($kind.ToUpper()+'_DATABASE_URL')
  $envValue='postgresql://lw_int_'+$kind+'_'+$suffix+'@127.0.0.1:55439/'+$db
  [Environment]::SetEnvironmentVariable($var,$envValue,'Process')
}
npm.cmd run dev
```

En otra terminal:

```powershell
Set-Location 'C:\Users\moren\Documents\LawWare\LawWare-frontend'
$env:LAWWARE_PRIVACY_LAB='1'
$env:LAWWARE_BACKEND_URL='http://127.0.0.1:3001'
npm.cmd run dev
```

Usar el origen de callback configurado en Auth0 y `APP_BASE_URL` de `.env.local`: si es `http://localhost:3000`, abrir precisamente ese origen, no alternar con `127.0.0.1`, pues las cookies pertenecen al host. No cambiar ni compartir secretos. Cerrar sesión en Auth0 si ya hay una identidad autenticada. Crear manualmente una identidad exclusivamente sintética en el tenant de desarrollo mediante su pantalla oficial de registro, sin compartir su identificador o credenciales. No hay creación automática desde este procedimiento.

1. Abrir `/registro`, iniciar y presentar el aviso sintético. El texto indica que es de laboratorio.
2. Seleccionar una respuesta independiente por cada finalidad y confirmar. Al recargar se recuperan las decisiones; mostrar no implica leer ni consentir.
3. Pulsar «Continuar con Auth0» y completar autenticación o registro oficial. Al regresar a `/registro`, pulsar «Vincular registro». La confirmación implica cuenta interna pendiente, no permisos.
4. Un operador obtiene el `sub` verificado de la nueva identidad directamente del panel de desarrollo, sin pegarlo en el chat. En otra terminal del backend ejecutar:

```powershell
$env:NODE_ENV='development'
$env:LAWWARE_INTEGRATED_DATABASE='lawware_backend_test_72606d5cff36'
node scripts/activate-integrated-user.mjs
```

Introducir el `sub` en la entrada solicitada y después `ACTIVAR`. El procedimiento solo acepta cuenta sintética pendiente con evidencia de consentimiento sellada y vinculada; asigna el rol sintético con los dos permisos académicos previstos. Si falla no informa éxito. La activación no está expuesta al usuario mediante HTTP.

5. Recargar `/dashboard`, abrir el módulo y la lección, iniciar/completar y recargar. Consultar `/cuenta` para el perfil de PostgreSQL. La cuenta recién generada tiene nombre y correo sintéticos de laboratorio, no los del proveedor.

Verificación local agregada, sin mostrar identidades ni evidencia completa, desde el backend:

```powershell
$env:PGHOST='127.0.0.1'; $env:PGPORT='55439'; $env:PGUSER='lawware_migrador'; $env:PGDATABASE='lawware_backend_test_72606d5cff36'
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' -X -c "SELECT estado,count(*) FROM lawware.usuario GROUP BY estado; SELECT count(*) AS presentaciones_vinculadas FROM lawware.aviso_presentacion WHERE id_usuario IS NOT NULL; SELECT count(*) AS decisiones_vinculadas_selladas FROM lawware.consentimiento WHERE id_usuario IS NOT NULL AND hash_evidencia IS NOT NULL; SELECT estado,count(*) FROM lawware.avance_leccion GROUP BY estado;"
```

Para terminar sin perder datos, cerrar las dos terminales de servidores; la base y roles permanecen. Para una eliminación posterior, solo tras confirmación explícita y con todos los clientes desconectados, verificar primero el clúster y el nombre exacto; desde `postgres`, ejecutar `DROP DATABASE lawware_backend_test_72606d5cff36;` y después `DROP ROLE lw_int_auth_72606d5cff36, lw_int_app_72606d5cff36, lw_int_progress_72606d5cff36, lw_int_privacy_72606d5cff36;`. No usar `FORCE`, no aplicar a la base académica anterior ni detener el clúster compartido.

La creación de cuenta y la vinculación ocurren en transacciones separadas por sus roles técnicos. Si falla la segunda puede quedar una cuenta pendiente sin evidencia vinculada; se debe reintentar con la misma identidad y sesión antes de que expire, sin activarla. Un aviso sin finalidades consentibles queda bloqueado para vinculación hasta acordar la regla canónica. La sesión de prerregistro vence a las 24 horas. La regla temporal del aviso frente al trigger canónico sigue pendiente de decisión.
