create function save_customer(request_id uuid, name text, phone text default null) returns void language plpgsql as $$
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 if coalesce(trim(name),'')='' then raise exception 'Enter the customer name'; end if;
 insert into customers(name,phone) values(trim(save_customer.name),save_customer.phone);
end$$;
create function set_price(request_id uuid, product uuid, price numeric) returns void language plpgsql as $$
begin
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 if price is null or price<=0 then raise exception 'Enter a price'; end if;
 update products set selling_price=price where id=product;
end$$;
