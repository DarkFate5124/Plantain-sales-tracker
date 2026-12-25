import {useState} from 'react';
export async function api(path: string, body?: object) {
  const res = await fetch(
    path,
    body ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)} : undefined,
  );
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), {status: res.status});
  return data;
}
type Pending = {action: string; body: object};
// An unconfirmed save is kept and resent exactly, with the same ID, so it can't be recorded twice.
export function useSave(key: string, done: () => void) {
  const [pending, setPending] = useState<Pending | null>(() => JSON.parse(localStorage.getItem(key) ?? 'null'));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const clear = () => {
    localStorage.removeItem(key);
    setPending(null);
  };
  async function send(p: Pending) {
    setBusy(true);
    setMessage('');
    setPending(p);
    localStorage.setItem(key, JSON.stringify(p));
    try {
      await api(`/api/${p.action}`, p.body);
      clear();
      setMessage('Saved');
      dispatchEvent(new Event('saved'));
      done();
    } catch (e: any) {
      if (e.status === 400) {
        clear();
        setMessage(e.message);
      } else
        setMessage(
          e.status === 401 ? 'Sign in again, then try again.' : 'Not confirmed. Check the internet and try again.',
        );
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    waiting: !!pending,
    message,
    save: (action: string, body: object) => send({action, body: {...body, request_id: crypto.randomUUID()}}),
    retry: () => pending && send(pending),
  };
}
export function Status({s}: {s: ReturnType<typeof useSave>}) {
  return (
    <div role="status" className="space-y-2">
      <p>{s.message}</p>
      {s.waiting && !s.busy && (
        <button type="button" className="btn" onClick={s.retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export const cedis = (n: unknown) => `GH₵${Number(n).toFixed(2)}`;
