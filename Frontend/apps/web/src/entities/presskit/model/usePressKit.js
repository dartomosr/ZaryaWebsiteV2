import { useQuery } from '@tanstack/react-query';
import { getPressKit } from '../api/pressKit.js';

export function usePressKit() {
  return useQuery({
    queryKey: ['presskit'],
    queryFn: ({ signal }) => {
      return getPressKit(signal);
    },
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    networkMode: 'always',
  });
}
