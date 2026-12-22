import { useState } from 'react';
import { AuthError } from '@zarya/auth';
import { auth } from './api.js';
import { request } from './contentApi.js';

/** @typedef {{id:string,status:string,commentsEnabled:boolean,editVersion:number,draft:unknown}} Item */
/** @typedef {{id:string,createdAt:string,changedBy:string,isRestore:boolean}} Summary */
/** @typedef {{revision:Summary,content:Record<string,string|null|Record<string,string>>}} Version */
/** @type {Record<string,string>} */
const labels = {
  title: 'Заголовок',
  summary: 'Анонс',
  version: 'Версия',
  releaseDate: 'Дата выхода',
  bodyMarkdown: 'Текст',
  coverMediaId: 'Обложка',
  coverCaption: 'Подпись',
  coverAlt: 'Описание обложки',
  newFeatures: 'Нововведения',
  changes: 'Изменения',
  fixes: 'Исправления',
  balance: 'Баланс',
};
/** @param {Version} version */
function fields(version) {
  const { sections, ...rest } = version.content;
  return { ...rest, ...(typeof sections === 'object' ? sections : {}) };
}
/** @param {{left:Version,right?:Version}} props */
function Comparison({ left, right }) {
  const a = fields(left);
  const b = right ? fields(right) : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return (
    <div className="revision-fields">
      {[...keys].map((key) => (
        <section
          key={key}
          className={right && a[key] !== b[key] ? 'changed' : ''}
        >
          <strong>{labels[key] ?? key}</strong>
          <div>
            <pre>{String(a[key] ?? 'Нет')}</pre>
            {right && <pre>{String(b[key] ?? 'Нет')}</pre>}
          </div>
        </section>
      ))}
    </div>
  );
}
/** @param {string} value */
function segment(value) {
  if (!value || value === '.' || value === '..') {
    throw new Error('Неверный идентификатор.');
  }
  return encodeURIComponent(value);
}
/** @param {{area:string,item:Item,refresh:()=>void,deny:()=>void}} props */
export function Management({ area, item, refresh, deny }) {
  const root = 'cms/' + area + '/' + segment(item.id);
  const trash = item.status === 'trashed';
  const scheduled = item.status === 'scheduled';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [list, setList] = useState(/** @type {Summary[]} */ ([]));
  const [next, setNext] = useState(/** @type {number|null} */ (1));
  const [pair, setPair] = useState(/** @type {Version[]} */ ([]));
  /** @param {()=>Promise<void>} operation */
  async function run(operation) {
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (reason) {
      if (reason instanceof AuthError && [401, 403].includes(reason.status)) {
        deny();
        return;
      }
      setError(
        reason instanceof Error
          ? reason.message
          : 'Не удалось выполнить запрос.',
      );
    } finally {
      setBusy(false);
    }
  }
  /** @param {string} suffix @param {string} method @param {string} question */
  function change(suffix, method, question) {
    if (!window.confirm(question)) {
      return;
    }
    void run(async () => {
      const headers = {
        'If-Match': JSON.stringify(String(item.editVersion)),
        'X-CSRF-Token': await auth.getCsrfToken(),
        'Content-Type': 'application/json',
      };
      const permanent = suffix === '/permanent-delete';
      let body;
      if (permanent) {
        body = JSON.stringify({ confirm: true });
      }
      if (method === 'PATCH') {
        body = JSON.stringify({ enabled: !item.commentsEnabled });
      }
      await request(
        root + suffix,
        {
          method,
          headers,
          body,
        },
        permanent ? 204 : 200,
      );
      refresh();
    });
  }
  function more() {
    void run(async () => {
      const result = await (
        await request(root + '/revisions?pageSize=20&page=' + next, {})
      ).json();
      if (!Array.isArray(result.items) || result.page !== next) {
        throw new Error('Ошибка истории.');
      }
      // SQL API отдаёт элементы в обёртке revision, OpenAPI описывает плоский список.
      const rows = result.items.map(
        /** @param {Summary|{revision:Summary}} entry */ (entry) => {
          const row = 'revision' in entry ? entry.revision : entry;
          if (
            typeof row.id !== 'string' ||
            !row.id ||
            !Number.isFinite(Date.parse(row.createdAt))
          ) {
            throw new Error('Некорректная запись истории.');
          }
          return row;
        },
      );
      if (
        result.nextPage !== null &&
        (!Number.isInteger(result.nextPage) || result.nextPage <= result.page)
      ) {
        throw new Error('Ошибка нумерации страниц.');
      }
      setList([...list, ...rows]);
      setNext(result.nextPage);
    });
  }
  /** @param {string} id @param {number} index */
  function select(id, index) {
    if (!id) {
      setPair(pair.slice(0, index));
      return;
    }
    void run(async () => {
      const version = await (
        await request(root + '/revisions/' + segment(id), {})
      ).json();
      if (version.revision?.id !== id || !version.content) {
        throw new Error('Ошибка редакции.');
      }
      const copy = [...pair];
      copy[index] = version;
      setPair(copy);
    });
  }
  return (
    <details className="management">
      <summary>{trash ? 'Действия в корзине' : 'Управление и история'}</summary>
      <fieldset disabled={busy}>
        {trash ? (
          <>
            <button
              onClick={() =>
                change(
                  '/restore',
                  'POST',
                  'Вернуть материал в черновики без публикации и расписания?',
                )
              }
            >
              Восстановить в черновики
            </button>
            <button
              onClick={() =>
                change(
                  '/permanent-delete',
                  'POST',
                  'Удалить материал навсегда вместе с историей, комментариями и реакциями? Отменить удаление нельзя.',
                )
              }
            >
              Удалить навсегда
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() =>
                change(
                  '',
                  'DELETE',
                  'Переместить материал в корзину? Публикация и расписание будут сняты. Обсуждение сохранится.',
                )
              }
            >
              В корзину
            </button>
            {!scheduled && (
              <button
                onClick={() =>
                  change(
                    '/comments-settings',
                    'PATCH',
                    'Изменить приём новых комментариев? Старые останутся доступны читателям.',
                  )
                }
              >
                {item.commentsEnabled ? 'Закрыть' : 'Открыть'} комментарии
              </button>
            )}
            {next && (
              <button onClick={more}>
                {list.length ? 'Ещё редакции' : 'История редакций'}
              </button>
            )}
            {!next && !list.length && <p>Пока нет опубликованных редакций.</p>}
            {list.length > 0 && (
              <div className="revision-select">
                {[0, 1].map((index) => (
                  <label key={index}>
                    {index ? 'Сравнить с' : 'Редакция'}
                    <select
                      disabled={index === 1 && !pair[0]}
                      value={pair[index]?.revision.id ?? ''}
                      onChange={(event) => select(event.target.value, index)}
                    >
                      <option value="">Выберите редакцию</option>
                      {list.map((row) => (
                        <option
                          key={row.id}
                          value={row.id}
                        >
                          {new Date(row.createdAt).toLocaleString('ru-RU')} ·{' '}
                          {row.changedBy} · {row.id}
                          {row.isRestore ? ' · восстановлена' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {pair[0] && (
              <>
                <Comparison
                  left={pair[0]}
                  right={pair[1]}
                />
                <button
                  onClick={() =>
                    change(
                      '/revisions/' + segment(pair[0].revision.id) + '/restore',
                      'POST',
                      item.draft
                        ? 'Заменить текущий черновик выбранной редакцией? Публичная версия сохранится.'
                        : 'Создать черновик из выбранной редакции?',
                    )
                  }
                >
                  Восстановить первую выбранную редакцию
                </button>
              </>
            )}
          </>
        )}
      </fieldset>
      {busy && <p role="status">Загрузка…</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={refresh}>Обновить список</button>
        </p>
      )}
    </details>
  );
}
