create view sale_balances as select s.id sale_id, s.customer_id, s.sale_date, s.total_amount,
 s.total_amount-coalesce((select sum(amount) from payment_allocations a where a.sale_id=s.id),0) balance
from sales s where s.voided_at is null;

create view customer_balances as select c.id customer_id, c.name,
 coalesce((select sum(balance) from sale_balances b where b.customer_id=c.id),0) owes,
 coalesce((select sum(p.amount-coalesce((select sum(amount) from payment_allocations a where a.payment_id=p.id),0))
  from customer_payments p where p.customer_id=c.id and p.voided_at is null),0) credit
from customers c;

-- use unspent money (not order deposits) on the oldest unpaid sales
create function apply_credit(cus uuid) returns void language plpgsql as $$
declare p record; s record; free numeric; take numeric;
begin
 for p in select * from customer_payments where customer_id=cus and order_id is null and voided_at is null order by payment_date,id loop
  free:=p.amount-coalesce((select sum(amount) from payment_allocations where payment_id=p.id),0);
  for s in select * from sale_balances where customer_id=cus and balance>0 order by sale_date,sale_id loop
   exit when free<=0;
   take:=least(free,s.balance);
   insert into payment_allocations values(p.id,s.sale_id,take) on conflict(payment_id,sale_id) do update set amount=payment_allocations.amount+excluded.amount;
   free:=free-take;
  end loop;
 end loop;
end$$;

create function take_money(cus uuid, amt numeric, how text) returns uuid language plpgsql as $$
declare pid uuid;
begin
 insert into customer_payments(customer_id,amount,method) values(cus,amt,how) returning id into pid;
 insert into money_movements(account,amount,kind,source_id) values(how,amt,'customer_payment',pid);
 return pid;
end$$;

-- items: [{product_id, quantity}]. The price always comes from products (no discounts).
create function create_sale(request_id uuid, items jsonb, cus uuid default null, paid numeric default 0, how text default null) returns void language plpgsql as $$
declare sid uuid; line uuid; r jsonb; pr products; q int; take int; left_over int; cost numeric; total numeric:=0; b record;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'Add at least one product'; end if;
 if paid is null or paid<0 then raise exception 'Enter the amount paid'; end if;
 insert into sales(customer_id,total_amount) values(cus,0) returning id into sid;
 for r in select * from jsonb_array_elements(items) loop
  select * into strict pr from products where id=(r->>'product_id')::uuid;
  q:=(r->>'quantity')::int;
  if q is null or q<=0 then raise exception 'Enter the number of packs'; end if;
  if q>(select available from stock where product_id=pr.id) then raise exception 'Not enough unreserved % stock',pr.name; end if;
  insert into sale_items(sale_id,product_id,quantity,unit_price,cost_of_goods_sold) values(sid,pr.id,q,pr.selling_price,0) returning id into line;
  left_over:=q; cost:=0;
  for b in select * from batch_stock where product_id=pr.id and remaining>0 order by purchase_date,id loop
   take:=least(b.remaining,left_over);
   insert into inventory_movements(product_id,purchase_item_id,sale_item_id,movement_type,quantity_change) values(pr.id,b.id,line,'sale',-take);
   cost:=cost+take*b.unit_cost; left_over:=left_over-take; exit when left_over=0;
  end loop;
  update sale_items set cost_of_goods_sold=cost where id=line;
  total:=total+q*pr.selling_price;
 end loop;
 update sales set total_amount=total where id=sid;
 if cus is null and paid<>total then raise exception 'A walk-in buyer must pay exactly %',total; end if;
 if paid>0 then insert into payment_allocations values(take_money(cus,paid,how),sid,least(paid,total)); end if;
 if cus is not null then perform apply_credit(cus); end if;
end$$;

create function record_payment(request_id uuid, cus uuid, amt numeric, how text) returns void language plpgsql as $$
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 if cus is null then raise exception 'Choose the customer'; end if;
 perform take_money(cus,amt,how);
 perform apply_credit(cus);
end$$;

-- money_back: reverse payments used only on this sale; otherwise they stay as the customer's credit
create function void_sale(request_id uuid, sale uuid, money_back boolean) returns void language plpgsql as $$
declare cus uuid; p record;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 update sales set voided_at=now() where id=sale and kind='sale' and order_id is null and voided_at is null returning customer_id into cus;
 if not found then raise exception 'This sale cannot be cancelled'; end if;
 insert into inventory_movements(product_id,purchase_item_id,sale_item_id,movement_type,quantity_change,reason)
  select m.product_id,m.purchase_item_id,m.sale_item_id,'return',-m.quantity_change,'Cancelled sale'
  from inventory_movements m join sale_items i on i.id=m.sale_item_id where i.sale_id=sale and m.movement_type='sale';
 if money_back or cus is null then
  for p in select c.* from customer_payments c join payment_allocations a on a.payment_id=c.id and a.sale_id=sale
   where c.voided_at is null and not exists(select 1 from payment_allocations x where x.payment_id=c.id and x.sale_id<>sale) loop
   update customer_payments set voided_at=now() where id=p.id;
   insert into money_movements(account,amount,kind,source_id) values(p.method,-p.amount,'reversal',p.id);
  end loop;
 end if;
 delete from payment_allocations where sale_id=sale;
 if cus is not null then perform apply_credit(cus); end if;
end$$;
