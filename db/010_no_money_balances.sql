-- the app no longer tracks cash on hand, so payments are not limited by a balance
create or replace function need_money(acc text, amt numeric) returns void language plpgsql as $$
begin
 if amt is null or amt<=0 then raise exception 'Enter an amount'; end if;
end$$;
