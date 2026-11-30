# Users

`GET /api/v1/users/me` consulta nombre, correo y estado de la cuenta activa asociada al sub verificado, usando el pool técnico Auth y una consulta parametrizada. No acepta un identificador de usuario del cliente, no crea cuentas ni permite actualizar el perfil. La consulta se probó con emisor y repositorio simulados; falta validarla contra PostgreSQL local con Auth0 real.

Responsable futuro del perfil y estado interno y su asociación segura con Auth0. El alta y sus condiciones de privacidad están pendientes. Este módulo no está implementado.
