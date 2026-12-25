create table users(id uuid primary key default gen_random_uuid(), username text not null unique, password_hash text not null);
create table app_settings(one boolean primary key default true check(one), setup_done_at timestamptz);
insert into app_settings default values;
create table processed_requests(id uuid primary key, created_at timestamptz not null default now());
create table products(id uuid primary key default gen_random_uuid(), name text not null unique, current_purchase_price numeric(12,2) not null default 50 check(current_purchase_price>=0), selling_price numeric(12,2) not null default 0 check(selling_price>=0), active boolean not null default true);
insert into products(name) values('Ripe'),('Unripe');
create table suppliers(id uuid primary key default gen_random_uuid(), name text not null, phone text);
create table customers(id uuid primary key default gen_random_uuid(), name text not null, phone text, notes text);
create table purchases(id uuid primary key default gen_random_uuid(), supplier_id uuid not null references suppliers, kind text not null default 'purchase' check(kind in('purchase','opening_stock','opening_debt','stock_found')), total_amount numeric(12,2) not null check(total_amount>=0), voided_at timestamptz, purchase_date timestamptz not null default now(), notes text);
create table purchase_items(id uuid primary key default gen_random_uuid(), purchase_id uuid not null references purchases, product_id uuid not null references products, quantity int not null check(quantity>0), unit_cost numeric(12,2) not null check(unit_cost>=0));
create table orders(id uuid primary key default gen_random_uuid(), customer_id uuid not null references customers, status text not null default 'open' check(status in('open','completed','cancelled')), order_date timestamptz not null default now());
create table order_items(id uuid primary key default gen_random_uuid(), order_id uuid not null references orders, product_id uuid not null references products, quantity int not null check(quantity>0), collected_quantity int not null default 0 check(collected_quantity between 0 and quantity), unit_price numeric(12,2) not null check(unit_price>=0));
create table order_reservations(id uuid primary key default gen_random_uuid(), order_item_id uuid not null references order_items, quantity int not null check(quantity>0), status text not null default 'reserved' check(status in('reserved','released','fulfilled')));
create table sales(id uuid primary key default gen_random_uuid(), customer_id uuid references customers, order_id uuid references orders, kind text not null default 'sale' check(kind in('sale','opening_debt','stock_found')), total_amount numeric(12,2) not null check(total_amount>=0), voided_at timestamptz, sale_date timestamptz not null default now());
create table sale_items(id uuid primary key default gen_random_uuid(), sale_id uuid not null references sales, product_id uuid not null references products, quantity int not null check(quantity>0), unit_price numeric(12,2) not null, cost_of_goods_sold numeric(12,2) not null);
create table customer_payments(id uuid primary key default gen_random_uuid(), customer_id uuid references customers, order_id uuid references orders, amount numeric(12,2) not null check(amount>0), method text not null check(method in('cash','momo')), voided_at timestamptz, payment_date timestamptz not null default now());
create table payment_allocations(payment_id uuid not null references customer_payments, sale_id uuid not null references sales, amount numeric(12,2) not null check(amount>0), primary key(payment_id,sale_id));
create table supplier_payments(id uuid primary key default gen_random_uuid(), supplier_id uuid not null references suppliers, purchase_id uuid not null references purchases, amount numeric(12,2) not null check(amount>0), method text not null check(method in('cash','momo')), voided_at timestamptz, payment_date timestamptz not null default now());
create table inventory_movements(id uuid primary key default gen_random_uuid(), product_id uuid not null references products, purchase_item_id uuid not null references purchase_items, sale_item_id uuid references sale_items, movement_type text not null check(movement_type in('purchase','sale','adjustment','return')), quantity_change int not null check(quantity_change<>0), reason text, created_at timestamptz not null default now(), check(movement_type<>'adjustment' or reason is not null));
create table money_movements(id uuid primary key default gen_random_uuid(), account text not null check(account in('cash','momo')), amount numeric(12,2) not null check(amount<>0), kind text not null check(kind in('opening','customer_payment','supplier_payment','owner_in','owner_out','transfer','momo_fee','refund','reversal')), source_id uuid, created_at timestamptz not null default now());

-- p: {supplier, cash, momo, supplier_debt, products:[{name,price,qty,cost}], debts:[{name,amount}]}
create function complete_setup(request_id uuid, p jsonb) returns void language plpgsql as $$
declare sup uuid; pur uuid; it uuid; prod uuid; cus uuid; r jsonb; q int; c numeric;
begin
 perform 1 from app_settings for update;
 insert into processed_requests(id) values(request_id) on conflict do nothing;
 if not found then return; end if;
 if exists(select 1 from app_settings where setup_done_at is not null) then raise exception 'Setup is already done'; end if;
 insert into suppliers(name) values(coalesce(nullif(trim(p->>'supplier'),''),'Supplier')) returning id into sup;
 for r in select * from jsonb_array_elements(p->'products') loop
  if (r->>'price')::numeric<=0 then raise exception 'Enter a selling price'; end if;
  q:=(r->>'qty')::int; c:=(r->>'cost')::numeric;
  if q<0 then raise exception 'Packs cannot be negative'; end if;
  update products set selling_price=(r->>'price')::numeric, current_purchase_price=c where name=r->>'name' returning id into strict prod;
  if q>0 then
   insert into purchases(supplier_id,kind,total_amount) values(sup,'opening_stock',q*c) returning id into pur;
   insert into purchase_items(purchase_id,product_id,quantity,unit_cost) values(pur,prod,q,c) returning id into it;
   insert into inventory_movements(product_id,purchase_item_id,movement_type,quantity_change) values(prod,it,'purchase',q);
  end if;
 end loop;
 if (p->>'cash')::numeric<0 or (p->>'momo')::numeric<0 then raise exception 'Money cannot be negative'; end if;
 insert into money_movements(account,amount,kind) select a,(p->>a)::numeric,'opening' from unnest(array['cash','momo']) a where (p->>a)::numeric<>0;
 if (p->>'supplier_debt')::numeric<>0 then insert into purchases(supplier_id,kind,total_amount) values(sup,'opening_debt',(p->>'supplier_debt')::numeric); end if;
 for r in select * from jsonb_array_elements(p->'debts') loop
  if coalesce(trim(r->>'name'),'')='' or (r->>'amount')::numeric<=0 then raise exception 'Each debt needs a name and amount'; end if;
  insert into customers(name) values(trim(r->>'name')) returning id into cus;
  insert into sales(customer_id,kind,total_amount) values(cus,'opening_debt',(r->>'amount')::numeric);
 end loop;
 update app_settings set setup_done_at=now();
end$$;
