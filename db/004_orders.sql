create view order_lines as select o.id order_id, o.customer_id, o.status, o.order_date, current_date-o.order_date::date days_open,
 i.id order_item_id, i.product_id, i.quantity, i.collected_quantity collected, r.reserved,
 case when o.status='open' then i.quantity-i.collected_quantity-r.reserved else 0 end waiting
from orders o join order_items i on i.order_id=o.id
cross join lateral (select coalesce(sum(quantity),0)::int reserved from order_reservations where order_item_id=i.id and status='reserved') r;

create function unreserve(item uuid, n int) returns void language plpgsql as $$
declare r record; take int;
begin
 for r in select * from order_reservations where order_item_id=item and status='reserved' loop
  exit when n<=0; take:=least(n,r.quantity);
  if take=r.quantity then delete from order_reservations where id=r.id;
  else update order_reservations set quantity=quantity-take where id=r.id; end if;
  n:=n-take;
 end loop;
end$$;

-- take packs back from the newest orders if stock has dropped, then give free packs to the oldest
create function rebalance() returns void language plpgsql as $$
declare l record; free int; take int;
begin
 for l in select * from order_lines where reserved>0 order by order_date desc,order_item_id desc loop
  select -available into free from stock where product_id=l.product_id;
  if free>0 then perform unreserve(l.order_item_id,least(free,l.reserved)); end if;
 end loop;
 for l in select * from order_lines where waiting>0 order by order_date,order_item_id loop
  select available into free from stock where product_id=l.product_id;
  take:=least(free,l.waiting);
  if take>0 then insert into order_reservations(order_item_id,quantity) values(l.order_item_id,take); end if;
 end loop;
end$$;

create function on_stock_change() returns trigger language plpgsql as $$begin perform rebalance(); return null; end$$;
create trigger stock_changed after insert on inventory_movements for each row when (new.movement_type<>'sale') execute function on_stock_change();

create function order_payment(request_id uuid, ord uuid, amt numeric, how text) returns void language plpgsql as $$
declare cus uuid; pid uuid;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 select customer_id into strict cus from orders where id=ord and status='open';
 pid:=take_money(cus,amt,how);
 update customer_payments set order_id=ord where id=pid;
end$$;

-- items: [{product_id, quantity}]
create function create_order(request_id uuid, cus uuid, items jsonb, deposit numeric default 0, how text default null) returns void language plpgsql as $$
declare ord uuid; r jsonb;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'Add at least one product'; end if;
 insert into orders(customer_id) values(cus) returning id into ord;
 for r in select * from jsonb_array_elements(items) loop
  insert into order_items(order_id,product_id,quantity,unit_price) select ord,id,(r->>'quantity')::int,selling_price from products where id=(r->>'product_id')::uuid;
  if not found then raise exception 'Unknown product'; end if;
 end loop;
 if deposit>0 then perform order_payment(gen_random_uuid(),ord,deposit,how); end if;
 perform rebalance();
end$$;

-- items: [{order_item_id, quantity}]
create function collect_order(request_id uuid, ord uuid, items jsonb, paid numeric default 0, how text default null) returns void language plpgsql as $$
declare cus uuid; sid uuid; line uuid; r jsonb; l record; b record; p record; q int; left_over int; take int; cost numeric; total numeric:=0; due numeric; free numeric;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 select customer_id into strict cus from orders where id=ord and status='open';
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'Choose packs to collect'; end if;
 insert into sales(customer_id,order_id,total_amount) values(cus,ord,0) returning id into sid;
 for r in select * from jsonb_array_elements(items) loop
  select * into strict l from order_lines where order_item_id=(r->>'order_item_id')::uuid and order_id=ord;
  q:=(r->>'quantity')::int;
  if q is null or q<=0 or q>l.reserved then raise exception 'Only % packs are ready',l.reserved; end if;
  perform unreserve(l.order_item_id,q);
  insert into order_reservations(order_item_id,quantity,status) values(l.order_item_id,q,'fulfilled');
  insert into sale_items(sale_id,product_id,quantity,unit_price,cost_of_goods_sold) select sid,l.product_id,q,unit_price,0 from order_items where id=l.order_item_id returning id into line;
  left_over:=q; cost:=0;
  for b in select * from batch_stock where product_id=l.product_id and remaining>0 order by purchase_date,id loop
   take:=least(b.remaining,left_over);
   insert into inventory_movements(product_id,purchase_item_id,sale_item_id,movement_type,quantity_change) values(l.product_id,b.id,line,'sale',-take);
   cost:=cost+take*b.unit_cost; left_over:=left_over-take; exit when left_over=0;
  end loop;
  update sale_items set cost_of_goods_sold=cost where id=line;
  update order_items set collected_quantity=collected_quantity+q where id=l.order_item_id;
  total:=total+q*(select unit_price from order_items where id=l.order_item_id);
 end loop;
 update sales set total_amount=total where id=sid;
 due:=total;
 for p in select * from customer_payments where order_id=ord and voided_at is null order by payment_date,id loop
  free:=least(due,p.amount-coalesce((select sum(amount) from payment_allocations where payment_id=p.id),0));
  if free>0 then insert into payment_allocations values(p.id,sid,free); due:=due-free; end if;
 end loop;
 if paid>0 then
  if due>0 then insert into payment_allocations values(take_money(cus,paid,how),sid,least(paid,due));
  else perform take_money(cus,paid,how); end if;
 end if;
 if not exists(select 1 from order_items where order_id=ord and collected_quantity<quantity) then
  update orders set status='completed' where id=ord;
  update customer_payments set order_id=null where order_id=ord;
 end if;
 perform apply_credit(cus);
end$$;

-- money_back: refund the unused deposit; otherwise it stays as the customer's credit
create function cancel_order(request_id uuid, ord uuid, money_back boolean) returns void language plpgsql as $$
declare cus uuid; p record; used numeric;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 update orders set status='cancelled' where id=ord and status='open' returning customer_id into cus;
 if not found then raise exception 'This order is not open'; end if;
 update order_reservations set status='released' where status='reserved' and order_item_id in(select id from order_items where order_id=ord);
 for p in select * from customer_payments where order_id=ord and voided_at is null loop
  select coalesce(sum(amount),0) into used from payment_allocations where payment_id=p.id;
  if money_back and p.amount>used then
   insert into money_movements(account,amount,kind,source_id) values(p.method,used-p.amount,'refund',p.id);
   if used=0 then update customer_payments set voided_at=now() where id=p.id;
   else update customer_payments set amount=used where id=p.id; end if;
  end if;
 end loop;
 update customer_payments set order_id=null where order_id=ord;
 perform apply_credit(cus);
 perform rebalance();
end$$;
