import {useEffect, useState} from 'react';
import {TrendingUp, Users, Truck, Package} from 'lucide-react';
import {api, cedis} from './api';
import {List, day} from './Records';
import {cache} from './useLoad';

export default function Home({go}: {go: (v: string) => void}) {
  const [d, setD] = useState<any>(() => cache.get('home'));
  const [error, setError] = useState('');
  useEffect(() => {
    const days = Array.from({length: 7}, (_, i) => new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10));
    Promise.all([
      api('/api/dashboard'),
      api('/api/recent_entries'),
      Promise.all(days.map(x => api(`/api/report?from=${x}&to=${x}`))),
    ]).then(
      ([dash, recent, week]) => {
        const next: any = {
          ...dash,
          recent,
          week: week.map((w: any, i: number) => ({date: days[i], value: Number(w.revenue)})),
        };
        cache.set('home', next as any);
        setD(next);
      },
      () => setError('Could not load. Open Dashboard to try again.'),
    );
  }, []);
  if (!d)
    return error ? (
      <p className="card">{error}</p>
    ) : (
      <div className="grid gap-3 sm:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div key={i} className="card h-24 animate-pulse" />
        ))}
      </div>
    );
  const cards = [
    ['Profit today', cedis(d.today.gross_profit), TrendingUp],
    ['Customers owe you', cedis(d.customers_owe), Users],
    ['You owe supplier', cedis(d.owed_to_supplier), Truck],
    ['Packs needed for orders', d.packs_waiting, Package],
  ] as const;
  const top = Math.max(1, ...d.week.map((w: any) => w.value));
  const recent = (types: string[]) =>
    d.recent
      .filter((r: any) => types.includes(r.type))
      .slice(0, 5)
      .map((r: any) => [r.id, r.who, cedis(r.amount), day(r.happened)]);
  const alerts: [string, string][] = d.stock
    .filter((p: any) => p.available <= 10)
    .map((p: any) => ['inventory', `${p.name} is low: ${p.available} packs to sell`]);
  if (d.packs_waiting > 0) alerts.push(['orders', `${d.packs_waiting} packs are needed for waiting orders`]);
  return (
    <>
      {alerts.length > 0 && (
        <section className="card mt-0 border-l-4" aria-label="Needs attention">
          <h2 className="font-extrabold">Needs attention</h2>
          {alerts.map(([page, message]) => (
            <button key={message} className="block w-full text-left text-sm" onClick={() => go(page)}>
              {message} →
            </button>
          ))}
        </section>
      )}
      <section className="rounded-2xl bg-gradient-to-br from-[#174B35] to-[#245c41] p-6 shadow-lg text-white">
        <p className="text-sm text-[#A7C957]">Sales today</p>
        <p className="text-4xl font-extrabold">{cedis(d.today.revenue)}</p>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:flex">
          {[
            ['sales', 'New sale'],
            ['orders', 'New order'],
            ['purchases', 'Buy chips'],
          ].map(([v, t]) => (
            <button
              key={v}
              onClick={() => go(v)}
              className="rounded-md bg-[#A7C957] px-2 py-2 text-sm font-bold sm:px-4 text-[#174B35] hover:brightness-105"
            >
              {t}
            </button>
          ))}
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value, Icon]) => (
          <div key={label} className="card my-0 mt-3 transition hover:shadow-md">
            <Icon size={20} className="text-[#3B7650]" />
            <p className="mt-2 text-sm text-[#78847C]">{label}</p>
            <p className="break-words text-xl font-extrabold">{value}</p>
          </div>
        ))}
      </div>
      <section className="card">
        <h2 className="font-extrabold">Sales, last 7 days</h2>
        {d.week.every((w: any) => !w.value) ? (
          <p className="py-6 text-center text-sm text-[#78847C]">
            No sales yet this week. Your chart starts with the first sale.
          </p>
        ) : (
          <div className="mt-4 flex h-40 items-end gap-2">
            {d.week.map((w: any) => (
              <div
                key={w.date}
                title={`${day(w.date)}: ${cedis(w.value)}`}
                className="flex h-full flex-1 flex-col justify-end text-center"
              >
                <span className="text-[10px]">{w.value ? Math.round(w.value) : ''}</span>
                <div className="rounded-t bg-[#3B7650]" style={{height: `${(w.value / top) * 80}%`}} />
                <span className="text-xs text-[#78847C]">
                  {new Date(w.date).toLocaleDateString('en-GB', {weekday: 'short'})}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="card">
        {d.stock.map((p: any) => (
          <p key={p.product_id} className="flex justify-between py-1">
            <b>{p.name}</b>
            <span className={p.available <= 10 ? 'text-red-700' : ''}>
              {p.available} to sell{p.available <= 10 && ' (low)'}
            </span>
          </p>
        ))}
      </section>
      <div className="grid gap-x-3 lg:grid-cols-2">
        <List title="Recent sales" rows={recent(['sale', 'collection'])} />
        <List title="Recent purchases" rows={recent(['purchase'])} />
      </div>
    </>
  );
}
