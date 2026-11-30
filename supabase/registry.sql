-- Run once in Supabase SQL Editor. Existing tables are never replaced.
begin;
create table public.registry_gifts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 600),
  category text not null check (category in ('Feeding','Clothing','Bath time','Sleep','Outings')),
  quantity_needed integer not null default 1 check (quantity_needed between 1 and 50),
  image_url text,
  shopping_url text check (shopping_url is null or shopping_url ~ '^https://'),
  estimated_price numeric(10,2) check (estimated_price is null or estimated_price >= 0),
  currency text not null default 'TTD' check (currency ~ '^[A-Z]{3}$'),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.registry_reservations (
  id uuid primary key,
  gift_id uuid not null references public.registry_gifts(id),
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 120),
  phone text check (phone is null or char_length(btrim(phone)) between 1 and 40),
  quantity integer not null check (quantity between 1 and 50),
  status text not null default 'reserved' check (status in ('reserved','cancelled')),
  created_at timestamptz not null default now()
);
create index registry_reservations_gift_status on public.registry_reservations(gift_id, status);
alter table public.registry_gifts enable row level security;
alter table public.registry_reservations enable row level security;
revoke all on public.registry_gifts, public.registry_reservations from public, anon, authenticated;

-- Return only the public catalog and aggregate availability, never guest details.
create function public.get_registry_gifts()
returns table (
  id uuid, name text, description text, category text, quantity_needed integer,
  image_url text, shopping_url text, estimated_price numeric, currency text,
  reserved_quantity integer, remaining integer
)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name, g.description, g.category, g.quantity_needed,
    g.image_url, g.shopping_url, g.estimated_price, g.currency,
    coalesce(sum(r.quantity) filter (where r.status = 'reserved'), 0)::integer,
    greatest(0, g.quantity_needed - coalesce(sum(r.quantity) filter (where r.status = 'reserved'), 0)::integer)
  from public.registry_gifts g
  left join public.registry_reservations r on r.gift_id = g.id
  where g.active
  group by g.id
  order by g.sort_order, g.name;
$$;

-- Lock the gift for the entire claim. Concurrent guests cannot exceed its quantity.
-- A client-generated request ID makes a retry safe if the first response is lost.
create function public.reserve_registry_gift(
  p_gift_id uuid, p_request_id uuid, p_guest_name text,
  p_quantity integer default 1, p_phone text default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  gift public.registry_gifts%rowtype;
  previous public.registry_reservations%rowtype;
  reserved integer;
  guest text := btrim(p_guest_name);
  phone_number text := nullif(btrim(p_phone), '');
begin
  if p_gift_id is null or p_request_id is null or guest is null
    or char_length(guest) not between 1 and 120
    or (phone_number is not null and char_length(phone_number) > 40)
    or p_quantity is null or p_quantity not between 1 and 50 then
    raise exception using errcode = '22023', message = 'Please check your name, phone number, and quantity.';
  end if;
  select * into gift from public.registry_gifts where id = p_gift_id for update;
  if not found then
    raise exception using errcode = '22023', message = 'This gift is no longer available.';
  end if;
  select * into previous from public.registry_reservations where id = p_request_id;
  if found then
    if previous.gift_id <> p_gift_id or previous.guest_name <> guest
      or previous.phone is distinct from phone_number or previous.quantity <> p_quantity then
      raise exception using errcode = '22023', message = 'Please start a new reservation.';
    end if;
    if previous.status = 'cancelled' then
      raise exception using errcode = '22023', message = 'This reservation was cancelled. Please start a new reservation.';
    end if;
    return jsonb_build_object('ok', true, 'reservation_id', previous.id, 'quantity', previous.quantity);
  end if;
  if not gift.active then
    raise exception using errcode = '22023', message = 'This gift is no longer available.';
  end if;
  select coalesce(sum(quantity), 0)::integer into reserved
    from public.registry_reservations where gift_id = p_gift_id and status = 'reserved';
  if reserved + p_quantity > gift.quantity_needed then
    raise exception using errcode = 'P0001', message = 'Another guest has reserved this gift. Please check the updated availability.';
  end if;
  insert into public.registry_reservations(id, gift_id, guest_name, phone, quantity)
    values(p_request_id, p_gift_id, guest, phone_number, p_quantity);
  return jsonb_build_object('ok', true, 'reservation_id', p_request_id, 'quantity', p_quantity);
end;
$$;
revoke all on function public.get_registry_gifts() from public, anon, authenticated;
revoke all on function public.reserve_registry_gift(uuid,uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.get_registry_gifts() to anon;
grant execute on function public.reserve_registry_gift(uuid,uuid,text,integer,text) to anon;

-- Starter wishlist: illustrations, with no invented product prices or shopping links.
insert into public.registry_gifts(name,description,category,quantity_needed,image_url,sort_order) values
('Bottle starter set','A small starter set of baby bottles. Any suitable brand is welcome.','Feeding',1,'/_assets/registry/bottles.svg',10),
('Muslin burp cloths','A pack of soft, washable burp cloths for everyday feeds and little spills.','Feeding',3,'/_assets/registry/cloths.svg',20),
('Cotton onesies · 0–3 months','Lightweight cotton onesies for our little Snowflake. A pack counts as one gift.','Clothing',2,'/_assets/registry/onesie.svg',30),
('Cotton onesies · 3–6 months','A few comfy outfits to grow into. A pack counts as one gift.','Clothing',2,'/_assets/registry/onesie.svg',40),
('Hooded baby towels','Soft hooded towels for warm cuddles after bath time. A set counts as one gift.','Bath time',2,'/_assets/registry/towel.svg',50),
('Baby bathtub','A simple baby bathtub for supervised bath time.','Bath time',1,'/_assets/registry/bath.svg',60),
('Lightweight sleep sacks','Non-weighted, lightweight sleep sacks in a suitable newborn size.','Sleep',2,'/_assets/registry/sleep-sack.svg',70),
('Baby washcloths','A pack of soft, washable cloths for gentle clean-ups.','Bath time',2,'/_assets/registry/cloths.svg',80),
('Diaper bag','An everyday bag with space for diapers, wipes, spare clothes, and bottles.','Outings',1,'/_assets/registry/bag.svg',90),
('Portable changing mat','A foldable, wipe-clean changing mat for days out.','Outings',1,'/_assets/registry/mat.svg',100);
commit;
