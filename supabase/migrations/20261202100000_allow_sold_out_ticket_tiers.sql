-- Let a ticket tier reach 0 seats left.
--
-- ticket_types.capacity counts down as tickets sell, but the original check
-- required it to stay above 0, so selling the very last seat of a limited tier
-- (online, at the box office, or by exchange) failed. Zero now means sold out;
-- the tickets page already hides tiers with no seats left.
--
-- Safe to run more than once.

alter table public.ticket_types
  drop constraint if exists ticket_types_capacity_check;

alter table public.ticket_types
  add constraint ticket_types_capacity_check
  check (capacity is null or capacity >= 0);
