// Модуль LoginPage.jsx — операции раздела ui.
import { useState } from 'react';
import { Registration, Recovery, Verification } from './AccessForms.jsx';
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import {
  AccountForm,
  ProofFields,
  proof,
  accountApi,
  TwoFactor,
  useAccountRefresh,
  startLogin,
  sessionQuery,
  useLogout,
} from '../../../entities/session/index.js';
import '../../../shared/ui/account-page/account-page.css';
import './login-page.css';

// LoginPage — отображает страницу входа.
// Вход: mockAuth.
// Результат: разметка React для LoginPage.
/**
 * @typedef {{
 * startLogin:(id?:string)=>void,logout:()=>void,
 * choices?:()=>{id:string,label:string}[],
 * factorHint?:string, emailHint?:string,recoveryHint?:string,notice?:string
 * }} MockAuth
 */
/** @param {{mockAuth?:MockAuth}} props */
export function LoginPage({ mockAuth }) {
  usePageMetadata('Вход в аккаунт', 'Вход в аккаунт ЗАРЯ.');
  const [view, setScreen] = useState('login');
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useAccountRefresh();
  const choices = mockAuth?.choices?.() ?? [];
  const id =
    choices.find((option) => option.id === selected)?.id ?? choices[0]?.id;
  // back — возвращает к предыдущему экрану.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function back() {
    setScreen('login');
    setNotice('');
  }
  // complete — завершает текущую операцию.
  // Вход: message — пояснение для получателя.
  // Результат: без возвращаемого значения.
  /** @param {string} message */
  function complete(message) {
    setNotice(message);
    setScreen('login');
    void refresh();
  }
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery);
  const signIn = useMutation({
    // mutationFn — отправляет изменение данных на сервер.
    // Вход: нет параметров.
    // Результат: Promise — без возвращаемого значения.
    mutationFn: async () => {
      if (mockAuth) {
        mockAuth.startLogin(id);
        await queryClient.invalidateQueries({
          queryKey: sessionQuery.queryKey,
        });
        return;
      }
      await startLogin();
    },
  });
  const signOut = useLogout(mockAuth?.logout);
  const account = session.isSuccess ? session.data.user : null;
  const state = session.isSuccess ? session.data.state : 'anonymous';

  if (state === 'active') {
    return (
      <Navigate
        to="/profile"
        replace
      />
    );
  }

  let message = mockAuth
    ? 'В тестовом режиме профиль откроется без пароля.'
    : 'Введите логин и пароль на следующей странице.';
  if (session.isPending) {
    message = 'Проверяем сессию.';
  }
  const screen = state === 'anonymous' ? view : 'login';
  const guest = state === 'anonymous';
  const ready = session.isSuccess && !signIn.isPending;
  const verify = state === 'email_verification_required';
  const setup = state === 'two_factor_setup_required';
  const challenge = state === 'two_factor_required';
  let title = 'Вход в аккаунт';
  if (screen === 'register') {
    title = 'Регистрация';
  } else if (screen === 'recover') {
    title = 'Восстановление';
  } else if (screen === 'verify' || verify) {
    title = 'Подтверждение почты';
  } else if (setup || challenge) {
    title = 'Защита аккаунта';
  }
  const actionError = signIn.isError || signOut.isError;
  const callbackError =
    !mockAuth && !account && params.get('error') === 'keycloak';

  // renderLoginAction — формирует разметку форму входа команду.
  // Вход: нет параметров.
  // Результат: результат операции renderLoginAction.
  function renderLoginAction() {
    if (session.isError) {
      return (
        <button
          className="button zarya-button"
          disabled={session.isFetching}
          onClick={() => {
            return session.refetch();
          }}
          type="button"
        >
          Повторить запрос
        </button>
      );
    }

    return (
      <button
        className="button zarya-button"
        disabled={session.isPending || signIn.isPending || signOut.isPending}
        onClick={() => {
          signIn.mutate();
        }}
        type="button"
      >
        Войти
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M2 12H21M13 4L21 12L13 20" />
        </svg>
      </button>
    );
  }

  return (
    <main
      id="content"
      className="account-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="account-page__header">
          <h1>{title}</h1>
        </header>

        {!guest && !mockAuth && (
          <p className="account-note">
            Если подтверждение выполняется в Keycloak, завершите его там. Чтобы
            начать вход заново, нажмите «Отмена».
          </p>
        )}
        {!guest && account && (
          <p className="account-note">
            {account.displayName} · {account.email}
          </p>
        )}
        {screen === 'register' && (
          <Registration
            back={back}
            registered={(login) => {
              setSelected(login);
              complete(
                'Аккаунт создан. Подтвердите почту с помощью токена из письма и войдите в аккаунт.',
              );
            }}
          />
        )}
        {screen === 'recover' && (
          <Recovery
            back={back}
            done={complete}
            hint={mockAuth?.recoveryHint}
          />
        )}
        {(screen === 'verify' || verify) && (
          <Verification
            back={
              verify
                ? () => {
                    signOut.mutate();
                  }
                : back
            }
            verified={() => {
              complete('Почта подтверждена.');
            }}
            resend={verify}
            hint={mockAuth?.emailHint}
          />
        )}
        {challenge && (
          <AccountForm
            submit="Подтвердить вход"
            cancel={() => {
              signOut.mutate();
            }}
            onSave={async (data) => {
              await accountApi.challenge(proof(data));
              await refresh();
            }}
          >
            <ProofFields />
            {mockAuth?.factorHint && <small>{mockAuth.factorHint}</small>}
          </AccountForm>
        )}
        {setup && (
          <TwoFactor
            mode="setup"
            hint={mockAuth?.factorHint}
            done={() => {
              void refresh();
            }}
            cancel={() => {
              signOut.mutate();
            }}
          />
        )}
        {screen === 'login' && guest && (
          <>
            {notice && (
              <p
                role="status"
                className="account-note"
              >
                {notice}
              </p>
            )}
            <div className="account-page__highlight">
              <div className="login-page__body">
                <h2>{account?.displayName || 'Аккаунт ЗАРИ'}</h2>
                {import.meta.env.DEV && choices.length > 0 && (
                  <label className="scenario">
                    Тестовый аккаунт
                    <select
                      disabled={!ready}
                      value={id}
                      onChange={(event) => {
                        setSelected(event.target.value);
                      }}
                    >
                      {choices.map((option) => {
                        return (
                          <option
                            key={option.id}
                            value={option.id}
                          >
                            {option.label}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
                {!session.isError && (
                  <p className="login-page__message">{message}</p>
                )}
                {session.isError && (
                  <p role="alert">Не удалось проверить сессию.</p>
                )}
                {(actionError || callbackError) && (
                  <p role="alert">
                    Не удалось завершить операцию. Повторите попытку.
                  </p>
                )}
              </div>
              <div className="login-page__actions">{renderLoginAction()}</div>
            </div>
            {ready && (
              <div className="account-actions login-links">
                <button
                  type="button"
                  className="account-link"
                  onClick={() => {
                    setScreen('register');
                  }}
                >
                  Создать аккаунт
                </button>
                <button
                  type="button"
                  className="account-link"
                  onClick={() => {
                    setScreen('verify');
                  }}
                >
                  Подтвердить почту
                </button>
                <button
                  type="button"
                  className="account-link"
                  onClick={() => {
                    setScreen('recover');
                  }}
                >
                  Не могу войти
                </button>
              </div>
            )}
          </>
        )}
        {!guest && signOut.isError && (
          <p role="alert">Не удалось завершить сессию.</p>
        )}
        {mockAuth?.notice && <p className="account-note">{mockAuth.notice}</p>}
        <Link
          className="login-page__back"
          to="/"
        >
          <span aria-hidden="true">←</span> На главную
        </Link>
      </div>
    </main>
  );
}
