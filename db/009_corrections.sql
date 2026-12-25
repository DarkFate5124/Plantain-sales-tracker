create function void_payment(request_id uuid, payment uuid) returns void language plpgsql as $$
declare p record;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 update customer_payments set voided_at=now() where id=payment and customer_id is not null and voided_at is null returning * into p;
 if not found then raise exception 'This payment cannot be cancelled'; end if;
 delete from payment_allocations where payment_id=payment;
 insert into money_movements(account,amount,kind,source_id) values(p.method,-p.amount,'reversal',p.id);
 perform apply_credit(p.customer_id);
end$$;

create view recent_entries as
 select s.id, s.sale_date happened, case when s.order_id is null then 'sale' else 'collection' end type, coalesce(c.name,'Walk-in') who, s.total_amount amount
  from sales s left join customers c on c.id=s.customer_id where s.kind='sale' and s.voided_at is null
 union all select p.id, p.payment_date, 'payment', c.name, p.amount from customer_payments p join customers c on c.id=p.customer_id where p.voided_at is null
 union all select id, purchase_date, 'purchase', 'Supplier', total_amount from purchases where kind='purchase' and voided_at is null
 union all select id, payment_date, 'supplier payment', 'Supplier', amount from supplier_payments where voided_at is null
 order by happened desc limit 40;
