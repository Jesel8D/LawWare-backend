# Inicio de la plataforma integrada y laboratorios locales

La base principal de desarrollo integrada es `lawware_admin_lab_b1069194a4ee` en el clúster local de `_local/temporary/pg-local` (`127.0.0.1:55439`). Los laboratorios históricos (`academico`, `registro`, `administracion`, `usuarios-dilemas`) se conservan intactos. El selector no crea, migra ni elimina bases y no modifica archivos `.env`.

## Arranque unificado (recomendado)

Desde `C:\Users\moren\Documents\LawWare`, con los puertos `3000` y `3001` libres, el script inicia PostgreSQL si está detenido y abre backend y frontend en modo `integrado`:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1
```

También puede iniciarse por servicio desde cada repositorio con npm:

```powershell
# Terminal 1 (LawWare-backend)
npm.cmd run dev:integrado

# Terminal 2 (LawWare-frontend)
npm.cmd run dev:integrado
```

Abrir precisamente `http://localhost:3000` (debe coincidir con `APP_BASE_URL` y el callback de Auth0; no alternar con `127.0.0.1:3000` para evitar rechazo de origen o pérdida de cookies).

## Comprobación manual de PostgreSQL

Desde `C:\Users\moren\Documents\LawWare`, comprobar el clúster con:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' status -D '_local\temporary\pg-local'
```

Si está detenido, comprobar que el puerto no está ocupado y arrancar el clúster autorizado:

```powershell
& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' start -D '_local\temporary\pg-local' -l '_local\temporary\lab-start.log' -o '-h 127.0.0.1 -p 55439'
```

Detener manualmente los procesos anteriores en los puertos 3000 y 3001. En dos terminales desde la raíz, usar el **mismo** entorno:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno academico -Servicio backend
```

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno academico -Servicio frontend
```

Para registro sustituir `academico` por `registro` en ambas terminales. El selector aplica las variables solo al proceso y comprueba, desde el BFF, el modo anunciado por el backend antes de solicitar datos. Este control distingue ambos modos, pero no sustituye inspeccionar la configuración ni la autorización del backend. Abrir el origen `localhost:3000` si coincide con `APP_BASE_URL`; las cookies no se comparten con `127.0.0.1`.

Para las pruebas automáticas aisladas, en otra terminal:

```powershell
powershell.exe -ExecutionPolicy Bypass -File .\LawWare-backend\scripts\start-local-lab.ps1 -Entorno pruebas -Servicio pruebas
```

Ese conjunto crea bases temporales nuevas y elimina exclusivamente las que creó al terminar. No debe configurarse para apuntar a las bases conservadas. Para el registro con Auth0 real y la activación administrativa véase [la guía específica](GUIA_REGISTRO_INTEGRADO_LAB.md). No crear identidades externas sin autorización. Al terminar, cerrar los dos procesos; no detener el clúster si sigue siendo usado por otro laboratorio.
