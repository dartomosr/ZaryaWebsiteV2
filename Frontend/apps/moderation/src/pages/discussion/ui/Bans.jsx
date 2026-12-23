// Модуль Bans.jsx — операции раздела ui.
import { Fragment, useState } from 'react';
import { StaffIcon } from '@zarya/ui';
import { date } from './format.js';

// Bans — отображает перечень запретов.
// Вход: items — коллекция для отображения; open.
// Результат: разметка React для Bans.
/** @param {{items:import('../api/moderation.js').Ban[],open:import('./format.js').Open}} props */
export function Bans({ items, open }) {
  const [selected, select] = useState(items[0].userId);
  return (
    <div className="mod-table">
      <table aria-label="Действующие запреты">
        <thead>
          <tr>
            <th>Пользователь</th>
            <th>Начало</th>
            <th>Окончание</th>
            <th>Причина</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const { userId, restrictedAt, expiresAt, reason } = item;
            const expanded = selected === userId;
            return (
              <Fragment key={userId}>
                <tr className={expanded ? 'selected' : ''}>
                  <th scope="row">
                    <button
                      aria-expanded={expanded}
                      onClick={() => {
                        select(expanded ? '' : userId);
                      }}
                    >
                      <StaffIcon name={expanded ? 'up' : 'down'} />
                      {userId}
                    </button>
                  </th>
                  <td>{date(restrictedAt, true)}</td>
                  <td>{expiresAt ? date(expiresAt, true) : 'Бессрочно'}</td>
                  <td>
                    <span>{reason || 'Не указана'}</span>
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td
                      colSpan={4}
                      className="mod-ban-detail"
                    >
                      <div>
                        <div>
                          <h2 className="kicker">Запрет на комментирование</h2>
                          <p>
                            ID пользователя <strong>{userId}</strong>
                          </p>
                          <p>{reason || 'Причина не указана.'}</p>
                          <small>
                            Пользователь может читать обсуждения и удалять свои
                            комментарии.
                          </small>
                        </div>
                        <button
                          className="outline"
                          onClick={() => {
                            open({ kind: 'remove', item });
                          }}
                        >
                          Снять запрет
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
