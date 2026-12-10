begin;

drop function if exists public.create_line_order_from_cart(
    text, uuid, text, text, text, text, text, text, text, text, text
);

drop table if exists public.line_order_requests;

drop policy users_or_staff_read_orders on public.orders;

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

create policy users_or_staff_read_orders on public.orders
    for select to authenticated
    using (
        user_id = (select auth.uid())
        or (select private.is_staff())
    );

drop trigger if exists orders_guard_line_identity on public.orders;
drop function if exists private.guard_line_order_identity();

create or replace function private.prepare_order_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    profile_row public.user_profiles%rowtype;
begin
    if new.user_id is null or new.created_by is null then
        raise exception using
            errcode = '23514',
            message = 'user_id and created_by are required when creating an order';
    end if;

    if new.status <> 'pending' then
        raise exception using
            errcode = '23514',
            message = 'new orders must start in pending status';
    end if;

    select *
    into profile_row
    from public.user_profiles
    where user_id = new.user_id and is_active;

    if not found then
        raise exception using
            errcode = '23514',
            message = 'order customer profile is missing or inactive';
    end if;

    if new.created_by <> new.user_id
       and not exists (
            select 1 from public.staff_members
            where user_id = new.created_by
       ) then
        raise exception using
            errcode = '23514',
            message = 'created_by must be the customer or a staff member';
    end if;

    new.customer_name := profile_row.full_name;
    new.customer_email := profile_row.email;
    new.customer_phone := profile_row.phone;
    return new;
end
$$;

drop index if exists public.orders_source_line_cart_uidx;
drop index if exists public.orders_line_account_created_idx;

alter table public.orders
    drop column if exists source_line_cart_id,
    drop column if exists line_account_id;

commit;
