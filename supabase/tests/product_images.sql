\set ON_ERROR_STOP on

do $$
declare
    required_paths constant text[] := array[
        'products/iris-water-001.jpg',
        'products/iris-tea-001.jpg',
        'products/iris-coffee-001.jpg',
        'products/iris-juice-001.jpg',
        'products/iris-snack-001.jpg'
    ];
begin
    if not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'products'
          and column_name = 'image_path'
          and data_type = 'text'
    ) then
        raise exception 'products.image_path is missing';
    end if;

    if (
        select count(*)
        from public.products
        where image_path = any(required_paths)
    ) <> 5 then
        raise exception 'expected all five seeded product image paths';
    end if;

    if not exists (
        select 1
        from public.search_products(
            p_query => 'น้ำแร่',
            p_in_stock_only => true,
            p_limit => 5
        )
        where sku = 'IRIS-WATER-001'
          and image_path = 'products/iris-water-001.jpg'
          and is_active
    ) then
        raise exception 'search_products did not return safe active image metadata';
    end if;

    if exists (
        select 1
        from public.search_products(
            p_query => 'สาหร่าย',
            p_limit => 5
        )
        where sku = 'IRIS-SNACK-001'
    ) then
        raise exception 'search_products exposed an inactive product';
    end if;

    if not has_function_privilege(
        'service_role',
        'public.search_products(text,numeric,boolean,integer)',
        'execute'
    ) then
        raise exception 'service_role cannot execute search_products';
    end if;
end
$$;

do $$
begin
    begin
        update public.products
        set image_path = '../private/key.jpg'
        where sku = 'IRIS-WATER-001';
        raise exception 'unsafe product image path was accepted';
    exception
        when check_violation then null;
    end;
end
$$;
