import {useEffect, useState} from 'react';
import {api} from './api';
// last loaded rows, shown at once on return and then refreshed
export const cache = new Map<string, any[]>();
export function useLoad(...names: string[]) {
  const [data, setData] = useState<Record<string, any[]> | undefined>(() =>
    names.every(n => cache.has(n)) ? Object.fromEntries(names.map(n => [n, cache.get(n)!])) : undefined,
  );
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const load = () =>
    Promise.all(names.map(n => api(`/api/${n}`))).then(
      rows => {
        names.forEach((n, i) => cache.set(n, rows[i]));
        setData(Object.fromEntries(names.map((n, i) => [n, rows[i]])));
        setError('');
      },
      () => setError('Could not load. Check the internet.'),
    );
  useEffect(() => {
    load();
  }, []);
  return {
    data,
    error,
    round,
    done: () => {
      setRound(r => r + 1);
      load();
    },
  };
}
