\set ON_ERROR_STOP on

do $$
declare
    required_columns constant text[] := array[
        'brand',
        'category',
        'description',
        'package_size',
        'units_per_carton',
        'ingredients',
        'allergen_information',
        'storage_instructions',
        'country_of_origin'
    ];
    missing_columns text[];
begin
    select array_agg(required.column_name order by required.column_name)
    into missing_columns
    from unnest(required_columns) as required(column_name)
    where not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'products'
          and column_name = required.column_name
    );

    if missing_columns is not null then
        raise exception 'missing product detail columns: %', missing_columns;
    end if;
end
$$;

do $$
begin
    if exists (
        select 1
        from public.products
        where sku like 'IRIS-%'
          and (
              brand is null
              or category is null
              or description is null
              or package_size is null
              or units_per_carton is null
              or ingredients is null
              or allergen_information is null
              or storage_instructions is null
              or country_of_origin is null
          )
    ) then
        raise exception 'seeded product details are incomplete';
    end if;

    if not exists (
        select 1
        from public.search_products(
            p_query => 'อาราบิก้า',
            p_in_stock_only => true,
            p_limit => 5
        )
        where sku = 'IRIS-COFFEE-001'
          and brand = 'IRIS Brew'
          and category = 'กาแฟพร้อมดื่ม'
          and package_size = '250 มล. ต่อขวด'
          and units_per_carton = 12
          and ingredients like '%อาราบิก้า%'
    ) then
        raise exception 'product detail search did not return the coffee facts';
    end if;

    if not exists (
        select 1
        from public.search_products(
            p_query => 'เก็บในที่แห้ง',
            p_limit => 5
        )
        where sku = 'IRIS-WATER-001'
          and storage_instructions like '%แห้ง%'
    ) then
        raise exception 'storage instructions are not searchable';
    end if;
end
$$;
