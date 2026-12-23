// Модуль StatusPage.jsx — операции раздела status-page.
import { Link } from 'react-router';
import './status-page.css';

// StatusPage — отображает состояние загрузки или ошибки.
// Вход: title — заголовок; message; children — вложенные элементы.
// Результат: разметка React для StatusPage.
/** @param {{ title: string, message: string, children?: import('react').ReactNode }} props */
export function StatusPage({ title, message, children }) {
  return (
    <main
      id="content"
      className="status-page"
      tabIndex={-1}
    >
      <div className="container">
        <div className="status-page__panel">
          <div className="status-page__copy">
            <h1>{title}</h1>
            <p>{message}</p>
            <div className="status-page__actions">
              {children}
              <Link
                className="button zarya-button"
                to="/"
              >
                На главную
              </Link>
              <Link
                className="button button--outline"
                to="/news"
              >
                К новостям
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
