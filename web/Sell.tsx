import {useEffect, useState} from 'react';
import {api, useSave, Status, cedis} from './api';
export default function Sell() {
  const [products, setProducts] = useState<any[]>([]);
  const [stock, setStock] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [cus, setCus] = useState('');
  const [paid, setPaid] = useState('');
  const how = 'cash';
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const load = () =>
    Promise.all([api('/api/products'), api('/api/stock'), api('/api/customers')]).then(
      ([p, s, c]) => {
        setProducts(p);
        setStock(s);
        setCustomers(c);
        setError('');
      },
      () => setError('Could not load. Check the internet.'),
    );
  useEffect(() => {
    load();
  }, []);
  const sale = useSave('pending-sale', () => {
    setQty({});
    setCus('');
    setPaid('');
    load();
  });
  const person = useSave('pending-customer', () => {
    setName('');
    load();
  });
  const total = products.reduce((t, p) => t + (qty[p.id] ?? 0) * Number(p.selling_price), 0);
  const amount = !cus || paid === '' ? total : Number(paid);
  const step =
    'h-12 w-12 shrink-0 rounded-full bg-[#eef4e3] text-2xl font-bold text-[#174B35] transition active:scale-90 disabled:opacity-40';
  return (
    <div className="space-y-4">
      <p>{error}</p>
      <fieldset disabled={sale.busy || sale.waiting} className="space-y-4">
        {products.map(p => {
          const n = qty[p.id] ?? 0,
            left = stock.find(s => s.product_id === p.id)?.available ?? 0;
          return (
            <div key={p.id} className="card flex items-center gap-2">
              <div className="flex-1">
                <b>{p.name}</b>
                <p className="text-sm">
                  {cedis(p.selling_price)}
                  <br />
                  {left} to sell
                </p>
              </div>
              <button
                type="button"
                aria-label={`Less ${p.name}`}
                className={step}
                disabled={n <= 0}
                onClick={() => setQty({...qty, [p.id]: n - 1})}
              >
                −
              </button>
              <input
                aria-label={`${p.name} packs`}
                inputMode="numeric"
                className="w-12 rounded-lg border p-2 text-center"
                value={n}
                onChange={e => setQty({...qty, [p.id]: Math.min(left, Number(e.target.value.replace(/\D/g, '')))})}
              />
              <button
                type="button"
                aria-label={`More ${p.name}`}
                className={step}
                disabled={n >= left}
                onClick={() => setQty({...qty, [p.id]: n + 1})}
              >
                +
              </button>
            </div>
          );
        })}
        <div className="sticky bottom-20 z-[5] flex items-center justify-between rounded-2xl bg-[#174B35] px-5 py-4 text-white shadow-lg md:bottom-4">
          <span>Total</span>
          <b className="text-3xl">{cedis(total)}</b>
        </div>
        <label className="block">
          Customer
          <select
            className="field"
            value={cus}
            onChange={e => {
              setCus(e.target.value);
              setPaid('');
            }}
          >
            <option value="">Walk-in (pays in full)</option>
            {customers.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {cus && (
          <label className="block">
            Amount paid now (enter 0 for credit)
            <input
              className="field"
              type="number"
              min={0}
              step="0.01"
              value={paid}
              placeholder={String(total)}
              onChange={e => setPaid(e.target.value)}
            />
          </label>
        )}
        <button
          className="btn"
          disabled={total <= 0}
          onClick={() =>
            sale.save('create_sale', {
              cus: cus || undefined,
              paid: amount,
              how,
              items: Object.entries(qty)
                .filter(([, q]) => q > 0)
                .map(([product_id, quantity]) => ({product_id, quantity})),
            })
          }
        >
          Save sale
        </button>
      </fieldset>
      <Status s={sale} />
      <div className="flex gap-2 border-t pt-4">
        <input
          aria-label="New customer name"
          placeholder="New customer’s name"
          className="field"
          value={name}
          onChange={e => setName(e.target.value)}
        />
        <button
          className="rounded border border-green-900 px-4"
          disabled={!name.trim() || person.busy || person.waiting}
          onClick={() => person.save('save_customer', {name})}
        >
          Add
        </button>
      </div>
      <Status s={person} />
    </div>
  );
}
