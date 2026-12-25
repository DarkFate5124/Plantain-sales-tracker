import Fold from './Fold';
import {FormEvent, ReactNode, useEffect, useState} from 'react';
import {api, useSave, Status, cedis} from './api';

export const Num = ({label, name, step = 1}: {label: string; name: string; step?: number}) => (
  <label className="block">
    {label}
    <input className="field" name={name} type="number" min={0} step={step} />
  </label>
);
export const Method = () => <input type="hidden" name="how" value="cash" />;

export function Panel({
  title,
  s,
  round,
  button,
  submit,
  children,
  open,
}: {
  open?: boolean;
  title: string;
  s: ReturnType<typeof useSave>;
  round: number;
  button: string;
  submit: (v: (k: string) => string) => void;
  children: ReactNode;
}) {
  function go(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit(k => String(f.get(k) ?? ''));
  }
  return (
    <Fold className="border-b border-green-900/20 py-3" start={open} waiting={s.waiting}>
      <summary className="cursor-pointer text-lg font-bold">{title}</summary>
      <form key={round} onSubmit={go} className="mt-3 space-y-3">
        <fieldset disabled={s.busy || s.waiting} className="space-y-3">
          {children}
          <button className="btn">{button}</button>
        </fieldset>
        <Status s={s} />
      </form>
    </Fold>
  );
}

export default function Stock({part}: {part: 'inventory' | 'purchases' | 'suppliers'}) {
  const [data, setData] = useState<{stock: any[]; suppliers: any[]; debts: any[]}>();
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const load = () =>
    Promise.all([api('/api/stock'), api('/api/suppliers'), api('/api/purchase_balances')]).then(
      ([stock, suppliers, debts]) => {
        setData({stock, suppliers, debts});
        setError('');
      },
      () => setError('Could not load. Open the page again to retry.'),
    );
  useEffect(() => {
    load();
  }, []);
  const done = () => {
    setRound(r => r + 1);
    load();
  };
  const buy = useSave('pending-purchase', done),
    pay = useSave('pending-supplier-payment', done),
    fix = useSave('pending-adjustment', done);
  const [problem, setProblem] = useState('');
  if (!data) return <p>{error || 'Loading…'}</p>;
  const supplier = data.suppliers[0]?.id;
  const owed = data.debts.reduce((t, d) => t + Number(d.balance), 0);

  return (
    <div>
      {part === 'suppliers' && (
        <p className="card">
          {data.suppliers[0]?.name}: you owe <b className={owed > 0 ? 'text-red-700' : ''}>{cedis(owed)}</b>
        </p>
      )}
      {part === 'purchases' && (
        <>
          <Panel
            open
            title="Buy chips"
            s={buy}
            round={round}
            button="Save purchase"
            submit={v => {
              const items = data.stock
                .filter(p => Number(v('q' + p.product_id)) > 0)
                .map(p => ({
                  product_id: p.product_id,
                  quantity: v('q' + p.product_id),
                  unit_cost: v('c' + p.product_id),
                }));
              if (!items.length || items.some(i => i.unit_cost === ''))
                return setProblem('Enter the packs and the cost per pack.');
              setProblem('');
              const paid = Number(v('paid'));
              buy.save(
                paid > 0 ? 'buy_with_deposit' : 'create_purchase',
                paid > 0 ? {supplier, items, paid, how: v('how')} : {supplier, items},
              );
            }}
          >
            {data.stock.map(p => (
              <div key={p.product_id} className="grid grid-cols-2 gap-2">
                <Num label={`${p.name} packs`} name={'q' + p.product_id} />
                <Num label="Cost per pack" name={'c' + p.product_id} step={0.01} />
              </div>
            ))}
            <Num label="Amount paid now (empty if none)" name="paid" step={0.01} />
            <Method />
            <p role="alert" className="text-red-700">
              {problem}
            </p>
          </Panel>
        </>
      )}
      {part === 'suppliers' && (owed > 0 || pay.waiting || pay.message) && (
        <Panel
          open
          title="Pay supplier"
          s={pay}
          round={round}
          button="Save payment"
          submit={v => pay.save('pay_supplier', {supplier, amt: v('amt'), how: v('how')})}
        >
          <Num label="Amount (GH₵)" name="amt" step={0.01} />
          <Method />
        </Panel>
      )}

      {part === 'inventory' && (
        <Panel
          title="Correct stock"
          s={fix}
          round={round}
          button="Save correction"
          submit={v =>
            fix.save('adjust_stock', {
              product: v('product'),
              change: Number(v('packs')) * Number(v('sign')),
              why: v('why'),
              cost: v('cost') || undefined,
            })
          }
        >
          <label className="block">
            Product
            <select className="field" name="product">
              {data.stock.map(p => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            What happened
            <select className="field" name="sign">
              <option value="-1">Remove packs (damaged or missing)</option>
              <option value="1">Add packs I found</option>
            </select>
          </label>
          <Num label="Number of packs" name="packs" />
          <label className="block">
            Reason
            <input className="field" name="why" required />
          </label>
          <Num label="Cost per pack (only when adding)" name="cost" step={0.01} />
        </Panel>
      )}
    </div>
  );
}
