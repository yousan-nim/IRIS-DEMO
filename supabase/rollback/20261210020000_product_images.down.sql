begin;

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
    to authenticated;

alter table public.products drop column image_path;

commit;
