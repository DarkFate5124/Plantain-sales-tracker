import {PGlite} from '@electric-sql/pglite';
import fs from 'fs';
import assert from 'assert/strict';
import {randomUUID as id} from 'crypto';
const db = new PGlite();
for (const f of [
  '001_foundation',
  '002_inventory',
  '003_sales',
  '004_orders',
  '005_supplier_money',
  '006_reports',
  '007_basics',
  '008_order_screen',
  '009_corrections',
])
  await db.exec(fs.readFileSync(`db/${f}.sql`, 'utf8'));
const one = async (q, a) => (await db.query(q, a)).rows[0];
await db.query('select complete_setup($1,$2)', [
  id(),
  JSON.stringify({
    supplier: 'S',
    cash: 0,
    momo: 0,
    supplier_debt: 0,
    debts: [],
    products: [
      {name: 'Ripe', price: 70, qty: 0, cost: 50},
      {name: 'Unripe', price: 70, qty: 0, cost: 50},
    ],
  }),
]);
const s = (await one('select id from suppliers')).id,
  p = (await one("select id from products where name='Ripe'")).id;
const buy = (r, q, c) =>
  db.query('select create_purchase($1,$2,$3)', [r, s, JSON.stringify([{product_id: p, quantity: q, unit_cost: c}])]);
const stock = () => one('select physical, value::float from stock where product_id=$1', [p]);
const r = id();
await buy(r, 20, 50);
await buy(r, 20, 50);
await buy(id(), 20, 55);
assert.deepEqual(await stock(), {physical: 40, value: 2100});
await db.query("select adjust_stock($1,$2,-25,'damaged')", [id(), p]);
assert.deepEqual(await stock(), {physical: 15, value: 825});
await assert.rejects(db.query("select adjust_stock($1,$2,-16,'x')", [id(), p]));
await assert.rejects(buy(id(), 0, 50));
const first = (await one('select id from purchases order by purchase_date limit 1')).id;
await assert.rejects(db.query('select void_purchase($1,$2)', [id(), first]));
await buy(id(), 5, 60);
const last = (await one('select id from purchases order by purchase_date desc limit 1')).id;
await db.query('select void_purchase($1,$2)', [id(), last]);
assert.deepEqual(await stock(), {physical: 15, value: 825});
const ama = (await one("insert into customers(name) values('Ama') returning id")).id;
const sell = (r, q, c, paid) =>
  db.query('select create_sale($1,$2,$3,$4,$5)', [r, JSON.stringify([{product_id: p, quantity: q}]), c, paid, 'cash']);
const bal = () => one('select owes::float, credit::float from customer_balances where customer_id=$1', [ama]);
const cash = async () => (await one('select coalesce(sum(amount),0)::float n from money_movements')).n;
await assert.rejects(sell(id(), 2, null, 100));
await assert.rejects(sell(id(), 16, ama, 0));
assert.equal(await cash(), 0);
const k = id();
await sell(k, 10, ama, 200);
await sell(k, 10, ama, 200);
assert.deepEqual(await bal(), {owes: 500, credit: 0});
assert.equal((await one('select cost_of_goods_sold::float n from sale_items')).n, 550);
await db.query("select record_payment($1,$2,600,'momo')", [id(), ama]);
assert.deepEqual(await bal(), {owes: 0, credit: 100});
await sell(id(), 2, ama, 0);
assert.deepEqual(await bal(), {owes: 40, credit: 0});
assert.equal(await cash(), 800);
const w = id();
await sell(w, 1, null, 70);
const walk = (await one('select id from sales where customer_id is null')).id;
await db.query('select void_sale($1,$2,true)', [id(), walk]);
assert.equal(await cash(), 800);
assert.equal((await stock()).physical, 3);
// pre-orders: 3 packs in stock, Ama orders 10 and deposits 500
const order = (c, q, d) =>
  db.query('select create_order($1,$2,$3,$4,$5)', [id(), c, JSON.stringify([{product_id: p, quantity: q}]), d, 'cash']);
const line = c =>
  one('select order_id, order_item_id, status, reserved, waiting, collected from order_lines where customer_id=$1', [
    c,
  ]);
await db.query("select record_payment($1,$2,40,'cash')", [id(), ama]);
await order(ama, 10, 500);
let l = await line(ama);
assert.deepEqual([l.reserved, l.waiting], [3, 7]);
await assert.rejects(sell(id(), 1, null, 70));
await buy(id(), 20, 50);
l = await line(ama);
assert.deepEqual([l.reserved, l.waiting], [10, 0]);
const collect = (r, q) =>
  db.query('select collect_order($1,$2,$3)', [
    r,
    l.order_id,
    JSON.stringify([{order_item_id: l.order_item_id, quantity: q}]),
  ]);
const c1 = id();
await collect(c1, 6);
await collect(c1, 6);
assert.deepEqual(await bal(), {owes: 0, credit: 80});
l = await line(ama);
assert.deepEqual([l.collected, l.reserved], [6, 4]);
await assert.rejects(collect(id(), 5));
await collect(id(), 4);
assert.deepEqual(await bal(), {owes: 200, credit: 0});
assert.equal((await line(ama)).status, 'completed');
const kofi = (await one("insert into customers(name) values('Kofi') returning id")).id;
const before = await cash();
await order(kofi, 2, 100);
await db.query('select cancel_order($1,$2,true)', [id(), (await line(kofi)).order_id]);
assert.equal(await cash(), before);
assert.equal((await one('select reserved::int n from stock where product_id=$1', [p])).n, 0);
// supplier: 2000 of chips, 1000 deposit, then 500
const money = (w, a, n) => db.query('select record_money($1,$2,$3,$4)', [id(), w, a, n]);
const owed = async () => (await one('select coalesce(sum(balance),0)::float n from purchase_balances')).n;
await money('owner_in', 'cash', 5000);
const base = await owed(),
  start = await cash(),
  d = id(),
  items = JSON.stringify([{product_id: p, quantity: 40, unit_cost: 50}]);
for (let i = 0; i < 2; i++) await db.query("select buy_with_deposit($1,$2,$3,1000,'cash')", [d, s, items]);
assert.equal(await owed(), base + 1000);
assert.equal(await cash(), start - 1000);
const pay = (r, n) => db.query("select pay_supplier($1,$2,$3,'cash')", [r, s, n]);
const x = id();
await pay(x, 500);
await pay(x, 500);
assert.equal(await owed(), base + 500);
assert.equal(await cash(), start - 1500);
await assert.rejects(pay(id(), base + 501));
await assert.rejects(money('owner_out', 'momo', 999999));
const total = await cash();
await money('transfer', 'cash', 100);
assert.equal(await cash(), total);
const last_payment = (await one('select id from supplier_payments order by payment_date desc limit 1')).id;
await db.query('select void_supplier_payment($1,$2)', [id(), last_payment]);
assert.equal(await owed(), base + 1000);
// reports
const rep = async () => (await one('select report(current_date,current_date) r')).r;
const r0 = await rep(),
  v0 = (await stock()).value;
await sell(id(), 2, null, 140);
const r1 = await rep();
assert.equal(r1.revenue - r0.revenue, 140);
assert.equal(r1.cost - r0.cost, v0 - (await stock()).value);
assert.equal(r1.gross_profit, r1.revenue - r1.cost);
assert.ok((await one('select dashboard() d')).d.money.cash !== undefined);
// wrong collection, then cancel and refund
const c0 = await cash();
await order(kofi, 2, 100);
const o = await one("select order_id, order_item_id from order_lines where status='open' and customer_id=$1", [kofi]);
await db.query("select collect_order($1,$2,$3,40,'cash')", [
  id(),
  o.order_id,
  JSON.stringify([{order_item_id: o.order_item_id, quantity: 2}]),
]);
await db.query('select void_collection($1,$2)', [
  id(),
  (await one('select id from sales where order_id=$1', [o.order_id])).id,
]);
const back = await one('select reserved, collected from order_lines where order_id=$1', [o.order_id]);
assert.deepEqual([back.reserved, back.collected], [2, 0]);
await db.query('select cancel_order($1,$2,true)', [id(), o.order_id]);
assert.equal(await cash(), c0);
await db.query("select record_payment($1,$2,500,'cash')", [id(), kofi]);
await db.query("select refund_credit($1,$2,200,'cash')", [id(), kofi]);
assert.equal((await one('select credit::float n from customer_balances where customer_id=$1', [kofi])).n, 300);
await assert.rejects(db.query("select refund_credit($1,$2,301,'cash')", [id(), kofi]));
// cancel a wrong payment
const money1 = await cash(),
  credit = async () => (await one('select credit::float n from customer_balances where customer_id=$1', [kofi])).n;
await db.query("select record_payment($1,$2,70,'cash')", [id(), kofi]);
const wrong = (
  await one('select id from customer_payments where amount=70 and customer_id=$1 and voided_at is null', [kofi])
).id;
await db.query('select void_payment($1,$2)', [id(), wrong]);
assert.equal(await cash(), money1);
assert.equal(await credit(), 300);
assert.ok((await db.query('select * from recent_entries')).rows.length > 0);
console.log('Database tests passed');
