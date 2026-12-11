begin;

create function public.get_line_order_quotation(
    p_order_id uuid,
    p_line_user_id text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'orderId', order_row.id,
        'orderNumber', order_row.order_number,
        'status', order_row.status,
        'paymentStatus', order_row.payment_status,
        'paymentMethod', order_row.payment_method,
        'currency', order_row.currency,
        'placedAt', order_row.placed_at,
        'subtotalThb', order_row.subtotal_thb,
        'discountThb', order_row.discount_thb,
        'shippingFeeThb', order_row.shipping_fee_thb,
        'taxThb', order_row.tax_thb,
        'grandTotalThb', order_row.grand_total_thb,
        'address', jsonb_build_object(
            'recipientName', address.recipient_name,
            'phone', address.phone,
            'addressLine1', address.address_line1,
            'addressLine2', address.address_line2,
            'subdistrict', address.subdistrict,
            'district', address.district,
            'province', address.province,
            'postalCode', address.postal_code,
            'countryCode', address.country_code
        ),
        'items', (
            select coalesce(
                jsonb_agg(
                    jsonb_build_object(
                        'sku', item.sku_snapshot,
                        'productName', item.product_name_snapshot,
                        'quantityCartons', item.quantity_cartons,
                        'unitPriceThb', item.unit_price_thb,
                        'discountThb', item.discount_thb,
                        'lineSubtotalThb', item.line_subtotal_thb,
                        'lineTotalThb', item.line_total_thb
                    )
                    order by item.id
                ),
                '[]'::jsonb
            )
            from public.order_items as item
            where item.order_id = order_row.id
        )
    )
    from public.orders as order_row
    join public.line_accounts as account
      on account.id = order_row.line_account_id
    join public.order_addresses as address
      on address.order_id = order_row.id
     and address.address_kind = 'shipping'
    where order_row.id = p_order_id
      and account.line_user_id = p_line_user_id
      and p_line_user_id ~ '^U[0-9a-f]{32}$'
      and order_row.payment_method = 'cod'
$$;

revoke all on function public.get_line_order_quotation(uuid, text)
    from public, anon, authenticated;
grant execute on function public.get_line_order_quotation(uuid, text)
    to service_role;

commit;
