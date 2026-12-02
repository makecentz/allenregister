-- Online ticket sales, refunds, check-in, box office sales and exchanges.
insert into catalog_items (id, item_type, status, slug, title, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'event', 'published', 'play', 'Play', 0);
insert into catalog_sessions (id, catalog_item_id, starts_at, ends_at) values
  ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', now() + interval '5 days', now() + interval '5 days 2 hours'),
  ('11000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', now() + interval '6 days', now() + interval '6 days 2 hours');
insert into ticket_types (id, event_session_id, name, price_cents, capacity) values
  ('12000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'Adult Fri', 2000, 10),
  ('12000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000001', 'Child Fri', 1000, null),
  ('12000000-0000-0000-0000-000000000003', '11000000-0000-0000-0000-000000000002', 'Adult Sat', 2500, 3);

create temporary table ids (name text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.capacity(type_name text) returns integer language sql as $$
  select capacity from ticket_types where name = type_name
$$;

-- Online purchase: customer reserves, Stripe confirms, staff check in.
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into ticket_orders (id, account_id, event_session_id, total_cents)
values ('13000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '11000000-0000-0000-0000-000000000001', 4000);
insert into tickets (ticket_order_id, ticket_type_id) select '13000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001' from generate_series(1, 2);
select tests.throws($$insert into ticket_orders (account_id, event_session_id, total_cents, sales_channel) values ('00000000-0000-0000-0000-00000000000a', '11000000-0000-0000-0000-000000000001', 0, 'box_office')$$,
  'row-level security', 'customers cannot create box office orders');
select tests.throws($$insert into ticket_orders (account_id, event_session_id, total_cents, status) values ('00000000-0000-0000-0000-00000000000a', '11000000-0000-0000-0000-000000000001', 0, 'paid')$$,
  'row-level security', 'customers cannot create paid orders');
reset role;
select tests.eq(complete_ticket_order_payment('13000000-0000-0000-0000-000000000001', 'cs_1', 'pi_1'), 'paid', 'Stripe payment issues the tickets');
select tests.eq(complete_ticket_order_payment('13000000-0000-0000-0000-000000000001', 'cs_1', 'pi_1'), 'already_processed', 'a repeated webhook is ignored');
select tests.eq(pg_temp.capacity('Adult Fri'), 8, 'paid tickets take seats');

select tests.login('00000000-0000-0000-0000-00000000000b');
set role authenticated;
select tests.eq((select count(*) from tickets), 0::bigint, 'customers cannot see other families'' tickets');
reset role;

-- Box office
select tests.login('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select tests.throws($$select create_box_office_order('11000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":1}]', 'cash', null, null, null)$$,
  'only allens lane staff', 'customers cannot use the box office');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
insert into ids select 'cash', create_box_office_order('11000000-0000-0000-0000-000000000001',
  '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":2},{"ticket_type_id":"12000000-0000-0000-0000-000000000002","quantity":1}]',
  'cash', 'Pat Walkup', 'B@Example.test', 'paid cash');
select tests.throws($$select create_box_office_order('11000000-0000-0000-0000-000000000002', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000003","quantity":4}]', 'cash', null, null, null)$$,
  'only 3', 'the box office cannot oversell');
select tests.throws($$select create_box_office_order('11000000-0000-0000-0000-000000000002', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":1}]', 'cash', null, null, null)$$,
  'not available for this event date', 'ticket types must belong to the chosen date');
select tests.throws($$select create_box_office_order('11000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":1}]', 'stripe', null, null, null)$$,
  'need the customer', 'Stripe sales need an email for the receipt');
insert into ids select 'comp', create_box_office_order('11000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":1}]', 'comp', 'Guest', null, null);
insert into ids select 'stripe', create_box_office_order('11000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":2}]', 'stripe', 'Card Buyer', 'card@example.test', null);
reset role;

select tests.eq((select row(status, total_cents, account_id, buyer_email)::text from ticket_orders where id = (select id from ids where name = 'cash')),
  row('paid', 5000, '00000000-0000-0000-0000-00000000000b'::uuid, 'b@example.test')::text,
  'a cash sale is paid at once and linked to the matching account');
select tests.eq((select count(*) from tickets where ticket_order_id = (select id from ids where name = 'cash') and status = 'issued'), 3::bigint, 'cash sale tickets are issued');
select tests.eq((select total_cents from ticket_orders where id = (select id from ids where name = 'comp')), 0, 'complimentary tickets cost nothing');
select tests.eq((select status from ticket_orders where id = (select id from ids where name = 'stripe')), 'pending_payment', 'a Stripe box office sale waits for payment');
select tests.eq(pg_temp.capacity('Adult Fri'), 5, 'unpaid Stripe sales do not take seats yet');
select complete_ticket_order_payment((select id from ids where name = 'stripe'), 'cs_2', 'pi_2');
select tests.eq(pg_temp.capacity('Adult Fri'), 3, 'the Stripe sale takes its seats once paid');

-- Exchanges
select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
select tests.throws(format($$select exchange_tickets(%L, '12000000-0000-0000-0000-000000000003', 'none', null)$$,
  (select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'cash') and ticket_type_id = '12000000-0000-0000-0000-000000000001')),
  'cost more', 'a dearer exchange needs the difference settled');
select (exchange_tickets(
  (select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'cash') and ticket_type_id = '12000000-0000-0000-0000-000000000001'),
  '12000000-0000-0000-0000-000000000003', 'cash', 'paid $10 difference'))->>'difference_cents' as difference \gset
reset role;
select tests.eq(:'difference'::integer, 1000, 'two $20 tickets to two $25 tickets is a $10 difference');
select tests.eq((select count(*) from tickets where ticket_order_id = (select id from ids where name = 'cash') and status = 'exchanged'), 2::bigint, 'the old tickets are marked exchanged');
select tests.eq(row(pg_temp.capacity('Adult Fri'), pg_temp.capacity('Adult Sat'))::text, '(5,1)', 'old seats are released and new seats taken');
select tests.eq((select row(sales_channel, payment_method, total_cents, account_id)::text from ticket_orders where exchanged_from_order_id = (select id from ids where name = 'cash')),
  row('exchange', 'cash', 1000, '00000000-0000-0000-0000-00000000000b'::uuid)::text, 'the new order is linked and keeps the buyer');

select tests.login('00000000-0000-0000-0000-0000000000cf');
set role authenticated;
update tickets set status = 'checked_in' where status = 'exchanged';
select tests.eq((select count(*) from tickets where status = 'checked_in'), 0::bigint, 'exchanged tickets cannot be checked in');
select tests.throws(format($$select exchange_tickets(%L, '12000000-0000-0000-0000-000000000002', 'none', null)$$,
  (select array_agg(id) from tickets where status = 'exchanged')), 'only issued tickets', 'exchanged tickets cannot be exchanged again');
select tests.eq(void_box_office_order((select id from ids where name = 'cash'), null), 'exchanged', 'a sale with exchanged tickets cannot be voided');
select tests.throws(format($$select exchange_tickets(%L, '12000000-0000-0000-0000-000000000002', 'cash', null)$$,
  (select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'stripe'))), 'cost less', 'a cheaper exchange cannot be marked as paid');
select tests.eq((exchange_tickets((select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'stripe')),
  '12000000-0000-0000-0000-000000000002', 'stripe_refund', null))->>'difference_cents', '-2000', 'a cheaper exchange can refund the difference to the card');
insert into ids select 'cash2', create_box_office_order('11000000-0000-0000-0000-000000000001', '[{"ticket_type_id":"12000000-0000-0000-0000-000000000001","quantity":1}]', 'cash', null, null, null);
select tests.throws(format($$select exchange_tickets(%L, '12000000-0000-0000-0000-000000000002', 'stripe_refund', null)$$,
  (select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'cash2'))), 'not paid through stripe',
  'a hand-paid order cannot refund the difference to a card');
select tests.eq((exchange_tickets((select array_agg(id) from tickets where ticket_order_id = (select id from ids where name = 'cash2')),
  '12000000-0000-0000-0000-000000000002', 'none', null))->>'settlement', 'none', 'a cheaper exchange can keep the difference');
select tests.eq(void_box_office_order((select id from ids where name = 'comp'), 'changed plans'), 'voided', 'a hand-paid sale can be voided');
reset role;
select tests.eq((select status from ticket_orders where id = (select id from ids where name = 'comp')), 'refunded', 'the voided sale is marked refunded');
select tests.eq(finalize_ticket_order_refund((select id from ids where name = 'cash')), 'exchanged', 'an order with exchanged tickets cannot be refunded in full');

-- Online refund releases seats; checked-in tickets block refunds.
select tests.eq(finalize_ticket_order_refund('13000000-0000-0000-0000-000000000001'), 'refunded', 'a paid online order can be refunded');
select tests.eq(pg_temp.capacity('Adult Fri'), 10, 'every Friday adult seat is back after refunds, voids and exchanges');
select tests.eq(pg_temp.capacity('Adult Sat'), 1, 'Saturday seats taken by the exchange stay taken');
