\set ON_ERROR_STOP on

do $$
declare
    seed_skus constant text[] := array[
        'IRIS-WATER-001',
        'IRIS-TEA-001',
        'IRIS-COFFEE-001',
        'IRIS-JUICE-001',
        'IRIS-SNACK-001'
    ];
begin
    if (
        select count(*)
        from public.products
        where sku = any(seed_skus)
    ) <> 5 then
        raise exception 'expected all five seed products';
    end if;

    if (
        select count(*)
        from public.products
        where sku = any(seed_skus) and is_active
    ) <> 4 then
        raise exception 'expected four active seed products';
    end if;

    if (
        select count(*)
        from public.products
        where sku = any(seed_skus)
          and image_path like 'products/iris-%.jpg'
    ) <> 5 then
        raise exception 'expected image paths for all five seed products';
    end if;

    if not exists (
        select 1
        from public.products
        where sku = 'IRIS-JUICE-001'
          and stock_cartons = 0
          and is_active
    ) then
        raise exception 'expected an active out-of-stock product';
    end if;

    if not exists (
        select 1
        from public.search_products(
            p_query => 'ชาเขียว',
            p_in_stock_only => true,
            p_limit => 5
        )
        where sku = 'IRIS-TEA-001'
          and price_per_carton = 420.00
          and stock_cartons = 48
    ) then
        raise exception 'Thai product search did not find the seeded tea';
    end if;

    if exists (
        select 1
        from public.search_products(
            p_query => null,
            p_in_stock_only => true,
            p_limit => 20
        )
        where sku in ('IRIS-JUICE-001', 'IRIS-SNACK-001')
    ) then
        raise exception 'stock or active filters exposed an unavailable product';
    end if;
end
$$;
