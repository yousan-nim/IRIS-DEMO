begin;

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

create or replace function private.prepare_order_address()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_order_id uuid;
    target_user_id uuid;
    target_status text;
    address_row public.user_addresses%rowtype;
begin
    target_order_id := case when tg_op = 'DELETE' then old.order_id else new.order_id end;

    -- Preserve the snapshot when its address-book source is removed, including
    -- during auth-user deletion. PostgreSQL implements ON DELETE SET NULL as
    -- an update, so this narrow exception must work after confirmation too.
    if tg_op = 'UPDATE'
       and old.source_address_id is not null
       and new.source_address_id is null
       and row(
            new.order_id,
            new.address_kind,
            new.recipient_name,
            new.phone,
            new.company_name,
            new.tax_id,
            new.address_line1,
            new.address_line2,
            new.subdistrict,
            new.district,
            new.province,
            new.postal_code,
            new.country_code,
            new.created_at
       ) is not distinct from row(
            old.order_id,
            old.address_kind,
            old.recipient_name,
            old.phone,
            old.company_name,
            old.tax_id,
            old.address_line1,
            old.address_line2,
            old.subdistrict,
            old.district,
            old.province,
            old.postal_code,
            old.country_code,
            old.created_at
       ) then
        return new;
    end if;

    select user_id, status
    into target_user_id, target_status
    from public.orders
    where id = target_order_id;

    if tg_op = 'DELETE' and not found then
        return old;
    end if;

    if target_status is distinct from 'pending' then
        raise exception using
            errcode = '23514',
            message = 'order addresses can change only while the order is pending';
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;

    if tg_op = 'UPDATE'
       and (new.order_id is distinct from old.order_id
            or new.address_kind is distinct from old.address_kind) then
        raise exception using
            errcode = '23514',
            message = 'order address identity cannot change';
    end if;

    if new.source_address_id is not null then
        select *
        into address_row
        from public.user_addresses
        where id = new.source_address_id
          and user_id = target_user_id;

        if not found then
            raise exception using
                errcode = '23514',
                message = 'source address does not belong to the order customer';
        end if;

        new.recipient_name := address_row.recipient_name;
        new.phone := address_row.phone;
        new.company_name := address_row.company_name;
        new.tax_id := address_row.tax_id;
        new.address_line1 := address_row.address_line1;
        new.address_line2 := address_row.address_line2;
        new.subdistrict := address_row.subdistrict;
        new.district := address_row.district;
        new.province := address_row.province;
        new.postal_code := address_row.postal_code;
        new.country_code := address_row.country_code;
    end if;

    return new;
end
$$;

create or replace function private.prepare_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_order_id uuid;
    target_status text;
    product_row public.products%rowtype;
begin
    target_order_id := case when tg_op = 'DELETE' then old.order_id else new.order_id end;

    select status into target_status
    from public.orders
    where id = target_order_id;

    if tg_op = 'DELETE' and not found then
        return old;
    end if;

    if target_status is distinct from 'pending' then
        raise exception using
            errcode = '23514',
            message = 'order items can change only while the order is pending';
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;

    if tg_op = 'UPDATE'
       and (new.order_id is distinct from old.order_id
            or new.product_id is distinct from old.product_id) then
        raise exception using
            errcode = '23514',
            message = 'order item identity cannot change';
    end if;

    select *
    into product_row
    from public.products
    where id = new.product_id and is_active;

    if not found then
        raise exception using
            errcode = '23514',
            message = 'product is missing or inactive';
    end if;

    new.sku_snapshot := product_row.sku;
    new.product_name_snapshot := product_row.name;
    new.unit_price_thb := product_row.price_per_carton;
    return new;
end
$$;

create or replace function private.recalculate_order_subtotal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_order_id uuid;
begin
    target_order_id := case when tg_op = 'DELETE' then old.order_id else new.order_id end;

    update public.orders
    set subtotal_thb = coalesce((
        select sum(line_total_thb)
        from public.order_items
        where order_id = target_order_id
    ), 0)
    where id = target_order_id;

    return null;
end
$$;

create or replace function private.prepare_order_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    item_row record;
    actor_id uuid;
begin
    if new.id is distinct from old.id
       or new.order_number is distinct from old.order_number
       or (
            new.user_id is distinct from old.user_id
            and not (old.user_id is not null and new.user_id is null)
       )
       or (
            new.created_by is distinct from old.created_by
            and not (old.created_by is not null and new.created_by is null)
       ) then
        raise exception using
            errcode = '23514',
            message = 'order identity cannot change';
    end if;

    if old.status <> 'pending'
       and (new.customer_name is distinct from old.customer_name
            or new.customer_email is distinct from old.customer_email
            or new.customer_phone is distinct from old.customer_phone
            or new.currency is distinct from old.currency
            or new.subtotal_thb is distinct from old.subtotal_thb
            or new.discount_thb is distinct from old.discount_thb
            or new.shipping_fee_thb is distinct from old.shipping_fee_thb
            or new.tax_thb is distinct from old.tax_thb) then
        raise exception using
            errcode = '23514',
            message = 'order customer and price data are immutable after confirmation';
    end if;

    actor_id := coalesce(new.updated_by, (select auth.uid()), new.created_by);
    new.version := old.version + 1;
    new.updated_at := now();

    if new.status = old.status then
        return new;
    end if;

    if not (
        (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
        or (old.status = 'confirmed' and new.status in ('processing', 'cancelled'))
        or (old.status = 'processing' and new.status in ('shipped', 'cancelled'))
        or (old.status = 'shipped' and new.status = 'delivered')
    ) then
        raise exception using
            errcode = '23514',
            message = format('invalid order status transition: %s -> %s', old.status, new.status);
    end if;

    if new.status = 'confirmed' then
        if not exists (select 1 from public.order_items where order_id = new.id) then
            raise exception using
                errcode = '23514',
                message = 'an order requires at least one item before confirmation';
        end if;

        if not exists (
            select 1 from public.order_addresses
            where order_id = new.id and address_kind = 'shipping'
        ) then
            raise exception using
                errcode = '23514',
                message = 'an order requires a shipping address before confirmation';
        end if;

        for item_row in
            select product_id, quantity_cartons
            from public.order_items
            where order_id = new.id
            order by product_id
        loop
            update public.products
            set stock_cartons = stock_cartons - item_row.quantity_cartons,
                stock_checked_at = now()
            where id = item_row.product_id
              and is_active
              and stock_cartons >= item_row.quantity_cartons;

            if not found then
                raise exception using
                    errcode = '23514',
                    message = format('insufficient stock for product %s', item_row.product_id);
            end if;

            insert into public.stock_movements (
                product_id,
                order_id,
                movement_type,
                quantity_delta,
                changed_by
            )
            values (
                item_row.product_id,
                new.id,
                'order_confirmed',
                -item_row.quantity_cartons,
                actor_id
            );
        end loop;

        new.confirmed_at := coalesce(new.confirmed_at, now());
    elsif new.status = 'shipped' then
        new.shipped_at := coalesce(new.shipped_at, now());
    elsif new.status = 'delivered' then
        new.delivered_at := coalesce(new.delivered_at, now());
    elsif new.status = 'cancelled' then
        if nullif(btrim(new.cancellation_reason), '') is null then
            raise exception using
                errcode = '23514',
                message = 'cancellation_reason is required when cancelling an order';
        end if;

        if old.status in ('confirmed', 'processing') then
            for item_row in
                select product_id, quantity_cartons
                from public.order_items
                where order_id = new.id
                order by product_id
            loop
                update public.products
                set stock_cartons = stock_cartons + item_row.quantity_cartons,
                    stock_checked_at = now()
                where id = item_row.product_id;

                insert into public.stock_movements (
                    product_id,
                    order_id,
                    movement_type,
                    quantity_delta,
                    changed_by
                )
                values (
                    item_row.product_id,
                    new.id,
                    'order_cancelled',
                    item_row.quantity_cartons,
                    actor_id
                );
            end loop;
        end if;

        new.cancelled_at := coalesce(new.cancelled_at, now());
    end if;

    return new;
end
$$;

create or replace function private.log_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.order_status_history (
        order_id,
        from_status,
        to_status,
        changed_by,
        note
    )
    values (
        new.id,
        case when tg_op = 'INSERT' then null else old.status end,
        new.status,
        coalesce(new.updated_by, (select auth.uid()), new.created_by),
        case when new.status = 'cancelled' then new.cancellation_reason else null end
    );

    return new;
end
$$;

create or replace function private.guard_order_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if old.status <> 'pending' then
        raise exception using
            errcode = '23514',
            message = 'only pending orders can be deleted';
    end if;
    return old;
end
$$;

revoke all on function private.prepare_order_insert() from public, anon, authenticated;
revoke all on function private.prepare_order_address() from public, anon, authenticated;
revoke all on function private.prepare_order_item() from public, anon, authenticated;
revoke all on function private.recalculate_order_subtotal() from public, anon, authenticated;
revoke all on function private.prepare_order_update() from public, anon, authenticated;
revoke all on function private.log_order_status() from public, anon, authenticated;
revoke all on function private.guard_order_delete() from public, anon, authenticated;

create trigger orders_prepare_insert
before insert on public.orders
for each row execute function private.prepare_order_insert();

create trigger orders_prepare_update
before update on public.orders
for each row execute function private.prepare_order_update();

create trigger orders_log_status
after insert or update of status on public.orders
for each row execute function private.log_order_status();

create trigger orders_guard_delete
before delete on public.orders
for each row execute function private.guard_order_delete();

create trigger order_addresses_prepare_write
before insert or update or delete on public.order_addresses
for each row execute function private.prepare_order_address();

create trigger order_items_prepare_write
before insert or update or delete on public.order_items
for each row execute function private.prepare_order_item();

create trigger order_items_refresh_subtotal
after insert or update or delete on public.order_items
for each row execute function private.recalculate_order_subtotal();

commit;
