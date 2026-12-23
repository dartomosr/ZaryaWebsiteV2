// Модуль permissions.js — операции раздела src.
/** @type {Record<string,string>} */
export const roleNames = {
  user: 'Пользователь',
  moderator: 'Модератор',
  admin: 'Администратор',
  owner: 'Владелец',
};

// canAccess — проверяет доступ к разделу по роли.
// Вход: state; user — данные пользователя; capabilities; expiresAt.
// Результат: результат операции canAccess.
/** @param {import('./api.js').Session} session @param {'cms'|'moderation'} app @param {boolean} [requiresUserManagement] */
export function canAccess(
  { state, user, capabilities, expiresAt },
  app,
  requiresUserManagement = true,
) {
  if (state !== 'active' || !user?.emailVerified || !user.twoFactorEnabled) {
    return false;
  }
  if (expiresAt != null && !(Date.parse(expiresAt) > Date.now())) {
    return false;
  }
  const admin = user.role === 'admin' || user.role === 'owner';
  if (app === 'moderation') {
    return capabilities.canModerate && (admin || user.role === 'moderator');
  }
  return (
    admin &&
    capabilities.canUseCms &&
    (!requiresUserManagement || capabilities.canManageUsers)
  );
}

// availableRoles — отбирает роли, доступные для назначения.
// Вход: actor — Actor; target — целевой объект.
// Результат: результат операции availableRoles.
/** @param {string} actor @param {{role:string,emailVerified:boolean}} target */
export function availableRoles(actor, target) {
  if (
    target.role === 'owner' ||
    (actor === 'admin' && target.role === 'admin')
  ) {
    return [];
  }
  const roles = actor === 'owner' ? ['user', 'moderator', 'admin'] : [];
  if (actor === 'admin') {
    roles.push('user', 'moderator');
  }
  return roles.filter(
    (role) => role !== target.role && (target.emailVerified || role === 'user'),
  );
}
