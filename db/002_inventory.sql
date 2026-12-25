create view batch_stock as select i.id, i.product_id, i.unit_cost, p.purchase_date, coalesce(sum(m.quantity_change),0)::int remaining
from purchase_items i join purchases p on p.id=i.purchase_id left join inventory_movements m on m.purchase_item_id=i.id group by i.id, p.purchase_date;

create view stock as select id product_id, name, physical, reserved, physical-reserved available, value from (
 select pr.id, pr.name,
 coalesce((select sum(remaining) from batch_stock b where b.product_id=pr.id),0)::int physical,
 coalesce((select sum(r.quantity) from order_reservations r join order_items o on o.id=r.order_item_id where o.product_id=pr.id and r.status='reserved'),0)::int reserved,
 coalesce((select sum(remaining*unit_cost) from batch_stock b where b.product_id=pr.id),0) value
 from products pr) x;

-- items: [{product_id, quantity, unit_cost}]
create function create_purchase(request_id uuid, supplier uuid, items jsonb, note text default null) returns void language plpgsql as $$
declare pur uuid; it uuid; r jsonb;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'Add at least one product'; end if;
 perform 1 from products order by id for update;
 insert into purchases(supplier_id,total_amount,notes) values(supplier,0,note) returning id into pur;
 for r in select * from jsonb_array_elements(items) loop
  insert into purchase_items(purchase_id,product_id,quantity,unit_cost) values(pur,(r->>'product_id')::uuid,(r->>'quantity')::int,(r->>'unit_cost')::numeric) returning id into it;
  insert into inventory_movements(product_id,purchase_item_id,movement_type,quantity_change) values((r->>'product_id')::uuid,it,'purchase',(r->>'quantity')::int);
  update products set current_purchase_price=(r->>'unit_cost')::numeric where id=(r->>'product_id')::uuid;
 end loop;
 update purchases set total_amount=(select sum(quantity*unit_cost) from purchase_items where purchase_id=pur) where id=pur;
end$$;

-- change < 0 removes damaged or missing packs (oldest first); change > 0 adds found packs
create function adjust_stock(request_id uuid, product uuid, change int, why text, cost numeric default null) returns void language plpgsql as $$
declare b record; left_over int; take int; pur uuid; it uuid;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 if coalesce(trim(why),'')='' then raise exception 'Give a reason'; end if;
 if change is null or change=0 then raise exception 'Enter the number of packs'; end if;
 perform 1 from products order by id for update;
 if change>0 then
  if cost is null then raise exception 'Enter the cost per pack'; end if;
  insert into purchases(supplier_id,kind,total_amount) select id,'stock_found',change*cost from suppliers limit 1 returning id into strict pur;
  insert into purchase_items(purchase_id,product_id,quantity,unit_cost) values(pur,product,change,cost) returning id into it;
  insert into inventory_movements(product_id,purchase_item_id,movement_type,quantity_change,reason) values(product,it,'adjustment',change,why);
  return;
 end if;
 left_over:=-change;
 if left_over>coalesce((select physical from stock where product_id=product),0) then raise exception 'Not enough stock'; end if;
 for b in select * from batch_stock where product_id=product and remaining>0 order by purchase_date,id loop
  take:=least(b.remaining,left_over);
  insert into inventory_movements(product_id,purchase_item_id,movement_type,quantity_change,reason) values(product,b.id,'adjustment',-take,why);
  left_over:=left_over-take; exit when left_over=0;
 end loop;
end$$;

-- cancel a wrongly entered purchase, only if nothing from it was used or paid
create function void_purchase(request_id uuid, purchase uuid) returns void language plpgsql as $$
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 perform 1 from purchases where id=purchase and kind='purchase' and voided_at is null for update;
 if not found then raise exception 'Purchase cannot be cancelled'; end if;
 if exists(select 1 from supplier_payments where purchase_id=purchase and voided_at is null)
  or exists(select 1 from inventory_movements m join purchase_items i on i.id=m.purchase_item_id where i.purchase_id=purchase and m.movement_type<>'purchase')
 then raise exception 'Some of this purchase is already used or paid'; end if;
 insert into inventory_movements(product_id,purchase_item_id,movement_type,quantity_change,reason) select product_id,id,'return',-quantity,'Cancelled purchase' from purchase_items where purchase_id=purchase;
 if exists(select 1 from stock where available<0) then raise exception 'These packs are reserved for orders'; end if;
 update purchases set voided_at=now() where id=purchase;
end$$;
