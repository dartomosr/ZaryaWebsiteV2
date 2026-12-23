// Модуль Discussion.jsx — операции раздела ui.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '../../../entities/session/index.js';
import { Unavailable } from '../model/discussion.js';
import {
  useDiscussionChange,
  useReactions,
  useThread,
} from '../model/useDiscussion.js';
import { CommentEditor } from './CommentEditor.jsx';
import { Avatar } from '../../../shared/ui/avatar/Avatar.jsx';
import { VoteIcon } from './DiscussionIcons.jsx';
import './discussion.css';

/** @typedef {import('../model/discussion.js').Message} Message */
/** @typedef {import('../model/useDiscussion.js').Access} Access */

// Discussion — отображает обсуждение публикации.
// Вход: collection; id — ключ записи; enabled.
// Результат: разметка React для Discussion.
/** @param {{ collection: 'news' | 'updates', id: string, enabled: boolean }} props */
export function Discussion({ collection, id, enabled }) {
  const session = useQuery(sessionQuery);

  const current = session.isSuccess ? session.data : null;
  const user = current?.state === 'active' ? current.user : null;
  const isNews = collection === 'news';
  const path = collection + '/' + encodeURIComponent(id);
  const access = {
    path,
    account: user?.id,
    canWrite: Boolean(
      enabled && user?.emailVerified && current?.capabilities.canComment,
    ),
  };
  const votes = useReactions(access, isNews);
  const comments = useThread(access);
  const noVotes = !isNews || votes.error instanceof Unavailable;
  const noComments = comments.error instanceof Unavailable;
  if (noVotes && noComments) {
    return null;
  }
  const count = comments.data?.pages.reduce((total, page) => {
    return (
      total +
      page.items.reduce(
        (sum, item) => sum + item.repliesCount + Number(!item.isPlaceholder),
        0,
      )
    );
  }, 0);
  return (
    <section
      className="discussion"
      aria-label={isNews ? 'Обсуждение новости' : 'Обсуждение обновления'}
      key={user?.id ?? 'guest'}
    >
      <div className="discussion__rail">
        {!noVotes && (
          <Reactions
            query={votes}
            access={access}
            allowed={Boolean(
              user?.emailVerified && current?.capabilities.canReact,
            )}
          />
        )}
        {current?.state === 'anonymous' && (!noVotes || enabled) && (
          <p className="discussion__login">
            <Link to="/login">Войдите</Link>, чтобы участвовать
          </p>
        )}
      </div>
      {session.isError && (
        <button
          type="button"
          onClick={() => {
            void session.refetch();
          }}
        >
          Повторить проверку входа
        </button>
      )}
      {current && current.state !== 'anonymous' && !user?.emailVerified && (
        <p>Для участия завершите вход и подтвердите почту.</p>
      )}
      {!noComments && (
        <>
          <h2>
            Комментарии
            {count !== undefined && (
              <span>
                {count}
                {comments.hasNextPage && '+'}
              </span>
            )}
          </h2>
          {!enabled && <p>Комментарии отключены.</p>}
          {enabled && user?.emailVerified && !access.canWrite && (
            <p>Публикация комментариев недоступна.</p>
          )}
          {enabled && user?.emailVerified && <CommentEditor access={access} />}
          <Thread
            access={access}
            query={comments}
          />
        </>
      )}
    </section>
  );
}

// Reactions — отображает реакции пользователей.
// Вход: access — разрешённые действия; allowed; query.
// Результат: разметка React для Reactions.
/**
 * @param {{
 *   access: Access,
 *   allowed: boolean,
 *   query: ReturnType<typeof useReactions>
 * }} props
 */
function Reactions({ access, allowed, query }) {
  const { path, account } = access;
  const change = useDiscussionChange(path);
  return (
    <>
      <div
        className="discussion__votes"
        role="group"
        aria-label="Реакции"
      >
        {query.isError && (
          <button
            type="button"
            onClick={() => {
              void query.refetch();
            }}
          >
            Загрузить реакции повторно
          </button>
        )}
        {query.data?.map(({ id, label, iconKey, count, selected }) => {
          const active = Boolean(account && selected);
          return (
            <button
              type="button"
              disabled={!allowed || change.isPending}
              key={id}
              aria-label={label + ' ' + count}
              aria-pressed={active}
              data-vote={iconKey}
              onClick={() => {
                change.mutate({
                  path: path + '/reaction',
                  method: active ? 'DELETE' : 'PUT',
                  body: active ? undefined : { typeId: id },
                });
              }}
            >
              <VoteIcon iconKey={iconKey} />
              <span>{label}</span>
              <b>{count}</b>
            </button>
          );
        })}
      </div>
      {change.error && <p role="alert">{change.error.message}</p>}
    </>
  );
}

// Replies — отображает ответы на сообщение.
// Вход: access — разрешённые действия; root.
// Результат: разметка React для Replies.
/** @param {{ access: Access, root?: Message }} props */
function Replies({ access, root }) {
  const query = useThread(access, root);
  return (
    <Thread
      access={access}
      root={root}
      query={query}
    />
  );
}

// Thread — отображает ветвь комментариев.
// Вход: access — разрешённые действия; root; query.
// Результат: разметка React для Thread.
/** @param {{ access: Access, root?: Message, query: ReturnType<typeof useThread> }} props */
function Thread({ access, root, query }) {
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const byId = new Map(items.map((item) => [item.id, item]));
  return (
    <div className={root ? 'discussion__replies' : undefined}>
      {query.isPending && <p role="status">Загрузка обсуждения…</p>}
      {query.isSuccess && !items.length && !root && (
        <p>Пока нет комментариев.</p>
      )}
      {items.map((item) => {
        return (
          <Entry
            key={item.id}
            access={access}
            item={item}
            target={
              item.replyToCommentId === root?.id
                ? root
                : byId.get(item.replyToCommentId ?? '')
            }
          />
        );
      })}
      {query.isError && (
        <button
          type="button"
          onClick={() => {
            if (query.isFetchNextPageError) {
              void query.fetchNextPage();
            } else {
              void query.refetch();
            }
          }}
        >
          Повторить загрузку {root ? 'ответов' : 'комментариев'}
        </button>
      )}
      {query.hasNextPage && !query.isError && (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => {
            void query.fetchNextPage();
          }}
        >
          Показать ещё {root ? 'ответы' : 'комментарии'}
        </button>
      )}
    </div>
  );
}

// Entry — отображает элемент списка.
// Вход: access — разрешённые действия; item — текущая запись; target.
// Результат: разметка React для Entry.
/** @param {{ access: Access, item: Message, target?: Message }} props */
function Entry({ access, item, target }) {
  const [mode, setMode] = useState('');
  const [expanded, setExpanded] = useState(true);
  const remove = useDiscussionChange(access.path);
  const own = Boolean(access.account && access.account === item.author.id);

  // renderComment — формирует разметку комментарий.
  // Вход: нет параметров.
  // Результат: результат операции renderComment.
  function renderComment() {
    if (item.isPlaceholder) {
      return <p className="discussion__deleted">Комментарий недоступен</p>;
    }

    return (
      <>
        <Avatar
          className="discussion__avatar"
          name={item.author.displayName}
          url={item.author.avatarUrl}
        />
        <header>
          <strong>{item.author.displayName}</strong>
          {target && !target.isPlaceholder && (
            <span className="discussion__target">
              <span aria-hidden="true">↪ </span>
              <span className="discussion__sr">В ответ </span>
              {target.author.displayName}
            </span>
          )}
          <time dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleString('ru-RU', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              year: 'numeric',
            })}
            {item.editedAt && ' · изменено'}
          </time>
        </header>
        <p className="discussion__text">{item.text}</p>
        {!mode && (access.canWrite || own) && (
          <div className="discussion__actions">
            {access.canWrite && (
              <button
                type="button"
                onClick={() => {
                  setMode('reply');
                }}
              >
                Ответить
              </button>
            )}
            {own && access.canWrite && (
              <button
                type="button"
                onClick={() => {
                  setMode('edit');
                }}
              >
                Изменить
              </button>
            )}
            {own && (
              <button
                type="button"
                className="discussion__danger"
                onClick={() => {
                  setMode('delete');
                }}
              >
                Удалить
              </button>
            )}
          </div>
        )}
        {mode === 'delete' && (
          <div className="discussion__actions">
            Удалить комментарий?
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate({
                  method: 'DELETE',
                  path: 'comments/' + encodeURIComponent(item.id),
                });
              }}
            >
              Да, удалить
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                setMode('');
              }}
            >
              Отмена
            </button>
            {remove.error && <p role="alert">{remove.error.message}</p>}
          </div>
        )}
        {(mode === 'reply' || mode === 'edit') && (
          <CommentEditor
            access={access}
            item={item}
            edit={mode === 'edit'}
            close={() => {
              setMode('');
            }}
          />
        )}
      </>
    );
  }

  return (
    <div
      className="discussion__entry"
      role="group"
      aria-label={
        item.isPlaceholder
          ? 'Недоступный комментарий'
          : 'Комментарий: ' + item.author.displayName
      }
    >
      {renderComment()}
      {!item.rootId && item.repliesCount > 0 && (
        <>
          <button
            type="button"
            className="discussion__toggle"
            aria-expanded={expanded}
            onClick={() => {
              setExpanded(!expanded);
            }}
          >
            {expanded ? 'Скрыть ответы' : 'Показать ответы'} (
            {item.repliesCount})
          </button>
          {expanded && (
            <Replies
              access={access}
              root={item}
            />
          )}
        </>
      )}
    </div>
  );
}
