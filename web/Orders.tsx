import {useSave, cedis} from './api';
import {Panel, Num, Method} from './Stock';
import {useLoad} from './useLoad';

function Order({
  lines,
  who,
  names,
  held,
  round,
  done,
}: {
  lines: any[];
  who: string;
  names: Record<string, string>;
  held: number;
  round: number;
  done: () => void;
}) {
  const id = lines[0].order_id;
  const collect = useSave(`pending-collect-${id}`, done),
    pay = useSave(`pending-orderpay-${id}`, done),
    cancel = useSave(`pending-cancel-${id}`, done);
  const due = lines.reduce((t, l) => t + l.reserved * Number(l.unit_price), 0) - held;
  return (
    <section className="my-3 rounded-lg border border-green-900/30 bg-white p-3">
      <h2 className="font-bold">
        {who}, waiting {lines[0].days_open} days
      </h2>
      {lines.map(l => (
        <p key={l.order_item_id}>
          {names[l.product_id]}: ordered {l.quantity}, collected {l.collected}, ready {l.reserved}, no stock yet{' '}
          {l.waiting}
        </p>
      ))}
      <p>Money paid and not yet used: {cedis(held)}</p>
      {(collect.waiting || lines.some(l => l.reserved > 0)) && (
        <Panel
          title="Collect packs"
          s={collect}
          round={round}
          button="Save collection"
          submit={v =>
            collect.save('collect_order', {
              ord: id,
              paid: Number(v('paid')),
              how: v('how'),
              items: lines
                .map(l => ({order_item_id: l.order_item_id, quantity: Number(v(l.order_item_id))}))
                .filter(i => i.quantity > 0),
            })
          }
        >
          {lines
            .filter(l => l.reserved > 0)
            .map(l => (
              <Num
                key={l.order_item_id}
                label={`${names[l.product_id]} packs taken now (ready: ${l.reserved})`}
                name={l.order_item_id}
              />
            ))}
          <p>
            If all ready packs are taken, still to pay: <b>{cedis(Math.max(due, 0))}</b>
          </p>
          <Num label="Amount paid now (empty if none)" name="paid" step={0.01} />
          <Method />
        </Panel>
      )}
      <Panel
        title="Add a deposit"
        s={pay}
        round={round}
        button="Save deposit"
        submit={v => pay.save('order_payment', {ord: id, amt: v('amt'), how: v('how')})}
      >
        <Num label="Amount (GH₵)" name="amt" step={0.01} />
        <Method />
      </Panel>
      <Panel
        title="Cancel order"
        s={cancel}
        round={round}
        button="Cancel this order"
        submit={v =>
          window.confirm(`Cancel ${who}'s order?`) &&
          cancel.save('cancel_order', {ord: id, money_back: v('back') === 'yes'})
        }
      >
        <label className="block">
          Unused money
          <select className="field" name="back" required defaultValue={held > 0 ? '' : 'no'}>
            {held > 0 ? (
              <>
                <option value="">Choose one</option>
                <option value="yes">Given back to customer</option>
                <option value="no">Kept for next purchase</option>
              </>
            ) : (
              <option value="no">No money to return</option>
            )}
          </select>
        </label>
      </Panel>
    </section>
  );
}
export default function Orders() {
  const {data, error, round, done} = useLoad('order_lines', 'order_deposits', 'customers', 'products');
  const add = useSave('pending-order', done);
  if (!data) return <p>{error || 'Loading…'}</p>;
  const names = Object.fromEntries(data.products.map(p => [p.id, p.name]));
  const open = data.order_lines
    .filter(l => l.status === 'open')
    .sort((a, b) => a.order_date.localeCompare(b.order_date));
  return (
    <>
      <Panel
        title="New order"
        s={add}
        round={round}
        button="Save order"
        submit={v =>
          add.save('create_order', {
            cus: v('cus'),
            deposit: Number(v('deposit')),
            how: v('how'),
            items: data.products.map(p => ({product_id: p.id, quantity: Number(v(p.id))})).filter(i => i.quantity > 0),
          })
        }
      >
        <label className="block">
          Customer
          <select className="field" name="cus" required>
            <option value="">Choose one</option>
            {data.customers.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {data.products.map(p => (
          <Num key={p.id} label={`${p.name} packs (${cedis(p.selling_price)} each)`} name={p.id} />
        ))}
        <Num label="Deposit (empty if none)" name="deposit" step={0.01} />
        <Method />
      </Panel>
      {[...new Set(open.map(l => l.order_id))].map(id => {
        const lines = open.filter(l => l.order_id === id);
        return (
          <Order
            key={id}
            lines={lines}
            names={names}
            round={round}
            done={done}
            who={data.customers.find(c => c.id === lines[0].customer_id)?.name ?? ''}
            held={Number(data.order_deposits.find(d => d.order_id === id)?.held ?? 0)}
          />
        );
      })}
      {!open.length && <p className="py-3">No open orders.</p>}
    </>
  );
}
