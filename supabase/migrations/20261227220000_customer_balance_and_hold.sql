-- Balance and credit hold become ordinary customer details that staff can edit
-- for any account, instead of read-only values from the old system.
alter table public.customer_details
  add column balance_cents bigint,
  add column credit_hold boolean not null default false;

update public.customer_details d
set balance_cents = i.balance_cents, credit_hold = i.credit_hold
from public.imported_accounts i
where i.account_id = d.id and (i.balance_cents is not null or i.credit_hold);

-- Later import files fill them too. Runs after copy_imported_details, which
-- creates the row (same-event triggers fire in name order). Only a changed old
-- value is copied, so running an import file twice never undoes a staff edit.
create or replace function public.copy_imported_standing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.customer_details d
  set balance_cents = coalesce(d.balance_cents, new.balance_cents), credit_hold = d.credit_hold or new.credit_hold
  where d.id = new.account_id;
  return new;
end;
$$;
revoke all on function public.copy_imported_standing() from public, anon, authenticated;
create trigger copy_imported_standing_insert after insert on public.imported_accounts
  for each row when (new.balance_cents is not null or new.credit_hold)
  execute function public.copy_imported_standing();
create trigger copy_imported_standing_update after update on public.imported_accounts
  for each row when (new.balance_cents is distinct from old.balance_cents or new.credit_hold is distinct from old.credit_hold)
  execute function public.copy_imported_standing();
