create or replace view order_lines as select o.id order_id, o.customer_id, o.status, o.order_date, current_date-o.order_date::date days_open,
 i.id order_item_id, i.product_id, i.quantity, i.collected_quantity collected, r.reserved,
 case when o.status='open' then i.quantity-i.collected_quantity-r.reserved else 0 end waiting, i.unit_price
from orders o join order_items i on i.order_id=o.id
cross join lateral (select coalesce(sum(quantity),0)::int reserved from order_reservations where order_item_id=i.id and status='reserved') r;
create view order_deposits as select p.order_id, sum(p.amount-coalesce((select sum(amount) from payment_allocations a where a.payment_id=p.id),0)) held
from customer_payments p where p.order_id is not null and p.voided_at is null group by p.order_id;
