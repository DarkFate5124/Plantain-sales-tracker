import {cedis} from './api';
import {useLoad} from './useLoad';
export const day = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
export function List({title, rows}: {title: string; rows: [string, string, string, string?][]}) {
  return (
    <section className="card">
      <h2 className="mb-2 font-extrabold">{title}</h2>
      {rows.map(([key, main, value, note]) => (
        <div key={key} className="flex justify-between gap-3 border-t border-[#E8ECE7] py-3 text-sm">
          <span>
            {main}
            {note && <small className="block text-[#78847C]">{note}</small>}
          </span>
          <b className="whitespace-nowrap">{value}</b>
        </div>
      ))}
      {!rows.length && <p className="text-sm text-[#78847C]">Nothing recorded yet.</p>}
    </section>
  );
}
export function Inventory() {
  const {data} = useLoad('stock', 'products');
  if (!data) return <div className="card h-32 animate-pulse" />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {data.stock.map(s => {
        const p = data.products.find(x => x.id === s.product_id);
        return (
          <section key={s.product_id} className="card">
            <h2 className="font-extrabold">{s.name} plantain chips</h2>
            <p className="my-2 text-3xl font-extrabold">
              {s.available} <span className="text-sm font-semibold">packs to sell</span>
            </p>
            <span
              className={`rounded px-2 py-1 text-xs font-bold ${s.available <= 10 ? 'bg-red-50 text-red-700' : 'bg-[#eef4e3] text-[#174B35]'}`}
            >
              {s.available <= 0 ? 'Out of stock' : s.available <= 10 ? 'Low stock' : 'In stock'}
            </span>
            <p className="mt-3 text-sm">
              {s.physical} in shop, {s.reserved} kept for orders
            </p>
            <p className="text-sm">
              Cost {cedis(p?.current_purchase_price)}, sells {cedis(p?.selling_price)}
            </p>
          </section>
        );
      })}
    </div>
  );
}
export function History({kind}: {kind: 'purchases' | 'suppliers' | 'payments' | 'orders'}) {
  const {data} = useLoad(
    'purchase_balances',
    'supplier_history',
    'customer_history',
    'customers',
    'order_lines',
    'products',
  );
  if (!data) return <div className="card h-32 animate-pulse" />;
  const name = (list: string, id: string) => data[list].find(x => x.id === id)?.name ?? '';
  const newest = (rows: any[], k: string) => [...rows].sort((a, b) => b[k].localeCompare(a[k]));
  if (kind === 'purchases')
    return (
      <List
        title="Purchase records"
        rows={newest(data.purchase_balances, 'purchase_date').map(p => [
          p.purchase_id,
          p.kind === 'opening_debt' ? 'Starting debt' : day(p.purchase_date),
          cedis(p.total_amount),
          Number(p.balance) > 0 ? `Owing ${cedis(p.balance)}` : 'Paid',
        ])}
      />
    );
  if (kind === 'suppliers')
    return (
      <List
        title="Supplier history"
        rows={newest(data.supplier_history, 'happened').map(h => [
          h.id,
          h.kind === 'payment' ? 'Payment' : h.kind === 'purchase' ? 'Purchase' : 'Starting debt',
          cedis(h.amount),
          day(h.happened),
        ])}
      />
    );
  if (kind === 'orders')
    return (
      <List
        title="Past orders"
        rows={newest(
          data.order_lines.filter(o => o.status !== 'open'),
          'order_date',
        ).map(o => [
          o.order_item_id,
          `${name('customers', o.customer_id)}, ${name('products', o.product_id)}`,
          `${o.collected}/${o.quantity} collected`,
          `${o.status}, ${day(o.order_date)}`,
        ])}
      />
    );
  return (
    <>
      <List
        title="Customer payments"
        rows={newest(
          data.customer_history.filter(h => h.kind === 'payment'),
          'happened',
        ).map(h => [h.id, name('customers', h.customer_id), cedis(h.amount), day(h.happened)])}
      />
      <List
        title="Supplier payments"
        rows={newest(
          data.supplier_history.filter(h => h.kind === 'payment'),
          'happened',
        ).map(h => [h.id, 'Supplier', cedis(h.amount), day(h.happened)])}
      />
    </>
  );
}
