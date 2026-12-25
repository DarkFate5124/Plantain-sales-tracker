import Fold from './Fold';
import {useEffect, useState} from 'react';
import {api, useSave, Status, cedis} from './api';
import {Panel, Num} from './Stock';
import {useLoad} from './useLoad';

const today = new Date().toISOString().slice(0, 10);

function Report() {
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [r, setR] = useState<any>();
  const [error, setError] = useState('');
  async function show() {
    try {
      setR(await api(`/api/report?from=${from}&to=${to}`));
      setError('');
    } catch {
      setR(undefined);
      setError('Could not load the report.');
    }
  }
  return (
    <details className="border-b border-green-900/20 py-3">
      <summary className="text-lg font-bold">Reports</summary>
      <div className="my-2 flex gap-2">
        <label>
          From
          <input
            type="date"
            className="field"
            value={from}
            onChange={e => {
              setFrom(e.target.value);
              setR(undefined);
            }}
          />
        </label>
        <label>
          To
          <input
            type="date"
            className="field"
            value={to}
            onChange={e => {
              setTo(e.target.value);
              setR(undefined);
            }}
          />
        </label>
      </div>
      <button className="btn" onClick={show}>
        Show report
      </button>
      <p>{error}</p>
      {r && (
        <button className="btn mt-3" onClick={() => window.print()}>
          Print or save PDF
        </button>
      )}
      {r && (
        <div className="print-area mt-3">
          <h2 className="font-bold">
            Plantain Manager report, {from} to {to}
          </h2>
          <p>
            Sales: <b>{cedis(r.revenue)}</b>
          </p>
          <p>Cost of chips sold: {cedis(r.cost)}</p>
          <p>
            Gross profit: <b>{cedis(r.gross_profit)}</b>
          </p>
          <p>Stock lost, less stock found: {cedis(r.stock_loss)}</p>
        </div>
      )}
    </details>
  );
}

function Entry({e, done}: {e: any; done: () => void}) {
  const s = useSave(`pending-void-${e.id}`, done);
  const [back, setBack] = useState('');
  const call: Record<string, [string, object]> = {
    sale: ['void_sale', {sale: e.id, money_back: back === 'yes'}],
    collection: ['void_collection', {sale: e.id}],
    payment: ['void_payment', {payment: e.id}],
    purchase: ['void_purchase', {purchase: e.id}],
    'supplier payment': ['void_supplier_payment', {payment: e.id}],
  };
  return (
    <Fold className="py-2 pl-3" waiting={s.waiting}>
      <summary>
        {new Date(e.happened).toLocaleDateString()} {e.type}, {e.who}, {cedis(e.amount)}
      </summary>
      {e.type === 'sale' && (
        <select
          aria-label="Was money given back?"
          className="field"
          value={back}
          onChange={x => setBack(x.target.value)}
        >
          <option value="">Was money given back?</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      )}
      <button
        className="btn mt-2"
        disabled={s.busy || s.waiting || (e.type === 'sale' && !back)}
        onClick={() =>
          window.confirm(`Cancel this ${e.type} of ${cedis(e.amount)}? This cannot be undone.`) &&
          s.save(...call[e.type])
        }
      >
        Cancel this {e.type}
      </button>
      <Status s={s} />
    </Fold>
  );
}

export default function More({part, signOut}: {part: 'payments' | 'reports' | 'settings'; signOut: () => void}) {
  const {data, error, round, done} = useLoad('products', 'recent_entries');
  const price = useSave('pending-price', done);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!data) return <p>{error || 'Loading…'}</p>;
  return (
    <div>
      {part === 'reports' && <Report />}
      {part === 'settings' && (
        <Panel
          open
          title="Selling price"
          s={price}
          round={round}
          button="Change price"
          submit={v => price.save('set_price', {product: v('product'), price: v('price')})}
        >
          <label className="block">
            Product
            <select className="field" name="product">
              {data.products.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}, now {cedis(p.selling_price)}
                </option>
              ))}
            </select>
          </label>
          <Num label="New price (GH₵)" name="price" step={0.01} />
        </Panel>
      )}
      {part === 'settings' && (
        <details className="card">
          <summary>Fix a mistake</summary>
          {data.recent_entries.map(e => (
            <Entry key={e.id} e={e} done={done} />
          ))}
        </details>
      )}
      {part === 'reports' && (
        <details className="card" open>
          <summary>Download records</summary>
          {[
            'sales',
            'sale_items',
            'customer_balances',
            'customer_payments',
            'purchases',
            'supplier_payments',
            'stock',
          ].map(t => (
            <a key={t} className="block py-2 underline" href={`/api/export?table=${t}`} download>
              {t.replace('_', ' ')}
            </a>
          ))}
        </details>
      )}
      {part === 'settings' && (
        <button className="btn mt-4" onClick={signOut}>
          Sign out
        </button>
      )}
    </div>
  );
}
