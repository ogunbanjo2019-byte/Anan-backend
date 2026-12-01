create extension if not exists pgcrypto;

create table if not exists public.enquiries (
  id uuid primary key,
  name text not null,
  email text not null,
  phone text,
  country text,
  enquiry_type text not null check (enquiry_type in ('reservation','general','wedding','dining','wellness','other')),
  check_in date,
  check_out date,
  guests integer check (guests is null or guests between 1 and 30),
  message text not null,
  consent boolean not null default false,
  status text not null default 'new' check (status in ('new','in_progress','awaiting_guest','resolved','spam')),
  created_at timestamptz not null default now()
);

create table if not exists public.reservations (
  id uuid primary key,
  provider_id text,
  status text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.webhook_events (
  id text primary key,
  event_type text,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

create index if not exists enquiries_created_at_idx on public.enquiries (created_at desc);
create index if not exists enquiries_status_idx on public.enquiries (status);
create index if not exists reservations_status_idx on public.reservations (status);


-- Used through Supabase's RPC API. Reservations made outside this site are not included.
create or replace function public.amanpulo_room_reservation_counts(
  p_check_in date,
  p_check_out date
)
returns table ("roomTypeId" text, "count" bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select r.payload->'request'->>'roomTypeId' as "roomTypeId", count(*)::bigint as "count"
  from public.reservations as r
  where r.status not in ('cancelled','rejected','expired','failed')
    and r.payload->'request'->>'roomTypeId' is not null
    and (r.payload->'request'->>'checkIn')::date < p_check_out
    and (r.payload->'request'->>'checkOut')::date > p_check_in
  group by r.payload->'request'->>'roomTypeId';
$$;

-- Serialize allocation by room type so simultaneous requests cannot exceed capacity.
create or replace function public.amanpulo_insert_reservation_with_capacity(
  p_reservation jsonb,
  p_capacity integer
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_room_type text;
  v_check_in date;
  v_check_out date;
  v_count integer;
  v_inserted jsonb;
begin
  if p_capacity < 1 then
    raise exception 'Capacity must be positive';
  end if;
  v_room_type := p_reservation->'payload'->'request'->>'roomTypeId';
  v_check_in := (p_reservation->'payload'->'request'->>'checkIn')::date;
  v_check_out := (p_reservation->'payload'->'request'->>'checkOut')::date;
  if v_room_type is null or v_check_in is null or v_check_out is null or v_check_out <= v_check_in then
    raise exception 'Reservation room type and valid dates are required';
  end if;

  perform pg_advisory_xact_lock(hashtext('amanpulo-room:' || v_room_type)::bigint);
  select count(*)::integer into v_count
  from public.reservations as r
  where r.status not in ('cancelled','rejected','expired','failed')
    and r.payload->'request'->>'roomTypeId' = v_room_type
    and (r.payload->'request'->>'checkIn')::date < v_check_out
    and (r.payload->'request'->>'checkOut')::date > v_check_in;

  if v_count >= p_capacity then
    return null;
  end if;

  insert into public.reservations as new_row (id, provider_id, status, payload, created_at, updated_at)
  values (
    (p_reservation->>'id')::uuid,
    nullif(p_reservation->>'providerId', ''),
    p_reservation->>'status',
    p_reservation->'payload',
    (p_reservation->>'createdAt')::timestamptz,
    (p_reservation->>'updatedAt')::timestamptz
  ) returning to_jsonb(new_row) into v_inserted;
  return v_inserted;
end;
$$;

-- These RPCs are privileged; only the backend service role may invoke them.
revoke all on function public.amanpulo_room_reservation_counts(date, date) from public, anon, authenticated;
revoke all on function public.amanpulo_insert_reservation_with_capacity(jsonb, integer) from public, anon, authenticated;
grant execute on function public.amanpulo_room_reservation_counts(date, date) to service_role;
grant execute on function public.amanpulo_insert_reservation_with_capacity(jsonb, integer) to service_role;
