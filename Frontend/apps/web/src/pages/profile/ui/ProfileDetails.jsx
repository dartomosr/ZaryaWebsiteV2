/** @param {{ account: import('../../../entities/session/index.js').UserProfile }} props */
export function ProfileDetails({ account }) {
  const name = account.displayName || account.username;
  return (
    <>
      <section
        className="account-page__highlight"
        aria-labelledby="profile-name"
      >
        {account.avatarUrl ? (
          <img
            className="profile-page__avatar"
            src={account.avatarUrl}
            alt=""
          />
        ) : (
          <span
            className="profile-page__avatar"
            aria-hidden="true"
          >
            {Array.from(name)[0]}
          </span>
        )}
        <div>
          <h2 id="profile-name">{name}</h2>
          <p className="profile-page__username">@{account.username}</p>
        </div>
      </section>
      <section
        className="profile-page__security"
        aria-labelledby="profile-security"
      >
        <h2 id="profile-security">Безопасность</h2>
        <dl>
          <div>
            <dt>Электронная почта</dt>
            <dd>
              {account.email || 'Не указана'}
              {account.email && (
                <span className="profile-page__verification">
                  {account.emailVerified ? 'Подтверждена' : 'Не подтверждена'}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>Двухфакторная защита</dt>
            <dd>{account.twoFactorEnabled ? 'Включена' : 'Отключена'}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
