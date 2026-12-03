param(
  [ValidateSet('integrado','academico','registro','administracion','usuarios-dilemas','pruebas')][string]$Entorno='integrado',
  [ValidateSet('todo','backend','frontend','pruebas')][string]$Servicio='todo'
)
$ErrorActionPreference='Stop'
$backend=Split-Path -Parent $PSScriptRoot
$root=Split-Path -Parent $backend
$pgBin=Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue |
  Sort-Object { [int]($_.Name) } -Descending |
  ForEach-Object { Join-Path $_.FullName 'bin' } |
  Where-Object { Test-Path -LiteralPath (Join-Path $_ 'pg_ctl.exe') } |
  Select-Object -First 1
if (!$pgBin) { throw 'Instala PostgreSQL con pg_ctl, psql y initdb para iniciar el laboratorio local.' }
$pgctl=Join-Path $pgBin 'pg_ctl.exe'
$psql=Join-Path $pgBin 'psql.exe'
$cluster=Join-Path $root '_local\temporary\pg-local'
$pglog=Join-Path $root '_local\temporary\postgres.log'

function Ensure-LocalPostgres {
  if (!(Test-Path -LiteralPath (Join-Path $cluster 'PG_VERSION'))) { throw 'No existe el clúster PostgreSQL de laboratorio. Inicializa uno local antes de arrancar; no se usará el servicio PostgreSQL del sistema.' }
  & $pgctl status -D $cluster | Out-Null
  if ($LASTEXITCODE -eq 0) { return }
  $occupied = Get-NetTCPConnection -State Listen -LocalPort 55439 -ErrorAction SilentlyContinue
  if ($occupied) { throw 'El puerto 55439 ya está ocupado por otro proceso.' }
  Write-Host 'Iniciando clúster local de PostgreSQL en 127.0.0.1:55439...'
  & $pgctl start -D $cluster -l $pglog -o '-h 127.0.0.1 -p 55439' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar el clúster local de PostgreSQL.' }
}

Ensure-LocalPostgres

$localRuntime=Join-Path $root '_local\temporary'
New-Item -ItemType Directory -Path $localRuntime -Force | Out-Null
$secretFile=Join-Path $localRuntime 'lawware-local-secrets.json'
if (!(Test-Path -LiteralPath $secretFile)) {
  $authBytes=New-Object byte[] 48; $legalBytes=New-Object byte[] 48
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($authBytes); $rng.GetBytes($legalBytes) } finally { $rng.Dispose() }
  @{ auth=[Convert]::ToBase64String($authBytes); legal=[Convert]::ToBase64String($legalBytes) } |
    ConvertTo-Json | Set-Content -LiteralPath $secretFile -Encoding utf8
}
$localSecrets=Get-Content -LiteralPath $secretFile -Raw | ConvertFrom-Json
$env:LAWWARE_AUTH_SECRET=$localSecrets.auth
$env:LAWWARE_LOCAL_AUTH_ENABLED='1'
$env:LAWWARE_LEGAL_ACCEPTANCE_SECRET=$localSecrets.legal
$env:LAWWARE_AUTH_BASE_URL='http://127.0.0.1:3001'
$env:APP_BASE_URL='http://localhost:3000'

if ($Entorno -eq 'pruebas' -or $Servicio -eq 'pruebas') {
  if ($Entorno -ne 'pruebas' -or $Servicio -ne 'pruebas') { throw 'Use entorno y servicio pruebas juntos.' }
  Set-Location $backend
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & node tests/compatibilidad/privacy-persistencia.mjs
  exit $LASTEXITCODE
}

if ($Servicio -eq 'todo') {
  $busy3001 = Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue
  $busy3000 = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue
  if ($busy3001 -or $busy3000) {
    throw 'Los puertos 3000 o 3001 ya están en uso. Detenga los procesos previos antes de iniciar.'
  }
  Start-Process powershell.exe -WorkingDirectory $root -ArgumentList '-NoExit','-ExecutionPolicy','Bypass','-File',$PSCommandPath,'-Entorno',$Entorno,'-Servicio','backend'
  Start-Process powershell.exe -WorkingDirectory $root -ArgumentList '-NoExit','-ExecutionPolicy','Bypass','-File',$PSCommandPath,'-Entorno',$Entorno,'-Servicio','frontend'
  Write-Host "LawWare ($Entorno) iniciado en ventanas separadas. Abra http://localhost:3000"
  exit 0
}

$env:NODE_ENV='development'
$env:LAWWARE_LAB_ENV=$Entorno
$env:LAWWARE_PRIVACY_LAB=if ($Entorno -in @('registro','integrado')) {'1'} else {'0'}
$env:LAWWARE_OPEN_ACADEMIC_REGISTRATION=if ($Entorno -eq 'integrado') {'1'} else {'0'}
$env:LAWWARE_ADMIN_LAB=if ($Entorno -in @('administracion','usuarios-dilemas','integrado')) {'1'} else {'0'}
$env:LAWWARE_DILEMMA_LAB=if ($Entorno -in @('usuarios-dilemas','integrado')) {'1'} else {'0'}
$env:LAWWARE_DEMO='0'

if ($Servicio -eq 'frontend') {
  Set-Location (Join-Path $root 'LawWare-frontend')
  $env:LAWWARE_BACKEND_URL='http://127.0.0.1:3001'
  $env:LAWWARE_PRIVACY_LAB=if ($Entorno -in @('registro','integrado')) {'1'} else {'0'}
  $env:LAWWARE_OPEN_ACADEMIC_REGISTRATION=if ($Entorno -eq 'integrado') {'1'} else {'0'}
  $env:LAWWARE_LAB_ENV=$Entorno
  $env:APP_BASE_URL='http://localhost:3000'
  Write-Host "Frontend: $Entorno (http://localhost:3000). Asegúrese de que el backend esté activo en http://127.0.0.1:3001."
  & npm.cmd run dev -- --hostname localhost --port 3000
  exit $LASTEXITCODE
}

Set-Location $backend
$suffix=if($Entorno -eq 'registro'){'72606d5cff36'}elseif($Entorno -eq 'administracion'){'df947f855786'}elseif($Entorno -in @('usuarios-dilemas','integrado')){'b1069194a4ee'}else{'592521a650e0'}
$db=if($Entorno -eq 'registro'){'lawware_backend_test_'+$suffix}elseif($Entorno -in @('administracion','usuarios-dilemas','integrado')){'lawware_admin_lab_'+$suffix}else{'lawware_dev_synthetic_'+$suffix}
$prefix=if($Entorno -eq 'registro'){'lw_int_'}elseif($Entorno -in @('administracion','usuarios-dilemas','integrado')){'lw_ad_'}else{'lw_lab_'}
foreach($kind in @('auth','app','progress')) {
  [Environment]::SetEnvironmentVariable(($kind.ToUpper()+'_DATABASE_URL'),('postgresql://'+$prefix+$kind+'_'+$suffix+'@127.0.0.1:55439/'+$db),'Process')
}
if($Entorno -eq 'registro') { $env:PRIVACY_DATABASE_URL='postgresql://lw_int_privacy_'+$suffix+'@127.0.0.1:55439/'+$db } elseif($Entorno -eq 'integrado') { $env:PRIVACY_DATABASE_URL='postgresql://lw_ad_privacy_'+$suffix+'@127.0.0.1:55439/'+$db } else { $env:PRIVACY_DATABASE_URL='' }
if($Entorno -in @('administracion','usuarios-dilemas','integrado')) { $env:EDITOR_DATABASE_URL='postgresql://lw_ad_editor_'+$suffix+'@127.0.0.1:55439/'+$db } else { $env:EDITOR_DATABASE_URL='' }
if($Entorno -in @('usuarios-dilemas','integrado')) { $env:USER_ADMIN_DATABASE_URL='postgresql://lw_ad_users_'+$suffix+'@127.0.0.1:55439/'+$db } else { $env:USER_ADMIN_DATABASE_URL='' }
$env:HOST='127.0.0.1'; $env:PORT='3001'
$env:CORS_ORIGINS='http://localhost:3000,http://127.0.0.1:3000'
if ($Entorno -eq 'integrado') {
  $migration=Join-Path $root 'LawWare-database\sql\migrations\v2.2\00_autenticacion_local.sql'
  $env:PGHOST='127.0.0.1'; $env:PGPORT='55439'; $env:PGUSER='lawware_migrador'; $env:PGDATABASE=$db
  $installed=& $psql -X -q -At -v ON_ERROR_STOP=1 -c "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='lawware' AND table_name='usuario' AND column_name='auth_local')"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar el esquema local de autenticación.' }
  if ($installed.Trim() -ne 't') {
    Write-Host 'Instalando la migración local de autenticación en la base aislada...'
    & $psql -X -q -v ON_ERROR_STOP=1 -f $migration
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo aplicar la migración local de autenticación.' }
  }
  $adminActivation=Join-Path $backend 'docs\proposals\10_admin_activation_local_PROPUESTA.sql'
  & $psql -X -q -v ON_ERROR_STOP=1 -f $adminActivation
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo configurar la activación local de cuentas.' }
}
Write-Host "Backend: $Entorno ($db). No se crean ni eliminan bases."
& npm.cmd run dev
exit $LASTEXITCODE
