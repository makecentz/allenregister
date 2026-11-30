-- Allens Lane Mailer: email marketing inside the platform.
--
-- Contacts are kept in sync with Allens Lane accounts, plus people added by
-- hand, imported, or signed up through the newsletter form. Staff build
-- segments, design emails, send or schedule campaigns, and run automations.
-- Sending goes through Resend from a background queue (mailer_messages), and
-- Resend's webhooks report deliveries, opens, clicks, bounces and complaints.
-- Everything here is visible to staff only. The public newsletter, confirm
-- and unsubscribe pages work through server code using private tokens.

-- 1. Settings (one row).
create table public.mailer_settings (
  id integer primary key default 1 check (id = 1),
  from_name text not null default 'Allens Lane Art Center' check (char_length(from_name) between 1 and 100),
  from_email text check (from_email is null or from_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  reply_to text check (reply_to is null or reply_to ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  mailing_address text not null default '601 W. Allens Lane, Philadelphia, PA 19119' check (char_length(mailing_address) between 5 and 300),
  topics text[] not null default array['Classes and camps', 'Events and exhibitions', 'Membership news', 'Fundraising and giving'],
  double_opt_in boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.mailer_settings (id) values (1);

-- 2. Contacts.
create table public.mailer_contacts (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 320),
  first_name text check (first_name is null or char_length(first_name) <= 100),
  last_name text check (last_name is null or char_length(last_name) <= 100),
  account_id uuid references auth.users(id) on delete set null,
  status text not null default 'subscribed'
    check (status in ('pending', 'subscribed', 'unsubscribed', 'cleaned')),
  source text not null default 'manual'
    check (source in ('account', 'import', 'signup_form', 'manual')),
  tags text[] not null default '{}',
  custom_fields jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_fields) = 'object'),
  opted_out_topics text[] not null default '{}',
  token uuid not null default gen_random_uuid() unique,
  status_reason text,
  subscribed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index mailer_contacts_email_idx on public.mailer_contacts (email);
create index mailer_contacts_account_idx on public.mailer_contacts (account_id);
create index mailer_contacts_status_idx on public.mailer_contacts (status);
create index mailer_contacts_tags_idx on public.mailer_contacts using gin (tags);

-- 3. Segments, templates, campaigns, automations.
create table public.mailer_segments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  rules jsonb not null default '{"match":"all","conditions":[]}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mailer_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'template' check (kind in ('template', 'block')),
  mjml text,
  html text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mailer_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  subject text not null default '' check (char_length(subject) <= 200),
  preview_text text check (preview_text is null or char_length(preview_text) <= 200),
  -- {"type":"all"} | {"type":"segment","segment_id":"..."} | {"type":"tag","tag":"..."}
  -- | {"type":"non_openers","campaign_id":"..."}
  audience jsonb not null default '{"type":"all"}'::jsonb,
  topic text,
  editor text not null default 'builder' check (editor in ('builder', 'html')),
  mjml text,
  html text,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'sending', 'sent', 'cancelled')),
  scheduled_at timestamptz,
  queued_at timestamptz,
  sent_at timestamptz,
  -- A/B subject test: {"subject_b":"...","test_percent":20,"wait_hours":4,"metric":"opens"}
  ab_test jsonb,
  ab_winner text check (ab_winner in ('a', 'b')),
  ab_decided_at timestamptz,
  parent_campaign_id uuid references public.mailer_campaigns(id) on delete set null,
  last_test_sent_at timestamptz,
  last_error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mailer_campaigns_status_idx on public.mailer_campaigns (status, scheduled_at);

create table public.mailer_automations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  trigger text not null check (trigger in (
    'welcome', 'class_reminder', 'class_followup', 'membership_renewal',
    'donor_thank_you', 'registration_unfinished'
  )),
  -- Days after (welcome, follow-up, thank-you, unfinished) or before
  -- (class reminder, membership renewal) the trigger.
  delay_days integer not null default 0 check (delay_days between 0 and 365),
  subject text not null default '' check (char_length(subject) <= 200),
  preview_text text check (preview_text is null or char_length(preview_text) <= 200),
  editor text not null default 'builder' check (editor in ('builder', 'html')),
  mjml text,
  html text,
  topic text,
  is_active boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Outgoing messages (the sending queue and per-person results).
create table public.mailer_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.mailer_campaigns(id) on delete cascade,
  automation_id uuid references public.mailer_automations(id) on delete cascade,
  reference_key text,
  contact_id uuid not null references public.mailer_contacts(id) on delete cascade,
  email text not null,
  variant text not null default 'a' check (variant in ('a', 'b')),
  merge_data jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in (
    'held', 'queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'skipped'
  )),
  resend_id text unique,
  error text,
  attempts integer not null default 0,
  claimed_at timestamptz,
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  opened_at timestamptz,
  open_count integer not null default 0,
  clicked_at timestamptz,
  click_count integer not null default 0,
  check ((campaign_id is null) <> (automation_id is null))
);
create unique index mailer_messages_campaign_contact_idx
  on public.mailer_messages (campaign_id, contact_id) where campaign_id is not null;
create unique index mailer_messages_automation_run_idx
  on public.mailer_messages (automation_id, contact_id, reference_key) where automation_id is not null;
create index mailer_messages_queue_idx on public.mailer_messages (status, queued_at) where status = 'queued';
create index mailer_messages_contact_idx on public.mailer_messages (contact_id, queued_at desc);

create table public.mailer_events (
  id bigint generated always as identity primary key,
  event_id text unique,
  message_id uuid not null references public.mailer_messages(id) on delete cascade,
  type text not null check (type in ('sent', 'delivered', 'delivery_delayed', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed')),
  link text,
  occurred_at timestamptz not null default now()
);
create index mailer_events_message_idx on public.mailer_events (message_id, type);

-- 5. Row level security: staff only. Public flows use server code.
alter table public.mailer_settings enable row level security;
alter table public.mailer_contacts enable row level security;
alter table public.mailer_segments enable row level security;
alter table public.mailer_templates enable row level security;
alter table public.mailer_campaigns enable row level security;
alter table public.mailer_automations enable row level security;
alter table public.mailer_messages enable row level security;
alter table public.mailer_events enable row level security;
revoke all on public.mailer_settings, public.mailer_contacts, public.mailer_segments,
  public.mailer_templates, public.mailer_campaigns, public.mailer_automations,
  public.mailer_messages, public.mailer_events from anon, authenticated;

grant select, update on public.mailer_settings to authenticated;
grant select, insert, update, delete on public.mailer_contacts, public.mailer_segments,
  public.mailer_templates, public.mailer_campaigns, public.mailer_automations to authenticated;
grant select on public.mailer_messages, public.mailer_events to authenticated;

create policy "Staff can read Mailer settings" on public.mailer_settings
  for select to authenticated using (public.is_allens_lane_staff());
create policy "Administrators can change Mailer settings" on public.mailer_settings
  for update to authenticated using (public.is_allens_lane_admin()) with check (public.is_allens_lane_admin());

create policy "Staff manage Mailer contacts" on public.mailer_contacts
  for all to authenticated using (public.is_allens_lane_staff()) with check (public.is_allens_lane_staff());
create policy "Staff manage Mailer segments" on public.mailer_segments
  for all to authenticated using (public.is_allens_lane_staff()) with check (public.is_allens_lane_staff());
create policy "Staff manage Mailer templates" on public.mailer_templates
  for all to authenticated using (public.is_allens_lane_staff()) with check (public.is_allens_lane_staff());
create policy "Staff manage Mailer campaigns" on public.mailer_campaigns
  for all to authenticated using (public.is_allens_lane_staff()) with check (public.is_allens_lane_staff());
create policy "Staff manage Mailer automations" on public.mailer_automations
  for all to authenticated using (public.is_allens_lane_staff()) with check (public.is_allens_lane_staff());
create policy "Staff can read Mailer messages" on public.mailer_messages
  for select to authenticated using (public.is_allens_lane_staff());
create policy "Staff can read Mailer events" on public.mailer_events
  for select to authenticated using (public.is_allens_lane_staff());

-- Staff (signed in) or trusted server code (service role) only.
create or replace function public.mailer_require_staff()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb->>'role' = 'service_role' then
    return;
  end if;
  if auth.uid() is null or not public.is_allens_lane_staff() then
    raise exception 'Only Allens Lane staff can use the Mailer.';
  end if;
end;
$$;
revoke all on function public.mailer_require_staff() from public, anon;
grant execute on function public.mailer_require_staff() to authenticated;

-- 6. Keep a contact for every Allens Lane account. New accounts join as
-- subscribed (they are existing customers); anyone who unsubscribed stays so.
create or replace function public.mailer_sync_account_contacts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  added integer;
begin
  perform public.mailer_require_staff();
  update public.mailer_contacts c
  set account_id = u.id, updated_at = now()
  from auth.users u
  where c.account_id is null and u.email is not null and c.email = lower(u.email);

  with inserted as (
    insert into public.mailer_contacts (email, first_name, last_name, account_id, status, source, subscribed_at)
    select lower(u.email),
           nullif(split_part(trim(coalesce(p.full_name, '')), ' ', 1), ''),
           nullif(trim(substr(trim(coalesce(p.full_name, '')), length(split_part(trim(coalesce(p.full_name, '')), ' ', 1)) + 1)), ''),
           u.id, 'subscribed', 'account', now()
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email is not null
      and lower(u.email) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      and not exists (select 1 from public.mailer_contacts c where c.email = lower(u.email))
    on conflict (email) do nothing
    returning 1
  )
  select count(*) into added from inserted;
  return added;
end;
$$;
revoke all on function public.mailer_sync_account_contacts() from public, anon;
grant execute on function public.mailer_sync_account_contacts() to authenticated;

-- 7. Segments. A condition is {"field": ..., "op": ..., "value": ...}.
create or replace function public.mailer_condition_contacts(cond jsonb)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  field text := cond->>'field';
  op text := coalesce(cond->>'op', 'is');
  val text := cond->>'value';
  since timestamptz;
  min_age integer;
  max_age integer;
begin
  if op in ('since', 'not_since') then
    since := coalesce(nullif(val, '')::date, current_date - 30)::timestamptz;
  end if;

  if field = 'tag' then
    if op = 'not_has' then
      return query select id from mailer_contacts where not (tags @> array[val]);
    else
      return query select id from mailer_contacts where tags @> array[val];
    end if;
  elsif field = 'source' then
    return query select id from mailer_contacts where source = val;
  elsif field = 'topic' then
    return query select id from mailer_contacts where not (opted_out_topics @> array[val]);
  elsif field = 'subscribed_since' then
    return query select id from mailer_contacts where coalesce(subscribed_at, created_at) >= since;
  elsif field = 'enrolled_in' then
    return query
      select c.id from mailer_contacts c
      where (op = 'not_in') <> exists (
        select 1 from registrations r
        where r.account_id = c.account_id and r.status = 'confirmed' and r.catalog_item_id::text = val);
  elsif field = 'program_type' then
    return query
      select c.id from mailer_contacts c
      where exists (
        select 1 from registrations r join catalog_items i on i.id = r.catalog_item_id
        where r.account_id = c.account_id and r.status = 'confirmed' and i.item_type = val
          and (op <> 'since' or r.created_at >= since));
  elsif field = 'child_age' then
    min_age := coalesce(nullif(cond->'value'->>0, '')::integer, 0);
    max_age := coalesce(nullif(cond->'value'->>1, '')::integer, 120);
    return query
      select c.id from mailer_contacts c
      where exists (
        select 1 from participants p
        where p.account_id = c.account_id and not coalesce(p.is_account_holder, false)
          and p.birth_date is not null
          and extract(year from age(current_date, p.birth_date)) between min_age and max_age);
  elsif field = 'member' then
    if val = 'active' then
      return query select c.id from mailer_contacts c where exists (
        select 1 from memberships m where m.account_id = c.account_id and m.status = 'active' and m.expires_at > now());
    elsif val = 'expired' then
      return query select c.id from mailer_contacts c
        where exists (select 1 from memberships m where m.account_id = c.account_id)
          and not exists (select 1 from memberships m where m.account_id = c.account_id and m.status = 'active' and m.expires_at > now());
    else
      return query select c.id from mailer_contacts c
        where not exists (select 1 from memberships m where m.account_id = c.account_id);
    end if;
  elsif field = 'donor' then
    return query select c.id from mailer_contacts c
      where (op = 'never') <> exists (
        select 1 from donations d where d.account_id = c.account_id and d.status = 'paid'
          and (op <> 'since' or d.created_at >= since));
  elsif field = 'ticket_buyer' then
    return query select c.id from mailer_contacts c
      where (op = 'never') <> exists (
        select 1 from ticket_orders o
        where (o.account_id = c.account_id or lower(o.buyer_email) = c.email) and o.status = 'paid'
          and (op <> 'since' or o.created_at >= since));
  elsif field = 'shop_customer' then
    return query select c.id from mailer_contacts c
      where (op = 'never') <> exists (
        select 1 from orders o where o.account_id = c.account_id and o.status = 'paid'
          and (op <> 'since' or o.created_at >= since));
  elsif field in ('opened', 'clicked') then
    return query select c.id from mailer_contacts c
      where (op = 'not_since') <> exists (
        select 1 from mailer_messages m
        where m.contact_id = c.id
          and case when field = 'opened' then m.opened_at else m.clicked_at end >= since);
  else
    raise exception 'Unknown segment condition: %', field;
  end if;
end;
$$;
revoke all on function public.mailer_condition_contacts(jsonb) from public, anon, authenticated;

-- Every contact (any status) matching the rules.
create or replace function public.mailer_segment_contact_ids(p_rules jsonb)
returns table (contact_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  match_any boolean := coalesce(p_rules->>'match', 'all') = 'any';
  cond jsonb;
  ids uuid[];
  has_conditions boolean := false;
begin
  perform public.mailer_require_staff();
  if match_any then
    ids := array[]::uuid[];
  else
    ids := array(select id from mailer_contacts);
  end if;
  for cond in select * from jsonb_array_elements(coalesce(p_rules->'conditions', '[]'::jsonb)) loop
    has_conditions := true;
    if match_any then
      ids := array(select unnest(ids) union select public.mailer_condition_contacts(cond));
    else
      ids := array(select unnest(ids) intersect select public.mailer_condition_contacts(cond));
    end if;
  end loop;
  if not has_conditions then
    ids := array(select id from mailer_contacts);
  end if;
  return query select unnest(ids);
end;
$$;
revoke all on function public.mailer_segment_contact_ids(jsonb) from public, anon;
grant execute on function public.mailer_segment_contact_ids(jsonb) to authenticated;

-- Subscribed contacts a campaign audience reaches, honouring topic opt-outs.
create or replace function public.mailer_audience_contact_ids(p_audience jsonb, p_topic text)
returns table (contact_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  kind text := coalesce(p_audience->>'type', 'all');
  rules jsonb;
begin
  perform public.mailer_require_staff();
  if kind = 'segment' then
    select s.rules into rules from mailer_segments s where s.id = (p_audience->>'segment_id')::uuid;
    if rules is null then raise exception 'That segment no longer exists.'; end if;
  end if;
  return query
    select c.id from mailer_contacts c
    where c.status = 'subscribed'
      and (p_topic is null or not (c.opted_out_topics @> array[p_topic]))
      and case kind
        when 'all' then true
        when 'tag' then c.tags @> array[p_audience->>'tag']
        when 'segment' then c.id in (select s.contact_id from public.mailer_segment_contact_ids(rules) s)
        when 'non_openers' then exists (
          select 1 from mailer_messages m
          where m.campaign_id = (p_audience->>'campaign_id')::uuid and m.contact_id = c.id
            and m.status in ('sent', 'delivered') and m.opened_at is null)
        else false
      end;
end;
$$;
revoke all on function public.mailer_audience_contact_ids(jsonb, text) from public, anon;
grant execute on function public.mailer_audience_contact_ids(jsonb, text) to authenticated;

-- 8. Queue a campaign: one message per subscribed contact. With an A/B test,
-- a test group is split between subject A and B and the rest is held until
-- the winner is picked.
create or replace function public.mailer_queue_campaign(p_campaign_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  campaign public.mailer_campaigns%rowtype;
  total integer;
  test_size integer;
begin
  perform public.mailer_require_staff();
  select * into campaign from mailer_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'Campaign not found.'; end if;
  if campaign.status not in ('draft', 'scheduled') then
    raise exception 'This campaign has already been sent.';
  end if;
  if coalesce(campaign.subject, '') = '' or coalesce(campaign.html, '') = '' then
    raise exception 'Add a subject and email content before sending.';
  end if;

  create temporary table if not exists mailer_queue_tmp (contact_id uuid, email text, n integer) on commit drop;
  delete from mailer_queue_tmp;
  insert into mailer_queue_tmp
  select c.id, c.email, row_number() over (order by random())::integer
  from public.mailer_audience_contact_ids(campaign.audience, campaign.topic) a
  join mailer_contacts c on c.id = a.contact_id;
  select count(*) into total from mailer_queue_tmp;
  if total = 0 then raise exception 'Nobody in this audience can receive email right now.'; end if;

  if campaign.ab_test is not null and coalesce(campaign.ab_test->>'subject_b', '') <> '' then
    test_size := greatest(2, ceil(total * least(greatest(coalesce((campaign.ab_test->>'test_percent')::integer, 20), 2), 100) / 100.0)::integer);
    insert into mailer_messages (campaign_id, contact_id, email, variant, status)
    select p_campaign_id, contact_id, email,
           case when n <= test_size and n % 2 = 0 then 'b' else 'a' end,
           case when n <= test_size then 'queued' else 'held' end
    from mailer_queue_tmp;
  else
    insert into mailer_messages (campaign_id, contact_id, email, variant, status)
    select p_campaign_id, contact_id, email, 'a', 'queued' from mailer_queue_tmp;
  end if;

  update mailer_campaigns
  set status = 'sending', queued_at = now(), updated_at = now()
  where id = p_campaign_id;
  return total;
end;
$$;
revoke all on function public.mailer_queue_campaign(uuid) from public, anon;
grant execute on function public.mailer_queue_campaign(uuid) to authenticated;

-- Picks the A/B winner by open or click rate and releases the held messages.
create or replace function public.mailer_decide_ab_test(p_campaign_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  campaign public.mailer_campaigns%rowtype;
  rate_a numeric;
  rate_b numeric;
  winner text;
  by_clicks boolean;
begin
  perform public.mailer_require_staff();
  select * into campaign from mailer_campaigns where id = p_campaign_id for update;
  if not found or campaign.ab_test is null or campaign.ab_decided_at is not null then
    return coalesce(campaign.ab_winner, 'none');
  end if;
  by_clicks := campaign.ab_test->>'metric' = 'clicks';
  select
    coalesce(avg(case when variant = 'a' then (case when (case when by_clicks then clicked_at else opened_at end) is not null then 1 else 0 end) end), 0),
    coalesce(avg(case when variant = 'b' then (case when (case when by_clicks then clicked_at else opened_at end) is not null then 1 else 0 end) end), 0)
  into rate_a, rate_b
  from mailer_messages
  where campaign_id = p_campaign_id and status <> 'held';
  winner := case when rate_b > rate_a then 'b' else 'a' end;
  update mailer_messages set variant = winner, status = 'queued', queued_at = now()
  where campaign_id = p_campaign_id and status = 'held';
  update mailer_campaigns
  set ab_winner = winner, ab_decided_at = now(), status = 'sending', updated_at = now()
  where id = p_campaign_id;
  return winner;
end;
$$;
revoke all on function public.mailer_decide_ab_test(uuid) from public, anon;
grant execute on function public.mailer_decide_ab_test(uuid) to authenticated;

-- Marks campaigns finished once nothing is left to send.
create or replace function public.mailer_finish_campaigns()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  finished integer;
begin
  perform public.mailer_require_staff();
  with done as (
    update mailer_campaigns c
    set status = 'sent', sent_at = coalesce(c.sent_at, now()), updated_at = now()
    where c.status = 'sending'
      and not exists (select 1 from mailer_messages m where m.campaign_id = c.id and m.status in ('queued', 'held', 'sending'))
    returning 1
  )
  select count(*) into finished from done;
  return finished;
end;
$$;
revoke all on function public.mailer_finish_campaigns() from public, anon, authenticated;

-- Hands the sender a batch of queued messages, so two sender runs never send
-- the same email. Messages to people who unsubscribed after the campaign was
-- queued are skipped. A batch stuck mid-send for 15 minutes is retried; the
-- sender passes Resend an idempotency key so a retry cannot double-send.
create or replace function public.mailer_claim_messages(p_limit integer)
returns setof public.mailer_messages
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.mailer_require_staff();
  update mailer_messages m set status = 'queued', claimed_at = null
  where m.status = 'sending' and m.claimed_at < now() - interval '15 minutes' and m.attempts < 3;
  update mailer_messages m set status = 'failed', error = coalesce(error, 'Gave up after 3 attempts')
  where m.status = 'sending' and m.claimed_at < now() - interval '15 minutes' and m.attempts >= 3;
  update mailer_messages m set status = 'skipped', error = 'Contact is no longer subscribed'
  from mailer_contacts c
  where m.status = 'queued' and c.id = m.contact_id and c.status <> 'subscribed';
  return query
    update mailer_messages m
    set status = 'sending', claimed_at = now(), attempts = m.attempts + 1
    where m.id in (
      select id from mailer_messages
      where status = 'queued'
      order by queued_at, id
      limit least(greatest(p_limit, 1), 100)
      for update skip locked
    )
    returning m.*;
end;
$$;
revoke all on function public.mailer_claim_messages(integer) from public, anon, authenticated;

-- 9. Automations: queue one message per contact per trigger, never twice.
create or replace function public.mailer_run_automations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  auto public.mailer_automations%rowtype;
  queued integer := 0;
  added integer;
begin
  perform public.mailer_require_staff();
  for auto in select * from mailer_automations where is_active and coalesce(html, '') <> '' and subject <> '' loop
    if auto.trigger = 'welcome' then
      insert into mailer_messages (automation_id, reference_key, contact_id, email, merge_data)
      select auto.id, 'welcome', c.id, c.email, '{}'::jsonb
      from mailer_contacts c
      where c.status = 'subscribed'
        and c.source <> 'account'
        and coalesce(c.subscribed_at, c.created_at) >= auto.created_at
        and coalesce(c.subscribed_at, c.created_at) <= now() - make_interval(days => auto.delay_days)
      on conflict do nothing;
    elsif auto.trigger in ('class_reminder', 'class_followup') then
      insert into mailer_messages (automation_id, reference_key, contact_id, email, merge_data)
      select auto.id, r.id::text, c.id, c.email,
             jsonb_build_object(
               'class_name', i.title,
               'participant_name', p.first_name,
               'start_date', to_char(i.starts_on, 'FMMonth FMDD, YYYY'),
               'location', coalesce(i.location, 'Allens Lane Art Center'))
      from registrations r
      join catalog_items i on i.id = r.catalog_item_id
      join participants p on p.id = r.participant_id
      join mailer_contacts c on c.account_id = r.account_id
      where r.status = 'confirmed'
        and c.status = 'subscribed'
        and i.item_type in ('class', 'camp')
        and case auto.trigger
          when 'class_reminder' then i.starts_on = current_date + auto.delay_days
          else i.ends_on is not null and i.ends_on = current_date - greatest(auto.delay_days, 1)
        end
      on conflict do nothing;
    elsif auto.trigger = 'membership_renewal' then
      insert into mailer_messages (automation_id, reference_key, contact_id, email, merge_data)
      select auto.id, m.id::text, c.id, c.email,
             jsonb_build_object('membership_name', i.title, 'expires_on', to_char(m.expires_at at time zone 'America/New_York', 'FMMonth FMDD, YYYY'))
      from memberships m
      join catalog_items i on i.id = m.catalog_item_id
      join mailer_contacts c on c.account_id = m.account_id
      where m.status = 'active'
        and c.status = 'subscribed'
        and (m.expires_at at time zone 'America/New_York')::date = current_date + auto.delay_days
      on conflict do nothing;
    elsif auto.trigger = 'donor_thank_you' then
      insert into mailer_messages (automation_id, reference_key, contact_id, email, merge_data)
      select auto.id, d.id::text, c.id, c.email,
             jsonb_build_object('donation_amount', to_char(d.amount_cents / 100.0, 'FM$999,999,990.00'))
      from donations d
      join mailer_contacts c on c.account_id = d.account_id
      where d.status = 'paid'
        and c.status = 'subscribed'
        and d.created_at >= auto.created_at
        and d.created_at <= now() - make_interval(days => auto.delay_days)
      on conflict do nothing;
    elsif auto.trigger = 'registration_unfinished' then
      insert into mailer_messages (automation_id, reference_key, contact_id, email, merge_data)
      select auto.id, r.id::text, c.id, c.email,
             jsonb_build_object('class_name', i.title, 'participant_name', p.first_name)
      from registrations r
      join catalog_items i on i.id = r.catalog_item_id
      join participants p on p.id = r.participant_id
      join mailer_contacts c on c.account_id = r.account_id
      where r.status in ('draft', 'pending_payment')
        and c.status = 'subscribed'
        and r.created_at >= auto.created_at
        and r.updated_at <= now() - make_interval(days => greatest(auto.delay_days, 1))
        and not exists (
          select 1 from registrations done
          where done.account_id = r.account_id and done.catalog_item_id = r.catalog_item_id
            and done.participant_id = r.participant_id and done.status = 'confirmed')
      on conflict do nothing;
    end if;
    get diagnostics added = row_count;
    queued := queued + added;
  end loop;
  return queued;
end;
$$;
revoke all on function public.mailer_run_automations() from public, anon, authenticated;

-- 10. Delivery events from Resend's webhook (server code only).
create or replace function public.mailer_record_event(
  p_event_id text,
  p_resend_id text,
  p_type text,
  p_link text,
  p_occurred_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  msg public.mailer_messages%rowtype;
  at_time timestamptz := coalesce(p_occurred_at, now());
begin
  select * into msg from mailer_messages where resend_id = p_resend_id for update;
  if not found then return 'unknown_message'; end if;
  if p_event_id is not null and exists (select 1 from mailer_events where event_id = p_event_id) then
    return 'duplicate';
  end if;
  insert into mailer_events (event_id, message_id, type, link, occurred_at)
  values (p_event_id, msg.id, p_type, left(p_link, 2000), at_time);

  if p_type = 'delivered' then
    update mailer_messages set status = case when status = 'sent' then 'delivered' else status end,
      delivered_at = coalesce(delivered_at, at_time) where id = msg.id;
  elsif p_type = 'opened' then
    update mailer_messages set opened_at = coalesce(opened_at, at_time), open_count = open_count + 1 where id = msg.id;
  elsif p_type = 'clicked' then
    update mailer_messages set clicked_at = coalesce(clicked_at, at_time), click_count = click_count + 1,
      opened_at = coalesce(opened_at, at_time) where id = msg.id;
  elsif p_type = 'bounced' then
    update mailer_messages set status = 'bounced' where id = msg.id;
    update mailer_contacts set status = 'cleaned', status_reason = 'Email bounced', updated_at = now()
    where id = msg.contact_id and status in ('subscribed', 'pending');
  elsif p_type = 'complained' then
    update mailer_messages set status = 'complained' where id = msg.id;
    update mailer_contacts set status = 'unsubscribed', status_reason = 'Marked as spam',
      unsubscribed_at = now(), updated_at = now()
    where id = msg.contact_id and status <> 'cleaned';
  end if;
  return 'recorded';
end;
$$;
revoke all on function public.mailer_record_event(text, text, text, text, timestamptz) from public, anon, authenticated;

-- 11. Audit log coverage for Mailer setup and contact changes.
create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  who record;
  old_row jsonb;
  new_row jsonb;
  diff jsonb := '{}'::jsonb;
  key text;
  -- Never copy these into the log: noisy timestamps, private scholarship
  -- answers (household income, size and personal reasons), private Mailer
  -- unsubscribe tokens, and whole email designs (too large to be useful).
  skipped text[] := array['updated_at', 'created_at', 'reason', 'income_range', 'household_size', 'token', 'html', 'mjml'];
begin
  select * into who from public.audit_actor();
  if who.actor_kind is null then
    return coalesce(new, old);
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    old_row := to_jsonb(old) - skipped;
  end if;
  if tg_op in ('UPDATE', 'INSERT') then
    new_row := to_jsonb(new) - skipped;
  end if;

  if tg_op = 'UPDATE' then
    for key in select jsonb_object_keys(new_row) loop
      if (old_row->key) is distinct from (new_row->key) then
        diff := diff || jsonb_build_object(key, jsonb_build_array(old_row->key, new_row->key));
      end if;
    end loop;
    if diff = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    diff := new_row;
  else
    diff := old_row;
  end if;

  insert into public.audit_log (actor_id, actor_kind, action, table_name, record_id, changes)
  values (
    who.actor_id,
    who.actor_kind,
    lower(tg_op),
    tg_table_name,
    coalesce(new_row->>'id', old_row->>'id', new_row->>'user_id', old_row->>'user_id'),
    diff
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_mailer_settings after insert or update or delete on public.mailer_settings
  for each row execute function public.write_audit_log();
create trigger audit_mailer_contacts after insert or update or delete on public.mailer_contacts
  for each row execute function public.write_audit_log();
create trigger audit_mailer_segments after insert or update or delete on public.mailer_segments
  for each row execute function public.write_audit_log();
create trigger audit_mailer_templates after insert or update or delete on public.mailer_templates
  for each row execute function public.write_audit_log();
create trigger audit_mailer_campaigns after insert or update or delete on public.mailer_campaigns
  for each row execute function public.write_audit_log();
create trigger audit_mailer_automations after insert or update or delete on public.mailer_automations
  for each row execute function public.write_audit_log();

-- 12. Image library for email designs (Supabase Storage, public images).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
    and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public) values ('mailer-images', 'mailer-images', true)
    on conflict (id) do nothing;
  end if;
end;
$$;

-- 13. Reporting helpers for the staff screens.
create or replace function public.mailer_campaign_stats(p_campaign_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  totals jsonb;
  variants jsonb;
  links jsonb;
  unsubscribes integer;
begin
  perform public.mailer_require_staff();
  select jsonb_build_object(
    'recipients', count(*) filter (where status not in ('skipped')),
    'waiting', count(*) filter (where status in ('held', 'queued', 'sending')),
    'sent', count(*) filter (where status in ('sent', 'delivered', 'bounced', 'complained')),
    'delivered', count(*) filter (where status in ('delivered', 'complained')),
    'opened', count(*) filter (where opened_at is not null),
    'clicked', count(*) filter (where clicked_at is not null),
    'bounced', count(*) filter (where status = 'bounced'),
    'complained', count(*) filter (where status = 'complained'),
    'failed', count(*) filter (where status = 'failed'),
    'skipped', count(*) filter (where status = 'skipped'))
  into totals
  from mailer_messages where campaign_id = p_campaign_id;

  select coalesce(jsonb_object_agg(variant, jsonb_build_object(
      'sent', sent, 'opened', opened, 'clicked', clicked)), '{}'::jsonb)
  into variants
  from (
    select variant,
      count(*) filter (where status in ('sent', 'delivered', 'bounced', 'complained')) sent,
      count(*) filter (where opened_at is not null) opened,
      count(*) filter (where clicked_at is not null) clicked
    from mailer_messages where campaign_id = p_campaign_id and status <> 'held'
    group by variant
  ) v;

  select coalesce(jsonb_agg(jsonb_build_object('link', link, 'clicks', clicks, 'people', people) order by clicks desc), '[]'::jsonb)
  into links
  from (
    select e.link, count(*) clicks, count(distinct e.message_id) people
    from mailer_events e join mailer_messages m on m.id = e.message_id
    where m.campaign_id = p_campaign_id and e.type = 'clicked' and e.link is not null
    group by e.link
    limit 50
  ) l;

  select count(distinct e.message_id) into unsubscribes
  from mailer_events e join mailer_messages m on m.id = e.message_id
  where m.campaign_id = p_campaign_id and e.type = 'unsubscribed';

  return totals || jsonb_build_object('unsubscribed', unsubscribes, 'variants', variants, 'links', links);
end;
$$;
revoke all on function public.mailer_campaign_stats(uuid) from public, anon;
grant execute on function public.mailer_campaign_stats(uuid) to authenticated;

create or replace function public.mailer_audience_growth(p_months integer)
returns table (month date, joined integer, left_list integer, subscribed_total integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.mailer_require_staff();
  return query
    with months as (
      select generate_series(
        date_trunc('month', now() at time zone 'America/New_York')::date - make_interval(months => greatest(least(p_months, 24), 1) - 1),
        date_trunc('month', now() at time zone 'America/New_York')::date,
        interval '1 month')::date as month
    )
    select m.month,
      (select count(*)::integer from mailer_contacts c
        where date_trunc('month', coalesce(c.subscribed_at, c.created_at) at time zone 'America/New_York')::date = m.month),
      (select count(*)::integer from mailer_contacts c
        where c.unsubscribed_at is not null and date_trunc('month', c.unsubscribed_at at time zone 'America/New_York')::date = m.month),
      (select count(*)::integer from mailer_contacts c
        where coalesce(c.subscribed_at, c.created_at) < (m.month + interval '1 month')
          and (c.status = 'subscribed' or (c.unsubscribed_at is not null and c.unsubscribed_at >= (m.month + interval '1 month'))))
    from months m
    order by m.month;
end;
$$;
revoke all on function public.mailer_audience_growth(integer) from public, anon;
grant execute on function public.mailer_audience_growth(integer) to authenticated;
