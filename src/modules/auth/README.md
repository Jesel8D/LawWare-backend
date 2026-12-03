# Autenticación local

Better Auth verifica correo y contraseña y mantiene sesiones en cookies HTTP-only. La sesión se resuelve en el backend a `usuario.id_usuario`; el cliente no suministra identificadores ni permisos.

El alta exige una sesión provisional, decisiones requeridas y aceptación legal con firma vigente. La cuenta queda en `PENDIENTE_REGISTRO` hasta activación por un rol autorizado. Sin un servicio de correo, LawWare no declara verificado el correo ni activa la cuenta automáticamente.
