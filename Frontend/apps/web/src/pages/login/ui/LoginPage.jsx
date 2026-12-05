import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';
import { getSession, logout, startLogin } from '../api/session.js';

const sessionKey = ['auth', 'session'];
const accountMessages = {
  email_verification_required:
    'Подтвердите адрес электронной почты в Keycloak.',
  two_factor_required: 'Завершите вход с двухфакторной проверкой в Keycloak.',
  two_factor_setup_required:
    'Для служебного доступа настройте двухфакторную проверку в Keycloak.',
};

export function LoginPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => getSession(signal),
    retry: false,
  });
  const signIn = useMutation({ mutationFn: startLogin });
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      setParams({}, { replace: true });
      await queryClient.invalidateQueries({ queryKey: sessionKey });
    },
  });

  const account = session.data?.user;
  const state = session.data?.state ?? 'anonymous';
  const actionError = signIn.isError || signOut.isError;
  const loginError = !account && params.get('error') === 'keycloak';
  let message = 'Введите логин или email и пароль на странице Keycloak.';
  if (session.isPending) {
    message = 'Проверяем сессию.';
  } else if (state === 'active' && account) {
    message = `Вы вошли как ${account.displayName}.`;
  } else if (state in accountMessages) {
    message =
      accountMessages[/** @type {keyof typeof accountMessages} */ (state)];
  }

  return (
    <StatusPage
      title="Вход"
      message={message}
    >
      {!session.isPending && state !== 'active' && (
        <button
          className="button zarya-button"
          disabled={signIn.isPending || signOut.isPending}
          onClick={() => signIn.mutate()}
          type="button"
        >
          Войти через Keycloak
        </button>
      )}
      {account && (
        <button
          className="button button--outline"
          disabled={signOut.isPending}
          onClick={() => signOut.mutate()}
          type="button"
        >
          Выйти
        </button>
      )}
      {(actionError || loginError || session.isError) && (
        <span role="alert">
          Не удалось завершить операцию. Повторите попытку.
        </span>
      )}
    </StatusPage>
  );
}
