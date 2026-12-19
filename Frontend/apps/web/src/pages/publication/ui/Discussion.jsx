import { useState } from 'react';
import { Link } from 'react-router';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { sessionQuery } from '../../../entities/session/index.js';
import {
  messages,
  reactions,
  saveChange,
  SessionExpired,
  Unavailable,
} from '../model/discussion.js';
import { Avatar } from '../../../shared/ui/avatar/Avatar.jsx';
import { VoteIcon } from './DiscussionIcons.jsx';
import './discussion.css';

/** @typedef {import('../model/discussion.js').Message} Message */
/** @typedef {{path:string,account?:string,canWrite:boolean}} Access */

/** @param {string} path */
function useChange(path) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveChange,
    retry: false,
    onSuccess: (_, change) => {
      const resource = change.path.endsWith('/reaction')
        ? 'reactions'
        : 'comments';
      return client.invalidateQueries({
        queryKey: ['discussion', path, resource],
      });
    },
    onError: async (error) => {
      if (error instanceof SessionExpired) {
        await client.resetQueries({ queryKey: sessionQuery.queryKey });
      }
    },
  });
}

/** @param {{id:string,enabled:boolean}} props */
export function Discussion({ id, enabled }) {
  const session = useQuery(sessionQuery);

  const current = session.isSuccess ? session.data : null;
  const user = current?.state === 'active' ? current.user : null;
  const path = 'news/' + encodeURIComponent(id);
  const access = {
    path,
    account: user?.id,
    canWrite: Boolean(
      enabled && user?.emailVerified && current?.capabilities.canComment,
    ),
  };
  const votes = useQuery({
    queryKey: ['discussion', path, 'reactions', access.account],
    queryFn: ({ signal }) => reactions(path, signal),
    retry: false,
    gcTime: 0,
  });
  const comments = useThread(access);
  const noVotes = votes.error instanceof Unavailable;
  const noComments = comments.error instanceof Unavailable;
  if (noVotes && noComments) {
    return null;
  }
  const count = comments.data?.pages.reduce(
    (total, page) =>
      total +
      page.items.reduce(
        (sum, item) => sum + item.repliesCount + Number(!item.isPlaceholder),
        0,
      ),
    0,
  );
  return (
    <section
      className="discussion"
      aria-label="Обсуждение новости"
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
          onClick={() => void session.refetch()}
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
          {access.canWrite && <Editor access={access} />}
          <Thread
            access={access}
            query={comments}
          />
        </>
      )}
    </section>
  );
}

/** @param {{access:Access,allowed:boolean,query:import('@tanstack/react-query').UseQueryResult<Awaited<ReturnType<typeof reactions>>>}} props */
function Reactions({ access, allowed, query }) {
  const { path, account } = access;
  const change = useChange(path);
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
            onClick={() => void query.refetch()}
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
              onClick={() =>
                change.mutate({
                  path: path + '/reaction',
                  method: active ? 'DELETE' : 'PUT',
                  body: active ? undefined : { typeId: id },
                })
              }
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

/** @param {{access:Access,root?:Message}} props */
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
/** @param {Access} access @param {Message} [root] */
function useThread(access, root) {
  const path = root
    ? 'comments/' + encodeURIComponent(root.id) + '/replies'
    : access.path + '/comments';
  return useInfiniteQuery({
    queryKey: ['discussion', access.path, 'comments', root?.id],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => messages(path, pageParam, signal),
    getNextPageParam: (last) => last.nextPage,
    retry: false,
  });
}
/** @param {{access:Access,root?:Message,query:ReturnType<typeof useThread>}} props */
function Thread({ access, root, query }) {
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const byId = new Map(items.map((item) => [item.id, item]));
  return (
    <div className={root ? 'discussion__replies' : undefined}>
      {query.isPending && <p role="status">Загрузка обсуждения…</p>}
      {query.isSuccess && !items.length && !root && (
        <p>Пока нет комментариев.</p>
      )}
      {items.map((item) => (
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
      ))}
      {query.isError && (
        <button
          type="button"
          onClick={() =>
            void (query.isFetchNextPageError
              ? query.fetchNextPage()
              : query.refetch())
          }
        >
          Повторить загрузку {root ? 'ответов' : 'комментариев'}
        </button>
      )}
      {query.hasNextPage && !query.isError && (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          Показать ещё {root ? 'ответы' : 'комментарии'}
        </button>
      )}
    </div>
  );
}

/** @param {{access:Access,item:Message,target?:Message}} props */
function Entry({ access, item, target }) {
  const [mode, setMode] = useState('');
  const [expanded, setExpanded] = useState(true);
  const remove = useChange(access.path);
  const own = Boolean(access.account && access.account === item.author.id);
  return (
    <div
      className="discussion__entry"
      role="group"
      aria-label={
        item.isPlaceholder
          ? 'Удалённый комментарий'
          : 'Комментарий: ' + item.author.displayName
      }
    >
      {item.isPlaceholder ? (
        <p className="discussion__deleted">Комментарий удалён</p>
      ) : (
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
                  onClick={() => setMode('reply')}
                >
                  Ответить
                </button>
              )}
              {own && access.canWrite && (
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                >
                  Изменить
                </button>
              )}
              {own && (
                <button
                  type="button"
                  className="discussion__danger"
                  onClick={() => setMode('delete')}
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
                onClick={() =>
                  remove.mutate({
                    method: 'DELETE',
                    path: 'comments/' + encodeURIComponent(item.id),
                  })
                }
              >
                Да, удалить
              </button>
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => setMode('')}
              >
                Отмена
              </button>
              {remove.error && <p role="alert">{remove.error.message}</p>}
            </div>
          )}
          {access.canWrite && (mode === 'reply' || mode === 'edit') && (
            <Editor
              access={access}
              item={item}
              edit={mode === 'edit'}
              close={() => setMode('')}
            />
          )}
        </>
      )}
      {!item.rootId && item.repliesCount > 0 && (
        <>
          <button
            type="button"
            className="discussion__toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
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

/** @param {{access:Access,item?:Message,edit?:boolean,close?:()=>void}} props */
function Editor({ access, item, edit, close }) {
  const [text, setText] = useState((edit && item?.text) || '');
  const change = useChange(access.path);
  let label = 'Ваш комментарий';
  if (item) {
    label = edit
      ? 'Изменить комментарий'
      : 'Ответ для ' + item.author.displayName;
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || change.isPending) {
          return;
        }
        const body = { text: text.trim() };
        const success = () => {
          setText('');
          close?.();
        };
        if (edit && item) {
          change.mutate(
            {
              method: 'PATCH',
              path: 'comments/' + encodeURIComponent(item.id),
              body,
            },
            { onSuccess: success },
          );
          return;
        }
        change.mutate(
          {
            method: 'POST',
            path: access.path + '/comments',
            body: {
              ...body,
              rootId: item?.rootId ?? item?.id ?? null,
              replyToCommentId: item?.id ?? null,
            },
          },
          { onSuccess: success },
        );
      }}
    >
      <label>
        <span className={item ? undefined : 'discussion__sr'}>{label}</span>
        <textarea
          rows={2}
          placeholder="Напишите комментарий…"
          maxLength={1000}
          value={text}
          disabled={change.isPending}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="discussion__actions">
        <button
          className="button"
          type="submit"
          disabled={!text.trim() || change.isPending}
        >
          {edit ? 'Сохранить' : 'Отправить'}
        </button>
        {close && (
          <button
            type="button"
            disabled={change.isPending}
            onClick={close}
          >
            Отмена
          </button>
        )}
        <small>{text.length} / 1000</small>
      </div>
      {change.error && <p role="alert">{change.error.message}</p>}
    </form>
  );
}
