// Модуль StaffArea.jsx — операции раздела staff.
import { useState } from 'react';
import { canAccess } from '@zarya/auth';
import { StaffLogin } from './StaffLogin.jsx';
import { StaffIdentity, StaffIcon } from './StaffIdentity.jsx';
import { useStaffSession } from './useStaffSession.js';
import './staff.css';

// StaffArea — отображает защищённый раздел сотрудников.
// Вход: app; auth; mockAuth; navigation; children — вложенные элементы; requiresUserManagement.
// Результат: разметка React для StaffArea.
/** @typedef {{user:import('@zarya/auth').UserProfile, close:(message?:string)=>void, deny:()=>void,refresh:()=>Promise<void>}} StaffContext */
/** @typedef {{mockAuth?:import('@zarya/auth').MockAuth}} StaffProps */
/** @param {StaffProps & {app:'cms'|'moderation',auth:import('@zarya/auth').AuthApi, requiresUserManagement?:boolean, navigation:import('react').ReactNode, children:(context:StaffContext)=>import('react').ReactNode}} props */
export function StaffArea({
  app,
  auth,
  mockAuth,
  navigation,
  children,
  requiresUserManagement,
}) {
  const access = useStaffSession(auth, mockAuth);
  const { session, close, logout, deny, refresh } = access;
  const [collapsed, setCollapsed] = useState(false);
  const user =
    session && canAccess(session, app, requiresUserManagement)
      ? session.user
      : null;
  const site =
    import.meta.env.VITE_WEB_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '/');

  // renderWorkspace — формирует разметку Workspace.
  // Вход: нет параметров.
  // Результат: результат операции renderWorkspace.
  function renderWorkspace() {
    if (user) {
      return (
        <>
          <aside className={collapsed ? 'collapsed' : ''}>
            <button
              className="toggle"
              type="button"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
              onClick={() => {
                setCollapsed(!collapsed);
              }}
            >
              <StaffIcon name="menu" />
            </button>
            <nav aria-label="Разделы">{navigation}</nav>
            <div className="note">
              <StaffIcon name="lock" />
              <span>Вход с 2FA</span>
            </div>
          </aside>
          <main
            id="workspace"
            key={user.id + ':' + user.role}
          >
            {children({ user, close, deny, refresh })}
          </main>
        </>
      );
    }

    return (
      <main className="login-shell">
        <StaffLogin
          key={session?.state + ':' + session?.user?.id}
          auth={auth}
          mock={mockAuth}
          access={access}
        />
      </main>
    );
  }

  return (
    <>
      <header>
        <div className="brand">
          <a
            className="logo"
            href={site}
          >
            <img
              src="/zarya-black.png"
              alt="ЗАРЯ"
            />
          </a>
          <b>{app === 'cms' ? 'CMS' : 'Модерация'}</b>
        </div>
        <div className="right">
          <a
            href={site}
            className="back"
          >
            На сайт <StaffIcon name="back" />
          </a>
          {user && (
            <>
              <StaffIdentity user={user} />
              <button
                type="button"
                aria-label="Выйти"
                title="Выйти"
                onClick={logout}
              >
                <StaffIcon name="logout" />
              </button>
            </>
          )}
        </div>
      </header>
      <div className="frame">{renderWorkspace()}</div>
    </>
  );
}

// StaffItem — отображает пункт служебного меню.
// Вход: icon; label — подпись элемента; active; href.
// Результат: разметка React для StaffItem.
/** @param {{icon:import('react').ComponentProps<typeof StaffIcon>['name'],label:string,active?:boolean,href?:string}} props */
export function StaffItem({ icon, label, active, href }) {
  const item = (
    <>
      <StaffIcon name={icon} />
      <span>{label}</span>
    </>
  );
  if (active || href) {
    return (
      <a
        href={href ?? '#workspace'}
        className={active ? 'navitem current' : 'navitem'}
        aria-current={active ? 'page' : undefined}
        aria-label={label}
        title={label}
      >
        {item}
      </a>
    );
  }
  return (
    <span
      className="navitem"
      aria-disabled="true"
      title={label + ' · в разработке'}
    >
      {item}
    </span>
  );
}
