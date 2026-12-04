import { useQuery } from '@tanstack/react-query';
import { getPressKit } from '../api/pressKit.js';

export function usePressKit() {
  const { data } = useQuery({
    queryKey: ['presskit'],
    queryFn: ({ signal }) => getPressKit(signal),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    networkMode: 'always',
  });
  return data ?? null;
}
