begin;

create sequence public.order_number_seq;

create or replace function private.next_order_number()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
    select 'ORD-'
        || to_char(timezone('Asia/Bangkok', now()), 'YYYYMMDD')
        || '-'
        || lpad(nextval('public.order_number_seq')::text, 8, '0')
$$;

revoke all on function private.next_order_number() from public, anon, authenticated;
grant execute on function private.next_order_number() to service_role;

create table public.orders (
    id uuid primary key default gen_random_uuid(),
    order_number text not null unique default private.next_order_number(),
    user_id uuid references auth.users (id) on delete set null,
    status text not null default 'pending'
        check (status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
    payment_status text not null default 'unpaid'
        check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
    payment_method text
        check (payment_method is null or (payment_method = btrim(payment_method) and payment_method <> '')),
    payment_reference text
        check (payment_reference is null or (payment_reference = btrim(payment_reference) and payment_reference <> '')),
    currency text not null default 'THB'
        check (currency = upper(btrim(currency)) and char_length(currency) = 3),
    customer_name text not null
        check (customer_name = btrim(customer_name) and char_length(customer_name) between 1 and 120),
    customer_email text
        check (customer_email is null or (customer_email = lower(btrim(customer_email)) and customer_email <> '')),
    customer_phone text
        check (customer_phone is null or (customer_phone = btrim(customer_phone) and customer_phone <> '')),
    subtotal_thb numeric(14, 2) not null default 0 check (subtotal_thb >= 0),
    discount_thb numeric(14, 2) not null default 0 check (discount_thb >= 0),
    shipping_fee_thb numeric(14, 2) not null default 0 check (shipping_fee_thb >= 0),
    tax_thb numeric(14, 2) not null default 0 check (tax_thb >= 0),
    grand_total_thb numeric(14, 2) generated always as (
        subtotal_thb - discount_thb + shipping_fee_thb + tax_thb
    ) stored,
    notes text check (notes is null or char_length(notes) <= 2000),
    cancellation_reason text
        check (cancellation_reason is null or char_length(cancellation_reason) <= 500),
    version integer not null default 1 check (version > 0),
    created_by uuid references auth.users (id) on delete set null,
    updated_by uuid references auth.users (id) on delete set null,
    placed_at timestamptz not null default now(),
    confirmed_at timestamptz,
    shipped_at timestamptz,
    delivered_at timestamptz,
    cancelled_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (discount_thb <= subtotal_thb)
);

create table public.order_addresses (
    order_id uuid not null references public.orders (id) on delete cascade,
    address_kind text not null check (address_kind in ('shipping', 'billing')),
    source_address_id uuid references public.user_addresses (id) on delete set null,
    recipient_name text not null
        check (recipient_name = btrim(recipient_name) and recipient_name <> ''),
    phone text not null check (phone = btrim(phone) and phone <> ''),
    company_name text,
    tax_id text,
    address_line1 text not null
        check (address_line1 = btrim(address_line1) and address_line1 <> ''),
    address_line2 text,
    subdistrict text not null check (subdistrict = btrim(subdistrict) and subdistrict <> ''),
    district text not null check (district = btrim(district) and district <> ''),
    province text not null check (province = btrim(province) and province <> ''),
    postal_code text not null check (postal_code = btrim(postal_code) and postal_code <> ''),
    country_code text not null check (country_code = upper(btrim(country_code)) and char_length(country_code) = 2),
    created_at timestamptz not null default now(),
    primary key (order_id, address_kind)
);

create table public.order_items (
    id bigint generated always as identity primary key,
    order_id uuid not null references public.orders (id) on delete cascade,
    product_id bigint not null references public.products (id) on delete restrict,
    sku_snapshot text not null check (btrim(sku_snapshot) <> ''),
    product_name_snapshot text not null check (btrim(product_name_snapshot) <> ''),
    quantity_cartons integer not null check (quantity_cartons > 0),
    unit_price_thb numeric(12, 2) not null check (unit_price_thb >= 0),
    discount_thb numeric(14, 2) not null default 0 check (discount_thb >= 0),
    line_subtotal_thb numeric generated always as (
        quantity_cartons * unit_price_thb
    ) stored,
    line_total_thb numeric generated always as (
        quantity_cartons * unit_price_thb - discount_thb
    ) stored,
    created_at timestamptz not null default now(),
    unique (order_id, product_id),
    check (discount_thb <= quantity_cartons * unit_price_thb)
);

create table public.order_status_history (
    id bigint generated always as identity primary key,
    order_id uuid not null references public.orders (id) on delete cascade,
    from_status text
        check (from_status is null or from_status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
    to_status text not null
        check (to_status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
    changed_by uuid references auth.users (id) on delete set null,
    note text check (note is null or char_length(note) <= 500),
    created_at timestamptz not null default now()
);

create table public.stock_movements (
    id bigint generated always as identity primary key,
    product_id bigint not null references public.products (id) on delete restrict,
    order_id uuid not null references public.orders (id) on delete cascade,
    movement_type text not null
        check (movement_type in ('order_confirmed', 'order_cancelled')),
    quantity_delta integer not null check (quantity_delta <> 0),
    changed_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    unique (order_id, product_id, movement_type)
);

create index orders_user_created_at_idx on public.orders (user_id, created_at desc);
create index orders_status_created_at_idx on public.orders (status, created_at desc);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_status_history_order_created_idx
    on public.order_status_history (order_id, created_at);
create index stock_movements_product_created_idx
    on public.stock_movements (product_id, created_at desc);

create or replace function private.can_read_order(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.orders
        where id = target_order_id
          and (
              user_id = (select auth.uid())
              or (select private.is_staff())
          )
    )
$$;

revoke all on function private.can_read_order(uuid) from public, anon;
grant execute on function private.can_read_order(uuid) to authenticated, service_role;

alter table public.orders enable row level security;
alter table public.order_addresses enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.stock_movements enable row level security;

revoke all on public.orders, public.order_addresses, public.order_items,
    public.order_status_history, public.stock_movements
    from public, anon, authenticated;
grant select on public.orders, public.order_addresses, public.order_items,
    public.order_status_history, public.stock_movements
    to authenticated;
grant all on public.orders, public.order_addresses, public.order_items,
    public.order_status_history, public.stock_movements
    to service_role;
grant usage on sequence public.order_number_seq, public.order_items_id_seq,
    public.order_status_history_id_seq, public.stock_movements_id_seq
    to service_role;

create policy users_or_staff_read_orders on public.orders
    for select to authenticated
    using (
        user_id = (select auth.uid())
        or (select private.is_staff())
    );

create policy users_or_staff_read_order_addresses on public.order_addresses
    for select to authenticated
    using ((select private.can_read_order(order_id)));

create policy users_or_staff_read_order_items on public.order_items
    for select to authenticated
    using ((select private.can_read_order(order_id)));

create policy users_or_staff_read_order_history on public.order_status_history
    for select to authenticated
    using ((select private.can_read_order(order_id)));

create policy staff_read_stock_movements on public.stock_movements
    for select to authenticated
    using ((select private.is_staff()));

commit;
