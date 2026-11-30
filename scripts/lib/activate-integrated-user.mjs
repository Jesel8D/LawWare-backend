export async function activateIntegratedUser(client, subject) {
  if (!subject || subject.length > 255 || [...subject].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new Error('Entrada inválida');
  await client.query('BEGIN');
  try {
    const user = await client.query("SELECT id_usuario FROM lawware.usuario WHERE auth0_id=$1 AND estado='PENDIENTE_REGISTRO' AND correo LIKE 'registro-%@example.invalid' FOR UPDATE", [subject]);
    if (user.rowCount !== 1) throw new Error('Cuenta no elegible');
    const id = user.rows[0].id_usuario;
    const evidence = await client.query("SELECT EXISTS(SELECT 1 FROM lawware.aviso_presentacion p JOIN lawware.consentimiento c ON c.id_presentacion=p.id_presentacion AND c.id_usuario=p.id_usuario WHERE p.id_usuario=$1 AND c.tipo_evento='DECISION' AND c.hash_evidencia IS NOT NULL) AS ok", [id]);
    if (!evidence.rows[0].ok) throw new Error('Falta evidencia vinculada y sellada');
    const role = await client.query("SELECT r.id_rol, array_agg(p.codigo ORDER BY p.codigo) AS permisos, bool_and(p.estado='ACTIVO') AS activos FROM lawware.rol r JOIN lawware.rol_permiso rp USING(id_rol) JOIN lawware.permiso p USING(id_permiso) WHERE r.codigo='ACADEMICO_PRUEBA' AND r.estado='ACTIVO' GROUP BY r.id_rol");
    if (role.rowCount !== 1 || !role.rows[0].activos || JSON.stringify(role.rows[0].permisos) !== JSON.stringify(['ACADEMIC_PROGRESS','ACADEMIC_READ'])) throw new Error('Rol sintético inesperado');
    await client.query("UPDATE lawware.usuario SET estado='ACTIVO',fecha_activacion=clock_timestamp() WHERE id_usuario=$1", [id]);
    await client.query('INSERT INTO lawware.usuario_rol(id_usuario,id_rol) VALUES($1,$2)', [id, role.rows[0].id_rol]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
