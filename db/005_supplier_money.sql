create view purchase_balances as select p.id purchase_id, p.supplier_id, p.purchase_date, p.kind, p.total_amount,
 p.total_amount-coalesce((select sum(amount) from supplier_payments s where s.purchase_id=p.id and s.voided_at is null),0) balance
from purchases p where p.voided_at is null and p.kind in('purchase','opening_debt');
create view money_balances as select a.account, coalesce(sum(m.amount),0) balance from (values('cash'),('momo')) a(account) left join money_movements m using(account) group by a.account;

create function need_money(acc text, amt numeric) returns void language plpgsql as $$
begin
 if amt is null or amt<=0 then raise exception 'Enter an amount'; end if;
 if amt>coalesce((select balance from money_balances where account=acc),0) then raise exception 'Not enough money in %',acc; end if;
end$$;

-- pays the oldest supplier debt first
create function pay_supplier(request_id uuid, supplier uuid, amt numeric, how text) returns void language plpgsql as $$
declare b record; take numeric; left_over numeric:=amt; sp uuid;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 perform need_money(how,amt);
 if amt>coalesce((select sum(balance) from purchase_balances where supplier_id=supplier),0) then raise exception 'That is more than she owes'; end if;
 for b in select * from purchase_balances where supplier_id=supplier and balance>0 order by purchase_date,purchase_id loop
  take:=least(b.balance,left_over);
  insert into supplier_payments(supplier_id,purchase_id,amount,method) values(supplier,b.purchase_id,take,how) returning id into sp;
  insert into money_movements(account,amount,kind,source_id) values(how,-take,'supplier_payment',sp);
  left_over:=left_over-take; exit when left_over=0;
 end loop;
end$$;

-- purchase and deposit saved together; the deposit goes to this purchase
create function buy_with_deposit(request_id uuid, supplier uuid, items jsonb, paid numeric, how text) returns void language plpgsql as $$
declare pur uuid; sp uuid;
begin
 perform 1 from products order by id for update;
 if exists(select 1 from processed_requests where id=request_id) then return; end if;
 perform create_purchase(request_id,supplier,items);
 select id into strict pur from purchases where kind='purchase' and purchase_date=now();
 perform need_money(how,paid);
 if paid>(select total_amount from purchases where id=pur) then raise exception 'Deposit is more than the cost'; end if;
 insert into supplier_payments(supplier_id,purchase_id,amount,method) values(supplier,pur,paid,how) returning id into sp;
 insert into money_movements(account,amount,kind,source_id) values(how,-paid,'supplier_payment',sp);
end$$;

create function void_supplier_payment(request_id uuid, payment uuid) returns void language plpgsql as $$
declare p record;
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 update supplier_payments set voided_at=now() where id=payment and voided_at is null returning * into p;
 if not found then raise exception 'Payment cannot be cancelled'; end if;
 insert into money_movements(account,amount,kind,source_id) values(p.method,p.amount,'reversal',p.id);
end$$;

-- what: owner_in, owner_out, momo_fee, transfer (from acc to the other account)
create function record_money(request_id uuid, what text, acc text, amt numeric) returns void language plpgsql as $$
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 perform 1 from products order by id for update;
 if what not in('owner_in','owner_out','momo_fee','transfer') then raise exception 'Unknown entry'; end if;
 if what='momo_fee' and acc<>'momo' then raise exception 'Fees come from MoMo'; end if;
 if what='owner_in' then
  if amt is null or amt<=0 then raise exception 'Enter an amount'; end if;
 else perform need_money(acc,amt); end if;
 insert into money_movements(account,amount,kind) values(acc,case when what='owner_in' then amt else -amt end,what);
 if what='transfer' then insert into money_movements(account,amount,kind) values(case acc when 'cash' then 'momo' else 'cash' end,amt,what); end if;
end$$;
