import { http } from 'msw/http';
import {
  accounts,
  csrf,
  currentAccount,
  endMockLogin,
  snapshot,
} from './login-session.js';
import { empty, fail, ok, validOtp, validProof } from './account-handlers.js';

/** @typedef {import('./login-session.js').Account} Account */
/** @param {Account} account */
function entry({ profile, banUntil }) {
  const {
    id,
    username,
    displayName,
    email,
    emailVerified,
    role,
    twoFactorEnabled,
  } = profile;
  let commentingRestriction = 'none';
  let commentingBanEndsAt = null;
  if (banUntil === Infinity) {
    commentingRestriction = 'permanent';
  } else if (banUntil > Date.now()) {
    commentingRestriction = 'temporary';
    commentingBanEndsAt = new Date(banUntil).toISOString();
  }
  return {
    id,
    username,
    displayName,
    email,
    emailVerified,
    role,
    twoFactorEnabled,
    commentingRestriction,
    commentingBanEndsAt,
  };
}

/** @param {string} baseUrl */
export function adminHandlers(baseUrl) {
  const users = new URL('admin/users', baseUrl).href;
  const target = users + '/:userId';
  /** @param {unknown} id */
  function find(id) {
    return accounts.find((item) => !item.deleted && item.profile.id === id);
  }

  /** @param {(actor:Account, data:Record<string,unknown>,id?:unknown)=>Response|Promise<Response>} action */
  function change(action) {
    /** @param {Request} request @param {unknown} [id] */
    return async (request, id) => {
      const data = await request.json().catch(() => null);
      const actor = currentAccount();
      if (!actor) {
        return fail(401, 'Войдите снова.');
      }
      if (
        !snapshot().capabilities.canManageUsers ||
        request.headers.get('X-CSRF-Token') !== csrf
      ) {
        return fail(403, 'Недостаточно прав.');
      }
      if (!data || typeof data !== 'object') {
        return fail(400, 'Проверьте запрос.');
      }
      return action(actor, data, id);
    };
  }
  const roleChange = change((actor, { role }, id) => {
    const account = find(id);
    if (!account) {
      return fail(404, 'Аккаунт не найден.');
    }
    const profile = account.profile;
    if (
      typeof role !== 'string' ||
      !['user', 'moderator', 'admin'].includes(role)
    ) {
      return fail(422, 'Недопустимая роль.');
    }
    if (
      profile.role === 'owner' ||
      (actor.profile.role !== 'owner' &&
        (role === 'admin' || profile.role === 'admin'))
    ) {
      return fail(403, 'Недостаточно прав.');
    }
    if (role !== 'user' && !profile.emailVerified) {
      return fail(409, 'Сначала нужно подтвердить почту.');
    }
    profile.role = role;
    return ok(entry(account));
  });
  /** @param {boolean} factor */
  function recovery(factor) {
    return change(async (actor, data, id) => {
      const account = find(id);
      if (!account) {
        return fail(404, 'Аккаунт не найден.');
      }
      const profile = account.profile;
      if (!profile.emailVerified || data.userEmailOwnershipVerified !== true) {
        return fail(409, 'Проверьте доступ к почте.');
      }
      if (factor) {
        if (profile.role === 'owner') {
          return fail(403, 'Для владельца действует отдельная процедура.');
        }
        if (!profile.twoFactorEnabled) {
          return fail(409, 'Защита не включена.');
        }
        if (
          profile.role !== 'user' &&
          (actor.profile.role !== 'owner' ||
            !(await validProof(actor, data.proof)))
        ) {
          return fail(403, 'Требуется подтверждение владельца.');
        }
      }
      return empty(202);
    });
  }
  const password = recovery(false);
  const factor = recovery(true);
  const transfer = change(async (actor, data) => {
    if (
      actor.profile.role !== 'owner' ||
      actor.password !== data.password ||
      !(await validOtp(data.totpCode))
    ) {
      return fail(403, 'Проверьте пароль и код владельца.');
    }
    const account = find(data.targetUserId);
    if (!account) {
      return fail(404, 'Аккаунт не найден.');
    }
    if (actor !== currentAccount() || actor.profile.role !== 'owner') {
      return fail(403, 'Сессия изменилась.');
    }
    if (
      actor === account ||
      !account.profile.emailVerified ||
      !account.profile.twoFactorEnabled
    ) {
      return fail(409, 'Проверьте аккаунт получателя.');
    }
    actor.profile.role = 'user';
    account.profile.role = 'owner';
    endMockLogin();
    return empty();
  });
  function denied() {
    if (!currentAccount()) {
      return fail(401, 'Войдите снова.');
    }
    if (!snapshot().capabilities.canManageUsers) {
      return fail(403, 'Недостаточно прав.');
    }
  }
  return [
    http.get(users, ({ request }) => {
      const error = denied();
      if (error) {
        return error;
      }
      const query = new URL(request.url).searchParams;
      const page = Number(query.get('page') ?? 1),
        pageSize = Number(query.get('pageSize') ?? 12);
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 50
      ) {
        return fail(400, 'Проверьте номер и размер страницы.');
      }
      const list = accounts.filter((item) => !item.deleted);
      const end = page * pageSize;
      return ok({
        page,
        pageSize,
        nextPage: end < list.length ? page + 1 : null,
        items: list.slice(end - pageSize, end).map(entry),
      });
    }),
    http.get(target, ({ params }) => {
      const error = denied();
      if (error) {
        return error;
      }
      const account = find(params.userId);
      return account ? ok(entry(account)) : fail(404, 'Аккаунт не найден.');
    }),
    http.put(target + '/role', ({ request, params }) =>
      roleChange(request, params.userId),
    ),
    http.post(target + '/password-recovery', ({ request, params }) =>
      password(request, params.userId),
    ),
    http.post(target + '/2fa-recovery', ({ request, params }) =>
      factor(request, params.userId),
    ),
    http.post(new URL('owner/transfer', baseUrl).href, ({ request }) =>
      transfer(request),
    ),
  ];
}
