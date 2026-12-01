-- Public storage bucket for event flyer images uploaded from the admin event form.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
    and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('event-flyers', 'event-flyers', true, 15728640, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
    on conflict (id) do update
      set public = true,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

-- "Resend my tickets": request log used to rate-limit resends by email and by visitor.
create table if not exists public.ticket_resend_requests (
  id bigint generated always as identity primary key,
  email_hash text not null,
  requester_hash text,
  created_at timestamptz not null default now()
);
create index if not exists ticket_resend_requests_email_idx on public.ticket_resend_requests (email_hash, created_at desc);
create index if not exists ticket_resend_requests_requester_idx on public.ticket_resend_requests (requester_hash, created_at desc);
alter table public.ticket_resend_requests enable row level security;
revoke all on public.ticket_resend_requests from anon, authenticated;

-- Finds the account that signed up with an email address (server use only).
create or replace function public.account_id_for_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke all on function public.account_id_for_email(text) from public, anon, authenticated;
grant execute on function public.account_id_for_email(text) to service_role;
