// Модуль AccessPage.jsx — операции раздела access.
import { StaffIcon, StaffIdentity } from '@zarya/ui';
import { roleNames } from '@zarya/auth';

// AccessPage — отображает экран проверки доступа.
// Вход: user — данные пользователя.
// Результат: разметка React для AccessPage.
/** @param {{user:import('@zarya/auth').UserProfile}} props */
export function AccessPage({ user }) {
  return (
    <>
      <div className="title">
        <h1>Модерация</h1>
        <small>Служебный доступ</small>
      </div>
      <div className="split">
        <section className="detail">
          <h2 className="kicker">
            Доступ подтверждён <StaffIcon name="lock" />
          </h2>
          <StaffIdentity user={user} />
          <div className="props">
            <div>
              <span>Роль</span>
              <b>{roleNames[user.role]}</b>
            </div>
            <div>
              <span>Электронная почта</span>
              <b>Подтверждена</b>
            </div>
            <div>
              <span>Двухфакторная защита</span>
              <b>Включена</b>
            </div>
          </div>
        </section>
        <section className="detail moderation-sections">
          <h2 className="kicker">Разделы модерации</h2>
          <h3>
            <StaffIcon name="comments" /> <a href="#comments">Комментарии</a>
          </h3>
          <p>Просмотр обсуждений, скрытие и восстановление комментариев.</p>
          <h3>
            <StaffIcon name="ban" /> <a href="#bans">Запреты</a>
          </h3>
          <p>
            Просмотр и снятие ограничений, временные и бессрочные запреты на
            комментирование.
          </p>
        </section>
      </div>
    </>
  );
}
