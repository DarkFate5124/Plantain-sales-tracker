import {FormEvent, useState} from 'react';
import {useSave, Status} from './api';
function Field({label, name, type = 'number'}: {label: string; name: string; type?: string}) {
  return (
    <label className="block">
      {label}
      <input className="field" name={name} type={type} required min={0} step={name.startsWith('qty') ? 1 : 0.01} />
    </label>
  );
}
export default function Setup({done}: {done: () => void}) {
  const s = useSave('pending-setup', done);
  const [debts, setDebts] = useState(0);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      v = (k: string) => String(f.get(k) ?? '');
    s.save('complete_setup', {
      p: {
        supplier: v('supplier'),
        cash: '0',
        momo: '0',
        supplier_debt: v('owed'),
        products: ['Ripe', 'Unripe'].map(n => ({
          name: n,
          price: v('price' + n),
          qty: v('qty' + n),
          cost: v('cost' + n),
        })),
        debts: Array.from({length: debts}, (_, i) => ({name: v('dn' + i), amount: v('da' + i)})),
      },
    });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <p>Enter what you have today. You can save this only once.</p>
      <fieldset disabled={s.busy || s.waiting} className="space-y-4">
        <Field label="Supplier’s name" name="supplier" type="text" />
        {['Ripe', 'Unripe'].map(n => (
          <div key={n} className="space-y-2 border-t-4 border-yellow-400 pt-2">
            <h2 className="font-bold">{n} chips</h2>
            <Field label="Selling price per pack (GH₵)" name={'price' + n} />
            <Field label="Packs you have now" name={'qty' + n} />
            <Field label="Cost per pack (GH₵)" name={'cost' + n} />
          </div>
        ))}
        <Field label="You owe your supplier (GH₵)" name="owed" />
        {Array.from({length: debts}, (_, i) => (
          <div key={i} className="flex gap-2">
            <Field label="Customer" name={'dn' + i} type="text" />
            <Field label="Owes (GH₵)" name={'da' + i} />
          </div>
        ))}
        <button type="button" className="underline" onClick={() => setDebts(debts + 1)}>
          Add a customer who owes you
        </button>
        <button className="btn">Save starting balances</button>
      </fieldset>
      <Status s={s} />
    </form>
  );
}
