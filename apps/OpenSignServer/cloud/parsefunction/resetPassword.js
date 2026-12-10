export default async function resetPassword(request) {
  const userId = request.params.userId;
  const newPassword = request.params.password;

  if (!userId || !newPassword) {
    throw new Parse.Error(Parse.Error.INVALID_QUERY, 'Parámetros requeridos faltantes.');
  }

  if (!request.user) {
    throw new Parse.Error(Parse.Error.INVALID_SESSION_TOKEN, 'Usuario no autenticado.');
  }

  try {
    // 1. Obtener datos del administrador que invoca la función
    const adminUserQuery = new Parse.Query('contracts_Users');
    adminUserQuery.equalTo('UserId', request.user);
    const adminUser = await adminUserQuery.first({ useMasterKey: true });

    const tenantId = adminUser?.get('TenantId');

    const isSuper =
      request.user.get('isSuperAdmin') === true ||
      (request.user.get('email') || '').toLowerCase().trim() === 'admin@brascuba.cu' ||
      adminUser?.get('isSuperAdmin') === true ||
      (adminUser?.get('Email') || '').toLowerCase().trim() === 'admin@brascuba.cu';

    if (!isSuper) {
      throw new Parse.Error(
        Parse.Error.OPERATION_FORBIDDEN,
        'Solo el Administrador Principal puede restablecer contraseñas.'
      );
    }

    // 2. Localizar al usuario objetivo tanto en contracts_Users como en _User
    let targetExtUser = null;
    let targetAuthUser = null;

    // Intento A: ¿userId es el objectId de contracts_Users?
    try {
      const extById = new Parse.Query('contracts_Users');
      extById.include('UserId');
      targetExtUser = await extById.get(userId, { useMasterKey: true }).catch(() => null);
    } catch (e) {
      targetExtUser = null;
    }

    // Intento B: ¿userId es el objectId de _User vinculado en contracts_Users?
    if (!targetExtUser) {
      const extByUserId = new Parse.Query('contracts_Users');
      extByUserId.equalTo('UserId', { __type: 'Pointer', className: '_User', objectId: userId });
      extByUserId.include('UserId');
      targetExtUser = await extByUserId.first({ useMasterKey: true });
    }

    // Resolver el objeto targetAuthUser (_User)
    if (targetExtUser) {
      targetAuthUser = targetExtUser.get('UserId');
      // Si en contracts_Users no estaba enlazado el puntero UserId, buscar en _User por email
      if (!targetAuthUser || !targetAuthUser.id) {
        const userEmail = (targetExtUser.get('Email') || '').toLowerCase().trim();
        if (userEmail) {
          const uq = new Parse.Query(Parse.User);
          uq.equalTo('email', userEmail);
          targetAuthUser = await uq.first({ useMasterKey: true });
          if (targetAuthUser) {
            targetExtUser.set('UserId', targetAuthUser);
            if (tenantId && !targetExtUser.get('TenantId')) {
              targetExtUser.set('TenantId', tenantId);
            }
            await targetExtUser.save(null, { useMasterKey: true });
          }
        }
      } else if (!targetAuthUser.get('email')) {
        // Puntero existente sin fetch completo
        const uq = new Parse.Query(Parse.User);
        targetAuthUser = await uq.get(targetAuthUser.id || targetAuthUser.objectId || userId, { useMasterKey: true }).catch(() => null);
      }
    } else {
      // Intento C: userId recibido corresponde directamente al _id de la colección _User
      const uQuery = new Parse.Query(Parse.User);
      targetAuthUser = await uQuery.get(userId, { useMasterKey: true }).catch(() => null);
      if (targetAuthUser) {
        const userEmail = (targetAuthUser.get('email') || '').toLowerCase().trim();
        if (userEmail) {
          const extQ = new Parse.Query('contracts_Users');
          extQ.equalTo('Email', userEmail);
          targetExtUser = await extQ.first({ useMasterKey: true });
          if (targetExtUser) {
            targetExtUser.set('UserId', targetAuthUser);
            if (tenantId && !targetExtUser.get('TenantId')) {
              targetExtUser.set('TenantId', tenantId);
            }
            await targetExtUser.save(null, { useMasterKey: true });
          }
        }
      }
    }

    if (!targetAuthUser) {
      throw new Parse.Error(Parse.Error.OBJECT_NOT_FOUND, 'Usuario no encontrado en el sistema.');
    }

    // 3. Prevenir resetear la propia cuenta del superadmin desde este panel
    if (request.user.id === targetAuthUser.id) {
      throw new Parse.Error(Parse.Error.INVALID_QUERY, 'No puede restablecer su propia contraseña desde este panel de administración.');
    }

    // 4. Actualizar contraseña y cambiar método a Contraseña Local (isLdap = false)
    targetAuthUser.setPassword(newPassword);
    targetAuthUser.set('isLdap', false);
    await targetAuthUser.save(null, { useMasterKey: true });

    if (targetExtUser) {
      targetExtUser.set('isLdap', false);
      if (tenantId && !targetExtUser.get('TenantId')) {
        targetExtUser.set('TenantId', tenantId);
      }
      await targetExtUser.save(null, { useMasterKey: true });
    }

    console.log(
      `[Password Reset] Contraseña restablecida exitosamente para ${targetAuthUser.get('email')} (acceso local habilitado)`
    );

    return {
      status: 'success',
      message: 'Contraseña restablecida exitosamente. El usuario ya puede iniciar sesión de forma local.',
      userId: targetAuthUser.id,
      isLdap: false,
    };
  } catch (error) {
    console.error('Error while resetting password:', error);
    throw error;
  }
}
