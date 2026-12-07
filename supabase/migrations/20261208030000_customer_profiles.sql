begin;

create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.staff_members
        where user_id = (select auth.uid())
    )
$$;

revoke all on function private.is_staff() from public, anon;
grant execute on function private.is_staff() to authenticated, service_role;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end
$$;

create table public.user_profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    email text check (email is null or (email = lower(btrim(email)) and email <> '')),
    full_name text not null
        check (full_name = btrim(full_name) and char_length(full_name) between 1 and 120),
    phone text
        check (phone is null or (phone = btrim(phone) and char_length(phone) between 3 and 32)),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.user_addresses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.user_profiles (user_id) on delete cascade,
    label text not null
        check (label = btrim(label) and char_length(label) between 1 and 50),
    recipient_name text not null
        check (recipient_name = btrim(recipient_name) and char_length(recipient_name) between 1 and 120),
    phone text not null
        check (phone = btrim(phone) and char_length(phone) between 3 and 32),
    company_name text
        check (company_name is null or (company_name = btrim(company_name) and company_name <> '')),
    tax_id text
        check (tax_id is null or (tax_id = btrim(tax_id) and char_length(tax_id) between 3 and 32)),
    address_line1 text not null
        check (address_line1 = btrim(address_line1) and char_length(address_line1) between 1 and 250),
    address_line2 text
        check (address_line2 is null or (address_line2 = btrim(address_line2) and address_line2 <> '')),
    subdistrict text not null
        check (subdistrict = btrim(subdistrict) and char_length(subdistrict) between 1 and 120),
    district text not null
        check (district = btrim(district) and char_length(district) between 1 and 120),
    province text not null
        check (province = btrim(province) and char_length(province) between 1 and 120),
    postal_code text not null
        check (postal_code = btrim(postal_code) and char_length(postal_code) between 3 and 12),
    country_code text not null default 'TH'
        check (country_code = upper(btrim(country_code)) and char_length(country_code) = 2),
    is_default_shipping boolean not null default false,
    is_default_billing boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index user_addresses_user_id_idx on public.user_addresses (user_id);
create unique index user_addresses_one_default_shipping_idx
    on public.user_addresses (user_id)
    where is_default_shipping;
create unique index user_addresses_one_default_billing_idx
    on public.user_addresses (user_id)
    where is_default_billing;

create trigger user_profiles_set_updated_at
before update on public.user_profiles
for each row execute function private.set_updated_at();

create trigger user_addresses_set_updated_at
before update on public.user_addresses
for each row execute function private.set_updated_at();

create or replace function private.sync_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    profile_name text;
begin
    profile_name := coalesce(
        nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''),
        nullif(left(btrim(split_part(coalesce(new.email, ''), '@', 1)), 120), ''),
        'Customer'
    );

    insert into public.user_profiles as profile (
        user_id,
        email,
        full_name,
        phone
    )
    values (
        new.id,
        nullif(lower(btrim(new.email)), ''),
        profile_name,
        nullif(btrim(new.phone), '')
    )
    on conflict (user_id) do update
    set email = excluded.email,
        phone = coalesce(excluded.phone, profile.phone),
        updated_at = now();

    return new;
end
$$;

revoke all on function private.sync_auth_user_profile() from public, anon, authenticated;

create trigger auth_user_sync_profile
after insert or update of email, phone, raw_user_meta_data on auth.users
for each row execute function private.sync_auth_user_profile();

insert into public.user_profiles (user_id, email, full_name, phone)
select
    auth_user.id,
    nullif(lower(btrim(auth_user.email)), ''),
    coalesce(
        nullif(left(btrim(auth_user.raw_user_meta_data ->> 'full_name'), 120), ''),
        nullif(left(btrim(split_part(coalesce(auth_user.email, ''), '@', 1)), 120), ''),
        'Customer'
    ),
    nullif(btrim(auth_user.phone), '')
from auth.users as auth_user
on conflict (user_id) do nothing;

alter table public.user_profiles enable row level security;
alter table public.user_addresses enable row level security;

revoke all on public.user_profiles, public.user_addresses
    from public, anon, authenticated;
grant select on public.user_profiles to authenticated;
grant update (full_name, phone) on public.user_profiles to authenticated;
grant select, insert, update, delete on public.user_addresses to authenticated;
grant all on public.user_profiles, public.user_addresses to service_role;

create policy users_read_own_profile on public.user_profiles
    for select to authenticated
    using (user_id = (select auth.uid()));

create policy users_update_own_profile on public.user_profiles
    for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

create policy users_read_own_addresses on public.user_addresses
    for select to authenticated
    using (user_id = (select auth.uid()));

create policy users_insert_own_addresses on public.user_addresses
    for insert to authenticated
    with check (user_id = (select auth.uid()));

create policy users_update_own_addresses on public.user_addresses
    for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

create policy users_delete_own_addresses on public.user_addresses
    for delete to authenticated
    using (user_id = (select auth.uid()));

commit;
