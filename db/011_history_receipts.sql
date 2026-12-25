create view stock_history as select m.id, m.created_at happened, p.name, m.movement_type type, m.quantity_change change, m.reason
from inventory_movements m join products p on p.id=m.product_id order by m.created_at desc limit 100;
create view receipt_lines as select i.id, s.id sale_id, s.sale_date, coalesce(c.name,'Walk-in') customer, p.name, i.quantity, i.unit_price,
 s.total_amount, coalesce((select sum(amount) from payment_allocations a where a.sale_id=s.id),0) paid
from sales s join sale_items i on i.sale_id=s.id join products p on p.id=i.product_id left join customers c on c.id=s.customer_id
where s.voided_at is null order by s.sale_date desc limit 200;
