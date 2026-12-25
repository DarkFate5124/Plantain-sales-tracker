import {useState} from 'react';
import {cedis} from './api';
import {useLoad} from './useLoad';
import {List, day} from './Records';

export function StockHistory() {
  const {data} = useLoad('stock_history');
  if (!data) return <div className="card h-24 animate-pulse" />;
  return (
    <List
      title="Stock movements"
      rows={data.stock_history.map(m => [
        m.id,
        `${m.name}: ${m.reason ?? m.type}`,
        m.change > 0 ? `+${m.change}` : String(m.change),
        day(m.happened),
      ])}
    />
  );
}

export function Receipts() {
  const {data, error} = useLoad('receipt_lines');
  const [chosen, setChosen] = useState('');
  if (!data) return <p>{error || 'Loading…'}</p>;
  const lines = data.receipt_lines;
  const receipt = lines.filter(l => l.sale_id === chosen);
  const sale = receipt[0];
  const text =
    sale &&
    [
      `Plantain Manager receipt, ${day(sale.sale_date)}`,
      `Customer: ${sale.customer}`,
      ...receipt.map(l => `${l.name}: ${l.quantity} x ${cedis(l.unit_price)}`),
      `Total: ${cedis(sale.total_amount)}`,
      `Paid: ${cedis(sale.paid)}`,
      `Balance: ${cedis(sale.total_amount - sale.paid)}`,
    ].join('\n');
  return (
    <section className="card">
      <label className="block">
        Receipt for
        <select className="field" value={chosen} onChange={e => setChosen(e.target.value)}>
          <option value="">Choose a sale</option>
          {[...new Map(lines.map(l => [l.sale_id, l])).values()].map(l => (
            <option key={l.sale_id} value={l.sale_id}>
              {day(l.sale_date)}, {l.customer}, {cedis(l.total_amount)}
            </option>
          ))}
        </select>
      </label>
      {text && (
        <>
          <pre className="print-area my-3 whitespace-pre-wrap rounded bg-white p-3 text-sm">{text}</pre>
          <div className="flex gap-2">
            <button className="btn" onClick={() => window.print()}>
              Print or save PDF
            </button>
            {'share' in navigator && (
              <button className="btn" onClick={() => navigator.share({text}).catch(() => {})}>
                Share
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
