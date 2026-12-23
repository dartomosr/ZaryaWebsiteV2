// Модуль SiteLayout.jsx — операции раздела site-layout.
import { useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { gameTitle, projectMedia } from '../../config/index.js';
import './site-layout.css';

const navigation = [
  { path: '/', title: 'Главная' },
  { path: '/news', title: 'Новости' },
  { path: '/updates', title: 'Обновления' },
  { path: '/materials', title: 'Материалы' },
  { path: '/login', title: 'Вход' },
];

// SiteLayout — отображает общую навигацию и содержимое страницы.
// Вход: children — вложенные элементы; pressEmail — адрес для прессы; socialUrls — ссылки на сообщества; showProfileLink.
// Результат: разметка React для SiteLayout.
/**
 * @param {{
 *   children: import('react').ReactNode,
 *   pressEmail?: string | null,
 *   socialUrls?: string[],
 *   showProfileLink?: boolean,
 * }} props
 */
export function SiteLayout({
  children,
  pressEmail,
  socialUrls = [],
  showProfileLink = false,
}) {
  const { logo } = projectMedia;
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPathname, setMenuPathname] = useState(pathname);
  const menuToggle = useRef(/** @type {HTMLButtonElement | null} */ (null));

  if (menuPathname !== pathname) {
    setMenuPathname(pathname);
    setMenuOpen(false);
  }

  return (
    <>
      <a
        className="skip-link"
        href="#content"
      >
        Перейти к содержимому
      </a>
      <header
        className="site-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuToggle.current?.focus();
          }
        }}
      >
        <div className="site-header__inner">
          <Link
            className="brand"
            to="/"
            onClick={() => {
              setMenuOpen(false);
            }}
            aria-label={gameTitle + ', главная'}
          >
            <img
              src={logo.src}
              width={logo.width}
              height={logo.height}
              alt=""
            />
          </Link>
          <button
            ref={menuToggle}
            className="button button--outline menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
            onClick={() => {
              setMenuOpen(!menuOpen);
            }}
          >
            {menuOpen ? 'Закрыть меню' : 'Меню'}
          </button>
          <nav
            id="main-navigation"
            className={menuOpen ? 'navigation navigation--open' : 'navigation'}
            aria-label="Основная навигация"
          >
            {navigation.map(({ path, title }) => {
              return (
                <NavLink
                  key={path}
                  className="navigation__link"
                  to={showProfileLink && path === '/login' ? '/profile' : path}
                  end={path === '/'}
                  onClick={() => {
                    setMenuOpen(false);
                  }}
                >
                  {showProfileLink && path === '/login' ? 'Профиль' : title}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>
      {children}
      <footer className="site-footer">
        <div className="container site-footer__inner">
          <Link to="/">{gameTitle}</Link>
          <nav
            className="site-footer__links"
            aria-label="Навигация в подвале"
          >
            <Link to="/news">Все новости</Link>
            <Link to="/updates">Все обновления</Link>
            <Link to="/materials">Материалы</Link>
          </nav>
          {(pressEmail || socialUrls.length > 0) && (
            <address className="site-footer__links">
              {pressEmail && <a href={'mailto:' + pressEmail}>{pressEmail}</a>}
              {socialUrls.map((url) => {
                return (
                  <a
                    key={url}
                    href={url}
                  >
                    {new URL(url).hostname}
                  </a>
                );
              })}
            </address>
          )}
        </div>
      </footer>
    </>
  );
}
