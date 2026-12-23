// Модуль usePressKit.js — операции раздела model.
import { useQuery } from '@tanstack/react-query';
import { getPressKit } from '../api/pressKit.js';

// usePressKit — управляет состоянием Press Kit.
// Вход: нет параметров.
// Результат: результат операции usePressKit.
export function usePressKit() {
  return useQuery({
    queryKey: ['presskit'],
    // queryFn — загружает данные для кеша запроса.
    // Вход: { signal } — поля параметров компонента или запроса.
    // Результат: результат операции queryFn.
    queryFn: ({ signal }) => {
      return getPressKit(signal);
    },
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    networkMode: 'always',
  });
}
