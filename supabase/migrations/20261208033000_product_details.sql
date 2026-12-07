begin;

drop function public.search_products(text, numeric, boolean, integer);
drop index public.products_active_search_trgm_idx;

alter table public.products
    drop column search_text,
    add column brand text
        check (brand is null or (brand = btrim(brand) and char_length(brand) between 1 and 120)),
    add column category text
        check (category is null or (category = btrim(category) and char_length(category) between 1 and 120)),
    add column description text
        check (description is null or (description = btrim(description) and char_length(description) between 1 and 2000)),
    add column package_size text
        check (package_size is null or (package_size = btrim(package_size) and char_length(package_size) between 1 and 200)),
    add column units_per_carton integer
        check (units_per_carton is null or units_per_carton > 0),
    add column ingredients text
        check (ingredients is null or (ingredients = btrim(ingredients) and char_length(ingredients) between 1 and 4000)),
    add column allergen_information text
        check (
            allergen_information is null
            or (
                allergen_information = btrim(allergen_information)
                and char_length(allergen_information) between 1 and 1000
            )
        ),
    add column storage_instructions text
        check (
            storage_instructions is null
            or (
                storage_instructions = btrim(storage_instructions)
                and char_length(storage_instructions) between 1 and 1000
            )
        ),
    add column country_of_origin text
        check (
            country_of_origin is null
            or (
                country_of_origin = btrim(country_of_origin)
                and char_length(country_of_origin) between 1 and 120
            )
        );

alter table public.products
    add column search_text text generated always as (
        lower(
            sku || ' '
            || name || ' '
            || coalesce(brand, '') || ' '
            || coalesce(category, '') || ' '
            || coalesce(description, '') || ' '
            || coalesce(package_size, '') || ' '
            || coalesce(ingredients, '') || ' '
            || coalesce(allergen_information, '') || ' '
            || coalesce(storage_instructions, '') || ' '
            || coalesce(country_of_origin, '') || ' '
            || btrim(search_keywords)
        )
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

commit;
