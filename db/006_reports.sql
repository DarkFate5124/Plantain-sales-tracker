create view customer_history as
 select customer_id, sale_date happened, kind, id, total_amount amount from sales where customer_id is not null and voided_at is null
 union all select customer_id, payment_date, 'payment', id, amount from customer_payments where customer_id is not null and voided_at is null;
create view supplier_history as
 select supplier_id, purchase_date happened, kind, id, total_amount amount from purchases where voided_at is null and kind in('purchase','opening_debt')
 union all select supplier_id, payment_date, 'payment', id, amount from supplier_payments where voided_at is null;

create function report(d1 date, d2 date) returns jsonb language sql stable as $$
with s as (select coalesce(sum(i.quantity*i.unit_price),0) revenue, coalesce(sum(i.cost_of_goods_sold),0) cost
  from sale_items i join sales s on s.id=i.sale_id where s.voided_at is null and s.sale_date::date between d1 and d2),
 loss as (select coalesce(-sum(m.quantity_change*i.unit_cost),0) v from inventory_movements m join purchase_items i on i.id=m.purchase_item_id
  where m.movement_type='adjustment' and m.created_at::date between d1 and d2),
 money as (select coalesce(jsonb_agg(x),'[]') v from (select account, kind, sum(amount) total from money_movements where created_at::date between d1 and d2 group by account,kind order by account,kind) x)
select jsonb_build_object('revenue',s.revenue,'cost',s.cost,'gross_profit',s.revenue-s.cost,'stock_loss',loss.v,'money',money.v) from s,loss,money
$$;

create function dashboard() returns jsonb language sql stable as $$
select jsonb_build_object('today',report(current_date,current_date),
 'money',(select jsonb_object_agg(account,balance) from money_balances),
 'stock',(select jsonb_agg(stock) from stock),
 'customers_owe',(select coalesce(sum(owes),0) from customer_balances),
 'customer_credit',(select coalesce(sum(credit),0) from customer_balances),
 'owed_to_supplier',(select coalesce(sum(balance),0) from purchase_balances),
 'packs_waiting',(select coalesce(sum(waiting),0) from order_lines))
$$;

-- undo a wrong collection: packs go back to the order, money goes back to being its deposit
create function void_collection(request_id uuid, sale uuid) returns void language plpgsql as $$
declare ord uuid; cus uuid; paid uuid[];
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 update sales set voided_at=now() where id=sale and order_id is not null and voided_at is null returning order_id,customer_id into ord,cus;
 if not found then raise exception 'This collection cannot be cancelled'; end if;
 update order_items o set collected_quantity=collected_quantity-x.q from (select product_id,sum(quantity) q from sale_items where sale_id=sale group by product_id) x
  where o.id=(select id from order_items where order_id=ord and product_id=x.product_id and collected_quantity>=x.q limit 1);
 update orders set status='open' where id=ord and status='completed';
 select array_agg(payment_id) into paid from payment_allocations where sale_id=sale;
 delete from payment_allocations where sale_id=sale;
 update customer_payments p set order_id=ord where p.id=any(paid) and exists(select 1 from orders where id=ord and status='open')
  and not exists(select 1 from payment_allocations a where a.payment_id=p.id);
 insert into inventory_movements(product_id,purchase_item_id,sale_item_id,movement_type,quantity_change,reason)
  select m.product_id,m.purchase_item_id,m.sale_item_id,'return',-m.quantity_change,'Cancelled collection'
  from inventory_movements m join sale_items i on i.id=m.sale_item_id where i.sale_id=sale and m.movement_type='sale';
 perform apply_credit(cus);
end$$;

create function refund_credit(request_id uuid, cus uuid, amt numeric, how text) returns void language plpgsql as $$
declare p record; left_over numeric:=amt; take numeric; used numeric;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 perform need_money(how,amt);
 for p in select * from customer_payments where customer_id=cus and order_id is null and voided_at is null order by payment_date loop
  select coalesce(sum(amount),0) into used from payment_allocations where payment_id=p.id;
  take:=least(left_over,p.amount-used);
  if take<=0 then continue; end if;
  if take=p.amount then update customer_payments set voided_at=now() where id=p.id;
  else update customer_payments set amount=amount-take where id=p.id; end if;
  left_over:=left_over-take; exit when left_over=0;
 end loop;
 if left_over>0 then raise exception 'That is more than the saved credit'; end if;
 insert into money_movements(account,amount,kind,source_id) values(how,-amt,'refund',cus);
end$$;
