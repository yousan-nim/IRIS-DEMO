begin;

drop function public.search_products(text, numeric, boolean, integer);
drop index public.products_active_search_trgm_idx;

alter table public.products
    drop column search_text,
    drop column brand,
    drop column category,
    drop column description,
    drop column package_size,
    drop column units_per_carton,
    drop column ingredients,
    drop column allergen_information,
    drop column storage_instructions,
    drop column country_of_origin;

alter table public.products
    add column search_text text generated always as (
        lower(sku || ' ' || name || ' ' || btrim(search_keywords))
    ) stored;

create index products_active_search_trgm_idx on public.products
    using gin (search_text extensions.gin_trgm_ops)
    where is_active;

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

commit;
