// Модуль usePublication.js — запрашивает выбранную публикацию и отслеживает состояние загрузки.
import { useRef } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';
// usePublication — запрашивает выбранную публикацию и отслеживает состояние загрузки.
// Вход: get — Get; publish — Publish; matches — Matches.
// Результат: объект с полями uncertain, verify, publish.
/** @template {{id:string,editVersion:number,published:unknown,draft:unknown,status:string}} T
 * @param {(id:string)=>Promise<{item:T,tag:string}>} get
 * @param {(record:{item:T,tag:string})=>Promise<{item:T,tag:string}>} publish
 * @param {(a:T,b:T)=>boolean} matches
 */
export function usePublication(get, publish, matches) {
  const uncertain = useRef(false);
  /** @typedef {{item:T,tag:string}} Current */
  return {
    uncertain,
    // verify — подтверждает переданные данные.
    // Вход: result — результат предыдущего шага.
    // Результат: Promise — без возвращаемого значения.
    /** @param {Current} result */
    async verify(result) {
      const latest = await get(result.item.id);
      if (latest.tag !== result.tag) {
        throw new AuthError(412, 'Версия записи изменилась.');
      }
      uncertain.current = false;
    },
    // publish — выпускает подготовленную редакцию.
    // Вход: result — результат предыдущего шага.
    // Результат: Promise — результат операции publish.
    /** @param {Current} result */
    async publish(result) {
      try {
        return await publish(result);
      } catch (reason) {
        if (
          reason instanceof ProfileAccessError ||
          (reason instanceof AuthError && reason.status < 500)
        ) {
          throw reason;
        }
        // Ответ мог потеряться после записи. Сначала сверяем версию и содержимое.
        uncertain.current = true;
        const latest = await get(result.item.id);
        if (latest.tag === result.tag) {
          uncertain.current = false;
          throw reason;
        }
        if (
          latest.item.editVersion !== result.item.editVersion + 1 ||
          latest.item.status !== 'published' ||
          !latest.item.published ||
          latest.item.draft ||
          !matches(latest.item, result.item)
        ) {
          throw new AuthError(412, 'Версия записи изменилась.');
        }
        uncertain.current = false;
        return latest;
      }
    },
  };
}
