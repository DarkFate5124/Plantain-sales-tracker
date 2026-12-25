import Fold from './Fold';
import {useState} from 'react';
import {useSave, cedis} from './api';
import {Panel, Num, Method} from './Stock';
import {useLoad} from './useLoad';

function Customer({c, history, round, done}: {c: any; history: any[]; round: number; done: () => void}) {
  const pay = useSave(`pending-pay-${c.customer_id}`, done),
    refund = useSave(`pending-refund-${c.customer_id}`, done);
  return (
    <Fold className="border-b border-green-900/20 py-3" waiting={pay.waiting || refund.waiting}>
      <summary>
        <b>{c.name}</b> owes {cedis(c.owes)}
        {Number(c.credit) > 0 && `, you hold ${cedis(c.credit)}`}
      </summary>
      <div className="pl-3">
        <Panel
          title="Receive payment"
          s={pay}
          round={round}
          button="Save payment"
          submit={v => pay.save('record_payment', {cus: c.customer_id, amt: v('amt'), how: v('how')})}
        >
          <Num label="Amount (GH₵)" name="amt" step={0.01} />
          <Method />
        </Panel>
        {Number(c.credit) > 0 && (
          <Panel
            title="Refund saved money"
            s={refund}
            round={round}
            button="Save refund"
            submit={v => refund.save('refund_credit', {cus: c.customer_id, amt: v('amt'), how: v('how')})}
          >
            <Num label="Amount (GH₵)" name="amt" step={0.01} />
            <Method />
          </Panel>
        )}
        {history.map(h => (
          <p key={h.id} className="text-sm">
            {new Date(h.happened).toLocaleDateString()}:{' '}
            {h.kind === 'payment' ? 'paid' : h.kind === 'sale' ? 'bought' : 'old debt'} {cedis(h.amount)}
          </p>
        ))}
      </div>
    </Fold>
  );
}
export default function Customers() {
  const {data, error, round, done} = useLoad('customer_balances', 'customer_history');
  const [find, setFind] = useState('');
  if (!data) return <p>{error || 'Loading…'}</p>;
  if (!data.customer_balances.length) return <p>No customers yet. Add one on the Sell screen.</p>;
  return (
    <>
      <input
        type="search"
        aria-label="Search customers"
        placeholder="Search customers"
        className="field glass"
        value={find}
        onChange={e => setFind(e.target.value)}
      />
      {data.customer_balances
        .filter(c => c.name.toLowerCase().includes(find.toLowerCase()))
        .sort((a, b) => b.owes - a.owes)
        .map(c => (
          <Customer
            key={c.customer_id}
            c={c}
            round={round}
            done={done}
            history={data.customer_history
              .filter(h => h.customer_id === c.customer_id)
              .sort((a, b) => b.happened.localeCompare(a.happened))}
          />
        ))}
    </>
  );
}
