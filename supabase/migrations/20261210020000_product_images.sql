begin;

alter table public.products
    add column image_path text
        constraint products_image_path_check
        check (
            image_path is null
            or (
                image_path = btrim(image_path)
                and char_length(image_path) between 1 and 500
                and image_path ~ '^[a-z0-9][a-z0-9/_-]*[.](jpg|jpeg|png)$'
                and position('//' in image_path) = 0
            )
        );

update public.products
set image_path = case sku
    when 'IRIS-WATER-001' then 'products/iris-water-001.jpg'
    when 'IRIS-TEA-001' then 'products/iris-tea-001.jpg'
    when 'IRIS-COFFEE-001' then 'products/iris-coffee-001.jpg'
    when 'IRIS-JUICE-001' then 'products/iris-juice-001.jpg'
    when 'IRIS-SNACK-001' then 'products/iris-snack-001.jpg'
    else image_path
end
where sku in (
    'IRIS-WATER-001',
    'IRIS-TEA-001',
    'IRIS-COFFEE-001',
    'IRIS-JUICE-001',
    'IRIS-SNACK-001'
);

drop function public.search_products(text, numeric, boolean, integer);

create function public.search_products(
    p_query text default null,
    p_max_price_thb numeric default null,
    p_in_stock_only boolean default false,
    p_limit integer default 10
)
returns table (
    id bigint,
    sku text,
    name text,
    brand text,
    category text,
    description text,
    package_size text,
    units_per_carton integer,
    ingredients text,
    allergen_information text,
    storage_instructions text,
    country_of_origin text,
    price_per_carton numeric,
    stock_cartons integer,
    stock_checked_at timestamptz,
    image_path text,
    is_active boolean,
    relevance real
)
language sql
stable
security invoker
set search_path = ''
as $$
    with input as (
        select nullif(left(lower(btrim(p_query)), 100), '') as query_text
    )
    select
        product.id,
        product.sku,
        product.name,
        product.brand,
        product.category,
        product.description,
        product.package_size,
        product.units_per_carton,
        product.ingredients,
        product.allergen_information,
        product.storage_instructions,
        product.country_of_origin,
        product.price_per_carton,
        product.stock_cartons,
        product.stock_checked_at,
        product.image_path,
        product.is_active,
        case
            when input.query_text is null then 0::real
            when lower(product.sku) = input.query_text then 3::real
            when lower(product.name) = input.query_text then 2::real
            when product.search_text ilike '%' || input.query_text || '%' then 1::real
            else extensions.similarity(product.search_text, input.query_text)
        end as relevance
    from public.products as product
    cross join input
    where product.is_active
      and (
          input.query_text is null
          or product.search_text ilike '%' || input.query_text || '%'
          or product.search_text operator(extensions.%) input.query_text
      )
      and (
          p_max_price_thb is null
          or product.price_per_carton <= p_max_price_thb
      )
      and (not p_in_stock_only or product.stock_cartons > 0)
    order by relevance desc, product.name, product.id
    limit least(greatest(coalesce(p_limit, 10), 1), 20)
$$;

revoke all on function public.search_products(text, numeric, boolean, integer)
    from public, anon;
grant execute on function public.search_products(text, numeric, boolean, integer)
    to authenticated, service_role;

commit;
